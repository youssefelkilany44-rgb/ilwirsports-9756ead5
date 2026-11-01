import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { createHmac } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

/**
 * Lane C (+ integration hardening): reusable signed-action primitive
 * (server-minted expiring one-time token). No DB, no deploy: the admin
 * client is an in-memory fake injected through `SignedActionDb` + the atomic
 * release-and-promotion transition. The waitlist-promotion
 * notification is mocked — the unit under test is verify → claim → mutate →
 * audit. The public route pins: GET renders a confirm page and never
 * consumes; only POST consumes.
 */
vi.mock("@/lib/notify.server", () => ({
  enqueueNotification: vi.fn(async () => ({ sent: true, notificationId: "mock-n1" })),
}));

const TEST_SECRET = "lane-c-test-secret-0123456789abcdef-0123456789";
const UID = "11111111-1111-4111-8111-111111111111";
const SID = "22222222-2222-4222-8222-222222222222";
const WID = "33333333-3333-4333-8333-333333333333";

import {
  mintSignedActionUrl,
  mintRsvpActionPair,
  verifySignedActionSignature,
  consumeSignedAction,
} from "@/lib/signed-action.server";

/* ------------------------------ fake admin ------------------------------ */

type Row = Record<string, unknown>;

function makeFakeAdmin(seed: {
  session?: Row;
  participant?: Row | null;
  waitlist?: Row[];
  missingTables?: string[];
  missingRpcs?: string[];
  moderateAtRelease?: boolean;
}) {
  const rpcCalls: Array<{ fn: string; args: Record<string, unknown> }> = [];
  const missingRpcs = new Set(seed.missingRpcs ?? []);
  const moderateAtRelease = seed.moderateAtRelease ?? false;
  const state = {
    sessions: new Map<string, Row>(seed.session ? [[seed.session.id as string, { ...seed.session }]] : []),
    participants: new Map<string, Row>(),
    changeLog: [] as Row[],
    consumptions: new Map<string, Row>(),
    missingTables: new Set(seed.missingTables ?? []),
  };
  if (seed.participant !== null && seed.participant !== undefined) {
    state.participants.set(
      `${seed.participant.session_id}:${seed.participant.user_id}`,
      { ...seed.participant },
    );
  }
  for (const w of seed.waitlist ?? []) {
    state.participants.set(`${w.session_id}:${w.user_id}`, { ...w });
  }
  const missingErr = (t: string) => ({
    message: `Could not find the table 'public.${t}' in the schema cache`,
  });

  const from = (table: string) => {
    let operation: "select" | "update" | "insert" | "delete" | null = null;
    interface FakeChain {
      filters: Array<{ col: string; val: unknown }>;
      row?: Row;
      patch?: Row;
      insertRow?: Row;
      insertError?: { message: string } | null;
      cols?: string;
      select(cols: string): FakeChain;
      insert(row: Row): FakeChain;
      update(patch: Row): FakeChain;
      eq(col: string, val: unknown): FakeChain;
      in(): FakeChain;
      order(): FakeChain;
      limit(): FakeChain;
      maybeSingle(): Promise<{ data: unknown; error: { message: string } | null }>;
      then(resolve: (v: unknown) => void): void;
    }
    const chain: FakeChain = {
      filters: [],
      select(cols: string) {
        this.cols = cols;
        return this;
      },
      insert(row: Row) {
        operation = "insert";
        this.insertRow = row;
        this.insertError = null;
        if (state.missingTables.has(table)) {
          this.insertError = missingErr(table);
          return this;
        }
        if (table === "signed_action_consumptions") {
          if (state.consumptions.has(row.nonce as string)) {
            this.insertError = { message: 'duplicate key value violates unique constraint "signed_action_consumptions_pkey" (23505)' };
            return this;
          }
          state.consumptions.set(row.nonce as string, { ...row });
          return this;
        }
        if (table === "session_change_log") {
          state.changeLog.push({ ...row });
          return this;
        }
        this.insertError = { message: `unexpected insert into ${table}` };
        return this;
      },
      update(patch: Row) {
        operation = "update";
        this.patch = patch;
        return this;
      },
      eq(col: string, val: unknown) {
        this.filters.push({ col, val });
        return this;
      },
      in() {
        return this;
      },
      order() {
        return this;
      },
      limit() {
        return this;
      },
      async maybeSingle() {
        if (state.missingTables.has(table)) {
          return { data: null, error: missingErr(table) };
        }
        const by = (c: string) => this.filters.find((f) => f.col === c)?.val;
        if (table === "sessions") {
          return { data: state.sessions.get(by("id") as string) ?? null, error: null };
        }
        if (table === "session_participants" && operation === "update" && this.patch) {
          const key = `${by("session_id")}:${by("user_id")}`;
          const row = state.participants.get(key);
          if (!row) return { data: null, error: { message: "row not found" } };
          if (by("status") && row.status !== by("status")) return { data: null, error: null };
          Object.assign(row, this.patch);
          return { data: row, error: null };
        }
        if (table === "session_participants") {
          if (by("status") === "waitlist") {
            const w = [...state.participants.values()].find(
              (r) => r.session_id === by("session_id") && r.status === "waitlist",
            );
            return { data: w ? { user_id: w.user_id } : null, error: null };
          }
          const key = `${by("session_id")}:${by("user_id")}`;
          return { data: state.participants.get(key) ?? null, error: null };
        }
        if (table === "signed_action_consumptions" && this.patch) {
          const row = state.consumptions.get(by("nonce") as string);
          if (!row) return { data: null, error: { message: "row not found" } };
          Object.assign(row, this.patch);
          return { data: row, error: null };
        }
        if (table === "signed_action_consumptions") {
          return { data: state.consumptions.get(by("nonce") as string) ?? null, error: null };
        }
        if (table === "session_change_log" && operation === "insert") {
          return { data: state.changeLog.at(-1) ?? null, error: null };
        }
        return { data: null, error: { message: `unexpected select from ${table}` } };
      },
      // Awaited update chains resolve here.
      then(resolve: (v: unknown) => void) {
        if (state.missingTables.has(table)) {
          resolve({ data: null, error: missingErr(table) });
          return;
        }
        if (table === "session_participants" && this.patch) {
          const by = (c: string) => this.filters.find((f) => f.col === c)?.val;
          const key = `${by("session_id")}:${by("user_id")}`;
          const row = state.participants.get(key);
          if (!row) {
            resolve({ data: null, error: { message: "row not found" } });
            return;
          }
          // Conditional promote update carries an extra status=waitlist guard.
          if (by("status") && row.status !== by("status")) {
            resolve({ data: [], error: null });
            return;
          }
          Object.assign(row, this.patch);
          resolve({ data: [row], error: null });
          return;
        }
        if (operation === "insert") {
          resolve({ data: this.insertError ? null : [this.insertRow], error: this.insertError });
          return;
        }
        if (table === "signed_action_consumptions" && this.patch) {
          const by = (c: string) => this.filters.find((f) => f.col === c)?.val;
          const row = state.consumptions.get(by("nonce") as string);
          if (!row) {
            resolve({ data: null, error: { message: "row not found" } });
            return;
          }
          Object.assign(row, this.patch);
          resolve({ data: [row], error: null });
          return;
        }
        resolve({ data: null, error: { message: `unexpected update on ${table}` } });
      },
    };
    return chain;
  };

  // Mirrors the service-only DB transition: release this participant and
  // promote at most one earliest waiter, returning that exact user id.
  const rpc = async (fn: string, args: Record<string, unknown>) => {
    rpcCalls.push({ fn, args });
    if (fn !== "release_session_participant_and_promote_waitlist" || missingRpcs.has(fn)) {
      return { data: null, error: { message: `function ${fn} does not exist`, code: "42883" } };
    }
    if (moderateAtRelease) {
      return { data: null, error: { message: "PARTICIPANT_MODERATED", code: "42501" } };
    }
    const sessionId = String(args.p_session_id);
    const userId = String(args.p_user_id);
    const participant = state.participants.get(`${sessionId}:${userId}`);
    if (!participant || (participant.status !== "joined" && participant.status !== "attended")) {
      return { data: { updated: false, status: participant?.status ?? null, promoted_user_id: null }, error: null };
    }
    const previousStatus = String(participant.status);
    const releasesSeat = previousStatus === "joined";
    Object.assign(participant, {
      status: releasesSeat ? "left" : "attended",
      rsvp_status: "out",
      rsvp_eta_min: null,
      rsvp_at: args.p_rsvp_at,
    });
    if (!releasesSeat) {
      return { data: { updated: true, previous_status: previousStatus, status: "attended", promoted_user_id: null }, error: null };
    }
    const active = [...state.participants.values()].filter(
      (r) => r.session_id === sessionId && (r.status === "joined" || r.status === "attended"),
    ).length;
    const cap = Number(state.sessions.get(sessionId)?.capacity ?? 0);
    if (active >= cap) {
      return { data: { updated: true, previous_status: previousStatus, status: "left", promoted_user_id: null }, error: null };
    }
    const next = [...state.participants.values()]
      .filter((r) => r.session_id === sessionId && r.status === "waitlist")
      .sort((a, b) => String(a.joined_at ?? "").localeCompare(String(b.joined_at ?? "")))[0];
    if (!next) {
      return { data: { updated: true, previous_status: previousStatus, status: "left", promoted_user_id: null }, error: null };
    }
    next.status = "joined";
    return { data: { updated: true, previous_status: previousStatus, status: "left", promoted_user_id: next.user_id }, error: null };
  };

  return { admin: { from, rpc } as never, state, rpcCalls };
}

