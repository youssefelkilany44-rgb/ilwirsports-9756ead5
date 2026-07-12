// Face-aware focal point detection. Returns { x, y } normalized 0..1 used
// for CSS `object-position`. Falls back gracefully:
//   1. Native FaceDetector API (Chrome/Edge/Android)
//   2. Brightness-weighted "subject" centroid (rule-of-thirds biased upward)
//   3. Default centered focal point
//
// Designed to be cheap: runs once per upload at small downscaled resolution.

export type FocalPoint = { x: number; y: number };

const DEFAULT_FOCAL: FocalPoint = { x: 0.5, y: 0.42 };

type FaceDetectorCtor = new (opts?: { fastMode?: boolean; maxDetectedFaces?: number }) => {
  detect(source: ImageBitmapSource): Promise<Array<{ boundingBox: DOMRectReadOnly }>>;
};

export async function computeFocalPoint(file: File | Blob): Promise<FocalPoint> {
  try {
    const bmp = await createImageBitmap(file);
    try {
      const FD = (globalThis as unknown as { FaceDetector?: FaceDetectorCtor }).FaceDetector;
      if (FD) {
        const detector = new FD({ fastMode: true, maxDetectedFaces: 5 });
        const faces = await detector.detect(bmp).catch(() => []);
        if (faces.length > 0) {
          // Average centers, slight bias upward (athletes are typically upper-frame).
          let cx = 0,
            cy = 0;
          for (const f of faces) {
            cx += f.boundingBox.x + f.boundingBox.width / 2;
            cy += f.boundingBox.y + f.boundingBox.height / 2;
          }
          cx /= faces.length;
          cy /= faces.length;
          return clamp({ x: cx / bmp.width, y: cy / bmp.height });
        }
      }
      // Heuristic fallback: downscale and find brightness centroid.
      const centroid = await brightnessCentroid(bmp);
      if (centroid) return clamp(centroid);
    } finally {
      bmp.close?.();
    }
  } catch {
    /* ignore — fall through */
  }
  return DEFAULT_FOCAL;
}

function clamp(p: FocalPoint): FocalPoint {
  return {
    x: Math.max(0.05, Math.min(0.95, p.x)),
    y: Math.max(0.05, Math.min(0.95, p.y)),
  };
}

async function brightnessCentroid(bmp: ImageBitmap): Promise<FocalPoint | null> {
  try {
    const W = 64;
    const H = Math.max(1, Math.round((bmp.height / bmp.width) * W));
    const canvas = document.createElement("canvas");
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) return null;
    ctx.drawImage(bmp, 0, 0, W, H);
    const { data } = ctx.getImageData(0, 0, W, H);
    let sx = 0,
      sy = 0,
      sw = 0;
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const i = (y * W + x) * 4;
        // perceived luminance
        const l = data[i] * 0.299 + data[i + 1] * 0.587 + data[i + 2] * 0.114;
        // mild upper-frame bias
        const weight = l * (1 - (y / H) * 0.35);
        sx += x * weight;
        sy += y * weight;
        sw += weight;
      }
    }
    if (sw <= 0) return null;
    return { x: sx / sw / W, y: sy / sw / H };
  } catch {
    return null;
  }
}

/** Build a CSS `object-position` string from a focal point (with safe defaults). */
export function focalPointToObjectPosition(
  focal: { x?: number | null; y?: number | null } | null | undefined,
): string {
  const x = typeof focal?.x === "number" ? focal.x : DEFAULT_FOCAL.x;
  const y = typeof focal?.y === "number" ? focal.y : DEFAULT_FOCAL.y;
  return `${(x * 100).toFixed(1)}% ${(y * 100).toFixed(1)}%`;
}
