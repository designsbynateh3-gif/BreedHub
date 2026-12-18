-- Repair: referral codes orchestrated to canonical UPPERCASE form.
-- The app normalizes all lookup codes via normalizeCode() (uppercase).
update public.referral_codes
  set code = upper(code)
  where code <> upper(code);