import { z } from "zod";
import { APP_ORIGIN } from "@/lib/routes";
import { orderReadTimestampMicros } from "@/lib/store/order-read-timestamp";

function hasControls(value: string): boolean {
  for (let index = 0; index < value.length; index += 1) {
    const code = value.charCodeAt(index);
    if (code <= 0x1f || code === 0x7f) return true;
  }
  return false;
}
const INSTAGRAM_NOTE =
  "Copy the article URL and share it from Instagram; this tool does not publish or prefill an Instagram post.";

function isWellFormed(value: string): boolean {
  try {
    encodeURIComponent(value);
    return true;
  } catch {
    return false;
  }
}

const slugSchema = z
  .string()
  .min(1)
  .max(200)
  .refine(
    (value) =>
      value === value.trim() &&
      value !== "." &&
      value !== ".." &&
      !hasControls(value) &&
      isWellFormed(value),
  );

export const articleShareInputShape = { slug: slugSchema };
export const articleShareInputSchema = z.object(articleShareInputShape).strict();

function safeHttps(value: string): boolean {
  try {
    const url = new URL(value);
    return (
      value === url.href &&
      url.protocol === "https:" &&
      !url.username &&
      !url.password &&
      !hasControls(value)
    );
  } catch {
    return false;
  }
}

const httpsUrl = (max: number) =>
  z
    .string()
    .min(1)
    .max(max)
    .url()
    .regex(/^https:\/\//)
    .refine(safeHttps);
const titleSchema = z
  .string()
  .min(1)
  .max(1000)
  .refine((value) => value.trim().length > 0 && isWellFormed(value));

export const articleShareOutputShape = {
  article_url: httpsUrl(2048),
  og_image: httpsUrl(2048),
  og_card: z
    .object({
      title: titleSchema,
      description: z.string().max(10000),
      image: httpsUrl(2048),
      url: httpsUrl(2048),
    })
    .strict(),
  links: z
    .object({
      whatsapp: httpsUrl(16384),
      x: httpsUrl(16384),
      instagram: z.literal("https://www.instagram.com/"),
    })
    .strict(),
  instagram_share_note: z.literal(INSTAGRAM_NOTE),
};

export const articleShareOutputSchema = z
  .object(articleShareOutputShape)
  .strict()
  .superRefine((value, ctx) => {
    if (
      ![
        value.article_url,
        value.og_image,
        value.og_card.image,
        value.og_card.url,
        value.links.whatsapp,
        value.links.x,
      ].every(safeHttps) ||
      !isWellFormed(value.og_card.title)
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Invalid public article share projection.",
      });
      return;
    }
    const whatsapp = new URL(value.links.whatsapp);
    const x = new URL(value.links.x);
    const article = new URL(value.article_url);
    const shareText = "Read " + value.og_card.title + " from ILWIR SPORTS";
    if (
      value.og_image !== value.og_card.image ||
      value.article_url !== value.og_card.url ||
      article.origin !== new URL(APP_ORIGIN).origin ||
      !article.pathname.startsWith("/blog/") ||
      article.pathname === "/blog/" ||
      article.search ||
      article.hash ||
      whatsapp.origin !== "https://wa.me" ||
      whatsapp.pathname !== "/" ||
      value.links.whatsapp !==
        "https://wa.me/?text=" + encodeURIComponent(shareText + ": " + value.article_url) ||
      x.origin !== "https://x.com" ||
      x.pathname !== "/intent/post" ||
      value.links.x !==
        "https://x.com/intent/post?text=" +
          encodeURIComponent(shareText) +
          "&url=" +
          encodeURIComponent(value.article_url)
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Invalid public article share projection.",
      });
    }
  });

const sourceShape = {
  id: z.string().length(36).uuid(),
  slug: slugSchema,
  title: titleSchema,
  excerpt: z.string().max(10000).nullable(),
  status: z.literal("published"),
  published_at: z
    .string()
    .max(40)
    .refine((value) => orderReadTimestampMicros(value) !== null),
  hero_url: z.string().max(2048).nullable(),
};
const sourceSchema = z.object(sourceShape);
type ArticleShare = z.infer<typeof articleShareOutputSchema>;
export type ArticleShareRead =
  | { state: "found"; payload: ArticleShare }
  | { state: "absent" }
  | { state: "failed" };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function publicHero(value: string | null): string | null {
  try {
    if (value === null || value === "") return new URL("/og-default.jpg?v=3", APP_ORIGIN).href;
    if (value !== value.trim() || hasControls(value) || !isWellFormed(value)) return null;
    const resolved = new URL(value, APP_ORIGIN).href;
    return resolved.length <= 2048 && safeHttps(resolved) ? resolved : null;
  } catch {
    return null;
  }
}

/** Validate the exact public read receipt before constructing share destinations. */
export function readArticleShareReceipt(
  receipt: unknown,
  requestedSlug: string,
  checkedAt: string,
): ArticleShareRead {
  try {
    if (
      !isRecord(receipt) ||
      !Object.hasOwn(receipt, "data") ||
      !Object.hasOwn(receipt, "error") ||
      receipt.error !== null
    )
      return { state: "failed" };
    const data = receipt.data;
    if (data === null) return { state: "absent" };
    if (!isRecord(data) || !Object.keys(sourceShape).every((key) => Object.hasOwn(data, key))) {
      return { state: "failed" };
    }
    const parsed = sourceSchema.safeParse(data);
    if (!parsed.success || parsed.data.slug !== requestedSlug) return { state: "failed" };
    const row = parsed.data;
    const due = orderReadTimestampMicros(row.published_at);
    const now = orderReadTimestampMicros(checkedAt);
    if (due === null || now === null || due > now) return { state: "failed" };

    const path = "/blog/" + encodeURIComponent(row.slug);
    const article = new URL(path, APP_ORIGIN);
    if (
      article.origin !== new URL(APP_ORIGIN).origin ||
      article.pathname !== path ||
      article.search ||
      article.hash
    )
      return { state: "failed" };
    const articleUrl = article.href;
    const ogImage = publicHero(row.hero_url);
    if (!ogImage) return { state: "failed" };
    const text = "Read " + row.title + " from ILWIR SPORTS";
    const output = articleShareOutputSchema.safeParse({
      article_url: articleUrl,
      og_image: ogImage,
      og_card: {
        title: row.title,
        description: row.excerpt ?? row.title,
        image: ogImage,
        url: articleUrl,
      },
      links: {
        whatsapp: "https://wa.me/?text=" + encodeURIComponent(text + ": " + articleUrl),
        x:
          "https://x.com/intent/post?text=" +
          encodeURIComponent(text) +
          "&url=" +
          encodeURIComponent(articleUrl),
        instagram: "https://www.instagram.com/",
      },
      instagram_share_note: INSTAGRAM_NOTE,
    });
    return output.success ? { state: "found", payload: output.data } : { state: "failed" };
  } catch {
    return { state: "failed" };
  }
}
