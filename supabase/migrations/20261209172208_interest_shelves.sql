-- Shelves and social activity are separate from historical skill data.
create schema if not exists tinyme_interests;
revoke all on schema tinyme_interests from public, anon, authenticated;

create table tinyme_interests.entries (
  id uuid primary key, owner uuid not null references auth.users on delete cascade,
  entry jsonb not null, shared boolean not null default false,
  created timestamptz not null default now()
);
create index interest_entries_owner on tinyme_interests.entries(owner);
create table tinyme_interests.responses (
  id uuid primary key, entry uuid not null references tinyme_interests.entries on delete cascade,
  author uuid not null references auth.users on delete cascade, name text not null,
  body text not null, liked boolean not null, created timestamptz not null default now()
);
create unique index interest_like_once on tinyme_interests.responses(author,entry) where liked;
create table tinyme_interests.credits (
  owner uuid not null references auth.users on delete cascade, kind text not null,
  target text not null, day date not null, amount integer not null, primary key(owner,kind,target)
);
alter table tinyme_interests.entries enable row level security;
alter table tinyme_interests.responses enable row level security;
alter table tinyme_interests.credits enable row level security;

create function public.interest_shelf(p_owner uuid) returns jsonb
language sql stable security definer set search_path='' as $$
  with visible as (
    select e.* from tinyme_interests.entries e where e.owner=p_owner and
      (e.owner=auth.uid() or (e.shared and exists(select 1 from public.community_profiles p where p.user_id=p_owner and p.is_public)))
  )
  select jsonb_build_object('entries',coalesce((select jsonb_agg((case when e.owner=auth.uid() then e.entry else e.entry-'trackId' end) || jsonb_build_object(
    'owner',e.owner,'created',e.created,'shared',e.shared,'related',coalesce(
      (select r.id::text from visible r where r.id::text=e.entry->>'related'),'')
  ) order by e.created desc) from visible e),'[]'::jsonb),
  'furniture',coalesce((select jsonb_agg(jsonb_build_object('id',i.id,'productId',i.product_id,'x',i.x,'y',i.y,
    'rotation',i.rotation,'on',i.is_on,'color',i.color,'wallHeight',i.wall_height,'wallSide',i.wall_side,'parentId',i.parent_id,
    'supportLevel',i.support_level,'workshopProduct',i.product_snapshot)) from public.inventory_items i
    where i.user_id=p_owner and i.x is not null and i.id::text in(select entry->>'shelf' from visible where shared)
    and (i.parent_id is null or i.parent_id::text in(select entry->>'shelf' from visible where shared))),'[]'::jsonb),
  'responses',coalesce((select jsonb_agg(to_jsonb(r)-'created' order by r.created) from tinyme_interests.responses r
    where r.entry in(select id from visible)),'[]'::jsonb))
$$;
create function public.interest_directory() returns jsonb
language sql stable security definer set search_path='' as $$
  select coalesce(jsonb_agg(jsonb_build_object('owner',owner,'label',
    concat_ws(' ',entry->>'category',entry->>'medium',entry->>'title',entry->>'tags'))),'[]'::jsonb)
  from tinyme_interests.entries e join public.community_profiles p on p.user_id=e.owner
  where shared and p.is_public
$$;

create function public.interest_change(p_action jsonb) returns int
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
    reward:=2; daily_limit:=3; target_key:=recipient::text;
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
    reward:=case when action_kind='like' then 1 else 2 end;
    daily_limit:=case when action_kind='like' then 3 else 2 end;
    target_key:=eid::text;
  else raise exception 'Неизвестная операция'; end if;
  if (select count(*) from tinyme_interests.credits where owner=actor and credits.kind=action_kind and day=day_key)>=daily_limit then return 0; end if;
  insert into tinyme_interests.credits values(actor,action_kind,target_key,day_key,reward) on conflict do nothing;
  if not found then return 0; end if;
  perform public.bootstrap();
  update public.accounts set balance=balance+reward,balance_revision=balance_revision+1 where user_id=actor returning balance into resulting_balance;
  insert into public.wallet_ledger(user_id,operation_id,delta,balance_after) values(actor,gen_random_uuid(),reward,resulting_balance);
  return reward;
