/**
 * Admin-only test endpoint to simulate the 24h prep / 3h arrival
 * cron windows against a single session, end-to-end. Useful for
 * verifying templates, cadence behavior, and the email pipeline
 * without waiting for the real cron to fire.
 *
 * Auth: either a logged-in admin (JWT in Authorization header) OR
 * the project anon `apikey` header (cron-pattern fallback for ops).
 *
 * Dispatches are logged with source='test', window_key='test:24h'|'test:3h',
 * is_test=true so they're trivially filterable in the dashboard.
 */
import { createFileRoute } from "@tanstack/react-router";
import { createClient } from "@supabase/supabase-js";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { requireCronAuth } from "@/lib/cron-auth.server";
import { runEmailReminders } from "./session-reminders";
import { ADMIN_AUTHORITY_ROLES } from "@/lib/admin-authority-roles";

const ALLOWED_WINDOWS = ["24h", "3h", "both"] as const;
const EMAIL_TEMPLATE_BY_WINDOW: Record<"24h" | "3h", string> = {
  "24h": "session-prep",
  "3h": "session-arrival",
};

export const Route = createFileRoute("/api/public/hooks/session-reminders-test")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        // ---- AuthN: admin JWT OR cron Bearer secret
        let isAuthorized = false;
        const authHeader = request.headers.get("authorization");
        const cronGate = await requireCronAuth(request);
        if (!cronGate) {
          isAuthorized = true;
        } else if (authHeader?.startsWith("Bearer ")) {
          try {
            const token = authHeader.slice("Bearer ".length);
            const userClient = createClient(
              process.env.SUPABASE_URL!,
              process.env.SUPABASE_PUBLISHABLE_KEY!,
              { global: { headers: { Authorization: `Bearer ${token}` } } },
            );
            const { data: u } = await userClient.auth.getUser();
            const uid = u?.user?.id;
            if (uid) {
              const { data: role } = await supabaseAdmin
                .from("user_roles")
                .select("role")
                .eq("user_id", uid)
                .in("role", ADMIN_AUTHORITY_ROLES)
                .maybeSingle();
              if (role) isAuthorized = true;
            }
          } catch {
            /* fallthrough */
          }
        }
        if (!isAuthorized) {
          return new Response("Unauthorized", { status: 401 });
        }

        let body: any;
        try {
          body = await request.json();
        } catch {
          return Response.json({ ok: false, error: "Invalid JSON body" }, { status: 400 });
        }
        const sessionId: string | undefined = body?.session_id;
        const windowParam: string = String(body?.window ?? "both");
        const targetEmail: string | undefined = body?.target_email;
        if (!sessionId || !ALLOWED_WINDOWS.includes(windowParam as any)) {
          return Response.json(
            { ok: false, error: "session_id and window=24h|3h|both required" },
            { status: 400 },
          );
        }

        const { data: session, error: sErr } = await supabaseAdmin
          .from("sessions")
          .select("id, title, start_at, host_id")
          .eq("id", sessionId)
          .maybeSingle();
        if (sErr || !session) {
          return Response.json({ ok: false, error: "Session not found" }, { status: 404 });
        }

        // Recipients: host + active participants (or single override when target_email is set)
        let recipientIds: string[] = [];
        if (targetEmail && session.host_id) {
          recipientIds = [session.host_id];
        } else {
          const ids = new Set<string>();
          if (session.host_id) ids.add(session.host_id);
          const { data: parts } = await supabaseAdmin
            .from("session_participants")
            .select("user_id, status, moderation_status")
            .eq("session_id", sessionId);
          for (const p of parts ?? []) {
            if (p.moderation_status && p.moderation_status !== "active") continue;
            if (p.status !== "joined" && p.status !== "attended") continue;
            if (p.user_id) ids.add(p.user_id);
          }
          recipientIds = Array.from(ids);
        }

        const link = `/sessions/${session.id}`;
        const windows: ("24h" | "3h")[] =
          windowParam === "both" ? ["24h", "3h"] : [windowParam as "24h" | "3h"];

        const results: any[] = [];
        for (const w of windows) {
          const r = await runEmailReminders({
            sessionId: session.id,
            sessionTitle: session.title,
            startAt: session.start_at,
            link,
            windowKey: w,
            templateName: EMAIL_TEMPLATE_BY_WINDOW[w],
            recipientIds,
            isTest: true,
            forceEmail: targetEmail,
          });
          results.push({ window: w, ...r });
        }

        return Response.json({ ok: true, session_id: session.id, results });
      },
    },
  },
});
