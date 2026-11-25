import { GLB_STATIC_PROFILE } from "@/lib/store/media-glb";
import { mediaReferenceBackfillSchema } from "@/lib/store/media-reference-index";
import { mediaTransformSchema } from "@/lib/store/media-raster";
import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { requireAdmin, guardError, jsonResult, errorResult } from "./_admin";
import {
  mediaCreateSchema,
  mediaJobSchema,
  mediaListSchema,
  mediaEditSchema,
  mediaJobsListSchema,
  mediaImportSchema,
} from "@/lib/store/media-library";
const refusal = () =>
  errorResult(
    "Media operation refused. Verify role, file format, job state and database availability.",
    "media_operation_failed",
  );
export const listMediaLibraryTool = defineTool({
  name: "store_media_library_list",
  title: "List shared media",
  description: "Admin-only search, folder and format filtering of verified public assets.",
  inputSchema: mediaListSchema.shape,
  annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
  handler: async (input, ctx) => {
    const g = await requireAdmin(ctx);
    if (!g.ok) return guardError(g);
    try {
      return jsonResult(
        await (await import("@/lib/store/media-library.server")).listMediaAssets(g.userId, input),
        "media",
      );
    } catch {
      return refusal();
    }
  },
});
export const createMediaUploadTool = defineTool({
  name: "store_media_upload_create",
  title: "Create signed private staging upload",
  description:
    "Admin only. Explicit public rights required. Returns a short-lived signed upload for exact declared bytes and MIME. Upload to this URL before finalizing. Check store_media_upload_capabilities before uploading a model; only the supported static GLB profile is accepted. Never use for paid files.",
  inputSchema: mediaCreateSchema.shape,
  annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
  handler: async (input, ctx) => {
    const g = await requireAdmin(ctx);
    if (!g.ok) return guardError(g);
    try {
      return jsonResult(
        await (await import("@/lib/store/media-library.server")).createMediaUpload(g.userId, input),
        "upload",
      );
    } catch {
      return refusal();
    }
  },
});
export const mediaJobTool = defineTool({
  name: "store_media_upload_job",
  title: "Check, finalize or cancel media upload",
  description:
    "Admin-only actor-owned upload. Finalize verifies bytes and immutable checksum; retries bounded. Cancel pending or failed jobs. Status recovers persisted result.",
  inputSchema: { ...mediaJobSchema.shape, action: z.enum(["status", "finalize", "cancel"]) },
  annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
  handler: async ({ id, action }, ctx) => {
    const g = await requireAdmin(ctx);
    if (!g.ok) return guardError(g);
    try {
      const s = await import("@/lib/store/media-library.server");
      return jsonResult(
        action === "status"
          ? await s.mediaUploadStatus(g.userId, id)
          : action === "finalize"
            ? await s.finalizeMediaUpload(g.userId, id)
            : await s.cancelMediaUpload(g.userId, id),
        "job",
      );
    } catch {
      return refusal();
    }
  },
});
export const editMediaLibraryTool = defineTool({
  name: "store_media_library_edit",
  title: "Edit verified asset details",
  description:
    "Admin-only version-checked metadata edit or archive. Does not delete bytes or modify existing references.",
  inputSchema: mediaEditSchema.shape,
  annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
  handler: async (input, ctx) => {
    const g = await requireAdmin(ctx);
    if (!g.ok) return guardError(g);
    try {
      return jsonResult(
        await (await import("@/lib/store/media-library.server")).editMediaAsset(g.userId, input),
        "asset",
      );
    } catch {
      return refusal();
    }
  },
});
export const getMediaAssetTool = defineTool({
  name: "store_media_library_get",
  title: "Verify a shared media asset",
  description:
    "Admin only. Read exact asset ID and verify public object bytes, MIME and SHA-256. Static GLB results include their verified bounded geometry and embedded-texture inspection receipt.",
  inputSchema: mediaJobSchema.shape,
  annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
  handler: async ({ id }, ctx) => {
    const g = await requireAdmin(ctx);
    if (!g.ok) return guardError(g);
    try {
      return jsonResult(
        await (
          await import("@/lib/store/media-library.server")
        ).readVerifiedMediaAsset(g.userId, id, false),
        "asset",
      );
    } catch {
      return refusal();
    }
  },
});
export const getMediaUsageTool = defineTool({
  name: "store_get_media_usage",
  title: "Inspect known media references",
  description:
    "Admin only. Transactional index of known current and historical references, explicit coverage gaps; bounded fallback if index migration is absent. Never authorizes physical deletion.",
  inputSchema: mediaJobSchema.shape,
  annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
  handler: async ({ id }, ctx) => {
    const g = await requireAdmin(ctx);
    if (!g.ok) return guardError(g);
    try {
      return jsonResult(
        await (await import("@/lib/store/media-usage.server")).inspectMediaUsage(g.userId, id),
        "usage",
      );
    } catch {
      return refusal();
    }
  },
});
export const listMediaJobsTool = defineTool({
  name: "store_media_library_jobs",
  title: "List my media jobs",
  description:
    "Admin only. Actor-scoped durable upload and derivative job history, including failed and cancelled jobs. No signed tokens.",
  inputSchema: mediaJobsListSchema.shape,
  annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
  handler: async (input, ctx) => {
    const g = await requireAdmin(ctx);
    if (!g.ok) return guardError(g);
    try {
      return jsonResult(
        await (await import("@/lib/store/media-library.server")).listMediaJobs(g.userId, input),
        "jobs",
      );
    } catch {
      return refusal();
    }
  },
});
export const createMediaDerivativeTool = defineTool({
  name: "store_media_create_derivative",
  title: "Create optimized or focal-cropped artwork copy",
  description:
    "Admin only. Exact verified asset ID, bounded geometry, preserves original and references. Returns actual new asset and dimensions; deduplicated by content. Do not use for paid originals.",
  inputSchema: mediaTransformSchema.shape,
  annotations: {
    readOnlyHint: false,
    destructiveHint: false,
    openWorldHint: false,
    idempotentHint: true,
  },
  handler: async (input, ctx) => {
    const g = await requireAdmin(ctx);
    if (!g.ok) return guardError(g);
    try {
      return jsonResult(
        await (
          await import("@/lib/store/media-library.server")
        ).createMediaDerivative(g.userId, input),
        "derivative",
      );
    } catch {
      return refusal();
    }
  },
});
export const importMediaArtworkTool = defineTool({
  name: "store_media_import_artwork",
  title: "Import existing public ILWIR artwork",
  description:
    "Admin only. Import direct first-party raster artwork with explicit public rights; never fetch arbitrary external hosts, signed URLs or paid originals.",
  inputSchema: mediaImportSchema.shape,
  annotations: {
    readOnlyHint: false,
    destructiveHint: false,
    openWorldHint: false,
    idempotentHint: true,
  },
  handler: async (input, ctx) => {
    const g = await requireAdmin(ctx);
    if (!g.ok) return guardError(g);
    try {
      return jsonResult(
        await (
          await import("@/lib/store/media-library.server")
        ).importMediaArtwork(g.userId, input),
        "import",
      );
    } catch {
      return refusal();
    }
  },
});
export const getMediaLineageTool = defineTool({
  name: "store_get_media_lineage",
  title: "Read verified media source receipts",
  description:
    "Admin only. Exact asset ID; returns ready upload receipts with immutable source kind, source ID/hash, public import URL, actual output dimensions and transform. Legacy provenance remains unknown.",
  inputSchema: mediaJobSchema.shape,
  annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
  handler: async ({ id }, ctx) => {
    const g = await requireAdmin(ctx);
    if (!g.ok) return guardError(g);
    try {
      return jsonResult(
        await (await import("@/lib/store/media-library.server")).getMediaLineage(g.userId, id),
        "lineage",
      );
    } catch {
      return refusal();
    }
  },
});
export const backfillMediaReferenceTool = defineTool({
  name: "store_media_reference_backfill",
  title: "Backfill a known media reference source",
  description:
    "Admin only. Process a bounded batch for a pinned source, returning durable coverage progress. Reuse the request ID on retries. Never deletes or changes any media or source records.",
  inputSchema: mediaReferenceBackfillSchema.shape,
  annotations: {
    readOnlyHint: false,
    destructiveHint: false,
    openWorldHint: false,
    idempotentHint: true,
  },
  handler: async (input, ctx) => {
    const g = await requireAdmin(ctx);
    if (!g.ok) return guardError(g);
    try {
      return jsonResult(
        await (
          await import("@/lib/store/media-usage.server")
        ).backfillMediaReferenceSource(g.userId, input),
        "referenceBackfill",
      );
    } catch {
      return refusal();
    }
  },
});
const mediaCapabilitiesInput = z.object({}).strict();
const mediaCapabilitiesOutput = z
  .object({
    modelsAvailable: z.boolean(),
    modelProfile: z.literal(GLB_STATIC_PROFILE).nullable(),
    documentsAvailable: z.literal(false),
  })
  .strict()
  .refine((value) => value.modelsAvailable === (value.modelProfile === GLB_STATIC_PROFILE));
