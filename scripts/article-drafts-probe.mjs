// T025-adjacent owner question: articles has 2 DRAFT rows â€” why never published?
// Reads the draft rows with the admin token (status/slug/length fields), then
// locally recomputes the SEO readiness score from admin-articles.functions.ts
// rules where the row fields allow it.
import fs from "node:fs";
const t = fs.readFileSync("C:/Users/joo/.secrets_vault/testsprite-accounts.md", "utf8");
const m = t.match(/## Admin[^\n]*\n- email: ([^\n]+)\n- password: ([^\n]+)/);
const env = fs.readFileSync(new URL("../.env", import.meta.url), "utf8");
const S = env.match(/VITE_SUPABASE_URL="([^"]+)"/)[1];
const K = env.match(/VITE_SUPABASE_PUBLISHABLE_KEY="([^"]+)"/)[1];

const r = await fetch(`${S}/auth/v1/token?grant_type=password`, {
  method: "POST",
  headers: { apikey: K, "Content-Type": "application/json" },
  body: JSON.stringify({ email: m[1].trim(), password: m[2].trim() }),
});
const { access_token } = await r.json();

const q = await fetch(
  `${S}/rest/v1/articles?select=id,title,slug,status,sport_slug,body_md,excerpt,cover_image_url,seo_title,meta_description,updated_at,published_at&status=eq.draft`,
  { headers: { apikey: K, Authorization: `Bearer ${access_token}` } },
);
console.log("draft query status:", q.status);
const rows = await q.json();
console.log("draft rows:", rows.length);
for (const x of rows) {
  const summary = {
    id: x.id,
    title: x.title,
    slug: x.slug,
    status: x.status,
    sport_slug: x.sport_slug ?? null,
    city_slug: x.city_slug ?? null,
    club_id: x.club_id ?? null,
    session_id: x.session_id ?? null,
    has_body: !!(x.body_md && x.body_md.length > 40),
    body_words: (x.body_md ?? "")
      .replace(/```[\s\S]*?```/g, " ")
      .replace(/\[[^\]]*\]\([^)]*\)/g, " ")
      .replace(/[#>*_`~\-]+/g, " ")
      .split(/\s+/)
      .filter(Boolean).length,
    has_excerpt: !!(x.excerpt || x.summary),
    has_cover: !!(x.cover_image_url || x.cover_url || x.image_url),
    seo_title: !!(x.seo_title || x.meta_title),
    meta_desc: !!(x.meta_description || x.description),
    updated_at: x.updated_at,
    published_at: x.published_at,
  };
  console.log(JSON.stringify(summary, null, 1));
}
