// Fetch the Obsidian Energy draft full row and print gate-relevant facts.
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
const q = await fetch(`${S}/rest/v1/articles?select=*&status=eq.draft`, {
  headers: { apikey: K, Authorization: `Bearer ${access_token}` },
});
const rows = await q.json();
fs.writeFileSync(
  new URL("../specs/009-admin-operating-surface/evidence/articles-drafts-raw.json", import.meta.url),
  JSON.stringify(rows, null, 1),
);
const x = rows.find((row) => (row.body_md ?? "").length > 0) ?? rows[0];
const body = x.body_md ?? "";
const norm = body
  .replace(/```[\s\S]*?```/g, " ")
  .replace(/!\[[^\]]*\]\([^)]*\)/g, " ")
  .replace(/\[[^\]]*\]\([^)]*\)/g, " ")
  .replace(/[#>*_`~\-]+/g, " ")
  .replace(/[^\p{L}\p{N}\s]/gu, " ")
  .replace(/\s+/g, " ")
  .trim();
console.log("=== gate-relevant facts:", x.title.slice(0, 50), "===");
console.log("normalized words:", norm.split(" ").filter(Boolean).length, "(>= 600 required)");
console.log("markdown links:", (body.match(/\[[^\]]*\]\([^)]*\)/g) ?? []).length);
console.log("/product/ links:", (body.match(/\(\/product\//g) ?? []).length);
console.log("cover_image_url:", x.cover_image_url ?? null);
console.log("images in body:", (body.match(/!\[[^\]]*\]\([^)]*\)/g) ?? []).length);
console.log("excerpt:", !!(x.excerpt || x.summary), "| seo_title:", !!x.seo_title, "| meta_description:", !!x.meta_description);
console.log("sport_slug:", x.sport_slug, "| author_id:", x.author_id ?? null);
console.log("--- all non-empty columns ---");
for (const k of Object.keys(x)) {
  if (["id", "body_md", "title", "slug"].includes(k)) continue;
  const v = x[k];
  if (v === null || v === undefined || v === "" || v === false) continue;
  console.log(`  ${k} = ${JSON.stringify(v).slice(0, 90)}`);
}
console.log("--- explicitly EMPTY columns (gate-relevant candidates) ---");
console.log(Object.keys(x).filter((k) => x[k] === null || x[k] === "" || x[k] === false).join(", "));
