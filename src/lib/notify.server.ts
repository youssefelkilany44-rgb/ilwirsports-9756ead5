/**
 * Central notification dispatcher.
 *
 * Two entry points (both server-only):
 *
 *  1. `enqueueNotification` — wraps the `enqueue_notification` RPC which
 *     enforces preference + Minimal Mode gates, quiet hours, daily caps,
 *     cooldowns, dedupe, and engagement-decay suppression, writing the in-app
 *     notification. When the ladder approves the send it ALSO fans an FCM push
 *     out to the user's devices (the RPC already gated it, so the push is
 *     warranted and non-duplicative). Use this for non-critical notifications
 *     that should respect the full ladder.
 *
 *  2. `notifyUsers` — direct, fire-and-forget dispatch that writes one
 *     `notification_history` row per user and sends FCM via `sendFcmMessage`,
 *     filtering by `profiles_private.notif_<category>` + `notif_minimal_mode`.
 *     Promo and store-drop pushes require explicit consent rows; missing
 *     preference rows fail closed for those categories.
 *     Use this for transactional/event notifications (request approved,
 *     payment status change, MVP awarded, order shipped, etc.) where the
 *     existing engagement ladder is overkill but per-user prefs still apply.
 *
 * NEITHER throws into the caller. Failures are logged to `client_errors`
 * with source='notify' so calling business logic (a session join, an
 * order update, etc.) is never blocked by FCM downtime.
 */
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { reservePromoDeliverySlots } from "@/lib/promo-reservations.server";
import { sendFcmMessage, fcmConfigStatus } from "@/lib/fcm.server";
import { sendTransactionalEmailServer } from "@/lib/email/send.server";
import { getEventByName } from "@/lib/notification-events";

export type NotificationCategory =
  | "system"
  | "session_reminder"
  | "host_op"
  | "club"
  | "tournament"
  | "mvp"
  | "weather"
  | "admin_broadcast"
  | "promo"
  | "security"
  | "achievement";

export type EnqueueArgs = {
  userId: string;
  category: NotificationCategory;
  type: string;
  title: string;
  body?: string | null;
  link?: string | null;
  dedupKey?: string | null;
  priority?: number;
  campaignId?: string | null;
  metadata?: Record<string, unknown>;
};

export type EnqueueResult =
  | { sent: true; notificationId: string }
  | { sent: false; reason: string };

export async function enqueueNotification(args: EnqueueArgs): Promise<EnqueueResult> {
  const context = {
    userId: args.userId,
    category: args.category,
    type: args.type,
    dedupKey: args.dedupKey ?? null,
  };
  try {
    const { data, error } = await supabaseAdmin.rpc("enqueue_notification", {
      _user_id: args.userId,
      _category: args.category,
      _type: args.type,
      _title: args.title,
      _body: args.body ?? undefined,
      _link: args.link ?? undefined,
      _dedup_key: args.dedupKey ?? undefined,
      _priority: Math.max(1, Math.min(10, Math.round(args.priority ?? 5))),
      _campaign_id: args.campaignId ?? undefined,
      _metadata: (args.metadata ?? {}) as never,
    });
    if (error) {
      // A permission/schema/provider error must remain visible after the
      // caller's best-effort warning has scrolled away. Do not log title/body.
      await logNotifyFailure("enqueue_rpc", error.message, context);
      return { sent: false, reason: `rpc_error:${error.message}` };
    }
    const row = data as { sent?: boolean; reason?: string; notification_id?: string } | null;
    if (row?.sent && row.notification_id) {
      // The RPC already recorded the in-app notification and applied the FULL
      // ladder (per-category prefs, quiet hours, daily caps, cooldowns, dedupe,
      // engagement-decay). A `sent:true` therefore means a device push is both
      // warranted and non-duplicative — so deliver it. Without this, enqueue
      // notifications (session reminders, weather alerts, host ops, waitlist
      // promotions, …) only ever reached the in-app bell and never buzzed a
      // phone, despite every caller documenting "fan a push out". Best-effort:
      // a push failure never changes the enqueue result.
      await pushEnqueuedToDevices({
        userId: args.userId,
        title: args.title,
        body: args.body ?? null,
        link: args.link ?? null,
        notificationId: row.notification_id,
        category: args.category,
        metadata: args.metadata,
      });
      return { sent: true, notificationId: row.notification_id };
    }
    return { sent: false, reason: row?.reason ?? "unknown" };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    await logNotifyFailure("enqueue_rpc", message, context);
    return { sent: false, reason: `rpc_exception:${message}` };
  }
}

