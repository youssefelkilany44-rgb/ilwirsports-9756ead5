import { createFileRoute } from "@tanstack/react-router";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { sendFcmMessage, fcmConfigStatus } from "@/lib/fcm.server";

/**
 * Cron-callable endpoint that drains queued/scheduled push_campaigns and
 * dispatches them via Firebase Cloud Messaging. Designed to be called by
 * pg_cron once per minute. No authentication is required because the route
 * is public-by-design (under /api/public) and only acts on rows the admin
 * UI inserts.
 */
export const Route = createFileRoute("/api/public/push-dispatch")({
  server: {
    handlers: {
      POST: handler,
      GET: handler,
    },
  },
});

type AudienceShape = {
  type?: "all" | "role" | "city" | "club" | "session" | "admins" | "members";
  role?: string;
  city?: string;
  club_id?: string;
  session_id?: string;
};

async function handler() {
  const status = fcmConfigStatus();
  if (!status.serviceAccount || !status.projectId) {
    return Response.json(
      { ok: false, reason: "fcm_not_configured", status },
      { status: 200 },
    );
  }

  const nowIso = new Date().toISOString();
  const { data: due, error: dueErr } = await supabaseAdmin
    .from("push_campaigns")
    .select("id,title,body,url,icon_url,image_url,audience,scheduled_at,status")
    .in("status", ["queued", "scheduled"])
    .or(`scheduled_at.is.null,scheduled_at.lte.${nowIso}`)
    .order("created_at", { ascending: true })
    .limit(5);

  if (dueErr) return Response.json({ ok: false, error: dueErr.message }, { status: 500 });
  if (!due || due.length === 0) return Response.json({ ok: true, dispatched: 0 });

  const results: Array<{ id: string; sent: number; failed: number }> = [];

  for (const campaign of due) {
    const claim = await supabaseAdmin
      .from("push_campaigns")
      .update({ status: "sending", sent_at: new Date().toISOString() } as never)
      .eq("id", campaign.id)
      .in("status", ["queued", "scheduled"])
      .select("id")
      .maybeSingle();
    if (claim.error || !claim.data) continue;

    const tokens = await resolveAudienceTokens(campaign.audience as AudienceShape);
    let sent = 0;
    let failed = 0;
    const dropTokens: string[] = [];

    const batchSize = 20;
    for (let i = 0; i < tokens.length; i += batchSize) {
      const slice = tokens.slice(i, i + batchSize);
      const batchResults = await Promise.all(
        slice.map((row) =>
          sendFcmMessage({
            token: row.token,
            title: campaign.title,
            body: campaign.body,
            url: campaign.url,
            imageUrl: (campaign as { image_url?: string | null }).image_url ?? null,
            iconUrl: campaign.icon_url,
            campaignId: campaign.id,
          }).then((r) => ({ row, r })),
        ),
      );
      for (const { row, r } of batchResults) {
        if (r.ok) sent++;
        else {
          failed++;
          if (r.invalidToken) dropTokens.push(row.token);
        }
      }
    }

    if (dropTokens.length > 0) {
      await supabaseAdmin.from("fcm_tokens").delete().in("token", dropTokens);
    }

    await supabaseAdmin
      .from("push_campaigns")
      .update({
        status: failed > 0 && sent === 0 ? "failed" : "sent",
        sent_count: sent,
        failed_count: failed,
        delivered_count: sent,
      } as never)
      .eq("id", campaign.id);

    results.push({ id: campaign.id, sent, failed });
  }

  return Response.json({ ok: true, dispatched: results.length, results });
}

async function resolveAudienceTokens(
  audience: AudienceShape | null,
): Promise<Array<{ token: string; user_id: string }>> {
  const type = audience?.type ?? "all";

  let userIds: string[] | null = null;

  if (type === "all") {
    userIds = null; // means everyone with a token
  } else if (type === "admins" || (type === "role" && audience?.role === "admin")) {
    const { data } = await supabaseAdmin
      .from("user_roles")
      .select("user_id")
      .eq("role", "admin");
    userIds = (data ?? []).map((r) => (r as { user_id: string }).user_id);
  } else if (type === "members") {
    // All authenticated users with tokens — same as "all".
    userIds = null;
  } else if (type === "role" && audience?.role) {
    const { data } = await supabaseAdmin
      .from("user_roles")
      .select("user_id")
      .eq("role", audience.role as never);
    userIds = (data ?? []).map((r) => (r as { user_id: string }).user_id);
  } else if (type === "city" && audience?.city) {
    const { data } = await supabaseAdmin
      .from("profiles")
      .select("id")
      .ilike("city", audience.city);
    userIds = (data ?? []).map((r) => (r as { id: string }).id);
  } else if (type === "club" && audience?.club_id) {
    const { data } = await supabaseAdmin
      .from("club_members")
      .select("user_id")
      .eq("club_id", audience.club_id);
    userIds = (data ?? []).map((r) => (r as { user_id: string }).user_id);
  } else if (type === "session" && audience?.session_id) {
    const { data } = await supabaseAdmin
      .from("session_participants")
      .select("user_id")
      .eq("session_id", audience.session_id);
    userIds = (data ?? []).map((r) => (r as { user_id: string }).user_id);
  } else {
    userIds = null;
  }

  let query = supabaseAdmin.from("fcm_tokens").select("token,user_id");
  if (userIds !== null) {
    if (userIds.length === 0) return [];
    query = query.in("user_id", userIds);
  }
  const { data, error } = await query.limit(20000);
  if (error || !data) return [];
  return data as Array<{ token: string; user_id: string }>;
}
