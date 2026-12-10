-- The first studio import overlaid the legacy table's chair defaults on built-in models.
-- Limit the repair to those identifiers and that exact pair of default values.
create temporary table tinyme_model_categories (label text primary key, id text not null) on commit drop;
insert into tinyme_model_categories values
  ('Мебель', 'category-%D0%9C%D0%B5%D0%B1%D0%B5%D0%BB%D1%8C'),
  ('Свет', 'category-%D0%A1%D0%B2%D0%B5%D1%82'),
  ('Растения', 'category-%D0%A0%D0%B0%D1%81%D1%82%D0%B5%D0%BD%D0%B8%D1%8F'),
  ('Текстиль', 'category-%D0%A2%D0%B5%D0%BA%D1%81%D1%82%D0%B8%D0%BB%D1%8C'),
  ('Декор', 'category-%D0%94%D0%B5%D0%BA%D0%BE%D1%80'),
  ('Фигурки', 'category-%D0%A4%D0%B8%D0%B3%D1%83%D1%80%D0%BA%D0%B8'),
  ('Постеры', 'category-%D0%9F%D0%BE%D1%81%D1%82%D0%B5%D1%80%D1%8B');

create temporary table tinyme_model_repair (id text primary key, kind text, color text, category text) on commit drop;
insert into tinyme_model_repair values
  ('desk-oak', 'desk', '#bd8854', 'Мебель'),
  ('chair-sage', 'chair', '#82977b', 'Мебель'),
  ('bed-cloud', 'bed', '#e0c4a2', 'Мебель'),
  ('lamp-honey', 'lamp', '#d9a757', 'Свет'),
  ('plant-monstera', 'plant', '#668962', 'Растения'),
  ('rug-sunset', 'rug', '#bd795f', 'Текстиль'),
  ('shelf-books', 'shelf', '#b58250', 'Мебель'),
  ('art-sun', 'art', '#e8b66f', 'Декор'),
  ('sofa-moss', 'sofa', '#7f9675', 'Мебель'),
  ('record-warm', 'record', '#ad775c', 'Декор'),
  ('desk-walnut', 'desk', '#956947', 'Мебель'),
  ('chair-clay', 'chair', '#be8973', 'Мебель'),
  ('bed-sage', 'bed', '#94a58b', 'Мебель'),
  ('lamp-cream', 'lamp', '#e7d6a7', 'Свет'),
  ('plant-olive', 'plant', '#879565', 'Растения'),
  ('plant-fern', 'plant', '#588473', 'Растения'),
  ('rug-oat', 'rug', '#c6b98e', 'Текстиль'),
  ('rug-sage', 'rug', '#879f88', 'Текстиль'),
  ('art-moon', 'art', '#8c9da0', 'Декор'),
  ('shelf-light', 'shelf', '#d6b88b', 'Мебель'),
  ('armchair-boucle', 'armchair', '#d8c8b3', 'Мебель'),
  ('table-tea', 'coffee-table', '#a77e60', 'Мебель'),
  ('dresser-walnut', 'dresser', '#926c55', 'Мебель'),
  ('ottoman-knit', 'ottoman', '#c49879', 'Мебель'),
  ('vase-branches', 'vase', '#bec6ae', 'Декор'),
  ('lamp-petal', 'lamp', '#edcfac', 'Свет'),
  ('figure-alexander', 'collectible', '#ba7956', 'Фигурки'),
  ('figure-ranni', 'collectible', '#a2b8d9', 'Фигурки'),
  ('relic-rune', 'collectible', '#d4b36a', 'Фигурки'),
  ('figure-wolf', 'collectible', '#b67850', 'Фигурки'),
  ('figure-idol', 'collectible', '#87c6be', 'Фигурки'),
  ('relic-katana', 'collectible', '#bca990', 'Фигурки'),
  ('figure-agent', 'collectible', '#748ca8', 'Фигурки'),
  ('relic-trophy', 'collectible', '#dbb36b', 'Фигурки'),
  ('relic-headset', 'collectible', '#d89657', 'Фигурки'),
  ('poster-erdtree', 'art', '#c9ac68', 'Постеры'),
  ('poster-malenia', 'art', '#b76762', 'Постеры'),
  ('poster-ashina', 'art', '#b96950', 'Постеры'),
  ('poster-moon', 'art', '#829faf', 'Постеры'),
  ('poster-cs2', 'art', '#d89b59', 'Постеры'),
  ('poster-dust', 'art', '#ad9777', 'Постеры'),
  ('books-stories', 'books', '#8fa6a0', 'Декор'),
  ('lamp-table', 'lamp', '#e4c392', 'Свет'),
  ('plant-succulent', 'plant', '#bfa18e', 'Растения'),
  ('vase-mini', 'vase', '#9caec0', 'Декор');

