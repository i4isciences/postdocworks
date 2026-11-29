-- Security fixes. Apply after 202611270006_batch3_faculty.sql, together with the matching app code. Safe to run again.
--
--   1. A stranger can no longer overwrite someone's pending sign-up. A form is tied to the browser that sent it.
--      Opened on another device with conflicting forms waiting, none is applied: the owner, now signed in,
--      fills the form in once more.
--   2. Focus keywords exist only for a verified ORCID iD or PubMed ID.
--   3. Connection requests are limited per day.
--   4. A shared request counter for the public forms.

alter table public.credential_applications add column if not exists claim_hash text not null default '';

-- ---------------------------------------------------------------------------
-- 1. Sign-up forms
-- ---------------------------------------------------------------------------
-- Creating the account no longer copies any form onto the profile: that happens only at confirmation.
create or replace function public.d2p_on_new_account() returns trigger language plpgsql security definer set search_path = public as $$
begin
  update public.doc2postdoc_profiles set signup_completed_at = coalesce(signup_completed_at, now()) where id = new.id;
  return new;
end $$;

create or replace function public.d2p_apply_form(member uuid, form_id uuid) returns void language plpgsql security definer set search_path = public as $$
declare f public.credential_applications; p public.doc2postdoc_profiles;
begin
  select * into f from public.credential_applications where id = form_id;
  if f.id is null then raise exception 'D2P: Sign-up form not found.'; end if;
  update public.doc2postdoc_profiles set
    display_name = left(btrim(f.full_name), 160),
    email = lower(f.email),
    role = f.member_role::public.doc2postdoc_role,
    stage_code = case f.member_role when 'postdoc' then 'postdoc' when 'faculty' then 'faculty' else '' end,
    no_publication = f.no_publication,
    orcid_id = case when f.no_publication then '' else f.orcid end,
    pubmed_id = case when f.no_publication then '' else f.pmid end,
    thesis_link = f.dissertation_link,
    conference_link = f.abstract_link,
    linkedin_url = f.linkedin,
    scholar_url = f.scholar,
    researchgate_url = f.researchgate,
    signup_completed_at = coalesce(signup_completed_at, now()),
    signup_confirmed_at = now()
  where id = member;
  -- a second statement: changing the name or PubMed ID clears the match (d2p_guard_pubmed)
  update public.doc2postdoc_profiles
    set pubmed_verified_at = case when not f.no_publication and f.pmid <> '' and f.pmid_author_match then now() end
    where id = member;
  if not public.d2p_has_accepted(member) then
    insert into public.d2p_acceptances (user_id, email, terms_version, privacy_version, age_confirmed, accepted_at)
    values (member, lower(f.email), f.terms_version, f.privacy_version, true, f.created_at);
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

drop function if exists public.d2p_confirm_signup(uuid);
drop function if exists public.d2p_confirm_signup_base(uuid);

-- 'done'   the form is applied (now or earlier)
-- 'choose' different forms are waiting and this browser sent none of them: nothing is applied
create or replace function public.d2p_confirm_signup(member uuid, claim text default '') returns text
language plpgsql security definer set search_path = public as $$
declare waiting boolean; address text; chosen uuid; versions integer;
begin
  select p.signup_completed_at is not null and p.signup_confirmed_at is null into waiting
    from public.doc2postdoc_profiles p where p.id = member for update;
  if waiting is not true then return 'done'; end if;
  select lower(u.email) into address from auth.users u where u.id = member;

  if coalesce(claim, '') <> '' then
    select a.id into chosen from public.credential_applications a
      where lower(a.email) = address and a.claim_hash = claim and a.email_verified_at is null and a.member_role is not null
        and a.age_confirmed and a.created_at > now() - interval '7 days'
      order by a.created_at desc limit 1;
  end if;

  if chosen is null then
    -- the same form sent twice is one version
    select count(distinct md5(concat_ws('|', lower(btrim(a.full_name)), a.member_role, a.no_publication::text, a.orcid, a.pmid,
        a.dissertation_link, a.abstract_link, a.linkedin, a.scholar, a.researchgate, lower(a.endorser_name), lower(a.endorser_email))))
      into versions from public.credential_applications a
      where lower(a.email) = address and a.email_verified_at is null and a.member_role is not null and a.age_confirmed
        and a.created_at > now() - interval '7 days';
    if versions <> 1 then return 'choose'; end if;
    chosen := (public.d2p_signup_form(address)).id;
  end if;

  if chosen is null then return 'choose'; end if;
  perform public.d2p_apply_form(member, chosen);
  return 'done';
end $$;

