-- Ranjit, December 1, 2026: one researcher = one account = one member ID. Research identifiers decide it.
-- Apply after 202612010016_member_id_permanent.sql, together with the matching app code. Safe to run again.
-- It deletes nothing. If any duplicate already exists, an index below fails and the WHOLE script changes nothing:
-- run the read-only duplicate count first. Run on the live database only with a "go".
--
--   ORCID          linked by sign-in: on one account only. A typed iD never blocks the person who signs in with it.
--   Profile links  Google Scholar (user=), LinkedIn (/in/name) and ResearchGate (/profile/name): one account each.
--   PubMed         a PMID is a paper, so co-authors share it. One account for each AUTHOR POSITION on a paper.
--
-- These are public identifiers, not passwords. Only ORCID sign-in proves control, so a dispute over a link is
-- settled by a person, never automatically.
begin;

-- ---------------------------------------------------------------------------
-- 1. Normalised values (immutable, and schema-qualified so a restored copy can build the indexes)
-- ---------------------------------------------------------------------------
-- %XX written out, so that an encoded spelling of a name is the same name
create or replace function public.d2p_url_decode(value text) returns text language plpgsql immutable as $$
declare result bytea := ''; i integer := 1; n integer := char_length(value);
begin
  if value is null or position('%' in value) = 0 then return value; end if;
  while i <= n loop
    if substr(value, i, 1) = '%' and substr(value, i + 1, 2) ~ '^[0-9A-Fa-f]{2}$' then
      result := result || decode(substr(value, i + 1, 2), 'hex'); i := i + 3;
    else
      result := result || convert_to(substr(value, i, 1), 'UTF8'); i := i + 1;
    end if;
  end loop;
  return convert_from(result, 'UTF8');
exception when others then return value; -- not valid UTF-8: compare it as written
end $$;

create or replace function public.d2p_url_path(url text) returns text language sql immutable as
-- the address may be typed with or without https:// (linkedin.com/in/name is a valid way to write it)
$$ select regexp_replace(regexp_replace(coalesce(url, ''), '^(?:[A-Za-z][A-Za-z0-9+.-]*://)?[^/?#]*', ''), '[?#].*$', '') $$;

-- null means "no profile part found"
create or replace function public.d2p_profile_key(site text, url text) returns text language sql immutable as $$
  select nullif(case site
    when 'linkedin' then lower(public.d2p_url_decode(substring(public.d2p_url_path(url) from '^/+[Ii][Nn]/+([^/]+)')))
    when 'researchgate' then lower(public.d2p_url_decode(substring(public.d2p_url_path(url) from '^/+[Pp][Rr][Oo][Ff][Ii][Ll][Ee]/+([^/]+)')))
    -- Scholar IDs are case-sensitive
    when 'scholar' then public.d2p_url_decode(substring(regexp_replace(coalesce(url, ''), '#.*$', '') from '[?&]user=([^&]+)'))
  end, '')
$$;

create or replace function public.d2p_orcid_key(value text) returns text language sql immutable as
$$ select nullif(upper(btrim(coalesce(value, ''))), '') $$;

create or replace function public.d2p_pmid_key(value text) returns text language sql immutable as
$$ select nullif(ltrim(btrim(coalesce(value, '')), '0'), '') $$;

-- the ORCID check digit, ISO 7064 mod 11-2
create or replace function public.d2p_orcid_ok(value text) returns boolean language plpgsql immutable as $$
declare digits text; total integer := 0; i integer; expected integer;
begin
  if value is null or value !~ '^\d{4}-\d{4}-\d{4}-\d{3}[0-9X]$' then return false; end if;
  digits := replace(value, '-', '');
  for i in 1..15 loop total := (total + substr(digits, i, 1)::integer) * 2; end loop;
  expected := (12 - total % 11) % 11;
  return substr(digits, 16, 1) = case when expected = 10 then 'X' else expected::text end;
end $$;

-- ---------------------------------------------------------------------------
-- 2. Author position, and a record of what was refused or removed (no identifier is stored in the record)
-- ---------------------------------------------------------------------------
alter table public.doc2postdoc_profiles add column if not exists pubmed_author_position integer check (pubmed_author_position > 0);
alter table public.credential_applications add column if not exists pmid_author_positions integer[] not null default '{}';

