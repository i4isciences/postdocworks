-- Ranjit, December 1, 2026: the legal dates are December 2, 2026. Keep in step with lib/d2p/legal.ts.
-- Changes only what NEW acceptance records show. Versions are unchanged, so nobody is asked to accept again, and
-- earlier records keep the dates they were saved with. Safe to run again. Run on the live database only with a "go".
--
-- To undo: run this statement again with 'December 1, 2026' in both places.
create or replace function public.d2p_legal_current() returns jsonb language sql immutable as
$$ select jsonb_build_object(
  'terms', 'v8',
  'privacy', 'v7',
  'termsEffectiveDate', 'December 2, 2026',
  'privacyEffectiveDate', 'December 2, 2026'
) $$;
