import { z } from "zod";
import { GLB_LIMITS, GLB_STATIC_PROFILE, type GlbStaticSummary } from "./media-glb";

const count = (maximum: number, minimum = 0) => z.number().int().min(minimum).max(maximum);
const coordinate = z.number().finite().min(-GLB_LIMITS.coordinate).max(GLB_LIMITS.coordinate);
const vector = z.tuple([coordinate, coordinate, coordinate]);
export const glbSummarySchema = z
  .object({
    policyVersion: z.literal(1),
    nodeCount: count(GLB_LIMITS.nodes, 1),
    meshCount: count(GLB_LIMITS.meshes, 1),
    primitiveCount: count(GLB_LIMITS.primitives, 1),
    vertexCount: count(GLB_LIMITS.vertices, 3),
    triangleCount: count(GLB_LIMITS.triangles, 1),
    materialCount: count(GLB_LIMITS.materials),
    textureCount: count(GLB_LIMITS.textures),
    texturePixels: count(GLB_LIMITS.texturePixels),
    geometryBytes: count(GLB_LIMITS.geometryBytes, 1),
    worldBounds: z.object({ min: vector, max: vector }).strict(),
  })
  .strict()
  .refine(
    (s) =>
      (s.textureCount === 0 || s.texturePixels > 0) &&
      s.worldBounds.min.every((value, axis) => value <= s.worldBounds.max[axis]),
    "Model inspection has inconsistent bounds or texture counts.",
  );
export const glbReceiptSchema = z
  .object({
    profile: z.literal(GLB_STATIC_PROFILE),
    sha256: z.string().regex(/^[a-f0-9]{64}$/),
    mime: z.literal("model/gltf-binary"),
    bytes: z.number().int().min(28).max(GLB_LIMITS.bytes),
    summary: glbSummarySchema,
  })
  .strict();
export type GlbReceipt = z.infer<typeof glbReceiptSchema>;

/** Receipts are server observations; no authored metadata or resource URL is stored. */
export function makeGlbReceipt(
  sha256: string,
  bytes: number,
  summary: GlbStaticSummary,
): GlbReceipt {
  return glbReceiptSchema.parse({
    profile: GLB_STATIC_PROFILE,
    sha256,
    mime: "model/gltf-binary",
    bytes,
    summary,
  });
}

/** A shape-valid receipt must still identify these exact immutable asset bytes. */
export function readGlbReceipt(asset: {
  mime: string;
  sha256: string;
  bytes: number;
  inspection?: unknown;
}): GlbReceipt {
  const parsed = glbReceiptSchema.safeParse(asset.inspection);
  if (
    !parsed.success ||
    asset.mime !== parsed.data.mime ||
    asset.sha256 !== parsed.data.sha256 ||
    asset.bytes !== parsed.data.bytes
  ) {
    throw new Error("This model has no matching verified inspection receipt.");
  }
  return parsed.data;
}
