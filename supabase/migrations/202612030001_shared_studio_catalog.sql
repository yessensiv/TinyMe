-- A single versioned catalog feeds the workshop and the public storefront.
-- Legacy catalog_items rows remain as references for reviews and saved selections.
alter table public.catalog_items
  add column if not exists description text not null default '',
  add column if not exists category text not null default 'Мебель',
  add column if not exists kind text not null default 'chair',
  add column if not exists color text not null default '#a68b78',
  add column if not exists image text,
  add column if not exists archived boolean not null default false;

create table public.studio_catalog_state (
  scope text primary key check (scope in ('editor', 'storefront')),
  revision integer not null check (revision > 0),
  payload jsonb not null check (jsonb_typeof(payload) = 'object')
);
alter table public.studio_catalog_state enable row level security;
revoke all on public.studio_catalog_state from anon, authenticated;
grant select on public.studio_catalog_state to anon, authenticated;
grant insert, update on public.studio_catalog_state to authenticated;
create policy studio_catalog_public_read on public.studio_catalog_state for select to anon, authenticated
  using (scope = 'storefront');
create policy studio_catalog_admin_write on public.studio_catalog_state for all to authenticated
  using ((select auth.jwt()->'app_metadata'->>'role') = 'admin')
  with check ((select auth.jwt()->'app_metadata'->>'role') = 'admin');

-- These permissions also support local stacks without the optional community SQL.
grant insert, update on public.catalog_items to authenticated;
create policy studio_catalog_reference_insert on public.catalog_items for insert to authenticated
  with check ((select auth.jwt()->'app_metadata'->>'role') = 'admin');
create policy studio_catalog_reference_update on public.catalog_items for update to authenticated
  using ((select auth.jwt()->'app_metadata'->>'role') = 'admin')
  with check ((select auth.jwt()->'app_metadata'->>'role') = 'admin');

create function public.save_studio_catalog(expected_revision integer, next_catalog jsonb)
returns integer language plpgsql security invoker set search_path = ''
as $$
declare
  new_revision integer := expected_revision + 1;
  public_items jsonb;
  public_categories jsonb;
  public_collections jsonb;
  item_count integer;
  valid_count integer;
begin
  if current_user in ('anon', 'authenticated')
    and (select auth.jwt()->'app_metadata'->>'role') is distinct from 'admin' then
    raise exception 'Administrator access required' using errcode = '42501';
  end if;

  if jsonb_typeof(next_catalog->'items') is distinct from 'array'
    or jsonb_typeof(next_catalog->'categories') is distinct from 'array'
    or jsonb_typeof(next_catalog->'collections') is distinct from 'array'
    or jsonb_typeof(next_catalog->'settings') is distinct from 'object' then
    raise exception 'Invalid catalog';
  end if;

  -- Validate stable identifiers, including references from products to groups.
  if exists (
    select 1 from (
      select entry->>'id' as id from jsonb_array_elements(next_catalog->'categories') as entry
      union all
      select entry->>'id' from jsonb_array_elements(next_catalog->'collections') as entry
    ) as groups where id is null or id = ''
  ) or exists (
    select 1 from jsonb_array_elements(next_catalog->'categories') as entry
    group by entry->>'id' having count(*) > 1
  ) or exists (
    select 1 from jsonb_array_elements(next_catalog->'collections') as entry
    group by entry->>'id' having count(*) > 1
  ) then raise exception 'Invalid category or collection identifier'; end if;

  select count(*), count(distinct entry->>'id') into item_count, valid_count
  from jsonb_array_elements(next_catalog->'items') as entry;
  if item_count <> valid_count or exists (
    select 1 from jsonb_array_elements(next_catalog->'items') as entry
    where coalesce(entry->>'id','') !~ '^[A-Za-z0-9][A-Za-z0-9:_-]{0,149}$'
      or not exists (select 1 from jsonb_array_elements(next_catalog->'categories') as category
                    where category->>'id' = entry->>'categoryId')
      or (entry->>'collectionId' is not null and not exists (
          select 1 from jsonb_array_elements(next_catalog->'collections') as collection
          where collection->>'id' = entry->>'collectionId'))
  ) then raise exception 'Invalid product identifier or group reference'; end if;

  insert into public.studio_catalog_state as state (scope, revision, payload)
  values ('editor', new_revision, next_catalog)
  on conflict (scope) do update set revision = excluded.revision, payload = excluded.payload
  where state.revision = expected_revision;
  if not found then
    raise exception 'Catalog revision changed' using errcode = '40001';
  end if;

  select coalesce(jsonb_agg(entry order by ordinal), '[]'::jsonb) into public_categories
  from jsonb_array_elements(next_catalog->'categories') with ordinality as rows(entry, ordinal)
  where entry->'isVisible' = 'true'::jsonb;
  select coalesce(jsonb_agg(entry order by ordinal), '[]'::jsonb) into public_collections
  from jsonb_array_elements(next_catalog->'collections') with ordinality as rows(entry, ordinal)
  where entry->'isVisible' = 'true'::jsonb;
  select coalesce(jsonb_agg(entry order by ordinal), '[]'::jsonb) into public_items
  from jsonb_array_elements(next_catalog->'items') with ordinality as rows(entry, ordinal)
  where entry->'isPublished' = 'true'::jsonb and entry->'isArchived' = 'false'::jsonb
    and exists (select 1 from jsonb_array_elements(public_categories) as category
                where category->>'id' = entry->>'categoryId')
    and (entry->>'collectionId' is null or exists (
      select 1 from jsonb_array_elements(public_collections) as collection
      where collection->>'id' = entry->>'collectionId'
    ));

  -- Keep foreign keys intact. Only already public or published data goes in legacy rows.
  update public.catalog_items as legacy set archived = true
  where not legacy.archived and not exists (
    select 1 from jsonb_array_elements(public_items) as entry where entry->>'id' = legacy.id
  );
  insert into public.catalog_items(id, name, description, category, price, w, h, surface, kind, color, image, archived)
  select entry->>'id', entry->>'name', coalesce(entry->>'description',''), left(category->>'name',60),
    (entry->>'price')::integer, (entry->>'w')::integer, (entry->>'h')::integer,
    entry->>'surface', entry->>'kind', entry->>'color', entry->'images'->>0, false
  from jsonb_array_elements(public_items) as entry
  join jsonb_array_elements(public_categories) as category on category->>'id' = entry->>'categoryId'
  on conflict (id) do update set name = excluded.name, description = excluded.description,
    category = excluded.category, price = excluded.price, w = excluded.w, h = excluded.h,
    surface = excluded.surface, kind = excluded.kind, color = excluded.color, image = excluded.image,
    archived = false;

  insert into public.studio_catalog_state (scope, revision, payload)
  values ('storefront', new_revision, jsonb_build_object(
    'items', public_items, 'categories', public_categories,
    'collections', public_collections, 'settings', next_catalog->'settings'
  ))
  on conflict (scope) do update set revision = excluded.revision, payload = excluded.payload;
  return new_revision;
