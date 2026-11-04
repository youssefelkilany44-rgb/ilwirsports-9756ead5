#!/usr/bin/env node
/**
 * Session 4 — LIVE authenticated persona harness.
 *
 * Creates REAL accounts through the public signup endpoint
 * (mailer_autoconfirm=true, disable_signup=false) and drives REAL
 * authenticated requests against the live Supabase instance.
 *
 * This exists because the mission requires proof with real accounts, not
 * source-only claims. Every persona here is a genuine row in auth.users.
 *
 * Usage:
 *   node scripts/session4-personas.mjs create     # create + persist personas
 *   node scripts/session4-personas.mjs list       # show persisted personas
 *
 * Personas are persisted to .session4-personas.json (gitignored).
 */
import { readFileSync, writeFileSync, existsSync } from "node:fs";

function loadEnv(path = ".env") {
  const out = {};
  for (const line of readFileSync(path, "utf8").split(/\r?\n/)) {
    const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
    if (m) out[m[1]] = m[2].trim().replace(/^["']|["']$/g, "");
  }
  return out;
}

const env = loadEnv();
const BASE = env.SUPABASE_URL;
const KEY = env.SUPABASE_PUBLISHABLE_KEY;
const STORE = ".session4-personas.json";

/** Persona roster — each maps to a real workspace role the mission names. */
export const PERSONAS = [
  { key: "player", email: "s4.player@ilwir.test", role: "player" },
  { key: "alt", email: "s4.alt@ilwir.test", role: "player" }, // negative-test counterparty
  { key: "captain", email: "s4.captain@ilwir.test", role: "captain" },
  { key: "host", email: "s4.host@ilwir.test", role: "host" },
  { key: "organizer", email: "s4.organizer@ilwir.test", role: "organizer" },
];

const PASSWORD = process.env.S4_PERSONA_PASSWORD;
if (!PASSWORD) {
  console.error("Set S4_PERSONA_PASSWORD in the environment (never commit it).");
  process.exit(1);
}

async function signup(email, password) {
  const res = await fetch(`${BASE}/auth/v1/signup`, {
    method: "POST",
    headers: { apikey: KEY, "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  const body = await res.json().catch(() => null);
  if (!res.ok) {
    // Existing account -> sign in instead (idempotent re-runs).
    if (/already registered|already exists|user_already_exists/i.test(JSON.stringify(body))) {
      return signin(email, password);
    }
    throw new Error(`signup ${email} failed: ${res.status} ${JSON.stringify(body)}`);
  }
  return {
    id: body?.user?.id ?? body?.id ?? null,
    access_token: body?.access_token ?? null,
    refresh_token: body?.refresh_token ?? null,
  };
}

async function signin(email, password) {
  const res = await fetch(`${BASE}/auth/v1/token?grant_type=password`, {
    method: "POST",
    headers: { apikey: KEY, "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  const body = await res.json().catch(() => null);
  if (!res.ok) throw new Error(`signin ${email} failed: ${res.status} ${JSON.stringify(body)}`);
  return {
    id: body?.user?.id ?? null,
    access_token: body?.access_token ?? null,
    refresh_token: body?.refresh_token ?? null,
  };
}

/** Authenticated PostgREST request as a given persona. */
export async function asPersona(token, path, opts = {}) {
  const res = await fetch(`${BASE}${path}`, {
    ...opts,
    headers: {
      apikey: KEY,
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      Prefer: opts.prefer ?? "return=representation",
      ...(opts.headers ?? {}),
    },
  });
  let body = null;
  try {
    body = await res.json();
  } catch {
    body = null;
  }
  return { status: res.status, ok: res.ok, code: body?.code ?? null, body };
}

async function createAll() {
  const out = {};
  for (const p of PERSONAS) {
    let auth;
    try {
      auth = await signup(p.email, PASSWORD);
    } catch (e) {
      auth = await signin(p.email, PASSWORD).catch(() => null);
    }
    if (!auth?.access_token) {
      console.error(`✗ ${p.key}: no session`);
      continue;
    }
    out[p.key] = {
      ...p,
      user_id: auth.id,
      access_token: auth.access_token,
      refresh_token: auth.refresh_token,
      password: PASSWORD,
    };
    console.log(`✓ ${p.key.padEnd(10)} ${p.email}  uid=${auth.id}`);
  }
  writeFileSync(STORE, JSON.stringify(out, null, 2));
  console.log(`\npersisted -> ${STORE} (${Object.keys(out).length} personas)`);
  return out;
}

export function loadPersonas() {
  if (!existsSync(STORE)) return {};
  return JSON.parse(readFileSync(STORE, "utf8"));
}

const cmd = process.argv[2] ?? "create";
if (cmd === "create") {
  await createAll();
} else if (cmd === "list") {
  const p = loadPersonas();
  for (const [k, v] of Object.entries(p)) console.log(`${k.padEnd(10)} ${v.user_id}  ${v.email}`);
  if (!Object.keys(p).length) console.log("(none — run: node scripts/session4-personas.mjs create)");
}
