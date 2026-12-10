create function public.read_comment_notifications(notification_ids bigint[])
returns void
language sql
security definer
set search_path = ''
as $$
  update tinyme_interests.comment_notifications
  set is_read = true
  where recipient = (select auth.uid())
    and id = any(notification_ids)
    and cardinality(notification_ids) between 1 and 100
    and not is_read;
$$;

revoke all on function public.read_comment_notifications(bigint[]) from public, anon, authenticated;
grant execute on function public.read_comment_notifications(bigint[]) to authenticated;
