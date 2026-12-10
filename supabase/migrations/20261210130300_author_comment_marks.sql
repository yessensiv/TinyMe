alter table tinyme_interests.responses
  add column pinned boolean not null default false,
  add column "authorHeart" boolean not null default false;
alter table public.review_comments
  add column pinned boolean not null default false,
  add column "authorHeart" boolean not null default false;

create unique index one_pinned_shelf_comment on tinyme_interests.responses(entry) where pinned;
create unique index one_pinned_review_comment on public.review_comments(review_id) where pinned;

-- Only the owner's function may write author marks. Normal posting keeps its existing fields.
revoke insert, update on public.review_comments from public, anon, authenticated;
grant insert(id, review_id, user_id, body, created_at, parent_id, author_name) on public.review_comments to authenticated;

create function public.mark_author_comment(p_source text, p_thread uuid, p_comment uuid, p_mark text, p_active boolean)
returns integer language plpgsql security definer set search_path='' as $$
begin
  if auth.uid() is null or p_active is null or p_mark is null or p_mark not in ('pin','heart','remove') or (p_mark='remove' and not p_active) then
    raise exception 'Не удалось применить отметку';
  end if;
  if p_source='shelf' then
    perform 1 from tinyme_interests.entries where id=p_thread and owner=auth.uid() for update;
    if not found then raise exception 'Только автор записи может отмечать комментарии'; end if;
    perform 1 from tinyme_interests.responses where entry=p_thread and id=p_comment and not liked for update;
    if not found then raise exception 'Комментарий недоступен'; end if;
    if p_mark='remove' then
      delete from tinyme_interests.responses where entry=p_thread and id=p_comment;
    elsif p_mark='pin' then
      if p_active then update tinyme_interests.responses set pinned=false where entry=p_thread and pinned and id<>p_comment; end if;
      update tinyme_interests.responses set pinned=p_active where id=p_comment;
    else
      update tinyme_interests.responses set "authorHeart"=p_active where id=p_comment;
    end if;
  elsif p_source='review' then
    perform 1 from public.product_reviews where id=p_thread and user_id=auth.uid() for update;
    if not found then raise exception 'Только автор отзыва может отмечать комментарии'; end if;
    perform 1 from public.review_comments where review_id=p_thread and id=p_comment for update;
    if not found then raise exception 'Комментарий недоступен'; end if;
    if p_mark='remove' then
      delete from public.review_comments where review_id=p_thread and id=p_comment;
    elsif p_mark='pin' then
      if p_active then update public.review_comments set pinned=false where review_id=p_thread and pinned and id<>p_comment; end if;
      update public.review_comments set pinned=p_active where id=p_comment;
    else
      update public.review_comments set "authorHeart"=p_active where id=p_comment;
    end if;
  else raise exception 'Обсуждение недоступно';
  end if;
  return 0;
end;
$$;
revoke all on function public.mark_author_comment(text,uuid,uuid,text,boolean) from public,anon,authenticated;
grant execute on function public.mark_author_comment(text,uuid,uuid,text,boolean) to authenticated;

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
      from (select id, review_id, user_id, body, author_name, parent_id, pinned, "authorHeart", created_at from public.review_comments order by id limit 1000) entry),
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
