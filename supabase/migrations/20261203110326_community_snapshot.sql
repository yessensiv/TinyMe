create function public.community_snapshot()
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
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
      from (select id, product_id, user_id, rating, body, created_at from public.product_reviews order by id limit 1000) entry),
    'review_comments', (select coalesce(jsonb_agg(entry order by id), '[]')
      from (select id, review_id, user_id, body, created_at from public.review_comments order by id limit 1000) entry),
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

revoke all on function public.community_snapshot() from public, anon, authenticated;
grant execute on function public.community_snapshot() to anon, authenticated;
