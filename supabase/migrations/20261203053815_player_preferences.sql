alter table public.player_saves drop constraint player_saves_section_check;
alter table public.player_saves add constraint player_saves_section_check
  check (section in ('progress', 'music', 'preferences'));

-- Apply only changed preferences so edits to different controls can be made on separate devices.
create function public.patch_player_preferences(expected_owner uuid, preference_patch jsonb)
returns jsonb language plpgsql security invoker set search_path = ''
as $$
declare saved public.player_saves;
begin
  if auth.uid() is null or auth.uid() is distinct from expected_owner then
    raise exception 'Invalid account' using errcode = '42501';
  end if;
  if jsonb_typeof(preference_patch) is distinct from 'object'
      or preference_patch = '{}'::jsonb
      or preference_patch - array['theme','lighting','season','lights','rain','storm','wind','motion','residentLook','residentMode'] <> '{}'::jsonb
      or octet_length(preference_patch::text) > 8192 then
    raise exception 'Invalid preferences' using errcode = '22023';
  end if;

  insert into public.player_saves as existing (user_id, section, value)
  values (expected_owner, 'preferences', preference_patch)
  on conflict (user_id, section) do update
    set value = existing.value || excluded.value, revision = existing.revision + 1
  returning * into saved;

  return jsonb_build_object('revision', saved.revision, 'value', saved.value);
end;
$$;
revoke all on function public.patch_player_preferences(uuid,jsonb) from public, anon;
grant execute on function public.patch_player_preferences(uuid,jsonb) to authenticated;
