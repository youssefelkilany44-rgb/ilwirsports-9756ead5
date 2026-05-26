/**
 * Public JSON-LD validator endpoint — used by the SEO scan to surface
 * structured-data errors on any ILWIR public route.
 *
 * GET /api/public/seo-jsonld-check?path=/futsal-kuala-lumpur
 *   -> { ok, errors, validatedTypes, url }
 *
 * Multiple paths are supported via `?paths=/a,/b,/c`.
 */
import { createFileRoute } from "@tanstack/react-router";
import { validateHtmlJsonLd } from "@/lib/seo-jsonld-validate";

const ORIGIN = "https://ilwirsports.app";

function safePath(p: string): string | null {
  if (!p) return null;
  if (!p.startsWith("/")) return null;
  if (p.length > 200) return null;
  if (!/^\/[a-zA-Z0-9/_\-.[\]:$]*$/.test(p)) return null;
  return p;
}

async function checkOne(path: string) {
  const url = `${ORIGIN}${path}`;
  try {
    const res = await fetch(url, {
      headers: { "User-Agent": "ILWIR-SEO-Scan/1.0" },
    });
    if (!res.ok) {
      return {
        url,
        path,
        ok: false,
        errors: [{ type: "HTTP", missing: [`status-${res.status}`] }],
        validatedTypes: [],
      };
    }
    const html = await res.text();
    const result = validateHtmlJsonLd(html);
    return { url, path, ...result };
  } catch (e) {
    return {
      url,
      path,
      ok: false,
      errors: [{ type: "FETCH", missing: ["network"], detail: String(e) }],
      validatedTypes: [],
    };
  }
}

export const Route = createFileRoute("/api/public/seo-jsonld-check")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const u = new URL(request.url);
        const single = u.searchParams.get("path");
        const many = u.searchParams.get("paths");
        const list = (many ? many.split(",") : single ? [single] : [])
          .map((p) => p.trim())
          .map(safePath)
          .filter((p): p is string => !!p)
          .slice(0, 20);

        if (list.length === 0) {
          return Response.json(
            { error: "Provide ?path=/route or ?paths=/a,/b" },
            { status: 400 },
          );
        }

        const results = await Promise.all(list.map(checkOne));
        const ok = results.every((r) => r.ok);
        return Response.json(
          { ok, count: results.length, results },
          {
            headers: {
              "Cache-Control": "public, max-age=60",
              "Access-Control-Allow-Origin": "*",
            },
          },
        );
      },
    },
  },
});
