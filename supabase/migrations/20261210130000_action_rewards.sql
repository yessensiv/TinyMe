create or replace function public.activity(p_operation uuid,p_session uuid,p_action text,p_seq bigint) returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid();a public.accounts;t timestamptz;delta bigint:=0;result jsonb;existing public.operations;payload jsonb;
begin
 if u is null then raise exception 'UNAUTHORIZED';end if;
 select * into a from public.accounts where user_id=u for update;
 if not found then raise exception 'BOOTSTRAP_REQUIRED';end if;
 t:=clock_timestamp();payload:=jsonb_build_object('session',p_session,'action',p_action,'seq',p_seq);
 select * into existing from public.operations where user_id=u and id=p_operation;
 if found then if existing.kind<>'activity' or existing.payload<>payload then raise exception 'IDEMPOTENCY_MISMATCH';end if;return existing.result;end if;
 if p_action='start' or p_action='takeover' then
 if p_action='start' and a.session_id is not null and a.last_at>t-interval '120 seconds' then raise exception 'ACTIVE_ELSEWHERE';end if;
 if p_session is null then raise exception 'INVALID_SESSION';end if;
 update public.accounts set session_id=p_session,last_at=t,seq=0 where user_id=u;
 elsif p_action in('beat','pause','cancel') then
 if a.session_id is distinct from p_session or p_session is null or a.last_at<=t-interval '120 seconds' then raise exception 'SESSION_EXPIRED';end if;
 if p_seq<=a.seq then raise exception 'STALE_SEQUENCE';end if;
 if p_action in('beat','pause') and p_seq=a.seq+1 then delta:=greatest(0,floor(extract(epoch from(t-a.last_at))*1000))::bigint;if delta>90000 then delta:=0;end if;end if;
 update public.accounts set active_ms=active_ms+delta,last_at=t,seq=p_seq,session_id=case when p_action in('pause','cancel') then null else p_session end where user_id=u;
 else raise exception 'INVALID_ACTION';end if;
 result:=jsonb_build_object('balance',a.balance,'balanceRevision',a.balance_revision,'activeMs',a.active_ms+delta,'seq',case when p_action in('start','takeover') then 0 else p_seq end);
 insert into public.operations(user_id,id,kind,payload,result)values(u,p_operation,'activity',payload,result);return result;
end;$$;

create or replace function public.interest_change(p_action jsonb) returns int
language plpgsql security definer set search_path='' as $$
declare
  actor uuid:=auth.uid(); action_kind text:=p_action->>'type'; e jsonb:=p_action->'entry';
  item tinyme_interests.entries; eid uuid; author_name text; recipient uuid;
  reward int; daily_limit int; target_key text; day_key date:=(now() at time zone 'UTC')::date;
  fresh boolean; resulting_balance bigint;
begin
  if actor is null then raise exception 'Войди в аккаунт'; end if;
  perform pg_advisory_xact_lock(hashtextextended(actor::text,0));
  if action_kind='visibility' then
    if coalesce(p_action->>'category','') not in ('Кино и ТВ','Спорт','Музыка','Творчество','Игры и книги')
      or jsonb_typeof(p_action->'shared') is distinct from 'boolean' then raise exception 'Проверь настройки коллекции'; end if;
    update tinyme_interests.entries set shared=(p_action->>'shared')::boolean where owner=actor and entry->>'category'=p_action->>'category';
    return 0;
  elsif action_kind='save' then
    eid:=(e->>'id')::uuid;
    if nullif(trim(e->>'title'),'') is null or length(e->>'title')>120 or length(e->>'caption')>2000
       or octet_length(e::text)>16000 or coalesce(e->>'category','') not in ('Кино и ТВ','Спорт','Музыка','Творчество','Игры и книги','Дневник')
       then raise exception 'Проверь карточку'; end if;
    if coalesce(e->>'related','')<>'' and not exists(select 1 from tinyme_interests.entries where id::text=e->>'related' and owner=actor and id<>eid)
       then raise exception 'Связанная запись недоступна'; end if;
    select * into item from tinyme_interests.entries where id=eid;
    fresh:=not found;
    if not fresh and item.owner<>actor then raise exception 'Чужая запись'; end if;
    insert into tinyme_interests.entries(id,owner,entry,shared) values(eid,actor,e,coalesce((e->>'shared')::boolean,false))
      on conflict(id) do update set entry=excluded.entry,shared=excluded.shared where entries.owner=actor;
    if not found or not fresh or e->>'category'='Дневник' then return 0; end if;
    reward:=5; daily_limit:=1; target_key:=day_key::text;
  elsif action_kind='visit' then
    recipient:=(p_action->>'owner')::uuid;
    if recipient=actor or not exists(select 1 from public.community_profiles where user_id=recipient and is_public)
      then return 0; end if;
    reward:=1; daily_limit:=3; target_key:=recipient::text;
  elsif action_kind in ('like','reply') then
    eid:=(p_action->>'entry')::uuid;
    select * into item from tinyme_interests.entries where id=eid for share;
    if not found or (item.owner<>actor and (not item.shared or not exists(select 1 from public.community_profiles where user_id=item.owner and is_public)))
      then raise exception 'Запись недоступна'; end if;
    if action_kind='reply' and (nullif(trim(p_action->>'body'),'') is null or length(p_action->>'body')>1000) then raise exception 'Проверь текст'; end if;
    if action_kind='like' and p_action->>'active'='false' then
      delete from tinyme_interests.responses where entry=eid and author=actor and liked;
      return 0;
    end if;
    if exists(select 1 from tinyme_interests.responses where id=(p_action->>'id')::uuid
      or (action_kind='like' and entry=eid and author=actor and liked)) then return 0; end if;
    select name into author_name from public.community_profiles where user_id=actor and is_public;
    insert into tinyme_interests.responses(id,entry,author,name,body,liked)
      values((p_action->>'id')::uuid,eid,actor,coalesce(author_name,'Участник'),case when action_kind='reply' then trim(p_action->>'body') else '' end,action_kind='like');
    if item.owner=actor then return 0; end if;
    reward:=1;
    daily_limit:=case when action_kind='like' then 3 else 2 end;
    target_key:=eid::text;
  else raise exception 'Неизвестная операция'; end if;
  select coalesce((select case when (s.payload->'settings'->'socialRewards'->>action_kind) ~ '^[0-9]{1,7}$'
    then least(1000000,(s.payload->'settings'->'socialRewards'->>action_kind)::integer) end
    from public.studio_catalog_state s where s.scope='editor'),reward) into reward;
  if reward=0 then return 0; end if;
  if (select count(*) from tinyme_interests.credits where owner=actor and credits.kind=action_kind and day=day_key)>=daily_limit then return 0; end if;
  if action_kind in ('visit','reply') then
    if exists(select 1 from tinyme_interests.credits where owner=actor and kind=action_kind
      and awarded_at > now() - interval '5 minutes') then return 0; end if;
    target_key:=gen_random_uuid()::text;
  end if;
  insert into tinyme_interests.credits(owner,kind,target,day,amount) values(actor,action_kind,target_key,day_key,reward) on conflict do nothing;
  if not found then return 0; end if;
  perform public.bootstrap();
  update public.accounts set balance=balance+reward,balance_revision=balance_revision+1 where user_id=actor returning balance into resulting_balance;
  insert into public.wallet_ledger(user_id,operation_id,delta,balance_after) values(actor,gen_random_uuid(),reward,resulting_balance);
  return reward;
end $$;
