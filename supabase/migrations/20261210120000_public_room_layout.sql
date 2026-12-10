create or replace function public.interest_shelf(p_owner uuid) returns jsonb
language sql stable security definer set search_path='' as $$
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
  'responses',coalesce((select jsonb_agg(to_jsonb(r)-'created' order by r.created) from tinyme_interests.responses r
    where r.entry in(select id from visible)),'[]'::jsonb))
$$;
