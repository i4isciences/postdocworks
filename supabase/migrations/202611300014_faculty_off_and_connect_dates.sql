-- Ranjit, November 30, 2026: faculty eyewee AI is off and the OFF is enforced on the server; the version and the
-- effective date are stored with every consent record.
-- Apply after 202611300013_one_member_id.sql. Safe to run again.

-- eyewee asks this before every AI request. Either the sign-up role or the career stage saying "faculty" is enough.
-- Members cannot write either one directly, and the role is fixed after sign-up.
create or replace function public.d2p_eyewee_messages_off(account_email text, member uuid default null) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.doc2postdoc_profiles p left join auth.users u on u.id = p.id
    where (p.role::text = 'faculty' or p.stage_code = 'faculty')
      and (p.id = member or lower(btrim(u.email)) = lower(btrim(account_email))))
$$;
revoke all on function public.d2p_eyewee_messages_off(text, uuid) from public, anon, authenticated;
grant execute on function public.d2p_eyewee_messages_off(text, uuid) to service_role;

-- The Connect choice is a consent record too: stamp it with the documents in force when it was made.
-- Records made before this keep blank values rather than a guess.
alter table public.d2p_eyewee_choices
  add column if not exists terms_version text not null default '',
  add column if not exists privacy_version text not null default '',
  add column if not exists terms_effective_date text not null default '',
  add column if not exists privacy_effective_date text not null default '';

create or replace function public.d2p_stamp_choice() returns trigger language plpgsql security definer set search_path = public as $$
declare now_in_force jsonb := public.d2p_legal_current();
begin
  new.terms_version := now_in_force->>'terms';
  new.privacy_version := now_in_force->>'privacy';
  new.terms_effective_date := now_in_force->>'termsEffectiveDate';
  new.privacy_effective_date := now_in_force->>'privacyEffectiveDate';
  return new;
end $$;
drop trigger if exists d2p_stamp_choice on public.d2p_eyewee_choices;
create trigger d2p_stamp_choice before insert on public.d2p_eyewee_choices
  for each row execute function public.d2p_stamp_choice();
revoke all on function public.d2p_stamp_choice() from public, anon, authenticated;
