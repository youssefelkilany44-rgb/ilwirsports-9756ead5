/**
 * Spec 017 FR-017-23 — payment QR + host payment console for the MCP
 * connector. Same rules as the app:
 *   - updateSessionPaymentQr: QR must come from the private manual-payments
 *     bucket; a fee can never exist without a QR; fee locked once started.
 *   - decidePayment: approve / reject / re-upload, audit row, participant
 *     confirmed on approve, player notified.
 * Authority: session host or ILWIR admin (requireSessionHost).
 */
import type { ToolContext } from "@lovable.dev/mcp-js";
import { supabaseServiceRole } from "@/lib/mcp/tools/_admin";
import { checkSessionPaymentPatch } from "@/lib/session-payment-rules";
import { requireSessionHost, type HostOpError, type HostOpResult } from "@/lib/session-host-ops.server";
import { resolveSessionPlayer } from "@/lib/mcp/session-lineup-mcp";

/** 023 FR-017: a receipt link handed to the host or staff expires after this many seconds (10 minutes). */
export const RECEIPT_LINK_TTL_SECONDS = 600;

const MANUAL_PAYMENTS_RE = /\/storage\/v1\/object\/(sign|public)\/manual-payments\//;

function fail(code: string, message: string): HostOpError {
  return { ok: false, code, message };
}
function ok<T>(data: T): HostOpResult<T> {
  return { ok: true, data };
}

async function audit(sb: any, actor: string, tool: string, sessionId: string, after: Record<string, unknown>) {
  try {
    await sb.from("store_audit_log").insert({
      actor,
      action: `mcp.${tool}`,
      entity: "sessions",
      entity_id: sessionId,
      after: { via: "mcp", ...after },
    });
  } catch {
    /* audit is best-effort */
  }
}

export async function hostSetPaymentQr(
  ctx: ToolContext,
  input: { session_id: string; payment_qr_url?: string | null; fee_myr?: number; dry_run?: boolean },
) {
  const g = await requireSessionHost(ctx, input.session_id);
  if (!g.ok) return g;
  const { sb, session, userId } = g as any;
  if (session.status === "cancelled") return fail("session_cancelled", "This session has been cancelled.");
  const started = session.start_at && Date.parse(session.start_at) <= Date.now();
  const feeCents = input.fee_myr === undefined ? undefined : Math.round(input.fee_myr * 100);
  if (started && feeCents !== undefined && feeCents !== (session.fee_cents ?? 0)) {
    return fail("fee_locked", "This session has started; its fee is locked.");
  }
  if (input.payment_qr_url && !MANUAL_PAYMENTS_RE.test(input.payment_qr_url)) {
    return fail("payment_qr_unverified", "Use the payment_qr_url from host_upload_payment_qr (verified QRs only).");
  }
  const { data: cur } = await sb
    .from("sessions")
    .select("payment_qr_url, fee_cents")
    .eq("id", input.session_id)
    .maybeSingle();
  const check = checkSessionPaymentPatch(
    { fee_cents: cur?.fee_cents ?? 0, payment_qr_url: cur?.payment_qr_url ?? null },
    { fee_cents: feeCents, payment_qr_url: input.payment_qr_url },
  );
  if (!check.ok) return fail("payment_rule", check.reason ?? "Payment setup is not valid.");
  const patch: Record<string, unknown> = {};
  if (input.payment_qr_url !== undefined) {
    patch.payment_qr_url = input.payment_qr_url;
    patch.payment_qr_verified = Boolean(input.payment_qr_url);
  }
  if (feeCents !== undefined) patch.fee_cents = feeCents;
  if (!Object.keys(patch).length) return fail("nothing_to_change", "Nothing to change.");
  if (input.dry_run) {
    return ok({
      dry_run: true,
      session_id: input.session_id,
      would_set: { fee_cents: patch.fee_cents ?? null, payment_qr: patch.payment_qr_url === undefined ? "unchanged" : Boolean(patch.payment_qr_url) },
    });
  }
  const { error } = await sb.from("sessions").update(patch).eq("id", input.session_id);
  if (error) return fail("write_failed", error.message);
  const qrNow = patch.payment_qr_url === undefined ? Boolean(cur?.payment_qr_url) : Boolean(patch.payment_qr_url);
  await sb.from("session_change_log").insert({
    session_id: input.session_id,
    actor_id: userId,
    field: "payment",
    prev_value: cur?.payment_qr_url ? "qr set" : "no qr",
    next_value: qrNow ? "qr set" : "no qr",
    summary: feeCents !== undefined ? `Fee set to RM ${(feeCents / 100).toFixed(2)}.` : "Payment QR updated.",
  });
  await audit(sb, userId, "host_set_payment_qr", input.session_id, { fee_cents: feeCents ?? null, qr: qrNow });
  return ok({ session_id: input.session_id, fee_cents: feeCents ?? cur?.fee_cents ?? 0, payment_qr: qrNow });
}

