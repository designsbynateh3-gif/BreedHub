-- Launch domain: breedhub.cc
--
-- `platform_settings.marketing.default_site_url` is the platform's canonical
-- public origin. It is the base of every URL the backend generates by itself
-- (notification links, email deep links, admin "view on site" links), so an
-- install that still holds the old workers.dev preview origin would mint links
-- to a host the platform no longer advertises.
--
-- The bootstrap insert in 20250101000000 is `on conflict do nothing`, so it can
-- never repair an existing row. This migration is the repair.
--
-- Scope note: runtime code does NOT read this row for referral links, QR codes
-- or share links — those come from `webBaseUrl()` in @breedhub/shared, which
-- resolves from NEXT_PUBLIC_APP_URL / EXPO_PUBLIC_WEB_APP_URL at build time.
-- This only fixes server-generated links that have no client origin available.

update public.platform_settings
   set value = jsonb_set(value, '{default_site_url}', '"https://breedhub.cc"'),
       updated_at = now()
 where key = 'marketing'
   and value ? 'default_site_url'
   and value->>'default_site_url' is distinct from 'https://breedhub.cc';

-- Audit: report anything still pointing at a retired origin. Raises a notice
-- rather than failing the migration, because the repair above is what matters.
do $$
declare
  stale int;
begin
  select count(*) into stale
    from public.platform_settings
   where key = 'marketing'
     and value->>'default_site_url' <> 'https://breedhub.cc';

  if stale > 0 then
    raise notice 'platform_settings.marketing.default_site_url still stale after repair (% rows)', stale;
  else
    raise notice 'canonical origin is https://breedhub.cc';
  end if;
end $$;