end;
$$;

revoke all on function public.save_studio_catalog(integer, jsonb) from public, anon;
grant execute on function public.save_studio_catalog(integer, jsonb) to authenticated;

-- Bootstrap once from the packaged room catalogue and the existing hosted rows.
-- Existing hosted values win for the fields previously editable in the community.
do $seed$
declare
  defaults jsonb := $catalog${"categories":[{"id":"category-%D0%9C%D0%B5%D0%B1%D0%B5%D0%BB%D1%8C","slug":"category-%D0%9C%D0%B5%D0%B1%D0%B5%D0%BB%D1%8C","name":"Мебель","order":0,"isVisible":true,"icon":"◆","color":"#eeb592"},{"id":"category-%D0%A1%D0%B2%D0%B5%D1%82","slug":"category-%D0%A1%D0%B2%D0%B5%D1%82","name":"Свет","order":1,"isVisible":true,"icon":"◆","color":"#eeb592"},{"id":"category-%D0%A0%D0%B0%D1%81%D1%82%D0%B5%D0%BD%D0%B8%D1%8F","slug":"category-%D0%A0%D0%B0%D1%81%D1%82%D0%B5%D0%BD%D0%B8%D1%8F","name":"Растения","order":2,"isVisible":true,"icon":"◆","color":"#eeb592"},{"id":"category-%D0%A2%D0%B5%D0%BA%D1%81%D1%82%D0%B8%D0%BB%D1%8C","slug":"category-%D0%A2%D0%B5%D0%BA%D1%81%D1%82%D0%B8%D0%BB%D1%8C","name":"Текстиль","order":3,"isVisible":true,"icon":"◆","color":"#eeb592"},{"id":"category-%D0%94%D0%B5%D0%BA%D0%BE%D1%80","slug":"category-%D0%94%D0%B5%D0%BA%D0%BE%D1%80","name":"Декор","order":4,"isVisible":true,"icon":"◆","color":"#eeb592"},{"id":"category-%D0%A4%D0%B8%D0%B3%D1%83%D1%80%D0%BA%D0%B8","slug":"category-%D0%A4%D0%B8%D0%B3%D1%83%D1%80%D0%BA%D0%B8","name":"Фигурки","order":5,"isVisible":true,"icon":"◆","color":"#eeb592"},{"id":"category-%D0%9F%D0%BE%D1%81%D1%82%D0%B5%D1%80%D1%8B","slug":"category-%D0%9F%D0%BE%D1%81%D1%82%D0%B5%D1%80%D1%8B","name":"Постеры","order":6,"isVisible":true,"icon":"◆","color":"#eeb592"}],"collections":[{"id":"gaming","slug":"gaming","name":"Игровая коллекция","order":0,"isVisible":true,"description":"","cover":"","startsAt":"","endsAt":""},{"id":"quiet-evening","slug":"quiet-evening","name":"Тихий вечер","order":1,"isVisible":true,"description":"","cover":"","startsAt":"","endsAt":""}],"settings":{"discounts":[],"showNew":true,"newDays":14,"blocks":["Каталог","Коллекции","Новинки"]},"items":[
{"id":"desk-oak","name":"Дубовый стол","price":30,"w":4,"h":2,"kind":"desk","color":"#bd8854","surface":"floor","categoryId":"category-%D0%9C%D0%B5%D0%B1%D0%B5%D0%BB%D1%8C","collectionId":null,"description":"Светлый рабочий стол с двумя мониторами, клавиатурой и кружкой. Подходит для рабочего уголка жителя.","images":[],"tags":[],"isNew":false,"recommended":false,"limited":false,"isPublished":true,"isArchived":false,"createdAt":"","order":0},
{"id":"chair-sage","name":"Стул «Шалфей»","price":20,"w":2,"h":2,"kind":"chair","color":"#82977b","surface":"floor","categoryId":"category-%D0%9C%D0%B5%D0%B1%D0%B5%D0%BB%D1%8C","collectionId":null,"description":"Стул с шалфейной обивкой. Поставь его перед рабочим столом, чтобы житель мог сесть за компьютер.","images":[],"tags":[],"isNew":false,"recommended":false,"limited":false,"isPublished":true,"isArchived":false,"createdAt":"","order":1},
{"id":"bed-cloud","name":"Кровать «Облако»","price":60,"w":4,"h":5,"kind":"bed","color":"#e0c4a2","surface":"floor","categoryId":"category-%D0%9C%D0%B5%D0%B1%D0%B5%D0%BB%D1%8C","collectionId":null,"description":"Кровать со светлым постельным бельём для спальной зоны. Можно дополнить её ковром и лампой для мягкого света.","images":[],"tags":[],"isNew":false,"recommended":false,"limited":false,"isPublished":true,"isArchived":false,"createdAt":"","order":2},
{"id":"lamp-honey","name":"Лампа «Мёд»","price":20,"w":1,"h":1,"kind":"lamp","color":"#d9a757","surface":"floor","categoryId":"category-%D0%A1%D0%B2%D0%B5%D1%82","collectionId":null,"description":"Напольная лампа медового оттенка. Поставь её рядом с креслом и нажми на лампу в комнате, чтобы включить свет.","images":[],"tags":[],"isNew":false,"recommended":false,"limited":false,"isPublished":true,"isArchived":false,"createdAt":"","order":3},
{"id":"plant-monstera","name":"Монстера","price":10,"w":2,"h":2,"kind":"plant","color":"#668962","surface":"floor","categoryId":"category-%D0%A0%D0%B0%D1%81%D1%82%D0%B5%D0%BD%D0%B8%D1%8F","collectionId":null,"description":"Крупное растение с широкими листьями. Поставь его у окна или используй, чтобы обозначить границу между зонами комнаты.","images":[],"tags":[],"isNew":false,"recommended":false,"limited":false,"isPublished":true,"isArchived":false,"createdAt":"","order":4},
{"id":"rug-sunset","name":"Ковёр «Закат»","price":15,"w":6,"h":4,"kind":"rug","color":"#bd795f","surface":"rug","categoryId":"category-%D0%A2%D0%B5%D0%BA%D1%81%D1%82%D0%B8%D0%BB%D1%8C","collectionId":null,"description":"Ковёр тёплого терракотового оттенка. На нём можно собрать зону отдыха с диваном и столиком.","images":[],"tags":[],"isNew":false,"recommended":false,"limited":false,"isPublished":true,"isArchived":false,"createdAt":"","order":5},
{"id":"shelf-books","name":"Книжная полка","price":45,"w":4,"h":2,"kind":"shelf","color":"#b58250","surface":"floor","categoryId":"category-%D0%9C%D0%B5%D0%B1%D0%B5%D0%BB%D1%8C","collectionId":null,"description":"Широкий книжный стеллаж с тремя полками. Книги и миниатюры можно расставить на разных ярусах.","images":[],"tags":[],"isNew":false,"recommended":false,"limited":false,"isPublished":true,"isArchived":false,"createdAt":"","order":6},
{"id":"art-sun","name":"Солнечный день","price":5,"w":2,"h":1,"kind":"art","color":"#e8b66f","surface":"wall","categoryId":"category-%D0%94%D0%B5%D0%BA%D0%BE%D1%80","collectionId":null,"description":"Настенная картина в тёплых солнечных тонах. Её можно повесить над диваном или рабочим столом.","images":[],"tags":[],"isNew":false,"recommended":false,"limited":false,"isPublished":true,"isArchived":false,"createdAt":"","order":7},
{"id":"sofa-moss","name":"Диван «Мох»","price":70,"w":5,"h":3,"kind":"sofa","color":"#7f9675","surface":"floor","categoryId":"category-%D0%9C%D0%B5%D0%B1%D0%B5%D0%BB%D1%8C","collectionId":null,"description":"Диван с обивкой оттенка мха. Вместе с ковром и столиком помогает оформить зону отдыха.","images":[],"tags":[],"isNew":false,"recommended":false,"limited":false,"isPublished":true,"isArchived":false,"createdAt":"","order":8},
{"id":"record-warm","name":"Проигрыватель","price":25,"w":2,"h":2,"kind":"record","color":"#ad775c","surface":"floor","categoryId":"category-%D0%94%D0%B5%D0%BA%D0%BE%D1%80","collectionId":null,"description":"Проигрыватель с деревянной отделкой. Его можно включить в комнате, а житель может подойти послушать музыку.","images":[],"tags":[],"isNew":false,"recommended":false,"limited":false,"isPublished":true,"isArchived":false,"createdAt":"","order":9},
{"id":"desk-walnut","name":"Ореховый стол","price":40,"w":4,"h":2,"kind":"desk","color":"#956947","surface":"floor","categoryId":"category-%D0%9C%D0%B5%D0%B1%D0%B5%D0%BB%D1%8C","collectionId":null,"description":"Рабочий стол с тёмной столешницей, двумя мониторами и клавиатурой. Его можно поставить рядом со стулом, чтобы обустроить рабочее место.","images":[],"tags":[],"isNew":false,"recommended":false,"limited":false,"isPublished":true,"isArchived":false,"createdAt":"","order":10},
{"id":"chair-clay","name":"Стул «Глина»","price":25,"w":2,"h":2,"kind":"chair","color":"#be8973","surface":"floor","categoryId":"category-%D0%9C%D0%B5%D0%B1%D0%B5%D0%BB%D1%8C","collectionId":null,"description":"Стул с обивкой тёплого глиняного оттенка. Подходит для рабочего уголка или отдельного места для отдыха.","images":[],"tags":[],"isNew":false,"recommended":false,"limited":false,"isPublished":true,"isArchived":false,"createdAt":"","order":11},
{"id":"bed-sage","name":"Кровать «Лён»","price":80,"w":4,"h":5,"kind":"bed","color":"#94a58b","surface":"floor","categoryId":"category-%D0%9C%D0%B5%D0%B1%D0%B5%D0%BB%D1%8C","collectionId":null,"description":"Кровать в приглушённом зелёном цвете. Хорошо сочетается с растениями и светлой мебелью.","images":[],"tags":[],"isNew":false,"recommended":false,"limited":false,"isPublished":true,"isArchived":false,"createdAt":"","order":12},
{"id":"lamp-cream","name":"Лампа «Ваниль»","price":30,"w":1,"h":1,"kind":"lamp","color":"#e7d6a7","surface":"floor","categoryId":"category-%D0%A1%D0%B2%D0%B5%D1%82","collectionId":null,"description":"Светлая напольная лампа для спальной зоны или уголка для чтения. Включается нажатием в комнате.","images":[],"tags":[],"isNew":false,"recommended":false,"limited":false,"isPublished":true,"isArchived":false,"createdAt":"","order":13},
{"id":"plant-olive","name":"Олива","price":20,"w":2,"h":2,"kind":"plant","color":"#879565","surface":"floor","categoryId":"category-%D0%A0%D0%B0%D1%81%D1%82%D0%B5%D0%BD%D0%B8%D1%8F","collectionId":null,"description":"Напольное растение с приглушённой зеленью. Подходит для свободного угла рядом с мебелью.","images":[],"tags":[],"isNew":false,"recommended":false,"limited":false,"isPublished":true,"isArchived":false,"createdAt":"","order":14},
{"id":"plant-fern","name":"Папоротник","price":15,"w":2,"h":2,"kind":"plant","color":"#588473","surface":"floor","categoryId":"category-%D0%A0%D0%B0%D1%81%D1%82%D0%B5%D0%BD%D0%B8%D1%8F","collectionId":null,"description":"Пышный папоротник в горшке. Добавляет зелени в уголок для чтения или рядом с окном.","images":[],"tags":[],"isNew":false,"recommended":false,"limited":false,"isPublished":true,"isArchived":false,"createdAt":"","order":15},
{"id":"rug-oat","name":"Ковёр «Овёс»","price":20,"w":6,"h":4,"kind":"rug","color":"#c6b98e","surface":"rug","categoryId":"category-%D0%A2%D0%B5%D0%BA%D1%81%D1%82%D0%B8%D0%BB%D1%8C","collectionId":null,"description":"Светлый ковёр овсяного оттенка. Подходит для зоны у кровати или гостиной.","images":[],"tags":[],"isNew":false,"recommended":false,"limited":false,"isPublished":true,"isArchived":false,"createdAt":"","order":16},
{"id":"rug-sage","name":"Ковёр «Сад»","price":25,"w":5,"h":3,"kind":"rug","color":"#879f88","surface":"rug","categoryId":"category-%D0%A2%D0%B5%D0%BA%D1%81%D1%82%D0%B8%D0%BB%D1%8C","collectionId":null,"description":"Приглушённый зелёный ковёр для зоны отдыха. На него можно ставить напольную мебель.","images":[],"tags":[],"isNew":false,"recommended":false,"limited":false,"isPublished":true,"isArchived":false,"createdAt":"","order":17},
{"id":"art-moon","name":"Тихая луна","price":10,"w":2,"h":1,"kind":"art","color":"#8c9da0","surface":"wall","categoryId":"category-%D0%94%D0%B5%D0%BA%D0%BE%D1%80","collectionId":null,"description":"Настенная картина в прохладных вечерних тонах. Подходит для стены у кровати или уголка для чтения.","images":[],"tags":[],"isNew":false,"recommended":false,"limited":false,"isPublished":true,"isArchived":false,"createdAt":"","order":18},
{"id":"shelf-light","name":"Светлая полка","price":55,"w":3,"h":2,"kind":"shelf","color":"#d6b88b","surface":"floor","categoryId":"category-%D0%9C%D0%B5%D0%B1%D0%B5%D0%BB%D1%8C","collectionId":null,"description":"Узкий стеллаж из светлого дерева. Подойдёт для небольшой коллекции фигурок, книг и растений.","images":[],"tags":[],"isNew":false,"recommended":false,"limited":false,"isPublished":true,"isArchived":false,"createdAt":"","order":19},
{"id":"armchair-boucle","name":"Кресло «Букле»","price":45,"w":3,"h":3,"kind":"armchair","color":"#d8c8b3","surface":"floor","categoryId":"category-%D0%9C%D0%B5%D0%B1%D0%B5%D0%BB%D1%8C","collectionId":"quiet-evening","description":"Светлое кресло с мягкой фактурой. Поставь рядом торшер, чтобы обустроить место для отдыха и чтения.","images":[],"tags":[],"isNew":false,"recommended":false,"limited":false,"isPublished":true,"isArchived":false,"createdAt":"","order":20},
{"id":"table-tea","name":"Столик «Чайный час»","price":30,"w":3,"h":2,"kind":"coffee-table","color":"#a77e60","surface":"floor","categoryId":"category-%D0%9C%D0%B5%D0%B1%D0%B5%D0%BB%D1%8C","collectionId":"quiet-evening","description":"Низкий столик для зоны отдыха. На столешницу можно поставить вазу, книги или фигурки.","images":[],"tags":[],"isNew":false,"recommended":false,"limited":false,"isPublished":true,"isArchived":false,"createdAt":"","order":21},
{"id":"dresser-walnut","name":"Комод «Орех»","price":50,"w":4,"h":2,"kind":"dresser","color":"#926c55","surface":"floor","categoryId":"category-%D0%9C%D0%B5%D0%B1%D0%B5%D0%BB%D1%8C","collectionId":"quiet-evening","description":"Комод тёплого орехового оттенка. Верхнюю поверхность можно использовать для настольного света и декора.","images":[],"tags":[],"isNew":false,"recommended":false,"limited":false,"isPublished":true,"isArchived":false,"createdAt":"","order":22},
{"id":"ottoman-knit","name":"Пуф «Карамель»","price":18,"w":2,"h":2,"kind":"ottoman","color":"#c49879","surface":"floor","categoryId":"category-%D0%9C%D0%B5%D0%B1%D0%B5%D0%BB%D1%8C","collectionId":"quiet-evening","description":"Вязаный пуф карамельного оттенка. Дополняет кресло или диван в зоне отдыха.","images":[],"tags":[],"isNew":false,"recommended":false,"limited":false,"isPublished":true,"isArchived":false,"createdAt":"","order":23},
{"id":"vase-branches","name":"Ваза «Тихий сад»","price":12,"w":1,"h":1,"kind":"vase","color":"#bec6ae","surface":"floor","categoryId":"category-%D0%94%D0%B5%D0%BA%D0%BE%D1%80","collectionId":"quiet-evening","description":"Высокая ваза с декоративными ветками. Подходит для стола, комода или верха стеллажа.","images":[],"tags":[],"isNew":false,"recommended":false,"limited":false,"isPublished":true,"isArchived":false,"createdAt":"","order":24},
{"id":"lamp-petal","name":"Торшер «Лепесток»","price":35,"w":2,"h":2,"kind":"lamp","color":"#edcfac","surface":"floor","categoryId":"category-%D0%A1%D0%B2%D0%B5%D1%82","collectionId":"quiet-evening","description":"Торшер со светлым абажуром для гостиной. Его можно включать и выключать прямо в комнате.","images":[],"tags":[],"isNew":false,"recommended":false,"limited":false,"isPublished":true,"isArchived":false,"createdAt":"","order":25},
{"id":"figure-alexander","name":"Александр · Elden Ring","game":"Elden Ring","price":28,"color":"#ba7956","decorHeight":28,"w":1,"h":1,"kind":"collectible","surface":"floor","categoryId":"category-%D0%A4%D0%B8%D0%B3%D1%83%D1%80%D0%BA%D0%B8","collectionId":"gaming","description":"","images":[],"tags":[],"isNew":false,"recommended":false,"limited":false,"isPublished":true,"isArchived":false,"createdAt":"","order":26},
{"id":"figure-ranni","name":"Ранни · Elden Ring","game":"Elden Ring","price":35,"color":"#a2b8d9","decorHeight":29,"w":1,"h":1,"kind":"collectible","surface":"floor","categoryId":"category-%D0%A4%D0%B8%D0%B3%D1%83%D1%80%D0%BA%D0%B8","collectionId":"gaming","description":"","images":[],"tags":[],"isNew":false,"recommended":false,"limited":false,"isPublished":true,"isArchived":false,"createdAt":"","order":27},
{"id":"relic-rune","name":"Золотая руна · Elden Ring","game":"Elden Ring","price":18,"color":"#d4b36a","decorHeight":25,"w":1,"h":1,"kind":"collectible","surface":"floor","categoryId":"category-%D0%A4%D0%B8%D0%B3%D1%83%D1%80%D0%BA%D0%B8","collectionId":"gaming","description":"","images":[],"tags":[],"isNew":false,"recommended":false,"limited":false,"isPublished":true,"isArchived":false,"createdAt":"","order":28},
{"id":"figure-wolf","name":"Волк · Sekiro","game":"Sekiro","price":35,"color":"#b67850","decorHeight":29,"w":1,"h":1,"kind":"collectible","surface":"floor","categoryId":"category-%D0%A4%D0%B8%D0%B3%D1%83%D1%80%D0%BA%D0%B8","collectionId":"gaming","description":"","images":[],"tags":[],"isNew":false,"recommended":false,"limited":false,"isPublished":true,"isArchived":false,"createdAt":"","order":29},
{"id":"figure-idol","name":"Идол резчика · Sekiro","game":"Sekiro","price":24,"color":"#87c6be","decorHeight":26,"w":1,"h":1,"kind":"collectible","surface":"floor","categoryId":"category-%D0%A4%D0%B8%D0%B3%D1%83%D1%80%D0%BA%D0%B8","collectionId":"gaming","description":"","images":[],"tags":[],"isNew":false,"recommended":false,"limited":false,"isPublished":true,"isArchived":false,"createdAt":"","order":30},
{"id":"relic-katana","name":"Катана на подставке · Sekiro","game":"Sekiro","price":22,"color":"#bca990","decorHeight":19,"w":1,"h":1,"kind":"collectible","surface":"floor","categoryId":"category-%D0%A4%D0%B8%D0%B3%D1%83%D1%80%D0%BA%D0%B8","collectionId":"gaming","description":"","images":[],"tags":[],"isNew":false,"recommended":false,"limited":false,"isPublished":true,"isArchived":false,"createdAt":"","order":31},
{"id":"figure-agent","name":"Агент CT · CS2","game":"CS2","price":32,"color":"#748ca8","decorHeight":29,"w":1,"h":1,"kind":"collectible","surface":"floor","categoryId":"category-%D0%A4%D0%B8%D0%B3%D1%83%D1%80%D0%BA%D0%B8","collectionId":"gaming","description":"","images":[],"tags":[],"isNew":false,"recommended":false,"limited":false,"isPublished":true,"isArchived":false,"createdAt":"","order":32},
{"id":"relic-trophy","name":"Турнирный кубок · CS2","game":"CS2","price":28,"color":"#dbb36b","decorHeight":27,"w":1,"h":1,"kind":"collectible","surface":"floor","categoryId":"category-%D0%A4%D0%B8%D0%B3%D1%83%D1%80%D0%BA%D0%B8","collectionId":"gaming","description":"","images":[],"tags":[],"isNew":false,"recommended":false,"limited":false,"isPublished":true,"isArchived":false,"createdAt":"","order":33},
{"id":"relic-headset","name":"Игровая гарнитура · CS2","game":"CS2","price":18,"color":"#d89657","decorHeight":25,"w":1,"h":1,"kind":"collectible","surface":"floor","categoryId":"category-%D0%A4%D0%B8%D0%B3%D1%83%D1%80%D0%BA%D0%B8","collectionId":"gaming","description":"","images":[],"tags":[],"isNew":false,"recommended":false,"limited":false,"isPublished":true,"isArchived":false,"createdAt":"","order":34},
{"id":"poster-erdtree","name":"Древо Эрд · Elden Ring","game":"Elden Ring","price":18,"color":"#c9ac68","w":3,"h":1,"kind":"art","surface":"wall","categoryId":"category-%D0%9F%D0%BE%D1%81%D1%82%D0%B5%D1%80%D1%8B","collectionId":"gaming","description":"","images":[],"tags":[],"isNew":false,"recommended":false,"limited":false,"isPublished":true,"isArchived":false,"createdAt":"","order":35},
{"id":"poster-malenia","name":"Алая гниль · Elden Ring","game":"Elden Ring","price":20,"color":"#b76762","w":3,"h":1,"kind":"art","surface":"wall","categoryId":"category-%D0%9F%D0%BE%D1%81%D1%82%D0%B5%D1%80%D1%8B","collectionId":"gaming","description":"","images":[],"tags":[],"isNew":false,"recommended":false,"limited":false,"isPublished":true,"isArchived":false,"createdAt":"","order":36},
{"id":"poster-ashina","name":"Замок Асина · Sekiro","game":"Sekiro","price":18,"color":"#b96950","w":3,"h":1,"kind":"art","surface":"wall","categoryId":"category-%D0%9F%D0%BE%D1%81%D1%82%D0%B5%D1%80%D1%8B","collectionId":"gaming","description":"","images":[],"tags":[],"isNew":false,"recommended":false,"limited":false,"isPublished":true,"isArchived":false,"createdAt":"","order":37},
{"id":"poster-moon","name":"Лунный поединок · Sekiro","game":"Sekiro","price":20,"color":"#829faf","w":3,"h":1,"kind":"art","surface":"wall","categoryId":"category-%D0%9F%D0%BE%D1%81%D1%82%D0%B5%D1%80%D1%8B","collectionId":"gaming","description":"","images":[],"tags":[],"isNew":false,"recommended":false,"limited":false,"isPublished":true,"isArchived":false,"createdAt":"","order":38},
{"id":"poster-cs2","name":"Counter-Strike 2 · постер","game":"CS2","price":16,"color":"#d89b59","w":3,"h":1,"kind":"art","surface":"wall","categoryId":"category-%D0%9F%D0%BE%D1%81%D1%82%D0%B5%D1%80%D1%8B","collectionId":"gaming","description":"","images":[],"tags":[],"isNew":false,"recommended":false,"limited":false,"isPublished":true,"isArchived":false,"createdAt":"","order":39},
{"id":"poster-dust","name":"Dust II · CS2","game":"CS2","price":18,"color":"#ad9777","w":3,"h":1,"kind":"art","surface":"wall","categoryId":"category-%D0%9F%D0%BE%D1%81%D1%82%D0%B5%D1%80%D1%8B","collectionId":"gaming","description":"","images":[],"tags":[],"isNew":false,"recommended":false,"limited":false,"isPublished":true,"isArchived":false,"createdAt":"","order":40},
{"id":"books-stories","name":"Книги «Истории»","price":8,"w":1,"h":1,"kind":"books","color":"#8fa6a0","surface":"floor","categoryId":"category-%D0%94%D0%B5%D0%BA%D0%BE%D1%80","collectionId":"quiet-evening","description":"Стопка книг для полки, стола или комода. Помещается и на нижнем ярусе стеллажа.","images":[],"tags":[],"isNew":false,"recommended":false,"limited":false,"isPublished":true,"isArchived":false,"createdAt":"","order":41},
{"id":"lamp-table","name":"Лампа «Искра»","price":22,"w":1,"h":1,"kind":"lamp","color":"#e4c392","surface":"floor","categoryId":"category-%D0%A1%D0%B2%D0%B5%D1%82","collectionId":"quiet-evening","description":"Маленькая настольная лампа с тёплым светом. Подходит для столешницы, комода или верха стеллажа.","images":[],"tags":[],"isNew":false,"recommended":false,"limited":false,"isPublished":true,"isArchived":false,"createdAt":"","order":42},
{"id":"plant-succulent","name":"Суккулент «Росток»","price":10,"w":1,"h":1,"kind":"plant","color":"#bfa18e","surface":"floor","categoryId":"category-%D0%A0%D0%B0%D1%81%D1%82%D0%B5%D0%BD%D0%B8%D1%8F","collectionId":"quiet-evening","description":"Небольшое растение в горшке. Помещается на полке и занимает одну клетку на столе или комоде.","images":[],"tags":[],"isNew":false,"recommended":false,"limited":false,"isPublished":true,"isArchived":false,"createdAt":"","order":43},
{"id":"vase-mini","name":"Ваза «Капля»","price":9,"w":1,"h":1,"kind":"vase","color":"#9caec0","surface":"floor","categoryId":"category-%D0%94%D0%B5%D0%BA%D0%BE%D1%80","collectionId":"quiet-evening","description":"Небольшая ваза для полки или столешницы. Занимает одну клетку.","images":[],"tags":[],"isNew":false,"recommended":false,"limited":false,"isPublished":true,"isArchived":false,"createdAt":"","order":44},
{"id":"workshop:plant-small","name":"Растение","price":5,"w":1,"h":1,"kind":"plant","color":"#edf1e6","surface":"floor","categoryId":"category-%D0%A0%D0%B0%D1%81%D1%82%D0%B5%D0%BD%D0%B8%D1%8F","collectionId":null,"description":"","images":[],"tags":[],"isNew":false,"recommended":false,"limited":false,"isPublished":true,"isArchived":false,"createdAt":"","order":45},
{"id":"workshop:lamp-floor","name":"Торшер","price":10,"w":1,"h":1,"kind":"lamp","color":"#f6efdf","surface":"floor","categoryId":"category-%D0%A1%D0%B2%D0%B5%D1%82","collectionId":null,"description":"","images":[],"tags":[],"isNew":false,"recommended":false,"limited":false,"isPublished":true,"isArchived":false,"createdAt":"","order":46},
{"id":"workshop:shelf-low","name":"Низкий стеллаж","price":20,"w":2,"h":1,"kind":"shelf","color":"#eee9e2","surface":"floor","categoryId":"category-%D0%9C%D0%B5%D0%B1%D0%B5%D0%BB%D1%8C","collectionId":null,"description":"","images":[],"tags":[],"isNew":false,"recommended":false,"limited":false,"isPublished":true,"isArchived":false,"createdAt":"","order":47},
{"id":"workshop:armchair","name":"Кресло","price":30,"w":2,"h":2,"kind":"armchair","color":"#e9ede5","surface":"floor","categoryId":"category-%D0%9C%D0%B5%D0%B1%D0%B5%D0%BB%D1%8C","collectionId":null,"description":"","images":[],"tags":[],"isNew":false,"recommended":false,"limited":false,"isPublished":true,"isArchived":false,"createdAt":"","order":48},
{"id":"workshop:sofa","name":"Диван","price":60,"w":3,"h":2,"kind":"sofa","color":"#ece9f0","surface":"floor","categoryId":"category-%D0%9C%D0%B5%D0%B1%D0%B5%D0%BB%D1%8C","collectionId":null,"description":"","images":[],"tags":[],"isNew":false,"recommended":false,"limited":false,"isPublished":true,"isArchived":false,"createdAt":"","order":49},
{"id":"workshop:sculpture","name":"Декоративная фигурка","price":15,"w":1,"h":1,"kind":"vase","color":"#f3e9e2","surface":"floor","categoryId":"category-%D0%94%D0%B5%D0%BA%D0%BE%D1%80","collectionId":null,"description":"","images":[],"tags":[],"isNew":false,"recommended":false,"limited":false,"isPublished":true,"isArchived":false,"createdAt":"","order":50},
{"id":"workshop:bed","name":"Кровать","price":0,"w":3,"h":2,"kind":"bed","color":"#e9ede5","surface":"floor","categoryId":"category-%D0%9C%D0%B5%D0%B1%D0%B5%D0%BB%D1%8C","collectionId":null,"description":"","images":[],"tags":[],"isNew":false,"recommended":false,"limited":false,"isPublished":false,"isArchived":false,"createdAt":"","order":51},
{"id":"workshop:desk","name":"Стол","price":0,"w":2,"h":1,"kind":"desk","color":"#eee9e2","surface":"floor","categoryId":"category-%D0%9C%D0%B5%D0%B1%D0%B5%D0%BB%D1%8C","collectionId":null,"description":"","images":[],"tags":[],"isNew":false,"recommended":false,"limited":false,"isPublished":false,"isArchived":false,"createdAt":"","order":52},
{"id":"workshop:chair","name":"Стул","price":0,"w":1,"h":1,"kind":"chair","color":"#f6efdf","surface":"floor","categoryId":"category-%D0%9C%D0%B5%D0%B1%D0%B5%D0%BB%D1%8C","collectionId":null,"description":"","images":[],"tags":[],"isNew":false,"recommended":false,"limited":false,"isPublished":false,"isArchived":false,"createdAt":"","order":53}
]}$catalog$::jsonb;
  previous_collections jsonb;
  previous_assignments jsonb;
  categories jsonb;
  collections jsonb;
  items jsonb;
