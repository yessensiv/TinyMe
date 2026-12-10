-- Display only the chosen posting name. Never fall back to an email address.
create function tinyme_interests.posting_name(account_id uuid) returns text
language sql stable set search_path='' as $$
  select coalesce(
    (select left(trim(candidate), 50) from unnest(array[p.name,u.raw_user_meta_data->>'name',u.raw_user_meta_data->>'full_name']) with ordinality n(candidate,ord)
     where nullif(trim(candidate),'') is not null and candidate not like '%@%' order by ord limit 1),
    'Пользователь ' || left(u.id::text,6))
  from auth.users u left join public.community_profiles p on p.user_id=u.id where u.id=account_id
$$;
revoke all on function tinyme_interests.posting_name(uuid) from public, anon, authenticated;

alter table tinyme_interests.responses add column parent_id uuid references tinyme_interests.responses(id) on delete set null;
create index interest_responses_parent on tinyme_interests.responses(parent_id) where parent_id is not null;
create index interest_responses_entry on tinyme_interests.responses(entry);
create table tinyme_interests.comment_likes (
  comment_id uuid not null references tinyme_interests.responses on delete cascade,
  user_id uuid not null references auth.users on delete cascade,
  primary key(comment_id,user_id)
);
alter table tinyme_interests.comment_likes enable row level security;
create index interest_comment_likes_user on tinyme_interests.comment_likes(user_id);
update tinyme_interests.responses set name=tinyme_interests.posting_name(author) where not liked and name='Участник';

alter table public.review_comments add column parent_id uuid,
  add unique(review_id,id), add check(parent_id is distinct from id),
  add foreign key(review_id,parent_id) references public.review_comments(review_id,id) on delete set null (parent_id);
create index review_comments_parent on public.review_comments(parent_id) where parent_id is not null;
alter table public.review_comments add column author_name text;
alter table public.product_reviews add column author_name text;
create function tinyme_interests.stamp_author() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  new.author_name := tinyme_interests.posting_name(new.user_id);
  return new;
end;
$$;
revoke all on function tinyme_interests.stamp_author() from public,anon,authenticated;
create trigger review_comment_author before insert on public.review_comments for each row execute function tinyme_interests.stamp_author();
create trigger review_author before insert or update on public.product_reviews for each row execute function tinyme_interests.stamp_author();
update public.review_comments set author_name=tinyme_interests.posting_name(user_id);
update public.product_reviews set author_name=tinyme_interests.posting_name(user_id);

create table public.review_comment_likes (
  comment_id uuid not null references public.review_comments(id) on delete cascade,
  user_id uuid not null references auth.users on delete cascade, primary key(comment_id,user_id)
);
create index review_comment_likes_user on public.review_comment_likes(user_id);
alter table public.review_comment_likes enable row level security;
revoke all on public.review_comment_likes from public,anon,authenticated;
grant select on public.review_comment_likes to anon,authenticated;
grant insert,delete on public.review_comment_likes to authenticated;
create policy read_likes on public.review_comment_likes for select to anon,authenticated using(true);
create policy own_like on public.review_comment_likes for insert to authenticated with check(user_id=(select auth.uid()));
create policy remove_like on public.review_comment_likes for delete to authenticated using(user_id=(select auth.uid()));

create or replace function public.interest_change(p_action jsonb) returns int language plpgsql security definer set search_path='' as $$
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
  elsif action_kind in ('like','reply','commentLike','removeComment') then
    eid:=(p_action->>'entry')::uuid;
    select * into item from tinyme_interests.entries where id=eid for share;
    if not found or (item.owner<>actor and (not item.shared or not exists(select 1 from public.community_profiles where user_id=item.owner and is_public)))
      then raise exception 'Запись недоступна'; end if;
    if action_kind in ('commentLike','removeComment') then
      if not exists(select 1 from tinyme_interests.responses r where r.id=(p_action->>'commentId')::uuid and r.entry=eid and not r.liked) then
        raise exception 'Комментарий недоступен';
      end if;
      if action_kind='removeComment' then
        delete from tinyme_interests.responses where id=(p_action->>'commentId')::uuid and author=actor;
        if not found then raise exception 'Можно удалить только свой комментарий'; end if;
      elsif (p_action->>'active')::boolean then
        insert into tinyme_interests.comment_likes values((p_action->>'commentId')::uuid,actor) on conflict do nothing;
      else
        delete from tinyme_interests.comment_likes where comment_id=(p_action->>'commentId')::uuid and user_id=actor;
      end if;
      return 0;
    end if;
    if action_kind='reply' and p_action->>'parentId' is not null and not exists(
      select 1 from tinyme_interests.responses r where r.id=(p_action->>'parentId')::uuid and r.entry=eid and not r.liked
    ) then raise exception 'Исходный комментарий недоступен'; end if;
    if action_kind='reply' and (nullif(trim(p_action->>'body'),'') is null or length(p_action->>'body')>1000) then raise exception 'Проверь текст'; end if;
    if action_kind='like' and p_action->>'active'='false' then
      delete from tinyme_interests.responses where entry=eid and author=actor and liked;
      return 0;
    end if;
    if exists(select 1 from tinyme_interests.responses where id=(p_action->>'id')::uuid
      or (action_kind='like' and entry=eid and author=actor and liked)) then return 0; end if;
    author_name:=tinyme_interests.posting_name(actor);
    insert into tinyme_interests.responses(id,entry,author,name,body,liked,parent_id)
      values((p_action->>'id')::uuid,eid,actor,coalesce(author_name,'Участник'),case when action_kind='reply' then trim(p_action->>'body') else '' end,action_kind='like',case when action_kind='reply' then (p_action->>'parentId')::uuid end);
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

