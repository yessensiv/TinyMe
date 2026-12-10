create table tinyme_interests.comment_notifications (
  id bigint generated always as identity primary key,
  recipient uuid not null references auth.users on delete cascade,
  actor uuid not null references auth.users on delete cascade,
  kind text not null check (kind in ('reply','like')),
  shelf_comment uuid references tinyme_interests.responses(id) on delete cascade,
  review_comment uuid references public.review_comments(id) on delete cascade,
  created_at timestamptz not null default now(),
  is_read boolean not null default false,
  check (recipient <> actor and num_nonnulls(shelf_comment, review_comment)=1)
);
alter table tinyme_interests.comment_notifications enable row level security;
create index comment_notifications_recipient on tinyme_interests.comment_notifications(recipient,id desc);
create unique index comment_notification_shelf_event on tinyme_interests.comment_notifications(shelf_comment,actor,kind) where shelf_comment is not null;
create unique index comment_notification_review_event on tinyme_interests.comment_notifications(review_comment,actor,kind) where review_comment is not null;
create index comment_notifications_actor on tinyme_interests.comment_notifications(actor);

create function tinyme_interests.notify_comment() returns trigger language plpgsql security definer set search_path='' as $$
declare
  shelf boolean := tg_table_schema='tinyme_interests';
  reaction boolean := tg_table_name in ('comment_likes','review_comment_likes');
  target_id uuid; author_id uuid; receiver uuid; parent uuid;
begin
  if tg_op='DELETE' then
    delete from tinyme_interests.comment_notifications where actor=old.user_id and kind='like'
      and ((shelf and shelf_comment=old.comment_id) or (not shelf and review_comment=old.comment_id));
    return old;
  end if;
  if reaction then
    target_id:=new.comment_id; parent:=target_id; author_id:=new.user_id;
  else
    parent:=new.parent_id;
    if parent is null then return new; end if;
    target_id:=new.id;
    if shelf then author_id:=new.author; else author_id:=new.user_id; end if;
  end if;
  if shelf then select author into receiver from tinyme_interests.responses where id=parent and not liked;
  else select user_id into receiver from public.review_comments where id=parent;
  end if;
  if receiver is not null and receiver<>author_id then
    insert into tinyme_interests.comment_notifications(recipient,actor,kind,shelf_comment,review_comment)
      values(receiver,author_id,case when reaction then 'like' else 'reply' end,
        case when shelf then target_id end,case when not shelf then target_id end) on conflict do nothing;
  end if;
  return new;
end; $$;
revoke all on function tinyme_interests.notify_comment() from public,anon,authenticated;
create trigger shelf_reply_notification after insert on tinyme_interests.responses for each row when(new.parent_id is not null) execute function tinyme_interests.notify_comment();
create trigger catalog_reply_notification after insert on public.review_comments for each row when(new.parent_id is not null) execute function tinyme_interests.notify_comment();
create trigger shelf_reaction_notification after insert or delete on tinyme_interests.comment_likes for each row execute function tinyme_interests.notify_comment();
create trigger catalog_reaction_notification after insert or delete on public.review_comment_likes for each row execute function tinyme_interests.notify_comment();

create function public.comment_inbox(before_id bigint default null) returns jsonb language sql stable security definer set search_path='' as $$
  with visible as materialized (
    select n.*, e.id as entry_id,e.owner as profile_id,v.product_id,
      coalesce(s.body,c.body) as excerpt
    from tinyme_interests.comment_notifications n
    left join tinyme_interests.responses s on s.id=n.shelf_comment
    left join tinyme_interests.entries e on e.id=s.entry
    left join public.review_comments c on c.id=n.review_comment
    left join public.product_reviews v on v.id=c.review_id
    where n.recipient=(select auth.uid())
      and (n.kind='like' or coalesce(s.parent_id,c.parent_id) is not null)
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
create function public.read_comment_notification(notification_id bigint) returns void language sql security definer set search_path='' as $$
  update tinyme_interests.comment_notifications set is_read=true
    where recipient=(select auth.uid()) and id=notification_id and not is_read;
$$;
revoke all on function public.comment_inbox(bigint), public.read_comment_notification(bigint) from public,anon,authenticated;
grant execute on function public.comment_inbox(bigint), public.read_comment_notification(bigint) to authenticated;
