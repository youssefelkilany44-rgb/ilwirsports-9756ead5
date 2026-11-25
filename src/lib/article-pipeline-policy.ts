import type { RuntimeSource } from "@/lib/article-runtime-policy";

/** Operator policy for the existing hosted Article Brain worker. */
export const ARTICLE_PIPELINE_POLICY_VERSION = "2026-11-25.1" as const;
export const ARTICLE_PUBLICATION_TIME_ZONE = "Asia/Kuala_Lumpur" as const;

export type ArticlePipelineStage = "generation" | "review" | "hero" | "maintenance";
export type ArticlePipelinePolicy = {
  version: typeof ARTICLE_PIPELINE_POLICY_VERSION;
  publicationTarget: number;
  generationAttempts: number;
  revisionAttempts: number;
  reviewAttempts: number;
  heroAttempts: number;
  maxPublicationsPerTick: number;
  maxTickDurationMs: number;
  retryLimit: number;
};

/** Revisions are INCLUDED in the ten generation attempts, never extra credit. */
export const DEFAULT_ARTICLE_PIPELINE_POLICY: Readonly<ArticlePipelinePolicy> = {
  version: ARTICLE_PIPELINE_POLICY_VERSION,
  publicationTarget: 10,
  generationAttempts: 10,
  revisionAttempts: 3,
  reviewAttempts: 10,
  heroAttempts: 1,
  maxPublicationsPerTick: 3,
  maxTickDurationMs: 90_000,
  retryLimit: 3,
};

export type ArticlePipelineWork = {
  policy: ArticlePipelinePolicy;
  stage: ArticlePipelineStage;
  generationKind: "product" | "hub";
  lease: string;
  turn: number;
  deadline: number;
  runtimeEnabled?: boolean;
  researchSources?: RuntimeSource[];
};

export function parseArticlePipelinePolicy(value: unknown): ArticlePipelinePolicy | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const p = value as Record<string, unknown>;
  if (p.version !== ARTICLE_PIPELINE_POLICY_VERSION) return null;
  const integer = (key: keyof ArticlePipelinePolicy, min: number, max: number) => {
    const value = p[key];
    return typeof value === "number" && Number.isInteger(value) && value >= min && value <= max;
  };
  if (
    !integer("publicationTarget", 10, 30) ||
    !integer("generationAttempts", 0, 10) ||
    !integer("revisionAttempts", 0, 3) ||
    !integer("reviewAttempts", 0, 10) ||
    !integer("heroAttempts", 0, 1) ||
    !integer("maxPublicationsPerTick", 1, 3) ||
    !integer("maxTickDurationMs", 75_000, 90_000) ||
    !integer("retryLimit", 1, 3)
  )
    return null;
  if ((p.revisionAttempts as number) > (p.generationAttempts as number)) return null;
  return { ...p } as ArticlePipelinePolicy;
}

/** Do not start another bounded operation when it cannot fit this request. */
export function articleStageFits(
  work: ArticlePipelineWork | undefined,
  requiredMs: number,
  now = Date.now(),
): boolean {
  return !work || (Number.isFinite(work.deadline) && work.deadline - now >= requiredMs);
}

export function parseArticlePipelineDiagnostics(value: unknown): Record<string, string> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const entries = Object.entries(value);
  if (
    !entries.length ||
    entries.some(
      ([key, code]) =>
        !["stage", "budget", "editorial", "review", "hero"].includes(key) ||
        typeof code !== "string" ||
        !/^[a-z0-9_:]{1,100}$/.test(code),
    )
  )
    return null;
  return Object.fromEntries(entries) as Record<string, string>;
}

export type ArticlePublicationDay = {
  day: string;
  timeZone: typeof ARTICLE_PUBLICATION_TIME_ZONE;
  policyVersion: string;
  target: number;
  attempted: number;
  generated: number;
  rejected: number;
  published: number;
  publiclyVerified: number;
  verifiedBacklog: number;
  reviewableBacklog: number;
  activeReviewBacklog?: number;
  generationRemaining: number;
  reviewRemaining: number;
  shortfall: number;
  publicVerificationShortfall: number;
  minimumGenerationDeficit: number;
  minimumReviewDeficit: number;
  completeDay: boolean;
  fullDayObserved: boolean;
  accepted: boolean;
  optimisticMaximumPublications?: number;
  unavoidablePublicationDeficit?: number;
  spendingEvidence: "attempt_caps_only_cost_unavailable";
  alert: "target_shortfall" | "public_verification_shortfall" | "none";
};

export function parseArticlePublicationDay(value: unknown): ArticlePublicationDay | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const r = value as Record<string, unknown>;
  const active = r.activeReviewBacklog ?? 0;
  if (typeof active !== "number" || !Number.isSafeInteger(active) || active < 0) return null;
  const counts = [
    "target",
    "attempted",
    "generated",
    "rejected",
    "published",
    "publiclyVerified",
    "verifiedBacklog",
    "reviewableBacklog",
    "generationRemaining",
    "reviewRemaining",
    "shortfall",
    "publicVerificationShortfall",
    "minimumGenerationDeficit",
    "minimumReviewDeficit",
  ];
  if (
    typeof r.day !== "string" ||
    !/^\d{4}-\d{2}-\d{2}$/.test(r.day) ||
    r.timeZone !== ARTICLE_PUBLICATION_TIME_ZONE ||
    r.policyVersion !== ARTICLE_PIPELINE_POLICY_VERSION ||
    counts.some(
      (k) => typeof r[k] !== "number" || !Number.isSafeInteger(r[k]) || (r[k] as number) < 0,
    ) ||
    typeof r.completeDay !== "boolean" ||
    typeof r.fullDayObserved !== "boolean" ||
    typeof r.accepted !== "boolean" ||
    r.spendingEvidence !== "attempt_caps_only_cost_unavailable" ||
    !["target_shortfall", "public_verification_shortfall", "none"].includes(String(r.alert))
  )
    return null;
  if (
    (r.publiclyVerified as number) > (r.published as number) ||
    (r.target as number) < 10 ||
    (r.target as number) > 30 ||
    r.shortfall !== Math.max(0, (r.target as number) - (r.published as number)) ||
    r.publicVerificationShortfall !==
      Math.max(0, (r.target as number) - (r.publiclyVerified as number)) ||
    r.minimumGenerationDeficit !==
      Math.max(
        0,
        (r.shortfall as number) -
          (r.verifiedBacklog as number) -
          active -
          (r.reviewableBacklog as number) -
          (r.generationRemaining as number),
      ) ||
    r.minimumReviewDeficit !==
      Math.max(
        0,
        (r.shortfall as number) -
          (r.verifiedBacklog as number) -
          active -
          (r.reviewRemaining as number),
      ) ||
    r.accepted !== (r.completeDay && r.fullDayObserved && r.publicVerificationShortfall === 0)
  )
    return null;
  const maximum =
    (r.published as number) +
    (r.verifiedBacklog as number) +
    active +
    Math.min(
      (r.reviewableBacklog as number) + (r.generationRemaining as number),
      r.reviewRemaining as number,
    );
  if (
    (r.optimisticMaximumPublications !== undefined &&
      r.optimisticMaximumPublications !== maximum) ||
    (r.unavoidablePublicationDeficit !== undefined &&
      r.unavoidablePublicationDeficit !== Math.max(0, (r.target as number) - maximum))
  )
    return null;
  return {
    ...r,
    activeReviewBacklog: active,
    optimisticMaximumPublications: maximum,
    unavoidablePublicationDeficit: Math.max(0, (r.target as number) - maximum),
  } as ArticlePublicationDay;
}
