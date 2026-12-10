alter table tinyme_interests.comment_notifications
  drop constraint comment_notifications_kind_check,
  add constraint comment_notifications_kind_check check (kind in ('reply','like','pin','author_heart'));

-- Track changes to the actual mark, including the old pin removed when a new one replaces it.
create function tinyme_interests.notify_author_mark() returns trigger
language plpgsql security definer set search_path='' as $$
declare
  on_shelf boolean := tg_table_schema='tinyme_interests';
  mark_kind text := tg_argv[0];
  enabled boolean := case when mark_kind='pin' then new.pinned else new."authorHeart" end;
  comment_author uuid;
  discussion_author uuid;
begin
  if not enabled then
    delete from tinyme_interests.comment_notifications where kind=mark_kind
      and ((on_shelf and shelf_comment=new.id) or (not on_shelf and review_comment=new.id));
    return new;
  end if;
  if on_shelf then
    comment_author := new.author;
    select owner into discussion_author from tinyme_interests.entries where id=new.entry;
  else
    comment_author := new.user_id;
    select user_id into discussion_author from public.product_reviews where id=new.review_id;
  end if;
  if discussion_author <> comment_author then
    insert into tinyme_interests.comment_notifications(recipient,actor,kind,shelf_comment,review_comment)
      values (comment_author,discussion_author,mark_kind,
              case when on_shelf then new.id end,case when not on_shelf then new.id end)
      on conflict do nothing;
  end if;
  return new;
end;
$$;
revoke all on function tinyme_interests.notify_author_mark() from public,anon,authenticated;

create trigger notify_pin after update of pinned on tinyme_interests.responses
  for each row when (old.pinned is distinct from new.pinned)
  execute function tinyme_interests.notify_author_mark('pin');
create trigger notify_author_heart after update of "authorHeart" on tinyme_interests.responses
  for each row when (old."authorHeart" is distinct from new."authorHeart")
  execute function tinyme_interests.notify_author_mark('author_heart');
create trigger notify_pin after update of pinned on public.review_comments
  for each row when (old.pinned is distinct from new.pinned)
  execute function tinyme_interests.notify_author_mark('pin');
create trigger notify_author_heart after update of "authorHeart" on public.review_comments
  for each row when (old."authorHeart" is distinct from new."authorHeart")
  execute function tinyme_interests.notify_author_mark('author_heart');

create or replace function public.comment_inbox(before_id bigint default null) returns jsonb language sql stable security definer set search_path='' as $$
  with visible as materialized (
    select n.*, e.id as entry_id,e.owner as profile_id,v.product_id,
      coalesce(s.body,c.body) as excerpt
    from tinyme_interests.comment_notifications n
    left join tinyme_interests.responses s on s.id=n.shelf_comment
    left join tinyme_interests.entries e on e.id=s.entry
    left join public.review_comments c on c.id=n.review_comment
    left join public.product_reviews v on v.id=c.review_id
    where n.recipient=(select auth.uid())
      and (n.kind<>'reply' or coalesce(s.parent_id,c.parent_id) is not null)
      and (c.id is not null or (e.shared and (e.owner=n.recipient or exists(
        select 1 from public.community_profiles p where p.user_id=e.owner and p.is_public))))
  ), page as (select * from visible where before_id is null or id<before_id order by id desc limit 26)
  select jsonb_build_object('unread',(select count(*) from visible where not is_read),
    'more',(select count(*)>25 from page),
    'items',coalesce((select jsonb_agg(jsonb_build_object('id',id::text,'kind',kind,'read',is_read,
      'name',tinyme_interests.posting_name(actor),'comment',coalesce(shelf_comment,review_comment),
      'entry',entry_id,'profile',profile_id,'product',product_id,'excerpt',left(excerpt,100),'created',created_at
      ) order by id desc) from (select * from page order by id desc limit 25) batch),'[]'::jsonb));
$$;
