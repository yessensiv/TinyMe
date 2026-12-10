create function public.delete_diary_entry(p_entry uuid) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
begin
  if actor is null then raise exception 'Войди в аккаунт'; end if;
  perform pg_advisory_xact_lock(hashtextextended(actor::text, 0));
  delete from tinyme_interests.entries
    where id = p_entry and owner = actor and entry->>'category' = 'Дневник';
  if not found then raise exception 'Страница недоступна.'; end if;
  update tinyme_interests.entries set entry = entry || '{"related":""}'::jsonb
    where owner = actor and entry->>'related' = p_entry::text;
  return 0;
end;
$$;
revoke all on function public.delete_diary_entry(uuid) from public, anon, authenticated;
grant execute on function public.delete_diary_entry(uuid) to authenticated;
