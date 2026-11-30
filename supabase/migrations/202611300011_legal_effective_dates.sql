-- Store the effective date alongside the version number with every consent record.
-- Apply after 202611280007_security_fixes.sql. Safe to run again.

alter table public.credential_applications
  add column if not exists terms_effective_date text not null default '',
  add column if not exists privacy_effective_date text not null default '';

alter table public.d2p_acceptances
  add column if not exists terms_effective_date text not null default '',
  add column if not exists privacy_effective_date text not null default '';

-- Keep in step with lib/d2p/legal.ts.
create or replace function public.d2p_legal_current() returns jsonb language sql immutable as
$$ select jsonb_build_object(
  'terms', 'v8',
  'privacy', 'v7',
  'termsEffectiveDate', 'November 29, 2026',
  'privacyEffectiveDate', 'November 29, 2026'
) $$;

create or replace function public.d2p_accept_terms(age_confirmed boolean) returns void language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'D2P: Sign in first.'; end if;
  if public.d2p_signup_pending() then raise exception 'D2P: Finish your sign-up first.'; end if;
  if age_confirmed is not true then raise exception 'D2P: Tick the box to continue.'; end if;
  if public.d2p_has_accepted(me) then return; end if;
  insert into public.d2p_acceptances (
    user_id, email, terms_version, privacy_version, terms_effective_date, privacy_effective_date, age_confirmed
  )
    select me, coalesce(u.email, ''),
      public.d2p_legal_current() ->> 'terms',
      public.d2p_legal_current() ->> 'privacy',
      public.d2p_legal_current() ->> 'termsEffectiveDate',
      public.d2p_legal_current() ->> 'privacyEffectiveDate',
      true
    from auth.users u where u.id = me;
end $$;

create or replace function public.d2p_apply_form(member uuid, form_id uuid) returns void language plpgsql security definer set search_path = public as $$
declare f public.credential_applications;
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

revoke all on function public.d2p_legal_current(), public.d2p_accept_terms(boolean), public.d2p_apply_form(uuid, uuid) from public, anon, authenticated;
grant execute on function public.d2p_accept_terms(boolean) to authenticated;
