import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { supabaseForUser, errorResult, jsonResult } from "./_admin";

type Bucket = "sessions" | "clubs" | "rewards" | "payments_orders" | "other";

function bucketFor(type: string): Bucket {
  const t = (type ?? "").toLowerCase();
  if (t.startsWith("session") || t === "plan_reminder" || t === "weather_alert") return "sessions";
  if (t.startsWith("club") || t.includes("membership")) return "clubs";
  if (t === "discount" || t.includes("reward") || t.includes("xp") || t.includes("boost"))
    return "rewards";
  if (t.startsWith("payment") || t.includes("order")) return "payments_orders";
  return "other";
}

const InputSchema = z
  .object({
    ids: z.array(z.string().uuid()).max(200).optional(),
    bucket: z.enum(["sessions", "clubs", "rewards", "payments_orders", "other", "all"]).optional(),
  })
  .refine((v) => (v.ids && v.ids.length > 0) || !!v.bucket, {
    message: "Pass either `ids` or `bucket`.",
  });

export default defineTool({
  name: "mark_notifications_read",
  title: "Ask ILWIR: mark notifications read",
  description:
    "Mark unread notifications as read by explicit ids, or by bucket (sessions | clubs | rewards | payments_orders | other | all). Returns the refreshed unread counts per bucket.",
  inputSchema: {
    ids: z.array(z.string().uuid()).max(200).optional().describe("Notification ids to mark read."),
    bucket: z
      .enum(["sessions", "clubs", "rewards", "payments_orders", "other", "all"])
      .optional()
      .describe("Mark all unread notifications in this bucket as read."),
  },
  annotations: { readOnlyHint: false, idempotentHint: true, openWorldHint: false },
  handler: async (input, ctx) => {
    if (!ctx.isAuthenticated())
      return errorResult("Please sign in to ILWIR first.", "unauthenticated");
    const parsed = InputSchema.safeParse(input ?? {});
    if (!parsed.success)
      return errorResult(parsed.error.issues[0]?.message ?? "Invalid input.", "invalid_input");

    const sb = supabaseForUser(ctx);
    const now = new Date().toISOString();
    let targetIds: string[] = parsed.data.ids ?? [];

    if (!parsed.data.ids && parsed.data.bucket) {
      const { data: unread, error: readErr } = await sb
        .from("notifications")
        .select("id, type")
        .is("read_at", null)
        .limit(500);
      if (readErr)
        return errorResult("Could not load unread notifications.", "notifications_read_failed");
      targetIds =
        parsed.data.bucket === "all"
          ? (unread ?? []).map((n: any) => n.id)
          : (unread ?? [])
              .filter((n: any) => bucketFor(n.type) === parsed.data.bucket)
              .map((n: any) => n.id);
    }

    let marked = 0;
    if (targetIds.length > 0) {
      const { data: updated, error: upErr } = await sb
        .from("notifications")
        .update({ read_at: now })
        .in("id", targetIds)
        .is("read_at", null)
        .select("id");
      if (upErr)
        return errorResult(`Could not mark read: ${upErr.message}`, "notifications_update_failed");
      marked = updated?.length ?? 0;
    }

    // Refresh counts
    const { data: after } = await sb
      .from("notifications")
      .select("id, type, read_at")
      .is("read_at", null)
      .limit(500);
    const counts: Record<Bucket, number> & { total: number } = {
      sessions: 0,
      clubs: 0,
      rewards: 0,
      payments_orders: 0,
      other: 0,
      total: 0,
    };
    for (const n of after ?? []) {
      counts[bucketFor((n as any).type)] += 1;
      counts.total += 1;
    }

    return jsonResult({
      marked_read: marked,
      unread_counts: counts,
      next_action:
        counts.total === 0
          ? "You're all caught up 🎉"
          : `Still ${counts.total} unread. Call get_my_notifications_summary to see what's left.`,
    });
  },
});
