# Doc2Postdoc

Where the next step has already been taken.

## Pages

| Path | What it is |
| --- | --- |
| `/` | Home page: what Doc2Postdoc is, its services and eyewee. No waitlist (that is doc2postdoc.com, a separate repo) |
| `/start` | Where every "Sign in" button goes: dashboard if signed in, sign-in if this browser has signed in before, otherwise sign-up |
| `/signup`, `/signin` | Signup form and sign-in |
| `/forgot-password`, `/reset-password` | Choose a new password by emailed link or code |
| `/complete-profile` | Shown once, between the first sign-in and the dashboard |
| `/terms`, `/privacy` | Terms of Use and Privacy Policy |
| `/dashboard` | Member dashboard: Today, Peerhello, Landra, eyewee, network, profile and badges, plan, settings |
| `/id/<code>` | eyewee ID public page (off by default) |

## Run

```bash
npm install
npm run dev
```

## Database

Apply the migrations with `npm run db:push`, only after a "go", together with the matching app code.
`202611260001_member_dashboard.sql` creates the dashboard tables and functions. Then:

| File | What it does |
| --- | --- |
| `202611270004_batch1_signup_and_verified.sql` | No account without the sign-up form, one role, the Verified rule, accepting Terms v8 and Privacy v7 |
| `202611270005_batch2_member_id_and_labels.sql` | Smaller public page, "Verified member" label, secure member ID, the eyewee choice |
| `202611270006_batch3_faculty.sql` | Faculty endorsement and its emails (its eyewee-off-for-faculty rule is no longer used by the apps) |

To create an account by hand, insert a complete row into `credential_applications` first.

## Email

Every email this app sends goes through Resend, from `Doc2Postdoc <hello@doc2postdoc.com>` with a Reply-To.
For sign-up and sign-in, the server asks Supabase only to create the one-time link and code (nothing is sent by
Supabase) and sends the email itself, using the files in `supabase/templates/` (confirm, sign-in and password reset). It needs `RESEND_API_KEY`,
`SUPABASE_SECRET_KEY` and `D2P_APP_URL` (the address used in the links). Leave the Supabase "Send Email" hook off.
The faculty endorser reminder runs daily from `vercel.json` and needs `CRON_SECRET`.

## Legal pages

`/terms` and `/privacy` show the body of the supplied HTML files (`content/legal/`), unchanged. Set the deployment date in
`lib/d2p/legal.ts` (`LEGAL_EFFECTIVE_DATE`). Versions are there and in `d2p_legal_current()`.

## Environment

Supabase keys as before, plus `ORCID_CLIENT_ID` and `ORCID_CLIENT_SECRET` (an ORCID public API
client with the redirect URI `<site>/api/orcid/callback`). Without them no member can verify
ORCID automatically.

## eyewee

eyewee is a separate app on the same Supabase project. Set `EYEWEE_APP_URL` (eyewee's address)
and `DOC2POSTDOC_LINK_SECRET` (the same value as in eyewee). The older name
`EYEWEE_POSTDOCWORKS_LINK_SECRET` still works. Locally, run eyewee on port 3000 and this app on
port 3001 (`npm run dev -- -p 3001`).

- Dashboard links into eyewee go through `/api/eyewee/open`.
- Linking: eyewee `/api/doc2postdoc/connect`, then consent at `/connect/eyewee`, then eyewee's callback.
- The only member data eyewee receives is what `d2p_eyewee_export` returns
  (`202611270001_eyewee_link.sql`). It reports use through `d2p_eyewee_record`.

## Team tasks (SQL editor)

```sql
-- Launch switches (both off by default)
update public.d2p_flags set enabled = true where name = 'matching';
update public.d2p_flags set enabled = true where name = 'landra';
-- Manual checks
update public.doc2postdoc_profiles set orcid_verified_at = now() where id = '<member id>';
update public.doc2postdoc_profiles set faculty_endorsed_at = now() where id = '<member id>';
update public.doc2postdoc_profiles set plan = 'member' where id = '<member id>';
insert into public.d2p_insurance (member_id, expires_on) values ('<member id>', '<date>')
  on conflict (member_id) do update set expires_on = excluded.expires_on;
-- Reports to review
select * from public.d2p_reports where status = 'open' order by created_at;
```

The design sources (decks and poster) are confidential and git-ignored.