create table if not exists public.d2p_identity_notes (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references public.doc2postdoc_profiles(id) on delete cascade,
  kind text not null check (kind in ('orcid', 'linkedin', 'scholar', 'researchgate', 'pubmed')),
  action text not null check (action in ('refused', 'pending_removed')),
  created_at timestamptz not null default now()
);
create index if not exists d2p_identity_notes_member_idx on public.d2p_identity_notes (member_id, created_at desc);
alter table public.d2p_identity_notes enable row level security;
revoke all on public.d2p_identity_notes from anon, authenticated;

-- ---------------------------------------------------------------------------
-- 3. The rules themselves: unique indexes, so they hold even when two requests arrive at once
-- ---------------------------------------------------------------------------
create unique index if not exists d2p_one_orcid_signin on public.doc2postdoc_profiles (public.d2p_orcid_key(orcid_id))
  where orcid_verified_at is not null;
create unique index if not exists d2p_one_linkedin on public.doc2postdoc_profiles (public.d2p_profile_key('linkedin', linkedin_url))
  where public.d2p_profile_key('linkedin', linkedin_url) is not null;
create unique index if not exists d2p_one_scholar on public.doc2postdoc_profiles (public.d2p_profile_key('scholar', scholar_url))
  where public.d2p_profile_key('scholar', scholar_url) is not null;
create unique index if not exists d2p_one_researchgate on public.doc2postdoc_profiles (public.d2p_profile_key('researchgate', researchgate_url))
  where public.d2p_profile_key('researchgate', researchgate_url) is not null;
create unique index if not exists d2p_one_pubmed_author on public.doc2postdoc_profiles (public.d2p_pmid_key(pubmed_id), pubmed_author_position)
  where pubmed_verified_at is not null and pubmed_author_position is not null;

-- a PubMed match that is removed takes its author position with it
create or replace function public.d2p_guard_pubmed() returns trigger language plpgsql as $$
begin
  if (new.pubmed_id is distinct from old.pubmed_id or new.display_name is distinct from old.display_name)
    and new.pubmed_verified_at is not distinct from old.pubmed_verified_at then
    new.pubmed_verified_at := null;
  end if;
  if new.pubmed_verified_at is null then new.pubmed_author_position := null; end if;
  return new;
end $$;

-- The real owner signs in with ORCID: every Pending claim of that iD on another account is removed, and recorded.
create or replace function public.d2p_orcid_owner() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.orcid_verified_at is not null and public.d2p_orcid_key(new.orcid_id) is not null
     and (old.orcid_verified_at is null or old.orcid_id is distinct from new.orcid_id) then
    with removed as (
      update public.doc2postdoc_profiles set orcid_id = ''
      where id <> new.id and orcid_verified_at is null and public.d2p_orcid_key(orcid_id) = public.d2p_orcid_key(new.orcid_id)
      returning id)
    insert into public.d2p_identity_notes (member_id, kind, action) select id, 'orcid', 'pending_removed' from removed;
  end if;
  return new;
end $$;
drop trigger if exists d2p_orcid_owner on public.doc2postdoc_profiles;
create trigger d2p_orcid_owner after update on public.doc2postdoc_profiles
  for each row execute function public.d2p_orcid_owner();

-- ---------------------------------------------------------------------------
-- 4. The member's own saves
-- ---------------------------------------------------------------------------
create or replace function public.d2p_link_identity(orcid text, pubmed text) returns void language plpgsql security definer set search_path = public as $$
declare me uuid := public.d2p_uid(); current_orcid text;
begin
  orcid := upper(btrim(orcid)); -- a lowercase x or stray spaces are not a different iD
  if orcid is not null then
    select orcid_id into current_orcid from public.doc2postdoc_profiles where id = me;
    if orcid <> '' and orcid is distinct from current_orcid then
      if not public.d2p_orcid_ok(orcid) then raise exception 'D2P: Enter a valid ORCID iD.'; end if;
      if exists (select 1 from public.doc2postdoc_profiles p where p.id <> me and p.orcid_verified_at is not null
          and public.d2p_orcid_key(p.orcid_id) = public.d2p_orcid_key(orcid)) then
        raise exception 'D2P: This ORCID iD is already linked to another account. If it is yours, contact us.';
      end if;
    end if;
    update public.doc2postdoc_profiles set orcid_verified_at = case when orcid_id = orcid then orcid_verified_at end,
      focus_keywords = case when orcid_id = orcid then focus_keywords else '{}' end, orcid_id = orcid where id = me;
  end if;
  if pubmed is not null then
    if pubmed <> '' and pubmed !~ '^\d{4,9}$' then raise exception 'D2P: Enter a valid PubMed ID.'; end if;
    update public.doc2postdoc_profiles set pubmed_id = pubmed where id = me;
  end if;