export async function hostListPayments(
  ctx: ToolContext,
  input: { session_id: string; status?: string; user_id?: string },
) {
  const g = await requireSessionHost(ctx, input.session_id);
  if (!g.ok) return g;
  const { sb, session } = g as any;
  let q = sb
    .from("participant_payments")
    .select(
      "id, user_id, method, status, receipt_ocr_status, receipt_flags, rejection_reason, created_at, approved_at, receipt_path, manual_review_status",
    )
    .eq("session_id", input.session_id)
    .order("created_at", { ascending: false })
    .limit(100);
  if (input.status) q = q.eq("status", input.status);
  if (input.user_id) q = q.eq("user_id", input.user_id);
  const { data, error } = await q;
  if (error) return fail("read_failed", "Could not read payments.");
  const rows = (data ?? []) as Array<Record<string, any>>;
  const ids = Array.from(new Set(rows.map((r) => r.user_id).filter(Boolean)));
  const names: Record<string, string> = {};
  if (ids.length) {
    const { data: profs } = await sb.from("profiles").select("id, display_name, username").in("id", ids);
    for (const p of (profs ?? []) as Array<Record<string, any>>) names[p.id] = p.display_name ?? p.username ?? "Player";
  }
  const counts: Record<string, number> = {};
  for (const r of rows) counts[r.status] = (counts[r.status] ?? 0) + 1;
  return ok({
    session_id: session.id,
    title: session.title,
    fee_cents: session.fee_cents ?? 0,
    counts,
    payments: rows.map((r) => ({
      payment_id: r.id,
      player: names[r.user_id] ?? "Player",
      method: r.method,
      status: r.status,
      approved: r.status === "approved",
      uploaded: Boolean(r.receipt_path),
      needs_review: r.manual_review_status === "needs_review",
      ai_receipt_check: r.receipt_ocr_status ?? null,
      flags: r.receipt_flags ?? null,
      rejection_reason: r.rejection_reason ?? null,
      submitted_at: r.created_at,
    })),
  });
}

/**
 * 023 FR-017 host_find_payment: one player's payments in THIS session, found by exact display name
 * (or user_id). Reuses hostListPayments for the rows, so the same rules and the same output shape apply.
 * An ambiguous name returns the candidate display names and never picks one.
 */
export async function hostFindPayment(
  ctx: ToolContext,
  input: { session_id: string; player_name?: string; user_id?: string },
) {
  const g = await requireSessionHost(ctx, input.session_id);
  if (!g.ok) return g;
  const found = await resolveSessionPlayer(g.sb, input.session_id, input, null);
  if (!found.ok) {
    if (found.code === "player_ambiguous") {
      return ok({ status: "ambiguous", candidates: found.candidates, message: found.message });
    }
    return fail(found.code, found.message);
  }
  const listed = await hostListPayments(ctx, {
    session_id: input.session_id,
    user_id: found.userId,
  });
  if (!listed.ok) return listed;
  return ok({
    status: "found",
    session_id: input.session_id,
    player: found.displayName,
    counts: listed.data.counts,
    payments: listed.data.payments,
  });
}

/**
 * 023 FR-017 host_get_payment_receipt: a short-lived signed link to one receipt image. Host or ILWIR
 * admin only. The read is audited BEFORE the link is returned, and if the audit row cannot be written
 * no link is given (fail closed). The link itself is never stored or logged.
 */
