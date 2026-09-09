import "@tanstack/react-start/server-only";

/**
 * Signed-action primitive (server only — never import from client bundles).
 *
 * One reusable mechanism for one-tap actions arriving WITHOUT a session:
 * FCM notification actions (YES / RELEASE SPOT), transactional email links,
 * or any future unauthenticated surface. The token — not a login — carries
 * a tightly-scoped authorization:
 *
 *   payload = { v, user_id, session_id, allowed_action, expires_at, nonce }
 *   token   = "sa1" . b64url(payload) . b64url(HMAC_SHA256(payload, secret))
 *
 * Security properties:
 * - Server-minted, expiring (TTL enforced on consume), single action only.
 * - Signature verified with a timing-safe compare; secret lives ONLY in
 *   server env (SIGNED_ACTION_SECRET). Fail closed when unset.
 * - One-time: the nonce is claimed in `signed_action_consumptions` BEFORE
 *   the mutation. A concurrent replay loses the insert race and is rejected.
 *   A claimed nonce can never be re-spent, even if the mutation later fails
 *   (the user falls back to the in-app path).
 * - Current authorization + state are re-checked at consume time against
 *   the live rows (participant must be joined/attended + unmoderated;
 *   session must still be open). A token cannot resurrect a cancelled
 *   session or act for a removed player.
 * - Mutations are atomic + idempotent: already-in-state returns
 *   { ok: true, deduped: true } with no duplicate audit row.
 * - Every state change writes one `session_change_log` row (audit trail).
 * - The service-role client never leaves the server: URLs carry ONLY the
 *   token. The SW, the email, and the browser never see a secret.
 *
 * Table (migration NOT applied by this lane — ROOT integrates):
 *   signed_action_consumptions(nonce text pk, user_id uuid, session_id uuid,
 *     allowed_action text, consumed_at timestamptz default now())
 *
 * When the table is absent the consume path fails CLOSED (CONFIG error) —
 * it never falls back to an unauthenticated mutation.
 */

export const SIGNED_ACTION_VERSION = "sa1";
export const SIGNED_ACTION_ALLOWED = ["rsvp_yes", "release_spot"] as const;
export type SignedAllowedAction = (typeof SIGNED_ACTION_ALLOWED)[number];

export interface SignedActionPayload {
  v: 1;
  user_id: string;
  session_id: string;
  allowed_action: SignedAllowedAction;
  /** Epoch ms. */
  expires_at: number;
  nonce: string;
}

export type SignedActionErrorCode =
  | "CONFIG"
  | "INVALID"
  | "EXPIRED"
  | "REPLAY"
  | "NOT_PARTICIPANT"
  | "MODERATED"
  | "NOT_JOINED"
  | "SESSION_CLOSED"
  | "DB_ERROR";

export type SignedConsumeResult =
  | { ok: true; action: SignedAllowedAction; userId: string; sessionId: string; deduped: boolean }
  | { ok: false; error: SignedActionErrorCode; detail?: string };

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const NONCE_RE = /^[A-Za-z0-9_-]{8,128}$/;

function b64urlEncode(input: string | Uint8Array): string {
  const bytes = typeof input === "string" ? new TextEncoder().encode(input) : input;
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function b64urlDecode(input: string): Uint8Array {
  const padded = input.replace(/-/g, "+").replace(/_/g, "/");
  const binary = atob(padded + "=".repeat((4 - (padded.length % 4)) % 4));
  return Uint8Array.from(binary, (char) => char.charCodeAt(0));
}

async function hmacKey(secret: string): Promise<CryptoKey> {
  return globalThis.crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign", "verify"],
  );
}

async function signPayload(payloadB64: string, secret: string): Promise<Uint8Array> {
  const signature = await globalThis.crypto.subtle.sign(
    "HMAC",
    await hmacKey(secret),
    new TextEncoder().encode(payloadB64),
  );
  return new Uint8Array(signature);
}

function getSecret(): string | null {
  const s = process.env.SIGNED_ACTION_SECRET;
  return s && s.length >= 32 ? s : null;
}

function appOrigin(): string {
  const o = (process.env.SIGNED_ACTION_ORIGIN || "https://ilwirsports.app").trim();
  return o.replace(/\/+$/, "");
}

function isUuid(s: unknown): s is string {
  return typeof s === "string" && UUID_RE.test(s);
}

/**
 * Mint a one-time action URL. Server-side only (needs the HMAC secret).
 * Returns null when misconfigured — callers must fall back to the plain
 * deep link, never to an unsigned mutation URL.
 */
