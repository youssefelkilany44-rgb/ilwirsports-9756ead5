import { z } from "zod";

export type CampaignSearch = { productSlug?: string; productTitle?: string; recipientId?: string };

/** A malformed account link must never fall through to the broadcast default. */
export function validateCampaignSearch(search: Record<string, unknown>): CampaignSearch {
  const recipient = search.recipientId === undefined ? undefined : z.string().uuid().parse(search.recipientId);
  const rawSlug = search.productSlug;
  const productSlug = typeof rawSlug === "string" && rawSlug.length <= 120 && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(rawSlug) ? rawSlug : undefined;
  const rawTitle = search.productTitle;
  const productTitle = productSlug && typeof rawTitle === "string" && rawTitle.trim().length <= 160 ? rawTitle.trim() : undefined;
  return { productSlug, productTitle, recipientId: recipient };
}
