/**
 * BreedHub end-to-end + security-attempt tests.
 *
 * Requires:
 *  - apps/web/.env.local populated with REAL credentials (already provisioned)
 *  - the Next.js app built and running at http://localhost:3000 (next start)
 *  - the Supabase migration applied to the hosted project and identities seeded
 *
 * Run:
 *   node scripts/e2e-test.cjs
 *
 * Exits non-zero if any assertion fails.
 */
"use strict";

const { readFileSync, existsSync } = require("node:fs");
const { createHash } = require("node:crypto");
const path = require("node:path");
const { createClient } = require("@supabase/supabase-js");

const ROOT = path.join(__dirname, "..");
const APP_URL = process.env.E2E_APP_URL || "http://localhost:3000";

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

// Cookie name used by @supabase/ssr for this project ref.
const STORAGE_KEY = `sb-${new global.URL(SUPABASE_URL).hostname.split(".")[0]}-auth-token`;
const cookieFor = (session) =>
  `${STORAGE_KEY}=${encodeURIComponent(JSON.stringify(session))}`;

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

async function json(res) {
  const text = await res.text();
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

const uid = () => "e2e-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 6);
const now = Date.now();

async function createUser(email, password) {
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { display_name: email.split("@")[0] },
  });
  if (error) throw new Error(`createUser ${email}: ${error.message}`);
  return data.user;
}

async function signIn(email, password) {
  const bro = createClient(SUPABASE_URL, ANON);
  const { data, error } = await bro.auth.signInWithPassword({ email, password });
  if (error || !data.session) throw new Error(`signIn ${email}: ${error?.message}`);
  return data.session;
}

