import { sha256Hex } from "@/lib/sha256";
import { articleStyleFlags } from "@/lib/article-style-policy";

export const ARTICLE_RUNTIME_VERSION = "ilwir-article-runtime-1" as const;
export const ARTICLE_UPSTREAM_PINS = {
  claudeBlog: {
    repository: "AgriciDaniel/claude-blog",
    commit: "4f9c2cb8fd17f594e868d6c2ce0e8fb2c971f987",
    license: "MIT; nested NOTICE exceptions",
    mode: "original_runtime_equivalent",
  },
  seoSkills: {
    repository: "Illyism/seo-skills",
    commit: "a158c36a1c2c84a44ee7a1ae69c009caf73e1a35",
    license: "README declares MIT; no standalone license text at pin",
    mode: "original_runtime_equivalent",
  },
  everything: {
    repository: "HeyPuter/everything",
    commit: "97b07c0f16f0883b22348f0df52dd73bbb45fe8d",
    license: "MIT, third-party exceptions",
    mode: "application_reference_only_not_seo_runtime",
  },
  humanizer: {
    repository: "blader/humanizer",
    commit: "a32f24407364c74c812b43c15926d638bee1e072",
    license: "MIT",
    version: "4.0.0",
    mode: "attributed_style_method_with_original_code",
  },
} as const;

const base = {
  version: ARTICLE_RUNTIME_VERSION,
  owner: "agent04",
  permissions: ["public_catalog", "public_editorial_evidence", "agent_owned_draft"],
  retry: "changed_revision_or_expired_evidence_only",
  failure: "block_publication",
  extraPaidCalls: 0,
} as const;
export const ARTICLE_RUNTIME_SKILLS = [
  {
    ...base,
    name: "research",
    tools: ["approved_public_get", "gsc_observed_queries"],
    sourceRequirements: ["exact approved URL", "retrieval time", "geography", "intent"],
    timeoutMs: 16000,
    maxCalls: 4,
    gate: "current source evidence; no invented market metrics",
  },
  {
    ...base,
    name: "brief_and_intent",
    tools: ["local_pure_validation"],
    sourceRequirements: ["bound catalog or saved editorial brief"],
    timeoutMs: 1000,
    maxCalls: 0,
    gate: "one named audience and differentiated intent",
  },
  {
    ...base,
    name: "writing",
    tools: ["approved_model_gateway"],
    sourceRequirements: ["current brief and facts"],
    timeoutMs: 65000,
    maxCalls: 1,
    gate: "existing writing budget and source/readiness gates",
  },
  {
    ...base,
    name: "humanizer",
    tools: ["bounded_prose_edits", "fresh_gateway_review"],
    sourceRequirements: ["whole draft", "protected factual spans"],
    timeoutMs: 1000,
    maxCalls: 0,
    gate: "zero deterministic flags and zero independent style flags",
  },
  {
    ...base,
    name: "fact_check",
    tools: ["catalog_comparison", "fresh_gateway_review"],
    sourceRequirements: ["current facts", "fetched source passages"],
    timeoutMs: 25000,
    maxCalls: 0,
    gate: "no unsupported claim in the existing independent review",
  },
  {
    ...base,
    name: "originality",
    tools: ["complete_database_corpus"],
    sourceRequirements: ["all draft/manual/published bodies", "exact content digest"],
    timeoutMs: 8000,
    maxCalls: 1,
    gate: "complete corpus; five-word-shingle overlap below 35%",
  },
  {
    ...base,
    name: "source_verification",
    tools: ["approved_public_get", "canonical_source_binding"],
    sourceRequirements: ["current source revision", "exact nonredirected URLs"],
    timeoutMs: 16000,
    maxCalls: 4,
    gate: "all citations bound to current retrieved evidence",
  },
  {
    ...base,
    name: "internal_linking",
    tools: ["public_route_inventory"],
    sourceRequirements: ["canonical product", "published public destinations"],
    timeoutMs: 1000,
    maxCalls: 0,
    gate: "all links verified; no private or invented route",
  },
  {
    ...base,
    name: "cannibalization",
    tools: ["complete_title_intent_inventory"],
    sourceRequirements: ["manual and draft inventory"],
    timeoutMs: 8000,
    maxCalls: 1,
    gate: "no duplicate slug/title or same primary intent",
  },
  {
    ...base,
    name: "metadata_schema",
    tools: ["local_pure_validation", "existing_public_probe"],
    sourceRequirements: ["visible FAQ and text", "real author", "canonical URL"],
    timeoutMs: 1000,
    maxCalls: 0,
    gate: "bounded metadata and existing public structured-data verification",
  },
  {
    ...base,
    name: "image_accessibility",
    tools: ["approved_gallery_or_brand_asset"],
    sourceRequirements: ["existing media provenance", "descriptive title/alt text"],
    timeoutMs: 1000,
    maxCalls: 0,
    gate: "approved hero; no misleading generated product image",
  },
  {
    ...base,
    name: "localization",
    tools: ["local_pure_validation"],
    sourceRequirements: ["MY or SG context", "source currency and dates"],
    timeoutMs: 1000,
    maxCalls: 0,
    gate: "explicit locale; no invented local availability or rules",
  },
  {
    ...base,
    name: "gap_cluster_decay_strategy",
    tools: ["gsc_observed_queries", "private_article_memory"],
    sourceRequirements: ["comparable observed periods", "complete inventory", "MYT report period"],
    timeoutMs: 16000,
    maxCalls: 2,
    gate: "unknown stays unknown; refresh recommendations preserve manual ownership",
  },
  {
    ...base,
    name: "independent_editorial_review",
    tools: ["approved_model_gateway"],
    sourceRequirements: ["exact article version", "prepared runtime evidence"],
    timeoutMs: 25000,
    maxCalls: 1,
    gate: "existing separate review budget; score>=90 and zero defects",
  },
] as const;

