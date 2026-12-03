-- Set user_id from a trusted database session when assigning the workshop owner.
create table tinyme_studio_private.owner (
  singleton boolean primary key default true check (singleton),
  user_id uuid not null unique references auth.users(id) on delete restrict
);

alter table tinyme_studio_private.owner enable row level security;
revoke all on table tinyme_studio_private.owner from public, anon, authenticated, service_role;

create function tinyme_studio_private.keep_owner_access()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if exists (select 1 from tinyme_studio_private.owner where user_id = old.id) then
    raise exception 'Workshop owner access is protected' using errcode = '42501';
  end if;
  return new;
end;
$$;

revoke all on function tinyme_studio_private.keep_owner_access() from public, anon, authenticated;

create trigger tinyme_keep_owner_access
before update of raw_app_meta_data on auth.users
for each row
when ((new.raw_app_meta_data->>'role') is distinct from 'admin')
execute function tinyme_studio_private.keep_owner_access();

-- Reject the request before the removal function can delete any private audio.
create or replace function tinyme_studio_private.removal_files(target_user uuid)
returns text[] language plpgsql stable security definer set search_path = ''
as $$
begin
  if not (tinyme_studio_private.current_access()->>'full')::boolean then
    raise exception 'Full studio access required' using errcode = '42501';
  end if;
  if target_user is null or target_user = auth.uid() then
    raise exception 'Cannot delete your own account' using errcode = '22023';
  end if;
  if exists (select 1 from tinyme_studio_private.owner where user_id = target_user) then
    raise exception 'Workshop owner account is protected' using errcode = '42501';
  end if;
  return array(
    select name from storage.objects
    where bucket_id = 'myroom-music' and starts_with(name, target_user::text || '/')
    order by name
  );
end;
$$;

create function tinyme_studio_private.visible_owner()
returns uuid language sql stable security definer set search_path = ''
as $$
  select user_id from tinyme_studio_private.owner
  where (tinyme_studio_private.current_access()->>'full')::boolean;
$$;
revoke all on function tinyme_studio_private.visible_owner() from public, anon, authenticated;
grant execute on function tinyme_studio_private.visible_owner() to authenticated;

drop function public.studio_users(text, integer);
create function public.studio_users(search_text text default '', page_offset integer default 0)
returns table (id uuid, email text, name text, created_at timestamptz, full_access boolean, sections text[], is_owner boolean)
language sql stable security invoker set search_path = ''
as $$
  select users.*, coalesce(users.id = (select tinyme_studio_private.visible_owner()), false)
  from tinyme_studio_private.list_users(search_text, page_offset) users;
$$;
revoke all on function public.studio_users(text, integer) from public, anon, authenticated;
grant execute on function public.studio_users(text, integer) to authenticated;
