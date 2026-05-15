/**
 * Lightweight 9:16 premium invite image generator (client-only).
 * Renders to a 1080x1920 canvas with gradients, glow, and session details.
 */

export type InviteImageInput = {
  title: string;
  sport?: string | null;
  venue?: string | null;
  when?: string | null;
  host?: string | null;
  spotsLeft?: number | null;
  emoji?: string;
  url: string;
  caption?: string;
};

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function wrap(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number,
): string[] {
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let line = "";
  for (const w of words) {
    const test = line ? line + " " + w : w;
    if (ctx.measureText(test).width > maxWidth && line) {
      lines.push(line);
      line = w;
      if (lines.length === maxLines - 1) break;
    } else {
      line = test;
    }
  }
  if (line && lines.length < maxLines) lines.push(line);
  if (lines.length === maxLines) {
    let last = lines[maxLines - 1];
    while (ctx.measureText(last + "…").width > maxWidth && last.length > 0) {
      last = last.slice(0, -1);
    }
    lines[maxLines - 1] = last + "…";
  }
  return lines;
}

export async function generateInviteImage(
  input: InviteImageInput,
): Promise<Blob> {
  const W = 1080;
  const H = 1920;
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d")!;

  // Base dark background
  ctx.fillStyle = "#06120d";
  ctx.fillRect(0, 0, W, H);

  // Emerald radial glow top-left
  const g1 = ctx.createRadialGradient(180, 240, 40, 180, 240, 900);
  g1.addColorStop(0, "rgba(16,185,129,0.55)");
  g1.addColorStop(1, "rgba(16,185,129,0)");
  ctx.fillStyle = g1;
  ctx.fillRect(0, 0, W, H);

  // Gold radial glow bottom-right
  const g2 = ctx.createRadialGradient(W - 100, H - 200, 40, W - 100, H - 200, 1000);
  g2.addColorStop(0, "rgba(212,175,55,0.45)");
  g2.addColorStop(1, "rgba(212,175,55,0)");
  ctx.fillStyle = g2;
  ctx.fillRect(0, 0, W, H);

  // Diagonal sheen
  const sheen = ctx.createLinearGradient(0, 0, W, H);
  sheen.addColorStop(0, "rgba(255,255,255,0.04)");
  sheen.addColorStop(0.5, "rgba(255,255,255,0)");
  sheen.addColorStop(1, "rgba(255,255,255,0.03)");
  ctx.fillStyle = sheen;
  ctx.fillRect(0, 0, W, H);

  // Inner border
  ctx.strokeStyle = "rgba(16,185,129,0.35)";
  ctx.lineWidth = 3;
  roundRect(ctx, 36, 36, W - 72, H - 72, 56);
  ctx.stroke();

  // Brand chip
  ctx.font = "800 28px Inter, system-ui, sans-serif";
  ctx.fillStyle = "rgba(125,231,163,0.95)";
  ctx.textBaseline = "top";
  const brand = "ILWIR · LIVE INVITE";
  const brandW = ctx.measureText(brand).width;
  ctx.fillStyle = "rgba(16,185,129,0.12)";
  roundRect(ctx, 100, 110, brandW + 60, 64, 32);
  ctx.fill();
  ctx.strokeStyle = "rgba(16,185,129,0.45)";
  ctx.lineWidth = 2;
  roundRect(ctx, 100, 110, brandW + 60, 64, 32);
  ctx.stroke();
  ctx.fillStyle = "#7CE7A3";
  ctx.fillText(brand, 130, 128);

  // Pulsing dot
  ctx.fillStyle = "#7CE7A3";
  ctx.beginPath();
  ctx.arc(W - 140, 142, 12, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "rgba(125,231,163,0.25)";
  ctx.beginPath();
  ctx.arc(W - 140, 142, 26, 0, Math.PI * 2);
  ctx.fill();

  // Big emoji
  const emoji = input.emoji ?? "🔥";
  ctx.font = "200px 'Apple Color Emoji','Segoe UI Emoji', sans-serif";
  ctx.fillText(emoji, 90, 240);

  // Sport tag
  if (input.sport) {
    ctx.font = "700 30px Inter, system-ui, sans-serif";
    ctx.fillStyle = "rgba(212,175,55,0.95)";
    ctx.fillText(input.sport.toUpperCase(), 100, 480);
  }

  // Title
  ctx.fillStyle = "#FFFFFF";
  ctx.font = "900 92px Inter, system-ui, sans-serif";
  const titleLines = wrap(ctx, input.title, W - 200, 3);
  let y = 540;
  for (const ln of titleLines) {
    ctx.fillText(ln, 100, y);
    y += 104;
  }

  // Caption / hook
  if (input.caption) {
    ctx.fillStyle = "rgba(255,255,255,0.85)";
    ctx.font = "500 36px Inter, system-ui, sans-serif";
    const capLines = wrap(ctx, input.caption, W - 200, 3);
    y += 20;
    for (const ln of capLines) {
      ctx.fillText(ln, 100, y);
      y += 48;
    }
  }

  // Info card
  const cardY = H - 720;
  ctx.fillStyle = "rgba(255,255,255,0.04)";
  roundRect(ctx, 90, cardY, W - 180, 460, 36);
  ctx.fill();
  ctx.strokeStyle = "rgba(212,175,55,0.3)";
  ctx.lineWidth = 2;
  roundRect(ctx, 90, cardY, W - 180, 460, 36);
  ctx.stroke();

  const rows: Array<[string, string]> = [];
  if (input.when) rows.push(["WHEN", input.when]);
  if (input.venue) rows.push(["VENUE", input.venue]);
  if (input.host) rows.push(["HOST", input.host]);
  if (input.spotsLeft != null && input.spotsLeft >= 0)
    rows.push([
      "SPOTS",
      input.spotsLeft === 0 ? "Waitlist" : `${input.spotsLeft} left`,
    ]);

  let ry = cardY + 50;
  for (const [k, v] of rows) {
    ctx.fillStyle = "rgba(125,231,163,0.85)";
    ctx.font = "800 22px Inter, system-ui, sans-serif";
    ctx.fillText(k, 130, ry);
    ctx.fillStyle = "#FFFFFF";
    ctx.font = "700 38px Inter, system-ui, sans-serif";
    const vLines = wrap(ctx, v, W - 260, 2);
    let vy = ry + 32;
    for (const ln of vLines) {
      ctx.fillText(ln, 130, vy);
      vy += 44;
    }
    ry = vy + 22;
    if (ry > cardY + 410) break;
  }

  // Footer CTA
  ctx.fillStyle = "rgba(16,185,129,0.18)";
  roundRect(ctx, 90, H - 220, W - 180, 130, 36);
  ctx.fill();
  ctx.strokeStyle = "rgba(125,231,163,0.55)";
  ctx.lineWidth = 3;
  roundRect(ctx, 90, H - 220, W - 180, 130, 36);
  ctx.stroke();

  ctx.fillStyle = "#7CE7A3";
  ctx.font = "900 44px Inter, system-ui, sans-serif";
  ctx.fillText("TAP TO JOIN →", 130, H - 188);
  ctx.fillStyle = "rgba(255,255,255,0.7)";
  ctx.font = "500 24px Inter, system-ui, sans-serif";
  const shortUrl = input.url.replace(/^https?:\/\//, "");
  ctx.fillText(shortUrl.slice(0, 48), 130, H - 130);

  return await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error("toBlob failed"))),
      "image/jpeg",
      0.9,
    );
  });
}

