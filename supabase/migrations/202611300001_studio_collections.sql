create table public.studio_collections_state (
  scope text primary key check (scope in ('editor', 'storefront')),
  revision integer not null check (revision > 0),
  collections jsonb not null check (jsonb_typeof(collections) = 'array'),
  assignments jsonb not null check (jsonb_typeof(assignments) = 'object')
);

alter table public.studio_collections_state enable row level security;
revoke all on public.studio_collections_state from anon, authenticated;
grant select on public.studio_collections_state to anon, authenticated;
grant insert, update on public.studio_collections_state to authenticated;

create policy "Storefront collections are readable"
  on public.studio_collections_state for select to anon, authenticated
  using (scope = 'storefront');
create policy "Admins manage collection snapshots"
  on public.studio_collections_state for all to authenticated
  using ((select auth.jwt()->'app_metadata'->>'role') = 'admin')
  with check ((select auth.jwt()->'app_metadata'->>'role') = 'admin');

create function public.save_studio_collections(
  expected_revision integer, next_collections jsonb, next_assignments jsonb
) returns integer
language plpgsql security invoker set search_path = ''
as $$
declare
  new_revision integer := expected_revision + 1;
  storefront_collections jsonb;
begin
  if (select auth.jwt()->'app_metadata'->>'role') is distinct from 'admin' then
    raise exception 'Administrator access required' using errcode = '42501';
  end if;

  insert into public.studio_collections_state as state (scope, revision, collections, assignments)
  values ('editor', new_revision, next_collections, next_assignments)
  on conflict (scope) do update
    set revision = excluded.revision, collections = excluded.collections, assignments = excluded.assignments
    where state.revision = expected_revision;

  if not found then
    raise exception 'Collection revision changed' using errcode = '40001';
  end if;

  select coalesce(jsonb_agg(
    case when entry->'isVisible' = 'true'::jsonb then entry
         else jsonb_build_object('id', entry->'id', 'isVisible', false) end
    order by ordinal
  ), '[]'::jsonb) into storefront_collections
  from jsonb_array_elements(next_collections) with ordinality as groups(entry, ordinal);

  insert into public.studio_collections_state (scope, revision, collections, assignments)
  values ('storefront', new_revision, storefront_collections, next_assignments)
  on conflict (scope) do update
    set revision = excluded.revision, collections = excluded.collections, assignments = excluded.assignments;

  return new_revision;
end;
$$;

revoke all on function public.save_studio_collections(integer, jsonb, jsonb) from public, anon;
grant execute on function public.save_studio_collections(integer, jsonb, jsonb) to authenticated;
