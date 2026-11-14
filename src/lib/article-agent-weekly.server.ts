/**
 * Autonomous Article Brain weekly operations report.
 * Called by the existing authenticated hourly cron, not a browser.
 * Only confirmed accounts with the live "admin" role receive an email.
 * The private database records a nonreversible email hash, not an address.
 * No marketing lists, players, QR, payment records or attendee data.
 */
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { sendTransactionalEmailServer } from "@/lib/email/send.server";
import { malaysiaDate } from "@/lib/article-agent-budget.server";
import { sha256Hex } from "@/lib/sha256";
import { summarizeGscSnapshotEvidence, type GscSnapshotEvidenceRow } from "@/lib/gsc-snapshot-evidence";

export type AgentWeeklyResult = {
  status: "not_due" | "disabled" | "sent" | "no_confirmed_admins" | "no_email_provider" | "failed" | "already_sent";
  weekStart: string | null;
  acceptedByProvider: number;
  failed: number;
};
export function previousMalaysiaWeek(now = new Date()) {
  const localDay = malaysiaDate(now);
  // Malaysia has no DST; calendar arithmetic on the local YYYY-MM-DD
  // using UTC avoids client timezone and runtime-region differences.
  const current = new Date(`${localDay}T00:00:00.000Z`);
  const weekday = current.getUTCDay();
  const mondayOffset = (weekday + 6) % 7;
  const currentMonday = new Date(current.getTime() - mondayOffset * 86_400_000);
  const previousMonday = new Date(currentMonday.getTime() - 7 * 86_400_000);
  const start = previousMonday.toISOString().slice(0, 10);
  const end = currentMonday.toISOString().slice(0, 10);
  const label = `${start} to ${new Date(currentMonday.getTime() - 86_400_000).toISOString().slice(0, 10)}`;
  return { start, end, label };
}
export function weeklyReportIsDue(now = new Date()): boolean {
  const day = malaysiaDate(now);
  const currentMonday = previousMalaysiaWeek(now).end;
  // On Monday after 09:00 Malaysia time, report for the full prior week.
  // During the rest of the week retry safely until provider accepted.
  const after = new Date(`${currentMonday}T09:00:00+08:00`);
  return day >= currentMonday && now.getTime() >= after.getTime();
}
function safePublicArticle(article: { title?: string | null; slug?: string | null }) {
  if (!article.slug || !/^[a-z0-9][a-z0-9-]{2,150}$/.test(article.slug)) return null;
  return {
    title: (article.title ?? "ILWIR Sports story").slice(0, 110),
    url: `https://ilwirsports.app/blog/${article.slug}`,
  };
}
export async function runWeeklyArticleReport(
  db: typeof supabaseAdmin = supabaseAdmin,
  env: Record<string, string | undefined> = process.env,
  now = new Date(),
): Promise<AgentWeeklyResult> {
  const period = previousMalaysiaWeek(now);
  const report: AgentWeeklyResult = {
    status: "not_due", weekStart: period.start, acceptedByProvider: 0, failed: 0,
  };
  if (!weeklyReportIsDue(now)) return report;
  if (env.ILWIR_ARTICLE_REPORTS_ENABLED === "0") return { ...report, status: "disabled" };
  if (!env.LOVABLE_API_KEY) return { ...report, status: "no_email_provider" };

  const from = `${period.start}T00:00:00+08:00`;
  const to = `${period.end}T00:00:00+08:00`;
  const [articles, runs, snapshots, topics, admins] = await Promise.all([
    db.from("articles").select("title,slug,status,metadata,session_id,product_id,published_at")
      .eq("status", "published").gte("published_at", from).lt("published_at", to)
      .order("published_at", { ascending: false }).limit(150),
    db.from("article_agent_runs" as never).select("kind,status,detail,claimed_at")
      .gte("claimed_at", from).lt("claimed_at", to).limit(120),
    db.from("gsc_snapshots").select("captured_for,clicks,impressions,source")
      .order("captured_for", { ascending: false }).limit(30),
    db.from("article_agent_memory" as never).select("topic_key,kind,state,last_action,keywords,checked_at")
      .gte("checked_at", from).lt("checked_at", to).limit(150),
    db.from("user_roles").select("user_id").in("role", ["admin", "super_admin"]).limit(10),
  ]);
  if (articles.error || runs.error || snapshots.error || topics.error || admins.error) {
    return { ...report, status: "failed", failed: 1 };
  }
  const agentArticles = (articles.data ?? []).filter((item) => {
    const m = item.metadata && typeof item.metadata === "object" && !Array.isArray(item.metadata)
      ? item.metadata as Record<string, unknown> : {};
    return m.auto === true;
  });
  const publicArticles = agentArticles.flatMap((x) => {
    const found = safePublicArticle(x);
    return found ? [found] : [];
  });
  const receipts = (runs.data ?? []) as Array<{ kind: string; status: string }>;
  const sourceTopics = (topics.data ?? []) as Array<{ kind: string; state: string; keywords: unknown }>;
  const terms = [...new Set(sourceTopics.flatMap((r) => Array.isArray(r.keywords)
    ? r.keywords.filter((k): k is string => typeof k === "string").slice(0, 2) : []))].slice(0, 6);
  const snapshotEvidence = summarizeGscSnapshotEvidence((snapshots.data ?? []) as GscSnapshotEvidenceRow[]);
  const snapshot = snapshotEvidence.observed;
  const summary = [
    `Agent-published public articles: ${agentArticles.length}`,
    `Distinct article plans observed: ${sourceTopics.length}`,
    `AI product claims: ${receipts.filter((r) => r.kind === "product").length}`,
    `AI image claims: ${receipts.filter((r) => r.kind === "hero").length}`,
    `Completed claims: ${receipts.filter((r) => r.status === "completed").length}`,
    `Failed claims: ${receipts.filter((r) => r.status === "failed").length}`,
    `Research terms recorded: ${terms.join(", ") || "No sourced terms recorded"}`,
    snapshot ? `Search Console last observed traffic (${snapshot.captured_for}): ${snapshot.clicks} clicks / ${snapshot.impressions} impressions`
      : "Search Console: no observed traffic snapshot",
    snapshotEvidence.newerZeroOnlyRows > 0
      ? `${snapshotEvidence.newerZeroOnlyRows} newer zero-only saved day(s) require finalization verification.`
      : "No later zero-only GSC snapshot gap observed.",
    "Published articles are not necessarily indexed by Google. AdSense approval is independent.",
  ].join("\n");

  const userIds = [...new Set((admins.data ?? []).map((r) => r.user_id).filter(Boolean))].slice(0, 5);
  if (!userIds.length) return { ...report, status: "no_confirmed_admins" };
  let hadEligibleRecipient = false;
  let skipped = 0;
  for (const userId of userIds) {
    const user = await db.auth.admin.getUserById(userId);
    const email = user.data.user?.email?.trim().toLowerCase();
    // The recipient must be a confirmed real admin account. Email content
    // excludes member-level details even though it is admin-only.
    if (user.error || !email || !user.data.user?.email_confirmed_at || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      continue;
    }
    hadEligibleRecipient = true;
    const hash = sha256Hex(email);
    let { data: claim, error } = await db.from("article_agent_weekly_reports" as never)
      .insert({ week_start: period.start, recipient_hash: hash, status: "claimed", attempts: 1 } as never)
      .select("id").maybeSingle();
    if (error?.code === "23505") {
      // Retry a failed report at most twice more, never a sent one.
      const prior = await db.from("article_agent_weekly_reports" as never)
        .update({ status: "claimed", attempts: 2, claimed_at: now.toISOString(), detail: null } as never)
        .eq("week_start", period.start).eq("recipient_hash", hash)
        .eq("status", "failed").eq("attempts", 1)
        .lt("claimed_at", new Date(now.getTime() - 6 * 3_600_000).toISOString())
        .select("id").maybeSingle();
      if (prior.error) { report.failed++; continue; }
      claim = prior.data as typeof claim;
      error = null;
    }
    if (error) { report.failed++; continue; }
    if (!claim) { skipped++; continue; }
    const receiptId = (claim as { id: string }).id;
    try {
      const result = await sendTransactionalEmailServer({
        templateName: "article-agent-weekly",
        recipientEmail: email,
        templateData: {
          week: period.label, summary, published: publicArticles.slice(0, 8),
          dashboardUrl: "https://ilwirsports.app/admin/article-agent",
        },
        idempotencyKey: `article-brain:weekly:${period.start}:${hash}`,
      });
      const status = result.sent ? "sent" : "suppressed";
      const receipt = await db.from("article_agent_weekly_reports" as never)
        .update({ status, sent_at: result.sent ? now.toISOString() : null,
          detail: result.sent ? "provider_accepted" : "provider_suppressed" } as never)
        .eq("id", receiptId).eq("status", "claimed");
      if (receipt.error) report.failed++;
      else if (result.sent) report.acceptedByProvider++;
      else report.failed++;
    } catch {
      report.failed++;
      await db.from("article_agent_weekly_reports" as never)
        .update({ status: "failed", detail: "provider_error" } as never)
        .eq("id", receiptId).eq("status", "claimed");
    }
  }
  report.status = report.failed ? "failed"
    : report.acceptedByProvider ? "sent"
    : hadEligibleRecipient ? "already_sent" : "no_confirmed_admins";
  return report;
}
