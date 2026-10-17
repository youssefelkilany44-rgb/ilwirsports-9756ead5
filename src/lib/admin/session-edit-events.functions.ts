/**
 * Admin-only debug listing of host session edit events
 * (reschedule / venue / cancel) with matching email dispatches +
 * FCM push attempts. Reuses existing tables — no new schema.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { ADMIN_AUTHORITY_ROLES } from "@/lib/admin-authority-roles";

const MATERIAL_FIELDS = [
  "start_at",
  "end_at",
  "venue_id",
  "venue_name",
  "venue_address",
  "venue_city",
  "lat",
  "lng",
  "venue_type",
  "status", // cancellation
];

const TEMPLATES = ["session-rescheduled", "venue-update", "session-cancelled"];

export type SessionEditEvent = {
  session_id: string;
  session_title: string | null;
  actor_id: string;
  field: string;
  prev_value: string | null;
  new_value: string | null;
  summary: string;
  created_at: string;
  dispatches: {
    template_name: string;
    status: string;
    reason: string | null;
    recipient_email: string | null;
    recipient_user_id: string | null;
    idempotency_key: string | null;
    created_at: string;
  }[];
  fcm: {
    total: number;
    ok: number;
    failed: number;
    invalid_token: number;
  };
};

const EVENT_TYPES = {
  reschedule: ["start_at", "end_at"],
  venue: ["venue_id", "venue_name", "venue_address", "venue_city", "lat", "lng", "venue_type"],
  cancel: ["status"],
} as const;

export const listSessionEditEvents = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    (d: {
      since_iso?: string;
      until_iso?: string;
      since_hours?: number;
      session_id?: string;
      event_type?: "reschedule" | "venue" | "cancel";
      template?: "session-rescheduled" | "venue-update" | "session-cancelled";
      player?: string;
      page?: number;
      page_size?: number;
    }) =>
      z
        .object({
          since_iso: z.string().datetime().optional(),
          until_iso: z.string().datetime().optional(),
          since_hours: z
            .number()
            .int()
            .min(1)
            .max(24 * 90)
            .optional(),
          session_id: z.string().uuid().optional(),
          event_type: z.enum(["reschedule", "venue", "cancel"]).optional(),
          template: z.enum(["session-rescheduled", "venue-update", "session-cancelled"]).optional(),
          player: z.string().max(255).optional(),
          page: z.number().int().min(1).max(1000).optional(),
          page_size: z.number().int().min(1).max(200).optional(),
        })
        .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { userId } = context as any;
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: role } = await supabaseAdmin
      .from("user_roles")
      .select("role")
      .eq("user_id", userId)
      .in("role", ADMIN_AUTHORITY_ROLES)
      .maybeSingle();
    if (!role) throw new Error("Admin access required");

    const since =
      data.since_iso ??
      new Date(Date.now() - (data.since_hours ?? 24 * 7) * 60 * 60_000).toISOString();
    const until = data.until_iso ?? new Date().toISOString();

    const fields = data.event_type ? [...EVENT_TYPES[data.event_type]] : MATERIAL_FIELDS;

    const page = data.page ?? 1;
    const pageSize = data.page_size ?? 50;
    const from = (page - 1) * pageSize;
    const to = from + pageSize - 1;

    // Total count for pagination.
    let countQ = supabaseAdmin
      .from("session_change_log")
      .select("session_id", { count: "exact", head: true })
      .in("field", fields)
      .gte("created_at", since)
      .lte("created_at", until);
    if (data.session_id) countQ = countQ.eq("session_id", data.session_id);
    const { count: total } = await countQ;

    let evQ = supabaseAdmin
      .from("session_change_log")
      .select("session_id, actor_id, field, prev_value, new_value, summary, created_at")
      .in("field", fields)
      .gte("created_at", since)
      .lte("created_at", until)
      .order("created_at", { ascending: false })
      .range(from, to);
    if (data.session_id) evQ = evQ.eq("session_id", data.session_id);
    const { data: events, error: evErr } = await evQ;
    if (evErr) throw new Error(evErr.message);

    const sessionIds = Array.from(new Set((events ?? []).map((e: any) => e.session_id as string)));
    const titleBySession = new Map<string, string | null>();
    if (sessionIds.length > 0) {
      const { data: sess } = await supabaseAdmin
        .from("sessions")
        .select("id, title")
        .in("id", sessionIds);
      for (const s of sess ?? []) {
        titleBySession.set((s as any).id, (s as any).title ?? null);
      }
    }

    let dispQ = supabaseAdmin
      .from("session_email_dispatches")
      .select(
        "session_id, template_name, status, reason, recipient_email, recipient_user_id, idempotency_key, created_at",
      )
      .in("template_name", data.template ? [data.template] : TEMPLATES)
      .gte("created_at", since)
      .lte("created_at", until)
      .in(
        "session_id",
        sessionIds.length > 0 ? sessionIds : ["00000000-0000-0000-0000-000000000000"],
      );
    if (data.player) {
      const p = data.player.trim();
      // UUID → recipient_user_id; otherwise treat as email substring.
      if (/^[0-9a-f-]{36}$/i.test(p)) dispQ = dispQ.eq("recipient_user_id", p);
      else dispQ = dispQ.ilike("recipient_email", `%${p.toLowerCase()}%`);
    }
    const { data: dispatches } = await dispQ;

    const { data: pushes } = await supabaseAdmin
      .from("push_dispatch_attempts")
      .select("user_id, ok, invalid_token, created_at, category")
      .gte("created_at", since)
      .lte("created_at", until);

    const result: SessionEditEvent[] = (events ?? []).map((ev: any) => {
      const evTime = new Date(ev.created_at).getTime();
      const evDispatches = (dispatches ?? []).filter((d: any) => {
        if (d.session_id !== ev.session_id) return false;
        const dt = new Date(d.created_at).getTime();
        return Math.abs(dt - evTime) < 5 * 60_000;
      });
      const recipUserIds = new Set(
        evDispatches
          .map((d: any) => d.recipient_user_id as string | null)
          .filter(Boolean) as string[],
      );
      const fcmRows = (pushes ?? []).filter((p: any) => {
        if (!recipUserIds.has(p.user_id)) return false;
        const dt = new Date(p.created_at).getTime();
        return Math.abs(dt - evTime) < 5 * 60_000;
      });
      const fcm = {
        total: fcmRows.length,
        ok: fcmRows.filter((r: any) => r.ok).length,
        failed: fcmRows.filter((r: any) => !r.ok).length,
        invalid_token: fcmRows.filter((r: any) => r.invalid_token).length,
      };
      return {
        session_id: ev.session_id,
        session_title: titleBySession.get(ev.session_id) ?? null,
        actor_id: ev.actor_id,
        field: ev.field,
        prev_value: ev.prev_value,
        new_value: ev.new_value,
        summary: ev.summary,
        created_at: ev.created_at,
        dispatches: evDispatches as any,
        fcm,
      };
    });

    // If a player/template filter was applied, drop events that no longer
    // have any matching dispatch rows (event exists but not for this player).
    const filtered =
      data.player || data.template ? result.filter((r) => r.dispatches.length > 0) : result;

    return {
      events: filtered,
      since,
      until,
      page,
      page_size: pageSize,
      total: total ?? 0,
    };
  });
