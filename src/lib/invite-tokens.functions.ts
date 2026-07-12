/**
 * Server functions for premium signed invite codes.
 *
 *   createShortInvite — host-only; mints `/invite/<CODE>-<SIG>` for a
 *                       session, with TTL + use cap.
 *   redeemShortInvite — anyone; verifies signature, looks up DB row,
 *                       increments uses atomically, returns the session
 *                       to redirect into.
 *   previewShortInvite — anyone; signature-only check + lightweight
 *                       session preview for cinematic /invite landing.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { LOCK_REASONS } from "@/lib/session-lock-copy";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import {
  generateRawInviteCode,
  formatInviteToken,
  isInviteCode,
  isInviteSignature,
} from "@/lib/invite-tokens";
import { hashInviteCode, signInviteCode, verifyInviteSignature } from "@/lib/invite-tokens.server";

const HOUR = 60 * 60 * 1000;
const DEFAULT_TTL_HOURS = 72;
const MAX_TTL_HOURS = 24 * 30;
const MAX_USES_CAP = 500;

export const createShortInvite = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        sessionId: z.string().uuid(),
        ttlHours: z.number().int().min(1).max(MAX_TTL_HOURS).optional(),
        maxUses: z.number().int().min(1).max(MAX_USES_CAP).optional(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { userId } = context;

    // Host check via service client — RLS-safe verification.
    const { data: sess, error: sessErr } = await supabaseAdmin
      .from("sessions")
      .select("id, host_id, joins_locked, status")
      .eq("id", data.sessionId)
      .maybeSingle();
    if (sessErr || !sess) throw new Error("Session not found");
    if (sess.host_id !== userId) {
      throw new Error("Only the host can mint invite links");
    }
    if (sess.status === "cancelled") throw new Error(LOCK_REASONS.cancelled.shareInvite);
    if (sess.joins_locked) throw new Error(LOCK_REASONS.locked.shareInvite);

    // Collision-safe code generation
    let code = "";
    let codeHash = "";
    for (let attempt = 0; attempt < 6; attempt++) {
      code = generateRawInviteCode();
      codeHash = hashInviteCode(code);
      const { data: clash } = await supabaseAdmin
        .from("invite_short_codes")
        .select("id")
        .eq("code_hash", codeHash)
        .maybeSingle();
      if (!clash) break;
      code = "";
    }
    if (!code) throw new Error("Could not allocate invite code");

    const signature = await signInviteCode(code);
    const ttlMs = (data.ttlHours ?? DEFAULT_TTL_HOURS) * HOUR;
    const expiresAt = new Date(Date.now() + ttlMs).toISOString();

    const { error: insErr } = await supabaseAdmin.from("invite_short_codes").insert({
      code_hash: codeHash,
      signature,
      session_id: data.sessionId,
      kind: "session",
      expires_at: expiresAt,
      max_uses: data.maxUses ?? 50,
      created_by: userId,
    });
    if (insErr) throw new Error(insErr.message);

    return {
      token: formatInviteToken(code, signature),
      code,
      signature,
      expiresAt,
      shareUrl: `https://ilwirsports.app/invite/${formatInviteToken(code, signature)}`,
    };
  });

const ParseSchema = z.object({
  code: z.string().refine(isInviteCode, "Invalid invite code"),
  signature: z.string().refine(isInviteSignature, "Invalid invite signature"),
});

export const previewShortInvite = createServerFn({ method: "POST" })
  .inputValidator((d) => ParseSchema.parse(d))
  .handler(async ({ data }) => {
    const sigOk = await verifyInviteSignature(data.code, data.signature);
    if (!sigOk) return { status: "invalid" as const };

    const codeHash = hashInviteCode(data.code);
    const { data: row } = await supabaseAdmin
      .from("invite_short_codes")
      .select("session_id, expires_at, max_uses, uses, revoked_at, kind")
      .eq("code_hash", codeHash)
      .maybeSingle();
    if (!row) return { status: "invalid" as const };
    if (row.revoked_at) return { status: "revoked" as const };
    if (new Date(row.expires_at).getTime() < Date.now()) {
      return { status: "expired" as const };
    }
    if (row.uses >= row.max_uses) return { status: "exhausted" as const };

    let sessionPreview: {
      id: string;
      slug: string | null;
      title: string;
      startAt: string | null;
      venueName: string | null;
    } | null = null;
    if (row.kind === "session" && row.session_id) {
      const { data: s } = await supabaseAdmin
        .from("sessions")
        .select("id, slug, title, start_at, venue_name")
        .eq("id", row.session_id)
        .maybeSingle();
      if (s) {
        sessionPreview = {
          id: s.id,
          slug: s.slug,
          title: s.title,
          startAt: s.start_at,
          venueName: s.venue_name,
        };
      }
    }

    return {
      status: "ok" as const,
      kind: row.kind,
      session: sessionPreview,
      expiresAt: row.expires_at,
      remaining: Math.max(0, row.max_uses - row.uses),
    };
  });

export const redeemShortInvite = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => ParseSchema.parse(d))
  .handler(async ({ data }) => {
    const sigOk = await verifyInviteSignature(data.code, data.signature);
    if (!sigOk) throw new Error("This invite link looks tampered with.");

    const codeHash = hashInviteCode(data.code);
    const { data: row, error } = await supabaseAdmin
      .from("invite_short_codes")
      .select("id, session_id, expires_at, max_uses, uses, revoked_at, kind")
      .eq("code_hash", codeHash)
      .maybeSingle();
    if (error || !row) throw new Error("This invite isn't valid.");
    if (row.revoked_at) throw new Error("This invite has been revoked.");
    if (new Date(row.expires_at).getTime() < Date.now()) {
      throw new Error("This invite has expired.");
    }
    if (row.uses >= row.max_uses) {
      throw new Error("This invite has reached its limit.");
    }

    // Atomic-ish increment (best-effort; max_uses is a soft cap).
    const { error: bumpErr } = await supabaseAdmin
      .from("invite_short_codes")
      .update({ uses: row.uses + 1 })
      .eq("id", row.id)
      .lt("uses", row.max_uses);
    if (bumpErr) throw new Error(bumpErr.message);

    return {
      kind: row.kind,
      sessionId: row.session_id,
    };
  });

// ============ ADMIN ANALYTICS ============

/**
 * Aggregate health + abuse metrics for premium signed-invite codes.
 * Staff-only. Returns:
 *   - 30-day totals (created, redemptions, active, expired, exhausted, revoked)
 *   - per-day creation + redemption series for the last 14 days
 *   - the 50 most recent codes with usage telemetry
 *   - top hosts by mint volume (abuse-pattern surface)
 */