export async function hostGetPaymentReceipt(ctx: ToolContext, input: { payment_id: string }) {
  if (!ctx.isAuthenticated()) return fail("unauthenticated", "Sign in to ILWIR first.");
  const admin = supabaseServiceRole();
  const { data: pay, error: payErr } = await admin
    .from("participant_payments")
    .select("id, session_id, receipt_path")
    .eq("id", input.payment_id)
    .maybeSingle();
  if (payErr) return fail("read_failed", "Could not read the payment.");
  if (!pay) return fail("not_found", "Payment not found.");

  const g = await requireSessionHost(ctx, pay.session_id);
  if (!g.ok) return g;
  const { sb, userId, asAdmin } = g;
  if (!pay.receipt_path) return fail("no_receipt", "This payment has no receipt uploaded.");

  const { data: signed, error: signErr } = await sb.storage
    .from("manual-payments")
    .createSignedUrl(pay.receipt_path, RECEIPT_LINK_TTL_SECONDS);
  if (signErr || !signed?.signedUrl)
    return fail("receipt_unavailable", "Could not create a receipt link. Try again.");

  const { error: auditErr } = await sb.from("store_audit_log").insert({
    actor: userId,
    action: "mcp.host_get_payment_receipt",
    entity: "participant_payments",
    entity_id: pay.id,
    after: {
      via: "mcp",
      session_id: pay.session_id,
      payment_id: pay.id,
      as_admin: asAdmin,
      expires_in_seconds: RECEIPT_LINK_TTL_SECONDS,
    },
  });
  if (auditErr)
    return fail("audit_failed", "Could not record this receipt read, so no link was given.");

  return ok({
    payment_id: pay.id,
    receipt_link: signed.signedUrl,
    expires_in_seconds: RECEIPT_LINK_TTL_SECONDS,
    expires_at: new Date(Date.now() + RECEIPT_LINK_TTL_SECONDS * 1000).toISOString(),
  });
}

export async function hostDecidePayment(
  ctx: ToolContext,
  input: { payment_id: string; decision: "approved" | "rejected" | "reupload_requested"; reason?: string; dry_run?: boolean },
) {
  if (!ctx.isAuthenticated()) return fail("unauthenticated", "Sign in to ILWIR first.");
  if (input.decision !== "approved" && (!input.reason || input.reason.trim().length < 3)) {
    return fail("reason_required", "Give a short reason to reject or ask for a re-upload.");
  }
  const admin = supabaseServiceRole() as any;
  const { data: pay } = await admin
    .from("participant_payments")
    .select("id, session_id, user_id, status")
    .eq("id", input.payment_id)
    .maybeSingle();
  if (!pay) return fail("not_found", "Payment not found.");
  const g = await requireSessionHost(ctx, pay.session_id);
  if (!g.ok) return g;
  const { sb, userId, session } = g as any;
  if (pay.status === input.decision) return ok({ payment_id: pay.id, status: pay.status, deduped: true });
  if (input.dry_run) return ok({ dry_run: true, payment_id: pay.id, from: pay.status, to: input.decision });
  const now = new Date().toISOString();
  const patch: Record<string, unknown> = { status: input.decision, approved_by: userId, approved_at: now };
  if (input.decision !== "approved") patch.rejection_reason = input.reason ?? null;
  const { error } = await sb.from("participant_payments").update(patch).eq("id", pay.id);
  if (error) return fail("write_failed", error.message);
  if (input.decision === "approved") {
    await sb
      .from("session_participants")
      .update({ confirmed_at: now, last_payment_id: pay.id })
      .eq("session_id", pay.session_id)
      .eq("user_id", pay.user_id);
  }
  await sb.from("payment_audit_logs").insert({
    payment_id: pay.id,
    session_id: pay.session_id,
    actor_id: userId,
    action: input.decision,
    previous_status: pay.status,
    new_status: input.decision,
    reason: input.reason ?? null,
  });
  const title =
    input.decision === "approved" ? "Payment approved" : input.decision === "rejected" ? "Payment rejected" : "Re-upload required";
  const body =
    input.decision === "approved"
      ? `Your payment for ${session.title} is verified. You're confirmed.`
      : input.decision === "rejected"
        ? `Your payment proof for ${session.title} could not be verified — ${input.reason}.`
        : `Please upload a clearer payment screenshot for ${session.title} — ${input.reason}.`;
  await sb.from("payment_messages").insert({
    session_id: pay.session_id,
    participant_id: pay.user_id,
    sender_id: userId,
    kind: "system",
    body,
  });
  try {
    const { notifyUsers } = await import("@/lib/notify.server");
    await notifyUsers({
      userIds: [pay.user_id],
      category: "general",
      title,
      body,
      url: `/sessions/${pay.session_id}`,
      source: "mcp.host_decide_payment",
      event: "payment_receipt_decided",
      dedupeKey: `participant_payment:${pay.id}:${input.decision}`,
    } as never);
  } catch (e) {
    console.warn("[hostDecidePayment] notify failed", e);
  }
  await audit(sb, userId, "host_decide_payment", pay.session_id, { payment_id: pay.id, decision: input.decision });
  return ok({ payment_id: pay.id, status: input.decision });
}
