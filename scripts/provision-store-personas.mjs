#!/usr/bin/env node
/**
 * Seeded-session persona harness for the ILWIR STORE.
 *
 *   npm run provision:store-personas            # seed users + tiers + roles
 *   npm run provision:store-personas -- --seed-cart   # + a deterministic cart
 *
 * Deterministically provisions the five store personas so automated runs can
 * exercise store → cart → checkout math WITHOUT anyone typing a password into
 * a login form. It mirrors the proven patterns in provision-e2e-accounts.mjs
 * (service-role admin client, create-or-reuse by email, printed credentials)
 * and adds the two things store testing needs that the seven-tabs provisioner
 * lacks: Pro/Elite membership tiers and a seeded cart.
 *
 *   guest  → no seeding at all (absence of a session IS the guest persona)
 *   user   → signed-in, free tier, no admin role
 *   pro    → active `pro`   membership row  (checkout −5%)
 *   elite  → active `elite` membership row  (checkout −10% + free shipping)
 *   admin  → user_roles.role = 'admin'
 *
 * Required env (server-side only — NEVER commit these):
 *   SUPABASE_URL              (or VITE_SUPABASE_URL)
 *   SUPABASE_SERVICE_ROLE_KEY (admin key — never expose to the browser)
 *
 * Optional overrides (defaults shown):
 *   STORE_USER_EMAIL   store-user@ilwirsports.app     STORE_USER_PASSWORD
 *   STORE_PRO_EMAIL    store-pro@ilwirsports.app      STORE_PRO_PASSWORD
 *   STORE_ELITE_EMAIL  store-elite@ilwirsports.app    STORE_ELITE_PASSWORD
 *   STORE_ADMIN_EMAIL  store-admin@ilwirsports.app    STORE_ADMIN_PASSWORD
 *   passwords auto-generate (and print once) when unset.
 *
 * Output: a manifest at .qa/store-personas.json (git-ignored) listing
 *   { persona, user_id, email, tier, role } — NO passwords in the file.
 *
 * SAFETY: this writes to whatever Supabase project the env points at. Point it
 * at a preview/branch DB, not production, unless you intend to create these
 * accounts in prod. It only ever touches its own qa personas (fixed emails).
 */
import { createClient } from "@supabase/supabase-js";
import { randomBytes } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";

const url = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !serviceKey) {
  console.error("ERROR: SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required.");
  console.error("Get the service role key from Lovable Cloud → Project Settings → API.");
  process.exit(2);
}

const SEED_CART = process.argv.includes("--seed-cart") || process.env.SEED_CART === "1";
const CART_QTY = 2;

function genPassword() {
  return `Store!${randomBytes(18).toString("base64url")}`;
}

/** member_pct mirrors store-pricing.ts / orders_recompute_totals: elite 10, pro 5, else 0. */
function memberPct(tier) {
  if (tier === "elite") return 10;
  if (tier === "pro") return 5;
  return 0;
}

const personas = [
  {
    key: "user",
    label: "STORE_USER",
    email: process.env.STORE_USER_EMAIL || "store-user@ilwirsports.app",
    password: process.env.STORE_USER_PASSWORD || genPassword(),
    tier: "free",
    admin: false,
  },
  {
    key: "pro",
    label: "STORE_PRO",
    email: process.env.STORE_PRO_EMAIL || "store-pro@ilwirsports.app",
    password: process.env.STORE_PRO_PASSWORD || genPassword(),
    tier: "pro",
    admin: false,
  },
  {
    key: "elite",
    label: "STORE_ELITE",
    email: process.env.STORE_ELITE_EMAIL || "store-elite@ilwirsports.app",
    password: process.env.STORE_ELITE_PASSWORD || genPassword(),
    tier: "elite",
    admin: false,
  },
  {
    key: "admin",
    label: "STORE_ADMIN",
    email: process.env.STORE_ADMIN_EMAIL || "store-admin@ilwirsports.app",
    password: process.env.STORE_ADMIN_PASSWORD || genPassword(),
    tier: "free",
    admin: true,
  },
];

const admin = createClient(url, serviceKey, { auth: { persistSession: false } });

