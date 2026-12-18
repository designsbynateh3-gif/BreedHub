# BreedHub Architecture — One Platform, Five Interfaces

BreedHub is **one unified platform** delivered through **five fully capable
interfaces**. There are no "companion apps". Every interface is a complete
BreedHub application; they differ only in how they *prioritize and organize*
functionality for their intended role.

| Interface | Codebase | Audience | Emphasis |
|---|---|---|---|
| **BreedHub Website** | `apps/web` | Everyone — universal interface | Complete platform for Buyers, Breeders, Juvie (Ambassador + Breeder), and Nate (Admin); adapts its navigation to the signed-in role |
| **BreedHub Buyer App** | `apps/mobile` (`EXPO_PUBLIC_APP_VARIANT=BUYER`) | Buyers | Discovery, social, marketplace, saved content, messaging |
| **BreedHub Breeder App** | `apps/mobile` (`BREEDER`) | Breeders | Dogs, litters, listings, BreedMatch, inquiries, media |
| **BreedHub Ambassador App** | `apps/mobile` (`AMBASSADOR`) | Juvie's combined Breeder + Ambassador account | Referrals, QR, commissions, payouts, Stripe Connect — plus full breeder & social tools |
| **BreedHub Admin App** | `apps/mobile` (`ADMIN`) | Nate | Moderation, users, reports, subscriptions, referrals, analytics — plus the full platform |

**There is no Ambassador program.** There is exactly one Ambassador and the role
is fixed, which is why there is exactly one Ambassador app. Nothing in the
product advertises an Ambassador program, invites applications, or offers a way
to become one: the role is granted only by redeeming the single-use invitation
that Juvie's app carries. The Buyer and Breeder download listings are the only
publicly published apps.

## Core principles

1. **One backend.** Every interface connects to the same Supabase project with
   the same anon key and the same auth system. A user signs in with the same
   credentials on the website and every app and sees the same account, dogs,
   listings, conversations, notifications, saved items, subscriptions, and
   referrals. There is no per-app database, no duplicated records, and no
   "mobile" copy of platform data. Local storage holds only session tokens,
   drafts, and device preferences.

2. **One identity.** The Supabase `auth.users` id is the single identity.
   `profiles`, `user_entitlements`, and `user_roles` describe what that
   identity can do — identically for every interface.

3. **Backend authorization, always.** Which app a request originates from is
   *never* the security boundary. Every read and write is authorized by
   Supabase RLS against the caller's real entitlements
   (`user_entitlements.permanent_*`, active `subscriptions`). A buyer build
   cannot grant breeder powers; opening the Admin build without admin
   entitlement gets every admin query rejected by RLS. Role-gated web sections
   additionally run `requireBreeder/requireAmbassador/requireAdmin` server-side.

4. **Role-first, not role-only.** Each app orders navigation and dashboards
   around its role (see `packages/shared/src/navigation.ts` and
   `apps/mobile/src/lib/nav.ts`) while keeping the rest of the platform one tap
   away. A breeder can browse the feed from the Breeder App; Juvie can manage
   her dogs from the Ambassador App; Nate can browse the marketplace from the
   Admin App.

5. **Canonical entities.** Dogs, listings, litters, posts, conversations,
   notifications, referral codes, commissions, etc. each have exactly one
   table, one owner, and one state machine shared by all five interfaces.

## Shared packages

- `packages/shared` — types mirroring the database, entitlement computation
  (`computeEntitlement`), referral token logic, Supabase client factories, and
  the role-aware navigation/IA catalog used by web and mobile.
- `packages/ui` — web design tokens and component library (the single source
  of the BreedHub visual language on the web).

## Mobile apps (Expo)

One codebase, four builds (`app.config.js`): each variant has its own name,
bundle id, and URL scheme (`breedhubbuyer://`, `breedhubbreeder://`,
`breedhubambassador://`, `breedhubadmin://`). All variants share:

- `src/lib/api.ts` — the complete platform API (dogs, litters, listings,
  BreedMatch, saved, likes, follows, posts, notifications, reports,
  subscriptions, Stripe Connect, messaging via the `ensure_conversation`
  RPC).
- `src/lib/nav.ts` — variant tab ordering filtered by backend entitlements.
- Full screens for every platform area: Home, Discover, Marketplace,
  Breeder Center, Ambassador Center, Admin Center, Breeds, BreedMatch,
  Messages, Notifications, Saved, Settings, Profiles, Dogs, Listings, Chat.

## Notifications

Generated **centrally by database triggers** (see
`supabase/migrations/20260913100000_unified_platform_hardening.sql`):
likes, comments, follows, messages, breeding inquiries and responses, and
listing publications all create `notifications` rows server-side, so every
interface shows the same feed. Read state lives in Supabase and therefore
synchronizes across clients. Supabase Realtime channels deliver live updates;
Supabase is the source of truth.

## Roles and provisioning

Buyer is the default for every account. Roles above Buyer are **never**
selectable in the UI and are **never** granted because a request claimed an
email address or a role. They are granted only through
`role_enrollments` — an administrator-created invitation carrying a one-time
token stored solely as a SHA-256 hash — redeemed by a **signed-in** account:

