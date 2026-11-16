#!/usr/bin/env node
/**
 * Money-pillar proof fixtures (idempotent).
 *
 * Seeds the minimal data the B1–B6 Gatekeeper proofs need:
 *   B1/B2: a paid league entry + matching `orders` row (refund-engine input)
 *   B3:    one community-organizer league (organizer_user_id NOT NULL)
 *   B4:    a paid tournament starting <48h from now + a captain registration
 *   B6:    `feature_flags.third_party_comps_visible` flipped ON
 *
 * Requires SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY (server-only).
 * Re-running is safe; rows are upserted on stable seed slugs.
 */
import { createClient } from "@supabase/supabase-js";

const URL = process.env.SUPABASE_URL;
const KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!URL || !KEY) {
  console.error("[proofs] SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY required");
  process.exit(1);
}
const admin = createClient(URL, KEY, { auth: { persistSession: false } });

const SEED_TAG = "money-pillar-proof";
const CAPTAIN_EMAIL = "ilwir-e2e-money-captain@ilwir.test";
const PASSWORD = process.env.ILWIR_E2E_FIXTURE_PASSWORD;
if (!PASSWORD || PASSWORD.length < 16) {
  console.error("Set ILWIR_E2E_FIXTURE_PASSWORD (16+ chars) before seeding fixtures.");
  process.exit(1);
}

async function ensureUser(email) {
  const { data: list } = await admin.auth.admin.listUsers({ perPage: 200 });
  const existing = list?.users?.find((u) => u.email === email);
  if (existing) return existing;
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password: PASSWORD,
    email_confirm: true,
    user_metadata: { fixture: SEED_TAG },
  });
  if (error) throw error;
  return data.user;
}

async function flipFlag() {
  const { error } = await admin
    .from("feature_flags")
    .upsert(
      { key: "third_party_comps_visible", enabled: true, updated_at: new Date().toISOString() },
      { onConflict: "key" },
    );
  if (error) console.warn("[proofs] flag upsert:", error.message);
  else console.log("[proofs] flag third_party_comps_visible = ON");
}

async function seedCommunityLeague(captainId) {
  const slug = `proof-community-league-${SEED_TAG}`;
  const { data: existing } = await admin
    .from("leagues")
    .select("id")
    .eq("slug", slug)
    .maybeSingle();
  if (existing) return existing.id;
  const { data, error } = await admin
    .from("leagues")
    .insert({
      slug,
      name: "Proof Community League",
      sport: "football",
      organizer_user_id: captainId,
      status: "open",
      entry_fee_cents: 0,
      currency: "MYR",
    })
    .select("id")
    .single();
  if (error) throw new Error(`league: ${error.message}`);
  console.log("[proofs] community league:", data.id);
  return data.id;
}

async function seedPaidOrder(userId) {
  const ref = `proof-order-${SEED_TAG}`;
  const { data: existing } = await admin
    .from("orders")
    .select("id")
    .eq("external_reference", ref)
    .maybeSingle();
  if (existing) return existing.id;
  const { data, error } = await admin
    .from("orders")
    .insert({
      user_id: userId,
      external_reference: ref,
      amount_cents: 5000,
      currency: "MYR",
      status: "paid",
      provider: "manual",
    })
    .select("id")
    .single();
  if (error) throw new Error(`order: ${error.message}`);
  console.log("[proofs] paid order:", data.id);
  return data.id;
}

async function seedPaidTournament(captainId) {
  const slug = `proof-paid-tournament-${SEED_TAG}`;
  const startsAt = new Date(Date.now() + 36 * 60 * 60 * 1000).toISOString(); // 36h → inside 48h gate
  const { data: existing } = await admin
    .from("tournaments")
    .select("id")
    .eq("slug", slug)
    .maybeSingle();
  let tournamentId = existing?.id;
  if (!tournamentId) {
    const { data, error } = await admin
      .from("tournaments")
      .insert({
        slug,
        name: "Proof Paid Tournament (48h gate)",
        sport: "football",
        organizer_user_id: captainId,
        fee_cents: 5000,
        currency: "MYR",
        status: "open",
        starts_at: startsAt,
      })
      .select("id")
      .single();
    if (error) throw new Error(`tournament: ${error.message}`);
    tournamentId = data.id;
    console.log("[proofs] paid tournament:", tournamentId);
  }
  // Captain registration so the cancel button renders
  const { data: reg } = await admin
    .from("tournament_registrations")
    .select("id")
    .eq("tournament_id", tournamentId)
    .eq("user_id", captainId)
    .maybeSingle();
  if (!reg) {
    const { error } = await admin.from("tournament_registrations").insert({
      tournament_id: tournamentId,
      user_id: captainId,
      status: "confirmed",
      role: "captain",
    });
    if (error) console.warn("[proofs] registration:", error.message);
    else console.log("[proofs] captain registration created");
  }
  return tournamentId;
}

(async () => {
  const captain = await ensureUser(CAPTAIN_EMAIL);
  console.log("[proofs] captain:", captain.id);
  await flipFlag();
  await seedCommunityLeague(captain.id);
  await seedPaidOrder(captain.id);
  await seedPaidTournament(captain.id);
  console.log("[proofs] done");
})().catch((e) => {
  console.error("[proofs] FAILED:", e);
  process.exit(1);
});