export type RuntimeDraft = {
  id: string;
  updated_at: string;
  status: string;
  slug: string;
  title: string;
  body_md: string | null;
  excerpt?: string | null;
  seo_title?: string | null;
  meta_description?: string | null;
  hero_url: string | null;
  author_name?: string | null;
  faq: unknown;
  metadata: unknown;
  product_id?: string | null;
};
export type RuntimeSource = {
  url: string;
  observedAt: string;
  digest: string;
  excerpt: string;
  scope: string;
  kind: "internal_route" | "reviewed_authority";
  status: 200;
};
export type RuntimeInventory = {
  complete: boolean;
  similarity: number | null;
  duplicateIdentity: boolean;
  competingIntent: boolean;
  count: number;
  internalLinks: string[];
};
export type RuntimeStageResult = {
  name: string;
  state: "passed" | "blocked" | "pending";
  reason: string;
};
export type ArticleRuntimeReport = {
  version: typeof ARTICLE_RUNTIME_VERSION;
  fingerprint: string;
  inputDigest: string;
  observedAt: string;
  locale: "en-MY";
  geography: "MY";
  kind: "product" | "hub";
  state: "prepared" | "blocked";
  stages: RuntimeStageResult[];
  sources: RuntimeSource[];
  verifiedLinks: string[];
  styleFlags: string[];
  corpus: { complete: boolean; similarity: number | null; count: number };
};

export function runtimeInputDigest(a: RuntimeDraft) {
  return sha256Hex(
    JSON.stringify([
      a.id,
      a.updated_at,
      a.slug,
      a.title,
      a.body_md,
      a.excerpt,
      a.seo_title,
      a.meta_description,
      a.hero_url,
      a.author_name,
      a.faq,
      a.product_id,
      a.metadata,
    ]),
  );
}

/** The supported Markdown dialect is explicit; raw HTML/reference links fail closed. */
export function articleRuntimeLinks(body: string): { links: string[]; unsupported: boolean } {
  const prose = body.replace(/```[\s\S]*?```|~~~[\s\S]*?~~~/g, "").replace(/`[^`\n]*`/g, "");
  const links = [...prose.matchAll(/!?\[[^\]\n]*\]\(([^\s)]+)(?:\s+"[^"\n]*")?\)/g)].map(
    (m) => m[1],
  );
  links.push(
    ...[...prose.matchAll(/https?:\/\/[^\s<>"`]+/g)].map((m) => m[0].replace(/[),.;!?]+$/, "")),
  );
  const unsupported = /<\s*(?:a|img|iframe|script)\b|\]\s*\[|^\s*\[[^\]]+\]:|<https?:/im.test(
    prose,
  );
  return { links: [...new Set(links)], unsupported };
}