- `POST /api/provisioning/claim` verifies the token, its expiry, its unused
  status, and that the authenticated account's email matches the invitation,
  then calls `provision_role_from_enrollment()`.
- That function atomically grants the entitlements, the role rows, the
  Ambassador profile, and the Stripe Connect record, and consumes the
  invitation under a row lock. Clients cannot execute it.
- Juvie's account is created inside the **Ambassador app's own onboarding**
  (`apps/mobile/src/app/ambassador-onboarding.tsx`, mirrored on the web at
  `/onboarding/ambassador`): create account → backend provisions Ambassador +
  permanent complimentary Breeder access → full BreedHub + Ambassador Center.
  She is never a Buyer who gets converted afterwards.

  The Ambassador build carries a single-use **open** invitation in
  `EXPO_PUBLIC_AMBASSADOR_ENROLLMENT_TOKEN`, so she enters only her name, her
  own email and a password — no code to paste. An open invitation is a bearer
  token: possession is the credential, it is consumed under a row lock the first
  time it is redeemed, it never identifies a role from the client, and only the
  `AMBASSADOR` variant reads it. Any other build falls back to the manual field.

The first administrator is bootstrapped by `scripts/seed-prod-identities.mjs`,
which then issues (rather than directly grants) the Ambassador invitation.

## Referrals and rewards

Every account gets a standard and a promotional referral code. Two separate,
backend-controlled reward paths exist:

- **Breeder referral rewards.** A referral counts as *qualifying* only once the
  referred user genuinely holds a live subscription. A trigger on
  `subscriptions` marks it qualifying and calls `evaluate_referral_rewards()`,
  which awards **one free month of Breeder access per 15 qualifying referrals**
  via the `referral_rewards` ledger. The unique constraint on
  `(breeder_id, threshold_index)` makes the award exactly-once, so replayed
  Stripe webhooks cannot mint duplicate months. Promotional (free-month)
  referrals never count toward this.
- **Promotional free months.** A promo referral grants the *referred* user one
  free month. This is a real entitlement: `user_entitlements.promotional_until`
  is honored by `has_breeder_access()`, so the free month genuinely unlocks
  Breeder writes instead of only changing what the UI displays.

Reward counts, qualification, and entitlement writes all happen in the
database. Clients read their standing from the `referral_program` RPC
(`/api/referral/program`) and can forge nothing.

## Security model

Authorization is enforced entirely server-side. `is_admin()`, `is_ambassador()`,
and `has_breeder_access()` read **server-controlled** records only
(`user_entitlements`, `user_roles`, `subscriptions`) — never a value the client
can write.

Three rules keep it that way, and the test suite asserts each one:

1. **An admin policy must never carry `with check (true)`.** Postgres OR-combines
   permissive policies, so an unconditional `WITH CHECK` on an admin policy lets
   *any* user write *any* value to a row they already own. That is exactly how a
   Buyer could previously set their own `role` to `admin`. All `mod_*_admin`
   policies now use `with check (is_admin())`, and
   `audit_unconditional_update_policies()` reports any regression.
2. **Privileged profile columns are guarded by a trigger, not only a policy.**
   `guard_profile_privileged_columns` blocks self-assignment of `role`, `banned`,
   `suspended_until`, and `verification_state`, and requires `profiles.email` to
   mirror the authoritative `auth.users` record — the email that enrollment
   provisioning is bound to.
3. **The trusted backend is a distinct principal.** Server code (Stripe
   webhooks, provisioning, scripts) runs without an end-user JWT.
   `is_trusted_backend()` recognises that and lets moderation through, while
   anonymous callers cannot reach those code paths at all.

Mutation functions (`evaluate_referral_rewards`,
`provision_role_from_enrollment`, `create_notification`,
`qualify_referrals_for_subscriber`) are `revoke`d from `anon` and
`authenticated`; only triggers and server code may call them.

### Migrations

Applied in order with `npx supabase db push`:

