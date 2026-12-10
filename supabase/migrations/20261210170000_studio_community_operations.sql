-- Cross-account operations are reserved for full studio administrators.
create function tinyme_studio_private.require_full_operator() returns void
language plpgsql stable security invoker set search_path = '' as $$
begin
  if auth.uid() is null or (tinyme_studio_private.current_access()->>'full')::boolean is not true then
    raise exception 'Full studio access required' using errcode = '42501';
  end if;
end;
$$;
revoke all on function tinyme_studio_private.require_full_operator() from public, anon, authenticated;

create function tinyme_studio_private.publications(p_kind text, p_search text, p_offset integer)
returns table(id uuid, owner_id uuid, title text, excerpt text, author text)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform tinyme_studio_private.require_full_operator();
  return query
    with visible as (
      select s.id, s.user_id, s.title, s.description, coalesce(p.name, 'Участник') as author
      from public.product_selections s left join public.community_profiles p on p.user_id = s.user_id
      where p_kind = 'selection' and s.is_public
      union all
      select e.id, e.owner, e.entry->>'title', left(e.entry->>'caption', 400), p.name
      from tinyme_interests.entries e join public.community_profiles p on p.user_id = e.owner
      where p_kind = 'interest' and e.shared and p.is_public
    )
    select v.* from visible v
    where strpos(lower(concat_ws(' ',v.title,v.author)), lower(trim(coalesce(p_search,'')))) > 0
    order by lower(v.title), v.id limit 26 offset greatest(0,p_offset);
end;
$$;

create function tinyme_studio_private.unpublish(p_kind text, p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare removed_title text;
begin
  perform tinyme_studio_private.require_full_operator();
  if p_kind = 'selection' then
    update public.product_selections set is_public=false where id=p_id and is_public returning title into removed_title;
  elsif p_kind = 'interest' then
    update tinyme_interests.entries e set shared=false, entry=e.entry || '{"shared":false}'::jsonb
    where e.id=p_id and e.shared and exists (
      select 1 from public.community_profiles p where p.user_id=e.owner and p.is_public
    ) returning e.entry->>'title' into removed_title;
  else
    raise exception 'Unknown publication type' using errcode='22023';
  end if;
  if not found then raise exception 'Publication is no longer public' using errcode='P0002'; end if;
  insert into public.studio_activity_log(action) values (
    left(concat(case p_kind when 'selection' then 'Снята с показа подборка «' else 'Снята с показа запись «' end,removed_title,'»'),500)
  );
end;
$$;

create index if not exists studio_ledger_recent on public.wallet_ledger(created_at desc,id desc);
create function tinyme_studio_private.wallet_activity(p_search text, p_direction text, p_offset integer)
returns table(id uuid, owner_id uuid, author text, delta bigint, balance_after bigint, created_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform tinyme_studio_private.require_full_operator();
  return query
    select l.id,l.user_id,coalesce(p.name,'Участник'),l.delta,l.balance_after,l.created_at
    from public.wallet_ledger l left join public.community_profiles p on p.user_id=l.user_id
    where (p_direction='all' or (p_direction='credit' and l.delta>0) or (p_direction='debit' and l.delta<0))
      and (strpos(lower(coalesce(p.name,'Участник')),lower(trim(coalesce(p_search,''))))>0
        or l.user_id::text=trim(p_search))
    order by l.created_at desc,l.id desc limit 26 offset greatest(0,p_offset);
end;
$$;

create function public.studio_publications(p_kind text, p_search text, p_offset integer)
returns table(id uuid, owner_id uuid, title text, excerpt text, author text)
language sql stable security invoker set search_path='' as $$
  select * from tinyme_studio_private.publications(p_kind,p_search,p_offset);
$$;
create function public.studio_unpublish(p_kind text, p_id uuid) returns void
language sql security invoker set search_path='' as $$
  select tinyme_studio_private.unpublish(p_kind,p_id);
$$;
create function public.studio_wallet_activity(p_search text, p_direction text, p_offset integer)
returns table(id uuid, owner_id uuid, author text, delta bigint, balance_after bigint, created_at timestamptz)
language sql stable security invoker set search_path='' as $$
  select * from tinyme_studio_private.wallet_activity(p_search,p_direction,p_offset);
$$;

revoke all on function tinyme_studio_private.publications(text,text,integer), tinyme_studio_private.unpublish(text,uuid),
  tinyme_studio_private.wallet_activity(text,text,integer), public.studio_publications(text,text,integer),
  public.studio_unpublish(text,uuid), public.studio_wallet_activity(text,text,integer) from public, anon;
grant execute on function tinyme_studio_private.publications(text,text,integer), tinyme_studio_private.unpublish(text,uuid),
  tinyme_studio_private.wallet_activity(text,text,integer), public.studio_publications(text,text,integer),
  public.studio_unpublish(text,uuid), public.studio_wallet_activity(text,text,integer) to authenticated;
