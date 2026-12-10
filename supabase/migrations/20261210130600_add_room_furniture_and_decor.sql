-- Append purchasable floor pieces using the same atomic publication as the workshop.
do $$
declare
  state public.studio_catalog_state%rowtype;
  additions jsonb;
  last_order integer;
begin
  select * into strict state from public.studio_catalog_state where scope='editor' for update;
  select coalesce(max((item->>'order')::integer), -1) into last_order
  from jsonb_array_elements(state.payload->'items') item;

  select jsonb_agg(jsonb_build_object(
    'id', p.id, 'name', p.name, 'description', p.description, 'categoryId', p.category_id,
    'price', p.price, 'w', p.w, 'h', p.h, 'kind', p.kind, 'color', p.color, 'surface', 'floor',
    'order', last_order+p.position, 'collectionId', null, 'tags', '[]'::jsonb, 'images', '[]'::jsonb,
    'createdAt', now(), 'isNew', true, 'isPublished', true, 'isArchived', false,
    'recommended', false, 'limited', false
  ) order by p.position) into additions
  from (values
    (1, 'bench-willow', 'Скамья «Ива»', 'category-%D0%9C%D0%B5%D0%B1%D0%B5%D0%BB%D1%8C', 26, 4, 2, 'bench', '#90a187', 'Деревянная скамья с шалфейной подушкой и открытой полкой под сиденьем.'),
    (2, 'cabinet-glass', 'Витрина «Вернисаж»', 'category-%D0%9C%D0%B5%D0%B1%D0%B5%D0%BB%D1%8C', 48, 3, 2, 'display-cabinet', '#8e6853', 'За стеклом стоят керамическая ваза, чашка и стопка книг. Рамка и ножки из орехового дерева.'),
    (3, 'globe-meridian', 'Глобус «Меридиан»', 'category-%D0%94%D0%B5%D0%BA%D0%BE%D1%80', 24, 2, 2, 'globe', '#589493', 'Рельефные материки на бирюзовом шаре. Латунная дуга закреплена на точёной стойке.'),
    (4, 'easel-plein-air', 'Мольберт «Пленэр»', 'category-%D0%94%D0%B5%D0%BA%D0%BE%D1%80', 30, 2, 2, 'easel', '#bb8968', 'На деревянном мольберте стоит холст с пейзажем в цветах заката.')
  ) as p(position,id,name,category_id,price,w,h,kind,color,description)
  where exists (select 1 from jsonb_array_elements(state.payload->'categories') c where c->>'id'=p.category_id)
    and not exists (select 1 from jsonb_array_elements(state.payload->'items') i where i->>'id'=p.id);

  if additions is not null then
    perform tinyme_studio_private.persist_catalog(state.revision,
      jsonb_set(state.payload, '{items}', (state.payload->'items') || additions));
  end if;
end;
$$;
