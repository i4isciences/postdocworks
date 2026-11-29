-- Apply after 202611290009_landra.sql. Safe to run again.
--
--   1. Tables and file uploads left over from removed features can no longer be reached with a client key.
--      No data is deleted.
--   2. The dashboard eye follows eyewee's real allowance: 20 messages in any 24 hours.

do $$
declare t text;
begin
  foreach t in array array[
    'registrations', 'doc2postdoc_posts', 'doc2postdoc_conversations', 'doc2postdoc_messages', 'doc2postdoc_private_assets',
    'doc2postdoc_disputes', 'doc2postdoc_achievements', 'doc2postdoc_certifications', 'doc2postdoc_education',
    'doc2postdoc_experience', 'doc2postdoc_credibility_inputs', 'doc2postdoc_credibility_runs', 'doc2postdoc_mentorship_outcomes',
    'doc2postdoc_mentor_reputation', 'eyewee_conversations', 'eyewee_messages'] loop
    if to_regclass('public.' || t) is not null then
      execute format('revoke all on public.%I from anon, authenticated', t);
    end if;
  end loop;
end $$;

-- nothing uploads files any more: a signed-in member could otherwise host any file on a public address
drop policy if exists "members upload own avatar" on storage.objects;
drop policy if exists "members update own avatar" on storage.objects;
drop policy if exists "members delete own avatar" on storage.objects;
drop policy if exists "members upload own post media" on storage.objects;

-- the dashboard also needs the member's own status, and today's eyewee use
create or replace function public.d2p_me() returns jsonb language plpgsql security definer set search_path = public as $$
declare result jsonb := public.d2p_me_base(); me uuid := public.d2p_uid();
begin
  return result || jsonb_build_object('status', public.d2p_member_status(me),
    'usage', (select count(*) from public.d2p_eyewee_uses u where u.member_id = me and u.used_at > now() - interval '24 hours'));
end $$;
revoke all on function public.d2p_me() from public, anon, authenticated;
grant execute on function public.d2p_me() to authenticated;

-- ---------------------------------------------------------------------------
--   3. Disconnecting also withdraws the sharing choice, so the export returns nothing until the member connects again.
-- ---------------------------------------------------------------------------
create or replace function public.d2p_eyewee_disconnect() returns void language plpgsql security definer set search_path = public as $$
declare me uuid := public.d2p_uid();
begin
  if public.d2p_eyewee_agreed(me) then
    insert into public.d2p_eyewee_choices (member_id, fields_version, choice, chosen_at)
    values (me, public.d2p_eyewee_fields_version(), 'not_now', clock_timestamp());
  end if;
  if to_regclass('public.eyewee_device_doc2postdoc_link') is null then return; end if;
  if to_regclass('public.eyewee_device_memory_facts') is not null then
    execute 'delete from public.eyewee_device_memory_facts f using public.eyewee_device_doc2postdoc_link l
      where l.device_id = f.device_id and l.doc2postdoc_user_id = $1 and f.source = ''doc2postdoc''' using me;
  end if;
  execute 'delete from public.eyewee_device_doc2postdoc_link where doc2postdoc_user_id = $1' using me;
end $$;
revoke all on function public.d2p_eyewee_disconnect() from public, anon, authenticated;
grant execute on function public.d2p_eyewee_disconnect() to authenticated;