async function main() {
  console.log(`\nBreedHub E2E — ${new Date().toISOString()}\nTarget: ${APP_URL}\n`);

  // ---------- E2E: Ambassador onboarding fixture ----------
  // The promotional free-month link belongs to an Ambassador, and the only way
  // to become one is a single-use invitation redeemed by signed-in server code.
  // Rather than hardcode a particular person's code — which silently rots the
  // moment that account is renamed or retired — this provisions an Ambassador
  // through the SAME claim path the Ambassador app uses. If this breaks,
  // Juvie's onboarding is broken.
  //
  // The invitation is BOUND (email set) rather than open, because at most ONE
  // open invitation may be pending per role and the live Ambassador app's
  // invitation already holds that slot. Platform tests assert that invariant.
  console.log("[E2E] Ambassador fixture (invitation → claim)");
  const emailAmb = `e2e-amb-${uid()}@breedhub.test`;
  const pwdAmb = "E2e-amb-2026!Pass";
  const userAmb = await createUser(emailAmb, pwdAmb);
  const sessionAmb = await signIn(emailAmb, pwdAmb);
  // 32+ chars: the claim handler rejects anything shorter as malformed.
  const enrollmentToken = `e2e-invite-${uid()}-${Math.random().toString(36).slice(2, 12)}`;
  const enrollmentIds = [];
  let promoToken = "";
  {
    // The real signup path initialises the shared profile row.
    await fetch(`${APP_URL}/api/auth/entitlements`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: cookieFor(sessionAmb) },
      body: JSON.stringify({ name: "E2E Ambassador" }),
    });

    const { data: enr, error: enrErr } = await admin
      .from("role_enrollments")
      .insert({
        role: "ambassador",
        email: emailAmb,
        token_hash: createHash("sha256").update(enrollmentToken, "utf8").digest("hex"),
      })
      .select("id")
      .single();
    if (enrErr) throw new Error(`enrollment insert: ${enrErr.message}`);
    enrollmentIds.push(enr.id);

    const claim = await fetch(`${APP_URL}/api/provisioning/claim`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: cookieFor(sessionAmb) },
      body: JSON.stringify({ token: enrollmentToken }),
    });
    const claimBody = await json(claim);
    ok(
      "invitation redeems over the real claim endpoint",
      claim.status === 200 && claimBody.ok === true,
      `status ${claim.status} ${JSON.stringify(claimBody).slice(0, 120)}`,
    );
    ok("the claim grants the ambassador role", claimBody.role === "ambassador", JSON.stringify(claimBody));

    // Claiming must leave the account ready to share BOTH links immediately.
    const { data: codes } = await admin
      .from("referral_codes")
      .select("code, kind, active")
      .eq("user_id", userAmb.id);
    const promo = (codes ?? []).find((c) => c.kind === "promo" && c.active);
    ok(
      "the new Ambassador gets a standard and a promotional code",
      (codes ?? []).length === 2 && !!promo,
      JSON.stringify(codes),
    );
    promoToken = promo?.code ?? "";
    console.log(`  (fixture promo code: ${promoToken || "MISSING"})`);
  }

  // ---------- E2E: public pages & middleware ----------
  console.log("[E2E] Public pages & middleware");
  {
    for (const p of ["/", "/breeds", `/join?ref=${promoToken}`, "/login", "/signup"]) {
      const r = await fetch(APP_URL + p, { redirect: "manual" });
      ok(`GET ${p} -> 2xx/3xx`, r.status < 400, `status ${r.status}`);
    }
    const r = await fetch(APP_URL + "/app/feed", { redirect: "manual" });
    ok(
      "GET /app/feed (anon) redirects to /login",
      r.status === 307 && /\/login/.test(r.headers.get("location") || ""),
      `status ${r.status}, loc ${r.headers.get("location")}`,
    );
  }

  // ---------- E2E: public API ----------
  console.log("[E2E] Public referral resolver");
  {
    const r = await fetch(`${APP_URL}/api/referral/resolve?ref=${encodeURIComponent(promoToken)}`);
    const body = await json(r);
    ok(
      "GET /api/referral/resolve?ref=<promo> -> found promo",
      r.status === 200 && body.found === true && body.kind === "promo",
      JSON.stringify(body).slice(0, 120),
    );
    const r2 = await fetch(`${APP_URL}/api/referral/resolve?ref=does-not-exist`);
    const b2 = await json(r2);
    ok("GET /api/referral/resolve (unknown) -> found:false", b2.found === false, JSON.stringify(b2).slice(0, 80));
  }

  // ---------- E2E: auth-gate on protected API ----------
  console.log("[E2E] Protected API rejects anonymous callers");
  {
    const r = await fetch(`${APP_URL}/api/auth/entitlements`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userId: "00000000-0000-0000-0000-000000000000", email: "anon@example.com" }),
    });
    ok("POST /api/auth/entitlements (anon) -> 401", r.status === 401, `status ${r.status}`);
  }

  // ---------- E2E: mobile clients authenticate with a Bearer token ----------
  // The website sends a session cookie; all four mobile apps send
  // `Authorization: Bearer <access_token>` and have no cookie. When middleware
  // validated cookies only, every API call from every app was rejected with a
  // bare 401 before the handler could run.
  console.log("[E2E] Bearer-token API access (mobile apps)");
  const emailM = `e2e-m-${uid()}@breedhub.test`;
  const pwdM = "E2e-bearer-2026!Pass";
  const userM = await createUser(emailM, pwdM);
  const sessionM = await signIn(emailM, pwdM);
  {
    const bad = await fetch(`${APP_URL}/api/auth/entitlements`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: "Bearer not-a-real-token" },
      body: JSON.stringify({}),
    });
    ok("POST /api/auth/entitlements (invalid Bearer) -> 401", bad.status === 401, `status ${bad.status}`);

    const good = await fetch(`${APP_URL}/api/auth/entitlements`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${sessionM.access_token}` },
      body: JSON.stringify({ name: "Bearer Probe" }),
    });
    const body = await json(good);
    ok(
      "POST /api/auth/entitlements (valid Bearer) -> ok",
      good.status === 200 && body.ok === true,
      `status ${good.status} ${JSON.stringify(body).slice(0, 120)}`,
    );

    const { data: profM } = await admin.from("profiles").select("id").eq("id", userM.id).maybeSingle();
    ok("the Bearer call initialised the shared profile", !!profM);

    // An invitation must be redeemable with a Bearer token for the same reason.
    const claimNoToken = await fetch(`${APP_URL}/api/provisioning/claim`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${sessionM.access_token}` },
      body: JSON.stringify({}),
    });
    ok(
      "POST /api/provisioning/claim (Bearer, no code) reaches the handler",
      claimNoToken.status === 400,
      `status ${claimNoToken.status} (401 would mean the token never got past middleware)`,
    );
  }

  // ---------- E2E: users & onboarding ----------
  console.log("[E2E] Signup / entitlement / referral promo");
  const emailA = `e2e-a-${uid()}@breedhub.test`;
  const emailB = `e2e-b-${uid()}@breedhub.test`;
  const pwd = "E2e-test-2026!Pass";
  const userA = await createUser(emailA, pwd);
  const userB = await createUser(emailB, pwd);
  const sessionA = await signIn(emailA, pwd);
  const sessionB = await signIn(emailB, pwd);

  {
    const r = await fetch(`${APP_URL}/api/auth/entitlements`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: cookieFor(sessionA) },
      body: JSON.stringify({ referralToken: promoToken }),
    });
    const body = await json(r);
    ok("POST /api/auth/entitlements (authed) -> ok", r.status === 200 && body.ok === true, JSON.stringify(body).slice(0, 100));
    ok("referral attribute kind == promo", body.referral && body.referral.kind === "promo", JSON.stringify(body.referral).slice(0, 100));

    const { data: ent } = await admin.from("user_entitlements").select("*").eq("user_id", userA.id).single();
    ok("promo entitlement written (promotional_until != null)", !!ent?.promotional_until);

    const { data: attr } = await admin.from("referrals").select("code, kind").eq("referred_user_id", userA.id).maybeSingle();
    ok(
      "referral attribution recorded in referrals",
      !!attr && attr.kind === "promo" && attr.code === promoToken,
      JSON.stringify(attr),
    );

    const { data: profile } = await admin.from("profiles").select("role, onboarded").eq("id", userA.id).single();
    ok("profile created by entitlement route", !!profile);

    // ---------- SECURITY: only privileged accounts may hold a promo code ----------
    // A promo code hands out a real free month, so an ordinary Buyer must not be
    // able to obtain one — otherwise anyone could publish `?ref=<handle>-FREE1M`
    // and grant unlimited paid entitlements.
    const { error: mintErr } = await admin
      .from("referral_codes")
      .insert({ user_id: userA.id, code: `E2EBUYER${Date.now().toString(36).toUpperCase()}-FREE1M`, kind: "promo" });
    ok(
      "a non-privileged account cannot be minted a promo code",
      !!mintErr,
      mintErr ? undefined : "a buyer was issued a free-month promo code!",
    );

    // And a promo code must stop working the moment its owner loses the role,
    // even though the row still exists and is still marked active.
    await admin
      .from("user_roles")
      .update({ revoked_at: new Date().toISOString() })
      .eq("user_id", userAmb.id)
      .eq("role", "ambassador");
    const revoked = await fetch(`${APP_URL}/api/auth/entitlements`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: cookieFor(sessionB) },
      body: JSON.stringify({ referralToken: promoToken }),
    });
    const revokedBody = await json(revoked);
    ok(
      "a promo code stops granting free months once its owner is no longer privileged",
      !(revokedBody.referral && revokedBody.referral.kind === "promo"),
      JSON.stringify(revokedBody.referral).slice(0, 120),
    );
    const { data: entB } = await admin.from("user_entitlements").select("promotional_until").eq("user_id", userB.id).maybeSingle();
    ok("...and no promotional entitlement was written", !entB?.promotional_until, JSON.stringify(entB));
    await admin
      .from("user_roles")
      .update({ revoked_at: null })
      .eq("user_id", userAmb.id)
      .eq("role", "ambassador");
  }

  {
    // Recipient profile is created during real signup (entitlements POST) too.
    const rB = await fetch(`${APP_URL}/api/auth/entitlements`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: cookieFor(sessionB) },
      body: JSON.stringify({ userId: userB.id, email: emailB }),
    });
    ok("recipient profile initialized (entitlements)", rB.status === 200, `status ${rB.status}`);
  }

  // ---------- E2E: duplicate display names ----------
  // `profiles.handle` is UNIQUE and derived from the display name, so two
  // members who pick the same name collide. Treating that collision as "profile
  // already exists" left the second account with NO profile row, which broke
  // onboarding and made every provisioning path fail with `profile_missing`.
  console.log("[E2E] Duplicate display names still get working profiles");
  const dupeName = `Probe Dupe ${uid()}`;
  const dupes = [];
  {
    for (let i = 0; i < 2; i += 1) {
      const dEmail = `e2e-dupe${i}-${uid()}@breedhub.test`;
      const dPwd = "E2e-dupe-2026!Pass";
      const dUser = await createUser(dEmail, dPwd);
      const dSession = await signIn(dEmail, dPwd);
      dupes.push(dUser);
      const res = await fetch(`${APP_URL}/api/auth/entitlements`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: cookieFor(dSession) },
        body: JSON.stringify({ name: dupeName }),
      });
      ok(`duplicate-name account ${i + 1} initialises -> 200`, res.status === 200, `status ${res.status}`);
      const { data: row } = await admin.from("profiles").select("id, handle").eq("id", dUser.id).maybeSingle();
      ok(`duplicate-name account ${i + 1} has a profile`, !!row, JSON.stringify(row));
    }
    const { data: rows } = await admin.from("profiles").select("handle").in("id", dupes.map((u) => u.id));
    const handles = (rows ?? []).map((r) => r.handle);
    ok("colliding handles are disambiguated, not dropped", handles.length === 2 && new Set(handles).size === 2, JSON.stringify(handles));
  }

  // ---------- E2E: authenticated API flows ----------
  console.log("[E2E] Authenticated API flows");
  const cookieA = cookieFor(sessionA);
  {
    // uploads/policy — happy + negative
    const r1 = await fetch(`${APP_URL}/api/uploads/policy`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: cookieA },
      body: JSON.stringify({ bucket: "dog-media", filename: "hero.png", contentType: "image/png" }),
    });
    const b1 = await json(r1);
    ok("uploads/policy (dog-media/png) -> signedUrl", r1.status === 200 && !!b1.signedUrl && !!b1.token, JSON.stringify(b1).slice(0, 100));

    const r2 = await fetch(`${APP_URL}/api/uploads/policy`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: cookieA },
      body: JSON.stringify({ bucket: "not-a-bucket", filename: "x.png", contentType: "image/png" }),
    });
    ok("uploads/policy (bad bucket) -> 400", r2.status === 400, `status ${r2.status}`);

    const r3 = await fetch(`${APP_URL}/api/uploads/policy`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: cookieA },
      body: JSON.stringify({ bucket: "dog-media", filename: "x.html", contentType: "text/html" }),
    });
    ok("uploads/policy (bad content-type) -> 400", r3.status === 400, `status ${r3.status}`);

    const r4 = await fetch(`${APP_URL}/api/uploads/policy`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ bucket: "dog-media", filename: "x.png", contentType: "image/png" }),
      redirect: "manual",
    });
    ok("uploads/policy (no auth) -> not 200", r4.status !== 200, `status ${r4.status}`);
  }

  {
    // messages — send between two real users
    const r = await fetch(`${APP_URL}/api/messages`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: cookieA },
      body: JSON.stringify({ recipientId: userB.id, text: "E2E hello from buyer A" }),
    });
    const b = await json(r);
    ok("messages POST -> conversationId", r.status === 200 && !!b.conversationId, JSON.stringify(b).slice(0, 100));

    const { data: convs } = await admin
      .from("conversation_participants")
      .select("conversation_id")
      .eq("user_id", userB.id)
      .limit(50);
    ok("recipient is a participant of the conversation", (convs ?? []).some((c) => c.conversation_id === b.conversationId));

    const selfR = await fetch(`${APP_URL}/api/messages`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: cookieA },
      body: JSON.stringify({ recipientId: userA.id, text: "self message" }),
    });
    ok("messages POST (self) -> 400", selfR.status === 400, `status ${selfR.status}`);
  }

  // ---------- E2E: Stripe checkout (live session, no charge) ----------
  console.log("[E2E] Stripe checkout session");
  {
    const r = await fetch(`${APP_URL}/api/stripe/checkout`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: cookieA },
      body: JSON.stringify({ interval: "month" }),
    });
    const b = await json(r);
    ok(
      "checkout -> checkout.stripe.com URL",
      r.status === 200 && b.url && b.url.startsWith("https://checkout.stripe.com"),
      `status ${r.status}, url ${String(b.url).slice(0, 40)}`,
    );
  }

  // ---------- SECURITY: RLS attempts ----------
  console.log("[SECURITY] RLS / privilege attempts (must be rejected)");
  {
    // Public profile columns are readable without a session — signed-out
    // visitors browse breeder storefronts, and PostgREST FK embeds such as
    // `author:profiles!posts_author_id_fkey(display_name)` need the table.
    const anon = createClient(SUPABASE_URL, ANON);
    const publicRead = await anon.from("profiles").select("id, handle, display_name, role").limit(10);
    ok("anon can read public profile columns", !publicRead.error, publicRead.error?.message);

    // The private columns must NOT be readable. `profiles` used to be readable
    // with `using (true)`, so any holder of the anon key could fetch every
    // member's email address with a single request. 20260914000005 revokes the
    // sensitive columns at the PostgreSQL privilege level, which is the only
    // lever that works — RLS filters rows, not columns.
    for (const column of ["email", "banned", "suspended_until"]) {
      const leak = await anon.from("profiles").select(column).limit(1);
      ok(
        `anon CANNOT read profiles.${column}`,
        !!leak.error,
        leak.error ? undefined : "the column was readable!",
      );
    }

    const buyerA = createClient(SUPABASE_URL, ANON);
    await buyerA.auth.setSession(sessionA);

    // Cross-user update must be rejected by RLS
    const evilUpdate = await buyerA
      .from("profiles")
      .update({ role: "admin", banned: false })
      .eq("id", userB.id)
      .select("id");
    ok("buyer A cannot escalate user B's role via REST", (evilUpdate.data ?? []).length === 0, JSON.stringify(evilUpdate.data));

    // Subscriptions must not leak across users
    const subs = await buyerA.from("subscriptions").select("user_id").neq("user_id", userA.id).limit(100);
    ok("buyer A cannot read other users' subscriptions", (subs.data ?? []).length === 0, JSON.stringify(subs.data));

    // user_roles must be restricted (no role-enumeration of other users)
    const roles = await buyerA.from("user_roles").select("user_id, role").neq("user_id", userA.id).limit(100);
    ok("buyer A cannot enumerate other users' roles", (roles.data ?? []).length === 0, JSON.stringify(roles.data));

    // Storage: buyer A must not list another bucket's objects they do not own
    const listOther = await buyerA.storage.from("verification-docs").list(userB.id);
    ok("buyer A cannot list user B's verification docs", (listOther.error || listOther.data?.length === 0) !== false, listOther.error?.message);
  }

  // ---------- SECURITY: Stripe webhook signature ----------
  console.log("[SECURITY] Stripe webhook signature");
  {
    const r = await fetch(`${APP_URL}/api/stripe/webhook`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "stripe-signature": "t=0,v1=deadbeef" },
      body: JSON.stringify({ id: "evt_test" }),
    });
    ok("webhook with invalid signature is rejected", r.status >= 400, `status ${r.status}`);
  }

  // ---------- SUMMARY ----------
  console.log(`\n${passed} passed, ${failed} failed.`);
  if (failures.length) {
    console.log("\nFailures:");
    for (const f of failures) console.log(`  - ${f}`);
  }

  // ---------- CLEANUP ----------
  console.log("\n[cleanup] removing test users…");
  for (const id of enrollmentIds) {
    await admin.from("role_enrollments").delete().eq("id", id);
  }
  for (const u of [userA, userB, userM, userAmb, ...dupes]) {
    try {
      await admin.auth.admin.deleteUser(u.id);
      console.log(`  removed ${u.email}`);
    } catch (e) {
      console.log(`  could not remove ${u.email}: ${e.message}`);
    }
  }

  process.exit(failed ? 1 : 0);
}

main().catch((e) => {
  console.error("Fatal:", e);
  process.exit(2);
});