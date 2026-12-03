-- Private game saves belong to the signed-in account, independently of the browser.
create table public.player_saves (
  user_id uuid not null references auth.users(id) on delete cascade,
  section text not null check (section in ('progress','music')),
  revision integer not null default 1 check (revision > 0),
  value jsonb not null check (jsonb_typeof(value) = 'object' and octet_length(value::text) <= 1000000),
  primary key (user_id, section)
);
alter table public.player_saves enable row level security;
revoke all on public.player_saves from public, anon, authenticated;
grant select, insert, update on public.player_saves to authenticated;
create policy player_saves_owner on public.player_saves for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

create function public.save_player_state(save_section text, expected_revision integer, next_value jsonb)
returns integer language plpgsql security invoker set search_path = ''
as $$
declare saved integer;
begin
  if auth.uid() is null then raise exception 'UNAUTHORIZED' using errcode = '42501'; end if;
  update public.player_saves
  set value = next_value, revision = revision + 1
  where user_id = auth.uid() and section = save_section and revision = expected_revision
  returning revision into saved;
  if found then return saved; end if;
  if expected_revision = 0 then
    insert into public.player_saves (user_id, section, value) values (auth.uid(), save_section, next_value)
    on conflict do nothing returning revision into saved;
    if found then return saved; end if;
  end if;
  raise exception 'PLAYER_SAVE_CONFLICT' using errcode = '40001';
end;
$$;
revoke all on function public.save_player_state(text,integer,jsonb) from public, anon;
grant execute on function public.save_player_state(text,integer,jsonb) to authenticated;

update public.studio_catalog_state
set payload = jsonb_set(payload, '{settings}', '{"startingCoins":0,"reward":1}'::jsonb || (payload->'settings')),
    revision = revision + 1;
alter table public.studio_catalog_state add constraint studio_catalog_economy_valid check (
  coalesce(payload->'settings'->>'startingCoins','0') ~ '^([0-9]{1,6}|1000000)$'
  and coalesce(payload->'settings'->>'reward','1') ~ '^([0-9]{1,6}|1000000)$'
);

create table public.studio_activity_log (
  id bigint generated always as identity primary key,
  actor_id uuid references auth.users(id) on delete set null default auth.uid(),
  actor text not null default left(coalesce(nullif(auth.jwt()->'user_metadata'->>'name',''), 'Участник мастерской'), 120),
  action text not null check (length(action) between 1 and 500),
  at timestamptz not null default now()
);
alter table public.studio_activity_log enable row level security;
revoke all on public.studio_activity_log from public, anon, authenticated;
grant select (id, actor, action, at), insert (action) on public.studio_activity_log to authenticated;
create policy studio_activity_read on public.studio_activity_log for select to authenticated
  using ((select (tinyme_studio_private.current_access()->>'full')::boolean)
      or (select tinyme_studio_private.current_access()->'sections') <> '[]'::jsonb);
create policy studio_activity_write on public.studio_activity_log for insert to authenticated
  with check ((select (tinyme_studio_private.current_access()->>'full')::boolean)
      or (select tinyme_studio_private.current_access()->'sections') <> '[]'::jsonb);

create table public.studio_audio_tracks (
  id text primary key check (id like 'workshop-track:%'),
  metadata jsonb not null check (jsonb_typeof(metadata) = 'object' and metadata->>'id' = id),
  object_name text not null unique,
  published boolean not null
);
create table public.studio_audio_layout (
  singleton boolean primary key default true check (singleton),
  playlists jsonb not null check (jsonb_typeof(playlists) = 'array')
);
insert into public.studio_audio_layout(playlists) values ('[]');
alter table public.studio_audio_tracks enable row level security;
alter table public.studio_audio_layout enable row level security;
revoke all on public.studio_audio_tracks, public.studio_audio_layout from public, anon, authenticated;
grant select, insert, update, delete on public.studio_audio_tracks to authenticated;
grant select, update on public.studio_audio_layout to authenticated;
create policy studio_audio_published on public.studio_audio_tracks for select to authenticated using (published);
create policy studio_audio_full on public.studio_audio_tracks for all to authenticated
  using ((select (tinyme_studio_private.current_access()->>'full')::boolean))
  with check ((select (tinyme_studio_private.current_access()->>'full')::boolean));
