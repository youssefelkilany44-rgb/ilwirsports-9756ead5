import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { editorialGuideGate, type EditorialTopic, type GeneratedGuide } from "@/lib/article-editorial-autopilot-policy";
import { reviewedEditorialAuthorities } from "@/lib/article-editorial-authority";
import { requestArticleEvidenceReview } from "@/lib/article-independent-review.server";
import { articleStyleFlags } from "@/lib/article-style-policy";
import { articleStageFits, type ArticlePipelineWork } from "@/lib/article-pipeline-policy";
import { startArticleProviderAttempt } from "@/lib/article-agent-budget.server";
import { sha256Hex } from "@/lib/sha256";

type Db = typeof supabaseAdmin;
export type EditorialReviewRow = {
  id: string; status: string; updated_at: string; slug: string; title: string;
  body_md: string | null; excerpt: string | null; seo_title: string | null; meta_description: string | null;
  hero_url: string | null; faq: unknown; metadata: unknown;
};
const projection = "id,status,updated_at,slug,title,body_md,excerpt,seo_title,meta_description,hero_url,faq,metadata";

function editorialInput(row: EditorialReviewRow) {
  const meta = row.metadata && typeof row.metadata === "object" && !Array.isArray(row.metadata) ? row.metadata as Record<string, unknown> : {};
  const topic = meta.editorial_brief as EditorialTopic | undefined;
  const snapshot = meta.public_sessions_snapshot as { observed_at?: unknown; sport?: unknown } | undefined;
  if (meta.auto !== true || meta.article_agent !== "hub" || meta.manual_lock === true ||
      !topic || topic.slug !== row.slug || topic.title !== row.title || typeof topic.angle !== "string" ||
      !["futsal", "football", "badminton", "basketball", "padel", "pickleball"].includes(topic.sport) ||
      !Array.isArray(topic.links) || topic.links.length > 8 ||
      topic.links.some(url => typeof url !== "string" || !/^https:\/\/ilwirsports\.app\/(?:sessions|clubs|futsal-kuala-lumpur|football-kuala-lumpur|badminton-petaling-jaya)$/.test(url)) ||
      !snapshot || snapshot.sport !== topic.sport || typeof snapshot.observed_at !== "string" ||
      !Number.isFinite(Date.parse(snapshot.observed_at)) || Date.parse(snapshot.observed_at) > Date.now() + 60_000 ||
      Date.now() - Date.parse(snapshot.observed_at) > 86_400_000) return null;
  const draft: GeneratedGuide = {
    body_md: row.body_md ?? "", excerpt: row.excerpt ?? "", seo_title: row.seo_title ?? "",
    meta_description: row.meta_description ?? "", faq: Array.isArray(row.faq) ? row.faq as GeneratedGuide["faq"] : [],
  };
  const problems = editorialGuideGate(topic, draft);
  const flags = articleStyleFlags([row.title, draft.body_md, draft.excerpt, draft.seo_title, draft.meta_description, JSON.stringify(draft.faq)].join("\n"));
  if (flags.length) problems.push("article_style_flags_remaining");
  const fingerprint = sha256Hex(JSON.stringify([row.id, row.updated_at, row.title, row.slug, draft, row.hero_url, meta.editorial_brief, meta.public_sessions_snapshot, meta.sources]));
  return { meta, topic, snapshot, draft, problems, fingerprint };
}

export async function enqueueEditorialReview(db: Db, row: EditorialReviewRow) {
  const input = editorialInput(row);
  if (!input) return { state: "stale" };
  const report = { fingerprint: input.fingerprint, version: "2.0.0", pass: input.problems.length === 0,
    results: [{ name: "editorial_source_check", version: "2.0.0", pass: input.problems.length === 0 }],
  };
  const receipt = await db.rpc("omni_article_editorial_skill_enqueue" as never, {
    p_article: row.id, p_version: row.updated_at, p_report: report,
  } as never);
  return receipt.error || !receipt.data ? { state: "unavailable" } : receipt.data as { state: string; id?: string; fingerprint?: string };
}

/** A failed receipt write never strands a qualified, unchanged saved draft. */
export async function recoverEditorialReviewQueue(db: Db, work: ArticlePipelineWork) {
  const read = await db.rpc("omni_article_pipeline_pending_editorial" as never, { p_passed: false, p_limit: 3 } as never);
  if (read.error || !Array.isArray(read.data)) return { recovered: 0, unavailable: true };
  let recovered = 0;
  for (const row of read.data as EditorialReviewRow[]) {
    if (!articleStageFits(work, 2000)) break;
    const receipt = await enqueueEditorialReview(db, row);
    if (receipt.state === "queued" || receipt.state === "passed") recovered++;
  }
  return { recovered, unavailable: false };
}