const schedSession = () => ({ id: SID, status: "scheduled", capacity: 10, title: "Friday Game" });
const joinedPending = () => ({
  session_id: SID,
  user_id: UID,
  status: "joined",
  moderation_status: "active",
  rsvp_status: "pending",
});

beforeEach(() => {
  process.env.SIGNED_ACTION_SECRET = TEST_SECRET;
  vi.clearAllMocks();
});

afterEach(() => {
  delete process.env.SIGNED_ACTION_SECRET;
});

describe("signed-action: mint + pure verify", () => {
  it("round-trips a YES token with an /api/public/signed-action URL", async () => {
    const minted = await mintSignedActionUrl({ userId: UID, sessionId: SID, allowedAction: "rsvp_yes" });
    expect(minted).not.toBeNull();
    expect(minted!.url).toContain("/api/public/signed-action?token=");
    expect(minted!.url).not.toContain("secret");
    expect(minted!.token.split(".")).toHaveLength(3);
    expect(minted!.token.startsWith("sa1.")).toBe(true);
    const v = await verifySignedActionSignature(minted!.token);
    expect(v.ok).toBe(true);
    if (v.ok) {
      expect(v.payload.user_id).toBe(UID);
      expect(v.payload.session_id).toBe(SID);
      expect(v.payload.allowed_action).toBe("rsvp_yes");
    }
  });

  it("mints a YES + RELEASE SPOT pair", async () => {
    const pair = await mintRsvpActionPair({ userId: UID, sessionId: SID });
    expect(pair.yesUrl).toContain("/api/public/signed-action?token=");
    expect(pair.releaseUrl).toContain("/api/public/signed-action?token=");
    expect(pair.yesUrl).not.toBe(pair.releaseUrl);
  });

  it("rejects tampered payloads, wrong secrets, bad shapes, expired tokens", async () => {
    const minted = (await mintSignedActionUrl({ userId: UID, sessionId: SID, allowedAction: "rsvp_yes" }))!;
    const [v, payloadB64, sig] = minted.token.split(".");
    const tampered = `${v}.${payloadB64.replace(/.$/, (c) => (c === "A" ? "B" : "A"))}.${sig}`;
    expect(await verifySignedActionSignature(tampered)).toEqual({ ok: false, error: "INVALID" });
    expect(await verifySignedActionSignature("garbage")).toEqual({ ok: false, error: "INVALID" });
    expect(await verifySignedActionSignature(`${v}.${payloadB64}.bogus`)).toEqual({ ok: false, error: "INVALID" });

    process.env.SIGNED_ACTION_SECRET = "a-different-test-secret-0123456789abcdef-99";
    expect(await verifySignedActionSignature(minted.token)).toEqual({ ok: false, error: "INVALID" });
    process.env.SIGNED_ACTION_SECRET = TEST_SECRET;

    // Hand-forged disallowed action, correctly signed → still INVALID.
    const forgedPayload = Buffer.from(
      JSON.stringify({ v: 1, user_id: UID, session_id: SID, allowed_action: "make_admin", expires_at: Date.now() + 3600_000, nonce: "forgednonce01" }),
    ).toString("base64url");
    const forgedSig = createHmac("sha256", TEST_SECRET).update(forgedPayload).digest("base64url");
    expect(await verifySignedActionSignature(`sa1.${forgedPayload}.${forgedSig}`)).toEqual({ ok: false, error: "INVALID" });

    const old = (await mintSignedActionUrl({ userId: UID, sessionId: SID, allowedAction: "rsvp_yes", ttlSeconds: 300 }))!;
    expect(await verifySignedActionSignature(old.token, Date.now() + 301_000)).toEqual({ ok: false, error: "EXPIRED" });
  });

  it("fails closed without a secret (mint null, verify CONFIG)", async () => {
    delete process.env.SIGNED_ACTION_SECRET;
    expect(await mintSignedActionUrl({ userId: UID, sessionId: SID, allowedAction: "rsvp_yes" })).toBeNull();
    expect(await mintRsvpActionPair({ userId: UID, sessionId: SID })).toEqual({ yesUrl: null, releaseUrl: null });
    const minted = "sa1.e30.e30";
    expect(await verifySignedActionSignature(minted)).toEqual({ ok: false, error: "CONFIG" });
  });
});