/**
 * Deliver an FCM push for an already-gated enqueue notification. The in-app
 * `notifications` row is the source of truth (written by the RPC); this only
 * fans the SAME event out to the user's registered devices, carrying the
 * notification id for click tracking. Never throws; drops invalid tokens.
 */
async function pushEnqueuedToDevices(args: {
  userId: string;
  title: string;
  body: string | null;
  link: string | null;
  notificationId: string;
  category: NotificationCategory;
  metadata?: Record<string, unknown>;
}): Promise<void> {
  try {
    // Skip the token query entirely when FCM isn't configured on this server.
    const status = fcmConfigStatus();
    if (!status.serviceAccount || !status.projectId) return;

    // Lane C: urgent attendance checks carry one-tap YES / RELEASE SPOT
    // actions (server-minted signed URLs). Gated on the caller EXPLICITLY
    // flagging rsvp_ask / reconfirm_ask in metadata — never inferred from
    // copy, never attached to other categories. Best-effort: mint failure
    // falls back to the plain push below.
    const md = args.metadata ?? {};
    const sessionId = typeof md.session_id === "string" ? md.session_id : null;
    const rsvpAsk = md.rsvp_ask === true;
    const reconfirmAsk = md.reconfirm_ask === true;
    const isUrgentAttendance =
      args.category === "session_reminder" && !!sessionId && (rsvpAsk || reconfirmAsk);
    let yesUrl: string | null = null;
    let releaseUrl: string | null = null;
    if (isUrgentAttendance && sessionId) {
      try {
        const { mintRsvpActionPair } = await import("@/lib/signed-action.server");
        const pair = await mintRsvpActionPair({
          userId: args.userId,
          sessionId,
          // Cover the window the ask belongs to (24h ask needs a day+).
          ttlSeconds: rsvpAsk ? 30 * 3600 : 4 * 3600,
        });
        yesUrl = pair.yesUrl;
        releaseUrl = pair.releaseUrl;
      } catch {
        /* fall through to plain push */
      }
    }

    const { data, error } = await supabaseAdmin
      .from("fcm_tokens")
      .select("token")
      .eq("user_id", args.userId);
    if (error) throw new Error(error.message);
    const toks = (data ?? []) as Array<{ token: string }>;
    if (toks.length === 0) return;

    const invalid: string[] = [];
    const batchSize = 20;
    for (let i = 0; i < toks.length; i += batchSize) {
      const slice = toks.slice(i, i + batchSize);
      const results = await Promise.all(
        slice.map((t) =>
          sendFcmMessage({
            token: t.token,
            title: args.title,
            body: args.body ?? "",
            url: args.link ?? null,
            notificationId: args.notificationId,
            category: args.category,
            sessionId: isUrgentAttendance ? sessionId : null,
            urgent: isUrgentAttendance && !!(yesUrl || releaseUrl),
            rsvpAsk: isUrgentAttendance && rsvpAsk,
            reconfirmAsk: isUrgentAttendance && reconfirmAsk,
            yesUrl,
            releaseUrl,
          }).catch(() => ({ ok: false, status: 0, invalidToken: false }) as const),
        ),
      );
      results.forEach((r, idx) => {
        if ((r as { invalidToken?: boolean }).invalidToken) invalid.push(slice[idx].token);
      });
    }
    if (invalid.length > 0) {
      await supabaseAdmin
        .from("fcm_tokens")
        .delete()
        .in("token", invalid)
        .then(
          () => undefined,
          () => undefined,
        );
    }
  } catch (e) {
    await logNotifyFailure("enqueue_push", (e as Error)?.message ?? String(e), {
      userId: args.userId,
      category: args.category,
    });
  }
}