export async function mintSignedActionUrl(args: {
  userId: string;
  sessionId: string;
  allowedAction: SignedAllowedAction;
  /** Seconds until expiry. Default 24h (covers the 24h reminder window). */
  ttlSeconds?: number;
  origin?: string;
}): Promise<{ token: string; url: string } | null> {
  const secret = getSecret();
  if (!secret) return null;
  if (!isUuid(args.userId) || !isUuid(args.sessionId)) return null;
  if (!(SIGNED_ACTION_ALLOWED as readonly string[]).includes(args.allowedAction)) return null;
  const ttl = Math.max(300, Math.min(7 * 24 * 3600, Math.round(args.ttlSeconds ?? 24 * 3600)));
  const payload: SignedActionPayload = {
    v: 1,
    user_id: args.userId,
    session_id: args.sessionId,
    allowed_action: args.allowedAction,
    expires_at: Date.now() + ttl * 1000,
    // Web Crypto is available in Node and avoids pulling the Node-only named
    // UUID export into the browser graph when this route is code-split.
    nonce: globalThis.crypto.randomUUID().replace(/-/g, ""),
  };
  const payloadB64 = b64urlEncode(JSON.stringify(payload));
  const sig = await signPayload(payloadB64, secret);
  const token = `${SIGNED_ACTION_VERSION}.${payloadB64}.${b64urlEncode(sig)}`;
  const origin = (args.origin || appOrigin()).replace(/\/+$/, "");
  return { token, url: `${origin}/api/public/signed-action?token=${encodeURIComponent(token)}` };
}

/** Convenience: YES + RELEASE SPOT pair for one (user, session). */
export async function mintRsvpActionPair(args: {
  userId: string;
  sessionId: string;
  ttlSeconds?: number;
  origin?: string;
}): Promise<{ yesUrl: string | null; releaseUrl: string | null }> {
  const [yes, release] = await Promise.all([
    mintSignedActionUrl({ ...args, allowedAction: "rsvp_yes" }),
    mintSignedActionUrl({ ...args, allowedAction: "release_spot" }),
  ]);
  return { yesUrl: yes?.url ?? null, releaseUrl: release?.url ?? null };
}

/** Pure signature + shape + expiry check. No DB. */
export async function verifySignedActionSignature(
  token: unknown,
  nowMs = Date.now(),
): Promise<{ ok: true; payload: SignedActionPayload } | { ok: false; error: "INVALID" | "EXPIRED" | "CONFIG" }> {
  const secret = getSecret();
  if (!secret) return { ok: false, error: "CONFIG" };
  if (typeof token !== "string") return { ok: false, error: "INVALID" };
  const parts = token.split(".");
  if (parts.length !== 3 || parts[0] !== SIGNED_ACTION_VERSION) return { ok: false, error: "INVALID" };
  const [, payloadB64, sigB64] = parts;
  if (!payloadB64 || !sigB64) return { ok: false, error: "INVALID" };
  let sigBytes: Uint8Array;
  let payloadBytes: Uint8Array;
  try {
    sigBytes = b64urlDecode(sigB64);
    payloadBytes = b64urlDecode(payloadB64);
  } catch {
    return { ok: false, error: "INVALID" };
  }
  try {
    const valid = await globalThis.crypto.subtle.verify(
      "HMAC",
      await hmacKey(secret),
      sigBytes as unknown as BufferSource,
      new TextEncoder().encode(payloadB64),
    );
    if (!valid) return { ok: false, error: "INVALID" };
  } catch {
    return { ok: false, error: "INVALID" };
  }
  let p: Record<string, unknown>;
  try {
    p = JSON.parse(new TextDecoder().decode(payloadBytes)) as Record<string, unknown>;
  } catch {
    return { ok: false, error: "INVALID" };
  }
  if (
    p.v !== 1 ||
    !isUuid(p.user_id) ||
    !isUuid(p.session_id) ||
    !(SIGNED_ACTION_ALLOWED as readonly string[]).includes(p.allowed_action as string) ||
    typeof p.expires_at !== "number" ||
    typeof p.nonce !== "string" ||
    !NONCE_RE.test(p.nonce as string)
  ) {
    return { ok: false, error: "INVALID" };
  }
  if ((p.expires_at as number) <= nowMs) return { ok: false, error: "EXPIRED" };
  return {
    ok: true,
    payload: {
      v: 1,
      user_id: p.user_id as string,
      session_id: p.session_id as string,
      allowed_action: p.allowed_action as SignedAllowedAction,
      expires_at: p.expires_at as number,
      nonce: p.nonce as string,
    },
  };
}

