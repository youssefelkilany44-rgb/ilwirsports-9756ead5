import { isVisualConfigurationSlug } from "./visual-template-input";
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import {
  pageIdSchema,
  pageListSchema,
  pageMutationSchema,
  pageConfirmSchema,
} from "./visual-page-input";
import { pageSlug } from "./visual-page";
export const listVisualPagesFn = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => pageListSchema.parse(d))
  .handler(async ({ context, data }) =>
    (await import("./visual-page.server")).listVisualPages(context.userId, data),
  );
export const getVisualPageFn = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => pageIdSchema.parse(d))
  .handler(async ({ context, data }) =>
    (await import("./visual-page.server")).getVisualPage(context.userId, data.id),
  );
export const previewVisualPageFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => pageMutationSchema.parse(d))
  .handler(async ({ context, data }) =>
    (await import("./visual-page.server")).previewPageMutation(context.userId, data),
  );
export const confirmVisualPageFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => pageConfirmSchema.parse(d))
  .handler(async ({ context, data }) =>
    (await import("./visual-page.server")).confirmPageMutation(
      context.userId,
      data.request,
      data.token,
    ),
  );
export const getVisualPageReceiptFn = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => pageIdSchema.parse(d))
  .handler(async ({ context, data }) =>
    (await import("./visual-page.server")).getVisualPageReceipt(context.userId, data.id),
  );
export const readLiveVisualPageFn = createServerFn({ method: "GET" })
  .inputValidator((d: unknown) => z.object({ slug: pageSlug }).strict().parse(d))
  .handler(async ({ data }) =>
    isVisualConfigurationSlug(data.slug)
      ? null
      : (await import("./visual-page.server")).readLiveVisualPage(data.slug),
  );
export const getVisualCatalogFn = createServerFn({ method: "GET" })
  .inputValidator((d: unknown) =>
    z
      .object({ slugs: z.array(pageSlug).max(100), latest: z.boolean() })
      .strict()
      .parse(d),
  )
  .handler(async ({ data }) =>
    (await import("./visual-catalog.server")).readVisualCatalog(data.slugs, data.latest),
  );

export const getVisualArticlesFn = createServerFn({ method: "GET" })
  .inputValidator((d: unknown) =>
    z
      .object({ slugs: z.array(pageSlug).max(100), latest: z.boolean() })
      .strict()
      .parse(d),
  )
  .handler(async ({ data }) =>
    (await import("./visual-articles.server")).readVisualArticles(data.slugs, data.latest),
  );

export const getReleasedStoreNavigationFn = createServerFn({ method: "GET" }).handler(async () =>
  (await import("./store-navigation.server")).readReleasedStoreNavigation(),
);
