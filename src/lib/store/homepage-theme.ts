import { z } from "zod";

/** Shared, bounded authoring contract. No HTML, CSS, JS, arbitrary nested objects
 * or signed/private media is accepted. Public release is a separate operation. */
export const homepageSectionKinds = [
  "hero_banner",
  "featured_grid",
  "drop_teaser",
  "xp_reward_strip",
  "countdown",
  "collection_row",
  "rich_text",
] as const;
export const HomepageSectionKind = z.enum(homepageSectionKinds);
const publicPath = /^\/(?:store|product\/[a-z0-9][a-z0-9-]*|blog(?:\/[a-z0-9][a-z0-9-]*)?)$/;
export function safeThemeLink(value: unknown): string | null {
  if (typeof value !== "string" || value.length > 512 || !publicPath.test(value)) return null;
  return value;
}
export function safeThemeMedia(value: unknown): string | null {
  if (
    typeof value !== "string" ||
    !value ||
    value.length > 2048 ||
    value.includes(",") ||
    /[\s\\]/.test(value) ||
    Array.from(value).some((char) => char.charCodeAt(0) < 32 || char.charCodeAt(0) === 127) ||
    /%0[0-9a-f]|%1[0-9a-f]|%7f|%5c/i.test(value)
  )
    return null;
  try {
    const url = new URL(value, "https://ilwirsports.app");
    if (
      (!value.startsWith("/") && !/^https:\/\//i.test(value)) ||
      value.startsWith("//") ||
      url.protocol !== "https:" ||
      url.username ||
      url.password ||
      url.hash
    )
      return null;
    // Only public object paths, or public app artwork. Never persist storage
    // signatures or private digital/download/gallery assets in a theme.
    const path = decodeURIComponent(url.pathname);
    if (
      /\/(?:admin|account|checkout|api|gallery|downloads?|digital-downloads?)(?:\/|$)/i.test(path)
    )
      return null;
    if (
      /\/storage\/v1\/(?:object|render\/image)\//i.test(path) &&
      !/\/(?:object|render\/image)\/public\/(?:store-assets|branding|article-images)\//i.test(path)
    )
      return null;
    if (
      [...url.searchParams.keys()].some((k) =>
        /token|signature|credential|authorization|x-amz|x-goog|key/i.test(k),
      )
    )
      return null;
    return value;
  } catch {
    return null;
  }
}

const copy = (max: number) => z.string().max(max).optional();
const media = z
  .string()
  .max(2048)
  .refine((v) => v === "" || safeThemeMedia(v) !== null, "Use a public HTTPS artwork URL")
  .optional();
const link = z
  .string()
  .max(512)
  .refine(
    (v) => v === "" || safeThemeLink(v) !== null,
    "Use a canonical public store, product or article link",
  )
  .optional();
const date = z.string().datetime({ offset: true }).or(z.literal("")).optional();
const common = { theme_version: z.literal(1).optional() };
const hero = z
  .object({
    ...common,
    eyebrow: copy(80),
    headline: copy(120),
    sub: copy(500),
    subtitle: copy(500),
    image_url: media,
    hero_url: media,
    mobile_image_url: media,
    featured_product_id: z.string().uuid().nullable().optional(),
    cta_label: copy(60),
    cta_url: link,
    cta_href: link,
    alignment: z.enum(["left", "center", "right"]).optional(),
  })
  .strict();
const schemas = {
  hero_banner: hero,
  featured_grid: z
    .object({
      ...common,
      title: copy(120),
      max_items: z.number().int().min(1).max(24).optional(),
      collection_slug: copy(120),
      cta_label: copy(60),
      cta_url: link,
    })
    .strict(),
  drop_teaser: hero,
  xp_reward_strip: z
    .object({ ...common, title: copy(120), body: copy(1200), cta_label: copy(60), cta_url: link })
    .strict(),
  countdown: z
    .object({ ...common, title: copy(120), sub: copy(500), subtitle: copy(500), ends_at: date })
    .strict(),
  collection_row: z.object({ ...common, title: copy(120), collection_slug: copy(120) }).strict(),
  rich_text: z.object({ ...common, body: copy(2400), title: copy(120) }).strict(),
};
export const HomepageSectionSchema = z
  .object({
    id: z.string().uuid().optional(),
    kind: HomepageSectionKind,
    title: z.string().max(120).nullable().optional(),
    payload: z
      .record(z.string(), z.union([z.string(), z.number().finite(), z.boolean(), z.null()]))
      .default({}),
    sort: z.number().int().min(0).max(9999).default(0),
    status: z.enum(["draft", "scheduled", "published", "archived"]).default("draft"),
    publish_at: z.string().datetime({ offset: true }).nullable().optional(),
  })
  .strict()
  .superRefine((section, ctx) => {
    const parsed = schemas[section.kind].safeParse(section.payload);
    if (!parsed.success) {
      for (const issue of parsed.error.issues)
        ctx.addIssue({
          code: "custom",
          path: ["payload", ...issue.path],
          message: issue.message,
        });
    }
    if (section.status === "scheduled" && !section.publish_at)
      ctx.addIssue({
        code: "custom",
        path: ["publish_at"],
        message: "Scheduled sections need a publication timestamp.",
      });
  });
export const HomepagePatchSchema = z
  .object({
    kind: HomepageSectionKind.optional(),
    title: z.string().max(120).nullable().optional(),
    payload: z
      .record(z.string(), z.union([z.string(), z.number().finite(), z.boolean(), z.null()]))
      .optional(),
    sort: z.number().int().min(0).max(9999).optional(),
    status: z.enum(["draft", "scheduled", "archived"]).optional(),
    publish_at: z.string().datetime({ offset: true }).nullable().optional(),
  })
  .strict()
  .refine((v) => Object.keys(v).length > 0, "Patch must not be empty");

export type HomepageSection = z.infer<typeof HomepageSectionSchema>;
export function validateHomepagePatch(current: unknown, patch: unknown) {
  if (!current || typeof current !== "object") throw new Error("Invalid current section");
  const parsed = HomepagePatchSchema.parse(patch);
  return HomepageSectionSchema.parse({ ...current, ...parsed });
}

/** Only deliberately re-authored, supported sections from the approved version.
 * No snapshot catalog data, draft rows, legacy campaigns, or unsupported kinds
 * are revived. Product queries continue to use the independent live catalog. */
export function projectReleasedHomepageSections(snapshot: unknown): HomepageSection[] {
  if (!snapshot || typeof snapshot !== "object") return [];
  const rows = (snapshot as { sections?: unknown }).sections;
  if (!Array.isArray(rows)) return [];
  const seen = new Set<string>();
  const result: HomepageSection[] = [];
  for (const row of rows) {
    if (!row || typeof row !== "object") continue;
    const parsed = HomepageSectionSchema.safeParse({
      id: row.id,
      kind: row.kind,
      title: row.title,
      payload: row.payload,
      sort: row.sort,
      status: row.status,
      publish_at: row.publish_at,
    });
    if (!parsed.success) continue;
    const section = parsed.data;
    if (
      !section.id ||
      seen.has(section.id) ||
      section.status !== "published" ||
      section.payload.theme_version !== 1 ||
      (section.publish_at != null && Date.parse(section.publish_at) > Date.now()) ||
      /^\s*\[qa\]/i.test(section.title ?? "") ||
      !["hero_banner", "countdown", "rich_text"].includes(section.kind)
    )
      continue;
    if (
      section.kind === "hero_banner" &&
      !section.payload.headline &&
      !section.title &&
      !section.payload.featured_product_id
    )
      continue;
    if (section.kind === "rich_text" && !String(section.payload.body ?? "").trim()) continue;
    if (section.kind === "countdown" && !section.payload.ends_at) continue;
    seen.add(section.id);
    const featuredProductId = section.payload.featured_product_id;
    result.push(
      typeof featuredProductId === "string"
        ? {
            ...section,
            payload: { ...section.payload, featured_product_id: featuredProductId.toLowerCase() },
          }
        : section,
    );
  }
  return result.sort((a, b) => a.sort - b.sort || a.id!.localeCompare(b.id!)).slice(0, 24);
}
