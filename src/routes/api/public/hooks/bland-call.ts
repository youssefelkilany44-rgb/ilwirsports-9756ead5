/**
 * Bland AI call result webhook.
 *
 * Verified via shared secret in the `x-bland-secret` header (BLAND_WEBHOOK_SECRET).
 * Parses Bland's outcome, updates session_call_attempts AND session_participants:
 *  - answered + yes/late → rsvp_status set, reconfirmed_at = now (en route)
 *  - answered + no       → rsvp_status='out' + waitlist promote
 *  - voicemail           → status='voicemail'
 *  - no_answer/busy      → status='no_answer'; if try_number < MAX_TRIES, requeue
 */
import { createFileRoute } from "@tanstack/react-router";
import { timingSafeEqual } from "crypto";
import { MAX_TRIES_PER_PLAYER, runPlaceConfirmCall } from "@/lib/bland-calls.functions";

function safeEqual(a: string, b: string) {
  const A = Buffer.from(a);
  const B = Buffer.from(b);
  if (A.length !== B.length) return false;
  return timingSafeEqual(A, B);
}

export const Route = createFileRoute("/api/public/hooks/bland-call")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const secret = process.env.BLAND_WEBHOOK_SECRET;
        if (!secret) return new Response("missing secret", { status: 500 });

        const presented =
          request.headers.get("x-bland-secret") ??
          request.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ??
          "";
        if (!presented || !safeEqual(presented, secret)) {
          return new Response("invalid signature", { status: 401 });
        }

        let body: any;
        try {
          body = await request.json();
        } catch {
          return new Response("bad json", { status: 400 });
        }

        const blandCallId: string | null = body.call_id ?? body.id ?? null;
        const md = body.metadata ?? {};
        const testMode = String(md.test_mode ?? "") === "1";
        const adminTestId: string | null = md.admin_test_id ?? null;
        const attemptId: string | null = md.attempt_id ?? null;
        const sessionId: string | null = md.session_id ?? null;
        const userId: string | null = md.user_id ?? null;
        const tryNumber = Number(md.try_number ?? 1) || 1;
        if (!testMode && (!sessionId || !userId)) {
          return Response.json({ ok: false, error: "missing metadata" }, { status: 400 });
        }

        // Bland's completion fields vary by config; tolerate several shapes.
        const completed = body.completed ?? body.status === "completed";
        const answeredBy = body.answered_by ?? body.call_status ?? null;
        const transcript: string = body.concatenated_transcript ?? body.transcript ?? "";
        const analysis = body.analysis ?? body.extracted ?? {};
        let answer: "yes" | "no" | "late" | null = null;
        const rawAnswer = String(analysis.answer ?? "")
          .toLowerCase()
          .trim();
        if (rawAnswer === "yes" || rawAnswer === "no" || rawAnswer === "late") answer = rawAnswer;
        else if (/\b(yes|coming|on my way|insha|in shaa|i'?m in)\b/i.test(transcript))
          answer = "yes";
        else if (/\b(no|can'?t|cannot|not coming|out)\b/i.test(transcript)) answer = "no";
        else if (/\b(late|running late|delayed)\b/i.test(transcript)) answer = "late";

        const summary: string | null =
          analysis.summary ?? (transcript ? String(transcript).slice(0, 200) : null) ?? null;

        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

        // Determine outcome bucket
        let nextStatus: "answered" | "voicemail" | "no_answer" | "failed" = "no_answer";
        if (answer) nextStatus = "answered";
        else if (typeof answeredBy === "string" && /voicemail|machine/i.test(answeredBy))
          nextStatus = "voicemail";
        else if (completed && transcript) nextStatus = "answered";
        else if (body.error || body.status === "failed") nextStatus = "failed";

        // ── TEST MODE: isolated bucket, no RSVP writes, no retry ladder.
        if (testMode && adminTestId) {
          await supabaseAdmin
            .from("admin_test_calls")
            .update({
              status: nextStatus,
              answer: answer ?? null,
              summary,
              transcript: transcript ? String(transcript).slice(0, 4000) : null,
              bland_call_id: blandCallId,
              duration_seconds:
                typeof body.call_length === "number"
                  ? Math.round(body.call_length)
                  : typeof body.corrected_duration === "number"
                    ? Math.round(body.corrected_duration)
                    : null,
              error: nextStatus === "failed" ? (body.error ?? "failed") : null,
            } as any)
            .eq("id", adminTestId);
          return Response.json({ ok: true, test_mode: true, status: nextStatus, answer });
        }

        if (!sessionId || !userId) {
          return Response.json({ ok: false, error: "missing metadata" }, { status: 400 });
        }

        // Update attempt row (find by attempt_id, fallback to bland_call_id).
        const updatePayload: any = {
          status: nextStatus,
          answer: answer ?? null,
          summary,
        };
        if (blandCallId) updatePayload.bland_call_id = blandCallId;

        let updated = false;
        if (attemptId) {
          const { error } = await supabaseAdmin
            .from("session_call_attempts")
            .update(updatePayload)
            .eq("id", attemptId);
          updated = !error;
        }
        if (!updated && blandCallId) {
          await supabaseAdmin
            .from("session_call_attempts")
            .update(updatePayload)
            .eq("bland_call_id", blandCallId);
        }

        // Apply RSVP side-effects.
        let alreadyReleased = false;
        if (nextStatus === "answered" && answer) {
          const nowIso = new Date().toISOString();
          if (answer === "yes" || answer === "late") {
            await supabaseAdmin
              .from("session_participants")
              .update({
                rsvp_status: answer === "late" ? "late" : "in",
                rsvp_at: nowIso,
                reconfirmed_at: nowIso,
              } as any)
              .eq("session_id", sessionId)
              .eq("user_id", userId);
          } else if (answer === "no") {
            const readReleaseState = () => supabaseAdmin
              .from("session_participants")
              .select("status,rsvp_status")
              .eq("session_id", sessionId)
              .eq("user_id", userId)
              .maybeSingle();
            const { data: current, error: readError } = await readReleaseState();
            if (readError) return Response.json({ ok: false, error: "session_release_failed" }, { status: 500 });
            if (current?.status === "left" && current.rsvp_status === "out") {
              alreadyReleased = true;
            } else if (current?.status !== "joined") {
              return Response.json({ ok: false, error: "session_seat_not_joined" }, { status: 409 });
            }

            if (!alreadyReleased) {
              const { data: releaseData, error: leaveError } = await supabaseAdmin.rpc(
                "release_session_participant_and_promote_waitlist",
                {
                  p_session_id: sessionId,
                  p_user_id: userId,
                  p_rsvp_at: nowIso,
                  // system_rsvp_out requires a NULL actor: the RPC raises
                  // SESSION_PARTICIPANT_ACTOR_INVALID when p_actor_id IS NOT NULL.
                  p_actor_id: null as unknown as string,
                  p_action: "system_rsvp_out",
                },
              );
              if (leaveError) return Response.json({ ok: false, error: "session_release_failed" }, { status: leaveError.code === "55P03" ? 503 : 500 });
              const transition = releaseData as {
                updated?: boolean;
                status?: string | null;
                promoted_user_id?: unknown;
              } | null;
              if (!transition?.updated) {
                const { data: afterRace, error: rereadError } = await readReleaseState();
                if (rereadError) return Response.json({ ok: false, error: "session_release_failed" }, { status: 500 });
                if (afterRace?.status === "left" && afterRace.rsvp_status === "out") alreadyReleased = true;
                else return Response.json({ ok: false, error: "session_seat_not_joined" }, { status: 409 });
              } else if (typeof transition.promoted_user_id === "string" && transition.promoted_user_id) {
                try {
                  const { data: session } = await supabaseAdmin
                    .from("sessions")
                    .select("title")
                    .eq("id", sessionId)
                    .maybeSingle();
                  const { enqueueNotification } = await import("@/lib/notify.server");
                  await enqueueNotification({
                    userId: transition.promoted_user_id,
                    category: "session_reminder",
                    type: "waitlist_promoted",
                    title: "You're in!",
                    body: `A spot opened up for ${session?.title ?? "the session"} — you've been promoted from the waitlist.`,
                    link: `/sessions/${sessionId}`,
                    dedupKey: `waitlist-promote:${sessionId}:${transition.promoted_user_id}`,
                    priority: 8,
                  });
                } catch {
                  /* promotion notification is best-effort */
                }
              }
            }
            // The database transition suppresses its trigger and returns the
            // exact waiter it promoted; no follow-up promotion RPC is needed.
          }
        }

        // Audit the webhook outcome (actor = host).
        try {
          const { data: hostRow } = await supabaseAdmin
            .from("sessions")
            .select("host_id")
            .eq("id", sessionId)
            .maybeSingle();
          const hostId = (hostRow as any)?.host_id ?? userId;
          const { logAiCallAudit } = await import("@/lib/ai-call-audit.server");
          await logAiCallAudit({
            actorId: hostId,
            sessionId,
            action: "ai_call.webhook",
            resourceId: attemptId,
            metadata: {
              user_id: userId,
              try_number: tryNumber,
              status: nextStatus,
              answer,
              bland_call_id: blandCallId,
              completed: !!completed,
            },
          });
        } catch {
          /* best-effort */
        }

        // Retry ladder on no_answer.
        if (nextStatus === "no_answer" && tryNumber < MAX_TRIES_PER_PLAYER) {
          setTimeout(() => {
            runPlaceConfirmCall(sessionId, userId, tryNumber + 1).catch(() => {});
          }, 60_000);
        }

        return Response.json({ ok: true, status: nextStatus, answer, ...(alreadyReleased ? { already_released: true } : {}) });
      },
    },
  },
});
