/**
 * T146 (FR-075) — ILWIR Journal hub (`/blog` / `/journal`) live counts and overview.
 *
 * The Journal hub is a directory over published articles: how much ILWIR has
 * published in total, per sport, and per city, plus internal links to recent
 * qualifying session recaps (T184). Counts are computed purely from live rows
 * and never hard-coded.
 */
import { createServerFn } from "@tanstack/react-start";
import { excludesNonIndexableSessionArticles } from "@/lib/session-article/visibility";
import {
  buildAutoRecapOnSessionEnd,
  buildRecapInternalLinks,
  type RecapInternalLink,
} from "@/lib/recap-auto.server";

export type JournalCountRow = {
  sport_slug?: string | null;
  city?: string | null;
};

export type JournalCounts = {
  total: number;
  sports: Array<{ slug: string; count: number }>;
  cities: Array<{ name: string; count: number }>;
};

export type JournalArticleSummary = {
  id: string;
  slug: string;
  title: string;
  excerpt: string | null;
  hero_url: string | null;
  sport_slug: string | null;
  city: string | null;
  country_code: string | null;
  published_at: string | null;
  updated_at: string | null;
  author_name: string | null;
  /** Public CMS source relationship: used only to group the journal directory. */
  product_id?: string | null;
  session_id?: string | null;
};

export function groupJournalCounts(articles: JournalCountRow[]): JournalCounts {
  const sportMap = new Map<string, number>();
  const cityMap = new Map<string, number>();

  for (const row of articles) {
    const sport = typeof row.sport_slug === "string" ? row.sport_slug.trim() : "";
    if (sport.length > 0) {
      sportMap.set(sport, (sportMap.get(sport) ?? 0) + 1);
    }

    const city = typeof row.city === "string" ? row.city.trim() : "";
    if (city.length > 0) {
      cityMap.set(city, (cityMap.get(city) ?? 0) + 1);
    }
  }

  const sports = Array.from(sportMap.entries())
    .map(([slug, count]) => ({ slug, count }))
    .sort((a, b) => b.count - a.count || a.slug.localeCompare(b.slug));

  const cities = Array.from(cityMap.entries())
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));

  return {
    total: articles.length,
    sports,
    cities,
  };
}

/** PostgREST returns at most this many rows per request by default. */
const PAGE_SIZE = 1000;

export type VerifiedReviewRow = { session_id: string; stars: number };

/**
 * Every verified, public review for the given sessions. The read is paged so
 * the PostgREST default cap cannot undercount a busy session. Only verified
 * attendance from a verified reviewer counts (Phase C).
 */
export async function fetchVerifiedReviewRows(
  db: any,
  sessionIds: string[],
): Promise<VerifiedReviewRow[]> {
  const rows: VerifiedReviewRow[] = [];
  for (let from = 0; ; from += PAGE_SIZE) {
    const { data, error } = await db
      .from("session_reviews")
      .select("id, session_id, stars")
      .in("session_id", sessionIds)
      .eq("status", "visible")
      .eq("consent_public", true)
      .eq("verified_attendance", true)
      .eq("reviewer_kind", "verified")
      .order("id", { ascending: true })
      .range(from, from + PAGE_SIZE - 1);
    if (error) throw new Error(error.message);
    const page = (data ?? []) as VerifiedReviewRow[];
    rows.push(...page);
    if (page.length < PAGE_SIZE) return rows;
  }
}

export type JournalOverview = {
  articles: JournalArticleSummary[];
  counts: JournalCounts;
  recaps: RecapInternalLink[];
};

