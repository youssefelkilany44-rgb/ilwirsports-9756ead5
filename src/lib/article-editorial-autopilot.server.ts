/**
 * Spec036 R186 — finite, quality-first sports-guide publisher.
 *
 * One attempt per hourly tick, max 5 per Malaysia day by default (0–10
 * configurable). The daily generation cap is NOT a guaranteed publication
 * quota. Only curated distinct intents and pre-verified in-app source links.
 *
 * This service only inserts its own new articles. It never updates a
 * pre-existing manual draft, author prose, session story or product page.
 */
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { claimDailyArticleSlot, malaysiaDate } from "@/lib/article-agent-budget.server";
import { buildArticleAgentSystemPrompt } from "@/lib/article-agent-system-prompt";
import { buildReadinessReport } from "@/lib/admin-articles.functions";
import { submitArticleSitemap, type SearchSignals } from "@/lib/article-autopilot-gsc.server";
import {
  autocompleteTopicsEnabled, loadAutocompleteMemoryRows, pickAutocompleteEditorialTopic,
} from "@/lib/article-editorial-autocomplete-policy";
import { EDITORIAL_FACET_KEYS, pickGscEditorialTopic } from "@/lib/article-editorial-gsc-queue";
import { parseEditorialGatewayCompletion, editorialGatewayFailureDiagnostics } from "@/lib/article-editorial-gateway-response";
import { editorialProviderShouldPause } from "@/lib/article-editorial-provider-backoff";
import { readEditorialPublicSessionEvidence } from "@/lib/article-editorial-snapshot.server";
import { editorialSnapshotMarkdown } from "@/lib/article-editorial-snapshot";
import { editorialAuthorityPrompt, reviewedEditorialAuthorities } from "@/lib/article-editorial-authority";
import {
  editorialGuideGate, normalizeEditorialSeoMetadata, pickEditorialTopic, type EditorialTopic, type GeneratedGuide,
} from "@/lib/article-editorial-autopilot-policy";

type Db = typeof supabaseAdmin;
export type EditorialPublishingResult = {
  state: "disabled" | "dry_run" | "gateway_missing" | "no_new_topic" | "daily_budget_full" | "deferred_for_hero" | "deferred_for_product"
    | "generated_and_published" | "quality_blocked_draft" | "failed" | "provider_unavailable" | "source_unavailable";
  slug: string | null;
  readiness: number | null;
  blockers: string[];
  sitemap: string;
  attempted: boolean;
};
const empty = (state: EditorialPublishingResult["state"]): EditorialPublishingResult =>
  ({ state, slug: null, readiness: null, blockers: [], sitemap: "not_requested", attempted: false });

/** States that stop the editorial lane BEFORE any paid AI slot is claimed. */
export type EditorialDeclineState = "disabled" | "dry_run" | "gateway_missing" | "no_new_topic"
  | "source_unavailable" | "provider_unavailable" | "daily_budget_full";

const TOPIC_EXHAUSTION_ALERT = "article_topic_exhausted";

/**
 * R236: raise one warning per Malaysia day when the lane has no unused topic.
 * Best-effort: an alert failure never changes the tick's outcome.
 */
async function raiseTopicExhaustionAlert(db: Db): Promise<void> {
  try {
    const { data: existing, error: readError } = await db.from("admin_email_alerts" as never)
      .select("id").eq("alert_type", TOPIC_EXHAUSTION_ALERT)
      .gte("created_at", malaysiaDate() + "T00:00:00+08:00").limit(1);
    if (readError || (existing && (existing as unknown[]).length)) return;
    const { error } = await db.from("admin_email_alerts" as never).insert({
      alert_type: TOPIC_EXHAUSTION_ALERT,
      severity: "warning",
      message: "The article agent has no unused editorial topic left, so it cannot publish anything until the inventory is replenished. The curated bank and both demand sources returned nothing.",
      failure_count: 1,
      window_minutes: 1440,
      sample: { day: malaysiaDate(), facets: EDITORIAL_FACET_KEYS.length },
    } as never);
    if (error) console.error("[article-editorial] exhaustion alert not written", error.code ?? "unknown");
  } catch (error) {
    console.error("[article-editorial] exhaustion alert not written", error instanceof Error ? error.name : "unknown");
  }
}

