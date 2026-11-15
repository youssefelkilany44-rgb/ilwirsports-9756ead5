/**
 * T184 (FR-087) — Child sitemap for qualifying session recaps (`/sitemap-recaps.xml`).
 *
 * Only public, non-cancelled, non-`[QA]`, completed sessions that pass the
 * quality threshold (`recapIndexDecision` -> `indexable === true`) are emitted.
 * Thin recaps remain `noindex,nofollow` and never appear in this sitemap.
 */
import { createFileRoute } from "@tanstack/react-router";
import type {} from "@tanstack/react-start";
import { renderSitemapUnavailable, renderUrlset, type SitemapEntry } from "@/lib/sitemap-shared";
import {
  buildAutoRecapOnSessionEnd,
  type AutoRecapSessionInput,
} from "@/lib/recap-auto.server";

export type RecapSitemapSessionRow = AutoRecapSessionInput & {
  updated_at?: string | null;
  recap_text?: string | null;
};

export function buildRecapSitemapEntries(
  sessions: RecapSitemapSessionRow[],
  nowMs: number = Date.now(),
): SitemapEntry[] {
  const entries: SitemapEntry[] = [];
  const seen = new Set<string>();

  for (const row of sessions) {
    const recap = buildAutoRecapOnSessionEnd({
      ...row,
      write_up: row.write_up ?? row.recap_text ?? null,
      now: nowMs,
    });

    if (!recap.eligible || !recap.qualifiesForIndex || !recap.decision.indexable) {
      continue;
    }

    if (seen.has(recap.path)) continue;
    seen.add(recap.path);

    const lastmodRaw = row.updated_at ?? row.end_at ?? row.start_at ?? undefined;
    entries.push({
      path: recap.path,
      lastmod: lastmodRaw ? String(lastmodRaw).slice(0, 10) : undefined,
      changefreq: "monthly",
      priority: "0.7",
    });
  }

  return entries;
}

export function renderRecapSitemapResponse(
  sessions: RecapSitemapSessionRow[],
  nowMs: number = Date.now(),
): Response {
  return renderUrlset(buildRecapSitemapEntries(sessions, nowMs));
}

export const Route = createFileRoute("/sitemap-recaps.xml")({
  server: {
    handlers: {
      GET: async () => {
        try {
          const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
          const nowIso = new Date().toISOString();

          const { data: sessionRows, error: sessionErr } = await (supabaseAdmin as any)
            .from("sessions")
            .select("id, slug, title, city, venue_name, start_at, end_at, updated_at, status, visibility, recap_text")
            .eq("visibility", "public")
            .neq("status", "cancelled")
            .lt("end_at", nowIso)
            .order("end_at", { ascending: false })
            .limit(1000);

          if (sessionErr) throw sessionErr;
          const rows = (sessionRows ?? []) as Array<any>;
          if (rows.length === 0) {
            return renderUrlset([]);
          }

          const sessionIds = rows.map((r) => r.id).filter(Boolean);

          const [{ data: reviewRows, error: reviewErr }, { data: albumRows, error: albumErr }] = await Promise.all([
            (supabaseAdmin as any)
              .from("session_reviews")
              .select("session_id, stars, review_text")
              .in("session_id", sessionIds)
              .eq("status", "visible")
              .eq("consent_public", true)
              .eq("verified_attendance", true)
              .eq("reviewer_kind", "verified"),
            (supabaseAdmin as any)
              .from("gallery_albums")
              .select("id,session_id")
              .in("session_id", sessionIds)
              .eq("is_public", true)
              .eq("visibility", "public")
              .is("hidden_at", null)
              .is("deleted_at", null)
              .is("archived_at", null)
              .limit(2000),
          ]);
          if (reviewErr || albumErr || (albumRows ?? []).length >= 2000) throw new Error("recap_source_incomplete");
          const albumSession = new Map<string,string>((albumRows ?? []).map((a: {id:string;session_id:string})=>[a.id,a.session_id]));
          const albumIds = [...albumSession.keys()];
          const {data: photoRows,error:photoErr} = albumIds.length
            ? await (supabaseAdmin as any).from("gallery_items").select("album_id")
                .in("album_id", albumIds).eq("is_video", false).limit(5000)
            : {data:[],error:null};
          if (photoErr || (photoRows ?? []).length >= 5000) throw new Error("recap_photo_sample_incomplete");

          const reviewsBySession = new Map<string, Array<{ stars: number; review_text?: string | null }>>();
          for (const rev of (reviewRows ?? []) as Array<any>) {
            const sid = String(rev.session_id ?? "");
            if (!sid) continue;
            const list = reviewsBySession.get(sid) ?? [];
            list.push({ stars: Number(rev.stars ?? 5), review_text: rev.review_text ?? null });
            reviewsBySession.set(sid, list);
          }

          const photosBySession = new Map<string, number>();
          for (const ph of (photoRows ?? []) as Array<{ album_id: string }>) {
            const sid = albumSession.get(ph.album_id);
            if (!sid) continue;
            photosBySession.set(sid, (photosBySession.get(sid) ?? 0) + 1);
          }

          const enriched: RecapSitemapSessionRow[] = rows.map((r) => {
            const reviews = reviewsBySession.get(r.id) ?? [];
            const photos = photosBySession.get(r.id) ?? 0;
            // Word counting and the index decision happen once, in buildAutoRecapOnSessionEnd.
            const writeUp = String(r.recap_text ?? "");
            return {
              id: r.id,
              slug: r.slug ?? null,
              title: r.title ?? "Session",
              city: r.city ?? null,
              venue_name: r.venue_name ?? null,
              start_at: r.start_at ?? null,
              end_at: r.end_at ?? null,
              updated_at: r.updated_at ?? null,
              status: r.status ?? null,
              visibility: r.visibility ?? "public",
              write_up: writeUp,
              // Rows are already filtered to verified attendance at the query (Phase C).
              verified_reviews: reviews.map((r: any) => ({ ...r, reviewerKind: "verified" as const })),
              photo_count: photos,
            };
          });

          return renderRecapSitemapResponse(enriched);
        } catch {
          return renderSitemapUnavailable();
        }
      },
    },
  },
});