-- A signed-in owner whose address is confirmed fills the form in again.
create or replace function public.d2p_finish_signup(member uuid, form_id uuid) returns void language plpgsql security definer set search_path = public as $$
begin
  perform 1 from public.doc2postdoc_profiles p join auth.users u on u.id = p.id
    join public.credential_applications a on a.id = form_id and lower(a.email) = lower(u.email)
    where p.id = member and p.signup_confirmed_at is null and u.email_confirmed_at is not null for update of p;
  if not found then raise exception 'D2P: This sign-up cannot be changed.'; end if;
  perform public.d2p_apply_form(member, form_id);
end $$;

create or replace function public.d2p_signup_pending() returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select p.signup_completed_at is not null and p.signup_confirmed_at is null
    from public.doc2postdoc_profiles p where p.id = auth.uid()), false)
$$;

-- accepting the Terms must not be a way around an unfinished sign-up
create or replace function public.d2p_accept_terms(age_confirmed boolean) returns void language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'D2P: Sign in first.'; end if;
  if public.d2p_signup_pending() then raise exception 'D2P: Finish your sign-up first.'; end if;
  if age_confirmed is not true then raise exception 'D2P: Tick the box to continue.'; end if;
  if public.d2p_has_accepted(me) then return; end if;
  insert into public.d2p_acceptances (user_id, email, terms_version, privacy_version, age_confirmed)
    select me, coalesce(u.email, ''), public.d2p_legal_current() ->> 'terms', public.d2p_legal_current() ->> 'privacy', true
    from auth.users u where u.id = me;
end $$;

drop function if exists public.d2p_apply_signup_form(uuid, text);

-- ---------------------------------------------------------------------------
-- 2. Focus keywords only from a verified record
-- ---------------------------------------------------------------------------
-- Before this, linking another person's ORCID iD was enough to take on keywords from their papers.
create or replace function public.d2p_guard_keywords() returns trigger language plpgsql as $$
begin
  if new.orcid_verified_at is null and new.pubmed_verified_at is null then new.focus_keywords := '{}'; end if;
  return new;
end $$;
drop trigger if exists d2p_zz_guard_keywords on public.doc2postdoc_profiles; -- runs after d2p_guard_pubmed (name order)
create trigger d2p_zz_guard_keywords before insert or update on public.doc2postdoc_profiles
  for each row execute function public.d2p_guard_keywords();
update public.doc2postdoc_profiles set focus_keywords = '{}'
  where orcid_verified_at is null and pubmed_verified_at is null and cardinality(focus_keywords) > 0;

-- ---------------------------------------------------------------------------
-- 3. Connection requests: at most 30 a day
-- ---------------------------------------------------------------------------
create or replace function public.d2p_limit_connections() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if (select count(*) from public.doc2postdoc_connections c
      where c.requester_id = new.requester_id and c.created_at > now() - interval '1 day') >= 30 then
    raise exception 'D2P: You have sent many requests today. Please try again tomorrow.';
  end if;
  return new;
end $$;
drop trigger if exists d2p_limit_connections on public.doc2postdoc_connections;
create trigger d2p_limit_connections before insert on public.doc2postdoc_connections
  for each row execute function public.d2p_limit_connections();

-- ---------------------------------------------------------------------------
-- 4. Request counter for the public forms (the app passes hashed keys, never an address)
-- ---------------------------------------------------------------------------
create table if not exists public.d2p_rate_hits (key text not null, at timestamptz not null default now());
create index if not exists d2p_rate_hits_idx on public.d2p_rate_hits (key, at);
alter table public.d2p_rate_hits enable row level security;
revoke all on public.d2p_rate_hits from anon, authenticated;

create or replace function public.d2p_rate_hit(bucket text, max_hits integer, window_seconds integer) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  perform pg_advisory_xact_lock(hashtext(bucket));
  delete from public.d2p_rate_hits where at < now() - interval '1 day';
  if (select count(*) from public.d2p_rate_hits where key = bucket and at > now() - make_interval(secs => window_seconds)) >= max_hits then
    return false;
  end if;
  insert into public.d2p_rate_hits (key) values (bucket);
  return true;
end $$;

revoke all on function public.d2p_on_new_account(), public.d2p_apply_form(uuid, uuid), public.d2p_confirm_signup(uuid, text),
  public.d2p_finish_signup(uuid, uuid), public.d2p_signup_pending(), public.d2p_accept_terms(boolean), public.d2p_guard_keywords(),
  public.d2p_limit_connections(), public.d2p_rate_hit(text, integer, integer) from public, anon, authenticated;
grant execute on function public.d2p_signup_pending(), public.d2p_accept_terms(boolean) to authenticated;
grant execute on function public.d2p_confirm_signup(uuid, text), public.d2p_finish_signup(uuid, uuid),
  public.d2p_rate_hit(text, integer, integer) to service_role;
