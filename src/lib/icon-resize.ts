// Client-side icon resizing using Canvas. Works in the browser (and Capacitor
// WebView). Generates the full PWA / iOS / Android / favicon icon set from a
// single master image without requiring any Worker-side image library.

export type IconSpec = {
  key: string;
  size: number;
  filename: string;
  maskable?: boolean;
  purpose?: "any" | "maskable" | "apple-touch" | "favicon" | "android" | "social";
};

export const ICON_SET: IconSpec[] = [
  // PWA
  { key: "pwa-192", size: 192, filename: "icon-192.png", purpose: "any" },
  { key: "pwa-256", size: 256, filename: "icon-256.png", purpose: "any" },
  { key: "pwa-384", size: 384, filename: "icon-384.png", purpose: "any" },
  { key: "pwa-512", size: 512, filename: "icon-512.png", purpose: "any" },
  {
    key: "pwa-maskable-192",
    size: 192,
    filename: "icon-maskable-192.png",
    purpose: "maskable",
    maskable: true,
  },
  {
    key: "pwa-maskable-512",
    size: 512,
    filename: "icon-maskable-512.png",
    purpose: "maskable",
    maskable: true,
  },
  // Apple
  { key: "apple-120", size: 120, filename: "apple-touch-120.png", purpose: "apple-touch" },
  { key: "apple-152", size: 152, filename: "apple-touch-152.png", purpose: "apple-touch" },
  { key: "apple-167", size: 167, filename: "apple-touch-167.png", purpose: "apple-touch" },
  { key: "apple-180", size: 180, filename: "apple-touch-180.png", purpose: "apple-touch" },
  // Android launcher
  { key: "android-48", size: 48, filename: "android-48.png", purpose: "android" },
  { key: "android-72", size: 72, filename: "android-72.png", purpose: "android" },
  { key: "android-96", size: 96, filename: "android-96.png", purpose: "android" },
  { key: "android-144", size: 144, filename: "android-144.png", purpose: "android" },
  { key: "android-192", size: 192, filename: "android-192.png", purpose: "android" },
  // Favicons
  { key: "favicon-16", size: 16, filename: "favicon-16.png", purpose: "favicon" },
  { key: "favicon-32", size: 32, filename: "favicon-32.png", purpose: "favicon" },
  { key: "favicon-48", size: 48, filename: "favicon-48.png", purpose: "favicon" },
];

async function loadImage(blob: Blob): Promise<HTMLImageElement> {
  const url = URL.createObjectURL(blob);
  try {
    return await new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = (e) => reject(e);
      img.src = url;
    });
  } finally {
    // delay revoke until next tick so decoders finish
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}

function renderAt(img: HTMLImageElement, size: number, maskable: boolean): Promise<Blob> {
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas 2D context unavailable");
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  // Maskable icons need a safe area (~80% of canvas), centered, with bg color.
  if (maskable) {
    ctx.fillStyle = "#0a0f0d";
    ctx.fillRect(0, 0, size, size);
    const inset = size * 0.1;
    ctx.drawImage(img, inset, inset, size - inset * 2, size - inset * 2);
  } else {
    ctx.drawImage(img, 0, 0, size, size);
  }
  return new Promise((resolve, reject) => {
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("toBlob failed"))), "image/png", 0.95);
  });
}

export function hasPngMagic(bytes: Uint8Array): boolean {
  const pngSignature = [137, 80, 78, 71, 13, 10, 26, 10];
  return (
    bytes.length >= pngSignature.length &&
    pngSignature.every((value, index) => bytes[index] === value)
  );
}

export async function generateIconSet(masterFile: File): Promise<Record<string, Blob>> {
  if (masterFile.type !== "image/png") {
    throw new Error("Master icon must be PNG, at least 512×512.");
  }
  if (masterFile.size > 12 * 1024 * 1024) {
    throw new Error("Master icon must be smaller than 12 MB.");
  }
  const signature = new Uint8Array(await masterFile.slice(0, 8).arrayBuffer());
  if (!hasPngMagic(signature)) {
    throw new Error("The selected file is not a valid PNG.");
  }
  const img = await loadImage(masterFile);
  if (img.width < 512 || img.height < 512) {
    throw new Error(`Master icon is too small (${img.width}×${img.height}). Use at least 512×512.`);
  }
  const out: Record<string, Blob> = {};
  for (const spec of ICON_SET) {
    out[spec.filename] = await renderAt(img, spec.size, !!spec.maskable);
  }
  return out;
}

export async function hashBlob(blob: Blob): Promise<string> {
  const buf = await blob.arrayBuffer();
  const digest = await crypto.subtle.digest("SHA-256", buf);
  return Array.from(new Uint8Array(digest))
    .slice(0, 8)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}
