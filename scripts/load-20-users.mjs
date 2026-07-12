#!/usr/bin/env node
/**
 * 20-user concurrency simulation.
 *
 * Stresses signup → onboarding profile → session join (capacity) →
 * chat write, in parallel, against a target Supabase project.
 *
 * Requires:
 *   SUPABASE_URL                 (server URL)
 *   SUPABASE_SERVICE_ROLE_KEY    (admin key — used to provision + cleanup)
 *   SUPABASE_PUBLISHABLE_KEY     (anon key — used by simulated users)
 *
 * Optional:
 *   USERS=20                     (concurrency)
 *   CAPACITY=10                  (session capacity to stress-test waitlist)
 *   KEEP=0                       (1 = leave users behind for inspection)
 *
 * Usage:
 *   node scripts/load-20-users.mjs
 *
 * Exit code: 0 if all critical assertions pass, 1 otherwise.
 */
import { createClient } from "@supabase/supabase-js";
import { randomUUID } from "node:crypto";

const URL = process.env.SUPABASE_URL;
const SERVICE = process.env.SUPABASE_SERVICE_ROLE_KEY;
const PUB = process.env.SUPABASE_PUBLISHABLE_KEY || process.env.SUPABASE_ANON_KEY;
const USERS = Number(process.env.USERS || 20);
const CAPACITY = Number(process.env.CAPACITY || 10);
const KEEP = process.env.KEEP === "1";

if (!URL || !SERVICE || !PUB) {
  console.error("Missing SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY / SUPABASE_PUBLISHABLE_KEY");
  process.exit(2);
}

const admin = createClient(URL, SERVICE, { auth: { persistSession: false } });

const log = (lvl, msg, extra = {}) =>
  console.log(JSON.stringify({ ts: new Date().toISOString(), lvl, msg, ...extra }));

async function provisionUser(i) {
  const email = `load-${Date.now()}-${i}-${randomUUID().slice(0, 6)}@ilwir-loadtest.local`;
  const password = `Test!${randomUUID().slice(0, 10)}`;
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
  });
  if (error) throw new Error(`create ${i}: ${error.message}`);
  const userId = data.user.id;
  // Create profile (best-effort — schema specifics may vary)
  await admin
    .from("profiles")
    .upsert(
      {
        id: userId,
        username: `load_${i}_${userId.slice(0, 6)}`.toLowerCase(),
        display_name: `Load User ${i}`,
        onboarded: true,
      },
      { onConflict: "id" },
    )
    .catch((e) => log("warn", "profile upsert failed", { i, err: e.message }));
  return { i, email, password, userId };
}

async function clientFor(user) {
  const sb = createClient(URL, PUB, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { error } = await sb.auth.signInWithPassword({
    email: user.email,
    password: user.password,
  });
  if (error) throw new Error(`signin ${user.i}: ${error.message}`);
  return sb;
}

async function createSession(hostUserId) {
  const start = new Date(Date.now() + 24 * 3600_000).toISOString();
  const { data, error } = await admin
    .from("sessions")
    .insert({
      host_id: hostUserId,
      title: `Load test ${Date.now()}`,
      start_at: start,
      capacity: CAPACITY,
      visibility: "public",
      access: "public",
    })
    .select("id")
    .single();
  if (error) throw new Error(`session insert: ${error.message}`);
  return data.id;
}

async function main() {
  log("info", "provisioning users", { USERS, CAPACITY });
  const users = await Promise.all(Array.from({ length: USERS }, (_, i) => provisionUser(i)));
  log("info", "users provisioned", { count: users.length });

  const host = users[0];
  const sessionId = await createSession(host.userId);
  log("info", "session created", { sessionId });

  // Sign all users in parallel
  const clients = await Promise.all(users.map(clientFor));
  log("info", "all users signed in");

  // Concurrent join
  const t0 = Date.now();
  const joinResults = await Promise.all(
    clients.map((sb, i) =>
      sb
        .rpc("join_session", { _session_id: sessionId })
        .then(({ data, error }) => ({ i, status: data, err: error?.message }))
        .catch((e) => ({ i, status: null, err: String(e) })),
    ),
  );
  const joinMs = Date.now() - t0;
  const joined = joinResults.filter((r) => r.status === "joined").length;
  const waitlist = joinResults.filter((r) => r.status === "waitlist").length;
  const errored = joinResults.filter((r) => r.err).length;
  log("info", "join_session results", { joined, waitlist, errored, joinMs });

  // Authoritative check from DB
  const { count: realJoined } = await admin
    .from("session_participants")
    .select("user_id", { count: "exact", head: true })
    .eq("session_id", sessionId)
    .in("status", ["joined", "attended"]);
  log("info", "db authoritative joined count", { realJoined, capacity: CAPACITY });

  // Concurrent chat writes
  const chatRes = await Promise.all(
    clients.map((sb, i) =>
      sb
        .from("session_chat_messages")
        .insert({
          session_id: sessionId,
          user_id: users[i].userId,
          kind: "text",
          body: `hello from user ${i}`,
        })
        .then(({ error }) => ({ i, err: error?.message }))
        .catch((e) => ({ i, err: String(e) })),
    ),
  );
  const chatOk = chatRes.filter((r) => !r.err).length;
  const chatErr = chatRes.filter((r) => r.err);
  log("info", "chat results", { ok: chatOk, err: chatErr.length });
  if (chatErr.length) log("warn", "chat errors sample", { sample: chatErr.slice(0, 3) });

  // Cleanup
  if (!KEEP) {
    log("info", "cleaning up");
    await admin.from("session_chat_messages").delete().eq("session_id", sessionId);
    await admin.from("session_participants").delete().eq("session_id", sessionId);
    await admin.from("sessions").delete().eq("id", sessionId);
    for (const u of users) {
      await admin.auth.admin.deleteUser(u.userId).catch(() => {});
    }
    log("info", "cleanup complete");
  }

  // Assertions for CI exit code
  const oversold = realJoined != null && realJoined > CAPACITY;
  const wrongJoined = realJoined != null && realJoined !== Math.min(CAPACITY, USERS);
  const tooManyErrors = errored > 0 || chatErr.length > 0;

  if (oversold) log("error", "CAPACITY OVERSOLD", { realJoined, CAPACITY });
  if (wrongJoined)
    log("error", "joined count != expected", { realJoined, expected: Math.min(CAPACITY, USERS) });
  if (tooManyErrors)
    log("error", "errors during run", { joinErrored: errored, chatErrored: chatErr.length });

  if (oversold || wrongJoined || tooManyErrors) {
    process.exit(1);
  }
  log("info", "PASS");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