/**
 * Durable receipt for an early decline: one row per Malaysia date under
 * kind 'decline', slot 1, refreshed on every decline so its timestamp shows
 * the most recent stop. It never reads or writes the hub, product, review or
 * hero rows, so it cannot consume AI budget. Best-effort: a ledger failure is
 * logged and never changes the tick's outcome.
 */
export async function recordEditorialDecline(db: Db, state: EditorialDeclineState): Promise<void> {
  console.error("[article-editorial] declined before claim", state);
  try {
    const now = new Date().toISOString();
    const { error } = await db.from("article_agent_runs" as never)
      .upsert({
        run_day: malaysiaDate(), kind: "decline", slot: 1, status: "skipped",
        detail: ("editorial_declined:" + state + ";facets=" + EDITORIAL_FACET_KEYS.length + ":" + EDITORIAL_FACET_KEYS.join(",")).slice(0, 299),
        claimed_at: now, finished_at: now,
      } as never, { onConflict: "run_day,kind,slot" });
    if (error) console.error("[article-editorial] decline receipt not written", error.code ?? "unknown");
  } catch (error) {
    console.error("[article-editorial] decline receipt not written", error instanceof Error ? error.name : "unknown");
  }
  // A decline is otherwise a row nobody reads. An exhausted topic bank stops
  // publication completely, which is what ran silently from 11 Dec to 12 Dec
  // 2026 until someone counted the blog by hand.
  if (state === "no_new_topic") await raiseTopicExhaustionAlert(db);
}

/** Appended to the single retry after an unparseable reply. Format only. */
export const EDITORIAL_STRICT_JSON_RETRY_INSTRUCTION =
  "IMPORTANT FORMAT CORRECTION: your previous reply was not valid JSON. Reply with a single compact JSON object only. " +
  "Escape every newline (as \\n) and every double quote (as \\\") inside string values. No commentary, no Markdown code fences, nothing before or after the object.";

