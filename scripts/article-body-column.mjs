// Column-name discovery for the articles draft body.
import fs from "node:fs";
const v = fs.readFileSync("C:/Users/joo/.secrets_vault/testsprite-accounts.md", "utf8");
const m = v.match(/## Admin[^\n]*\n- email: ([^\n]+)\n- password: ([^\n]+)/);
const env = fs.readFileSync(new URL("../.env", import.meta.url), "utf8");
const S = env.match(/VITE_SUPABASE_URL="([^"]+)"/)[1];
const K = env.match(/VITE_SUPABASE_PUBLISHABLE_KEY="([^"]+)"/)[1];

(async () => {
  const r = await fetch(`${S}/auth/v1/token?grant_type=password`, {
    method: "POST",
    headers: { apikey: K, "Content-Type": "application/json" },
    body: JSON.stringify({ email: m[1].trim(), password: m[2].trim() }),
  });
  const { access_token } = await r.json();
  const H = { apikey: K, Authorization: `Bearer ${access_token}` };

  for (const col of ["body_md", "body", "content", "content_md"]) {
    const q = await fetch(`${S}/rest/v1/articles?select=*&status=eq.draft`, { headers: H });
    if (q.ok) {
      const rows = await q.json();
      console.log(`column '${col}' EXISTS. Draft rows:`);
      for (const x of rows) {
        const len = (x[col] ?? "").length;
        console.log(` - ${x.title.slice(0, 60)} | ${col}.length=${len}`);
      }
      return;
    } else {
      const err = await q.json().catch(() => ({}));
      console.log(`column '${col}' -> HTTP ${q.status}: ${JSON.stringify(err.message ?? err).slice(0, 120)}`);
    }
  }
})();