end $$;

create function public.interest_music_prize(p_id text) returns void
language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); threshold int; title text; shade text; total numeric;
begin
  if actor is null then raise exception 'Войди в аккаунт'; end if;
  if p_id='record-gold' then threshold:=100000;title:='Золотой проигрыватель';shade:='#e4bb55';
  elsif p_id='record-copper' then threshold:=600;title:='Медный проигрыватель';shade:='#ba7853';
  else raise exception 'Неизвестная награда'; end if;
  perform 1 from public.accounts where user_id=actor for update;
  if not found then raise exception 'Открой комнату';end if;
  if exists(select 1 from public.inventory_items where user_id=actor and product_id=p_id) then return; end if;
  select sum(greatest(0,(s->>'seconds')::numeric)) into total from public.player_saves ps
    cross join lateral jsonb_array_elements(ps.value->'stats') s where ps.user_id=actor and section='music'
    and left(s->>'day',4)=to_char(now() at time zone 'UTC','YYYY');
  if coalesce(total,0)<threshold*60 then raise exception 'Недостаточно сохранённых минут';end if;
  insert into public.inventory_items(user_id,product_id,product_snapshot) values(actor,p_id,jsonb_build_object(
    'id',p_id,'name',title,'price',0,'kind','record','category','Музыка','w',2,'h',2,'surface','floor','color',shade));
  update public.accounts set revision=revision+1 where user_id=actor;
end $$;
revoke all on function public.interest_change(jsonb),public.interest_music_prize(text),public.interest_directory(),public.interest_shelf(uuid) from public,anon,authenticated;
grant execute on function public.interest_directory(),public.interest_shelf(uuid) to anon,authenticated;
grant execute on function public.interest_change(jsonb),public.interest_music_prize(text) to authenticated;