export function editorialDailyLimit(value: string | undefined): number {
  if (value === undefined) return 5;
  if (!/^[0-9]+$/.test(value.trim())) return 0; // invalid config fails closed
  return Math.max(0, Math.min(10, Number(value)));
}
export function editorialPrompt(topic: EditorialTopic): { system: string; user: string } {
  const urls = topic.links.map(v => "- " + v).join("\n");
  return {
    system: buildArticleAgentSystemPrompt("hub"),
    user: [
      "Write ONE distinctive, useful, original English sports guide for ILWIR SPORTS readers.",
      "This is AI-assisted ILWIR Editorial material, NOT a human's firsthand venue review.",
      "Exact title: " + topic.title,
      "Exact topic intent: " + topic.angle,
      "Sport: " + topic.sport + "; local context: " + topic.city + ", Malaysia.",
      "VERIFIED PUBLIC ILWIR SOURCES (the only platform links you may reference):",
      urls,
      editorialAuthorityPrompt(topic.sport),
      "Write 2,000–3,000 original, genuinely useful words with substantive depth — NEVER pad or repeat paragraphs. Open with a 40–60 word answer-first summary paragraph that directly answers the reader's core question for AI Overviews and search snippets (GEO/AEO).",
      "Do not make claims about real venues, prices, attendance, safety outcomes, regulations, individual people, opening times or club services absent from the sources.",
      "The linked ILWIR discovery pages are NOT medical guidance, official FIFA/BWF laws or verified court measurements. Do not prescribe exact hydration quantities, injury outcomes, mandatory governing-body rules, or real pitch/goal dimensions without those primary sources.",
      "Present example layouts as one workable option a host can actually run (\"here is a rotation that works for twelve players\"). Do not label the guide's own advice as hypothetical; only flag figures a reader could mistake for a real booking or a verified measurement. If the guide needs unverified exact facts to make sense, return an empty body and let the quality gate stop publication.",
      "For game plans, present exact figures as planning options a host can run rather than measurements of a specific real booking, and say so once in plain words (for example: 'check the markings with your venue'). Never call the guide's own advice hypothetical, illustrative, or not a real record.",
      "Use 8–10 distinct, substantive ## sections, at least ONE Markdown comparison or decision table (| Column | ... |), a worked example, a practical checklist, and 5–7 helpful FAQ entries.",
      "Avoid AI-slop filler phrases ('in today's fast-paced world', 'delve into', 'game-changer', 'unlock the power of', 'in conclusion, it is clear'), repetitive claims and artificial author experiences.",
      "Include markdown links with EXACT relative hrefs [Find sessions](/sessions) and [Browse clubs](/clubs).",
      "If a verified sport/city hub is present in the source pack, link it exactly once with a descriptive label.",
      "Other links, if used, must be to the exact verified ILWIR URLs above or an EXACT fresh FIFA/UEFA citation in the separately reviewed registry. Do not invent citations, redirect links, unsupported rule facts or unverified local sport/city pages.",
      "Include no names of individual players, no private events and no fabricated testimonials, credentials or quotations.",
      "Respond STRICT JSON with fields: excerpt (max 280 chars), seo_title (max 65), meta_description (max 165), body_md (Markdown), faq (array of 4–6 {q,a} objects).",
      "Target 180-230 characters for excerpt, 45-60 for seo_title and 135-155 for meta_description. End metadata at a whole word; verify lengths. Never invent details to fill a limit.",
      "Return exactly ONE valid JSON object: escape every interior quotation mark, backslash and newline INSIDE all JSON string values (including body_md). Do not put literal line breaks inside JSON strings, use trailing commas, code fences or commentary around the JSON object.",
      "Produce the full Markdown article only inside the JSON body_md string; never shorten headings, the real worked example, practical checklist or FAQs just to satisfy a format.",
      "Do not return a slug, publication status, author, source list or database instructions.",
    ].join("\n\n"),
  };
}