async function findUserByEmail(email) {
  for (let page = 1; page <= 25; page++) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 200 });
    if (error) throw new Error(`listUsers failed: ${error.message}`);
    const hit = data.users.find((u) => (u.email || "").toLowerCase() === email.toLowerCase());
    if (hit) return hit.id;
    if (data.users.length < 200) break;
  }
  return null;
}

async function ensureUser(p) {
  let userId = await findUserByEmail(p.email);
  if (!userId) {
    const { data, error } = await admin.auth.admin.createUser({
      email: p.email,
      password: p.password,
      email_confirm: true,
      user_metadata: { qa: true, store_persona: p.key },
    });
    if (error) throw new Error(`[${p.label}] createUser failed: ${error.message}`);
    userId = data.user.id;
    console.log(`  ✓ created ${p.label} (${p.email})`);
  } else {
    const { error } = await admin.auth.admin.updateUserById(userId, {
      password: p.password,
      email_confirm: true,
    });
    if (error) throw new Error(`[${p.label}] updateUser failed: ${error.message}`);
    console.log(`  ✓ reused ${p.label} (${p.email}) and reset password`);
  }

  // profiles row (best-effort; skip if table/column absent).
  const { error: pErr } = await admin
    .from("profiles")
    .upsert({ user_id: userId, display_name: p.email.split("@")[0] }, { onConflict: "user_id" });
  if (pErr && !/relation .* does not exist|column .* does not exist/i.test(pErr.message)) {
    console.warn(`  ! profiles upsert skipped for ${p.label}: ${pErr.message}`);
  }
  return userId;
}

async function ensureRole(userId, p) {
  if (p.admin) {
    const { error } = await admin
      .from("user_roles")
      .upsert({ user_id: userId, role: "admin" }, { onConflict: "user_id,role" });
    if (error) throw new Error(`[${p.label}] grant admin failed: ${error.message}`);
    console.log(`  ✓ granted role=admin to ${p.label}`);
  } else {
    const { error } = await admin
      .from("user_roles")
      .delete()
      .eq("user_id", userId)
      .eq("role", "admin");
    if (error) console.warn(`  ! could not strip admin from ${p.label}: ${error.message}`);
  }
}

async function ensureMembership(userId, p) {
  // Wipe this qa user's membership history so the effective tier is deterministic,
  // then insert exactly one active row for the target tier (free = none).
  const { error: delErr } = await admin.from("memberships").delete().eq("user_id", userId);
  if (delErr && !/relation .* does not exist/i.test(delErr.message)) {
    console.warn(`  ! clear memberships for ${p.label}: ${delErr.message}`);
  }
  if (p.tier === "free") {
    console.log(`  ✓ ${p.label} left on free tier (no membership row)`);
    return;
  }
  const now = Date.now();
  const period_start = new Date(now - 30 * 24 * 3600 * 1000).toISOString();
  const period_end = new Date(now + 365 * 24 * 3600 * 1000).toISOString();
  const { error } = await admin.from("memberships").insert({
    user_id: userId,
    tier: p.tier,
    status: "active",
    period_start,
    period_end,
  });
  if (error) throw new Error(`[${p.label}] insert ${p.tier} membership failed: ${error.message}`);
  console.log(`  ✓ ${p.label} → active ${p.tier} membership`);
}

let cachedVariant = null;
async function pickSeedVariant() {
  if (cachedVariant !== null) return cachedVariant;
  // Prefer a positively-priced variant; power-ups reproduce the reported
  // RM29 → RM27.55 (pro) case exactly, but any real variant is fine.
  const { data, error } = await admin
    .from("product_variants")
    .select("id, price_cents")
    .gt("price_cents", 0)
    .order("price_cents", { ascending: true })
    .limit(1);
  if (error) {
    console.warn(`  ! cart seed skipped — variant lookup failed: ${error.message}`);
    cachedVariant = undefined;
    return undefined;
  }
  cachedVariant = data?.[0] ?? undefined;
  if (!cachedVariant) console.warn("  ! cart seed skipped — no priced product_variants found");
  return cachedVariant;
}

