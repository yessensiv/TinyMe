-- Additive profile extension; existing profile ownership/privacy RLS is retained.
begin;
alter table public.community_profiles
  add column if not exists avatar text not null default '',
  add column if not exists cover text not null default '',
  add column if not exists username text not null default '',
  add column if not exists location text not null default '',
  add column if not exists website text not null default '',
  add column if not exists status text not null default '';
alter table public.community_profiles add constraint profile_avatar_format check(avatar='' or (length(avatar)<=90000 and avatar ~ '^data:image/(jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$'));
alter table public.community_profiles add constraint profile_cover_format check(cover='' or (length(cover)<=260000 and cover ~ '^data:image/(jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$'));
alter table public.community_profiles add constraint profile_username_format check(username='' or username ~ '^[a-z0-9_]{3,24}$');
alter table public.community_profiles add constraint profile_details_length check(length(location)<=60 and length(status)<=80 and length(website)<=240 and (website='' or website ~ '^https?://[^[:space:]]+$'));
create unique index profile_username_unique on public.community_profiles(lower(username)) where username<>'';

create table public.profile_follows(
 follower_id uuid not null references auth.users(id) on delete cascade,
 following_id uuid not null references public.community_profiles(user_id) on delete cascade,
 created_at timestamptz not null default now(),
 primary key(follower_id,following_id),check(follower_id<>following_id)
);
create index profile_following_lookup on public.profile_follows(following_id,follower_id);
alter table public.profile_follows enable row level security;
create policy follows_read on public.profile_follows for select to anon,authenticated using(
 follower_id=(select auth.uid()) or following_id=(select auth.uid()) or exists(select 1 from public.community_profiles p where p.user_id=following_id and p.is_public)
);
create policy follows_insert on public.profile_follows for insert to authenticated with check(
 follower_id=(select auth.uid()) and following_id<>follower_id and exists(select 1 from public.community_profiles p where p.user_id=following_id and p.is_public)
);
create policy follows_delete on public.profile_follows for delete to authenticated using(follower_id=(select auth.uid()));
grant select on public.profile_follows to anon,authenticated;
grant insert,delete on public.profile_follows to authenticated;

create function public.profile_social_snapshot() returns jsonb language sql stable security invoker set search_path='' as $$
 select jsonb_build_object(
  'profiles',coalesce((select jsonb_agg(p order by p.user_id) from (select user_id,name,bio,is_public,avatar,cover,username,location,website,status from public.community_profiles order by user_id limit 1000) p),'[]'::jsonb),
  'follows',coalesce((select jsonb_agg(f order by f.follower_id,f.following_id) from (select follower_id,following_id from public.profile_follows order by follower_id,following_id limit 10000) f),'[]'::jsonb)
 );
$$;
revoke all on function public.profile_social_snapshot() from public;
grant execute on function public.profile_social_snapshot() to anon,authenticated;
commit;
