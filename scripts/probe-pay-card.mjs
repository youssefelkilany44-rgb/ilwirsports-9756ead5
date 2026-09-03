// CUJ-6 completion probe: CARD method with HitPay SANDBOX test card.
// Only runs because the iframe URL proved sandbox (sandbox.hit-pay.com).
// Records: redirect target, confirmation surface, order id.
import { chromium, request } from "@playwright/test";
import fs from "node:fs";
const v = fs.readFileSync("C:/Users/joo/.secrets_vault/testsprite-accounts.md", "utf8");
const m = v.match(/## Member[^\n]*\n- email: ([^\n]+)\n- password: ([^\n]+)/);
const env = fs.readFileSync(new URL("../.env", import.meta.url), "utf8");
const S = env.match(/VITE_SUPABASE_URL="([^"]+)"/)[1];
const K = env.match(/VITE_SUPABASE_PUBLISHABLE_KEY="([^"]+)"/)[1];

const api = await request.newContext({ baseURL: S, extraHTTPHeaders: { apikey: K } });
const r = await api.post("/auth/v1/token?grant_type=password", {
  data: { email: m[1].trim(), password: m[2].trim() },
});
const s = await r.json();
await api.dispose();
const b = await chromium.launch();
const ctx = await b.newContext({ viewport: { width: 375, height: 667 } });
await ctx.addInitScript(
  ({ ss }) => localStorage.setItem("sb-mvsmlwgemeyhdeaecimf-auth-token", JSON.stringify(ss)),
  { ss: s },
);
const p = await ctx.newPage();
await p.goto("https://ilwirsports.app/product/ilwir-obsidian-energy", { waitUntil: "networkidle", timeout: 60_000 });
await p.waitForTimeout(3_000);
const sizeBtn = p.getByRole("button", { name: /^M$/ }).first();
if ((await sizeBtn.count()) > 0) { await sizeBtn.click(); await p.waitForTimeout(1_000); }
await p.getByRole("button", { name: /buy now/i }).first().click();
await p.waitForTimeout(4_000);
await p.goto("https://ilwirsports.app/checkout", { waitUntil: "networkidle", timeout: 60_000 });
for (const [re, val] of [[/full name/i, "QA Member"], [/^phone/i, "+60123456789"], [/address/i, "1 Test Street"], [/^city/i, "Kuala Lumpur"], [/postcode|postal/i, "50000"]]) {
  const f = p.getByLabel(re).first();
  if ((await f.count()) > 0) await f.fill(val);
}
await p.getByRole("button", { name: /continue|next|proceed to pay|pay/i }).first().click();
await p.waitForTimeout(5_000);
await p.getByRole("button", { name: /pay securely/i }).first().click();
await p.waitForTimeout(8_000);

// CARD method inside the HitPay iframe (the panel intercepts page clicks)
const hpFrame = p.frames().find((f) => /sandbox\.hit-pay\.com/.test(f.url()));
console.log("hitpay frame found:", !!hpFrame);
if (hpFrame) {
  const methods = await hpFrame.evaluate(() => [...document.querySelectorAll("button, [role=button], [onclick], .payment-method, li")].map((e) => (e.textContent || "").trim().slice(0, 30)).filter(Boolean)); console.log("FRAME CLICKABLES:", JSON.stringify(methods.slice(0, 14))); const cardBtn = hpFrame.getByText(/^\s*CARD\s*$/i).first();
  console.log("card method present in frame:", (await cardBtn.count()) > 0);
  if ((await cardBtn.count()) > 0) await cardBtn.click({ timeout: 15_000 });
  await p.waitForTimeout(5_000);
  const ft = ((await hpFrame.locator("body").textContent()) ?? "").replace(/\s+/g, " ").trim();
  console.log("FRAME BODY:", ft.slice(0, 400));
  // Sandbox test card (HitPay sandbox only — proven sandbox.hit-pay.com above)
  const nameField = hpFrame.getByPlaceholder(/full name|name/i).first();
  if ((await nameField.count()) > 0) await nameField.fill("QA Member");
  const cardInputs = await hpFrame.locator('input[name="cardnumber"], input[data-elements-stable-field-name="cardNumber"], input[placeholder*="4242" i], input[inputmode="numeric"]').all();
  console.log("card number inputs:", cardInputs.length); const allFrames = p.frames().map((f) => f.url().slice(0, 90)); console.log("ALL FRAMES:", JSON.stringify(allFrames)); for (const f of p.frames()) { try { const ins = await f.locator("input").all(); if (ins.length > 0) { const labels = []; for (const i of ins.slice(0, 6)) labels.push((await i.getAttribute("placeholder")) ?? (await i.getAttribute("name")) ?? (await i.getAttribute("aria-label")) ?? "?"); console.log("FRAME", f.url().slice(0, 70), "inputs:", JSON.stringify(labels)); } } catch {} }
  for (const ci of cardInputs) {
    console.log("  input:", await ci.getAttribute("placeholder"), await ci.getAttribute("name"));
  }
}
await p.waitForTimeout(2_000);
await p.screenshot({ path: "C:/Users/joo/AppData/Local/Temp/opencode/pay-card-form.png" });
const t = ((await p.locator("body").textContent()) ?? "").replace(/\s+/g, " ").trim();
console.log("BODY:", t.slice(0, 500));
await b.close();