end $$;

create or replace function public.d2p_save_links(linkedin text, scholar text, researchgate text, thesis text, conference text) returns void
language plpgsql security definer set search_path = public as $$
declare me uuid := public.d2p_uid(); cur public.doc2postdoc_profiles;
begin
  if coalesce(linkedin, '') <> '' and not public.d2p_link_ok(linkedin, 'linkedin.com') then raise exception 'D2P: The LinkedIn link must be a linkedin.com address.'; end if;
  if coalesce(scholar, '') <> '' and not public.d2p_link_ok(scholar, 'scholar.google.com') then raise exception 'D2P: The Google Scholar link must be a scholar.google.com address.'; end if;
  if coalesce(researchgate, '') <> '' and not public.d2p_link_ok(researchgate, 'researchgate.net') then raise exception 'D2P: The ResearchGate link must be a researchgate.net address.'; end if;
  if coalesce(thesis, '') <> '' and thesis !~* '^https?://[^[:space:]]+$' then raise exception 'D2P: Enter a valid thesis link.'; end if;
  if coalesce(conference, '') <> '' and conference !~* '^https?://[^[:space:]]+$' then raise exception 'D2P: Enter a valid conference link.'; end if;
  select * into cur from public.doc2postdoc_profiles where id = me for update;
  -- a new or changed link must point at a profile, or it could not be compared with anyone else's
  if coalesce(linkedin, '') <> '' and linkedin is distinct from cur.linkedin_url and public.d2p_profile_key('linkedin', linkedin) is null then
    raise exception 'D2P: LinkedIn: paste your profile link from linkedin.com, like linkedin.com/in/your-name';
  end if;
  if coalesce(scholar, '') <> '' and scholar is distinct from cur.scholar_url and public.d2p_profile_key('scholar', scholar) is null then
    raise exception 'D2P: Google Scholar: paste your profile link from scholar.google.com, like scholar.google.com/citations?user=your-id';
  end if;
  if coalesce(researchgate, '') <> '' and researchgate is distinct from cur.researchgate_url and public.d2p_profile_key('researchgate', researchgate) is null then
    raise exception 'D2P: ResearchGate: paste your profile link from researchgate.net, like researchgate.net/profile/Your-Name';
  end if;
  begin
    update public.doc2postdoc_profiles set
      linkedin_url = left(coalesce(linkedin, ''), 500), scholar_url = left(coalesce(scholar, ''), 500),
      researchgate_url = left(coalesce(researchgate, ''), 500), thesis_link = left(coalesce(thesis, ''), 500),
      conference_link = left(coalesce(conference, ''), 500)
    where id = me;
  exception when unique_violation then
    raise exception 'D2P: This profile is already linked to another account. If it is yours, contact us.';
  end;
end $$;

-- ---------------------------------------------------------------------------
-- 5. The server's PubMed match: takes the first matching author position that no other account holds
-- ---------------------------------------------------------------------------
create or replace function public.d2p_set_pubmed_match(member uuid, p_pmid text, p_name text, positions integer[]) returns text
language plpgsql security definer set search_path = public as $$
declare spot integer;
begin
  -- only for the name and paper that were checked
  perform 1 from public.doc2postdoc_profiles where id = member and pubmed_id = p_pmid and display_name = p_name for update;
  if not found then return 'changed'; end if;
  foreach spot in array coalesce(positions, '{}') loop
    begin
      update public.doc2postdoc_profiles set pubmed_verified_at = now(), pubmed_author_position = spot where id = member;
      return 'match';
    exception when unique_violation then null; -- that author is taken: try the next one with the same name
    end;
  end loop;
  update public.doc2postdoc_profiles set pubmed_verified_at = null where id = member;
  return case when coalesce(cardinality(positions), 0) = 0 then 'no_match' else 'taken' end;