export const getMediaUploadCapabilitiesTool = defineTool({
  name: "store_media_upload_capabilities",
  title: "Check available public media upload formats",
  description:
    "Admin-only read of current static GLB and public document capabilities. Model availability requires the exact supported profile and actual database/storage prerequisites. Public documents remain unavailable until scanning support is implemented. This read enables no upload, changes no storage policy and grants no rights to paid originals.",
  inputSchema: mediaCapabilitiesInput.shape,
  annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
  handler: async (input, ctx) => {
    const guard = await requireAdmin(ctx);
    if (!guard.ok) return guardError(guard);
    try {
      mediaCapabilitiesInput.parse(input);
      const capabilities = await (
        await import("@/lib/store/media-library.server")
      ).getMediaUploadCapabilities(guard.userId);
      return jsonResult(mediaCapabilitiesOutput.parse(capabilities), "capabilities");
    } catch {
      return refusal();
    }
  },
});
const base = {
  domain: "merchant",
  audience: ["admin", "super_admin"],
  enforcement: "handler",
  ownerLane: "agent3",
  version: "1.0.0",
} as const;
export const mediaLibraryDomainModule = {
  domain: "merchant",
  version: "1.0.0",
  tools: [
    {
      ...base,
      tool: getMediaUploadCapabilitiesTool,
      risk: "read",
      confirmation: "none",
      idempotency: "read_only",
      description: "Read current static-model and document upload capability",
    },
    {
      ...base,
      tool: backfillMediaReferenceTool,
      risk: "reversible_write",
      confirmation: "none",
      idempotency: "operation_key",
      description: "Bounded known-source reference index maintenance",
    },
    {
      ...base,
      tool: getMediaLineageTool,
      risk: "read",
      confirmation: "none",
      idempotency: "read_only",
      description: "Read immutable source receipts",
    },
    {
      ...base,
      tool: importMediaArtworkTool,
      risk: "reversible_write",
      confirmation: "none",
      idempotency: "operation_key",
      description: "Import licensed first-party artwork",
    },
    {
      ...base,
      tool: listMediaJobsTool,
      risk: "read",
      confirmation: "none",
      idempotency: "read_only",
      description: "List actor-owned jobs",
    },
    {
      ...base,
      tool: createMediaDerivativeTool,
      risk: "reversible_write",
      confirmation: "none",
      idempotency: "operation_key",
      description: "Create immutable optimized artwork",
    },
    {
      ...base,
      tool: getMediaAssetTool,
      risk: "read",
      confirmation: "none",
      idempotency: "read_only",
      description: "Verify asset by ID",
    },
    {
      ...base,
      tool: getMediaUsageTool,
      risk: "read",
      confirmation: "none",
      idempotency: "read_only",
      description: "Inspect known references",
    },
    {
      ...base,
      tool: listMediaLibraryTool,
      risk: "read",
      confirmation: "none",
      idempotency: "read_only",
      description: "Search verified assets",
    },
    {
      ...base,
      tool: createMediaUploadTool,
      risk: "reversible_write",
      confirmation: "none",
      idempotency: "operation_key",
      description: "Create private staged upload",
    },
    {
      ...base,
      tool: mediaJobTool,
      risk: "reversible_write",
      confirmation: "none",
      idempotency: "operation_key",
      description: "Recover, verify or cancel media jobs",
    },
    {
      ...base,
      tool: editMediaLibraryTool,
      risk: "reversible_write",
      confirmation: "none",
      idempotency: "operation_key",
      description: "Version-checked metadata and archive",
    },
  ],
} as const;
