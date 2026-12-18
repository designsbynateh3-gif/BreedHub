/**
 * BreedHub platform E2E — verifies the features added by migrations
 *   20260914000000_referral_rewards_and_promo_entitlements
 *   20260914000001_ambassador_enrollment_provisioning
 *   20260914000002_comments_reviews_integrity
 *
 * These are the checks the baseline `scripts/e2e-test.cjs` cannot make, because
 * they assert behaviour that only exists once those migrations are applied.
 *
 * Run:
 *   node scripts/e2e-platform.cjs
 *
 * Exit codes:
 *   0  everything passed
 *   1  one or more assertions failed
 *   3  migrations are not applied — nothing could be verified
 *
 * It creates throwaway users and removes them again. It never charges anything.
 */
"use strict";

const { readFileSync, existsSync } = require("node:fs");
const { createHash } = require("node:crypto");
const path = require("node:path");
const { createClient } = require("@supabase/supabase-js");

const ROOT = path.join(__dirname, "..");

function loadEnv(file) {
  if (!existsSync(file)) return {};
  const out = {};
  for (const line of readFileSync(file, "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && !line.trim().startsWith("#")) out[m[1]] = m[2].trim();
  }
  return out;
}

const env = loadEnv(path.join(ROOT, "apps", "web", ".env.local"));
const SUPABASE_URL = env.NEXT_PUBLIC_SUPABASE_URL;
const ANON = env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const SERVICE = env.SUPABASE_SERVICE_ROLE_KEY;
if (!SUPABASE_URL || !ANON || !SERVICE) {
  console.error("Missing Supabase env vars in apps/web/.env.local");
  process.exit(1);
}

const admin = createClient(SUPABASE_URL, SERVICE, {
  auth: { autoRefreshToken: false, persistSession: false },
});

let passed = 0;
let failed = 0;
const failures = [];

function ok(name, cond, detail) {
  if (cond) {
    passed++;
    console.log(`  PASS  ${name}`);
  } else {
    failed++;
    failures.push(`${name}${detail ? ` — ${detail}` : ""}`);
    console.log(`  FAIL  ${name}${detail ? ` — ${detail}` : ""}`);
  }
}

const uid = (p) => `${p}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
const PWD = "E2e-platform-2026!Pass";
const createdUsers = [];
const createdEnrollments = [];

async function createUser(email, opts = {}) {
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password: PWD,
    email_confirm: true,
    user_metadata: { display_name: email.split("@")[0] },
  });
  if (error) throw new Error(`createUser ${email}: ${error.message}`);
  createdUsers.push(data.user);
  // The profile row is created with the service role here so the test does not
  // depend on the web app being up.
  await admin.from("profiles").upsert(
    {
      id: data.user.id,
      email,
      display_name: email.split("@")[0],
      handle: uid("h").toLowerCase().slice(0, 20),
      role: opts.role ?? "buyer",
      onboarded: true,
    },
    { onConflict: "id" },
  );
  if (opts.entitlement) {
    const { error: entErr } = await admin
      .from("user_entitlements")
      .upsert({ user_id: data.user.id, ...opts.entitlement }, { onConflict: "user_id" });
    if (entErr) throw new Error(`entitlement ${email}: ${entErr.message}`);
  }
  return data.user;
}

/**
 * An auth account with NO profile row, so the self-signup policies can be
 * exercised the way a hostile new registration would.
 */
async function createAuthOnlyUser(email) {
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password: PWD,
    email_confirm: true,
  });
  if (error) throw new Error(`createAuthOnlyUser ${email}: ${error.message}`);
  createdUsers.push(data.user);
  return data.user;
}

async function authedClient(email) {
  const c = createClient(SUPABASE_URL, ANON, { auth: { persistSession: false } });
  const { data, error } = await c.auth.signInWithPassword({ email, password: PWD });
  if (error || !data.session) throw new Error(`signIn ${email}: ${error?.message}`);
  return c;
}

async function grantBreederViaSubscription(userId, stripeSubId) {
  const { error } = await admin.from("subscriptions").upsert(
    {
      user_id: userId,
      plan: "monthly",
      status: "active",
      stripe_subscription_id: stripeSubId,
      current_period_start: new Date().toISOString(),
      current_period_end: new Date(Date.now() + 30 * 24 * 3600 * 1000).toISOString(),
    },
    { onConflict: "user_id" },
  );
  if (error) throw new Error(`subscription ${userId}: ${error.message}`);
}

/**
 * Preflight: without the migrations nothing below can be verified, and we must
 * say so loudly rather than reporting a misleading pass.
 */
async function preflight() {
  const missing = [];
  for (const t of [
    "referral_rewards",
    "role_enrollments",
    "ambassador_profiles",
    "marketplace_inquiries",
  ]) {
    const { error } = await admin.from(t).select("id").limit(1);
    if (error) missing.push(t);
  }
  const { error: rpcErr } = await admin.rpc("user_reputation", {
    p_user_id: "00000000-0000-0000-0000-000000000000",
  });
  if (rpcErr) missing.push("user_reputation()");
  const { error: unreadErr } = await admin.rpc("unread_conversation_counts");
  if (unreadErr) missing.push("unread_conversation_counts()");
  const { error: guardErr } = await admin.rpc("audit_inquiry_guardrails");
  if (guardErr) missing.push("audit_inquiry_guardrails()");
  return missing;
}

async function main() {
  console.log(`\nBreedHub platform E2E — ${new Date().toISOString()}\nTarget: ${SUPABASE_URL}\n`);

  const missing = await preflight();
  if (missing.length) {
    console.log("MIGRATIONS NOT APPLIED — the following are absent:");
    for (const m of missing) console.log(`  - ${m}`);
    console.log(
      "\nApply them first, then re-run:\n" +
        "  npx supabase link --project-ref <ref>\n" +
        "  npx supabase db push\n",
    );
    process.exit(3);
  }

  const referrer = await createUser(`${uid("e2e-ref")}@breedhub.test`);
  const buyer = await createUser(`${uid("e2e-buyer")}@breedhub.test`);
  const subject = await createUser(`${uid("e2e-subject")}@breedhub.test`);
  const stranger = await createUser(`${uid("e2e-stranger")}@breedhub.test`);
  const promoUser = await createUser(`${uid("e2e-promo")}@breedhub.test`);
  const noAccess = await createUser(`${uid("e2e-noaccess")}@breedhub.test`);
  // A real administrator identity, so admin-only paths are exercised through
  // RLS the way the Admin Center does — not via the service role.
  const adminUser = await createUser(`${uid("e2e-admin")}@breedhub.test`, {
    role: "admin",
    entitlement: { permanent_admin: true, permanent_breeder: true },
  });

  try {
    // ── 1. Promotional free month is REAL Breeder access ────────────────────
    console.log("[MIGRATION 1] Promotional entitlement grants real Breeder access");
    {
      await admin
        .from("user_entitlements")
        .upsert(
          {
            user_id: promoUser.id,
            promotional_until: new Date(Date.now() + 30 * 24 * 3600 * 1000).toISOString(),
          },
          { onConflict: "user_id" },
        );

      const promoClient = await authedClient(promoUser.email);
      const { data: promoListing, error: promoErr } = await promoClient
        .from("marketplace_listings")
        .insert({ breeder_id: promoUser.id, title: "Promo listing", price_cents: 100000 })
        .select("id");

      ok(
        "promo free month lets the user create a listing (has_breeder_access honours promotional_until)",
        !promoErr && (promoListing ?? []).length === 1,
        promoErr?.message,
      );

      const noClient = await authedClient(noAccess.email);
      const { data: noListing, error: noErr } = await noClient
        .from("marketplace_listings")
        .insert({ breeder_id: noAccess.id, title: "Should be rejected", price_cents: 1000 })
        .select("id");

      ok(
        "a plain Buyer still cannot create a listing",
        (noListing ?? []).length === 0,
        noErr ? undefined : "insert unexpectedly succeeded",
      );
    }

    // ── 2. Breeder referral rewards: exactly one free month per 15 ──────────
    console.log("[MIGRATION 1] 15 qualifying referrals -> exactly one free month");
    {
      const base = uid("REF").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 12);
      await admin.from("referral_codes").insert({ user_id: referrer.id, code: base, kind: "standard" });
      const { data: codeRow } = await admin
        .from("referral_codes")
        .select("id")
        .eq("user_id", referrer.id)
        .eq("kind", "standard")
        .single();

      // 15 referred users, each with a live subscription.
      const referred = [];
      for (let i = 0; i < 15; i++) {
        const u = await createUser(`${uid(`e2e-r${i}`)}@breedhub.test`);
        referred.push(u);
        await admin.from("referrals").insert({
          ambassador_id: referrer.id,
          referral_code_id: codeRow.id,
          code: base,
          kind: "standard",
          referred_user_id: u.id,
          conversion_state: "registered",
        });
      }

      // Firing the subscriptions trigger is what qualifies the referrals.
      for (let i = 0; i < referred.length; i++) {
        await grantBreederViaSubscription(referred[i].id, `sub_e2e_${Date.now()}_${i}`);
      }

      const { data: refRows } = await admin
        .from("referrals")
        .select("qualifying")
        .eq("ambassador_id", referrer.id)
        .eq("kind", "standard");
      const qualifying = (refRows ?? []).filter((r) => r.qualifying).length;
      ok(`15 referrals became qualifying (got ${qualifying})`, qualifying === 15);

      const { data: rewards } = await admin
        .from("referral_rewards")
        .select("threshold_index,days_granted,qualifying_count")
        .eq("breeder_id", referrer.id);
      ok(
        `exactly ONE free month granted (got ${(rewards ?? []).length})`,
        (rewards ?? []).length === 1,
      );
      ok(
        "the reward is a 30-day month at threshold 1",
        rewards?.[0]?.threshold_index === 1 && rewards?.[0]?.days_granted === 30,
        JSON.stringify(rewards?.[0]),
      );

      const { data: ent } = await admin
        .from("user_entitlements")
        .select("promotional_until")
        .eq("user_id", referrer.id)
        .maybeSingle();
      ok("the free month reaches the entitlement (promotional_until set)", !!ent?.promotional_until);

      // Idempotency: replay the subscription event and confirm no double grant.
      await grantBreederViaSubscription(referred[0].id, `sub_e2e_replay_${Date.now()}`);
      const { data: rewardsAfter } = await admin
        .from("referral_rewards")
        .select("id")
        .eq("breeder_id", referrer.id);
      ok(
        "replaying the subscription event does NOT grant a second month",
        (rewardsAfter ?? []).length === 1,
        `got ${(rewardsAfter ?? []).length}`,
      );

      // A promotional referral must not count toward the 15.
      const promoReferred = await createUser(`${uid("e2e-promoref")}@breedhub.test`);
      await admin.from("referrals").insert({
        ambassador_id: referrer.id,
        referral_code_id: codeRow.id,
        code: base,
        kind: "promo",
        referred_user_id: promoReferred.id,
        conversion_state: "registered",
      });
      await grantBreederViaSubscription(promoReferred.id, `sub_e2e_promo_${Date.now()}`);

      const { data: rewardsAfterPromo } = await admin
        .from("referral_rewards")
        .select("id")
        .eq("breeder_id", referrer.id);
      ok(
        "a promotional referral does not count toward the Breeder reward",
        (rewardsAfterPromo ?? []).length === 1,
        `got ${(rewardsAfterPromo ?? []).length}`,
      );

      // Client-side reads via the RPC.
      const referrerClient = await authedClient(referrer.email);
      const { data: program, error: progErr } = await referrerClient.rpc("referral_program", {
        p_user_id: referrer.id,
      });
      ok("referral_program RPC is readable by its owner", !progErr, progErr?.message);
      ok(
        "referral_program reports 15 qualifying and 1 free month",
        program?.qualifying_referrals === 15 && program?.free_months_earned === 1,
        JSON.stringify({ q: program?.qualifying_referrals, m: program?.free_months_earned }),
      );

      // A client must not be able to evaluate/award rewards itself.
      const { error: evalErr } = await referrerClient.rpc("evaluate_referral_rewards", {
        p_breeder_id: referrer.id,
      });
      ok("clients cannot call evaluate_referral_rewards", !!evalErr, "callable by a normal user!");
    }

    // ── 3. Enrolment provisioning (Juvie's path) ────────────────────────────
    console.log("[MIGRATION 2] Enrolment-based Ambassador provisioning");
    {
      const ambassadorEmail = `${uid("e2e-amb")}@breedhub.test`;
      const token = require("node:crypto").randomBytes(32).toString("base64url");
      const tokenHash = createHash("sha256").update(token, "utf8").digest("hex");

      const { data: enrollment, error: enrErr } = await admin
        .from("role_enrollments")
        .insert({ role: "ambassador", email: ambassadorEmail, token_hash: tokenHash })
        .select("id")
        .single();
      if (enrErr) throw new Error(`enrollment insert: ${enrErr.message}`);
      createdEnrollments.push(enrollment.id);

      const juvie = await createUser(ambassadorEmail);

      const { data: provisioned, error: provErr } = await admin.rpc("provision_role_from_enrollment", {
        p_user_id: juvie.id,
        p_enrollment_id: enrollment.id,
      });
      ok("provision_role_from_enrollment succeeds", !provErr, provErr?.message);
      ok("provisioning returns the ambassador role", provisioned?.role === "ambassador", JSON.stringify(provisioned));

      const { data: ent } = await admin
        .from("user_entitlements")
        .select("permanent_ambassador,permanent_breeder,permanent_admin")
        .eq("user_id", juvie.id)
        .single();
      ok(
        "permanent Ambassador AND permanent complimentary Breeder granted",
        ent?.permanent_ambassador === true && ent?.permanent_breeder === true,
        JSON.stringify(ent),
      );
      ok("permanent admin is NOT granted", ent?.permanent_admin === false, JSON.stringify(ent));

      const { data: ambProfile } = await admin
        .from("ambassador_profiles")
        .select("status,commission_percent,onboarded_at")
        .eq("user_id", juvie.id)
        .maybeSingle();
      ok(
        "Ambassador profile created at the 60% commission rate",
        ambProfile?.status === "active" && ambProfile?.commission_percent === 0.6,
        JSON.stringify(ambProfile),
      );

      const { data: connect } = await admin
        .from("stripe_connect_accounts")
        .select("status")
        .eq("user_id", juvie.id)
        .maybeSingle();
      ok("Stripe Connect record reserved as not_started", connect?.status === "not_started", JSON.stringify(connect));

      // Referral infrastructure must be provisioned by the DATABASE, not only by
      // the Next.js wrapper. This block calls the RPC directly, so the app-layer
      // ensureReferralCodes() never runs — if the codes exist anyway, the
      // user_roles trigger minted them and no provisioning path can leave an
      // Ambassador without a shareable link.
      const { data: codes } = await admin
        .from("referral_codes")
        .select("code, kind")
        .eq("user_id", juvie.id)
        .order("kind");
      const standard = (codes ?? []).find((c) => c.kind === "standard");
      const promo = (codes ?? []).find((c) => c.kind === "promo");
      ok(
        "provisioning alone mints the Ambassador's standard referral code",
        !!standard?.code,
        JSON.stringify(codes),
      );
      ok(
        "provisioning alone mints the Ambassador's promotional link",
        !!promo?.code && promo.code === `${standard?.code}-FREE1M`,
        JSON.stringify(codes),
      );

      const { data: claimed } = await admin
        .from("role_enrollments")
        .select("status,claimed_by")
        .eq("id", enrollment.id)
        .single();
      ok(
        "the invitation is consumed exactly once",
        claimed?.status === "claimed" && claimed?.claimed_by === juvie.id,
        JSON.stringify(claimed),
      );

      const { error: replayErr } = await admin.rpc("provision_role_from_enrollment", {
        p_user_id: juvie.id,
        p_enrollment_id: enrollment.id,
      });
      ok(
        "replaying the same invitation fails",
        !!replayErr && /already_claimed/.test(replayErr.message),
        replayErr?.message ?? "replay succeeded!",
      );

      // Email binding.
      const otherEmail = `${uid("e2e-other")}@breedhub.test`;
      const token2 = require("node:crypto").randomBytes(32).toString("base64url");
      const { data: enr2 } = await admin
        .from("role_enrollments")
        .insert({
          role: "ambassador",
          email: otherEmail,
          token_hash: createHash("sha256").update(token2, "utf8").digest("hex"),
        })
        .select("id")
        .single();
      createdEnrollments.push(enr2.id);
      const wrongUser = await createUser(`${uid("e2e-wrong")}@breedhub.test`);
      const { error: mismatchErr } = await admin.rpc("provision_role_from_enrollment", {
        p_user_id: wrongUser.id,
        p_enrollment_id: enr2.id,
      });
      ok(
        "an invitation cannot be redeemed by a different account",
        !!mismatchErr && /email_mismatch/.test(mismatchErr.message),
        mismatchErr?.message ?? "mismatch was allowed!",
      );

      // Clients must not be able to provision roles.
      const juvieClient = await authedClient(ambassadorEmail);
      const { error: clientErr } = await juvieClient.rpc("provision_role_from_enrollment", {
        p_user_id: stranger.id,
        p_enrollment_id: enr2.id,
      });
      ok("a signed-in client cannot call provision_role_from_enrollment", !!clientErr, "callable by a client!");
    }

    // ── 3b. Open (email-less) invitations — the Ambassador app's path ───────
    console.log("[MIGRATION 2b] Open invitations: single-use bearer tokens");
    {
      // Clear leftovers for every role EXCEPT ambassador. The live Ambassador
      // app ships with its own invitation token baked into the build, so that
      // slot must never be touched by a test.
      await admin
        .from("role_enrollments")
        .delete()
        .eq("status", "pending")
        .is("email", null)
        .neq("role", "ambassador");

      // At most ONE pending open invitation may exist per role. Without that
      // guard, bearer-token invitations accumulate and a second, unknown route
      // into a privileged role exists; the partial unique index enforces it and
      // this asserts the index is actually installed.
      const { data: pendingOpen } = await admin
        .from("role_enrollments")
        .select("role")
        .eq("status", "pending")
        .is("email", null);
      const counts = (pendingOpen ?? []).reduce((acc, r) => {
        acc[r.role] = (acc[r.role] ?? 0) + 1;
        return acc;
      }, {});
      ok(
        "at most one pending open invitation exists per role",
        Object.values(counts).every((n) => n === 1),
        JSON.stringify(counts),
      );

      // The live Ambassador invitation must exist, be open, unclaimed and
      // unexpired — otherwise Juvie's one-shot enrolment cannot succeed.
      const { data: ambOpen } = await admin
        .from("role_enrollments")
        .select("id, email, status, claimed_by, expires_at")
        .eq("role", "ambassador")
        .eq("status", "pending")
        .is("email", null);
      ok(
        "an unclaimed open Ambassador invitation is available",
        (ambOpen ?? []).length === 1 && ambOpen[0].claimed_by === null,
        JSON.stringify(ambOpen),
      );
      ok(
        "the open Ambassador invitation has not expired",
        (ambOpen ?? []).length === 1 && new Date(ambOpen[0].expires_at).getTime() > Date.now(),
        JSON.stringify(ambOpen?.[0]?.expires_at),
      );

      // Prove the open path itself works, using a role with no reservation on the
      // slot. An open invitation skips the email guard precisely because it is
      // not bound to a person: whoever is signed in first redeems it.
      const openToken = require("node:crypto").randomBytes(32).toString("base64url");
      const { data: openEnr, error: openErr } = await admin
        .from("role_enrollments")
        .insert({
          role: "breeder",
          email: null,
          token_hash: createHash("sha256").update(openToken, "utf8").digest("hex"),
        })
        .select("id")
        .single();
      if (openErr) throw new Error(`open enrollment insert: ${openErr.message}`);
      createdEnrollments.push(openEnr.id);

      const openUser = await createUser(`${uid("e2e-open")}@breedhub.test`);
      const { data: openProv, error: openProvErr } = await admin.rpc("provision_role_from_enrollment", {
        p_user_id: openUser.id,
        p_enrollment_id: openEnr.id,
      });
      ok(
        "an open invitation provisions the signed-in account",
        !openProvErr && openProv?.role === "breeder",
        openProvErr?.message ?? JSON.stringify(openProv),
      );

      const { data: openEnt } = await admin
        .from("user_entitlements")
        .select("permanent_breeder")
        .eq("user_id", openUser.id)
        .maybeSingle();
      ok("the open invitation granted its entitlement", openEnt?.permanent_breeder === true, JSON.stringify(openEnt));

      const { data: openClaimed } = await admin
        .from("role_enrollments")
        .select("status, claimed_by, email")
        .eq("id", openEnr.id)
        .single();
      ok(
        "an open invitation is consumed and records who redeemed it",
        openClaimed?.status === "claimed" && openClaimed?.claimed_by === openUser.id && !!openClaimed?.email,
        JSON.stringify(openClaimed),
      );

      const { error: openReplay } = await admin.rpc("provision_role_from_enrollment", {
        p_user_id: openUser.id,
        p_enrollment_id: openEnr.id,
      });
      ok(
        "an open invitation cannot be redeemed twice",
        !!openReplay && /already_claimed/.test(openReplay.message),
        openReplay?.message ?? "replay succeeded!",
      );
    }

    // ── 4. Comments: counters and moderation ────────────────────────────────
    console.log("[MIGRATION 3] Comments: cross-client counters + moderation");
    {
      const buyerClient = await authedClient(buyer.email);
      const strangerClient = await authedClient(stranger.email);

      const { data: post } = await admin
        .from("posts")
        .insert({ author_id: buyer.id, text: "E2E post", kind: "text" })
        .select("id")
        .single();

      const { data: c1 } = await buyerClient
        .from("comments")
        .insert({ post_id: post.id, author_id: buyer.id, text: "first" })
        .select("id")
        .single();
      await strangerClient
        .from("comments")
        .insert({ post_id: post.id, author_id: stranger.id, text: "second" });

      let { data: p } = await admin.from("posts").select("comment_count").eq("id", post.id).single();
      ok("posts.comment_count is maintained by a trigger (2)", p?.comment_count === 2, `got ${p?.comment_count}`);

      // A like must also move the counter.
      await strangerClient.from("likes").insert({ user_id: stranger.id, target_type: "post", target_id: post.id });
      ({ data: p } = await admin.from("posts").select("like_count").eq("id", post.id).single());
      ok("posts.like_count is maintained by a trigger (1)", p?.like_count === 1, `got ${p?.like_count}`);

      // Hiding a comment removes it from the public count.
      await admin.from("comments").update({ hidden: true }).eq("id", c1.id);
      ({ data: p } = await admin.from("posts").select("comment_count").eq("id", post.id).single());
      ok("hiding a comment updates the count (1)", p?.comment_count === 1, `got ${p?.comment_count}`);

      // Only the author (or an admin) may delete a comment.
      const { data: deletedByOther } = await buyerClient
        .from("comments")
        .delete()
        .eq("author_id", stranger.id)
        .select("id");
      const { data: stillThere } = await admin
        .from("comments")
        .select("id")
        .eq("author_id", stranger.id);
      ok(
        "a member cannot delete someone else's comment",
        (deletedByOther ?? []).length === 0 && (stillThere ?? []).length === 1,
        JSON.stringify(deletedByOther),
      );

      const { data: deletedOwn } = await strangerClient
        .from("comments")
        .delete()
        .eq("author_id", stranger.id)
        .select("id");
      ok("the author can delete their own comment", (deletedOwn ?? []).length === 1);
    }

    // ── 5. Reviews: integrity, moderation, reputation ───────────────────────
    console.log("[MIGRATION 3] Reviews: integrity, moderation, reputation");
    {
      const buyerClient = await authedClient(buyer.email);
      const subjectClient = await authedClient(subject.email);

      const { data: review, error: revErr } = await buyerClient
        .from("reviews")
        .insert({ subject_id: subject.id, author_id: buyer.id, rating: 5, text: "Great breeder", status: "visible" })
        .select("id,status,verified_interaction")
        .single();
      ok("a review can be posted", !revErr, revErr?.message);
      ok("it publishes immediately (status visible)", review?.status === "visible", JSON.stringify(review));
      ok(
        "verified_interaction is computed server-side and defaults to false without interaction",
        review?.verified_interaction === false,
        JSON.stringify(review),
      );

      // One review per reviewer per subject.
      const { error: dupErr } = await buyerClient
        .from("reviews")
        .insert({ subject_id: subject.id, author_id: buyer.id, rating: 1, text: "spam again" });
      ok("a second review of the same member is rejected", !!dupErr, "duplicate accepted!");

      // No self-reviews.
      const { error: selfErr } = await buyerClient
        .from("reviews")
        .insert({ subject_id: buyer.id, author_id: buyer.id, rating: 5, text: "I am great" });
      ok("self-reviewing is rejected", !!selfErr, "self-review accepted!");

      // The reviewed party cannot hide or delete a review they dislike.
      const { data: selfHide } = await subjectClient
        .from("reviews")
        .update({ status: "hidden" })
        .eq("id", review.id)
        .select("id,status");
      const { data: afterHide } = await admin.from("reviews").select("status").eq("id", review.id).single();
      ok(
        "the reviewed member cannot set a review to hidden",
        afterHide?.status === "visible",
        `status became ${afterHide?.status} (${JSON.stringify(selfHide)})`,
      );

      const { data: selfDelete } = await subjectClient.from("reviews").delete().eq("id", review.id).select("id");
      const { data: survived } = await admin.from("reviews").select("id").eq("id", review.id);
      ok(
        "the reviewed member cannot delete a review",
        (selfDelete ?? []).length === 0 && (survived ?? []).length === 1,
        JSON.stringify(selfDelete),
      );

      // The author may edit their wording.
      const { data: edited } = await buyerClient
        .from("reviews")
        .update({ text: "Updated wording" })
        .eq("id", review.id)
        .select("id,text");
      ok("the author can edit their own review", (edited ?? []).length === 1, JSON.stringify(edited));

      // An administrator moderates through their own session (RLS), which is
      // how the Admin Center and the Admin app actually work.
      const adminClient = await authedClient(adminUser.email);
      const { error: modErr } = await adminClient
        .from("reviews")
        .update({ status: "hidden" })
        .eq("id", review.id);
      const { data: moderated } = await admin.from("reviews").select("status").eq("id", review.id).single();
      ok("an administrator can hide a review", !modErr && moderated?.status === "hidden", modErr?.message);

      await adminClient.from("reviews").update({ status: "visible" }).eq("id", review.id);

      // Server-side moderation has no end-user JWT, so it must not be blocked by
      // the moderation guard either.
      const { error: svcModErr } = await admin.from("reviews").update({ status: "hidden" }).eq("id", review.id);
      ok("the trusted backend can also moderate a review", !svcModErr, svcModErr?.message);
      await admin.from("reviews").update({ status: "visible" }).eq("id", review.id);

      // Reputation aggregate.
      const { data: rep, error: repErr } = await buyerClient.rpc("user_reputation", { p_user_id: subject.id });
      ok("user_reputation aggregates visible reviews", !repErr && rep?.count >= 1, repErr?.message ?? JSON.stringify(rep));

      // A non-admin cannot grant themselves roles via the profiles table.
      const { data: escalate } = await buyerClient
        .from("profiles")
        .update({ role: "admin" })
        .eq("id", buyer.id)
        .select("role");
      const { data: stillBuyer } = await admin.from("profiles").select("role").eq("id", buyer.id).single();
      ok(
        "a member cannot escalate their own role",
        stillBuyer?.role !== "admin",
        `role became ${stillBuyer?.role} (${JSON.stringify(escalate)})`,
      );
    }

    // ── 6. Security: escalation, spoofing and tampering ─────────────────────
    console.log("[SECURITY] Privilege escalation, spoofing and tampering");
    {
      // A fresh account with no profile row: self-signup is the first thing an
      // attacker would abuse.
      const fresh = await createAuthOnlyUser(`${uid("e2e-sec")}@breedhub.test`);
      const freshClient = await authedClient(fresh.email);

      const privRole = await freshClient
        .from("profiles")
        .insert({ id: fresh.id, email: fresh.email, display_name: "sec", handle: uid("h"), role: "admin" })
        .select("role");
      ok(
        "self-signup cannot claim an admin role",
        !!privRole.error || (privRole.data ?? []).length === 0,
        privRole.error?.message ?? JSON.stringify(privRole.data),
      );

      const fakeVerified = await freshClient
        .from("profiles")
        .insert({
          id: fresh.id, email: fresh.email, display_name: "sec", handle: uid("h"),
          role: "buyer", verification_state: "verified",
        })
        .select("verification_state");
      ok(
        "self-signup cannot fake verification",
        !!fakeVerified.error || (fakeVerified.data ?? []).length === 0,
        fakeVerified.error?.message ?? JSON.stringify(fakeVerified.data),
      );

      const spoofedEmail = await freshClient
        .from("profiles")
        .insert({
          id: fresh.id, email: "juvie@breedhub.example", display_name: "sec",
          handle: uid("h"), role: "buyer",
        })
        .select("email");
      ok(
        "self-signup cannot spoof the email an invitation is bound to",
        !!spoofedEmail.error || (spoofedEmail.data ?? []).length === 0,
        spoofedEmail.error?.message ?? JSON.stringify(spoofedEmail.data),
      );

      // ...and an honest signup still works.
      const legit = await freshClient
        .from("profiles")
        .insert({ id: fresh.id, email: fresh.email, display_name: "legit", handle: uid("h"), role: "buyer" })
        .select("id,role");
      ok("a legitimate self-signup still succeeds", (legit.data ?? []).length === 1, legit.error?.message);

      // Moderator-only columns.
      const verifyUp = await freshClient
        .from("profiles")
        .update({ verification_state: "verified" })
        .eq("id", fresh.id)
        .select("verification_state");
      const verifyAfter = await admin.from("profiles").select("verification_state").eq("id", fresh.id).single();
      ok(
        "a member cannot self-verify their profile",
        verifyAfter.data?.verification_state === "none",
        `${verifyAfter.data?.verification_state} ${verifyUp.error?.message ?? ""}`,
      );

      await admin.from("profiles").update({ banned: true }).eq("id", fresh.id);
      const unban = await freshClient.from("profiles").update({ banned: false }).eq("id", fresh.id).select("banned");
      const banAfter = await admin.from("profiles").select("banned").eq("id", fresh.id).single();
      ok(
        "a banned member cannot un-ban themselves",
        banAfter.data?.banned === true,
        `${banAfter.data?.banned} ${unban.error?.message ?? ""}`,
      );
      await admin.from("profiles").update({ banned: false }).eq("id", fresh.id);

      // Tampering with ownership on rows the member legitimately owns.
      const post = (await admin.from("posts").insert({ author_id: fresh.id, text: "mine", kind: "text" }).select("id").single()).data;
      await freshClient.from("posts").update({ author_id: buyer.id }).eq("id", post.id);
      const postAfter = await admin.from("posts").select("author_id").eq("id", post.id).single();
      ok(
        "a member cannot re-point a post's author (impersonation)",
        postAfter.data?.author_id === fresh.id,
        `author became ${postAfter.data?.author_id}`,
      );
      await admin.from("posts").delete().eq("id", post.id);

      const dog = (await admin.from("dogs").insert({ owner_id: fresh.id, name: "SecDog", sex: "male" }).select("id").single()).data;
      await freshClient.from("dogs").update({ owner_id: buyer.id }).eq("id", dog.id);
      const dogAfter = await admin.from("dogs").select("owner_id").eq("id", dog.id).single();
      ok(
        "a member cannot transfer a dog to another account",
        dogAfter.data?.owner_id === fresh.id,
        `owner became ${dogAfter.data?.owner_id}`,
      );
      await admin.from("dogs").delete().eq("id", dog.id);

      // The precise regression that allowed self-service admin in the first
      // place: an admin policy with an unconditional WITH CHECK.
      const audit = await admin.rpc("audit_unconditional_update_policies");
      ok(
        "no admin UPDATE policy grants an unconditional WITH CHECK",
        (audit.data ?? []).length === 0,
        JSON.stringify(audit.data),
      );

      // Administrators and the backend must still be able to moderate.
      const moderator = await authedClient(adminUser.email);
      const adminEdit = await moderator
        .from("profiles")
        .update({ verification_state: "verified" })
        .eq("id", subject.id)
        .select("verification_state");
      ok("an administrator can still moderate a profile", (adminEdit.data ?? []).length === 1, adminEdit.error?.message);
    }
    // ── Messaging + inquiry workflow (web ⇄ mobile) ─────────────────────────
    console.log("[MIGRATION 6] Messaging and inquiry workflow (web \u21c4 mobile)");
    {
      const guard = await admin.rpc("audit_inquiry_guardrails");
      const guardRows = guard.data ?? [];
      ok(
        "inquiry guardrails + RLS are installed on both inquiry tables",
        guardRows.length > 0 && guardRows.every((r) => r.ok === true),
        JSON.stringify(guardRows),
      );

      const buyerClient = await authedClient(buyer.email);
      const breederClient = await authedClient(subject.email);
      const strangerClient = await authedClient(stranger.email);

      // The website and the apps must resolve the SAME thread for the same
      // pair of people — the duplicate-inbox regression.
      const first = await buyerClient.rpc("ensure_conversation", {
        p_recipient: subject.id,
        p_context_type: "general",
        p_context_id: null,
      });
      const second = await buyerClient.rpc("ensure_conversation", {
        p_recipient: subject.id,
        p_context_type: "general",
        p_context_id: null,
      });
      ok(
        "ensure_conversation reuses one thread instead of creating duplicates",
        !!first.data && first.data === second.data,
        `${first.error?.message ?? ""} ${first.data} vs ${second.data}`,
      );

      const inquiry = await buyerClient
        .from("marketplace_inquiries")
        .insert({
          buyer_id: buyer.id,
          breeder_id: subject.id,
          message: "E2E: I'm interested in your litter",
          phone: "555-0100",
        })
        .select("id, status, responded_at, conversation_id")
        .single();
      const inquiryId = inquiry.data?.id;
      const threadId = inquiry.data?.conversation_id;

      ok("a buyer can send an inquiry", !!inquiryId, inquiry.error?.message);
      ok(
        "the inquiry opens in 'new' with no response timestamp",
        inquiry.data?.status === "new" && inquiry.data?.responded_at === null,
        JSON.stringify(inquiry.data),
      );
      ok("the database links the inquiry to a conversation", !!threadId, JSON.stringify(inquiry.data));

      const parts = await admin
        .from("conversation_participants")
        .select("user_id")
        .eq("conversation_id", threadId);
      ok(
        "both sides are participants of the inquiry thread",
        (parts.data ?? []).length === 2,
        JSON.stringify(parts.data),
      );

      const breederNotifs = await admin
        .from("notifications")
        .select("type, link")
        .eq("user_id", subject.id)
        .eq("type", "marketplace")
        .order("created_at", { ascending: false })
        .limit(5);
      ok(
        "the breeder is notified with a working deep link",
        (breederNotifs.data ?? []).some((n) => (n.link ?? "").includes("breeder-center")),
        JSON.stringify(breederNotifs.data),
      );

      // A buyer must not be able to approve their own inquiry.
      const selfApprove = await buyerClient
        .from("marketplace_inquiries")
        .update({ status: "approved" })
        .eq("id", inquiryId)
        .select("status");
      const afterSelf = await admin
        .from("marketplace_inquiries")
        .select("status")
        .eq("id", inquiryId)
        .single();
      ok(
        "a buyer cannot advance their own inquiry",
        afterSelf.data?.status === "new",
        `status=${afterSelf.data?.status} err=${selfApprove.error?.message}`,
      );

      const peek = await strangerClient.from("marketplace_inquiries").select("id").eq("id", inquiryId);
      ok(
        "an unrelated member cannot read someone else's inquiry",
        (peek.data ?? []).length === 0,
        JSON.stringify(peek.data),
      );
      await strangerClient.from("marketplace_inquiries").update({ status: "declined" }).eq("id", inquiryId);
      const afterStranger = await admin
        .from("marketplace_inquiries")
        .select("status")
        .eq("id", inquiryId)
        .single();
      ok(
        "an unrelated member cannot change someone else's inquiry",
        afterStranger.data?.status === "new",
        `status=${afterStranger.data?.status}`,
      );

      // The breeder owns the pipeline; the response timestamp is server-set.
      const advance = await breederClient
        .from("marketplace_inquiries")
        .update({ status: "approved", breeder_note: "Approved \u2014 pickup Saturday" })
        .eq("id", inquiryId)
        .select("status, responded_at, breeder_note")
        .single();
      ok(
        "the breeder can advance the inquiry and the database stamps the response",
        advance.data?.status === "approved" && !!advance.data?.responded_at,
        `${advance.error?.message ?? ""} ${JSON.stringify(advance.data)}`,
      );

      const buyerNotifs = await admin
        .from("notifications")
        .select("type, link")
        .eq("user_id", buyer.id)
        .eq("type", "inquiry_response")
        .order("created_at", { ascending: false })
        .limit(5);
      ok(
        "the buyer is notified and can reach their inquiry tracker",
        (buyerNotifs.data ?? []).some((n) => (n.link ?? "").includes("/app/inquiries")),
        JSON.stringify(buyerNotifs.data),
      );

      // The breeder must not be able to rewrite what the buyer asked for.
      const tamper = await breederClient
        .from("marketplace_inquiries")
        .update({ message: "rewritten by the breeder" })
        .eq("id", inquiryId)
        .select("message");
      const afterTamper = await admin
        .from("marketplace_inquiries")
        .select("message")
        .eq("id", inquiryId)
        .single();
      ok(
        "the breeder cannot rewrite the buyer's message",
        (afterTamper.data?.message ?? "").startsWith("E2E:"),
        `${tamper.error?.message ?? ""} ${afterTamper.data?.message}`,
      );

      // Read state is server-side, so web and mobile badges agree.
      const posted = await breederClient
        .from("messages")
        .insert({ conversation_id: threadId, sender_id: subject.id, text: "Hello from the breeder" })
        .select("id")
        .single();
      ok("a participant can post in the inquiry thread", !!posted.data?.id, posted.error?.message);

      const unreadBefore = await buyerClient.rpc("unread_conversation_counts");
      const rowBefore = (unreadBefore.data ?? []).find((r) => r.conversation_id === threadId);
      ok("the unread badge counts the new message", (rowBefore?.unread ?? 0) >= 1, JSON.stringify(rowBefore));

      const read = await buyerClient.rpc("mark_conversation_read", { p_conversation: threadId });
      const unreadAfter = await buyerClient.rpc("unread_conversation_counts");
      const rowAfter = (unreadAfter.data ?? []).find((r) => r.conversation_id === threadId);
      ok(
        "reading a thread clears its badge everywhere",
        !read.error && (rowAfter?.unread ?? 0) === 0,
        `${read.error?.message ?? ""} ${JSON.stringify(rowAfter)}`,
      );

      const badRead = await strangerClient.rpc("mark_conversation_read", { p_conversation: threadId });
      ok(
        "a non-participant cannot mark someone else's thread read",
        !!badRead.error,
        JSON.stringify(badRead.data),
      );

      // ── Cross-thread isolation ────────────────────────────────────────────
      // Every messaging policy used to correlate its participant subquery with
      // an unqualified `conversation_id`, which Postgres binds to the INNER
      // alias. The predicate collapsed to `x = x`, so the rule became
      // "participant of ANY thread" — and because the subquery targeted the
      // table whose own policy was being evaluated, Postgres aborted with
      // "infinite recursion detected". Messaging was unusable and a member of
      // one thread could read and post into every other thread.
      const otherThread = await strangerClient.rpc("ensure_conversation", {
        p_recipient: subject.id,
        p_context_type: "general",
        p_context_id: null,
      });
      const otherId = otherThread.data;
      ok(
        "a second, unrelated thread can be created between other members",
        !!otherId,
        otherThread.error?.message,
      );

      const secret = await strangerClient
        .from("messages")
        .insert({
          conversation_id: otherId,
          sender_id: stranger.id,
          text: "PRIVATE: not the buyer's business",
        })
        .select("id")
        .single();
      ok("a participant can post to their own thread", !!secret.data?.id, secret.error?.message);

      const leaked = await buyerClient
        .from("messages")
        .select("id, text")
        .eq("conversation_id", otherId);
      ok(
        "a member of one thread cannot read another thread's messages",
        (leaked.data ?? []).length === 0,
        JSON.stringify(leaked.data),
      );

      const intrude = await buyerClient
        .from("messages")
        .insert({ conversation_id: otherId, sender_id: buyer.id, text: "intrusion" });
      ok(
        "a member of one thread cannot post into another thread",
        !!intrude.error,
        intrude.error ? undefined : "the insert was allowed!",
      );

      const peekThread = await buyerClient.from("conversations").select("id").eq("id", otherId);
      ok(
        "a member cannot see a thread they do not belong to",
        (peekThread.data ?? []).length === 0,
        JSON.stringify(peekThread.data),
      );

      const selfJoin = await buyerClient
        .from("conversation_participants")
        .insert({ conversation_id: otherId, user_id: buyer.id });
      ok(
        "a member cannot add themselves to someone else's thread",
        !!selfJoin.error,
        selfJoin.error ? undefined : "the join was allowed!",
      );

      const policies = await admin.rpc("audit_messaging_policies");
      ok(
        "no messaging policy falls back to a self-referential predicate",
        (policies.data ?? []).length === 0,
        JSON.stringify(policies.data),
      );

      if (otherId) await admin.from("conversations").delete().eq("id", otherId);

      // Breeding inquiries: the requester must not be able to self-accept.
      const breedInq = await admin
        .from("breeding_inquiries")
        .insert({
          requesting_breeder_id: buyer.id,
          receiving_breeder_id: subject.id,
          message: "E2E breeding request",
          status: "pending",
        })
        .select("id")
        .single();
      if (breedInq.data?.id) {
        await buyerClient
          .from("breeding_inquiries")
          .update({ status: "accepted" })
          .eq("id", breedInq.data.id);
        const selfAccepted = await admin
          .from("breeding_inquiries")
          .select("status")
          .eq("id", breedInq.data.id)
          .single();
        ok(
          "a breeding-inquiry requester cannot accept their own request",
          selfAccepted.data?.status === "pending",
          `status=${selfAccepted.data?.status}`,
        );
        await admin.from("breeding_inquiries").delete().eq("id", breedInq.data.id);
      }

      if (inquiryId) await admin.from("marketplace_inquiries").delete().eq("id", inquiryId);
    }

    // ── Ambassador derived records ──────────────────────────────────────────
    // An Ambassador holds an entitlement AND a matching record set: the
    // Ambassador profile, a Stripe Connect row, both the ambassador and breeder
    // role rows, and the standard + promotional referral codes. An account
    // seeded directly (bypassing provision_role_from_enrollment) could hold the
    // entitlement with none of them, which is how the live Ambassador account
    // ended up unable to report a payout state or render a shareable link.
    console.log("[FINAL] Ambassador derived records are complete");
    {
      const audit = await admin.rpc("audit_ambassador_records");
      ok(
        "every Ambassador-entitled account has its profile, Connect record, both role rows and both referral codes",
        (audit.data ?? []).length === 0,
        JSON.stringify(audit.data),
      );

      const { data: juvie } = await admin
        .from("ambassador_profiles")
        .select("user_id, status, commission_percent")
        .eq("status", "active");
      ok(
        "active Ambassador profiles are all at the configured commission rate",
        (juvie ?? []).every((a) => a.commission_percent === 0.6),
        JSON.stringify(juvie),
      );
    }
  } finally {
    console.log("\n[cleanup] removing test data…");
    for (const id of createdEnrollments) {
      await admin.from("role_enrollments").delete().eq("id", id);
    }
    for (const u of createdUsers) {
      await admin.auth.admin.deleteUser(u.id).catch(() => {});
    }
    console.log(`  removed ${createdUsers.length} users and ${createdEnrollments.length} enrollments`);
  }

  console.log(`\n${passed} passed, ${failed} failed.`);
  if (failures.length) {
    console.log("\nFailures:");
    for (const f of failures) console.log(`  - ${f}`);
  }
  process.exit(failed ? 1 : 0);
}

main().catch((e) => {
  console.error("Fatal:", e);
  process.exit(2);
});
