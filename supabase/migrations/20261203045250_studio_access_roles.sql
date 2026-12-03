create schema tinyme_studio_private;
revoke all on schema tinyme_studio_private from public, anon, authenticated;
grant usage on schema tinyme_studio_private to authenticated;

-- Read the current Auth record, so a grant or revocation applies to existing sessions.
create function tinyme_studio_private.current_access()
returns jsonb language sql stable security definer set search_path = ''
as $$
  select coalesce((select jsonb_build_object(
    'full', coalesce(u.raw_app_meta_data->>'role' = 'admin', false),
    'sections', array(select section from unnest(array['items','categories','collections']) as section
      where u.raw_app_meta_data->'tinyme_studio_sections' ? section)
  ) from auth.users u
  join auth.sessions s on s.user_id = u.id and s.id = (auth.jwt()->>'session_id')::uuid
  where u.id = auth.uid()
    and (s.not_after is null or s.not_after > now())
    and (u.banned_until is null or u.banned_until <= now())), '{"full":false,"sections":[]}'::jsonb);
$$;

create function public.my_studio_access()
returns jsonb language sql stable security invoker set search_path = ''
as $$ select tinyme_studio_private.current_access(); $$;

create function tinyme_studio_private.list_users(search_text text, page_offset integer)
returns table (id uuid, email text, name text, created_at timestamptz, full_access boolean, sections text[])
language plpgsql stable security definer set search_path = ''
as $$
declare term text := lower(left(trim(coalesce(search_text, '')), 254));
begin
  if not (tinyme_studio_private.current_access()->>'full')::boolean then
    raise exception 'Full studio access required' using errcode = '42501';
  end if;
  return query
    select u.id, u.email::text, coalesce(nullif(trim(u.raw_user_meta_data->>'name'), ''), split_part(u.email::text,'@',1), 'Пользователь'),
      u.created_at, coalesce(u.raw_app_meta_data->>'role' = 'admin', false),
      array(select section from unnest(array['items','categories','collections']) as section
        where u.raw_app_meta_data->'tinyme_studio_sections' ? section)
    from auth.users u
    where term = '' or strpos(lower(coalesce(u.email::text, '')), term) > 0
      or strpos(lower(coalesce(u.raw_user_meta_data->>'name', '')), term) > 0
    order by u.created_at desc, u.id
    limit 51 offset greatest(coalesce(page_offset,0),0);
end;
$$;

create function public.studio_users(search_text text default '', page_offset integer default 0)
returns table (id uuid, email text, name text, created_at timestamptz, full_access boolean, sections text[])
language sql stable security invoker set search_path = ''
as $$ select * from tinyme_studio_private.list_users(search_text,page_offset); $$;

create function tinyme_studio_private.set_user_access(target_user uuid, full_access boolean, sections text[])
returns void language plpgsql security definer set search_path = ''
as $$
begin
  perform pg_advisory_xact_lock(hashtextextended('tinyme-studio-access',0));
  if not (tinyme_studio_private.current_access()->>'full')::boolean then
    raise exception 'Full studio access required' using errcode = '42501';
  end if;
  if target_user = auth.uid() then
    raise exception 'Cannot change your own studio access' using errcode = '22023';
  end if;
  if full_access is null or sections is null or cardinality(sections) > 3 or exists (
    select 1 from unnest(sections) as section where section is null or section not in ('items','categories','collections')
  ) then raise exception 'Invalid studio permissions' using errcode = '22023'; end if;

  update auth.users u
  set raw_app_meta_data = (coalesce(u.raw_app_meta_data, '{}'::jsonb) - 'role' - 'tinyme_studio_sections') || case
    when full_access then jsonb_build_object('role','admin')
    when cardinality(sections) > 0 then jsonb_build_object('tinyme_studio_sections', array(select distinct section from unnest(sections) as section order by section))
    else '{}'::jsonb end,
    updated_at = now()
  where u.id = target_user;
  if not found then raise exception 'User not found' using errcode = 'P0002'; end if;
end;
$$;

create function public.set_studio_user_access(target_user uuid, full_access boolean, sections text[])
returns void language sql security invoker set search_path = ''
as $$ select tinyme_studio_private.set_user_access(target_user,full_access,sections); $$;