/* ───────── Cache for generated invite images ───────── */

type CachedInvite = { blob: Blob; objectUrl: string };
const inviteImageCache = new Map<string, CachedInvite>();
const MAX_CACHE = 24;

function cacheKey(input: InviteImageInput) {
  return JSON.stringify([
    input.url,
    input.title,
    input.sport ?? "",
    input.venue ?? "",
    input.when ?? "",
    input.host ?? "",
    input.spotsLeft ?? -1,
    input.emoji ?? "",
    input.caption ?? "",
  ]);
}

export async function getCachedInviteImage(
  input: InviteImageInput,
): Promise<CachedInvite> {
  const key = cacheKey(input);
  const hit = inviteImageCache.get(key);
  if (hit) return hit;
  const blob = await generateInviteImage(input);
  const objectUrl = URL.createObjectURL(blob);
  const entry: CachedInvite = { blob, objectUrl };
  inviteImageCache.set(key, entry);
  // Evict oldest if exceeding cap
  if (inviteImageCache.size > MAX_CACHE) {
    const firstKey = inviteImageCache.keys().next().value;
    if (firstKey) {
      const evicted = inviteImageCache.get(firstKey);
      if (evicted) URL.revokeObjectURL(evicted.objectUrl);
      inviteImageCache.delete(firstKey);
    }
  }
  return entry;
}

