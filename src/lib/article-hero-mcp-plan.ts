/** Spec036 A64: pure preview/gate logic for a confirmed, cost-bearing MCP hero job. */
export type EditableHeroArticle = {
  id: string;
  slug: string;
  title: string;
  status: string;
  updated_at?: string | null;
  hero_url?: string | null;
  hero_job_status?: string | null;
  hero_job_started_at?: string | null;
  sport_slug?: string | null;
  city?: string | null;
  country_code?: string | null;
};

const STALE_JOB_MS = 5 * 60_000;

export function heroMcpEligibility(
  article: EditableHeroArticle,
  nowMs = Date.now(),
): { allowed: true } | { allowed: false; reason: string } {
  if (!["draft", "scheduled"].includes(article.status)) {
    return { allowed: false, reason: "Only draft or scheduled articles can receive a generated hero." };
  }
  if (!/^[a-z0-9-]{1,160}$/.test(article.slug)) {
    return { allowed: false, reason: "The article needs a valid saved slug." };
  }
  if (article.hero_job_status === "processing") {
    const t = Date.parse(article.hero_job_started_at ?? "");
    if (Number.isFinite(t) && nowMs - t < STALE_JOB_MS) {
      return { allowed: false, reason: "The hero is already being generated. Check status instead of retrying." };
    }
  }
  return { allowed: true };
}

export function buildHeroMcpPrompt(article: EditableHeroArticle, angle?: string | null): string {
  const clean = (s: string | null | undefined, max = 120) =>
    String(s ?? "").replace(/[\r\n\t]+/g, " ").trim().slice(0, max);
  const subject = clean(article.title, 170);
  const sport = clean(article.sport_slug, 60) || "community sports";
  const city = clean(article.city, 100) || "a sports venue";
  const country = clean(article.country_code, 8);
  const direction = clean(angle, 500);
  return [
    "Premium editorial sports illustration for ILWIR SPORTS.",
    `Topic: ${subject}.`,
    `Sport: ${sport}. Location: ${city}${country ? ", " + country : ""}.`,
    direction ? `Visual direction: ${direction}.` : "",
    "Landscape 3:2 composition, physically believable movement, sophisticated stadium lighting, clear mobile crop.",
    "Every athlete wears compression bottoms fully covering their knees. Respectful attire and diverse athletes.",
    "Do not include text, words, logos, watermarks, UI, prices or fabricated branded products.",
    "Conceptual illustration only, never imply this is a real photograph or documentary evidence from a session.",
  ].filter(Boolean).join(" ");
}

export function heroMcpConfirmState(
  article: EditableHeroArticle,
  args: { quality: "low" | "medium"; angle?: string | null; reason: string },
) {
  return {
    id: article.id, updated_at: article.updated_at ?? null, status: article.status,
    hero_url: article.hero_url ?? null, hero_job_status: article.hero_job_status ?? null,
    quality: args.quality, angle: String(args.angle ?? "").trim(),
    reason: args.reason.trim(),
  };
}
