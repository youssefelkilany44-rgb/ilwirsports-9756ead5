import { GLB_LIMITS, inspectStaticGlb, type GlbStaticSummary } from "./media-glb";
import { verifyRaster } from "./media-raster.server";

/**
 * Receipt boundary: headers are insufficient. Decode every embedded image in
 * sequence, and use the measured pixels (including duplicate texture allocation).
 * This function neither fetches authored resources nor returns authored metadata.
 */
export async function verifyStaticGlb(bytes: Uint8Array): Promise<GlbStaticSummary> {
  const inspection = inspectStaticGlb(bytes);
  let texturePixels = 0;
  for (const image of inspection.images) {
    let actual: { width: number; height: number };
    try {
      actual = await verifyRaster(image.bytes);
    } catch {
      throw new Error("Unsupported GLB: an embedded texture cannot be decoded.");
    }
    if (
      !Number.isSafeInteger(actual.width) ||
      !Number.isSafeInteger(actual.height) ||
      actual.width !== image.width ||
      actual.height !== image.height
    ) {
      throw new Error("Unsupported GLB: decoded texture dimensions do not match its header.");
    }
    texturePixels += actual.width * actual.height * image.copies;
    if (texturePixels > GLB_LIMITS.texturePixels) {
      throw new Error("Unsupported GLB: decoded textures exceed four megapixels in total.");
    }
  }
  if (texturePixels !== inspection.headerTexturePixels) {
    throw new Error("Unsupported GLB: decoded texture totals do not match the inspection.");
  }
  return { ...inspection.summary, texturePixels };
}