export function runtimeCanonicalLink(value: string): string | null {
  if (value.startsWith("#") && /^#[a-zA-Z0-9_-]+$/.test(value)) return value;
  if (value.startsWith("/") && !value.startsWith("//")) value = "https://ilwirsports.app" + value;
  try {
    const url = new URL(value);
    if (
      url.protocol !== "https:" ||
      url.username ||
      url.password ||
      url.port ||
      url.search ||
      url.hash ||
      url.href !== value
    )
      return null;
    return url.href;
  } catch {
    return null;
  }
}

export function buildArticleRuntimeReport(
  a: RuntimeDraft,
  inventory: RuntimeInventory,
  sources: RuntimeSource[],
  context: {
    kind: "product" | "hub";
    canonicalProduct?: string;
    sourceCurrent: boolean;
    heroApproved: boolean;
    now?: Date;
  },
): ArticleRuntimeReport {
  const now = context.now ?? new Date();
  const meta =
    a.metadata && typeof a.metadata === "object" && !Array.isArray(a.metadata)
      ? (a.metadata as Record<string, unknown>)
      : {};
  const links = articleRuntimeLinks(a.body_md ?? "");
  const canonical = context.canonicalProduct && runtimeCanonicalLink(context.canonicalProduct);
  const validSources = sources.filter(
    (s) =>
      s.status === 200 &&
      /^[0-9a-f]{64}$/.test(s.digest) &&
      runtimeCanonicalLink(s.url) === s.url &&
      Number.isFinite(Date.parse(s.observedAt)) &&
      Date.parse(s.observedAt) <= now.getTime() + 60_000 &&
      now.getTime() - Date.parse(s.observedAt) <= 86_400_000,
  );
  const approved = new Set([...(canonical ? [canonical] : []), ...validSources.map((s) => s.url)]);
  const unverified = links.links.filter((link) => {
    const url = runtimeCanonicalLink(link);
    return !url || (!url.startsWith("#") && !approved.has(url));
  });
  const internal = links.links
    .map(runtimeCanonicalLink)
    .filter((s): s is string => !!s && s.startsWith("https://ilwirsports.app/"));
  const fields = [
    a.title,
    a.body_md ?? "",
    a.excerpt ?? "",
    a.seo_title ?? "",
    a.meta_description ?? "",
    Array.isArray(a.faq)
      ? a.faq
          .flatMap((f) =>
            f && typeof f === "object" ? Object.values(f).filter((v) => typeof v === "string") : [],
          )
          .join("\n")
      : "",
  ];
  const flags = articleStyleFlags(fields.join("\n"));
  const faq = Array.isArray(a.faq) ? (a.faq as Array<{ q?: unknown; a?: unknown }>) : [];
  const stages: RuntimeStageResult[] = [];
  const check = (name: string, ok: boolean, reason: string) =>
    stages.push({ name, state: ok ? "passed" : "blocked", reason });
  const brief = meta.editorial_brief as
    | { slug?: unknown; title?: unknown; angle?: unknown; city?: unknown }
    | undefined;
  check(
    "brief_and_intent",
    context.kind === "product"
      ? !!canonical
      : !!brief &&
          brief.slug === a.slug &&
          brief.title === a.title &&
          typeof brief.angle === "string" &&
          brief.angle.length >= 10,
    "current_catalog_or_saved_differentiated_brief",
  );
  check(
    "research",
    context.sourceCurrent &&
      (context.kind === "product" || validSources.some((s) => s.kind === "internal_route")),
    "current_source_and_retrieval_evidence_required",
  );
  check(
    "humanizer",
    flags.length === 0 &&
      !!meta.article_style &&
      (meta.article_style as { resultDigest?: unknown }).resultDigest ===
        sha256Hex(a.body_md ?? ""),
    "whole_draft_style_digest_and_zero_flags",
  );
  check(
    "originality",
    inventory.complete && inventory.similarity !== null && inventory.similarity < 0.35,
    "complete_corpus_and_under_35_percent_overlap",
  );
  check(
    "source_verification",
    !links.unsupported && unverified.length === 0 && validSources.length === sources.length,
    "every_link_requires_current_evidence",
  );
  check(
    "internal_linking",
    internal.length >= (context.kind === "product" ? 1 : 2) &&
      (!canonical || internal.includes(canonical)),
    "real_public_navigation_and_canonical_product",
  );
  check(
    "cannibalization",
    inventory.complete && !inventory.duplicateIdentity && !inventory.competingIntent,
    "complete_manual_and_draft_identity_intent_inventory",
  );
  check(
    "metadata_schema",
    !!a.slug &&
      /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(a.slug) &&
      !!a.title &&
      a.title.length <= 180 &&
      !!a.author_name?.trim() &&
      !!a.seo_title &&
      a.seo_title.length <= 65 &&
      !!a.meta_description &&
      a.meta_description.length <= 165 &&
      faq.length >= 3 &&
      faq.every(
        (f) =>
          typeof f.q === "string" &&
          typeof f.a === "string" &&
          f.q.trim().length > 0 &&
          f.a.trim().length >= 20,
      ),
    "visible_metadata_faq_and_existing_public_schema_probe",
  );
  check(
    "image_accessibility",
    context.heroApproved && !!a.hero_url && a.title.trim().length >= 8,
    "approved_media_and_descriptive_article_title_alt",
  );
  check(
    "localization",
    context.kind === "product" ||
      (!!brief && typeof brief.city === "string" && brief.city.length > 0),
    "english_malaysia_context_no_claim_of_translation",
  );
  stages.push(
    {
      name: "fact_check",
      state: "pending",
      reason: "fresh_independent_review_must_check_current_fact_and_source_pack",
    },
    {
      name: "independent_editorial_review",
      state: "pending",
      reason: "separate_paid_review_receipt_required",
    },
  );
  const inputDigest = runtimeInputDigest(a);
  const report = {
    version: ARTICLE_RUNTIME_VERSION,
    inputDigest,
    observedAt: now.toISOString(),
    locale: "en-MY" as const,
    geography: "MY" as const,
    kind: context.kind,
    state: stages.some((s) => s.state === "blocked") ? ("blocked" as const) : ("prepared" as const),
    stages,
    sources: validSources,
    verifiedLinks: [...approved],
    styleFlags: flags,
    corpus: {
      complete: inventory.complete,
      similarity: inventory.similarity,
      count: inventory.count,
    },
  };
  return { ...report, fingerprint: sha256Hex(JSON.stringify(report)) };
}
