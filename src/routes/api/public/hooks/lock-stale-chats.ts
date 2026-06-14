import { createFileRoute } from "@tanstack/react-router";
import { requireCronAuth } from "@/lib/cron-auth.server";
import { supabaseAdmin } from "@/integrations/supabase/client.server";

// Locks/archives stale session chats:
//   - chat_status is 'active'
//   - chat is not held open by chat_unlocked_until
//   - end_at (or start_at + 2h fallback) + 3h grace has passed
// Sets chat_status='locked', chat_read_only=true, chat_locked_at=now().
// Generates a lightweight ended summary so the row UI can render archived state.
export const Route = createFileRoute("/api/public/hooks/lock-stale-chats")({
  server: {
    handlers: {
      POST: async (ctx: { request: Request }) => {
          const r = await requireCronAuth(ctx.request);
          if (r) return r;
          return handler();
        },
    },
  },
});

async function handler() {
  const { data: stale, error: selectError } = await supabaseAdmin
    .from("sessions")
    .select("id, title, start_at, end_at, chat_unlocked_until")
    .eq("chat_status", "active")
    .limit(200);

  if (selectError) {
    console.error("[lock-stale-chats] select failed", selectError);
    return Response.json({ ok: false, error: selectError.message }, { status: 500 });
  }

  const now = Date.now();
  const GRACE_MS = 3 * 60 * 60 * 1000;
  const TWO_HOURS = 2 * 60 * 60 * 1000;

  const targets = (stale ?? []).filter((s) => {
    const start = s.start_at ? new Date(s.start_at).getTime() : null;
    const end = s.end_at
      ? new Date(s.end_at).getTime()
      : start
        ? start + TWO_HOURS
        : null;
    if (!end) return false;
    if (end + GRACE_MS >= now) return false;
    const heldOpenUntil = s.chat_unlocked_until
      ? new Date(s.chat_unlocked_until).getTime()
      : null;
    if (heldOpenUntil && heldOpenUntil >= now) return false;
    return true;
  });

  if (targets.length === 0) {
    return Response.json({ ok: true, locked: 0 });
  }

  const lockedAt = new Date().toISOString();
  const updates = await Promise.all(
    targets.map(async (s) => {
      const { count: msgCount } = await supabaseAdmin
        .from("session_chat_messages")
        .select("id", { count: "exact", head: true })
        .eq("session_id", s.id);

      const { count: playerCount } = await supabaseAdmin
        .from("session_participants")
        .select("user_id", { count: "exact", head: true })
        .eq("session_id", s.id)
        .in("status", ["joined", "attended"]);

      const summary = {
        players: playerCount ?? 0,
        messages: msgCount ?? 0,
        locked_at: lockedAt,
        reason: "auto_grace_window",
        closing_line: "Another session completed with barakah.",
      };

      const { error: updateError } = await supabaseAdmin
        .from("sessions")
        .update({
          chat_status: "locked",
          chat_read_only: true,
          chat_locked_at: lockedAt,
          chat_ended_summary: summary,
        })
        .eq("id", s.id)
        .eq("chat_status", "active");

      if (updateError) {
        console.error("[lock-stale-chats] update failed", s.id, updateError);
        return { id: s.id, ok: false };
      }
      return { id: s.id, ok: true };
    }),
  );

  const locked = updates.filter((u) => u.ok).length;
  return Response.json({ ok: true, locked, attempted: targets.length });
}
