import { toJSONAsync, fromCrossJSON } from "seroval";
import crypto from "node:crypto";

const BASE = "https://ilwirsports.app";

const fnIds = [
  crypto
    .createHash("sha256")
    .update("src/lib/supplier-application.functions.ts--submitSupplierApplication_createServerFn_handler")
    .digest("hex"),
  crypto
    .createHash("sha256")
    .update("/src/lib/supplier-application.functions.ts--submitSupplierApplication_createServerFn_handler")
    .digest("hex"),
];

let fnId = "";
for (const id of fnIds) {
  const r = await fetch(`${BASE}/_serverFn/${id}`, { method: "GET", headers: { "x-tsr-serverFn": "true" } });
  const t = await r.text();
  console.log("PROBE_GET", id, r.status, r.headers.get("content-type") || "", t.slice(0, 160).replace(/\s+/g, " "));
  if (r.status === 405) fnId = id;
}

if (!fnId) {
  console.log("NO_ID_RESOLVED");
} else {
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
}