end $$;

-- Asked by the sign-up form before it is saved. The caller's own account (same email) never counts.
create or replace function public.d2p_identity_taken(p_email text, p_orcid text, p_linkedin text, p_scholar text,
  p_researchgate text, p_pmid text, p_positions integer[]) returns text
language plpgsql stable security definer set search_path = public as $$
declare mine uuid[];
begin
  select coalesce(array_agg(u.id), '{}') into mine from auth.users u where lower(u.email) = lower(btrim(coalesce(p_email, '')));
  if public.d2p_orcid_key(p_orcid) is not null and exists (select 1 from public.doc2postdoc_profiles p
      where p.id <> all (mine) and p.orcid_verified_at is not null and public.d2p_orcid_key(p.orcid_id) = public.d2p_orcid_key(p_orcid)) then
    return 'orcid';
  end if;
  if exists (select 1 from public.doc2postdoc_profiles p where p.id <> all (mine) and (
       public.d2p_profile_key('linkedin', p.linkedin_url) = public.d2p_profile_key('linkedin', p_linkedin)
    or public.d2p_profile_key('scholar', p.scholar_url) = public.d2p_profile_key('scholar', p_scholar)
    or public.d2p_profile_key('researchgate', p.researchgate_url) = public.d2p_profile_key('researchgate', p_researchgate))) then
    return 'profile';
  end if;
  -- refused only when every author position that fits this name is already held
  if coalesce(cardinality(p_positions), 0) > 0 and not exists (
      select 1 from unnest(p_positions) spot where not exists (select 1 from public.doc2postdoc_profiles p
        where p.id <> all (mine) and p.pubmed_verified_at is not null and p.pubmed_author_position = spot
          and public.d2p_pmid_key(p.pubmed_id) = public.d2p_pmid_key(p_pmid))) then
    return 'profile';
  end if;
  return null;
end $$;

-- What was left out of this member's own account because another account holds it, and is still empty.
create or replace function public.d2p_identity_refused() returns text[] language sql stable security definer set search_path = public as $$
  select coalesce(array_agg(distinct n.kind), '{}') from public.d2p_identity_notes n
  join public.doc2postdoc_profiles p on p.id = n.member_id
  where n.member_id = public.d2p_uid() and n.action = 'refused' and case n.kind
    when 'orcid' then p.orcid_id = '' when 'linkedin' then p.linkedin_url = '' when 'scholar' then p.scholar_url = ''
    when 'researchgate' then p.researchgate_url = '' else p.pubmed_verified_at is null end
$$;