create or replace function public.interest_shelf(p_owner uuid) returns jsonb language sql stable security definer set search_path='' as $$
  with room_access as (
    select (p_owner=auth.uid() or exists(select 1 from public.community_profiles where user_id=p_owner and is_public)) as allowed
  ), visible as (
    select e.* from tinyme_interests.entries e where e.owner=p_owner and
      (e.owner=auth.uid() or (e.shared and exists(select 1 from public.community_profiles p where p.user_id=p_owner and p.is_public)))
  )
  select jsonb_build_object('entries',coalesce((select jsonb_agg((case when e.owner=auth.uid() then e.entry else e.entry-'trackId' end) || jsonb_build_object(
    'owner',e.owner,'created',e.created,'shared',e.shared,'related',coalesce(
      (select r.id::text from visible r where r.id::text=e.entry->>'related'),'')
  ) order by e.created desc) from visible e),'[]'::jsonb),
  'appearance',(select a.appearance from public.accounts a where a.user_id=p_owner and (select allowed from room_access)),
  'furniture',(select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
    'id',i.id,'productId',i.product_id,'x',i.x,'y',i.y,'rotation',i.rotation,'on',i.is_on,
    'color',i.color,'wallHeight',i.wall_height,'wallSide',i.wall_side,'parentId',i.parent_id,
    'supportLevel',i.support_level,'workshopProduct',i.product_snapshot)) order by i.id),'[]'::jsonb)
    from public.inventory_items i where i.user_id=p_owner and i.x is not null and i.y is not null
    having (select allowed from room_access)),
  'responses',coalesce((select jsonb_agg((to_jsonb(r)-'parent_id') || jsonb_build_object(
      'parentId',r.parent_id,'authorPublic',coalesce(p.is_public,false),'name',coalesce(nullif(p.name,''),r.name),
      'likeCount',(select count(*) from tinyme_interests.comment_likes l where l.comment_id=r.id),
      'likedByMe',exists(select 1 from tinyme_interests.comment_likes l where l.comment_id=r.id and l.user_id=auth.uid())
    ) order by r.created,r.id) from tinyme_interests.responses r left join public.community_profiles p on p.user_id=r.author and p.is_public and p.name not like '%@%'
    where r.entry in(select id from visible)),'[]'::jsonb))
$$;

create or replace function public.community_snapshot() returns jsonb language plpgsql stable security invoker set search_path='' as $$
declare
  viewer uuid := auth.uid();
  cart jsonb := '[]';
  favorites jsonb := '[]';
begin
  if viewer is not null then
    select coalesce(jsonb_agg(entry order by product_id), '[]') into cart
    from (select user_id, product_id, quantity from public.shopping_cart
          where user_id = viewer order by product_id limit 1000) entry;

    select coalesce(jsonb_agg(entry order by product_id), '[]') into favorites
    from (select user_id, product_id from public.product_favorites
          where user_id = viewer order by product_id limit 1000) entry;
  end if;

  return jsonb_build_object(
    'viewer', viewer,
    'community_profiles', (select coalesce(jsonb_agg(entry order by user_id), '[]')
      from (select user_id, name, bio, is_public from public.community_profiles order by user_id limit 1000) entry),
    'product_reviews', (select coalesce(jsonb_agg(entry order by id), '[]')
      from (select id, product_id, user_id, rating, body, author_name, created_at from public.product_reviews order by id limit 1000) entry),
    'review_comments', (select coalesce(jsonb_agg(entry order by id), '[]')
      from (select id, review_id, user_id, body, author_name, parent_id, created_at from public.review_comments order by id limit 1000) entry),
    'review_comment_likes', (select coalesce(jsonb_agg(entry order by comment_id,user_id),'[]')
      from (select comment_id,user_id from public.review_comment_likes order by comment_id,user_id limit 1000) entry),
    'review_likes', (select coalesce(jsonb_agg(entry order by review_id, user_id), '[]')
      from (select review_id, user_id from public.review_likes order by review_id, user_id limit 1000) entry),
    'product_selections', (select coalesce(jsonb_agg(entry order by id), '[]')
      from (select id, user_id, title, description, is_public from public.product_selections order by id limit 1000) entry),
    'selection_products', (select coalesce(jsonb_agg(entry order by selection_id, product_id), '[]')
      from (select selection_id, product_id from public.selection_products order by selection_id, product_id limit 1000) entry),
    'shopping_cart', cart,
    'product_favorites', favorites
  );
end;
$$;