/**
 * Minimal DB surface consumeSignedAction needs. Supabase's query builder
 * satisfies this structurally; tests inject an in-memory fake.
 */
export interface SignedActionDb {
  from(table: string): {
    select(cols: string): unknown;
    insert(row: unknown): unknown;
    update(patch: unknown): unknown;
    eq(col: string, val: unknown): unknown;
    in(col: string, vals: unknown[]): unknown;
    order(col: string, opts?: unknown): unknown;
    limit(n: number): unknown;
    maybeSingle(): Promise<{ data: unknown; error: { message: string; code?: string } | null }>;
  } & PromiseLike<{ data: unknown; error: { message: string; code?: string } | null }>;
}

async function q<T>(chain: unknown): Promise<{ data: T | null; error: { message: string } | null }> {
  try {
    const r = (await (chain as Promise<{ data: T | null; error: { message: string } | null }>)) as {
      data: T | null;
      error: { message: string } | null;
    };
    return r;
  } catch (e) {
    return { data: null, error: { message: (e as Error)?.message ?? "db_exception" } };
  }
}

/**
 * Verify + claim + mutate. Atomicity: the nonce insert goes FIRST — the
 * unique PK makes concurrent replays lose the race deterministically.
 * Idempotent: already-in-state returns deduped:true with no audit dup.
 */