export async function reviewEditorialClaim(db: Db, claim: { id: string; article_id: string; article_version: string; fingerprint: string; lease_token: string; budget_run_id: string }, work: ArticlePipelineWork, key: string, request: typeof fetch) {
  let state = "failed";
  let review: Record<string, unknown> = { reason: "editorial_review_failed" };
  try {
    const read = await db.from("articles").select(projection).eq("id", claim.article_id).maybeSingle();
    if (read.error) throw new Error("editorial_review_read_unavailable");
    const row = read.data as EditorialReviewRow | null;
    const input = row && row.status === "draft" && Date.parse(row.updated_at) === Date.parse(claim.article_version) ? editorialInput(row) : null;
    if (!input || input.problems.length || input.fingerprint !== claim.fingerprint) state = "stale";
    else {
      const verdict = await requestArticleEvidenceReview({
        article: { title: row!.title, body: row!.body_md, faq: row!.faq, excerpt: row!.excerpt, seoTitle: row!.seo_title, description: row!.meta_description },
        facts: { publicSessions: input.snapshot, informationGain: input.meta.information_gain },
        sources: reviewedEditorialAuthorities(input.topic.sport).map(s => ({ url: s.url, reviewedOn: s.reviewedOn, limitedScope: s.scope })),
        boundaries: "Discovery pages prove the existence of the listed platform routes, not court regulations, venue availability, medical claims or user experiences. Session counts are a timestamped public inventory, not lifetime attendance.",
      }, key, request, () => startArticleProviderAttempt(db, work, claim.budget_run_id));
      review = verdict;
      const fresh = await db.from("articles").select(projection).eq("id", claim.article_id).maybeSingle();
      if (fresh.error) throw new Error("editorial_review_read_unavailable");
      const after = fresh.data && editorialInput(fresh.data as EditorialReviewRow);
      state = !after || after.fingerprint !== claim.fingerprint || after.problems.length ? "stale"
        : verdict.score >= 90 && !verdict.critical.length && !verdict.quality.length ? "passed" : "rejected";
    }
  } catch { state = "failed"; }
  const finished = await db.rpc("omni_article_pipeline_skill_finish" as never, {
    p_id: claim.id, p_lease: claim.lease_token, p_state: state, p_review: review,
  } as never);
  return finished.error ? { state: "receipt_unavailable" } : { state: "review_attempted", receipt: finished.data };
}

/** Publish only the unchanged, independently reviewed hub revision. */
export async function publishReviewedEditorialDrafts(db: Db, work: ArticlePipelineWork) {
  const result = { published: [] as string[], blocked: [] as string[] };
  const read = await db.rpc("omni_article_pipeline_pending_editorial" as never, { p_passed: true, p_limit: work.policy.maxPublicationsPerTick } as never);
  if (read.error || !Array.isArray(read.data)) return { ...result, blocked: ["editorial_review_queue_unavailable"] };
  for (const candidate of read.data as Array<EditorialReviewRow & { receipt_id: string }>) {
    if (!articleStageFits(work, 2000)) break;
    const fresh = await db.from("articles").select(projection).eq("id", candidate.id).maybeSingle();
    if (fresh.error) { result.blocked.push("editorial_revision_unavailable"); continue; }
    const row = fresh.data as EditorialReviewRow | null;
    if (!row || row.status !== "draft" || Date.parse(row.updated_at) !== Date.parse(candidate.updated_at)) continue;
    const input = editorialInput(row);
    if (!input || input.problems.length) { result.blocked.push(`${row.slug}:editorial_source_or_quality_changed`); continue; }
    const metadata = { ...input.meta };
    delete metadata.autopilot_blockers;
    const saved = await db.from("articles").update({
      status: "published", published_at: new Date().toISOString(),
      metadata: { ...metadata, autopilot_status: "published", indexable: true, article_skill_receipt_id: candidate.receipt_id, article_skill_review_required: true } as never,
    }).eq("id", row.id).eq("status", "draft").eq("updated_at", row.updated_at)
      .contains("metadata", { auto: true, article_agent: "hub", manual_lock: false }).select("slug").maybeSingle();
    if (saved.error || !saved.data) result.blocked.push(`${row.slug}:editorial_publication_revision_conflict`);
    else result.published.push(saved.data.slug);
  }
  return result;
}
