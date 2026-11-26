import { z } from "zod";
import { pageSlug } from "./visual-page";
import { safeThemeMedia } from "./homepage-theme";
export const SHARE_ORIGIN = "https://ilwirsports.app";
export const shareInputSchema = z
  .object({
    kind: z.enum(["product", "article", "page", "collection"]),
    slug: pageSlug,
    campaign: z
      .string()
      .regex(/^[a-zA-Z0-9_-]{1,64}$/)
      .optional(),
  })
  .strict();
export type ShareInput = z.infer<typeof shareInputSchema>;
const paths = {
  product: "product",
  article: "blog",
  page: "pages",
  collection: "collections",
} as const;
export function shareCanonical(input: ShareInput) {
  const d = shareInputSchema.parse(input);
  if (/^qa(-|$)/.test(d.slug)) throw new Error("Private or QA entity cannot be shared.");
  return SHARE_ORIGIN + "/" + paths[d.kind] + "/" + d.slug;
}
export function shareDestinations(input: ShareInput, title: string) {
  const canonical = shareCanonical(input),
    url = new URL(canonical);
  if (input.campaign) {
    url.searchParams.set("utm_source", "ilwir");
    url.searchParams.set("utm_medium", "share");
    url.searchParams.set("utm_campaign", input.campaign);
  }
  const text = title + " | ILWIR SPORTS";
  return {
    canonical,
    url: url.href,
    whatsapp: "https://wa.me/?text=" + encodeURIComponent(text + "\n" + url.href),
    x:
      "https://x.com/intent/post?text=" +
      encodeURIComponent(text) +
      "&url=" +
      encodeURIComponent(url.href),
  };
}
/** Safe public artwork host and path only. No following arbitrary metadata URLs. */
export function shareImageProbeUrl(value: unknown, storageBase?: string) {
  const safe = safeThemeMedia(value);
  if (
    !safe ||
    !/^https:\/\//.test(safe) ||
    /%(?:2f|5c|2e|25)/i.test(safe) ||
    /(?:^|\/)\.{1,2}(?:\/|$)/.test(safe)
  )
    return null;
  const u = new URL(safe);
  if (!/\.(?:jpe?g|png|webp|gif|avif)$/i.test(u.pathname) || /%(?:2f|5c|2e)/i.test(u.pathname))
    return null;
  if (
    [...u.searchParams.keys()].some(
      (k) => !["v", "width", "height", "resize", "quality", "format"].includes(k),
    )
  )
    return null;
  const own =
    u.origin === SHARE_ORIGIN &&
    (/^\/(?:store|assets|images|branding)\//.test(u.pathname) ||
      /^\/(?:og-[a-z0-9_-]+|icon-[0-9]+)\.(?:jpg|png|webp)$/i.test(u.pathname));
  const bucket =
    storageBase &&
    u.origin === new URL(storageBase).origin &&
    /^\/storage\/v1\/(?:object|render\/image)\/public\/(?:store-assets|branding|article-images)\//.test(
      u.pathname,
    );
  return own || bucket ? u.href : null;
}
export type ShareDiagnostic = {
  checkedAt: string;
  canonical: string;
  eligible: boolean;
  status: number | null;
  cache: string | null;
  title: string | null;
  description: string | null;
  image: string | null;
  imageStatus: number | null;
  imageType: string | null;
  issues: string[];
  verified: boolean;
  links: ReturnType<typeof shareDestinations> | null;
};

export const shareDiagnosticSchema = z.object({
  checkedAt: z.string(),
  canonical: z.string().url(),
  eligible: z.boolean(),
  status: z.number().int().nullable(),
  cache: z.string().nullable(),
  title: z.string().nullable(),
  description: z.string().nullable(),
  image: z.string().url().nullable(),
  imageStatus: z.number().int().nullable(),
  imageType: z.string().nullable(),
  issues: z.array(z.string()),
  verified: z.boolean(),
  links: z
    .object({
      canonical: z.string().url(),
      url: z.string().url(),
      whatsapp: z.string().url(),
      x: z.string().url(),
    })
    .nullable(),
});