export const getJournalOverview = createServerFn({ method: "GET" }).handler(
  async (): Promise<JournalOverview> => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const { data: articleRows, error: articleError } = await (supabaseAdmin as any)
      .from("articles")
      .select(
        "id, slug, title, excerpt, hero_url, sport_slug, city, country_code, published_at, updated_at, author_name, product_id, session_id",
      )
      .eq("status", "published")
      .or(excludesNonIndexableSessionArticles)
      .order("published_at", { ascending: false })
      .limit(200);

    if (articleError) {
      throw new Error(articleError.message);
    }

    const articles: JournalArticleSummary[] = ((articleRows ?? []) as Array<any>).map((row) => ({
      id: String(row.id ?? row.slug ?? ""),
      slug: String(row.slug ?? ""),
      title: String(row.title ?? ""),
      excerpt: row.excerpt ?? null,
      hero_url: row.hero_url ?? null,
      sport_slug: row.sport_slug ?? null,
      city: row.city ?? null,
      country_code: row.country_code ?? null,
      published_at: row.published_at ?? null,
      updated_at: row.updated_at ?? null,
      author_name: row.author_name ?? null,
      product_id: row.product_id ?? null,
      session_id: row.session_id ?? null,
    }));

    const counts = groupJournalCounts(articles);

    // Fetch recent qualifying session recaps for internal linking on the Journal hub (T184).
    let recaps: RecapInternalLink[] = [];
    try {
      const nowIso = new Date().toISOString();
      const { data: sessionRows } = await (supabaseAdmin as any)
        .from("sessions")
        .select("id, title, city, host_id, end_at, status, visibility, recap_text")
        .eq("visibility", "public")
        .neq("status", "cancelled")
        .lt("end_at", nowIso)
        .order("end_at", { ascending: false })
        .limit(30);

      const sessions = (sessionRows ?? []) as Array<any>;
      if (sessions.length > 0) {
        const sessionIds = sessions.map((s) => s.id).filter(Boolean);
        const [reviewRows, photoRows] = await Promise.all([
          // Phase C: verified reviews only (guest/member never count), paged.
          fetchVerifiedReviewRows(supabaseAdmin as any, sessionIds),
          (async () => {
            const { data: albumRows } = await (supabaseAdmin as any)
              .from("gallery_albums")
              .select("id, session_id")
              .in("session_id", sessionIds);
            const albums = (albumRows ?? []) as Array<{ id: string; session_id: string | null }>;
            const albumToSession = new Map(albums.map((a) => [a.id, a.session_id]));
            if (albumToSession.size === 0) return [];
            const { data: itemRows } = await (supabaseAdmin as any)
              .from("gallery_items")
              .select("album_id")
              .in("album_id", Array.from(albumToSession.keys()));
            return ((itemRows ?? []) as Array<{ album_id: string }>).map((it) => ({
              session_id: albumToSession.get(it.album_id) ?? null,
            }));
          })(),
        ]);

        const reviewsBySession = new Map<string, Array<{ stars: number }>>();
        for (const rev of reviewRows) {
          const sid = String(rev.session_id ?? "");
          if (!sid) continue;
          const list = reviewsBySession.get(sid) ?? [];
          list.push({ stars: Number(rev.stars ?? 5) });
          reviewsBySession.set(sid, list);
        }

        const photosBySession = new Map<string, number>();
        for (const ph of (photoRows ?? []) as Array<any>) {
          const sid = String(ph.session_id ?? "");
          if (!sid) continue;
          photosBySession.set(sid, (photosBySession.get(sid) ?? 0) + 1);
        }

        const evaluated = sessions.map((s) => {
          const auto = buildAutoRecapOnSessionEnd({
            id: s.id,
            title: s.title ?? "Session",
            city: s.city ?? null,
            host_id: s.host_id ?? null,
            end_at: s.end_at ?? null,
            status: s.status ?? null,
            visibility: s.visibility ?? "public",
            write_up: s.recap_text ?? null,
            // Rows are already filtered to verified attendance at the query (Phase C).
            verified_reviews: (reviewsBySession.get(s.id) ?? []).map((r: any) => ({ ...r, reviewerKind: "verified" as const })),
            photo_count: photosBySession.get(s.id) ?? 0,
          });
          return {
            sessionId: auto.sessionId,
            title: auto.summary.title,
            city: auto.summary.city,
            hostId: s.host_id ?? null,
            qualifiesForIndex: auto.qualifiesForIndex,
          };
        });

        recaps = buildRecapInternalLinks(evaluated, { surface: "journal" }).slice(0, 6);
      }
    } catch {
      recaps = [];
    }

    return {
      articles,
      counts,
      recaps,
    };
  },
);