describe("signed-action: consume (one-time, idempotent, audited)", () => {
  it("confirms YES once, audits, then rejects the replay", async () => {
    const { admin, state } = makeFakeAdmin({ session: schedSession(), participant: joinedPending() });
    const minted = (await mintSignedActionUrl({ userId: UID, sessionId: SID, allowedAction: "rsvp_yes" }))!;
    const first = await consumeSignedAction(minted.token, { admin });
    expect(first).toEqual({ ok: true, action: "rsvp_yes", userId: UID, sessionId: SID, deduped: false });
    expect(state.participants.get(`${SID}:${UID}`)?.rsvp_status).toBe("in");
    expect(state.changeLog).toHaveLength(1);
    expect(state.changeLog[0]).toMatchObject({ field: "rsvp", new_value: "in", actor_id: UID });

    const replay = await consumeSignedAction(minted.token, { admin });
    expect(replay).toEqual({ ok: false, error: "REPLAY" });
    expect(state.changeLog).toHaveLength(1); // no duplicate audit
  });

  it("is idempotent when already confirmed via another path (no audit dup)", async () => {
    const { admin, state } = makeFakeAdmin({
      session: schedSession(),
      participant: { ...joinedPending(), rsvp_status: "in" },
    });
    const minted = (await mintSignedActionUrl({ userId: UID, sessionId: SID, allowedAction: "rsvp_yes" }))!;
    const res = await consumeSignedAction(minted.token, { admin });
    expect(res).toEqual({ ok: true, action: "rsvp_yes", userId: UID, sessionId: SID, deduped: true });
    expect(state.changeLog).toHaveLength(0);
  });

  it("releases the spot and promotes via the atomic RPC (never hand-rolled)", async () => {
    const { admin, state, rpcCalls } = makeFakeAdmin({
      session: schedSession(),
      participant: { ...joinedPending(), rsvp_status: "in" },
      waitlist: [{ session_id: SID, user_id: WID, status: "waitlist", joined_at: new Date().toISOString() }],
    });
    const minted = (await mintSignedActionUrl({ userId: UID, sessionId: SID, allowedAction: "release_spot" }))!;
    const res = await consumeSignedAction(minted.token, { admin });
    expect(res).toEqual({ ok: true, action: "release_spot", userId: UID, sessionId: SID, deduped: false });
    expect(state.participants.get(`${SID}:${UID}`)).toMatchObject({ status: "left", rsvp_status: "out" });
    expect(rpcCalls).toHaveLength(1);
    expect(rpcCalls[0]).toMatchObject({
      fn: "release_session_participant_and_promote_waitlist",
      args: {
        p_session_id: SID,
        p_user_id: UID,
        p_actor_id: UID,
        p_action: "self_rsvp_out",
      },
    });
    expect(state.participants.get(`${SID}:${WID}`)?.status).toBe("joined");
    expect(state.changeLog.some((r) => r.new_value === "out")).toBe(true);
  });

  it("fails closed when the atomic transition is absent", async () => {
    const { admin, state, rpcCalls } = makeFakeAdmin({
      session: schedSession(),
      participant: { ...joinedPending(), rsvp_status: "in" },
      waitlist: [{ session_id: SID, user_id: WID, status: "waitlist", joined_at: new Date().toISOString() }],
      missingRpcs: ["release_session_participant_and_promote_waitlist"],
    });
    const minted = (await mintSignedActionUrl({ userId: UID, sessionId: SID, allowedAction: "release_spot" }))!;
    const res = await consumeSignedAction(minted.token, { admin });
    expect(res).toMatchObject({ ok: false, error: "DB_ERROR" });
    expect(rpcCalls).toHaveLength(1);
    expect(state.participants.get(`${SID}:${UID}`)).toMatchObject({ status: "joined", rsvp_status: "in" });
    expect(state.participants.get(`${SID}:${WID}`)?.status).toBe("waitlist");
  });

  it("preserves the database moderated denial when authorization changes before release", async () => {
    const { admin, state } = makeFakeAdmin({
      session: schedSession(),
      participant: { ...joinedPending(), rsvp_status: "in" },
      waitlist: [{ session_id: SID, user_id: WID, status: "waitlist", joined_at: new Date().toISOString() }],
      moderateAtRelease: true,
    });
    const minted = (await mintSignedActionUrl({ userId: UID, sessionId: SID, allowedAction: "release_spot" }))!;
    const res = await consumeSignedAction(minted.token, { admin });

    expect(res).toMatchObject({ ok: false, error: "MODERATED" });
    expect(state.participants.get(`${SID}:${UID}`)).toMatchObject({ status: "joined", rsvp_status: "in" });
    expect(state.participants.get(`${SID}:${WID}`)?.status).toBe("waitlist");
  });

  it("promotes exactly one waiter when more than one seat is free", async () => {
    const { admin, state, rpcCalls } = makeFakeAdmin({
      session: { ...schedSession(), capacity: 3 },
      participant: { ...joinedPending(), rsvp_status: "in" },
      waitlist: [
        { session_id: SID, user_id: WID, status: "waitlist", joined_at: "2026-01-01T00:00:00Z" },
        { session_id: SID, user_id: "44444444-4444-4444-8444-444444444444", status: "waitlist", joined_at: "2026-01-02T00:00:00Z" },
      ],
    });
    const minted = (await mintSignedActionUrl({ userId: UID, sessionId: SID, allowedAction: "release_spot" }))!;
    const res = await consumeSignedAction(minted.token, { admin });
    expect(res.ok).toBe(true);
    expect(rpcCalls).toHaveLength(1);
    expect(state.participants.get(`${SID}:${WID}`)?.status).toBe("joined");
    expect(state.participants.get(`${SID}:44444444-4444-4444-8444-444444444444`)?.status).toBe("waitlist");
  });

  it("rejects expired tokens without touching the DB", async () => {
    const { admin, state } = makeFakeAdmin({ session: schedSession(), participant: joinedPending() });
    const minted = (await mintSignedActionUrl({ userId: UID, sessionId: SID, allowedAction: "rsvp_yes", ttlSeconds: 300 }))!;
    const res = await consumeSignedAction(minted.token, { admin, nowMs: Date.now() + 301_000 });
    expect(res).toEqual({ ok: false, error: "EXPIRED" });
    expect(state.consumptions.size).toBe(0);
    expect(state.participants.get(`${SID}:${UID}`)?.rsvp_status).toBe("pending");
  });

  it("re-checks live authorization/state: stranger, moderated, left, closed", async () => {
    const yes = async () => (await mintSignedActionUrl({ userId: UID, sessionId: SID, allowedAction: "rsvp_yes" }))!.token;
    const stranger = makeFakeAdmin({ session: schedSession(), participant: null });
    expect(await consumeSignedAction(await yes(), { admin: stranger.admin })).toEqual({ ok: false, error: "NOT_PARTICIPANT" });

    const moderated = makeFakeAdmin({
      session: schedSession(),
      participant: { ...joinedPending(), moderation_status: "muted" },
    });
    expect(await consumeSignedAction(await yes(), { admin: moderated.admin })).toEqual({ ok: false, error: "MODERATED" });

    const left = makeFakeAdmin({
      session: schedSession(),
      participant: { ...joinedPending(), status: "left", rsvp_status: "out" },
    });
    expect(await consumeSignedAction(await yes(), { admin: left.admin })).toEqual({ ok: false, error: "NOT_JOINED" });

    const closed = makeFakeAdmin({
      session: { ...schedSession(), status: "cancelled" },
      participant: joinedPending(),
    });
    expect(await consumeSignedAction(await yes(), { admin: closed.admin })).toEqual({ ok: false, error: "SESSION_CLOSED" });
  });

  it("fails CLOSED when the consumptions table is absent (never mutates without replay protection)", async () => {
    const { admin, state } = makeFakeAdmin({
      session: schedSession(),
      participant: joinedPending(),
      missingTables: ["signed_action_consumptions"],
    });
    const minted = (await mintSignedActionUrl({ userId: UID, sessionId: SID, allowedAction: "rsvp_yes" }))!;
    const res = await consumeSignedAction(minted.token, { admin });
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error).toBe("CONFIG");
    expect(state.participants.get(`${SID}:${UID}`)?.rsvp_status).toBe("pending");
  });
});

