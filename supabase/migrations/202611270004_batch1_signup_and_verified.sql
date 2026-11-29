-- Ran's fix list, BATCH 1 (before testers), and item 15 of the Consent and Notice Wording.
-- Apply after 202611260001_member_dashboard.sql and 202611270001_eyewee_link.sql, together with the matching app code.
-- Safe to run again.
--
--   1. No account without the sign-up form: the database refuses to create it.
--   2. Every new member has exactly one role (PhD student, postdoc or faculty), set from the form.
--   3. Verified = (ORCID sign-in, or a PubMed ID whose authors include the member)
--                 and (a Google Scholar, ResearchGate or LinkedIn link). The same for faculty.
--   4. "I don't have a publication yet": thesis and conference links; these members join Unverified.
--  15. Acceptance of Terms v8 and Privacy v7 is stored, append-only, and required to use any member function.

-- ---------------------------------------------------------------------------
-- The sign-up form. Only the server (service key) can write it, after validating it.
-- Before this, anyone could insert a row with the public key.
-- ---------------------------------------------------------------------------
alter table public.credential_applications
  add column if not exists member_role text check (member_role in ('phd_student', 'postdoc', 'faculty')),
  add column if not exists no_publication boolean not null default false,
  add column if not exists pmid_author_match boolean not null default false,
  add column if not exists terms_version text not null default '',
  add column if not exists privacy_version text not null default '',
  add column if not exists age_confirmed boolean not null default false;

drop policy if exists "public can submit credential applications" on public.credential_applications;
revoke insert, update, delete on public.credential_applications from anon, authenticated;
drop policy if exists "public can submit doc2postdoc signups" on public.doc2postdoc_signups;
revoke insert, update, delete on public.doc2postdoc_signups from anon, authenticated;

alter table public.doc2postdoc_profiles
  add column if not exists signup_completed_at timestamptz,
  add column if not exists signup_confirmed_at timestamptz,
  add column if not exists no_publication boolean not null default false,
  add column if not exists thesis_link text not null default '',
  add column if not exists conference_link text not null default '',
  add column if not exists pubmed_verified_at timestamptz,
  add column if not exists linkedin_url text not null default '',
  add column if not exists scholar_url text not null default '',
  add column if not exists researchgate_url text not null default '';

-- ---------------------------------------------------------------------------
-- Terms and Privacy versions, and acceptance records
-- ---------------------------------------------------------------------------
-- Keep in step with lib/d2p/legal.ts. Raising a version here makes everyone accept again at their next sign-in.
create or replace function public.d2p_legal_current() returns jsonb language sql immutable as
$$ select jsonb_build_object('terms', 'v8', 'privacy', 'v7') $$;

-- Append-only. No link to the account row: Privacy Policy 8.2 keeps consent records after an account is deleted.
create table if not exists public.d2p_acceptances (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  email text not null,
  terms_version text not null,
  privacy_version text not null,
  age_confirmed boolean not null check (age_confirmed),
  accepted_at timestamptz not null default now()
);
create index if not exists d2p_acceptances_user_idx on public.d2p_acceptances (user_id);
alter table public.d2p_acceptances enable row level security;
revoke all on public.d2p_acceptances from anon, authenticated;

create or replace function public.d2p_append_only() returns trigger language plpgsql as $$
begin raise exception '% is append-only', tg_table_name; end $$;
drop trigger if exists d2p_acceptances_append_only on public.d2p_acceptances;
create trigger d2p_acceptances_append_only before update or delete on public.d2p_acceptances
  for each row execute function public.d2p_append_only();

create or replace function public.d2p_has_accepted(member uuid) returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.d2p_acceptances where user_id = member
    and terms_version = public.d2p_legal_current() ->> 'terms' and privacy_version = public.d2p_legal_current() ->> 'privacy')
$$;

-- for the app's own gate: works before acceptance
create or replace function public.d2p_my_acceptance() returns boolean language sql stable security definer set search_path = public as
$$ select auth.uid() is not null and public.d2p_has_accepted(auth.uid()) $$;

create or replace function public.d2p_accept_terms(age_confirmed boolean) returns void language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'D2P: Sign in first.'; end if;
  if age_confirmed is not true then raise exception 'D2P: Tick the box to continue.'; end if;
  if public.d2p_has_accepted(me) then return; end if;
  insert into public.d2p_acceptances (user_id, email, terms_version, privacy_version, age_confirmed)
    select me, coalesce(u.email, ''), public.d2p_legal_current() ->> 'terms', public.d2p_legal_current() ->> 'privacy', true
    from auth.users u where u.id = me;
