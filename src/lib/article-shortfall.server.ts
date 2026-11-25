import type { ArticleRpcResult } from "@/lib/article-rpc-result";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { sendTransactionalEmailServer } from "@/lib/email/send.server";
import { parseArticlePublicationDay } from "@/lib/article-pipeline-policy";

type Db = typeof supabaseAdmin;
type Sender = typeof sendTransactionalEmailServer;
type Claim = {
  id: string;
  lease: string;
  recipientHash: string;
  recipientEmail: string;
  evidence: unknown;
};

/** One closed-day operational notice per confirmed administrator, never a campaign audience. */
export async function runArticleShortfallAlert(
  db: Db,
  env: Record<string, string | undefined>,
  send: Sender = sendTransactionalEmailServer,
) {
  if (env.ILWIR_ARTICLE_SHORTFALL_ALERTS_ENABLED !== "1" || !env.LOVABLE_API_KEY)
    return { state: "disabled" };
  const claim: ArticleRpcResult = await db.rpc(
    "omni_article_shortfall_claim" as never,
    {} as never,
  );
  if (claim.error) return { state: "receipt_unavailable" };
  if (!claim.data) return { state: "not_due" };
  const c = claim.data as Claim;
  const evidence = parseArticlePublicationDay(c.evidence);
  if (
    !evidence?.completeDay ||
    !evidence.fullDayObserved ||
    evidence.alert === "none" ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(c.recipientEmail) ||
    !/^[0-9a-f]{64}$/.test(c.recipientHash)
  )
    return { state: "invalid_claim" };
  const started: ArticleRpcResult = await db.rpc(
    "omni_article_shortfall_start" as never,
    { p_id: c.id, p_lease: c.lease } as never,
  );
  if (started.error || started.data !== true) return { state: "authority_changed_or_unavailable" };
  let outcome: "provider_accepted" | "suppressed" | "uncertain" = "uncertain";
  try {
    const delivery = send({
      templateName: "article-agent-shortfall",
      recipientEmail: c.recipientEmail,
      templateData: {
        day: evidence.day,
        target: evidence.target,
        published: evidence.published,
        verified: evidence.publiclyVerified,
        attempted: evidence.attempted,
        generated: evidence.generated,
        rejected: evidence.rejected,
        shortfall: evidence.shortfall,
        verificationShortfall: evidence.publicVerificationShortfall,
      },
      idempotencyKey: `article-brain:shortfall:${evidence.day}:${c.recipientHash}`,
    });
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const result = await Promise.race([
        delivery,
        new Promise<never>((_, reject) => {
          timer = setTimeout(
            () => reject(new Error("article_shortfall_transport_timeout")),
            12_000,
          );
        }),
      ]);
      outcome = result.sent
        ? "provider_accepted"
        : result.reason === "suppressed"
          ? "suppressed"
          : "uncertain";
    } finally {
      if (timer) clearTimeout(timer);
    }
  } catch {
    /* Ambiguous transport failures retain the spent delivery attempt. */
  }
  const receipt: ArticleRpcResult = await db.rpc(
    "omni_article_shortfall_finish" as never,
    { p_id: c.id, p_lease: c.lease, p_outcome: outcome } as never,
  );
  return { state: receipt.error || receipt.data !== true ? "receipt_uncertain" : outcome };
}