create policy studio_audio_layout_read on public.studio_audio_layout for select to authenticated using (true);
create policy studio_audio_layout_update on public.studio_audio_layout for update to authenticated
  using ((select (tinyme_studio_private.current_access()->>'full')::boolean))
  with check ((select (tinyme_studio_private.current_access()->>'full')::boolean));

create function public.assign_studio_audio_playlist(track_ids text[], playlist_id text)
returns void language plpgsql security invoker set search_path = ''
as $$
begin
  if not (tinyme_studio_private.current_access()->>'full')::boolean then raise exception 'Full studio access required' using errcode='42501'; end if;
  update public.studio_audio_tracks set metadata=jsonb_set(metadata,'{playlistId}',coalesce(to_jsonb(playlist_id),'null'::jsonb))
  where id=any(track_ids);
end;
$$;
revoke all on function public.assign_studio_audio_playlist(text[],text) from public, anon;
grant execute on function public.assign_studio_audio_playlist(text[],text) to authenticated;

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('tinyme-studio-audio','tinyme-studio-audio',false,52428800,array['audio/mpeg','audio/wav','audio/ogg']);
create policy tinyme_studio_audio_read on storage.objects for select to authenticated
  using (bucket_id = 'tinyme-studio-audio' and exists (select 1 from public.studio_audio_tracks t where t.object_name = name));
create policy tinyme_studio_audio_manage on storage.objects for all to authenticated
  using (bucket_id = 'tinyme-studio-audio' and (select (tinyme_studio_private.current_access()->>'full')::boolean))
  with check (bucket_id = 'tinyme-studio-audio' and (select (tinyme_studio_private.current_access()->>'full')::boolean));

alter table public.inventory_items
  alter column x type numeric,
  add column wall_side text check (wall_side in ('left','right')),
  add column wall_height numeric check (wall_height between 0 and 245),
  add column product_snapshot jsonb;

create or replace function public.room_snapshot()
returns jsonb language sql security definer set search_path = ''
as $$
  select jsonb_build_object('version',1,'layoutVersion',a.layout_version,'appearance',a.appearance,
    'revision',a.revision,'balance',a.balance,'balanceRevision',a.balance_revision,'activeMs',a.active_ms,
    'items', coalesce((select jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
      'id',i.id,'productId',i.product_id,'rotation',i.rotation,'on',i.is_on,'color',i.color,
      'parentId',i.parent_id,'supportLevel',i.support_level,'wallSide',i.wall_side,'wallHeight',i.wall_height,
      'workshopProduct',i.product_snapshot
    )) || jsonb_build_object('x',i.x,'y',i.y) order by i.id)
      from public.inventory_items i where i.user_id = a.user_id), '[]'::jsonb))
  from public.accounts a where a.user_id = auth.uid();
$$;

create or replace function public.bootstrap()
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare owner_id uuid := auth.uid(); initial_coins integer;
begin
  if owner_id is null then raise exception 'UNAUTHORIZED'; end if;
  select least(1000000,greatest(0,coalesce((payload->'settings'->>'startingCoins')::integer,0))) into initial_coins
  from public.studio_catalog_state where scope = 'editor';
  insert into public.accounts(user_id, layout_version, balance) values (owner_id,1,coalesce(initial_coins,0)) on conflict do nothing;
  if found then
    insert into public.inventory_items(user_id,product_id,x,y,rotation,is_on) values
      (owner_id,'desk-oak',11,1,0,true),(owner_id,'chair-sage',12,4,180,true),(owner_id,'bed-cloud',1,7,0,true),
      (owner_id,'plant-monstera',21,2,0,true),(owner_id,'shelf-books',1,1,90,true),(owner_id,'rug-sunset',10,5,0,true),
      (owner_id,'sofa-moss',17,10,0,true),(owner_id,'record-warm',18,7,0,true),(owner_id,'lamp-honey',22,9,0,true),(owner_id,'plant-fern',6,13,0,true);
  end if;
  return public.room_snapshot();
end;
$$;

create or replace function public.room_command(p_operation uuid,p_kind text,p_payload jsonb)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  owner_id uuid := auth.uid(); wallet public.accounts; previous public.operations; selected public.inventory_items;
  legacy public.catalog_items; support public.inventory_items; support_catalog public.catalog_items;
  storefront jsonb; product jsonb; category_name text; snapshot jsonb; result jsonb;
  price integer; discount integer; today text := (now() at time zone 'UTC')::date::text;
  xx numeric; yy int; rot int; ww int; hh int; parent uuid; tier int; max_x int; max_y int;
  surface_name text; wall text; z numeric; poster_height int; support_kind text; size_height int;