export async function enqueueMany(
  userIds: string[],
  base: Omit<EnqueueArgs, "userId">,
): Promise<{ sent: number; skipped: number }> {
  let sent = 0;
  let skipped = 0;
  const batchSize = 25;
  for (let i = 0; i < userIds.length; i += batchSize) {
    const chunk = userIds.slice(i, i + batchSize);
    const results = await Promise.all(
      chunk.map((uid) => enqueueNotification({ ...base, userId: uid })),
    );
    for (const r of results) {
      if (r.sent) sent += 1;
      else skipped += 1;
    }
  }
  return { sent, skipped };
}

// ---------------------------------------------------------------------------
// notifyUsers — direct dispatch path (TASK 1)
// ---------------------------------------------------------------------------

/** Push-dispatch categories — must map to a `notif_<category>` column in
 * `profiles_private`. Aligns with the cron drainer in
 * `src/routes/api.public.push-dispatch.ts`. */
export type NotifyCategory =
  | "sessions"
  | "clubs"
  | "messages"
  | "mentions"
  | "nearby"
  | "drops"
  | "achievements"
  | "promos"
  | "orders"
  | "deen"
  | "host_updates"
  | "referrals"
  | "general";

const CRITICAL_CATEGORIES = new Set<NotifyCategory>(["messages", "mentions", "sessions"]);

type NotifyArgs = {
  userIds: string[];
  category: NotifyCategory;
  title: string;
  body: string;
  url?: string | null;
  imageUrl?: string | null;
  iconUrl?: string | null;
  /** Optional caller tag — included in client_errors metadata on failure. */
  source?: string;
  /**
   * Idempotency key. When set, the unique partial index on
   * (user_id, dedupe_key) ensures ONE history row per user per logical
   * event, and only that first row triggers an FCM push. Re-invocations
   * are silently no-ops.
   * Convention: `<flow>:<entity_id>[:<state>]`
   *  e.g. `session_request_decided:<request_id>:approved`,
   *       `payment_status:<payment_id>:paid`,
   *       `order_status:<order_id>:shipped`,
   *       `club_announcement:<announcement_id>`,
   *       `mvp_awarded:<award_id>`,
   *       `dm:<thread_id>:<message_id>`.
   */
  dedupeKey?: string | null;
  /**
   * Optional registry event name. When set, notifyUsers will:
   *  - look up the event in NOTIFICATION_EVENTS,
   *  - apply its `emailTemplate` for users with zero active fcm_tokens,
   *  - record the event in the `source` breadcrumb.
   * Per-event preference checks still go through `category`.
   */
  event?: string;
  /**
   * Per-recipient template data for the email fallback. Called only for
   * users that end up on the email path. Defaults to `{ title, body, url }`.
   */
  emailDataBuilder?: (userId: string) => Record<string, unknown>;
  /** Caller sends its own independent email leg for this event. */
  suppressEmailFallback?: boolean;
  /** R164: Optional FCM TTL in seconds (bounded for time-sensitive reminders). */
  ttlSeconds?: number;
  /** R164: Optional collapse tag so reminders replace rather than stack. */
  tag?: string | null;
  /** R164: Optional epoch-ms expiry timestamp checked by SW to drop late queued pushes. */
  expiresAtMs?: number | null;
};

export type NotifyStep = {
  step: string;
  ok: boolean;
  detail?: string;
};

export type NotifyResult = {
  ok: boolean;
  attempted: number;
  history: number;
  tokens: number;
  pushed: number;
  emailed: number;
  skipped: number;
  failed: number;
  steps: NotifyStep[];
};

