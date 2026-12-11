import { createFileRoute } from "@tanstack/react-router";
import type {} from "@tanstack/react-start";
import { reportServerError, toReport } from "@/lib/error-reporter.server";
import { renderSitemapUnavailable, renderUrlset, type SitemapEntry } from "@/lib/sitemap-shared";

export const Route = createFileRoute("/sitemap-sessions.xml")({
  server: {
    handlers: {
      GET: async () => {
        const entries: SitemapEntry[] = [];
        try {
          const { createClient } = await import("@supabase/supabase-js");
          const url = process.env["SUPABASE_URL"] || process.env["VITE_SUPABASE_URL"];
          const key = process.env["SUPABASE_PUBLISHABLE_KEY"] || process.env["VITE_SUPABASE_PUBLISHABLE_KEY"];
          if (!url || !key) throw new Error("Public sitemap read configuration unavailable");
          const db = createClient(url, key, {
            auth: { persistSession: false, autoRefreshToken: false },
            global: { fetch: (input, init) => {
              const headers = new Headers(init?.headers);
              if (key.startsWith("sb_")) headers.delete("Authorization");
              headers.set("apikey", key);
              return fetch(input, { ...init, headers });
            } },
          });
          const now = Date.now();
          const pageSize = 1000;
          for (let offset = 0; ; offset += pageSize) {
            const { data, error } = await db
              .from("sessions")
              .select("id, slug, title, status, updated_at, start_at")
              .eq("visibility", "public")
              .not("slug", "is", null)
              .gt("start_at", new Date(now).toISOString())
              .order("start_at", { ascending: true })
              .order("id", { ascending: true })
              .range(offset, offset + pageSize - 1);
            if (error) throw error;
            for (const s of data ?? []) {
              // Match /session/$slug head: public, open/scheduled, future, not QA.
              const status = String(s.status ?? "scheduled").toLowerCase();
              const isQaFixture = /^\s*(\[qa\]|qa[-_ ]|test[-_ ])/i.test(s.title ?? "");
              const isUpcoming = !!s.start_at && new Date(s.start_at).getTime() > now;
              if (!s.slug || !(status === "open" || status === "scheduled") || !isUpcoming || isQaFixture) continue;
              entries.push({
                path: `/session/${s.slug}`,
                lastmod: s.updated_at?.slice(0, 10),
                changefreq: "daily",
                priority: "0.7",
              });
            }
            if (!data || data.length < pageSize) break;
          }
        } catch (err) {
          await reportServerError({
            source: "sitemap-sessions",
            route: "/sitemap-sessions.xml",
            ...toReport(err),
          });
          return renderSitemapUnavailable();
        }
        return renderUrlset(entries);
      },
    },
  },
});