export function clearInviteImageCache() {
  for (const v of inviteImageCache.values()) URL.revokeObjectURL(v.objectUrl);
  inviteImageCache.clear();
}

/* ───────── WhatsApp share ───────── */

export type ShareMethod =
  | "web-share-image"
  | "web-share-text"
  | "desktop-web-fallback"
  | "mobile-download-fallback";

export type ShareResult = {
  method: ShareMethod;
  hadImage: boolean;
};

function isDesktop() {
  if (typeof navigator === "undefined") return false;
  const ua = navigator.userAgent || "";
  return !/Android|iPhone|iPad|iPod|Mobile/i.test(ua);
}

/**
 * Share to WhatsApp.
 *  - Mobile + Web Share API w/ files → native share sheet with image.
 *  - Desktop → open WhatsApp Web (web.whatsapp.com/send) with caption and
 *    trigger a download so the user can attach the image manually.
 *  - Otherwise → mobile fallback: download image and open wa.me.
 */
export async function shareInviteToWhatsApp(
  input: InviteImageInput,
  fullText: string,
  preloaded?: Blob | null,
): Promise<ShareResult> {
  let blob: Blob | null = null;
  try {
    blob = preloaded ?? (await getCachedInviteImage(input)).blob;
  } catch {
    blob = null;
  }

  const nav = navigator as Navigator & {
    canShare?: (d: { files?: File[] }) => boolean;
    share?: (d: { files?: File[]; text?: string; title?: string }) => Promise<void>;
  };

  // 1) Native Web Share API with image (mobile mostly)
  if (blob && !isDesktop()) {
    const file = new File([blob], "ilwir-invite.jpg", { type: "image/jpeg" });
    if (nav.canShare?.({ files: [file] }) && nav.share) {
      try {
        await nav.share({ files: [file], text: fullText, title: input.title });
        return { method: "web-share-image", hadImage: true };
      } catch {
        // user cancelled or failed → continue to fallbacks
      }
    }
  }

  // 2) Trigger image download (so user can attach in WhatsApp)
  let downloaded = false;
  if (blob) {
    try {
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "ilwir-invite.jpg";
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
      downloaded = true;
    } catch {
      // ignore
    }
  }

  // 3) Open the right WhatsApp surface
  const encoded = encodeURIComponent(fullText);
  if (isDesktop()) {
    const wa = `https://web.whatsapp.com/send?text=${encoded}`;
    window.open(wa, "_blank", "noopener,noreferrer");
    return { method: "desktop-web-fallback", hadImage: downloaded };
  }
  const wa = `https://wa.me/?text=${encoded}`;
  window.open(wa, "_blank", "noopener,noreferrer");
  return {
    method: downloaded ? "mobile-download-fallback" : "web-share-text",
    hadImage: downloaded,
  };
}