begin
  if owner_id is null then raise exception 'UNAUTHORIZED'; end if;
  select a.* into wallet from public.accounts a where a.user_id = owner_id for update;
  if not found then raise exception 'BOOTSTRAP_REQUIRED'; end if;
  select o.* into previous from public.operations o where o.user_id = owner_id and o.id = p_operation;
  if found then
    if previous.kind <> p_kind or previous.payload <> p_payload then raise exception 'IDEMPOTENCY_MISMATCH'; end if;
    return previous.result;
  end if;

  if p_kind = 'purchase' then
    select payload into storefront from public.studio_catalog_state where scope = 'storefront';
    select item into product from jsonb_array_elements(storefront->'items') item where item->>'id' = p_payload->>'productId';
    if product is null or exists (
      select 1 from jsonb_array_elements(storefront->'collections') c
      where c->>'id' = product->>'collectionId' and (
        nullif(c->>'startsAt','') > today or nullif(c->>'endsAt','') < today)
    ) then raise exception 'NOT_FOUND'; end if;
    select coalesce(max((d->>'percent')::integer),0) into discount from jsonb_array_elements(storefront->'settings'->'discounts') d
    where d->>'target' in ('all', 'item:' || (product->>'id'), 'category:' || (product->>'categoryId'), 'collection:' || coalesce(product->>'collectionId','null'))
      and coalesce(nullif(d->>'startsAt',''),'0000') <= today and coalesce(nullif(d->>'endsAt',''),'9999') >= today;
    price := (product->>'price')::integer;
    if discount > 0 then price := greatest(1,round(price::numeric * (100-discount) / 100)); end if;
    if (p_payload->>'price')::int is distinct from price then raise exception 'PRICE_CHANGED'; end if;
    if wallet.balance < price then raise exception 'INSUFFICIENT_FUNDS'; end if;
    if (select count(*) from public.inventory_items where user_id=owner_id) >= 10000 then raise exception 'INVENTORY_LIMIT'; end if;
    select c->>'name' into category_name from jsonb_array_elements(storefront->'categories') c where c->>'id' = product->>'categoryId';
    snapshot := jsonb_strip_nulls(jsonb_build_object('id',product->'id','name',product->'name','category',category_name,
      'price',price,'w',product->'w','h',product->'h','kind',product->'kind','color',product->'color','surface',product->'surface',
      'image',product->'images'->0,'game',product->'game','decorHeight',product->'decorHeight',
      'collection',case when product->>'collectionId' in ('gaming','quiet-evening') then product->'collectionId' end));
    insert into public.inventory_items(user_id,product_id,product_snapshot) values (owner_id, product->>'id',snapshot);
    update public.accounts set balance=balance-price,balance_revision=balance_revision+1 where user_id=owner_id;
    insert into public.wallet_ledger(user_id,operation_id,delta,balance_after) values (owner_id,p_operation,-price,wallet.balance-price);
  else
    if (p_payload->>'revision')::bigint is distinct from wallet.revision then raise exception 'ROOM_VERSION_CONFLICT'; end if;
    if p_kind = 'appearance' then
      if not coalesce(jsonb_typeof(p_payload->'appearance') = 'object'
        and (p_payload->'appearance'->>'wallLeft') ~ '^#[0-9a-fA-F]{6}$'
        and (p_payload->'appearance'->>'wallRight') ~ '^#[0-9a-fA-F]{6}$'
        and (p_payload->'appearance'->>'floor') ~ '^#[0-9a-fA-F]{6}$',false) then raise exception 'INVALID_COLORS'; end if;
      update public.accounts set appearance=p_payload->'appearance' where user_id=owner_id;
    elsif p_kind in ('place','remove','toggle','color') then
      select * into selected from public.inventory_items where id=(p_payload->>'id')::uuid and user_id=owner_id;
      if not found then raise exception 'NOT_FOUND'; end if;
      select * into legacy from public.catalog_items where id=selected.product_id;
      product := coalesce(selected.product_snapshot,to_jsonb(legacy));
      if p_kind = 'color' then
        if not (p_payload ? 'color') or not coalesce(p_payload->'color' = 'null'::jsonb or (p_payload->>'color') ~ '^#[0-9a-fA-F]{6}$',false) then raise exception 'INVALID_FURNITURE_COLOR'; end if;
        update public.inventory_items set color=lower(p_payload->>'color') where user_id=owner_id and id=selected.id;
      elsif p_kind = 'toggle' then
        if product->>'kind' not in ('lamp','record') then raise exception 'NOT_INTERACTIVE'; end if;
        update public.inventory_items set is_on=not is_on where user_id=owner_id and id=selected.id;
      elsif p_kind = 'remove' then
        update public.inventory_items set x=null,y=null,parent_id=null,support_level=0 where user_id=owner_id and (id=selected.id or parent_id=selected.id);
      else
        xx := (p_payload->>'x')::numeric; yy := (p_payload->>'y')::int; rot := (p_payload->>'rotation')::int;
        if xx is null or xx::text in ('NaN','Infinity','-Infinity') or yy is null or rot is null or rot not in (0,90,180,270) then raise exception 'INVALID_PLACEMENT'; end if;
        surface_name := product->>'surface';
        parent := case when p_payload ? 'parentId' then (p_payload->>'parentId')::uuid else selected.parent_id end;
        tier := case when p_payload ? 'supportLevel' then (p_payload->>'supportLevel')::int when parent is distinct from selected.parent_id then 0 else selected.support_level end;
        if tier is null or tier not between 0 and 3 or (parent is null and tier <> 0) then raise exception 'INVALID_LEVEL'; end if;
        if selected.x is null and (select count(*) from public.inventory_items where user_id=owner_id and x is not null)>=200 then raise exception 'ROOM_LIMIT'; end if;

        if surface_name = 'wall' then
          wall := coalesce(p_payload->>'wallSide',selected.wall_side,'right');
          poster_height := case when product->>'game' is null and selected.product_id not like 'poster-%' then 55 else 80 end;
          z := coalesce((p_payload->>'wallHeight')::numeric,selected.wall_height,case when poster_height=80 then 100 else 120 end);
          ww := (product->>'w')::int;
          if parent is not null or yy<>0 or rot<>0 or wall not in ('left','right') or xx < 0 or
            xx+ww > (case when wall='left' then 16 else 24 end) or z<0 or z+poster_height>245 then raise exception 'OUT_OF_BOUNDS'; end if;
          if exists (
            select 1 from (values ('left',1.5,110,8.65,175),('left',1.5,167,8.65,232),
              ('left',8.98,154,11,220),('left',11.05,91,14.45,173),('right',12.15,17.5,23.15,223)) o(side,x0,z0,x1,z1)
            where o.side=wall and xx<o.x1 and xx+ww>o.x0 and z<o.z1 and z+poster_height>o.z0
          ) or exists (
            select 1 from public.inventory_items i join public.catalog_items c on c.id=i.product_id
            cross join lateral (select coalesce(i.product_snapshot->>'surface',c.surface) as mount,
              coalesce(i.wall_side,'right') as side,
              coalesce((i.product_snapshot->>'w')::int,c.w) as width,
              case when i.product_snapshot->>'game' is null and i.product_id not like 'poster-%' then 55 else 80 end as height) o
            cross join lateral (select coalesce(i.wall_height,case when o.height=80 then 100 else 120 end) as bottom) b
            where i.user_id=owner_id and i.id<>selected.id and i.x is not null and o.mount='wall'
              and z < b.bottom+o.height and z+poster_height>b.bottom
              and ((o.side=wall and xx<i.x+o.width and xx+ww>i.x) or (o.side<>wall and xx<.21 and i.x<.21))
          ) then raise exception 'COLLISION'; end if;
        else
          if xx<>trunc(xx) then raise exception 'INVALID_PLACEMENT'; end if;
          ww := (product->>(case when rot%180=0 then 'w' else 'h' end))::int;
          hh := (product->>(case when rot%180=0 then 'h' else 'w' end))::int;
          max_x := 24; max_y := 16;
          if parent is not null then
            if parent=selected.id or (product->>'kind'<>'collectible' and selected.product_id not in ('vase-branches','books-stories','lamp-table','plant-succulent','vase-mini')) then raise exception 'INVALID_SUPPORT'; end if;
            select * into support from public.inventory_items where id=parent and user_id=owner_id;
            if not found or support.parent_id is not null or support.x is null then raise exception 'INVALID_SUPPORT'; end if;
            select * into support_catalog from public.catalog_items where id=support.product_id;
            support_kind := coalesce(support.product_snapshot->>'kind',support_catalog.kind);
            if support_kind not in ('desk','coffee-table','dresser','shelf') then raise exception 'INVALID_SUPPORT'; end if;
            max_x := coalesce((support.product_snapshot->>'w')::int,support_catalog.w);
            max_y := coalesce((support.product_snapshot->>'h')::int,support_catalog.h);
            if support_kind = 'shelf' then
              max_x := max_x-1; max_y := 1;
              size_height := coalesce((product->>'decorHeight')::int,case selected.product_id when 'vase-branches' then 72 when 'books-stories' then 12 when 'lamp-table' then 42 when 'plant-succulent' then 26 when 'vase-mini' then 24 else 10000 end);
              if tier<3 and size_height>(case when tier=0 then 29 else 30 end) then raise exception 'TOO_TALL'; end if;
            else
              if tier<>0 then raise exception 'INVALID_LEVEL'; end if;
              if support_kind='desk' then max_y:=1; end if;
            end if;
          end if;
          if xx<0 or yy<0 or xx+ww>max_x or yy+hh>max_y then raise exception 'OUT_OF_BOUNDS'; end if;
          if exists (
            select 1 from public.inventory_items i join public.catalog_items c on c.id=i.product_id
            where i.user_id=owner_id and i.id<>selected.id and i.x is not null and i.parent_id is not distinct from parent
              and i.support_level=tier and coalesce(i.product_snapshot->>'surface',c.surface)=surface_name
              and xx<i.x+(case when i.rotation%180=0 then coalesce((i.product_snapshot->>'w')::int,c.w) else coalesce((i.product_snapshot->>'h')::int,c.h) end)
              and xx+ww>i.x and yy<i.y+(case when i.rotation%180=0 then coalesce((i.product_snapshot->>'h')::int,c.h) else coalesce((i.product_snapshot->>'w')::int,c.w) end) and yy+hh>i.y
          ) then raise exception 'COLLISION'; end if;
        end if;
        update public.inventory_items set x=xx,y=yy,rotation=rot,parent_id=parent,support_level=tier,wall_side=wall,wall_height=z
        where user_id=owner_id and id=selected.id;
      end if;
    else raise exception 'INVALID_COMMAND'; end if;
  end if;
  update public.accounts set revision=revision+1 where user_id=owner_id;
  result := public.room_snapshot();
  insert into public.operations(user_id,id,kind,payload,result) values (owner_id,p_operation,p_kind,p_payload,result);
  return result;
