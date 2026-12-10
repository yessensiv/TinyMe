-- Browse and moderate the same public surfaces as the community.
create function tinyme_studio_private.public_content(p_kind text,p_search text,p_offset integer)
returns table(id uuid,owner_id uuid,title text,excerpt text,author text,product text,entry_id uuid)
language plpgsql stable security definer set search_path='' as $$
begin
  perform tinyme_studio_private.require_full_operator();
  return query with content as (
    select p.user_id id,p.user_id owner_id,p.name title,p.bio excerpt,p.name author,null::text product,null::uuid entry_id
    from public.community_profiles p where p_kind='profile' and p.is_public
    union all
    select r.id,r.user_id,concat(c.name,' · ',r.rating,'/5'),r.body,coalesce(p.name,'Участник'),r.product_id,null
    from public.product_reviews r join public.catalog_items c on c.id=r.product_id
    left join public.community_profiles p on p.user_id=r.user_id where p_kind='review'
    union all
    select m.id,m.user_id,c.name,m.body,coalesce(p.name,'Участник'),r.product_id,null
    from public.review_comments m join public.product_reviews r on r.id=m.review_id
    join public.catalog_items c on c.id=r.product_id left join public.community_profiles p on p.user_id=m.user_id
    where p_kind='reviewComment'
    union all
    select m.id,e.owner,e.entry->>'title',m.body,coalesce(a.name,m.name),null,e.id
    from tinyme_interests.responses m join tinyme_interests.entries e on e.id=m.entry
    join public.community_profiles p on p.user_id=e.owner and p.is_public
    left join public.community_profiles a on a.user_id=m.author
    where p_kind='interestComment' and e.shared and not m.liked
  ) select v.* from content v where strpos(lower(concat_ws(' ',v.title,v.author,v.excerpt)),lower(trim(coalesce(p_search,''))))>0
  order by lower(v.title),v.id limit 26 offset greatest(0,p_offset);
end $$;

create function tinyme_studio_private.moderate_content(p_kind text,p_id uuid) returns void
language plpgsql security definer set search_path='' as $$
declare label text;
begin
  perform tinyme_studio_private.require_full_operator();
  case p_kind
    when 'profile' then
      update public.community_profiles set is_public=false where user_id=p_id and is_public;
      label:='Скрыт публичный профиль';
    when 'review' then
      delete from public.product_reviews where id=p_id;
      label:='Удалён отзыв о товаре';
    when 'reviewComment' then
      delete from public.review_comments where id=p_id;
      label:='Удалён комментарий к отзыву';
    when 'interestComment' then
      delete from tinyme_interests.responses m using tinyme_interests.entries e, public.community_profiles p
      where m.id=p_id and not m.liked and m.entry=e.id and e.shared and p.user_id=e.owner and p.is_public;
      label:='Удалён комментарий на публичной полке';
    else raise exception 'Unknown content type' using errcode='22023';
  end case;
  if not found then raise exception 'Content is no longer available' using errcode='P0002'; end if;
  insert into public.studio_activity_log(action) values (label || ' · ' || p_id::text);
end $$;
create function public.studio_public_content(p_kind text,p_search text,p_offset integer)
returns table(id uuid,owner_id uuid,title text,excerpt text,author text,product text,entry_id uuid)
language sql stable security invoker set search_path='' as $$select * from tinyme_studio_private.public_content(p_kind,p_search,p_offset)$$;
create function public.studio_moderate_content(p_kind text,p_id uuid) returns void
language sql security invoker set search_path='' as $$select tinyme_studio_private.moderate_content(p_kind,p_id)$$;
revoke all on function tinyme_studio_private.public_content(text,text,integer),tinyme_studio_private.moderate_content(text,uuid),
  public.studio_public_content(text,text,integer),public.studio_moderate_content(text,uuid) from public,anon;
grant execute on function tinyme_studio_private.public_content(text,text,integer),tinyme_studio_private.moderate_content(text,uuid),
  public.studio_public_content(text,text,integer),public.studio_moderate_content(text,uuid) to authenticated;