do $$
declare
  state public.studio_catalog_state%rowtype;
  repaired jsonb;
  additions jsonb;
begin
  select * into strict state from public.studio_catalog_state where scope='editor' for update;
  select jsonb_agg(case when r.id is null then item else
    item || jsonb_build_object('kind', r.kind, 'color', r.color, 'categoryId',
      case when item->>'categoryId' = (select id from tinyme_model_categories where label='Мебель')
           and exists (select 1 from jsonb_array_elements(state.payload->'categories') c where c->>'id'=cat.id)
           then cat.id else item->>'categoryId' end) end order by n)
    into repaired
    from jsonb_array_elements(state.payload->'items') with ordinality as items(item,n)
    left join tinyme_model_repair r on r.id=item->>'id' and item->>'kind'='chair' and item->>'color'='#a68b78'
    left join tinyme_model_categories cat on cat.label=r.category;

  select coalesce(jsonb_agg(jsonb_build_object(
    'id', p.id, 'name', p.name, 'description', p.description, 'categoryId', cat.id,
    'price', p.price, 'w', p.w, 'h', p.h, 'surface', 'floor', 'kind', p.kind, 'color', p.color,
    'collectionId', null, 'tags', '[]'::jsonb, 'images', '[]'::jsonb, 'isPublished', true,
    'isArchived', false, 'isNew', true, 'recommended', false, 'limited', false,
    'createdAt', now(), 'order', (select coalesce(max((i->>'order')::integer),-1) from jsonb_array_elements(repaired) i)+p.n
  ) order by p.n), '[]'::jsonb) into additions
  from (values
    (1,'piano-nocturne','Пианино «Ноктюрн»','Кабинетное пианино с открытой клавиатурой и латунными педалями.','Мебель',55,4,2,'piano','#664956'),
    (2,'aquarium-lagoon','Аквариум «Лагуна»','На низкой тумбе стоит бирюзовый аквариум с водорослями и парой янтарных рыбок.','Декор',36,3,2,'aquarium','#588e90'),
    (3,'clock-pendulum','Часы «Маятник»','Напольные часы в деревянном футляре. Под кремовым циферблатом виден латунный маятник.','Декор',32,2,1,'pendulum-clock','#97704f')
  ) as p(n,id,name,description,category,price,w,h,kind,color)
  join tinyme_model_categories cat on cat.label=p.category
  where exists (select 1 from jsonb_array_elements(state.payload->'categories') c where c->>'id'=cat.id)
    and not exists (select 1 from jsonb_array_elements(repaired) i where i->>'id'=p.id);

  if (repaired || additions) is distinct from state.payload->'items' then
    perform tinyme_studio_private.persist_catalog(state.revision,jsonb_set(state.payload,'{items}',repaired || additions));
  end if;
end;
$$;

update public.inventory_items i
set product_snapshot = i.product_snapshot || jsonb_build_object('kind', r.kind, 'color', r.color,
  'category', case when i.product_snapshot->>'category'='Мебель' then r.category else i.product_snapshot->>'category' end)
from tinyme_model_repair r
where r.id=i.product_id and i.product_snapshot->>'kind'='chair' and i.product_snapshot->>'color'='#a68b78';
