/**
 * Admin-only: build the exact JSON-LD graph that /blog/$slug would emit
 * for the in-editor article, so admins can verify Article + Breadcrumb
 * + FAQPage + Organization + Author schema BEFORE scheduling/publishing.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { APP_ORIGIN, APP_BRAND } from "@/lib/routes";
import { buildArticleJsonLd, buildBreadcrumbJsonLd } from "@/lib/seo-jsonld";

async function assertAdmin(userId: string) {
  const { data } = await supabaseAdmin.from("user_roles").select("role").eq("user_id", userId);
  if (!(data ?? []).some((r: any) => r.role === "admin")) throw new Error("Admin only");
}

const Input = z.object({
  slug: z.string().min(1),
  title: z.string().min(1),
  excerpt: z.string().nullable().optional(),
  hero_url: z.string().nullable().optional(),
  author_name: z.string().nullable().optional(),
  published_at: z.string().nullable().optional(),
  faq: z.array(z.object({ q: z.string(), a: z.string() })).default([]),
});

export const previewArticleJsonLd = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => Input.parse(d))
  .handler(async ({ data, context }) => {
    await assertAdmin((context as any).userId);
    const url = `${APP_ORIGIN}/blog/${data.slug}`;
    const description = data.excerpt ?? data.title;
    const datePublished = data.published_at ?? new Date().toISOString();

    const article = buildArticleJsonLd({
      url,
      title: data.title,
      description,
      image: data.hero_url ?? undefined,
      datePublished,
      authorName: data.author_name ?? undefined,
    });
    const breadcrumb = buildBreadcrumbJsonLd([
      { name: "Home", url: APP_ORIGIN },
      { name: "Blog", url: `${APP_ORIGIN}/blog` },
      { name: data.title, url },
    ]);
    const faqList = (data.faq ?? []).filter((f) => f.q.trim() && f.a.trim());
    const faqPage = faqList.length
      ? {
          "@context": "https://schema.org",
          "@type": "FAQPage",
          mainEntity: faqList.map((f) => ({
            "@type": "Question",
            name: f.q,
            acceptedAnswer: { "@type": "Answer", text: f.a },
          })),
        }
      : null;

    const required = [
      { key: "Article.headline", ok: !!(article as any).headline },
      { key: "Article.datePublished", ok: !!(article as any).datePublished },
      {
        key: "Article.image[0]",
        ok: Array.isArray((article as any).image) && (article as any).image.length > 0,
      },
      { key: "Article.author.name", ok: !!(article as any).author?.name },
      { key: "Article.author.url", ok: typeof (article as any).author?.url === "string" },
      {
        key: "Article.publisher (Organization)",
        ok: (article as any).publisher?.["@type"] === "Organization",
      },
      { key: "Article.publisher.logo.url", ok: !!(article as any).publisher?.logo?.url },
      {
        key: "BreadcrumbList sequential positions",
        ok: (breadcrumb as any).itemListElement?.[0]?.position === 1,
      },
      {
        key: "FAQPage (if FAQ entries present)",
        ok: faqList.length === 0 || (faqPage as any)?.mainEntity?.length === faqList.length,
      },
    ];
    const errors = required.filter((r) => !r.ok).map((r) => r.key);

    return {
      ok: errors.length === 0,
      errors,
      brand: APP_BRAND,
      graph: { article, breadcrumb, ...(faqPage ? { faqPage } : {}) },
    };
  });
