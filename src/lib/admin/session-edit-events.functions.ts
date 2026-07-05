/**
 * Admin-only debug listing of host session edit events
 * (reschedule / venue / cancel) with matching email dispatches +
 * FCM push attempts. Reuses existing tables — no new schema.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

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

const TEMPLATES = [
  "session-rescheduled",
  "venue-update",
  "session-cancelled",
];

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

export const listSessionEditEvents = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { since_hours?: number; limit?: number }) =>
    z
      .object({
        since_hours: z.number().int().min(1).max(24 * 30).optional(),
        limit: z.number().int().min(1).max(500).optional(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { userId } = context as any;
    const { supabaseAdmin } = await import(
      "@/integrations/supabase/client.server"
    );
    const { data: role } = await supabaseAdmin
      .from("user_roles")
      .select("role")
      .eq("user_id", userId)
      .eq("role", "admin")
      .maybeSingle();
    if (!role) throw new Error("Admin access required");

    const sinceH = data.since_hours ?? 24 * 7;
    const since = new Date(Date.now() - sinceH * 60 * 60_000).toISOString();
    const limit = data.limit ?? 100;

    const { data: events, error: evErr } = await supabaseAdmin
      .from("session_change_log")
      .select("session_id, actor_id, field, prev_value, new_value, summary, created_at")
      .in("field", MATERIAL_FIELDS)
      .gte("created_at", since)
      .order("created_at", { ascending: false })
      .limit(limit);
    if (evErr) throw new Error(evErr.message);

    const sessionIds = Array.from(
      new Set((events ?? []).map((e: any) => e.session_id as string)),
    );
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

    const { data: dispatches } = await supabaseAdmin
      .from("session_email_dispatches")
      .select(
        "session_id, template_name, status, reason, recipient_email, recipient_user_id, idempotency_key, created_at",
      )
      .in("template_name", TEMPLATES)
      .gte("created_at", since)
      .in("session_id", sessionIds.length > 0 ? sessionIds : ["00000000-0000-0000-0000-000000000000"]);

    // FCM attempts by recipient_user_id + created_at window
    const { data: pushes } = await supabaseAdmin
      .from("push_dispatch_attempts")
      .select("user_id, ok, invalid_token, created_at, category")
      .gte("created_at", since);

    const result: SessionEditEvent[] = (events ?? []).map((ev: any) => {
      const evTime = new Date(ev.created_at).getTime();
      const evDispatches = (dispatches ?? []).filter((d: any) => {
        if (d.session_id !== ev.session_id) return false;
        const dt = new Date(d.created_at).getTime();
        return Math.abs(dt - evTime) < 5 * 60_000; // within 5 min of edit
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

    return { events: result, since };
  });