end;
$$;

-- Permit browser background timer batching; all elapsed time still comes from the server.
create or replace function public.activity(p_operation uuid,p_session uuid,p_action text,p_seq bigint) returns jsonb language plpgsql security definer set search_path='' as $$
declare reward_rate integer; u uuid:=auth.uid();a public.accounts;t timestamptz;delta bigint:=0;coins bigint:=0;result jsonb;existing public.operations;payload jsonb;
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
 coins:=floor((a.active_ms+delta)/60000.0)-floor(a.active_ms/60000.0);
 if coins>0 then
   select least(1000000,greatest(0,coalesce((s.payload->'settings'->>'reward')::integer,1)))
     into reward_rate from public.studio_catalog_state s where scope='editor';
   coins:=coins*coalesce(reward_rate,1);
 end if;
 update public.accounts set active_ms=active_ms+delta,balance=balance+coins,balance_revision=balance_revision+1,last_at=t,seq=p_seq,session_id=case when p_action in('pause','cancel') then null else p_session end where user_id=u;
 if coins>0 then insert into public.wallet_ledger(user_id,operation_id,delta,balance_after)values(u,p_operation,coins,a.balance+coins);end if;
 else raise exception 'INVALID_ACTION';end if;
 result:=jsonb_build_object('balance',a.balance+coins,'balanceRevision',a.balance_revision+case when p_action in('beat','pause','cancel') then 1 else 0 end,'activeMs',a.active_ms+delta,'seq',case when p_action in('start','takeover') then 0 else p_seq end);
 insert into public.operations(user_id,id,kind,payload,result)values(u,p_operation,'activity',payload,result);return result;
end;$$;
revoke all on function public.activity(uuid,uuid,text,bigint) from public,anon;
grant execute on function public.activity(uuid,uuid,text,bigint) to authenticated;