export async function consumeSignedAction(
  token: unknown,
  deps: { admin: SignedActionDb; nowMs?: number },
): Promise<SignedConsumeResult> {
  const nowMs = deps.nowMs ?? Date.now();
  const verified = await verifySignedActionSignature(token, nowMs);
  if (!verified.ok) {
    return { ok: false, error: verified.error === "CONFIG" ? "CONFIG" : verified.error };
  }
  const p = verified.payload;
  const admin = deps.admin;
  const nowIso = new Date(nowMs).toISOString();

  // 1. Claim the nonce first (one-time). Duplicate PK => replay.
  const claim = await q(
    (admin.from("signed_action_consumptions") as any).insert({
      nonce: p.nonce,
      user_id: p.user_id,
      session_id: p.session_id,
      allowed_action: p.allowed_action,
      consumed_at: nowIso,
    }),
  );
  if (claim.error) {
    const msg = claim.error.message || "";
    if (/duplicate|conflict|23505|already exists/i.test(msg)) {
      return { ok: false, error: "REPLAY" };
    }
    // Missing table (42P01 / "Could not find the table") => fail CLOSED.
    return { ok: false, error: /42P01|could not find the table|schema cache/i.test(msg) ? "CONFIG" : "DB_ERROR", detail: msg.slice(0, 200) };
  }

  // 2. Live session state (a token cannot act on a closed/missing session).
  const sessRes = await q<{ id: string; status: string | null; capacity: number | null; title: string | null }>(
    (admin.from("sessions") as any).select("id, status, capacity, title").eq("id", p.session_id).maybeSingle(),
  );
  if (sessRes.error || !sessRes.data) {
    return { ok: false, error: "DB_ERROR", detail: sessRes.error?.message?.slice(0, 200) };
  }
  const session = sessRes.data as { status: string | null };
  const closed = session.status === "cancelled" || session.status === "completed";

  // 3. Live authorization: caller must be an active participant.
  const partRes = await q<{
    status: string | null;
    moderation_status: string | null;
    rsvp_status: string | null;
  }>(
    (admin.from("session_participants") as any)
      .select("status, moderation_status, rsvp_status")
      .eq("session_id", p.session_id)
      .eq("user_id", p.user_id)
      .maybeSingle(),
  );
  if (partRes.error) return { ok: false, error: "DB_ERROR", detail: partRes.error.message.slice(0, 200) };
  const part = partRes.data;
  if (!part) return { ok: false, error: "NOT_PARTICIPANT" };
  if (part.moderation_status && part.moderation_status !== "active") {
    return { ok: false, error: "MODERATED" };
  }
  if (part.status !== "joined" && part.status !== "attended") {
    // Already left/waitlisted: YES cannot rejoin via token; RELEASE is a no-op.
    if (p.allowed_action === "release_spot" && (part.status === "left" || (part.rsvp_status ?? "pending") === "out")) {
      return { ok: true, action: p.allowed_action, userId: p.user_id, sessionId: p.session_id, deduped: true };
    }
    return { ok: false, error: "NOT_JOINED" };
  }
  if (closed) return { ok: false, error: "SESSION_CLOSED" };

  // 4. Idempotent per-action mutation + audit.
  if (p.allowed_action === "rsvp_yes") {
    if ((part.rsvp_status ?? "pending") === "in") {
      return { ok: true, action: p.allowed_action, userId: p.user_id, sessionId: p.session_id, deduped: true };
    }
    const prev = (part.rsvp_status ?? "pending") as string;
    const upd = await q(
      (admin.from("session_participants") as any)
        .update({ rsvp_status: "in", rsvp_eta_min: null, rsvp_at: nowIso })
        .eq("session_id", p.session_id)
        .eq("user_id", p.user_id),
    );
    if (upd.error) return { ok: false, error: "DB_ERROR", detail: upd.error.message.slice(0, 200) };
    try {
      await q(
        (admin.from("session_change_log") as any).insert({
          session_id: p.session_id,
          actor_id: p.user_id,
          field: "rsvp",
          prev_value: prev,
          new_value: "in",
          summary: `RSVP confirmed via one-tap link: ${prev} → in`,
          priority: "low",
        }),
      );
    } catch {
      /* audit best-effort; the mutation already landed */
    }
    return { ok: true, action: p.allowed_action, userId: p.user_id, sessionId: p.session_id, deduped: false };
  }

  // release_spot — mirrors setRsvp("out"): free the seat, promote waitlist.
  // at this point status is joined|attended (the early return above covers
  // every other row), so the idempotency signal is the rsvp_status alone.
  if ((part.rsvp_status ?? "pending") === "out") {
    return { ok: true, action: p.allowed_action, userId: p.user_id, sessionId: p.session_id, deduped: true };
  }
  const prev = (part.rsvp_status ?? "pending") as string;
  const upd = await q(
    (admin.from("session_participants") as any)
      .update({ rsvp_status: "out", rsvp_at: nowIso, status: "left" })
      .eq("session_id", p.session_id)
      .eq("user_id", p.user_id),
  );
  if (upd.error) return { ok: false, error: "DB_ERROR", detail: upd.error.message.slice(0, 200) };
  try {
    await q(
      (admin.from("session_change_log") as any).insert({
        session_id: p.session_id,
        actor_id: p.user_id,
        field: "rsvp",
        prev_value: prev,
        new_value: "out",
        summary: `Spot released via one-tap link: ${prev} → out`,
        priority: "medium",
      }),
    );
  } catch {
    /* audit best-effort */
  }
  // Promote the earliest waitlister into the freed seat through the ATOMIC
  // promote_next_waitlist_player RPC (migration 20260823190500): it
  // row-locks the session, recounts under the lock, and promotes only when
  // a seat is genuinely free — so a concurrent in-app leave can never
  // overbook capacity into this one-tap release. Best-effort: the leave
  // already landed; promotion just stays pending if the RPC is absent.
  try {
    const { data: promotedId, error: promoErr } = await (
      admin as unknown as {
        rpc(fn: string, args: unknown): Promise<{ data: unknown; error: { message: string; code?: string } | null }>;
      }
    ).rpc("promote_next_waitlist_player", { p_session_id: p.session_id });
    const code = (promoErr as { code?: string } | null)?.code ?? "";
    if (promoErr && !["PGRST202", "42883", "42704"].includes(code)) {
      // Same contract as the in-app leave path (cancelParticipation): the
      // leave already landed, promotion is best-effort — warn, still ok.
      console.warn("[signed-action] waitlist promotion failed:", promoErr.message);
    }
    if (!promoErr && typeof promotedId === "string" && promotedId) {
      try {
        const { enqueueNotification } = await import("@/lib/notify.server");
        await enqueueNotification({
          userId: promotedId,
          category: "session_reminder",
          type: "waitlist_promoted",
          title: "A spot opened — you're in!",
          body: "Tap to confirm you're coming.",
          link: `/sessions/${p.session_id}`,
          dedupKey: `waitlist-promote:${p.session_id}:${promotedId}`,
          priority: 8,
        });
      } catch {
        /* notification best-effort */
      }
    }
  } catch {
    /* promotion best-effort */
  }
  return { ok: true, action: p.allowed_action, userId: p.user_id, sessionId: p.session_id, deduped: false };
}