-- Extend both published and editable catalogs while preserving workshop customizations.
update public.studio_catalog_state s set revision=revision+1, payload=jsonb_set(payload,'{categories}', coalesce(payload->'categories','[]'::jsonb) || coalesce((select jsonb_agg(x) from jsonb_array_elements($seed$[{"id":"category-%D0%9A%D0%B8%D0%BD%D0%BE%20%D0%B8%20%D0%A2%D0%92","slug":"category-%D0%9A%D0%B8%D0%BD%D0%BE%20%D0%B8%20%D0%A2%D0%92","name":"Кино и ТВ","order":30,"isVisible":true,"icon":"◆","color":"#b1845a"},{"id":"category-%D0%A1%D0%BF%D0%BE%D1%80%D1%82","slug":"category-%D0%A1%D0%BF%D0%BE%D1%80%D1%82","name":"Спорт","order":31,"isVisible":true,"icon":"◆","color":"#e6dcca"},{"id":"category-%D0%A2%D0%B2%D0%BE%D1%80%D1%87%D0%B5%D1%81%D1%82%D0%B2%D0%BE","slug":"category-%D0%A2%D0%B2%D0%BE%D1%80%D1%87%D0%B5%D1%81%D1%82%D0%B2%D0%BE","name":"Творчество","order":32,"isVisible":true,"icon":"◆","color":"#7b946f"},{"id":"category-%D0%9C%D1%83%D0%B7%D1%8B%D0%BA%D0%B0","slug":"category-%D0%9C%D1%83%D0%B7%D1%8B%D0%BA%D0%B0","name":"Музыка","order":33,"isVisible":true,"icon":"◆","color":"#514a40"},{"id":"category-%D0%98%D0%B3%D1%80%D1%8B%20%D0%B8%20%D0%BA%D0%BD%D0%B8%D0%B3%D0%B8","slug":"category-%D0%98%D0%B3%D1%80%D1%8B%20%D0%B8%20%D0%BA%D0%BD%D0%B8%D0%B3%D0%B8","name":"Игры и книги","order":34,"isVisible":true,"icon":"◆","color":"#a19b82"}]$seed$::jsonb) x where not exists(select 1 from jsonb_array_elements(s.payload->'categories') old where old->>'id'=x->>'id')), '[]'::jsonb));
update public.studio_catalog_state s set revision=revision+1, payload=jsonb_set(payload,'{items}', coalesce(payload->'items','[]'::jsonb) || coalesce((select jsonb_agg(x) from jsonb_array_elements($seed$[{"id":"vhs-shelf","name":"Видеотека «Перемотка»","price":5,"w":3,"h":2,"kind":"shelf","color":"#b1845a","surface":"floor","categoryId":"category-%D0%9A%D0%B8%D0%BD%D0%BE%20%D0%B8%20%D0%A2%D0%92","collectionId":null,"description":"VHS · фильмы · сериалы · аниме · мультфильмы · телепередачи","images":[],"tags":["VHS","фильмы","сериалы","аниме","мультфильмы","телепередачи"],"isNew":true,"recommended":false,"limited":false,"isPublished":true,"isArchived":false,"createdAt":"2026-12-09","order":150},{"id":"vhs-tape","name":"Кассета VHS","price":8,"w":1,"h":1,"kind":"books","color":"#484753","surface":"floor","categoryId":"category-%D0%9A%D0%B8%D0%BD%D0%BE%20%D0%B8%20%D0%A2%D0%92","collectionId":null,"description":"кассеты · видео","images":[],"tags":["кассеты","видео"],"isNew":true,"recommended":false,"limited":false,"isPublished":true,"isArchived":false,"createdAt":"2026-12-09","order":151},{"id":"film-projector","name":"Домашний проектор","price":35,"w":2,"h":2,"kind":"record","color":"#7e8e83","surface":"floor","categoryId":"category-%D0%9A%D0%B8%D0%BD%D0%BE%20%D0%B8%20%D0%A2%D0%92","collectionId":null,"description":"кино · показы","images":[],"tags":["кино","показы"],"isNew":true,"recommended":false,"limited":false,"isPublished":true,"isArchived":false,"createdAt":"2026-12-09","order":152},{"id":"film-frame","name":"Афиша «Премьера»","price":12,"w":2,"h":1,"kind":"art","color":"#c87e5c","surface":"wall","categoryId":"category-%D0%9A%D0%B8%D0%BD%D0%BE%20%D0%B8%20%D0%A2%D0%92","collectionId":null,"description":"постеры · кино","images":[],"tags":["постеры","кино"],"isNew":true,"recommended":false,"limited":false,"isPublished":true,"isArchived":false,"createdAt":"2026-12-09","order":153},{"id":"match-ball","name":"Футбольный мяч","price":12,"w":1,"h":1,"kind":"vase","color":"#e6dcca","surface":"floor","categoryId":"category-%D0%A1%D0%BF%D0%BE%D1%80%D1%82","collectionId":null,"description":"футбол · команды","images":[],"tags":["футбол","команды"],"isNew":true,"recommended":false,"limited":false,"isPublished":true,"isArchived":false,"createdAt":"2026-12-09","order":154},{"id":"match-board","name":"Доска для билетов","price":18,"w":2,"h":1,"kind":"art","color":"#ad845c","surface":"wall","categoryId":"category-%D0%A1%D0%BF%D0%BE%D1%80%D1%82","collectionId":null,"description":"матчи · хоккей · баскетбол · теннис","images":[],"tags":["матчи","хоккей","баскетбол","теннис"],"isNew":true,"recommended":false,"limited":false,"isPublished":true,"isArchived":false,"createdAt":"2026-12-09","order":155},{"id":"team-scarf","name":"Шарф болельщика","price":10,"w":2,"h":1,"kind":"art","color":"#a24551","surface":"wall","categoryId":"category-%D0%A1%D0%BF%D0%BE%D1%80%D1%82","collectionId":null,"description":"футбол · команды","images":[],"tags":["футбол","команды"],"isNew":true,"recommended":false,"limited":false,"isPublished":true,"isArchived":false,"createdAt":"2026-12-09","order":156},{"id":"artist-case","name":"Витрина автора","price":25,"w":3,"h":2,"kind":"shelf","color":"#7b946f","surface":"floor","categoryId":"category-%D0%A2%D0%B2%D0%BE%D1%80%D1%87%D0%B5%D1%81%D1%82%D0%B2%D0%BE","collectionId":null,"description":"скульптуры · брелоки","images":[],"tags":["скульптуры","брелоки"],"isNew":true,"recommended":false,"limited":false,"isPublished":true,"isArchived":false,"createdAt":"2026-12-09","order":157},{"id":"artist-desk","name":"Стол художника","price":30,"w":4,"h":2,"kind":"desk","color":"#92816e","surface":"floor","categoryId":"category-%D0%A2%D0%B2%D0%BE%D1%80%D1%87%D0%B5%D1%81%D1%82%D0%B2%D0%BE","collectionId":null,"description":"рисование · шитьё","images":[],"tags":["рисование","шитьё"],"isNew":true,"recommended":false,"limited":false,"isPublished":true,"isArchived":false,"createdAt":"2026-12-09","order":158},{"id":"studio-speaker","name":"Колонка «Эфир»","price":20,"w":2,"h":2,"kind":"record","color":"#514a40","surface":"floor","categoryId":"category-%D0%9C%D1%83%D0%B7%D1%8B%D0%BA%D0%B0","collectionId":null,"description":"концерты · звук","images":[],"tags":["концерты","звук"],"isNew":true,"recommended":false,"limited":false,"isPublished":true,"isArchived":false,"createdAt":"2026-12-09","order":159},{"id":"vinyl-shelf","name":"Полка для винила","price":22,"w":3,"h":2,"kind":"shelf","color":"#735846","surface":"floor","categoryId":"category-%D0%9C%D1%83%D0%B7%D1%8B%D0%BA%D0%B0","collectionId":null,"description":"пластинки · альбомы","images":[],"tags":["пластинки","альбомы"],"isNew":true,"recommended":false,"limited":false,"isPublished":true,"isArchived":false,"createdAt":"2026-12-09","order":160},{"id":"reader-shelf","name":"Стеллаж для манги","price":24,"w":3,"h":2,"kind":"shelf","color":"#a19b82","surface":"floor","categoryId":"category-%D0%98%D0%B3%D1%80%D1%8B%20%D0%B8%20%D0%BA%D0%BD%D0%B8%D0%B3%D0%B8","collectionId":null,"description":"книги · манга · комиксы","images":[],"tags":["книги","манга","комиксы"],"isNew":true,"recommended":false,"limited":false,"isPublished":true,"isArchived":false,"createdAt":"2026-12-09","order":161},{"id":"boardgame-table","name":"Стол для настолок","price":35,"w":3,"h":2,"kind":"coffee-table","color":"#8e9c85","surface":"floor","categoryId":"category-%D0%98%D0%B3%D1%80%D1%8B%20%D0%B8%20%D0%BA%D0%BD%D0%B8%D0%B3%D0%B8","collectionId":null,"description":"настолки · игры","images":[],"tags":["настолки","игры"],"isNew":true,"recommended":false,"limited":false,"isPublished":true,"isArchived":false,"createdAt":"2026-12-09","order":162},{"id":"journal-book","name":"Личный дневник","price":5,"w":1,"h":1,"kind":"books","color":"#a07050","surface":"floor","categoryId":"category-%D0%98%D0%B3%D1%80%D1%8B%20%D0%B8%20%D0%BA%D0%BD%D0%B8%D0%B3%D0%B8","collectionId":null,"description":"дневник · записи","images":[],"tags":["дневник","записи"],"isNew":true,"recommended":false,"limited":false,"isPublished":true,"isArchived":false,"createdAt":"2026-12-09","order":163},{"id":"skate-rack","name":"Стойка для скейта","price":24,"w":2,"h":2,"kind":"desk","color":"#617a68","surface":"floor","categoryId":"category-%D0%A1%D0%BF%D0%BE%D1%80%D1%82","collectionId":null,"description":"Низкая деревянная стойка с декой и двумя парами колёс.","images":[],"tags":["скейтбординг","скейт"],"isNew":true,"recommended":false,"limited":false,"isPublished":true,"isArchived":false,"createdAt":"2026-12-09","order":164},{"id":"canvas-easel","name":"Мольберт с холстом","price":28,"w":2,"h":2,"kind":"desk","color":"#c9af86","surface":"floor","categoryId":"category-%D0%A2%D0%B2%D0%BE%D1%80%D1%87%D0%B5%D1%81%D1%82%D0%B2%D0%BE","collectionId":null,"description":"Холст для истории о последней работе. Привяжи рисунок через записи предмета.","images":[],"tags":["рисование","живопись"],"isNew":true,"recommended":false,"limited":false,"isPublished":true,"isArchived":false,"createdAt":"2026-12-09","order":165},{"id":"charm-stand","name":"Стенд для брелоков","price":15,"w":2,"h":2,"kind":"desk","color":"#ac8269","surface":"floor","categoryId":"category-%D0%A2%D0%B2%D0%BE%D1%80%D1%87%D0%B5%D1%81%D1%82%D0%B2%D0%BE","collectionId":null,"description":"Настольная перекладина с подвесками ручной работы.","images":[],"tags":["брелоки","рукоделие"],"isNew":true,"recommended":false,"limited":false,"isPublished":true,"isArchived":false,"createdAt":"2026-12-09","order":166},{"id":"dress-form","name":"Портновский манекен","price":32,"w":2,"h":2,"kind":"vase","color":"#c59783","surface":"floor","categoryId":"category-%D0%A2%D0%B2%D0%BE%D1%80%D1%87%D0%B5%D1%81%D1%82%D0%B2%D0%BE","collectionId":null,"description":"Тканевый манекен на стойке для коллекции сшитой одежды.","images":[],"tags":["шитьё","одежда"],"isNew":true,"recommended":false,"limited":false,"isPublished":true,"isArchived":false,"createdAt":"2026-12-09","order":167},{"id":"acoustic-guitar","name":"Акустическая гитара","price":45,"w":2,"h":2,"kind":"vase","color":"#be8b55","surface":"floor","categoryId":"category-%D0%9C%D1%83%D0%B7%D1%8B%D0%BA%D0%B0","collectionId":null,"description":"Гитара на подставке для песен и историй с репетиций.","images":[],"tags":["инструменты","гитара"],"isNew":true,"recommended":false,"limited":false,"isPublished":true,"isArchived":false,"createdAt":"2026-12-09","order":168},{"id":"retro-console","name":"Приставка «Пиксель»","price":27,"w":2,"h":2,"kind":"books","color":"#ada5a0","surface":"floor","categoryId":"category-%D0%98%D0%B3%D1%80%D1%8B%20%D0%B8%20%D0%BA%D0%BD%D0%B8%D0%B3%D0%B8","collectionId":null,"description":"Ретроприставка с картриджем и маленьким контроллером.","images":[],"tags":["видеоигры","консоль"],"isNew":true,"recommended":false,"limited":false,"isPublished":true,"isArchived":false,"createdAt":"2026-12-09","order":169}]$seed$::jsonb) x where not exists(select 1 from jsonb_array_elements(s.payload->'items') old where old->>'id'=x->>'id')), '[]'::jsonb));

