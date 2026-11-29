-- Ran's fix list, BATCH 3 (faculty), and items 17 and 18 of the Consent and Notice Wording.
-- Apply after 202611270005_batch2_member_id_and_labels.sql. Safe to run again.
--
--  14. A faculty member endorses a student or postdoc on their own screen; the endorser gets an automatic email,
--      once, with one reminder.
--  15. eyewee AI messages for faculty are off until Ran decides.
--  16. Faculty and students are told apart by role, never by email domain.

create table if not exists public.d2p_endorsement_requests (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references public.doc2postdoc_profiles(id) on delete cascade,
  endorser_name text not null check (char_length(endorser_name) between 2 and 160),
  endorser_email text not null check (char_length(endorser_email) between 5 and 320),
  created_at timestamptz not null default now(),
  sent_at timestamptz,
  reminded_at timestamptz,
  withdrawn_at timestamptz,
  answered_at timestamptz,
  answer text check (answer in ('endorsed', 'declined')),
  answered_by uuid references public.doc2postdoc_profiles(id) on delete set null,
  -- one request (and one reminder) per member and address, ever
  unique (member_id, endorser_email)
);
create index if not exists d2p_endorsement_requests_email_idx on public.d2p_endorsement_requests (endorser_email);
alter table public.d2p_endorsement_requests enable row level security;
revoke all on public.d2p_endorsement_requests from anon, authenticated;

-- Shared by the form and the dashboard. Naming a new person withdraws the earlier unanswered request.
create or replace function public.d2p_add_endorser(member uuid, full_name text, address text) returns uuid language plpgsql security definer set search_path = public as $$
declare p public.doc2postdoc_profiles; own text; request uuid; wanted text := lower(btrim(coalesce(address, '')));
begin
  select * into p from public.doc2postdoc_profiles where id = member for update;
  if p.id is null or p.role not in ('phd_student', 'postdoc') then raise exception 'D2P: Faculty endorsement is for PhD students and postdocs.'; end if;
  if char_length(btrim(coalesce(full_name, ''))) < 2 or wanted !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' then
    raise exception 'D2P: Enter your endorser''s name and email address.';
  end if;
  select lower(u.email) into own from auth.users u where u.id = member;
  if wanted = own then raise exception 'D2P: Your endorser must be another person.'; end if;
  if p.faculty_endorsed_at is not null then raise exception 'D2P: You already have a faculty endorsement.'; end if;
  if exists (select 1 from public.d2p_endorsement_requests r where r.member_id = member and r.endorser_email = wanted) then
    raise exception 'D2P: You have already named this person. We email them once, with one reminder.';
  end if;
  -- a limit so the address field cannot be used to email many people
  if (select count(*) from public.d2p_endorsement_requests r where r.member_id = member) >= 3 then
    raise exception 'D2P: You have named three endorsers. To change this, write to hello@doc2postdoc.com.';
  end if;
  update public.d2p_endorsement_requests r set withdrawn_at = now() where r.member_id = member and r.answered_at is null and r.withdrawn_at is null;
  insert into public.d2p_endorsement_requests (member_id, endorser_name, endorser_email)
  values (member, left(btrim(full_name), 160), wanted) returning id into request;
  return request;
end $$;

create or replace function public.d2p_name_endorser(full_name text, address text) returns uuid language sql security definer set search_path = public as
$$ select public.d2p_add_endorser(public.d2p_uid(), full_name, address) $$;

create or replace function public.d2p_my_endorsement() returns jsonb language plpgsql stable security definer set search_path = public as $$
declare me uuid := public.d2p_uid();
begin
  return (select jsonb_build_object('name', r.endorser_name, 'email', r.endorser_email, 'sentAt', r.sent_at,
      'state', coalesce(r.answer, case when r.sent_at is null then 'waiting' else 'sent' end))
    from public.d2p_endorsement_requests r where r.member_id = me and r.withdrawn_at is null order by r.created_at desc limit 1);
end $$;

-- the endorser named on the form is added once the member's address is confirmed, so unconfirmed sign-ups email no one
do $$ begin
  if to_regprocedure('public.d2p_confirm_signup_base(uuid)') is null then
    alter function public.d2p_confirm_signup(uuid) rename to d2p_confirm_signup_base;
  end if;
end $$;
create or replace function public.d2p_confirm_signup(member uuid) returns void language plpgsql security definer set search_path = public as $$
declare first_time boolean; f public.credential_applications;
begin
  select p.signup_completed_at is not null and p.signup_confirmed_at is null into first_time from public.doc2postdoc_profiles p where p.id = member;
  perform public.d2p_confirm_signup_base(member);
  if first_time is not true then return; end if;
  select a.* into f from public.credential_applications a where a.user_id = member order by a.created_at desc limit 1;
  if f.endorser_email <> '' and f.endorser_name <> '' then
    begin
      perform public.d2p_add_endorser(member, f.endorser_name, f.endorser_email);
    exception when others then null; -- an unusable endorser must never block the sign-up
    end;
  end if;
end $$;