-- ---------------------------------------------------------------------------
-- 6. The sign-up form becomes the profile. A taken identifier is left out and recorded: it must never stop
--    the account being confirmed. (Otherwise as in 202611300011_legal_effective_dates.sql.)
-- ---------------------------------------------------------------------------
create or replace function public.d2p_apply_form(member uuid, form_id uuid) returns void language plpgsql security definer set search_path = public as $$
declare f public.credential_applications; item record; spot integer; matched boolean := false; o text;
begin
  select * into f from public.credential_applications where id = form_id;
  if f.id is null then raise exception 'D2P: Sign-up form not found.'; end if;
  o := upper(btrim(coalesce(f.orcid, ''))); -- a lowercase x or stray spaces are not a different iD
  update public.doc2postdoc_profiles set
    display_name = left(btrim(f.full_name), 160),
    email = lower(f.email),
    role = f.member_role::public.doc2postdoc_role,
    stage_code = case f.member_role when 'postdoc' then 'postdoc' when 'faculty' then 'faculty' else '' end,
    no_publication = f.no_publication,
    orcid_id = '', linkedin_url = '', scholar_url = '', researchgate_url = '',
    pubmed_id = case when f.no_publication then '' else f.pmid end,
    thesis_link = f.dissertation_link,
    conference_link = f.abstract_link,
    signup_completed_at = coalesce(signup_completed_at, now()),
    signup_confirmed_at = now()
  where id = member;

  if not f.no_publication and o <> '' then
    if exists (select 1 from public.doc2postdoc_profiles p where p.id <> member and p.orcid_verified_at is not null
        and public.d2p_orcid_key(p.orcid_id) = public.d2p_orcid_key(o)) then
      insert into public.d2p_identity_notes (member_id, kind, action) values (member, 'orcid', 'refused');
    elsif public.d2p_orcid_ok(o) then
      update public.doc2postdoc_profiles set orcid_id = o where id = member;
    end if;
  end if;

  for item in select * from (values ('linkedin', f.linkedin), ('scholar', f.scholar), ('researchgate', f.researchgate)) v(site, url) loop
    continue when coalesce(item.url, '') = '';
    begin
      update public.doc2postdoc_profiles set
        linkedin_url = case when item.site = 'linkedin' then item.url else linkedin_url end,
        scholar_url = case when item.site = 'scholar' then item.url else scholar_url end,
        researchgate_url = case when item.site = 'researchgate' then item.url else researchgate_url end
      where id = member;
    exception when unique_violation then
      insert into public.d2p_identity_notes (member_id, kind, action) values (member, item.site, 'refused');
    end;
  end loop;

  -- a separate statement: changing the name or PubMed ID clears the match (d2p_guard_pubmed). A match counts only
  -- with its author position; a form saved without one is checked again when the member presses Save.
  update public.doc2postdoc_profiles set pubmed_verified_at = null where id = member;
  if not f.no_publication and f.pmid <> '' and f.pmid_author_match and cardinality(f.pmid_author_positions) > 0 then
    foreach spot in array f.pmid_author_positions loop
      begin
        update public.doc2postdoc_profiles set pubmed_verified_at = now(), pubmed_author_position = spot where id = member;
        matched := true;
      exception when unique_violation then null;
      end;
      exit when matched;
    end loop;
    if not matched then insert into public.d2p_identity_notes (member_id, kind, action) values (member, 'pubmed', 'refused'); end if;
  end if;

  if not public.d2p_has_accepted(member) then
    insert into public.d2p_acceptances (
      user_id, email, terms_version, privacy_version, terms_effective_date, privacy_effective_date, age_confirmed, accepted_at
    )
    values (
      member,
      lower(f.email),
      f.terms_version,
      f.privacy_version,
      coalesce(nullif(f.terms_effective_date, ''), public.d2p_legal_current() ->> 'termsEffectiveDate'),
      coalesce(nullif(f.privacy_effective_date, ''), public.d2p_legal_current() ->> 'privacyEffectiveDate'),
      true,
      f.created_at
    );
  end if;
  update public.credential_applications set user_id = member, email_verified_at = coalesce(email_verified_at, now()) where id = f.id;
  update public.credential_applications set email_verified_at = now()
    where lower(email) = lower(f.email) and email_verified_at is null;
  if f.endorser_email <> '' and f.endorser_name <> '' then
    begin
      perform public.d2p_add_endorser(member, f.endorser_name, f.endorser_email);
    exception when others then null; -- an unusable endorser must never block the sign-up
    end;
  end if;
end $$;

revoke all on function public.d2p_url_decode(text), public.d2p_url_path(text), public.d2p_profile_key(text, text),
  public.d2p_orcid_key(text), public.d2p_pmid_key(text), public.d2p_orcid_ok(text), public.d2p_guard_pubmed(),
  public.d2p_orcid_owner(), public.d2p_link_identity(text, text), public.d2p_save_links(text, text, text, text, text),
  public.d2p_set_pubmed_match(uuid, text, text, integer[]),
  public.d2p_identity_taken(text, text, text, text, text, text, integer[]), public.d2p_identity_refused(),
  public.d2p_apply_form(uuid, uuid) from public, anon, authenticated;
-- index expressions run as whoever writes the row (the sign-in service writes ORCID sign-ins, so it needs them too).
-- These five only handle text; they read no table.
grant execute on function public.d2p_url_decode(text), public.d2p_url_path(text), public.d2p_profile_key(text, text),
  public.d2p_orcid_key(text), public.d2p_pmid_key(text) to public;
grant execute on function public.d2p_link_identity(text, text), public.d2p_save_links(text, text, text, text, text),
  public.d2p_identity_refused() to authenticated;
grant execute on function public.d2p_set_pubmed_match(uuid, text, text, integer[]),
  public.d2p_identity_taken(text, text, text, text, text, text, integer[]) to service_role;

commit;
