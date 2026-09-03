// Diagnose: seed the SAME shape supabase-js writes, then cold-goto /admin.
// Variant A: raw REST token response (what the W0 harness seeds today).
// Variant B: REST response, but constructed the way the app stores it —
//            identical keys including weak_password etc.
// Prints which variant holds.
const { chromium } = require("@playwright/test");
const fs = require("fs");
const path = require("path");
const repo = path.resolve(__dirname, "..");
const v = fs.readFileSync("C:/Users/joo/.secrets_vault/testsprite-accounts.md", "utf8");
const m = v.match(/## Admin[^\n]*\n- email: ([^\n]+)\n- password: ([^\n]+)/);
const envFile = fs.readFileSync(path.join(repo, ".env"), "utf8");
const SUPA = envFile.match(/VITE_SUPABASE_URL="([^"]+)"/)[1];
const KEY = envFile.match(/VITE_SUPABASE_PUBLISHABLE_KEY="([^"]+)"/)[1];
const REF = new URL(SUPA).hostname.split(".")[0];

(async () => {
  const r = await fetch(`${SUPA}/auth/v1/token?grant_type=password`, {
    method: "POST",
    headers: { apikey: KEY, "Content-Type": "application/json" },
    body: JSON.stringify({ email: m[1].trim(), password: m[2].trim() }),
  });
  const session = await r.json();
  console.log("REST response keys:", Object.keys(session).join(","));

  for (const variant of ["A", "B"]) {
    const b = await chromium.launch();
    const p = await b.newPage();
    const stored =
      variant === "A"
        ? session
        : { ...session, user: { ...session.user, created_at: session.user.created_at ?? new Date().toISOString() }, weak_password: session.weak_password ?? null };
    await p.addInitScript(
      ({ k, s }) => localStorage.setItem(k, JSON.stringify(s)),
      { k: `sb-${REF}-auth-token`, s: stored },
    );
    await p.goto("https://ilwirsports.app/admin", { waitUntil: "domcontentloaded", timeout: 45_000 });
    await p.waitForTimeout(6_000); // generous: hydration + authBoot + role fetch
    const final = new URL(p.url()).pathname;
    const len = ((await p.locator("body").textContent().catch(() => "")) ?? "").trim().length;
    console.log(`variant ${variant}: final=${final} bodyChars=${len} ${final === "/admin" ? "HELD" : "BOUNCED"}`);
    await b.close();
  }
})();
