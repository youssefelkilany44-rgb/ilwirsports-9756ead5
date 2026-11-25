import type { FeedItem } from "@/lib/store-feed.server";

export type ChannelSnapshot = { offer_id: string; local_offer_id: string; price: string; availability: "in_stock" | "out_of_stock" | "preorder" };
export function parseFeedPrice(value: string) {
  const match = /^(\d{1,12})\.(\d{2}) ([A-Z]{3})$/.exec(value);
  if (!match) return null;
  const cents = Number(match[1]) * 100 + Number(match[2]);
  return Number.isSafeInteger(cents) && cents > 0 ? { cents, currency: match[3], micros: (BigInt(cents) * 10000n).toString() } : null;
}
export function reconcileChannelSnapshot(local: FeedItem[], snapshot: ChannelSnapshot[]) {
  const byId = new Map<string, FeedItem>();
  for (const item of local) {
    if (byId.has(item.id)) throw new Error("duplicate_local_offer");
    byId.set(item.id, item);
  }
  const remoteIds = new Set<string>(), mappedIds = new Set<string>();
  const rows = snapshot.map(row => {
    if (remoteIds.has(row.offer_id) || mappedIds.has(row.local_offer_id)) throw new Error("duplicate_snapshot_mapping");
    remoteIds.add(row.offer_id); mappedIds.add(row.local_offer_id);
    const item = byId.get(row.local_offer_id);
    const observed = parseFeedPrice(row.price);
    const expected = item ? parseFeedPrice(item.price) : null;
    const price_state = !item || !observed || !expected ? "unavailable" : observed.currency !== expected.currency ? "currency_mismatch" : observed.cents !== expected.cents ? "price_mismatch" : "match";
    const availability_state = !item ? "unavailable" : item.availability === row.availability ? "match" : "mismatch";
    return { offer_id: row.offer_id, local_offer_id: row.local_offer_id, price_state, availability_state, local_price: item?.price ?? null, observed_price: row.price, local_availability: item?.availability ?? null, observed_availability: row.availability };
  });
  return { source: "caller_supplied_snapshot_not_provider_verified", compared: rows.length, local_offers: local.length, unmapped_local_count: local.length - rows.filter(r=>byId.has(r.local_offer_id)).length, rows };
}
export function previewMerchantProductInput(item: FeedItem, feedLabel: string, language: string) {
  const price = parseFeedPrice(item.price);
  const validHttps = (s: string) => { try { const u = new URL(s); return u.protocol === "https:" && !u.username && !u.password; } catch { return false; } };
  if (!price || !item.id || item.id.length > 50 || !item.title.trim() || !item.description.trim() || !validHttps(item.link) || !validHttps(item.imageLink) || new URL(item.link).origin !== "https://ilwirsports.app") return null;
  const availability = {in_stock:"IN_STOCK",out_of_stock:"OUT_OF_STOCK",preorder:"PREORDER"} as const;
  return { offerId: item.id, contentLanguage: language, feedLabel, productAttributes: { title:item.title, description:item.description, link:item.link, imageLink:item.imageLink, additionalImageLinks:item.additionalImages.filter(validHttps).slice(0,10), availability:availability[item.availability], price:{amountMicros:price.micros,currencyCode:price.currency}, condition:"NEW", brand:item.brand, itemGroupId:item.itemGroupId } };
}
