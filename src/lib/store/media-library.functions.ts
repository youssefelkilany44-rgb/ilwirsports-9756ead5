import { mediaReferenceBackfillSchema } from "./media-reference-index";
import { mediaTransformSchema } from "./media-raster";
import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import {
  mediaCreateSchema,
  mediaJobSchema,
  mediaListSchema,
  mediaEditSchema,
  mediaJobsListSchema,
  mediaImportSchema,
} from "./media-library";
export const createMediaUploadFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => mediaCreateSchema.parse(d))
  .handler(async ({ context, data }) =>
    (await import("./media-library.server")).createMediaUpload(context.userId, data),
  );
export const finalizeMediaUploadFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => mediaJobSchema.parse(d))
  .handler(async ({ context, data }) =>
    (await import("./media-library.server")).finalizeMediaUpload(context.userId, data.id),
  );
export const mediaUploadStatusFn = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => mediaJobSchema.parse(d))
  .handler(async ({ context, data }) =>
    (await import("./media-library.server")).mediaUploadStatus(context.userId, data.id),
  );
export const cancelMediaUploadFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => mediaJobSchema.parse(d))
  .handler(async ({ context, data }) =>
    (await import("./media-library.server")).cancelMediaUpload(context.userId, data.id),
  );
export const listMediaAssetsFn = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => mediaListSchema.parse(d))
  .handler(async ({ context, data }) =>
    (await import("./media-library.server")).listMediaAssets(context.userId, data),
  );
export const editMediaAssetFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => mediaEditSchema.parse(d))
  .handler(async ({ context, data }) =>
    (await import("./media-library.server")).editMediaAsset(context.userId, data),
  );

export const getMediaUsageFn = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => mediaJobSchema.parse(d))
  .handler(async ({ context, data }) =>
    (await import("./media-usage.server")).inspectMediaUsage(context.userId, data.id),
  );

export const listMediaJobsFn = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => mediaJobsListSchema.parse(d))
  .handler(async ({ context, data }) =>
    (await import("./media-library.server")).listMediaJobs(context.userId, data),
  );
export const createMediaDerivativeFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => mediaTransformSchema.parse(d))
  .handler(async ({ context, data }) =>
    (await import("./media-library.server")).createMediaDerivative(context.userId, data),
  );
export const importMediaArtworkFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => mediaImportSchema.parse(d))
  .handler(async ({ context, data }) =>
    (await import("./media-library.server")).importMediaArtwork(context.userId, data),
  );

export const getMediaLineageFn = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => mediaJobSchema.parse(d))
  .handler(async ({ context, data }) =>
    (await import("./media-library.server")).getMediaLineage(context.userId, data.id),
  );

export const backfillMediaReferenceSourceFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => mediaReferenceBackfillSchema.parse(d))
  .handler(async ({ context, data }) =>
    (await import("./media-usage.server")).backfillMediaReferenceSource(context.userId, data),
  );

export const getMediaUploadCapabilitiesFn = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) =>
    (await import("./media-library.server")).getMediaUploadCapabilities(context.userId),
  );