end $$;

-- Every member function starts with d2p_uid(), so this also stops direct calls made with a member's own token.
create or replace function public.d2p_uid() returns uuid language plpgsql stable security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'D2P: Sign in first.'; end if;
  if not public.d2p_has_accepted(auth.uid()) then
    raise exception 'D2P: Accept the current Terms of Use and Privacy Policy to continue.';
  end if;
  return auth.uid();
end $$;

-- ---------------------------------------------------------------------------
-- 1. No account without the form
-- ---------------------------------------------------------------------------
-- The newest complete form for this address. The link in the email lasts an hour; a week covers "resend".
create or replace function public.d2p_signup_form(address text) returns public.credential_applications
language sql stable security definer set search_path = public as $$
  select * from public.credential_applications a
  where lower(a.email) = lower(address) and a.member_role is not null and a.age_confirmed and char_length(btrim(a.full_name)) >= 2
    and a.terms_version = public.d2p_legal_current() ->> 'terms' and a.privacy_version = public.d2p_legal_current() ->> 'privacy'
    and a.created_at > now() - interval '7 days'
  order by a.created_at desc limit 1
$$;

-- Only Doc2Postdoc creates accounts in this Supabase project (eyewee has its own sign-in), so every new account
-- must come from the form. To add one by hand, first insert a complete row into credential_applications.
create or replace function public.d2p_require_signup_form() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.email is null or (public.d2p_signup_form(new.email)).id is null then
    raise exception 'D2P: Complete the sign-up form before an account can be created.';
  end if;
  return new;
end $$;
drop trigger if exists d2p_require_signup_form on auth.users;
create trigger d2p_require_signup_form before insert on auth.users for each row execute function public.d2p_require_signup_form();

-- ---------------------------------------------------------------------------
-- 2 and 4. The form becomes the profile: one role, links, and the acceptance record
-- ---------------------------------------------------------------------------
create or replace function public.d2p_apply_signup_form(member uuid, address text) returns void language plpgsql security definer set search_path = public as $$
declare f public.credential_applications := public.d2p_signup_form(address);
begin
  if f.id is null then return; end if;
  update public.doc2postdoc_profiles set
    display_name = left(btrim(f.full_name), 160),
    email = lower(address),
    role = f.member_role::public.doc2postdoc_role,
    -- PhD students pick Doc 1 or Doc 2 later
    stage_code = case f.member_role when 'postdoc' then 'postdoc' when 'faculty' then 'faculty' else '' end,
    no_publication = f.no_publication,
    orcid_id = case when f.no_publication then '' else f.orcid end,
    pubmed_id = case when f.no_publication then '' else f.pmid end,
    pubmed_verified_at = case when not f.no_publication and f.pmid <> '' and f.pmid_author_match then now() end,
    thesis_link = f.dissertation_link,
    conference_link = f.abstract_link,
    linkedin_url = f.linkedin,
    scholar_url = f.scholar,
    researchgate_url = f.researchgate,
    signup_completed_at = coalesce(signup_completed_at, now())
  where id = member;
  update public.credential_applications set user_id = member where id = f.id;
  if not public.d2p_has_accepted(member) then
    insert into public.d2p_acceptances (user_id, email, terms_version, privacy_version, age_confirmed, accepted_at)
    values (member, lower(address), f.terms_version, f.privacy_version, true, f.created_at);
  end if;
end $$;

create or replace function public.d2p_on_new_account() returns trigger language plpgsql security definer set search_path = public as $$
begin
  perform public.d2p_apply_signup_form(new.id, new.email);
  return new;
end $$;
-- Triggers run in name order: this one must come after on_auth_user_created_doc2postdoc, which makes the profile.
drop trigger if exists on_auth_user_signup_form on auth.users;
create trigger on_auth_user_signup_form after insert on auth.users for each row execute function public.d2p_on_new_account();