async function seedCart(userId, p) {
  const variant = await pickSeedVariant();
  if (!variant) return null;
  // One cart per user; replace its lines deterministically.
  let cartId = null;
  const { data: existing } = await admin
    .from("carts")
    .select("id")
    .eq("user_id", userId)
    .limit(1)
    .maybeSingle();
  if (existing?.id) {
    cartId = existing.id;
    await admin.from("cart_items").delete().eq("cart_id", cartId);
    await admin
      .from("carts")
      .update({ last_activity_at: new Date().toISOString() })
      .eq("id", cartId);
  } else {
    const { data, error } = await admin
      .from("carts")
      .insert({ user_id: userId })
      .select("id")
      .single();
    if (error) {
      console.warn(`  ! cart seed skipped for ${p.label}: ${error.message}`);
      return null;
    }
    cartId = data.id;
  }
  const { error: itemErr } = await admin
    .from("cart_items")
    .insert({ cart_id: cartId, variant_id: variant.id, quantity: CART_QTY });
  if (itemErr) {
    console.warn(`  ! cart_items insert failed for ${p.label}: ${itemErr.message}`);
    return null;
  }
  const subtotal = variant.price_cents * CART_QTY;
  const pct = memberPct(p.tier);
  const memberSaved = Math.round(subtotal * (pct / 100));
  const expectedTotal = subtotal - memberSaved;
  console.log(
    `  ✓ ${p.label} cart: ${CART_QTY}× variant ${variant.id.slice(0, 8)} ` +
      `→ subtotal ${(subtotal / 100).toFixed(2)}, ${p.tier} −${pct}% ` +
      `= total ${(expectedTotal / 100).toFixed(2)}`,
  );
  return { cart_id: cartId, variant_id: variant.id, quantity: CART_QTY, subtotal_cents: subtotal, member_saved_cents: memberSaved, expected_total_cents: expectedTotal };
}

async function main() {
  console.log("\nProvisioning STORE personas…");
  const manifest = [
    { persona: "guest", user_id: null, email: null, tier: "guest", role: null, note: "no seeding — absence of a session is the guest persona" },
  ];
  for (const p of personas) {
    const userId = await ensureUser(p);
    await ensureRole(userId, p);
    await ensureMembership(userId, p);
    let cart = null;
    if (SEED_CART) cart = await seedCart(userId, p);
    manifest.push({
      persona: p.key,
      user_id: userId,
      email: p.email,
      tier: p.tier,
      role: p.admin ? "admin" : "user",
      ...(cart ? { seeded_cart: cart } : {}),
    });
  }

  mkdirSync(".qa", { recursive: true });
  writeFileSync(".qa/store-personas.json", JSON.stringify(manifest, null, 2));
  console.log("\n  ✓ wrote .qa/store-personas.json (git-ignored)");

  // Sourceable env file so the Phase-2 runner picks up creds without any manual
  // copy-paste. Lives in .qa/ (git-ignored) — the ONLY place passwords are
  // persisted. `set -a; . ./.qa/store-personas.env; set +a` before the runner.
  const envLines = personas.flatMap((p) => [
    `export ${p.label}_EMAIL='${p.email}'`,
    `export ${p.label}_PASSWORD='${p.password}'`,
  ]);
  writeFileSync(".qa/store-personas.env", envLines.join("\n") + "\n");
  console.log("  ✓ wrote .qa/store-personas.env (git-ignored, source before the runner)");

  console.log("\n────────────────────────────────────────────────");
  console.log(" Credentials (export to drive programmatic sign-in):");
  console.log("────────────────────────────────────────────────");
  for (const p of personas) {
    console.log(`export ${p.label}_EMAIL='${p.email}'`);
    console.log(`export ${p.label}_PASSWORD='${p.password}'`);
  }
  console.log("\n guest persona: run signed-out (no credentials).");
  console.log(
    "\n Personas authenticate via the Supabase API (signInWithPassword) or a" +
      "\n minted session — never by typing into the app's login form.",
  );
  console.log("\nNext: point the persona runner at .qa/store-personas.json\n");
}

main().catch((e) => {
  console.error("\nFATAL:", e.message);
  process.exit(1);
});