export async function runEditorialPublishingTick(
  db: Db = supabaseAdmin,
  env: Record<string, string | undefined> = process.env,
  providerFetch: typeof fetch = globalThis.fetch,
  searchSignals?: SearchSignals,
): Promise<EditorialPublishingResult> {
  const dailyLimit = editorialDailyLimit(env.ILWIR_AGENT_EDITORIAL_DAILY_LIMIT);
  const decline = async (state: EditorialDeclineState, blockers: string[] = []): Promise<EditorialPublishingResult> => {
    await recordEditorialDecline(db, state);
    return { ...empty(state), blockers };
  };
  if (dailyLimit <= 0) return decline("disabled");
  if (env.ILWIR_AGENT_DRY_RUN === "1") return decline("dry_run");
  const lovableKey = env.LOVABLE_API_KEY?.trim();
  const directGeminiKey = env.GEMINI_API_KEY?.trim();
  const preferDirectGemini = env.ILWIR_ARTICLE_USE_DIRECT_GEMINI === "1" && Boolean(directGeminiKey);
  if (!lovableKey && !directGeminiKey) return decline("gateway_missing");
  // Read all title/slug identities, INCLUDING manual content and drafts.
  // Never adopt, rewrite, change authorship or auto-publish any existing row.
  const { data: existing, error: listError } = await db.from("articles")
    .select("slug,title").order("created_at", { ascending: false }).limit(800);
  if (listError) throw new Error("Editorial deduplication inventory unavailable");
  const inventory = (existing ?? []) as { slug: string; title: string }[];
  // Prefer real eligible first-party Google intent before curated evergreen
  // seeds. The GSC queue only emits safe, predetermined educational facets;
  // it never passes raw searches to the model or invents location pages.
  const candidate = (searchSignals?.state === "available"
    ? pickGscEditorialTopic(searchSignals.keywords, inventory) : null)
    ?? pickEditorialTopic(inventory)
    // Third source, DEFAULT OFF: observed autocomplete demand through fixed facet
    // templates. With the flag unset this does no database read.
    ?? (autocompleteTopicsEnabled(env)
      ? pickAutocompleteEditorialTopic(inventory, await loadAutocompleteMemoryRows(db as never))
      : null);
  if (!candidate) return decline("no_new_topic");

  // R217: cite a genuine, timestamped public sessions inventory rather than
  // filling a large article with unverified city or venue claims. Preflight
  // BEFORE claiming a paid AI slot; unavailable data cannot be invented.
  const evidence = await readEditorialPublicSessionEvidence(db, candidate.sport);
  if (!evidence) {
    return decline("source_unavailable", ["editorial_public_session_evidence_unavailable"]);
  }

  // No paid retry storm: two consecutive recent provider failures pause only
  // the hub generation lane. Successful or quality-skipped receipts reset the
  // streak, while older failures expire automatically after three hours.
  // This read never changes articles, claims budget or blocks product work.
  const { data: recentProviderRuns, error: recentProviderError } = await db
    .from("article_agent_runs" as never)
    .select("status,detail,claimed_at").eq("kind", "hub")
    .gte("claimed_at", new Date(Date.now() - 3 * 60 * 60 * 1000).toISOString())
    .order("claimed_at", { ascending: false }).limit(8);
  if (recentProviderError) {
    return decline("provider_unavailable", ["editorial_provider_health_unavailable"]);
  }
  if (editorialProviderShouldPause((recentProviderRuns ?? []) as Array<{
    status: string | null; detail: string | null; claimed_at: string | null;
  }>)) {
    return decline("provider_unavailable", ["editorial_provider_recent_failure_backoff"]);
  }

  const claim = await claimDailyArticleSlot(db, "hub", malaysiaDate(), dailyLimit);
  if (!claim) return decline("daily_budget_full");
  const result: EditorialPublishingResult = { ...empty("failed"), slug: candidate.slug, attempted: true };
  const finish = async (status: "completed" | "skipped" | "failed", detail: string) => {
    const { error } = await db.from("article_agent_runs" as never)
      .update({ status, finished_at: new Date().toISOString(), detail: detail.slice(0, 400) } as never)
      .eq("id", claim.id).eq("kind", "hub");
    if (error) throw new Error("Editorial attempt receipt unavailable");
  };
  try {
    const instructions = editorialPrompt(candidate);
    const useDirectGemini = preferDirectGemini || (!lovableKey && Boolean(directGeminiKey));
    const endpoint = useDirectGemini
      ? "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions"
      : "https://ai.gateway.lovable.dev/v1/chat/completions";
    const apiKey = useDirectGemini ? directGeminiKey! : lovableKey!;
    const model = useDirectGemini ? "gemini-2.5-flash" : "google/gemini-2.5-flash";
    // One request shape for the first call and the single format-only retry.
    // Both run inside the slot claimed above: no second budget claim.
    const requestGuide = async (formatCorrection?: string) => await providerFetch(endpoint, {
      method: "POST",
      headers: { "Authorization": "Bearer " + apiKey, "Content-Type": "application/json" },
      body: JSON.stringify({
        model,
        max_tokens: 12000,
        temperature: 0.25,
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: instructions.system },
          { role: "user", content: formatCorrection ? instructions.user + "\n\n" + formatCorrection : instructions.user },
        ],
      }),
      signal: AbortSignal.timeout(75_000),
    });
    let response = await requestGuide();
    if (!response.ok) {
      result.state = "provider_unavailable";
      result.blockers = ["editorial_gateway_http_" + String(response.status)];
      await finish("failed", result.blockers[0]);
      return result;
    }
    // Validate provider finish reason, framing and schema before touching CMS.
    // A truncated JSON response must NEVER become an agent-owned draft.
    let payload: unknown = await response.json();
    let generated: GeneratedGuide;
    try {
      try {
        generated = parseEditorialGatewayCompletion(payload);
      } catch (firstError) {
        if (!(firstError instanceof Error) || firstError.message !== "editorial_response_invalid_json") throw firstError;
        // Retry ONCE with a stricter format instruction, same claimed slot.
        response = await requestGuide(EDITORIAL_STRICT_JSON_RETRY_INSTRUCTION);
        if (!response.ok) {
          result.state = "provider_unavailable";
          result.blockers = ["editorial_gateway_http_" + String(response.status)];
          await finish("failed", result.blockers[0]);
          return result;
        }
        payload = await response.json();
        generated = parseEditorialGatewayCompletion(payload);
      }
    } catch (error) {
      const code = error instanceof Error ? error.message : "editorial_response_empty";
      // Non-PII, categorical evidence only. Never persist prompt/model text,
      // raw content, URLs or arbitrary keys from a provider response. Maintain
      // the original failure code so the existing backoff circuit still works.
      if (!/^editorial_(?:response_|output_|finish_reason_)/.test(code)) throw error;
      result.state = "failed";
      result.blockers = [code];
      const diagnosis = editorialGatewayFailureDiagnostics(payload);
      await finish("failed", (code + ";" + diagnosis).slice(0, 400));
      return result;
    }
    // Formatting-only repair follows strict provider parsing and precedes all editorial/CMS gates.
    const normalizedSeo = normalizeEditorialSeoMetadata(candidate, generated);
    generated = normalizedSeo.guide;
    const problems = editorialGuideGate(candidate, generated);
    // An accepted source pack is informational; neither a fabricated source nor
    // a claim that some other human author has reviewed the text.
    const auditedAuthorities = reviewedEditorialAuthorities(candidate.sport);
    // Distinguish available research from references ACTUALLY cited. Merely
    // offering the model a FIFA link does not prove it used the source.
    const citedAuthorities = auditedAuthorities.filter(a => generated.body_md.includes("](" + a.url + ")"));
    const proof = {
      auto: true, article_agent: "hub", generated_with_ai: true,
      seo_metadata_normalized_fields: normalizedSeo.normalizedFields,
      manual_lock: false, intent_key: candidate.slug,
      sources: [...candidate.links, ...citedAuthorities.map(a => a.url)],
      approved_reference_ids: auditedAuthorities.map(a => a.id),
      source_kind: citedAuthorities.length ? "verified_public_platform_and_cited_official_guidance" : "verified_public_platform_pages",
      source_reviewed_on: citedAuthorities.length ? citedAuthorities[0].reviewedOn : null,
      reviewed_reference_ids: citedAuthorities.map(a => a.id),
      review_method: "bounded_editorial_quality_and_cms_readiness",
      topic_source: candidate.sourceTrigger ?? "curated_evergreen",
      // Public metadata deliberately omits the raw GSC query.
      gsc_observed_impressions: candidate.searchImpressions ?? null,
      // Public, future-only session facts. Never expose private rows/players.
      // Convert readonly evidence to an ordinary JSON tree for Supabase Json;
      // no mutable reference to the proof or original DB rows escapes.
      public_sessions_snapshot: {
        sport: evidence.sport,
        observed_at: evidence.observedAt,
        public_upcoming: evidence.publicUpcoming,
        cities: evidence.cities.map(({ city, count }) => ({ city, count })),
      },
      information_gain: "verified_public_session_count_by_city",
      generated_at: new Date().toISOString(),
    };
    const editorialNote = "\n\n---\n\n*Editorial method: This ILWIR Editorial guide was prepared with AI assistance using the linked public ILWIR resources.*";
    if (!generated || typeof generated.body_md !== "string") throw new Error("Invalid generated article");
    // QA diagnosis 2026-12-09: store real line breaks, not literal "\\n"
    // sequences, so the saved prose renders as paragraphs and the readiness
    // gate scores the article as it will actually render.
    const generatedBody = generated.body_md.replace(/\\r\\n/g, "\n").replace(/\\n/g, "\n");
    // A zero-count snapshot says only "this platform is empty"; a stale count ages
    // into a false statement. Publish the block only when there is something to show.
    const sessionSnapshot = evidence.publicUpcoming > 0
      ? "\n\n" + editorialSnapshotMarkdown(evidence)
      : "";
    const enrichedBody = generatedBody + editorialNote + sessionSnapshot;
    const heroUrl = "https://ilwirsports.app/og/cards/" + candidate.sport + ".png";
    // Always save as an agent-owned draft first; never mutate a manually owned
    // row or attempt to bypass the CMS readiness gate.
    const { data: saved, error: insertError } = await db.from("articles").insert({
      slug: candidate.slug,
      title: candidate.title,
      excerpt: String(generated.excerpt ?? "").slice(0, 280),
      body_md: enrichedBody,
      hero_url: heroUrl,
      author_name: "ILWIR Editorial",
      sport_slug: candidate.sport,
      city: candidate.city,
      country_code: "MY",
      seo_title: String(generated.seo_title ?? "").slice(0, 65),
      meta_description: String(generated.meta_description ?? "").slice(0, 165),
      faq: Array.isArray(generated.faq) ? generated.faq : [],
      status: "draft",
      metadata: { ...proof, autopilot_status: "reviewing" },
    }).select("id,updated_at").maybeSingle();
    if (insertError?.code === "23505") {
      result.state = "quality_blocked_draft";
      result.blockers = ["topic_already_claimed_by_another_worker"];
      await finish("skipped", result.blockers[0]);
      return result;
    }
    if (insertError || !saved) throw new Error("Agent-owned editorial draft could not be saved");
    let score = 0;
    let readinessBlocked = true;
    try {
      const report = await buildReadinessReport({
        id: saved.id, slug: candidate.slug, title: candidate.title,
        body_md: enrichedBody,
        hero_url: heroUrl, author_name: "ILWIR Editorial",
        faq: Array.isArray(generated.faq) ? generated.faq : [],
        sport_slug: candidate.sport, country_code: "MY", city: candidate.city,
      });
      score = report.score;
      readinessBlocked = report.verdict === "block";
    } catch { problems.push("cms_readiness_unavailable"); }
    result.readiness = score;
    if (score < 80) problems.push("cms_readiness_below_80");
    if (readinessBlocked) problems.push("cms_publish_verdict_blocked");
    if (problems.length) {
      result.state = "quality_blocked_draft";
      result.blockers = [...new Set(problems)];
      await db.from("articles").update({
        metadata: { ...proof, autopilot_status: "blocked", autopilot_blockers: result.blockers.join(",").slice(0, 800), readiness_score: score },
      }).eq("id", saved.id).eq("status", "draft").eq("updated_at", saved.updated_at)
        .contains("metadata", { auto: true, article_agent: "hub" });
      await finish("skipped", JSON.stringify({ slug: candidate.slug, published: false, blocked: result.blockers }).slice(0, 400));
      return result;
    }
    // CAS + agent identity guard; a person or another worker can safely take
    // control of the draft before this point, in which case we do NOT publish.
    const { data: published, error: publishError } = await db.from("articles")
      .update({
        status: "published", published_at: new Date().toISOString(),
        metadata: {
          ...proof, autopilot_status: "published", indexable: true,
          readiness_score: score, autopilot_checked_at: new Date().toISOString(),
        },
      })
      .eq("id", saved.id).eq("status", "draft").eq("updated_at", saved.updated_at)
      .contains("metadata", { auto: true, article_agent: "hub" })
      .select("slug").maybeSingle();
    if (publishError || !published) {
      result.state = "quality_blocked_draft";
      result.blockers = ["editorial_draft_changed_before_publish"];
      await finish("failed", result.blockers[0]);
      return result;
    }
    result.state = "generated_and_published";
    await finish("completed", JSON.stringify({ slug: candidate.slug, published: true, readiness: score }));
    try { result.sitemap = await submitArticleSitemap(env); }
    catch { result.sitemap = "submission_unavailable"; }
    return result;
  } catch (error) {
    result.state = "failed";
    result.blockers = [error instanceof Error ? error.message.slice(0, 100) : "editorial_worker_error"];
    await finish("failed", result.blockers[0]);
    return result;
  }
}