-- The first time the address is confirmed, the newest form wins (the one whose email was just opened).
-- Never again: a later form sent with a member's address must not change their profile.
create or replace function public.d2p_confirm_signup(member uuid) returns void language plpgsql security definer set search_path = public as $$
declare address text; waiting boolean;
begin
  select p.signup_completed_at is not null and p.signup_confirmed_at is null into waiting from public.doc2postdoc_profiles p where p.id = member;
  if waiting is not true then return; end if;
  select u.email into address from auth.users u where u.id = member;
  perform public.d2p_apply_signup_form(member, address);
  update public.doc2postdoc_profiles set signup_confirmed_at = now() where id = member;
  update public.credential_applications set email_verified_at = now(), user_id = member where lower(email) = lower(address) and email_verified_at is null;
end $$;

-- The role is chosen once. Later saves may move a PhD student between Doc 1 and Doc 2, nothing else.
create or replace function public.d2p_save_profile(p jsonb) returns void language plpgsql security definer set search_path = public as $$
declare me uuid := public.d2p_uid(); cur public.doc2postdoc_profiles; wanted text; allowed boolean;
begin
  select * into cur from public.doc2postdoc_profiles where id = me for update;
  wanted := coalesce(p->>'stage_code', cur.stage_code);
  if wanted <> cur.stage_code then
    allowed := case
      -- accounts made before the role question: may pick once, but not faculty
      when cur.signup_completed_at is null and cur.stage_code = '' then wanted in ('doc1', 'doc2', 'postdoc')
      when cur.role = 'phd_student' then wanted in ('doc1', 'doc2')
      when cur.role = 'postdoc' then wanted = 'postdoc'
      when cur.role = 'faculty' then wanted = 'faculty'
      else false end;
    if not allowed then raise exception 'D2P: Your role was set when you signed up. To change it, write to hello@doc2postdoc.com.'; end if;
  end if;

  update public.doc2postdoc_profiles set
    display_name = left(btrim(coalesce(p->>'display_name', display_name)), 160),
    stage_code = wanted,
    role = case when signup_completed_at is not null then role
      when wanted in ('doc1', 'doc2') then 'phd_student'::public.doc2postdoc_role
      when wanted = 'postdoc' then 'postdoc'::public.doc2postdoc_role else role end,
    pillar = left(coalesce(p->>'pillar', pillar), 120),
    thesis_topic = left(coalesce(p->>'thesis_topic', thesis_topic), 300),
    institution = left(btrim(coalesce(p->>'institution', institution)), 200),
    department = left(btrim(coalesce(p->>'department', department)), 200),
    city = left(btrim(coalesce(p->>'city', city)), 100),
    state_province = left(btrim(coalesce(p->>'state_province', state_province)), 100),
    country = left(btrim(coalesce(p->>'country', country)), 100),
    continent = left(coalesce(p->>'continent', continent), 40),
    usa_region = left(coalesce(p->>'usa_region', usa_region), 40),
    languages = left(coalesce(p->>'languages', languages), 300),
    hobbies = left(coalesce(p->>'hobbies', hobbies), 500),
    academic_memberships = left(coalesce(p->>'academic_memberships', academic_memberships), 500),
    social_memberships = left(coalesce(p->>'social_memberships', social_memberships), 500),
    marital_status = left(coalesce(p->>'marital_status', marital_status), 40),
    dietary = left(coalesce(p->>'dietary', dietary), 40),
    say_hello_opt_in = coalesce((p->>'say_hello_opt_in')::boolean, say_hello_opt_in),
    broadcast_opt_in = coalesce((p->>'broadcast_opt_in')::boolean, broadcast_opt_in),
    profile_completed_at = case when wanted <> '' and coalesce(p->>'pillar', pillar) <> ''
      then coalesce(profile_completed_at, now()) else profile_completed_at end
  where id = me;
  if p ? 'phone' or p ? 'contact_note' then
    insert into public.d2p_contacts (member_id, phone, note) values (me, left(coalesce(p->>'phone', ''), 40), left(coalesce(p->>'contact_note', ''), 300))
    on conflict (member_id) do update set phone = excluded.phone, note = excluded.note;
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- 3. The Verified rule
-- ---------------------------------------------------------------------------
-- Group B is a domain check only: the host must be the site itself or a subdomain of it.
create or replace function public.d2p_link_ok(url text, site text) returns boolean language sql immutable as $$
  select coalesce(url ~* ('^https?://([a-z0-9-]+\.)*' || replace(site, '.', '\.') || '(:[0-9]+)?([/?#][^[:space:]]*)?$'), false)
$$;