| Version | Purpose |
|---|---|
| `20250101000000_init` | Core schema, RLS, storage |
| `20260913000000_referral_codes_uppercase` | Uppercase referral codes |
| `20260913000001_admin_moderation_policies` | Admin moderation policies |
| `20260913100000_unified_platform_hardening` | Central notification triggers, RLS repairs, `ensure_conversation` |
| `20260914000000_referral_rewards_and_promo_entitlements` | Promotional months grant real Breeder access; the 15-referral reward, granted exactly once |
| `20260914000001_ambassador_enrollment_provisioning` | `role_enrollments`, `ambassador_profiles`, atomic provisioning |
| `20260914000002_comments_reviews_integrity` | Post counters, comment moderation, review integrity |
| `20260914000003_rls_privilege_escalation_fixes` | Closes the self-promotion hole and related spoofing vectors |
| `20260914000004_profile_interests_and_browsing` | Normalised profile interests and browsing preferences |
| `20260914000005_profile_column_privacy` | Revokes `profiles.email`/`banned`/`suspended_until` from client roles at the column-grant level, so the anon key can no longer harvest every member's email address |
| `20260914000006_messaging_inquiry_workflow` | `marketplace_inquiries`, the inquiry pipeline, and the shared conversation/read-state functions |
| `20260914000007_referral_code_backfill` | Gives every pre-existing account its standard + promotional codes |
| `20260915000000_messaging_rls_recursion_fix` | Replaces the self-referential messaging policies that made messaging unusable (infinite RLS recursion) and let a member of one thread read every other thread's messages |
| `20260915000001_ambassador_consistency_backfill` | Creates the ambassador profile, Connect record and both role rows for accounts entitled outside the provisioning path |
| `20260915000002_open_ambassador_enrollment` | Single-use **open** invitations (`email is null`), so the Ambassador app can onboard its one person with any email she chooses while the role is still granted only by backend code |
| `20260915000003_promo_codes_require_privileged_role` | Promotional `-FREE1M` codes may only belong to an Ambassador or administrator, and a trigger enforces it. Previously every account was minted one, so any member could publish `?ref=<handle>-FREE1M` and hand out unlimited free months |
| `20260915000004_ambassador_referral_code_backfill` | Backfills standard + promotional codes for Ambassador accounts missing them, and adds both to `audit_ambassador_records()` so the gap is caught by the suite instead of by an empty Ambassador Center |
| `20260915000005_ambassador_referral_codes_on_role_grant` | Makes referral-code minting structural: a `user_roles` trigger calls `ensure_referral_codes()` whenever a live `ambassador` row appears, so no provisioning path (seeded, restored, administratively granted, or a future call site) can leave an Ambassador without a shareable link |
| `20260915000006_launch_domain_breedhub_cc` | Points the platform's canonical origin at the real production domain. `platform_settings.marketing.default_site_url` is only the fallback used by server-generated links, and the bootstrap insert is `on conflict do nothing`, so it can never repair an existing row |

## Money

Stripe is the payment authority. Webhooks (web server, service role) write
subscriptions, referral conversions, and ambassador commissions into Supabase.
Commission math (60% of qualifying profit) happens server-side; clients only
display ledger rows. Juvie's permanent breeder + ambassador entitlements are
backend rows (`user_entitlements`), honored identically by every interface.
Payout onboarding runs through `/api/stripe/connect`, which accepts the web
session cookie **or** a Bearer token so any BreedHub client can start it.

## Production origin

The canonical public origin is **https://breedhub.cc**. It is the base of every
shareable URL — referral links, QR codes, shared dogs/listings, and the Stripe
billing handoff — and it is bound to the web Worker as a custom domain
(`apps/web/wrangler.jsonc`) alongside `www.breedhub.cc`, which 308-redirects to
the apex.

Why the redirect exists: the Supabase session cookie is host-scoped, so serving
the app on both hosts would leave a user signed in on one and signed out on the
other. It runs first in `apps/web/src/middleware.ts`.

The origin is resolved at build time, never hardcoded per-call-site:

| Where | Variable |
| --- | --- |
| Web bundle + Worker runtime | `NEXT_PUBLIC_APP_URL` |
| Mobile bundle | `EXPO_PUBLIC_WEB_APP_URL` |
| Mobile App Links intent-filter host | `EXPO_PUBLIC_LINK_HOST` |

`webBaseUrl()` in `@breedhub/shared` is the single reader, so changing a
deployment's domain is an environment change rather than a code change.
Supabase's own Site URL and redirect allowlist must match it or password-reset
emails are rejected — that is project configuration, not repo configuration.

The `workers.dev` origin stays enabled (`"workers_dev": true`) as a fallback for
already-published builds, which carry the origin they were compiled with.

## Deep linking

Canonical web URLs exist for every major entity (`/listings/[id]`,
`/dogs/[id]`, `/users/[id]`, `/breeds/[slug]`, referral links via `/join?ref=`).
Links shared from any app open the correct content on the website when the app
isn't installed; app schemes route into the matching build when it is. Referral
attribution survives registration and subscription server-side.

Android App Links are verified against `/.well-known/assetlinks.json`, served by
the web app itself for all four package ids (they share one release certificate),
so verification works on whatever host is configured. The intent filters cover
`/join`, `/dogs`, and `/listings` on that host — the routes a shared link can
land on. A host whose association file is missing simply opens the website,
which is the correct fallback.

## Testing cross-client sync

Two suites cover this, both against the live project:

```bash
node scripts/e2e-test.cjs        # needs the web app running on :3000
node scripts/e2e-platform.cjs    # platform features + security, Supabase only
```

`e2e-platform.cjs` asserts the entitlement, referral-reward, provisioning,
comments, review, and privilege-escalation behaviour described above. It creates
throwaway accounts and removes them again.

The acceptance flow lives in the product spec: create account on web → same
account in Buyer App; save on web → visible in app; message from app → visible
on web; create dog in Breeder App → visible on web; edit on web → reflected in
app; listing created in Breeder App → discoverable in Buyer App and web;
inquiry from Buyer App → response from Breeder App → one synchronized thread;
Juvie's two referral links, promo free month, 60% commission, and Stripe
Connect state identical in Ambassador Center (web + app) and Nate's Admin
Center; moderation applied in the Admin App changes listing state everywhere.