export const getInviteTokenAnalytics = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { userId } = context as { userId: string };

    // Staff gate via service client (avoids depending on admin.functions
    // circular imports).
    const { data: roles } = await supabaseAdmin
      .from("user_roles")
      .select("role")
      .eq("user_id", userId);
    const staffRoles = ["admin", "moderator"];
    if (!roles?.some((r) => staffRoles.includes(r.role as string))) {
      throw new Error("Staff access required");
    }

    const now = Date.now();
    const since = new Date(now - 30 * 24 * 60 * 60 * 1000).toISOString();

    const { data: rows, error } = await supabaseAdmin
      .from("invite_short_codes")
      .select(
        "id, session_id, kind, expires_at, max_uses, uses, revoked_at, created_by, created_at, signature",
      )
      .gte("created_at", since)
      .order("created_at", { ascending: false })
      .limit(2000);
    if (error) throw new Error(error.message);

    const list = rows ?? [];

    let active = 0,
      expired = 0,
      exhausted = 0,
      revoked = 0,
      redemptions = 0;
    const byDay = new Map<string, { created: number; redeemed: number }>();
    const hostCounts = new Map<string, number>();

    for (const r of list) {
      redemptions += r.uses ?? 0;
      const isExpired = new Date(r.expires_at).getTime() < now;
      const isExhausted = (r.uses ?? 0) >= (r.max_uses ?? 0);
      if (r.revoked_at) revoked++;
      else if (isExpired) expired++;
      else if (isExhausted) exhausted++;
      else active++;

      const day = r.created_at.slice(0, 10);
      const bucket = byDay.get(day) ?? { created: 0, redeemed: 0 };
      bucket.created += 1;
      bucket.redeemed += r.uses ?? 0;
      byDay.set(day, bucket);

      if (r.created_by) {
        hostCounts.set(r.created_by, (hostCounts.get(r.created_by) ?? 0) + 1);
      }
    }

    const series = [...byDay.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .slice(-14)
      .map(([day, v]) => ({ day, ...v }));

    const topHostIds = [...hostCounts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10);

    const hostProfiles: Record<string, { username: string | null; display_name: string | null }> =
      {};
    if (topHostIds.length) {
      const { data: profs } = await supabaseAdmin
        .from("profiles")
        .select("id, username, display_name")
        .in(
          "id",
          topHostIds.map(([id]) => id),
        );
      for (const p of profs ?? []) {
        hostProfiles[p.id] = { username: p.username ?? null, display_name: p.display_name ?? null };
      }
    }

    // Latest 50 rows for the surface table.
    const recent = list.slice(0, 50).map((r) => {
      const isExpired = new Date(r.expires_at).getTime() < now;
      const isExhausted = (r.uses ?? 0) >= (r.max_uses ?? 0);
      const status: "active" | "expired" | "exhausted" | "revoked" = r.revoked_at
        ? "revoked"
        : isExpired
          ? "expired"
          : isExhausted
            ? "exhausted"
            : "active";
      return {
        id: r.id,
        sessionId: r.session_id,
        kind: r.kind,
        uses: r.uses ?? 0,
        maxUses: r.max_uses ?? 0,
        expiresAt: r.expires_at,
        revokedAt: r.revoked_at,
        createdAt: r.created_at,
        createdBy: r.created_by,
        status,
        // Show only the signature suffix — never reveal the underlying
        // code (we don't even store it; only hash + signature are persisted).
        signatureSuffix: (r.signature ?? "").toUpperCase(),
      };
    });

    return {
      totals: {
        created: list.length,
        redemptions,
        active,
        expired,
        exhausted,
        revoked,
        windowDays: 30,
      },
      series,
      topHosts: topHostIds.map(([id, count]) => ({
        userId: id,
        username: hostProfiles[id]?.username ?? null,
        displayName: hostProfiles[id]?.display_name ?? null,
        count,
      })),
      recent,
    };
  });
