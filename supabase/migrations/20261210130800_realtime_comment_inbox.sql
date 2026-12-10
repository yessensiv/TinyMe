create policy comment_inbox_realtime_receive
on realtime.messages
for select to authenticated
using (
  extension = 'broadcast'
  and (select realtime.topic()) = 'tinyme:comment-inbox:' || (select auth.uid())::text
);

create function tinyme_interests.broadcast_comment_inbox()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  target uuid := case when tg_op = 'DELETE' then old.recipient else new.recipient end;
begin
  perform realtime.send('{}'::jsonb, 'changed', 'tinyme:comment-inbox:' || target::text, true);
  return null;
end;
$$;

revoke all on function tinyme_interests.broadcast_comment_inbox() from public, anon, authenticated;

create trigger broadcast_comment_inbox
after insert or update of is_read or delete on tinyme_interests.comment_notifications
for each row execute function tinyme_interests.broadcast_comment_inbox();
