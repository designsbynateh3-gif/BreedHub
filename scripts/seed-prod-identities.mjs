#!/usr/bin/env node
/**
 * Seed production identities for BreedHub.
 *
 * Creates the admin (Nate) and ambassador (Juvie) auth users if missing and
 * grants their permanent roles via user_entitlements. Also bootstraps referral
 * codes for the ambassador so promo links work immediately.
 *
 * Runs against the HOSTED Supabase project using the service role (supabase
 * init/local CLI is NOT required and this project is not linked to the CLI).
 *
 * Usage:
 *   node scripts/seed-prod-identities.mjs
 */
import { readFileSync, existsSync } from "node:fs";
import { createHash, randomBytes } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const envPath = path.join(__dirname, "..", "apps", "web", ".env.local");

function loadEnv(file) {
  if (!existsSync(file)) return {};
  const out = {};
  for (const line of readFileSync(file, "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && !line.trim().startsWith("#")) out[m[1]] = m[2].trim();
  }
  return out;
}

const env = loadEnv(envPath);
const url = env.SUPABASE_URL || env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !serviceKey) {
  console.error("Missing SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY in apps/web/.env.local");
  process.exit(1);
}

const adminEmail = (env.ADMIN_SEED_EMAIL || "").toLowerCase();
const ambassadorEmail = (env.AMBASSADOR_SEED_EMAIL || "").toLowerCase();
if (!adminEmail || !ambassadorEmail) {
  console.error("ADMIN_SEED_EMAIL and AMBASSADOR_SEED_EMAIL must be set.");
  process.exit(1);
}

const admin = createClient(url, serviceKey, {
  auth: { autoRefreshToken: false, persistSession: false },
});

function slugify(t) {
  return t.toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)+/g, "");
}
function normalizeCode(t) {
  return t.toUpperCase().replace(/[^A-Z0-9_-]/g, "");
}
function handleFor(email, role) {
  return (role === "admin" ? "nate" : "juvie") + (email.includes("@") ? "" : "");
}

async function ensureUser(email, name, handle) {
  let { data: existing } = await admin.auth.admin.listUsers({ page: 1, perPage: 1000 });
  const found = existing?.users?.find((u) => u.email?.toLowerCase() === email);
  let userId = found?.id;
  if (!found) {
    const { data, error } = await admin.auth.admin.createUser({
      email,
      email_confirm: true,
      user_metadata: { display_name: name },
    });
    if (error) {
      // May exist under a federated identity — look it up by identity.
      const { data: ids } = await admin.auth.admin.listUsers({ page: 1, perPage: 1000 });
      const byId = ids?.users?.find((u) => u.email?.toLowerCase() === email);
      if (!byId) {
        console.error(`Could not ensure user ${email}:`, error.message);
        return null;
      }
      userId = byId.id;
    } else {
      userId = data.user.id;
      console.log(`Created auth user ${email} -> ${userId}`);
    }
  } else {
    userId = found.id;
  }

  await admin.from("profiles").upsert(
    {
      id: userId,
      email,
      display_name: name,
      handle,
      role: "buyer",
      onboarded: true,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "id" },
  );
  return userId;
}

const adminUserId = await ensureUser(adminEmail, "Nate (Admin)", "nate");
const ambUserId = await ensureUser(ambassadorEmail, "Juvie (Ambassador)", "juvie");

/**
 * BOOTSTRAP ONLY — the very first administrator.
 *
 * Creating an enrollment requires admin access, so the first admin cannot be
 * created by an enrollment. Every later role grant (including Juvie's
 * Ambassador account) goes through `role_enrollments` and the app's
 * provisioning flow instead of a direct database write.
 */
if (adminUserId) {
  await admin.from("user_entitlements").upsert(
    { user_id: adminUserId, permanent_admin: true, permanent_breeder: true },
    { onConflict: "user_id" },
  );
  await admin.from("profiles").update({ role: "admin" }).eq("id", adminUserId);
  await admin.from("user_roles").upsert(
    { user_id: adminUserId, role: "admin", source: "grant" },
    { onConflict: "user_id,role" },
  );
  console.log(`Admin entitlement granted (bootstrap): ${adminEmail}`);
}

/**
 * Issue an Ambassador invitation for the configured address.
 *
 * The raw token is printed ONCE. Hand it to Juvie (or open the redeem URL on
 * her device); she completes the Ambassador app's dedicated onboarding, which
 * has the backend provision the Ambassador role, permanent complimentary
 * Breeder access, her Ambassador profile, referral codes, and the Stripe
 * Connect record. Re-running this script is safe — it reuses a pending
 * invitation rather than minting a duplicate.
 */
if (ambUserId) {
  const { data: pending } = await admin
    .from("role_enrollments")
    .select("id")
    .ilike("email", ambassadorEmail)
    .eq("role", "ambassador")
    .eq("status", "pending")
    .limit(1);

  if (pending && pending.length > 0) {
    console.log(`Ambassador invitation already pending for ${ambassadorEmail} (id ${pending[0].id}).`);
  } else {
    const { data: claimed } = await admin
      .from("role_enrollments")
      .select("id")
      .ilike("email", ambassadorEmail)
      .eq("role", "ambassador")
      .eq("status", "claimed")
      .limit(1);

    if (claimed && claimed.length > 0) {
      console.log(
        `${ambassadorEmail} has already redeemed an Ambassador invitation — no further action needed.`,
      );
    } else {
      const token = randomBytes(32).toString("base64url");
      const tokenHash = createHash("sha256").update(token, "utf8").digest("hex");
      // Never fall back to a domain the platform does not serve: a redeem link
      // printed against a dead host looks correct and fails for the invitee.
      const siteUrl = (env.NEXT_PUBLIC_APP_URL || "").replace(/\/+$/, "");
      if (!siteUrl) {
        console.warn("NEXT_PUBLIC_APP_URL is not set in apps/web/.env.local — the redeem URL below will be incomplete.");
      }

      const { error } = await admin.from("role_enrollments").insert({
        role: "ambassador",
        email: ambassadorEmail,
        token_hash: tokenHash,
        status: "pending",
        invited_by: adminUserId ?? null,
        expires_at: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(),
        note: "Seeded Ambassador invitation",
      });

      if (error) {
        console.error("Could not create the Ambassador invitation:", error.message);
      } else {
        console.log("\n──────────────────────────────────────────────────────────────");
        console.log("AMBASSADOR INVITATION (shown once — store it safely)");
        console.log(`  email:  ${ambassadorEmail}`);
        console.log(`  token:  ${token}`);
        console.log(`  redeem: ${siteUrl}/onboarding/ambassador?invite=${encodeURIComponent(token)}`);
        console.log("──────────────────────────────────────────────────────────────\n");
      }
    }
  }
}

console.log("Seed complete.");
process.exit(0);