async function logNotifyFailure(source: string, message: string, ctx?: unknown) {
  try {
    await supabaseAdmin.from("client_errors").insert({
      source: "notify",
      message: `[${source}] ${message}`,
      // F-011: the column is `context` (jsonb). `metadata` does not exist, so
      // every notify failure was silently rejected and never surfaced.
      context: (ctx ?? {}) as never,
    } as never);
  } catch {
    // last-resort: don't escalate
    console.error("[notify] client_errors insert failed", source, message);
  }
}

type Prefs = {
  id: string;
  notif_minimal_mode: boolean | null;
  notif_sessions: boolean | null;
  notif_clubs: boolean | null;
  notif_messages: boolean | null;
  notif_mentions: boolean | null;
  notif_nearby: boolean | null;
  notif_drops: boolean | null;
  notif_achievements: boolean | null;
  notif_promos?: boolean | null;
  notif_orders?: boolean | null;
  notif_deen?: boolean | null;
  notif_host_updates?: boolean | null;
  notif_referrals?: boolean | null;
};

export function allowsCategory(p: Prefs | undefined, category: NotifyCategory): boolean {
  if ((category === "promos" || category === "drops") && p?.notif_promos !== true) return false;
  if (category === "drops" && p?.notif_drops !== true) return false;
  if (!p) return true; // no row → defaults allow
  if (p.notif_minimal_mode && !CRITICAL_CATEGORIES.has(category)) return false;
  const key = `notif_${category}` as keyof Prefs;
  if (key in p && p[key] === false) return false;
  return true;
}

/**
 * Fire-and-forget transactional push.
 *
 * Always returns a NotifyResult — never throws. On any internal error the
 * caller's flow proceeds and the failure is recorded in `client_errors`
 * with source='notify' so it surfaces in /admin/errors.
 */