describe("signed-action: public endpoint contract (confirm page, POST-only consume)", () => {
  const ROUTE = "src/routes/api.public.signed-action.ts";
  const src = () => readFileSync(resolve(process.cwd(), ROUTE), "utf8");

  it("GET renders a confirm page and never consumes (mail scanners cannot mutate)", () => {
    expect(existsSync(resolve(process.cwd(), ROUTE))).toBe(true);
    const s = src();
    expect(s).toContain('createFileRoute("/api/public/signed-action")');
    expect(s).toContain("GET:");
    expect(s).toContain("POST:");
    expect(s).toContain("consumeSignedAction");
    expect(s).toContain("redirectWithFlag");
    // No login gate: the token is the credential. No service-role leak:
    // the URL carries only `token`.
    expect(s).not.toContain("requireAuth");
    expect(s).not.toContain("SERVICE_ROLE");
    expect(s).toContain("searchParams.get(\"token\")");
    // The Astra HOLD fix: GET must never call consumeSignedAction — only the
    // human confirm POST may. The nonce survives GET untouched.
    const getBlock = s.slice(s.indexOf("GET:"), s.indexOf("POST:"));
    expect(getBlock).not.toContain("consumeSignedAction");
    expect(getBlock).toContain("confirmPage");
    expect(s).toContain('method="POST"');
  });

  it("is registered in routeTree (otherwise the one-tap links 404)", () => {
    const tree = readFileSync(resolve(process.cwd(), "src/routeTree.gen.ts"), "utf8");
    expect(tree).toContain("id: '/api/public/signed-action'");
    expect(tree).toContain("ApiPublicSignedActionRoute: ApiPublicSignedActionRoute,");
  });

  it("creates NO quick-rsvp-style unauthenticated mutation besides this one", () => {
    // The only public mutating surface for RSVP state is the signed token
    // endpoint; setRsvp itself stays behind requireSupabaseAuth.
    const rsvp = readFileSync(resolve(process.cwd(), "src/lib/rsvp.functions.ts"), "utf8");
    expect(rsvp).toContain("requireSupabaseAuth");
  });
});