-- Room inventory keeps a foreign key to the original catalog on early installations.
insert into public.catalog_items(id,name,price,w,h,surface,category,kind,color,description)
select item->>'id',item->>'name',(item->>'price')::int,(item->>'w')::int,(item->>'h')::int,item->>'surface',
  c->>'name',item->>'kind',item->>'color',item->>'description'
from public.studio_catalog_state s cross join lateral jsonb_array_elements(s.payload->'items') item
cross join lateral jsonb_array_elements(s.payload->'categories') c
where s.scope='storefront' and c->>'id'=item->>'categoryId' and item->>'id' in
('vhs-shelf','vhs-tape','film-projector','film-frame','match-ball','match-board','team-scarf','artist-case','artist-desk','studio-speaker','vinyl-shelf','reader-shelf','boardgame-table','journal-book','skate-rack','canvas-easel','charm-stand','dress-form','acoustic-guitar','retro-console')
on conflict(id) do nothing;
insert into public.catalog_items(id,name,price,w,h,surface,category,kind,color,archived)
values('record-gold','Золотой проигрыватель',0,2,2,'floor','Музыка','record','#e4bb55',true),
      ('record-copper','Медный проигрыватель',0,2,2,'floor','Музыка','record','#ba7853',true)
on conflict(id) do nothing;
