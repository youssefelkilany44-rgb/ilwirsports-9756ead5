/**
 * Grounded article cluster generator.
 *
 * Iterates real ILWIR data (sessions + clubs) grouped by sport+city.
 * Generates a draft article ONLY when the sport+city pair meets the
 * grounding threshold (sessions >= 3 OR clubs >= 2). Otherwise skips
 * and records the reason in the report.
 *
 * Uses the existing `generateArticleDraft` AI pipeline so every
 * article references real clubs, sessions, sport, country, city
 * and ships with FAQs + internal links from the same prompt.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { SPORTS, COUNTRIES } from "@/lib/seo-taxonomy";
import { generateArticleDraft } from "@/lib/admin-articles-ai.functions";
import { validateGroundedDraft } from "@/lib/article-validator";

async function assertAdmin(userId: string) {
  const { data, error } = await supabaseAdmin
    .from("user_roles")
    .select("role")
    .eq("user_id", userId);
  if (error) throw new Error(error.message);
  if (!(data ?? []).some((r: any) => r.role === "admin")) throw new Error("Admin access required");
}

const PRIORITY_SPORTS = [
  "football",
  "futsal",
  "badminton",
  "basketball",
  "running",
  "cycling",
  "volleyball",
  "hiking",
];

const Input = z.object({
  sport_slugs: z.array(z.string()).max(40).optional(),
  max_per_sport: z.number().int().min(1).max(20).default(15),
  dry_run: z.boolean().default(false),
});

type SkipReason =
  | "below_threshold"
  | "unknown_country"
  | "unknown_sport"
  | "ai_error"
  | "insert_error"
  | "duplicate_slug"
  | "validator_failed";

type Row = {
  sport: string;
  city: string | null;
  country_code: string | null;
  sessions: number;
  clubs: number;
  status: "generated" | "skipped";
  reason?: SkipReason;
  article_slug?: string;
  error?: string;
};

function inferCountryCode(city: string | null): string | null {
  if (!city) return null;
  const needle = city.toLowerCase();
  for (const c of COUNTRIES) {
    if (c.primaryCities.some((pc) => pc.toLowerCase() === needle)) return c.code;
  }
  return null;
}

export const batchGenerateArticleClusters = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => Input.parse(d))
  .handler(async ({ data, context }) => {
    await assertAdmin((context as any).userId);

    const slugs = (data.sport_slugs?.length ? data.sport_slugs : PRIORITY_SPORTS).map((s) =>
      s.toLowerCase(),
    );

    // 1. Resolve sport ids
    const { data: sports, error: sErr } = await supabaseAdmin
      .from("sports")
      .select("id, slug, name")
      .in("slug", slugs);
    if (sErr) throw new Error(sErr.message);

    const rows: Row[] = [];

    for (const sport of sports ?? []) {
      const sportDef = SPORTS.find((s) => s.slug === sport.slug);
      if (!sportDef) {
        rows.push({
          sport: sport.slug,
          city: null,
          country_code: null,
          sessions: 0,
          clubs: 0,
          status: "skipped",
          reason: "unknown_sport",
        });
        continue;
      }

      // 2. Aggregate sessions + clubs by city
      const [{ data: sessRows }, { data: clubRows }] = await Promise.all([
        supabaseAdmin.from("sessions").select("city").eq("sport_id", sport.id),
        supabaseAdmin.from("clubs").select("city").eq("sport_id", sport.id),
      ]);

      const byCity = new Map<string, { sessions: number; clubs: number }>();
      const bump = (city: string | null | undefined, key: "sessions" | "clubs") => {
        const k = (city ?? "").trim();
        if (!k) return;
        const cur = byCity.get(k) ?? { sessions: 0, clubs: 0 };
        cur[key] += 1;
        byCity.set(k, cur);
      };
      (sessRows ?? []).forEach((r: any) => bump(r.city, "sessions"));
      (clubRows ?? []).forEach((r: any) => bump(r.city, "clubs"));

      // Sport with zero grounded cities → record one summary skip row
      if (byCity.size === 0) {
        rows.push({
          sport: sport.slug,
          city: null,
          country_code: null,
          sessions: (sessRows ?? []).length,
          clubs: (clubRows ?? []).length,
          status: "skipped",
          reason: "below_threshold",
          error: "No sessions or clubs carry a city value — cannot ground sport+city articles",
        });
        continue;
      }

      let generated = 0;
      // Phase 7: strict real-data gate — require BOTH ≥1 real session AND ≥1 real club.
      // Blocks country-only / empty / synthetic paths.
      const qualified = [...byCity.entries()]
        .filter(([city, v]) => Boolean(city) && v.sessions >= 1 && v.clubs >= 1)
        .sort((a, b) => b[1].sessions + b[1].clubs - (a[1].sessions + a[1].clubs));

      for (const [city, counts] of qualified) {
        if (generated >= data.max_per_sport) break;
        const cc = inferCountryCode(city);
        if (!cc) {
          rows.push({
            sport: sport.slug,
            city,
            country_code: null,
            ...counts,
            status: "skipped",
            reason: "unknown_country",
          });
          continue;
        }
        if (data.dry_run) {
          rows.push({
            sport: sport.slug,
            city,
            country_code: cc,
            ...counts,
            status: "generated",
            article_slug: "(dry_run)",
          });
          generated += 1;
          continue;
        }
        try {
          const draft = await (generateArticleDraft as any)({
            data: { sport_slug: sport.slug, country_code: cc, city },
            context,
          });

          // Strict pre-generation validator: real entities, internal links,
          // FAQs, author attribution, JSON-LD, non-generic body.
          const [{ data: realSessions }, { data: realClubs }] = await Promise.all([
            supabaseAdmin
              .from("sessions")
              .select("id, title, slug")
              .eq("sport_id", sport.id)
              .eq("city", city),
            supabaseAdmin
              .from("clubs")
              .select("id, name, slug")
              .eq("sport_id", sport.id)
              .eq("city", city),
          ]);
          const verdict = validateGroundedDraft(draft, {
            sport: sport.slug,
            city,
            country_code: cc,
            realSessions: (realSessions ?? []) as any,
            realClubs: (realClubs ?? []) as any,
          });
          if (!verdict.ok) {
            rows.push({
              sport: sport.slug,
              city,
              country_code: cc,
              ...counts,
              status: "skipped",
              reason: "validator_failed",
              error: verdict.errors.join(","),
            });
            continue;
          }

          const { error: insErr } = await supabaseAdmin.from("articles").insert({
            slug: draft.slug,
            title: draft.title,
            excerpt: draft.excerpt,
            seo_title: draft.seo_title,
            meta_description: draft.meta_description,
            body_md: draft.body_md,
            faq: draft.faq,
            author_name: draft.author_name,
            sport_slug: draft.sport_slug,
            country_code: draft.country_code,
            city: draft.city,
            status: "draft",
          });
          if (insErr) {
            rows.push({
              sport: sport.slug,
              city,
              country_code: cc,
              ...counts,
              status: "skipped",
              reason: "insert_error",
              error: insErr.message,
            });
            continue;
          }
          rows.push({
            sport: sport.slug,
            city,
            country_code: cc,
            ...counts,
            status: "generated",
            article_slug: draft.slug,
          });
          generated += 1;
        } catch (e: any) {
          rows.push({
            sport: sport.slug,
            city,
            country_code: cc,
            ...counts,
            status: "skipped",
            reason: "ai_error",
            error: String(e?.message ?? e),
          });
        }
      }

      // Below-threshold cities also recorded so the report shows the gap
      for (const [city, counts] of byCity.entries()) {
        if (counts.sessions >= 1 && counts.clubs >= 1) continue;
        rows.push({
          sport: sport.slug,
          city,
          country_code: inferCountryCode(city),
          ...counts,
          status: "skipped",
          reason: "below_threshold",
        });
      }
    }

    const generated = rows.filter((r) => r.status === "generated").length;
    const skipped = rows.filter((r) => r.status === "skipped").length;
    const sportsCovered = new Set(rows.filter((r) => r.status === "generated").map((r) => r.sport))
      .size;
    const citiesCovered = new Set(rows.filter((r) => r.status === "generated").map((r) => r.city))
      .size;

    return {
      summary: {
        sports_requested: slugs.length,
        sports_covered: sportsCovered,
        cities_covered: citiesCovered,
        articles_generated: generated,
        articles_skipped: skipped,
        new_internal_links_est: generated * 6,
      },
      rows,
    };
  });