-- ---- sending: the server claims a request first, so two requests at once can never send twice
create or replace function public.d2p_claim_endorser_email(member uuid) returns jsonb language sql security definer set search_path = public as $$
  with claimed as (
    update public.d2p_endorsement_requests r set sent_at = now()
    where r.member_id = member and r.sent_at is null and r.withdrawn_at is null and r.answered_at is null
    returning r.id, r.endorser_email)
  select jsonb_build_object('id', c.id, 'email', c.endorser_email, 'memberName', p.display_name)
  from claimed c join public.doc2postdoc_profiles p on p.id = member limit 1
$$;

create or replace function public.d2p_claim_endorser_reminders(after_days integer) returns jsonb language sql security definer set search_path = public as $$
  with claimed as (
    update public.d2p_endorsement_requests r set reminded_at = now()
    where r.id in (select q.id from public.d2p_endorsement_requests q
      where q.sent_at < now() - make_interval(days => greatest(after_days, 1)) and q.reminded_at is null
        and q.answered_at is null and q.withdrawn_at is null order by q.sent_at limit 100)
    returning r.id, r.member_id, r.endorser_email)
  select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'email', c.endorser_email, 'memberName', p.display_name)), '[]'::jsonb)
  from claimed c join public.doc2postdoc_profiles p on p.id = c.member_id
$$;

-- if the email could not be sent, give the claim back
create or replace function public.d2p_release_endorser_email(request uuid, reminder boolean) returns void language sql security definer set search_path = public as $$
  update public.d2p_endorsement_requests set sent_at = case when reminder then sent_at end, reminded_at = null where id = request
$$;

-- ---- 14. the faculty member's screen
-- Only a faculty member, signed in with the confirmed address the request was sent to, can see or answer it.
create or replace function public.d2p_faculty_email(me uuid) returns text language plpgsql stable security definer set search_path = public as $$
declare address text;
begin
  select lower(u.email) into address from auth.users u join public.doc2postdoc_profiles p on p.id = u.id
    where u.id = me and p.role = 'faculty' and p.stage_code = 'faculty' and u.email_confirmed_at is not null;
  if address is null then raise exception 'D2P: Endorsements are for faculty members.'; end if;
  return address;
end $$;

create or replace function public.d2p_endorsement_inbox() returns jsonb language plpgsql stable security definer set search_path = public as $$
declare me uuid := public.d2p_uid(); address text := public.d2p_faculty_email(me);
begin
  return (select coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'name', p.display_name, 'role', p.role, 'field', p.pillar,
      'institution', p.institution, 'askedAt', r.sent_at, 'answer', r.answer) order by r.answered_at nulls first, r.sent_at desc), '[]'::jsonb)
    from public.d2p_endorsement_requests r join public.doc2postdoc_profiles p on p.id = r.member_id
    where r.endorser_email = address and r.sent_at is not null and r.withdrawn_at is null and r.member_id <> me);
end $$;

create or replace function public.d2p_answer_endorsement(request uuid, endorse boolean) returns void language plpgsql security definer set search_path = public as $$
declare me uuid := public.d2p_uid(); address text := public.d2p_faculty_email(me); r public.d2p_endorsement_requests;
begin
  select * into r from public.d2p_endorsement_requests q where q.id = request and q.endorser_email = address
    and q.sent_at is not null and q.withdrawn_at is null and q.member_id <> me for update;
  if r.id is null then raise exception 'D2P: That request was not found.'; end if;
  if r.answered_at is not null then raise exception 'D2P: You have already answered this request.'; end if;
  update public.d2p_endorsement_requests set answered_at = now(), answer = case when endorse then 'endorsed' else 'declined' end, answered_by = me
    where id = r.id;
  if endorse then
    update public.doc2postdoc_profiles set faculty_endorsed_at = coalesce(faculty_endorsed_at, now()) where id = r.member_id;
    perform public.d2p_notify(r.member_id, 'Your faculty endorsement is confirmed', '/dashboard/profile#badges');
  end if;
end $$;

-- ---- 15. eyewee AI messages are off for faculty. eyewee asks this before answering anyone.
create or replace function public.d2p_eyewee_messages_off(account_email text, member uuid default null) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.doc2postdoc_profiles p left join auth.users u on u.id = p.id
    where p.role = 'faculty' and p.stage_code = 'faculty' and (p.id = member or lower(u.email) = lower(account_email)))
$$;

revoke all on function public.d2p_add_endorser(uuid, text, text), public.d2p_name_endorser(text, text), public.d2p_my_endorsement(),
  public.d2p_confirm_signup_base(uuid), public.d2p_confirm_signup(uuid), public.d2p_claim_endorser_email(uuid),
  public.d2p_claim_endorser_reminders(integer), public.d2p_release_endorser_email(uuid, boolean), public.d2p_faculty_email(uuid),
  public.d2p_endorsement_inbox(), public.d2p_answer_endorsement(uuid, boolean), public.d2p_eyewee_messages_off(text, uuid)
  from public, anon, authenticated;
grant execute on function public.d2p_name_endorser(text, text), public.d2p_my_endorsement(), public.d2p_endorsement_inbox(),
  public.d2p_answer_endorsement(uuid, boolean) to authenticated;
grant execute on function public.d2p_confirm_signup(uuid), public.d2p_claim_endorser_email(uuid), public.d2p_claim_endorser_reminders(integer),
  public.d2p_release_endorser_email(uuid, boolean), public.d2p_eyewee_messages_off(text, uuid) to service_role;