-- Keep the existing atomic catalog projection. Only the checked private entry point may call it.
alter function public.save_studio_catalog(integer,jsonb) set schema tinyme_studio_private;
alter function tinyme_studio_private.save_studio_catalog(integer,jsonb) rename to persist_catalog;

create function tinyme_studio_private.save_catalog(expected_revision integer, next_catalog jsonb)
returns integer language plpgsql security definer set search_path = ''
as $$
declare
  access jsonb;
  sections jsonb;
  permitted_item_fields text[] := '{}';
  previous jsonb;
  revision_in_db integer;
begin
  perform pg_advisory_xact_lock(hashtextextended('tinyme-studio-access',0));
  access := tinyme_studio_private.current_access();
  sections := access->'sections';
  if (access->>'full')::boolean then
    return tinyme_studio_private.persist_catalog(expected_revision,next_catalog);
  end if;
  if sections = '[]'::jsonb then raise exception 'Studio access required' using errcode = '42501'; end if;

  select revision, payload into revision_in_db, previous from public.studio_catalog_state where scope = 'editor';
  if revision_in_db is distinct from expected_revision then
    raise exception 'Catalog revision changed' using errcode = '40001';
  end if;
  if jsonb_typeof(next_catalog) is distinct from 'object' or
     next_catalog - array['items','categories','collections','settings'] <> '{}'::jsonb or
     jsonb_typeof(next_catalog->'items') is distinct from 'array' then
    raise exception 'Invalid catalog' using errcode = '22023';
  end if;

  if previous->'settings' is distinct from next_catalog->'settings' or
     (not sections ? 'categories' and previous->'categories' is distinct from next_catalog->'categories') or
     (not sections ? 'collections' and previous->'collections' is distinct from next_catalog->'collections') then
    raise exception 'Catalog section is read-only for this account' using errcode = '42501';
  end if;

  if not sections ? 'items' then
    -- Group editors may move existing items between their groups while managing membership.
    if sections ? 'categories' then permitted_item_fields := array_append(permitted_item_fields, 'categoryId'); end if;
    if sections ? 'collections' then permitted_item_fields := permitted_item_fields || array['collectionId','collectionOrder']; end if;
    if (select jsonb_agg(item - permitted_item_fields order by ordinal)
        from jsonb_array_elements(previous->'items') with ordinality as items(item,ordinal)) is distinct from
       (select jsonb_agg(item - permitted_item_fields order by ordinal)
        from jsonb_array_elements(next_catalog->'items') with ordinality as items(item,ordinal)) then
      raise exception 'Item fields are read-only for this account' using errcode = '42501';
    end if;
  end if;
  return tinyme_studio_private.persist_catalog(expected_revision,next_catalog);
end;
$$;

create function public.save_studio_catalog(expected_revision integer, next_catalog jsonb)
returns integer language sql security invoker set search_path = ''
as $$ select tinyme_studio_private.save_catalog(expected_revision,next_catalog); $$;

revoke all on all functions in schema tinyme_studio_private from public, anon, authenticated, service_role;
grant execute on function tinyme_studio_private.current_access(), tinyme_studio_private.list_users(text,integer),
  tinyme_studio_private.set_user_access(uuid,boolean,text[]), tinyme_studio_private.save_catalog(integer,jsonb) to authenticated;

revoke all on function public.my_studio_access(), public.studio_users(text,integer),
  public.set_studio_user_access(uuid,boolean,text[]), public.save_studio_catalog(integer,jsonb) from public, anon, authenticated;
grant execute on function public.my_studio_access(), public.studio_users(text,integer),
  public.set_studio_user_access(uuid,boolean,text[]), public.save_studio_catalog(integer,jsonb) to authenticated;

-- Drop old write paths so direct requests and stale tokens cannot bypass the editor.
drop policy studio_catalog_admin_write on public.studio_catalog_state;
revoke insert, update, delete on public.studio_catalog_state, public.catalog_items, public.studio_collections_state from anon, authenticated;
create policy studio_catalog_editor_read on public.studio_catalog_state for select to authenticated using (
  scope = 'editor' and (select (access->>'full')::boolean or access->'sections' <> '[]'::jsonb
    from (select tinyme_studio_private.current_access() as access) as studio_access)
);
revoke execute on function public.save_studio_collections(integer,jsonb,jsonb) from public, anon, authenticated;
