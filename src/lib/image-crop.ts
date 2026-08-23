/**
 * Pure geometry for the 1:1 product thumbnail.
 *
 * Kept free of photon/wasm so the crop maths is unit-testable without loading a
 * WebAssembly module or hitting the network. photon's `crop(img, x1, y1, x2, y2)`
 * takes an exclusive bottom-right corner, so the box returned here is
 * [x1, x2) x [y1, y2) and always describes a perfect square centred on the source.
 */

export type CropBox = { x1: number; y1: number; x2: number; y2: number };

/** Largest centred square that fits inside a w x h image. */
export function squareCropBox(width: number, height: number): CropBox {
  const side = Math.max(1, Math.min(width, height));
  const x1 = Math.max(0, Math.floor((width - side) / 2));
  const y1 = Math.max(0, Math.floor((height - side) / 2));
  return { x1, y1, x2: x1 + side, y2: y1 + side };
}

/**
 * Never upscale: a source smaller than `target` keeps its own size, so a 200px
 * image yields a crisp 200x200 thumb rather than a blurry 512x512 one.
 */
export function thumbSide(sourceSide: number, target: number): number {
  return Math.max(1, Math.min(sourceSide, target));
}