export async function notifyUsers(args: NotifyArgs): Promise<NotifyResult> {
  const source = args.source ?? "notifyUsers";
  const result: NotifyResult = {
    ok: false,
    attempted: args.userIds.length,
    history: 0,
    tokens: 0,
    pushed: 0,
    emailed: 0,
    skipped: 0,
    failed: 0,
    steps: [],
  };
  const uniqueIds = Array.from(new Set(args.userIds.filter((u) => !!u)));
  if (uniqueIds.length === 0) {
    result.ok = true;
    result.steps.push({ step: "input", ok: true, detail: "no recipients" });
    return result;
  }

  // -------- Step 1: per-user prefs ---------------------------------------
  let prefsByUser = new Map<string, Prefs>();
  try {
    const { data, error } = await supabaseAdmin
      .from("profiles_private")
      .select(
        "id,notif_minimal_mode,notif_sessions,notif_clubs,notif_messages,notif_mentions,notif_nearby,notif_drops,notif_achievements,notif_promos,notif_orders,notif_deen,notif_host_updates,notif_referrals",
      )
      .in("id", uniqueIds);
    if (error) throw new Error(error.message);
    for (const p of (data ?? []) as Prefs[]) prefsByUser.set(p.id, p);
    result.steps.push({
      step: "load_prefs",
      ok: true,
      detail: `${prefsByUser.size}/${uniqueIds.length}`,
    });
  } catch (e) {
    const msg = (e as Error)?.message ?? String(e);
    result.steps.push({ step: "load_prefs", ok: false, detail: msg });
    await logNotifyFailure(source, `load_prefs: ${msg}`, { args });
    // Missing preferences keep the legacy default for other categories;
    // allowsCategory fails closed for promos, which require explicit opt-in.
    prefsByUser = new Map();
  }

  const dedupeKey = args.dedupeKey?.trim() ?? "";
  const isStoreLaunch =
    args.event === "store_launch" || source === "store.launch" || dedupeKey.startsWith("store_launch:");
  let eligibleIds = uniqueIds.filter((id) => {
    const preferences = prefsByUser.get(id);
    if (!allowsCategory(preferences, args.category)) return false;
    return !isStoreLaunch || (preferences?.notif_promos === true && preferences.notif_drops === true);
  });
  result.skipped = uniqueIds.length - eligibleIds.length;
  if (eligibleIds.length === 0) {
    result.ok = true;
    result.steps.push({ step: "filter_prefs", ok: true, detail: "all filtered" });
    return result;
  }

  // All promo sends use the same serialized recipient cap and durable event
  // reservation as the campaign dispatcher and enqueue_notification RPC.
  // A reservation is retained after any later history/provider uncertainty.
  if (args.category === "promos" || args.category === "drops" || isStoreLaunch) {
    const eventKey = dedupeKey.startsWith("store_launch:")
      ? dedupeKey
      : dedupeKey.length > 0
        ? `enqueue:${dedupeKey}`
        : null;
    if (!eventKey) {
      result.steps.push({ step: "reserve_promo", ok: false, detail: "idempotency_key_required" });
      await logNotifyFailure(source, "promo reservation requires a stable event key", { args });
      result.failed = eligibleIds.length;
      result.skipped += eligibleIds.length;
      return result;
    }

    try {
      const reservations = await reservePromoDeliverySlots({
        p_user_ids: eligibleIds,
        p_event_key: eventKey,
        p_source: source === "store.launch" ? "store_launch_direct" : "enqueue_notification",
        p_campaign_id: undefined,
        p_require_store_drops: args.category === "drops" || isStoreLaunch,
      });
      const allowedIds = new Set(
        reservations
          .filter((row) => row.allowed === true && row.reason === "reserved")
          .map((row) => row.user_id)
          .filter((id): id is string => typeof id === "string"),
      );
      const missingIds = eligibleIds.filter(
        (id) => !reservations.some((row) => row.user_id === id),
      );
      if (missingIds.length > 0) throw new Error("promo_reservation_result_incomplete");
      result.skipped += eligibleIds.length - allowedIds.size;
      eligibleIds = eligibleIds.filter((id) => allowedIds.has(id));
      result.steps.push({
        step: "reserve_promo",
        ok: true,
        detail: `${allowedIds.size} reserved, ${reservations.length - allowedIds.size} skipped`,
      });
    } catch (e) {
      const msg = (e as Error)?.message ?? String(e);
      result.steps.push({ step: "reserve_promo", ok: false, detail: msg });
      await logNotifyFailure(source, `reserve_promo: ${msg}`, { args });
      result.failed = eligibleIds.length;
      result.skipped += eligibleIds.length;
      return result;
    }
    if (eligibleIds.length === 0) {
      result.ok = true;
      return result;
    }
  }

  // -------- Step 2: history rows (idempotent on dedupe_key) --------------
  const historyByUser = new Map<string, string>();
  try {
    const rows = eligibleIds.map((uid) => ({
      user_id: uid,
      title: args.title,
      body: args.body,
      url: args.url ?? null,
      image_url: args.imageUrl ?? null,
      icon_url: args.iconUrl ?? null,
      category: args.category,
      status: "delivered",
      dedupe_key: args.dedupeKey ?? null,
    }));
    // With a dedupeKey we upsert+ignoreDuplicates so the unique index
    // `notification_history_user_dedupe_full_uidx (user_id, dedupe_key)`
    // silently drops repeats. It MUST stay non-partial: PostgREST cannot
    // target a partial index from onConflict (F-011, 2026-10-05 — every
    // dedupe-keyed notification was being rejected). NULL keys never
    // conflict. .select() returns ONLY the rows actually inserted —
    // i.e. recipients that should receive an FCM push this time.
    const q = args.dedupeKey
      ? supabaseAdmin
          .from("notification_history")
          .upsert(rows as never, {
            onConflict: "user_id,dedupe_key",
            ignoreDuplicates: true,
          })
          .select("id,user_id")
      : supabaseAdmin
          .from("notification_history")
          .insert(rows as never)
          .select("id,user_id");
    const { data, error } = await q;
    if (error) throw new Error(error.message);
    for (const r of (data ?? []) as Array<{ id: string; user_id: string }>) {
      historyByUser.set(r.user_id, r.id);
    }
    result.history = historyByUser.size;
    const dedupedOut = eligibleIds.length - historyByUser.size;
    if (dedupedOut > 0) result.skipped += dedupedOut;
    result.steps.push({
      step: "insert_history",
      ok: true,
      detail: `${result.history} new${dedupedOut > 0 ? `, ${dedupedOut} deduped` : ""}`,
    });
    if (historyByUser.size === 0) {
      result.ok = true;
      result.steps.push({ step: "send_fcm", ok: true, detail: "all deduped" });
      return result;
    }
  } catch (e) {
    const msg = (e as Error)?.message ?? String(e);
    result.steps.push({ step: "insert_history", ok: false, detail: msg });
    await logNotifyFailure(source, `insert_history: ${msg}`, { args });
    return result; // can't proceed without history rows
  }

  // -------- Step 3: tokens ------------------------------------------------
  let tokens: Array<{ user_id: string; token: string; platform: string | null }> = [];
  try {
    const { data, error } = await supabaseAdmin
      .from("fcm_tokens")
      .select("user_id,token,platform")
      .in("user_id", Array.from(historyByUser.keys()));
    if (error) throw new Error(error.message);
    tokens = (data ?? []) as Array<{ user_id: string; token: string; platform: string | null }>;
    result.tokens = tokens.length;
    result.steps.push({
      step: "load_tokens",
      ok: true,
      detail: `${tokens.length} device(s)`,
    });
  } catch (e) {
    const msg = (e as Error)?.message ?? String(e);
    result.steps.push({ step: "load_tokens", ok: false, detail: msg });
    await logNotifyFailure(source, `load_tokens: ${msg}`, { args });
    // history was written — still partial success
    result.ok = result.history > 0;
    return result;
  }

  // -------- Step 3b: email fallback for users with zero tokens -----------
  // Mutually exclusive with push — a user receives EITHER push OR email
  // for the same event, never both.
  const tokenUserIds = new Set(tokens.map((t) => t.user_id));
  const emailFallbackUserIds = Array.from(historyByUser.keys()).filter(
    (uid) => !tokenUserIds.has(uid),
  );
  const eventDef = args.event ? getEventByName(args.event) : undefined;
  const emailTemplate = eventDef?.emailTemplate ?? null;

  if (
    emailFallbackUserIds.length > 0 &&
    emailTemplate &&
    !args.suppressEmailFallback &&
    args.category !== "promos" &&
    args.category !== "drops"
  ) {
    try {
      const emailByUser = new Map<string, string>();
      for (const uid of emailFallbackUserIds) {
        const { data } = await supabaseAdmin.auth.admin.getUserById(uid);
        const e = data?.user?.email ?? null;
        if (e) emailByUser.set(uid, e);
      }
      for (const uid of emailFallbackUserIds) {
        const to = emailByUser.get(uid);
        if (!to) continue;
        const templateData = args.emailDataBuilder
          ? args.emailDataBuilder(uid)
          : { title: args.title, body: args.body, url: args.url ?? null };
        const r = await sendTransactionalEmailServer({
          templateName: emailTemplate,
          recipientEmail: to,
          templateData,
          idempotencyKey: args.dedupeKey ? `${args.dedupeKey}:${uid}` : undefined,
        });
        if (r.sent) result.emailed += 1;
      }
      result.steps.push({
        step: "email_fallback",
        ok: true,
        detail: `${result.emailed}/${emailFallbackUserIds.length} via ${emailTemplate}`,
      });
    } catch (e) {
      const msg = (e as Error)?.message ?? String(e);
      result.steps.push({ step: "email_fallback", ok: false, detail: msg });
      await logNotifyFailure(source, `email_fallback: ${msg}`, { args });
    }
  } else if (emailFallbackUserIds.length > 0) {
    result.steps.push({
      step: "email_fallback",
      ok: true,
      detail: args.suppressEmailFallback
        ? `${emailFallbackUserIds.length} user(s) handled by caller email leg`
        : (args.category === "promos" || args.category === "drops")
          ? `${emailFallbackUserIds.length} user(s) require the compliant marketing dispatcher`
          : `${emailFallbackUserIds.length} user(s) with no devices; no template configured`,
    });
  }

  if (tokens.length === 0) {
    result.ok = true;
    result.steps.push({ step: "send_fcm", ok: true, detail: "no devices" });
    return result;
  }

  // -------- Step 4: FCM send (batched, never throws) ---------------------
  const dropTokens: string[] = [];
  const failedHistoryIds: string[] = [];
  const batchSize = 20;
  for (let i = 0; i < tokens.length; i += batchSize) {
    const slice = tokens.slice(i, i + batchSize);
    const sendResults = await Promise.all(
      slice.map((row) =>
        sendFcmMessage({
          token: row.token,
          title: args.title,
          body: args.body,
          url: args.url ?? null,
          imageUrl: args.imageUrl ?? null,
          iconUrl: args.iconUrl ?? null,
          notificationId: historyByUser.get(row.user_id) ?? null,
          category: args.category,
          ttlSeconds: args.ttlSeconds,
          tag: args.tag ?? null,
          expiresAtMs: args.expiresAtMs ?? null,
        })
          .then((r) => ({ row, r }))
          .catch((err) => ({
            row,
            r: { ok: false, status: 0, error: String(err?.message ?? err) } as const,
          })),
      ),
    );
    const attemptRows: Array<Record<string, unknown>> = [];
    for (const { row, r } of sendResults) {
      if (r.ok) {
        result.pushed += 1;
      } else {
        result.failed += 1;
        if ((r as { invalidToken?: boolean }).invalidToken) dropTokens.push(row.token);
        const hid = historyByUser.get(row.user_id);
        if (hid) failedHistoryIds.push(hid);
      }
      const rr = r as { ok: boolean; status?: number; error?: string; invalidToken?: boolean };
      attemptRows.push({
        user_id: row.user_id,
        token_tail: row.token.slice(-12),
        platform: row.platform ?? null,
        category: args.category,
        title: args.title?.slice(0, 200) ?? null,
        source,
        ok: rr.ok,
        status_code: rr.status ?? null,
        error: rr.error ? String(rr.error).slice(0, 400) : null,
        invalid_token: !!rr.invalidToken,
        notification_id: historyByUser.get(row.user_id) ?? null,
      });
    }
    if (attemptRows.length > 0) {
      await supabaseAdmin
        .from("push_dispatch_attempts")
        .insert(attemptRows as never)
        .then(
          () => undefined,
          () => undefined,
        );
    }
  }

  if (failedHistoryIds.length > 0) {
    await supabaseAdmin
      .from("notification_history")
      .update({ status: "failed" } as never)
      .in("id", failedHistoryIds)
      .then(
        () => undefined,
        () => undefined,
      );
  }
  if (dropTokens.length > 0) {
    await supabaseAdmin
      .from("fcm_tokens")
      .delete()
      .in("token", dropTokens)
      .then(
        () => undefined,
        () => undefined,
      );
  }

  result.steps.push({
    step: "send_fcm",
    ok: result.failed === 0,
    detail: `pushed=${result.pushed} failed=${result.failed} dropped=${dropTokens.length}`,
  });
  result.ok = result.history > 0; // history is the source of truth
  return result;
}

/** Convenience: notify a single user. */
export function notifyUser(
  userId: string,
  rest: Omit<NotifyArgs, "userIds">,
): Promise<NotifyResult> {
  return notifyUsers({ ...rest, userIds: [userId] });
}
