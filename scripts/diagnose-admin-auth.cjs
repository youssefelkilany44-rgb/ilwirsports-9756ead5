// T024 diagnosis — POST /auth/v1/token with the vault-supplied ADMIN
// credentials. Owner-provisioned throwaway account; status/error-shape only,
// no password ever printed. Distinguishes: bad credential vs missing account
// vs environment vs real defect.
const fs = require("fs");
const v = fs.readFileSync("C:/Users/joo/.secrets_vault/testsprite-accounts.md", "utf8");
const m = v.match(/## Admin[^\n]*\n- email: ([^\n]+)\n- password: ([^\n]+)/);
if (!m) { console.log("admin creds not found in vault"); process.exit(1); }
const email = m[1].trim();
const pass = m[2].trim();
console.log("admin email:", email, "| password chars:", pass.length);
const key = fs.readFileSync(".env", "utf8").match(/VITE_SUPABASE_PUBLISHABLE_KEY="([^"]+)"/)[1];
const base = "https://mvsmlwgemeyhdeaecimf.supabase.co";

(async () => {
  // 1. grant_type=password
  let r = await fetch(`${base}/auth/v1/token?grant_type=password`, {
    method: "POST",
    headers: { apikey: key, "Content-Type": "application/json" },
    body: JSON.stringify({ email, password: pass }),
  });
  let j = await r.json().catch(() => ({}));
  console.log("[password grant] STATUS:", r.status, "| error:", JSON.stringify(j.error ?? null), "| msg:", JSON.stringify(j.msg ?? j.message ?? null), "| has access_token:", !!j.access_token);
  if (!j.access_token) {
    // 2. Distinguish fixture-missing from credential-shape issues:
    //    try the member account as a control (known-good 200 earlier).
    const vm = v.match(/## Member[^\n]*\n- email: ([^\n]+)\n- password: ([^\n]+)/);
    r = await fetch(`${base}/auth/v1/token?grant_type=password`, {
      method: "POST",
      headers: { apikey: key, "Content-Type": "application/json" },
      body: JSON.stringify({ email: vm[1].trim(), password: vm[2].trim() }),
    });
    j = await r.json().catch(() => ({}));
    console.log("[control: member grant] STATUS:", r.status, "| has access_token:", !!j.access_token, "| msg:", JSON.stringify(j.msg ?? j.message ?? null));
    // 3. OTP/magic-link path for the admin email — does the account EXIST?
    //    A 200 on magiclink means the address exists; a 400 with
    //    "Signups not allowed"/"Email not confirmed" tells its state.
    r = await fetch(`${base}/auth/v1/magiclink`, {
      method: "POST",
      headers: { apikey: key, "Content-Type": "application/json" },
      body: JSON.stringify({ email }),
    });
    j = await r.json().catch(() => ({}));
    console.log("[magiclink probe] STATUS:", r.status, "| msg:", JSON.stringify(j.msg ?? j.message ?? null));
  }
})();
