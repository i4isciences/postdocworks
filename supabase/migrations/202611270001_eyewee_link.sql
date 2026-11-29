-- The contract between Doc2Postdoc and eyewee (a separate app on the same Supabase project).
--
-- eyewee never reads member tables for profile data. It calls d2p_eyewee_export with its service
-- key, so what may leave Doc2Postdoc is decided here, in one place. It records tool use through
-- d2p_eyewee_record, which is what earns eyewee points.

-- Members could call this themselves and award their own eyewee points. Only real use in eyewee
-- counts now.
drop function if exists public.d2p_eyewee_use(text);

-- Shared with eyewee: professional and research details only. Never contact details, email,
-- marital status, diet, hobbies or social memberships. An ORCID iD is passed only once the
-- member has proved it is theirs.
create function public.d2p_eyewee_export(member uuid) returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'displayName', display_name,
    'stage', case stage_code when 'doc1' then 'PhD student (Doc 1)' when 'doc2' then 'PhD student (Doc 2)'
      when 'postdoc' then 'Postdoc' when 'faculty' then 'Faculty' else '' end,
    'field', pillar,
    'thesisTopic', thesis_topic,
    'focusKeywords', to_jsonb(focus_keywords),
    'institution', institution,
    'department', department,
    'location', concat_ws(', ', nullif(city, ''), nullif(state_province, ''), nullif(country, '')),
    'languages', coalesce(nullif(languages, 'Prefer not to say'), ''),
    'academicMemberships', coalesce(nullif(academic_memberships, 'Prefer not to say'), ''),
    'badges', to_jsonb(public.d2p_badges(id)),
    'orcid', case when orcid_verified_at is not null then orcid_id end)
  from public.doc2postdoc_profiles where id = member
$$;

create function public.d2p_eyewee_record(member uuid, tool text) returns void language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  if not exists (select 1 from public.doc2postdoc_profiles where id = member) then return; end if;
  insert into public.d2p_eyewee_uses (member_id, tool) values (member, left(tool, 40));
  select count(*) into n from public.d2p_points where member_id = member and kind = 'eyewee';
  -- 5 points a session, up to 10 in total, at most one award a day.
  if n < 2 and not exists (select 1 from public.d2p_points where member_id = member and kind = 'eyewee' and created_at > now() - interval '1 day') then
    perform public.d2p_award(member, 'eyewee', (n + 1)::text, 5);
  end if;
end $$;

-- The link table belongs to eyewee's migrations, so these tolerate it not existing yet.
create function public.d2p_eyewee_status() returns jsonb language plpgsql stable security definer set search_path = public as $$
declare me uuid := public.d2p_uid(); result jsonb := '{"devices": 0, "connectedAt": null}';
begin
  if to_regclass('public.eyewee_device_doc2postdoc_link') is not null then
    execute 'select jsonb_build_object(''devices'', count(*), ''connectedAt'', max(connected_at))
      from public.eyewee_device_doc2postdoc_link where doc2postdoc_user_id = $1' into result using me;
  end if;
  return result;
end $$;

-- Disconnecting from this side removes the link and the memory facts eyewee copied through it.
create function public.d2p_eyewee_disconnect() returns void language plpgsql security definer set search_path = public as $$
declare me uuid := public.d2p_uid();
begin
  if to_regclass('public.eyewee_device_doc2postdoc_link') is null then return; end if;
  if to_regclass('public.eyewee_device_memory_facts') is not null then
    execute 'delete from public.eyewee_device_memory_facts f using public.eyewee_device_doc2postdoc_link l
      where l.device_id = f.device_id and l.doc2postdoc_user_id = $1 and f.source = ''doc2postdoc''' using me;
  end if;
  execute 'delete from public.eyewee_device_doc2postdoc_link where doc2postdoc_user_id = $1' using me;
end $$;

revoke all on function public.d2p_eyewee_export(uuid), public.d2p_eyewee_record(uuid, text),
  public.d2p_eyewee_status(), public.d2p_eyewee_disconnect() from public, anon, authenticated;
grant execute on function public.d2p_eyewee_export(uuid), public.d2p_eyewee_record(uuid, text) to service_role;
grant execute on function public.d2p_eyewee_status(), public.d2p_eyewee_disconnect() to authenticated;
