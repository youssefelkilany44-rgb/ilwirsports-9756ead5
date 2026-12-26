import { toJSONAsync, fromCrossJSON } from "seroval";

const BASE = "https://ilwirsports.app";

async function get(path, headers = {}) {
  const r = await fetch(BASE + path, { headers, redirect: "follow" });
  const text = await r.text();
  return { status: r.status, text };
}

const ver = await get("/version.json?e2e=" + Date.now());
console.log("VERSION_STATUS", ver.status);
console.log("VERSION_BODY", ver.text.slice(0, 400));

for (const p of ["/welcome", "/suppliers"]) {
  const en = await get(p + "?e2e=" + Date.now(), { "accept-language": "en" });
  const ar = await get(p + "?e2e=" + Date.now() + "&lang=ar", { "accept-language": "ar" });
  const title = (en.text.match(/<title>([^<]*)<\/title>/) || [])[1] || "";
  console.log("PAGE", p, "en_status", en.status, "ar_status", ar.status, "en_title", title);
  const assets = new Set();
  for (const m of en.text.matchAll(/\/assets\/[A-Za-z0-9_.-]+\.js/g)) assets.add(m[0]);
  let joined = en.text;
  for (const a of assets) {
    try {
      const r = await fetch(BASE + a);
      if (r.ok) joined += await r.text();
    } catch {
      /* ignore asset fetch failures */
    }
  }
  const wantAr = p === "/welcome" ? ["\u0627\u0644\u0639\u0628. \u062a\u0648\u0627\u0635\u0644. \u062a\u0633\u0648\u0651\u0642.", "\u0623\u064a\u0646\u0645\u0627 \u0643\u0646\u062a"] : ["\u0643\u0646 \u0645\u0648\u0631\u0651\u062f\u064b\u0627", "\u0646\u0645\u0648\u0630\u062c \u0627\u0644\u0634\u0631\u0627\u0643\u0629 \u0627\u0644\u0645\u0642\u062a\u0631\u062d"];
  console.log("AR_COPY", p, JSON.stringify(wantAr.map((s) => [s, joined.includes(s)])));
  const wantEn = p === "/welcome" ? "Play. Connect. Shop." : "Become an ILWIR Sports Supplier";
  console.log("EN_COPY", p, joined.includes(wantEn));
}

const data = {
  language: "en",
  company_name: "PALLY TEST \u2014 ignore",
  contact_person: "Pally Test (automated check)",
  email: "pally-test@example.com",
  phone: "+60000000000",
  website: "",
  country_city: "Kuala Lumpur, Malaysia",
  authorised_brands: "PALLY TEST \u2014 ignore",
  product_catalogue: "PALLY TEST ROW \u2014 no real supplier \u2014 safe to delete",
  stock_location: "Kuala Lumpur",
  shipping_destinations: "Malaysia",
  dispatch_time: 2,
  returns_address: "PALLY TEST \u2014 ignore",
  proposed_prices: "PALLY TEST \u2014 ignore",
  minimum_order: "1",
  shipping_cost: "PALLY TEST \u2014 ignore",
  returns_damaged_goods_policy: "PALLY TEST \u2014 ignore",
  stock_update_method: "PALLY TEST \u2014 ignore",
  notes: "PALLY TEST ROW \u2014 automated end-to-end check of /suppliers; ignore and delete",
  image_use_consent: true,
};

const fnId = Buffer.from(
  JSON.stringify({
    file: "/src/lib/supplier-application.functions.ts?tss-serverfn-split",
    export: "submitSupplierApplication_createServerFn_handler",
  }),
  "utf8",
)
  .toString("base64")
  .replace(/\+/g, "-")
  .replace(/\//g, "_")
  .replace(/=+$/, "");

const payload = await toJSONAsync({ data });
const res = await fetch(`${BASE}/_serverFn/${fnId}`, {
  method: "POST",
  headers: {
    "content-type": "application/json",
    accept: "application/json",
    "x-tsr-serverFn": "true",
    origin: BASE,
    referer: `${BASE}/suppliers`,
    "user-agent": "pally-supplier-e2e",
  },
  body: JSON.stringify(payload),
});
const text = await res.text();
console.log("SUBMIT_STATUS", res.status);
console.log("SUBMIT_CONTENT_TYPE", res.headers.get("content-type"));
console.log("SUBMIT_X_TSS_SERIALIZED", res.headers.get("x-tss-serialized"));
console.log("SUBMIT_BODY", text.slice(0, 2000));
try {
  const parsed = fromCrossJSON(JSON.parse(text), { refs: new Map(), plugins: [] });
  console.log("SUBMIT_PARSED", JSON.stringify(parsed));
} catch (e) {
  console.log("SUBMIT_PARSE_ERROR", String(e));
}