begin
  if exists (select 1 from public.studio_catalog_state where scope = 'editor') then return; end if;

  select state.collections, state.assignments into previous_collections, previous_assignments
  from public.studio_collections_state as state where scope = 'editor';
  collections := coalesce(previous_collections, defaults->'collections');

  select (defaults->'categories') || coalesce(jsonb_agg(
    jsonb_build_object('id', 'import-' || md5(name), 'slug', 'import-' || md5(name),
      'name', name, 'icon', '◆', 'color', '#eeb592', 'order', 100 + ordinal, 'isVisible', true)
    order by ordinal
  ), '[]'::jsonb) into categories
  from (
    select name, row_number() over (order by name) as ordinal
    from (
      select distinct case when category = 'Освещение' then 'Свет' else category end as name
      from public.catalog_items
    ) as existing
    where not exists (select 1 from jsonb_array_elements(defaults->'categories') as entry where entry->>'name' = name)
  ) as extra;

  with built_in as (
    select entry, ordinal, entry->>'id' as id
    from jsonb_array_elements(defaults->'items') with ordinality as seed(entry, ordinal)
  ), combined as (
    select coalesce(built_in.id, legacy.id) as id,
      coalesce(built_in.entry, '{"tags":[],"isNew":false,"recommended":false,"limited":false,"createdAt":"","collectionId":null}'::jsonb)
      || case when legacy.id is null then '{}'::jsonb else jsonb_build_object(
        'id', legacy.id, 'name', legacy.name, 'price', legacy.price, 'w', legacy.w, 'h', legacy.h,
        'surface', legacy.surface, 'kind', legacy.kind, 'color', legacy.color,
        'categoryId', (select group_entry->>'id' from jsonb_array_elements(categories) as group_entry
          where group_entry->>'name' = case when legacy.category = 'Освещение' then 'Свет' else legacy.category end),
        'description', coalesce(nullif(legacy.description,''), built_in.entry->>'description', ''),
        'images', case when legacy.image is null then coalesce(built_in.entry->'images', '[]'::jsonb) else jsonb_build_array(legacy.image) end,
        'isPublished', not legacy.archived, 'isArchived', legacy.archived
      ) end as entry, coalesce(built_in.ordinal, 10000 + row_number() over (order by legacy.id)) as ordinal
    from built_in full join public.catalog_items as legacy on legacy.id = built_in.id
  ), memberships as (
    select combined.*,
      case when coalesce(previous_assignments, '{}'::jsonb) ? id
        then previous_assignments->id->>'collectionId' else entry->>'collectionId' end as collection_id,
      previous_assignments->id->'collectionOrder' as collection_order
    from combined
  )
  select coalesce(jsonb_agg(entry || jsonb_build_object(
    'order', ordinal - 1,
    'collectionId', case when exists (
      select 1 from jsonb_array_elements(collections) as group_entry where group_entry->>'id' = collection_id
    ) then collection_id else null end
  ) || case when collection_order is null then '{}'::jsonb
    else jsonb_build_object('collectionOrder', collection_order) end order by ordinal, id), '[]'::jsonb)
  into items from memberships;

  perform public.save_studio_catalog(0, jsonb_build_object(
    'items', items, 'categories', categories, 'collections', collections, 'settings', defaults->'settings'
  ));
end;
$seed$;