-- 'verified' | 'pending' (a typed ORCID iD without ORCID sign-in) | 'unverified'
create or replace function public.d2p_member_status(member uuid) returns text language sql stable security definer set search_path = public as $$
  select case
    when (p.orcid_verified_at is not null or p.pubmed_verified_at is not null)
      and (public.d2p_link_ok(p.linkedin_url, 'linkedin.com') or public.d2p_link_ok(p.researchgate_url, 'researchgate.net')
        or public.d2p_link_ok(p.scholar_url, 'scholar.google.com')) then 'verified'
    when p.orcid_id <> '' and p.orcid_verified_at is null then 'pending'
    else 'unverified' end
  from public.doc2postdoc_profiles p where p.id = member
$$;

-- A PubMed match was made against this ID and this name: changing either removes it until it is checked again.
create or replace function public.d2p_guard_pubmed() returns trigger language plpgsql as $$
begin
  if (new.pubmed_id is distinct from old.pubmed_id or new.display_name is distinct from old.display_name)
    and new.pubmed_verified_at is not distinct from old.pubmed_verified_at then
    new.pubmed_verified_at := null;
  end if;
  return new;
end $$;
drop trigger if exists d2p_guard_pubmed on public.doc2postdoc_profiles;
create trigger d2p_guard_pubmed before update on public.doc2postdoc_profiles for each row execute function public.d2p_guard_pubmed();

create or replace function public.d2p_save_links(linkedin text, scholar text, researchgate text, thesis text, conference text) returns void
language plpgsql security definer set search_path = public as $$
declare me uuid := public.d2p_uid();
begin
  if coalesce(linkedin, '') <> '' and not public.d2p_link_ok(linkedin, 'linkedin.com') then raise exception 'D2P: The LinkedIn link must be a linkedin.com address.'; end if;
  if coalesce(scholar, '') <> '' and not public.d2p_link_ok(scholar, 'scholar.google.com') then raise exception 'D2P: The Google Scholar link must be a scholar.google.com address.'; end if;
  if coalesce(researchgate, '') <> '' and not public.d2p_link_ok(researchgate, 'researchgate.net') then raise exception 'D2P: The ResearchGate link must be a researchgate.net address.'; end if;
  if coalesce(thesis, '') <> '' and thesis !~* '^https?://[^[:space:]]+$' then raise exception 'D2P: Enter a valid thesis link.'; end if;
  if coalesce(conference, '') <> '' and conference !~* '^https?://[^[:space:]]+$' then raise exception 'D2P: Enter a valid conference link.'; end if;
  update public.doc2postdoc_profiles set
    linkedin_url = left(coalesce(linkedin, ''), 500), scholar_url = left(coalesce(scholar, ''), 500),
    researchgate_url = left(coalesce(researchgate, ''), 500), thesis_link = left(coalesce(thesis, ''), 500),
    conference_link = left(coalesce(conference, ''), 500)
  where id = me;
end $$;

-- the dashboard also needs the member's own status
do $$ begin
  if to_regprocedure('public.d2p_me_base()') is null then alter function public.d2p_me() rename to d2p_me_base; end if;
end $$;
create or replace function public.d2p_me() returns jsonb language plpgsql security definer set search_path = public as $$
declare result jsonb := public.d2p_me_base();
begin
  return result || jsonb_build_object('status', public.d2p_member_status(public.d2p_uid()));
end $$;

-- ---------------------------------------------------------------------------
-- Execution rights: nothing by default
-- ---------------------------------------------------------------------------
revoke all on function public.d2p_legal_current(), public.d2p_append_only(), public.d2p_has_accepted(uuid), public.d2p_my_acceptance(),
  public.d2p_accept_terms(boolean), public.d2p_uid(), public.d2p_signup_form(text), public.d2p_require_signup_form(),
  public.d2p_apply_signup_form(uuid, text), public.d2p_on_new_account(), public.d2p_confirm_signup(uuid), public.d2p_save_profile(jsonb),
  public.d2p_link_ok(text, text), public.d2p_member_status(uuid), public.d2p_guard_pubmed(), public.d2p_save_links(text, text, text, text, text),
  public.d2p_me_base(), public.d2p_me() from public, anon, authenticated;
grant execute on function public.d2p_my_acceptance(), public.d2p_accept_terms(boolean), public.d2p_save_profile(jsonb),
  public.d2p_save_links(text, text, text, text, text), public.d2p_me() to authenticated;
grant execute on function public.d2p_confirm_signup(uuid) to service_role;
