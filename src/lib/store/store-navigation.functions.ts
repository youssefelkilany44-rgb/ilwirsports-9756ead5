import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { visualDocumentSchema } from "./visual-page";

export const getStoreNavigationSnapshotFn = createServerFn({ method: "GET" }).handler(async () =>
  (await import("./store-navigation.server")).readStoreNavigationSnapshot(),
);

export const previewStoreNavigationFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z.object({ document: visualDocumentSchema }).strict().parse(input),
  )
  .handler(async ({ context, data }) =>
    (await import("./store-navigation.server")).previewStoreNavigation(
      context.userId,
      data.document,
    ),
  );
