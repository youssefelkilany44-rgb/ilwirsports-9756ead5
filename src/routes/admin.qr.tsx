import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery, useMutation } from "@tanstack/react-query";
import { useState, useEffect, useRef } from "react";
import { getDuitnowQrUrl, getDuitnowQrUploadUrl } from "@/lib/admin.functions";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Upload } from "lucide-react";
import { toast } from "sonner";
import { requireAdminSession } from "@/lib/admin-guard";
import { AdminSurfaceGuide } from "@/components/admin/AdminSurfaceGuide";

export const Route = createFileRoute("/admin/qr")({
  head: () => ({ meta: [{ title: "Admin · DuitNow QR — ILWIR" }] }),
  beforeLoad: async ({ location }) => {
    await requireAdminSession("admin.qr.beforeLoad", location.pathname);
  },
  component: AdminQrPage,
});

function AdminQrPage() {
  const getUrl = useServerFn(getDuitnowQrUrl);
  const getUpload = useServerFn(getDuitnowQrUploadUrl);
  const [uploading, setUploading] = useState(false);

  const qr = useQuery({ queryKey: ["admin-qr"], queryFn: () => getUrl() });

  const upload = useMutation({
    mutationFn: async (file: File) => {
      setUploading(true);
      const { signedUrl } = await getUpload();
      const res = await fetch(signedUrl, {
        method: "PUT",
        headers: { "Content-Type": file.type || "image/png" },
        body: file,
      });
      if (!res.ok) throw new Error(`Upload failed (${res.status})`);
    },
    onSuccess: () => {
      toast.success("QR replaced");
      qr.refetch();
    },
    onError: (e: any) => toast.error(e.message ?? "Upload failed"),
    onSettled: () => setUploading(false),
  });

  return (
    <div className="mx-auto max-w-xl p-5 pb-24">
      <h1 className="font-display text-3xl font-bold text-pearl">DuitNow QR</h1>
      <p className="mt-1 text-sm text-mist">
        Customers see this on the manual payment step. Replace it any time.
      </p>

      <AdminSurfaceGuide entryId="qr" className="mt-4" />

      <div className="mt-6 rounded-2xl border border-border bg-card p-4">
        <p className="text-xs uppercase tracking-[0.2em] text-mist">Current QR</p>
        <div className="mt-3 grid place-items-center rounded-xl bg-white p-4">
          {qr.data?.url ? (
            <img src={qr.data.url} alt="DuitNow QR" className="max-w-[260px]" />
          ) : (
            <p className="py-12 text-sm text-onyx/60">No QR uploaded yet</p>
          )}
        </div>
      </div>

      <label className="mt-5 flex cursor-pointer items-center justify-between rounded-2xl border border-dashed border-border bg-card p-4">
        <div className="flex items-center gap-3">
          <Upload className="h-5 w-5 text-mist" />
          <span className="text-sm text-pearl">
            {uploading ? "Uploading…" : "Tap to replace QR (PNG/JPG, max 5 MB)"}
          </span>
        </div>
        <input
          type="file"
          accept="image/png,image/jpeg,image/webp"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (!f) return;
            if (f.size > 5 * 1024 * 1024) {
              toast.error("File must be under 5 MB");
              return;
            }
            upload.mutate(f);
          }}
        />
      </label>

      <Button
        variant="outline"
        className="mt-4 w-full"
        onClick={() => qr.refetch()}
        disabled={qr.isFetching}
      >
        Refresh preview
      </Button>

      <JerseyQrSection />
    </div>
  );
}

type EcLevel = "L" | "M" | "Q" | "H";
type QrSize = 256 | 512 | 1024;
type Mode = "classic" | "king" | "legend";

type QrVariantKey = "jersey" | "event" | "club" | "invite" | "store";
type QrVariant = { key: QrVariantKey; label: string; url: string; scanCta: string };

const QR_VARIANTS: QrVariant[] = [
  {
    key: "jersey",
    label: "Jersey QR",
    url: "https://ilwirsports.app/play",
    scanCta: "Scan to Join ILWIR",
  },
  {
    key: "event",
    label: "Event QR",
    url: "https://ilwirsports.app/events",
    scanCta: "Scan to Enter",
  },
  {
    key: "club",
    label: "Club QR",
    url: "https://ilwirsports.app/clubs",
    scanCta: "Scan to Join Club",
  },
  {
    key: "invite",
    label: "Invite QR",
    url: "https://ilwirsports.app/invite",
    scanCta: "Scan to Join Session",
  },
  {
    key: "store",
    label: "Store QR",
    url: "https://ilwirsports.app/store",
    scanCta: "Scan to Visit Store",
  },
];
// Back-compat for tests/snapshots that reference the original constant.
const JERSEY_URL = QR_VARIANTS[0].url;

const SHIELD_PATH = "M50 4 L94 18 V58 C94 84 74 100 50 106 C26 100 6 84 6 58 V18 Z";

// ILWIR brand inks
const INK_GOLD = "#D4AF37";
const INK_GOLD_HI = "#F4D03F";
const INK_GOLD_LO = "#8b6f2a";
const INK_EMERALD = "#00D084";
const INK_EMERALD_DEEP = "#007A52";

type RenderOpts = {
  text: string;
  ec: EcLevel;
  sizePx: number;
  fg: string;
  bg: string;
  crest: boolean;
  marginModules?: number;
};

function isFinderModule(x: number, y: number, n: number) {
  return (x < 7 && y < 7) || (x >= n - 7 && y < 7) || (x < 7 && y >= n - 7);
}

function roundRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  const rr = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

function drawPremiumFinderEye(
  ctx: CanvasRenderingContext2D,
  ox: number,
  oy: number,
  m: number,
  bg: string,
) {
  const outer = m * 7;
  // Gold gradient outer frame
  const g = ctx.createLinearGradient(ox, oy, ox + outer, oy + outer);
  g.addColorStop(0, INK_GOLD_HI);
  g.addColorStop(0.5, INK_GOLD_LO);
  g.addColorStop(1, INK_GOLD);
  ctx.fillStyle = g;
  roundRectPath(ctx, ox, oy, outer, outer, m * 1.6);
  ctx.fill();
  // Hollow ring (paint bg in middle 5x5)
  ctx.fillStyle = bg;
  roundRectPath(ctx, ox + m, oy + m, m * 5, m * 5, m * 1.2);
  ctx.fill();
  // Emerald inner 3x3 with radial highlight
  const cx = ox + outer / 2;
  const cy = oy + outer / 2;
  const eg = ctx.createRadialGradient(cx - m * 0.4, cy - m * 0.4, m * 0.2, cx, cy, m * 2.2);
  eg.addColorStop(0, INK_EMERALD);
  eg.addColorStop(1, INK_EMERALD_DEEP);
  ctx.fillStyle = eg;
  roundRectPath(ctx, ox + m * 2, oy + m * 2, m * 3, m * 3, m * 0.9);
  ctx.fill();
}

/** Centered shield crest — white backing plate, gold-stroked shield so center stays white (scan-safe under EC-H). */
function drawCrestOverlay(canvas: HTMLCanvasElement) {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const w = canvas.width;
  const patch = Math.round(w * 0.18);
  const x = (w - patch) / 2;
  const r = Math.round(patch * 0.22);
  // White plate
  ctx.fillStyle = "#ffffff";
  roundRectPath(ctx, x, x, patch, patch, r);
  ctx.fill();
  // Gold trim
  ctx.lineWidth = Math.max(1, patch * 0.04);
  ctx.strokeStyle = INK_GOLD;
  roundRectPath(ctx, x, x, patch, patch, r);
  ctx.stroke();
  // Shield stroke (no fill → center pixel stays white)
  const inner = Math.round(patch * 0.7);
  const sx = (w - inner) / 2;
  const sy = (w - inner * 1.1) / 2;
  ctx.save();
  ctx.translate(sx, sy);
  ctx.scale(inner / 100, (inner * 1.1) / 110);
  ctx.lineWidth = 3;
  ctx.strokeStyle = INK_GOLD;
  ctx.stroke(new Path2D(SHIELD_PATH));
  ctx.restore();
}

async function renderPremiumQrCanvas(canvas: HTMLCanvasElement, opts: RenderOpts) {
  const QRCode = await import("qrcode");
  const qr = (QRCode as any).create(opts.text, { errorCorrectionLevel: opts.ec });
  const matrix = qr.modules as { data: Uint8Array; size: number };
  const n = matrix.size;
  const margin = opts.marginModules ?? 4;
  const total = n + margin * 2;
  const px = opts.sizePx;
  canvas.width = px;
  canvas.height = px;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("no-2d-context");
  const m = px / total;

  // Pearl-white luxury plate (subtle ivory radial → opts.bg edges)
  ctx.fillStyle = opts.bg;
  ctx.fillRect(0, 0, px, px);
  const plate = ctx.createRadialGradient(px / 2, px / 2, px * 0.1, px / 2, px / 2, px * 0.75);
  plate.addColorStop(0, "#ffffff");
  plate.addColorStop(0.6, "#fbf8f1");
  plate.addColorStop(1, opts.bg);
  ctx.fillStyle = plate;
  ctx.fillRect(0, 0, px, px);

  // Subtle shield watermark (5% opacity) on inner plate
  ctx.save();
  ctx.globalAlpha = 0.05;
  const wm = px * 0.55;
  ctx.translate((px - wm) / 2, (px - wm * 1.1) / 2);
  ctx.scale(wm / 100, (wm * 1.1) / 110);
  ctx.fillStyle = INK_EMERALD_DEEP;
  ctx.fill(new Path2D(SHIELD_PATH));
  ctx.restore();

  // Soft gold concentration glows around the 3 finder corners (camera focus pull, kept inside the quiet zone)
  const eyes: [number, number][] = [
    [margin, margin],
    [margin + n - 7, margin],
    [margin, margin + n - 7],
  ];
  ctx.save();
  for (const [ex, ey] of eyes) {
    const gx = (ex + 3.5) * m;
    const gy = (ey + 3.5) * m;
    const halo = ctx.createRadialGradient(gx, gy, m * 1.5, gx, gy, m * 6.5);
    halo.addColorStop(0, "rgba(212,175,55,0.18)");
    halo.addColorStop(1, "rgba(212,175,55,0)");
    ctx.fillStyle = halo;
    ctx.fillRect(gx - m * 6.5, gy - m * 6.5, m * 13, m * 13);
  }
  ctx.restore();

  // Rounded chiclet data modules (skip finder zones) with metallic micro-highlight
  const pad = m * 0.06;
  const sz = m * 0.88;
  const radius = m * 0.32;
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      if (!matrix.data[y * n + x]) continue;
      if (isFinderModule(x, y, n)) continue;
      const x0 = (margin + x) * m + pad;
      const y0 = (margin + y) * m + pad;
      ctx.fillStyle = opts.fg;
      roundRectPath(ctx, x0, y0, sz, sz, radius);
      ctx.fill();
      // Top-left bevel highlight (extremely subtle) — preserves contrast/scan
      ctx.save();
      ctx.globalAlpha = 0.12;
      const hl = ctx.createLinearGradient(x0, y0, x0 + sz, y0 + sz);
      hl.addColorStop(0, "#ffffff");
      hl.addColorStop(0.35, "rgba(255,255,255,0)");
      ctx.fillStyle = hl;
      roundRectPath(ctx, x0, y0, sz, sz, radius);
      ctx.fill();
      ctx.restore();
    }
  }

  // Premium finder eyes
  for (const [ex, ey] of eyes) drawPremiumFinderEye(ctx, ex * m, ey * m, m, opts.bg);

  if (opts.crest) drawCrestOverlay(canvas);
}

async function renderPremiumQrSvg(opts: RenderOpts): Promise<string> {
  const QRCode = await import("qrcode");
  const qr = (QRCode as any).create(opts.text, { errorCorrectionLevel: opts.ec });
  const matrix = qr.modules as { data: Uint8Array; size: number };
  const n = matrix.size;
  const margin = opts.marginModules ?? 4;
  const total = n + margin * 2;
  const W = opts.sizePx;
  const parts: string[] = [];
  parts.push(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${W}" viewBox="0 0 ${total} ${total}" shape-rendering="geometricPrecision">`,
  );
  parts.push(
    `<defs>` +
      `<linearGradient id="ilwirGold" x1="0" x2="1" y1="0" y2="1">` +
      `<stop offset="0" stop-color="${INK_GOLD_HI}"/>` +
      `<stop offset="0.5" stop-color="${INK_GOLD_LO}"/>` +
      `<stop offset="1" stop-color="${INK_GOLD}"/>` +
      `</linearGradient>` +
      `<radialGradient id="ilwirEmerald" cx="0.4" cy="0.4" r="0.7">` +
      `<stop offset="0" stop-color="${INK_EMERALD}"/>` +
      `<stop offset="1" stop-color="${INK_EMERALD_DEEP}"/>` +
      `</radialGradient>` +
      `</defs>`,
  );
  parts.push(`<rect width="${total}" height="${total}" fill="${opts.bg}"/>`);
  // Pearl plate radial
  parts.push(
    `<defs><radialGradient id="ilwirPlate" cx="0.5" cy="0.5" r="0.75">` +
      `<stop offset="0" stop-color="#ffffff"/>` +
      `<stop offset="0.6" stop-color="#fbf8f1"/>` +
      `<stop offset="1" stop-color="${opts.bg}"/>` +
      `</radialGradient></defs>`,
  );
  parts.push(`<rect width="${total}" height="${total}" fill="url(#ilwirPlate)"/>`);
  // Watermark
  const wm = total * 0.55;
  parts.push(
    `<g opacity="0.05" transform="translate(${(total - wm) / 2} ${(total - wm * 1.1) / 2}) scale(${
      wm / 100
    } ${(wm * 1.1) / 110})"><path d="${SHIELD_PATH}" fill="${INK_EMERALD_DEEP}"/></g>`,
  );
  // Gold concentration halos around finder corners
  const haloEyes: [number, number][] = [
    [margin, margin],
    [margin + n - 7, margin],
    [margin, margin + n - 7],
  ];
  for (const [ex, ey] of haloEyes) {
    parts.push(
      `<circle cx="${ex + 3.5}" cy="${ey + 3.5}" r="6" fill="${INK_GOLD}" opacity="0.12"/>`,
    );
  }
  // Data modules
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      if (!matrix.data[y * n + x]) continue;
      if (isFinderModule(x, y, n)) continue;
      parts.push(
        `<rect x="${margin + x + 0.06}" y="${margin + y + 0.06}" width="0.88" height="0.88" rx="0.32" fill="${opts.fg}"/>`,
      );
    }
  }
  // Finder eyes: gold rounded frame (outer 7 - inner 5 ring) + emerald 3x3 center
  const eyes: [number, number][] = [
    [margin, margin],
    [margin + n - 7, margin],
    [margin, margin + n - 7],
  ];
  for (const [ex, ey] of eyes) {
    parts.push(
      `<path fill-rule="evenodd" fill="url(#ilwirGold)" d="` +
        `M${ex + 1.6} ${ey} h${3.8} a1.6 1.6 0 0 1 1.6 1.6 v${3.8} a1.6 1.6 0 0 1 -1.6 1.6 h${-3.8} a1.6 1.6 0 0 1 -1.6 -1.6 v${-3.8} a1.6 1.6 0 0 1 1.6 -1.6 z ` +
        `M${ex + 2.2} ${ey + 1} h${2.6} a1.2 1.2 0 0 1 1.2 1.2 v${2.6} a1.2 1.2 0 0 1 -1.2 1.2 h${-2.6} a1.2 1.2 0 0 1 -1.2 -1.2 v${-2.6} a1.2 1.2 0 0 1 1.2 -1.2 z` +
        `"/>`,
    );
    parts.push(
      `<rect x="${ex + 2}" y="${ey + 2}" width="3" height="3" rx="0.9" fill="url(#ilwirEmerald)"/>`,
    );
  }
  if (opts.crest) {
    const patch = total * 0.18;
    const p = (total - patch) / 2;
    const inner = patch * 0.7;
    const sx = (total - inner) / 2;
    const sy = (total - inner * 1.1) / 2;
    const r = patch * 0.22;
    parts.push(
      `<rect x="${p}" y="${p}" width="${patch}" height="${patch}" rx="${r}" fill="#ffffff" stroke="${INK_GOLD}" stroke-width="${patch * 0.04}"/>`,
    );
    parts.push(
      `<g transform="translate(${sx} ${sy}) scale(${inner / 100} ${(inner * 1.1) / 110})">` +
        `<path d="${SHIELD_PATH}" fill="none" stroke="${INK_GOLD}" stroke-width="3"/></g>`,
    );
  }
  parts.push(`</svg>`);
  return parts.join("");
}

function JerseyQrSection() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [variantKey, setVariantKey] = useState<QrVariantKey>("jersey");
  const [ecLevel, setEcLevel] = useState<EcLevel>("H");
  const [fgColor, setFgColor] = useState("#000000");
  const [bgColor, setBgColor] = useState("#FFFFFF");
  const [size, setSize] = useState<QrSize>(512);
  const [mode, setMode] = useState<Mode>("classic");
  const [crest, setCrest] = useState(false);
  const [qrError, setQrError] = useState<string | null>(null);

  const variant = QR_VARIANTS.find((v) => v.key === variantKey) ?? QR_VARIANTS[0];

  useEffect(() => {
    let cancelled = false;
    setQrError(null);
    if (!canvasRef.current) return;
    renderPremiumQrCanvas(canvasRef.current, {
      text: variant.url,
      ec: ecLevel,
      sizePx: 220,
      fg: fgColor,
      bg: bgColor,
      crest,
    }).catch((err) => {
      if (cancelled) return;
      setQrError("Failed to render QR preview. Check colors are valid hex.");

      console.warn("[jersey-qr] preview render failed", err);
    });
    return () => {
      cancelled = true;
    };
  }, [ecLevel, fgColor, bgColor, variant.url, crest]);

  const downloadPng = () => {
    const off = document.createElement("canvas");
    renderPremiumQrCanvas(off, {
      text: variant.url,
      ec: ecLevel,
      sizePx: size,
      fg: fgColor,
      bg: bgColor,
      crest,
    })
      .then(() => {
        off.toBlob((blob) => {
          if (!blob) {
            toast.error("PNG export failed");
            return;
          }
          const url = URL.createObjectURL(blob);
          const a = document.createElement("a");
          a.href = url;
          a.download = `ilwir-${variant.key}-qr-${size}px.png`;
          document.body.appendChild(a);
          a.click();
          document.body.removeChild(a);
          URL.revokeObjectURL(url);
        }, "image/png");
      })
      .catch((err) => {
        toast.error("PNG export failed");

        console.warn("[jersey-qr] PNG export failed", err);
      });
  };

  const downloadSvg = () => {
    renderPremiumQrSvg({
      text: variant.url,
      ec: ecLevel,
      sizePx: size,
      fg: fgColor,
      bg: bgColor,
      crest,
    })
      .then((svg) => {
        const blob = new Blob([svg], { type: "image/svg+xml" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `ilwir-${variant.key}-qr-${size}px.svg`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
      })
      .catch((err) => {
        toast.error("SVG export failed");

        console.warn("[jersey-qr] SVG export failed", err);
      });
  };

  const downloadPrintSheet = async () => {
    try {
      const tiles = await Promise.all(
        QR_VARIANTS.map(async (v) => {
          const svg = await renderPremiumQrSvg({
            text: v.url,
            ec: "H",
            sizePx: 512,
            fg: "#000000",
            bg: "#FFFFFF",
            crest,
          });
          const fluid = svg.replace(
            /<svg\b([^>]*)\swidth="\d+"\s+height="\d+"/i,
            (_m, attrs) => `<svg${attrs} width="100%" height="100%"`,
          );
          return { v, svg: fluid };
        }),
      );
      const html = `<!doctype html><html><head><meta charset="utf-8"/><title>ILWIR QR Print Sheet</title>
<style>
@page { size: A4; margin: 12mm; }
body { font-family: ui-sans-serif, system-ui, sans-serif; color:#000; margin:0; }
h1 { font-size: 14pt; letter-spacing:.25em; text-transform:uppercase; margin:0 0 8mm; }
.grid { display:grid; grid-template-columns:1fr 1fr; gap:10mm; }
.tile { border:1px solid #000; padding:6mm; text-align:center; break-inside:avoid; }
.qr { width:55mm; height:55mm; margin:0 auto; }
.jersey .qr { width:25mm; height:25mm; }
.label { margin-top:3mm; font-size:9pt; letter-spacing:.2em; text-transform:uppercase; }
.cta { font-size:8pt; color:#444; }
.note { margin-top:8mm; font-size:8pt; color:#444; }
</style></head><body>
<h1>ILWIR Sports · QR Print Sheet</h1>
<div class="grid">
${tiles
  .map(
    (t) => `<div class="tile ${t.v.key === "jersey" ? "jersey" : ""}">
  <div class="qr">${t.svg}</div>
  <div class="label">${t.v.label}</div>
  <div class="cta">${t.v.scanCta}</div>
  ${t.v.key === "jersey" ? '<div class="cta">Jersey: 2.5cm × 2.5cm · Sublimation · EC-H</div>' : ""}
</div>`,
  )
  .join("")}
</div>
<p class="note">Quiet zone preserved (4 modules). Error correction H. Print at 100% scale.</p>
<script>window.onload=()=>setTimeout(()=>window.print(),200)</script>
</body></html>`;
      const w = window.open("", "_blank");
      if (!w) {
        toast.error("Print sheet blocked by browser");
        return;
      }
      w.document.open();
      w.document.write(html);
      w.document.close();
    } catch (err) {
      toast.error("Print sheet failed");

      console.warn("[jersey-qr] print sheet failed", err);
    }
  };

  return (
    <div className="mt-8 space-y-4">
      {/* Variant selector */}
      <div
        role="tablist"
        aria-label="QR variant"
        data-testid="qr-variant-tabs"
        className="flex flex-wrap gap-2 rounded-2xl border border-border bg-card p-2"
      >
        {QR_VARIANTS.map((v) => {
          const active = v.key === variantKey;
          return (
            <button
              key={v.key}
              role="tab"
              aria-selected={active}
              onClick={() => setVariantKey(v.key)}
              className={`rounded-full px-3 py-1.5 text-xs font-semibold uppercase tracking-[0.18em] transition-colors ${
                active
                  ? "bg-gradient-to-r from-emerald-core to-emerald-deep text-pearl"
                  : "text-mist hover:text-pearl"
              }`}
            >
              {v.label}
            </button>
          );
        })}
      </div>

      {/* Premium club-artifact panel */}
      <div
        data-testid="qr-premium-panel"
        data-mode={mode}
        className="relative overflow-hidden rounded-[28px] p-[1.5px]"
        style={{
          background:
            mode === "legend"
              ? "linear-gradient(135deg, #fff6c2 0%, #f0d78c 25%, #c9a84c 50%, #f0d78c 75%, #fff6c2 100%)"
              : "linear-gradient(135deg, #c9a84c 0%, #f0d78c 22%, #8b6f2a 50%, #f0d78c 78%, #c9a84c 100%)",
          boxShadow:
            "0 30px 60px -25px rgba(0,0,0,0.85), 0 0 0 1px rgba(201,168,76,0.25), 0 0 50px -10px color-mix(in oklab, var(--emerald-glow) 35%, transparent)",
        }}
      >
        <div
          className="relative overflow-hidden rounded-[26px] p-6"
          style={{
            background:
              "radial-gradient(120% 80% at 50% 0%, rgba(16,84,60,0.35), transparent 55%), radial-gradient(80% 60% at 50% 100%, rgba(201,168,76,0.18), transparent 60%), linear-gradient(180deg, #07090b 0%, #0b0f12 50%, #050608 100%)",
          }}
        >
          <div
            aria-hidden
            className="pointer-events-none absolute inset-0 opacity-[0.18] mix-blend-overlay"
            style={{
              backgroundImage:
                "repeating-linear-gradient(45deg, rgba(255,255,255,0.08) 0 1px, transparent 1px 3px), repeating-linear-gradient(-45deg, rgba(0,0,0,0.5) 0 1px, transparent 1px 3px)",
            }}
          />
          <div
            aria-hidden
            className="pointer-events-none absolute inset-3 rounded-[22px]"
            style={{
              border: "1px solid rgba(201,168,76,0.35)",
              boxShadow:
                "inset 0 0 0 1px rgba(255,255,255,0.04), inset 0 0 40px rgba(201,168,76,0.08)",
            }}
          />
          <div
            aria-hidden
            className="pointer-events-none absolute -top-24 -left-24 h-64 w-64 rounded-full"
            style={{
              background: "radial-gradient(closest-side, rgba(201,168,76,0.25), transparent 70%)",
            }}
          />
          <div
            aria-hidden
            className="pointer-events-none absolute -bottom-28 -right-20 h-72 w-72 rounded-full"
            style={{
              background:
                "radial-gradient(closest-side, color-mix(in oklab, var(--emerald-glow) 55%, transparent), transparent 70%)",
            }}
          />
          <svg
            aria-hidden
            viewBox="0 0 100 110"
            className="pointer-events-none absolute right-4 bottom-4 h-40 w-40 opacity-[0.06]"
            fill="none"
            stroke="#f0d78c"
            strokeWidth="1.2"
          >
            <path d={SHIELD_PATH} />
            <path d="M50 18 L82 28 V58 C82 78 68 90 50 95 C32 90 18 78 18 58 V28 Z" />
          </svg>

          <div className="relative">
            <div className="text-center">
              {/* ILWIR Crescent Crown — signature floating emblem */}
              <svg
                aria-hidden
                data-testid="qr-crescent-crown"
                viewBox="0 0 80 36"
                className="mx-auto mb-2 h-8 w-20"
              >
                <defs>
                  <linearGradient id="ilwirCc" x1="0" x2="0" y1="0" y2="1">
                    <stop offset="0" stopColor="#fff2b8" />
                    <stop offset="0.55" stopColor="#d4af37" />
                    <stop offset="1" stopColor="#8b6f2a" />
                  </linearGradient>
                  <radialGradient id="ilwirCcGlow" cx="0.5" cy="0.5" r="0.5">
                    <stop offset="0" stopColor="#00D084" stopOpacity="0.55" />
                    <stop offset="1" stopColor="#00D084" stopOpacity="0" />
                  </radialGradient>
                </defs>
                <ellipse cx="40" cy="22" rx="28" ry="8" fill="url(#ilwirCcGlow)" />
                {/* Crescent */}
                <path
                  d="M28 18 a12 12 0 1 0 0 0.01 M34 18 a8 8 0 1 1 0 0.01"
                  fill="url(#ilwirCc)"
                  fillRule="evenodd"
                  stroke="#8b6f2a"
                  strokeWidth="0.6"
                />
                {/* Crown peaks */}
                <path
                  d="M44 16 L48 6 L54 14 L60 4 L66 14 L70 6 L72 16 Z"
                  fill="url(#ilwirCc)"
                  stroke="#8b6f2a"
                  strokeWidth="0.6"
                />
                <circle cx="48" cy="6" r="1.4" fill="#fff2b8" />
                <circle cx="60" cy="4" r="1.6" fill="#fff2b8" />
                <circle cx="70" cy="6" r="1.4" fill="#fff2b8" />
              </svg>

              {/* KING crown */}
              {mode === "king" && (
                <svg
                  aria-hidden
                  data-testid="qr-king-crown"
                  viewBox="0 0 64 32"
                  className="mx-auto mb-2 h-7 w-14"
                >
                  <defs>
                    <linearGradient id="kc" x1="0" x2="0" y1="0" y2="1">
                      <stop offset="0" stopColor="#fff2b8" />
                      <stop offset="1" stopColor="#c9a84c" />
                    </linearGradient>
                  </defs>
                  <path
                    d="M4 26 L10 8 L22 20 L32 4 L42 20 L54 8 L60 26 Z"
                    fill="url(#kc)"
                    stroke="#8b6f2a"
                  />
                  <circle cx="10" cy="8" r="2" fill="#fff2b8" />
                  <circle cx="32" cy="4" r="2.4" fill="#fff2b8" />
                  <circle cx="54" cy="8" r="2" fill="#fff2b8" />
                </svg>
              )}
              <p
                className="font-display text-[11px] uppercase tracking-[0.45em]"
                style={{
                  background: "linear-gradient(180deg, #f5e4a8 0%, #c9a84c 100%)",
                  WebkitBackgroundClip: "text",
                  WebkitTextFillColor: "transparent",
                }}
              >
                ILWIR SPORTS
              </p>
              <div
                className="mx-auto mt-2 h-px w-32"
                style={{ background: "linear-gradient(90deg, transparent, #c9a84c, transparent)" }}
              />
              <h2 className="mt-3 font-display text-2xl font-bold text-pearl">
                {variant.label} · Club Artifact
              </h2>
              <p className="mt-1 text-[11px] uppercase tracking-[0.3em] text-mist">
                {variant.scanCta}
              </p>
            </div>

            <div className="relative mx-auto mt-6 w-fit">
              {/* LEGEND wings */}
              {mode === "legend" && (
                <svg
                  aria-hidden
                  data-testid="qr-legend-wings"
                  viewBox="0 0 320 120"
                  className="pointer-events-none absolute -inset-x-16 top-1/2 -translate-y-1/2 h-32 w-[calc(100%+8rem)] opacity-80"
                >
                  <defs>
                    <linearGradient id="lw" x1="0" x2="1" y1="0" y2="0">
                      <stop offset="0" stopColor="#fff2b8" stopOpacity="0" />
                      <stop offset=".5" stopColor="#f0d78c" />
                      <stop offset="1" stopColor="#fff2b8" stopOpacity="0" />
                    </linearGradient>
                  </defs>
                  <path d="M0 60 Q60 20 130 58 Q60 50 0 80 Z" fill="url(#lw)" />
                  <path d="M320 60 Q260 20 190 58 Q260 50 320 80 Z" fill="url(#lw)" />
                </svg>
              )}
              <div
                aria-hidden
                className="pointer-events-none absolute -inset-6 rounded-[32px]"
                style={{
                  background:
                    "radial-gradient(closest-side, color-mix(in oklab, var(--emerald-glow) 45%, transparent), transparent 75%)",
                  filter: "blur(14px)",
                }}
              />
              <div
                className="relative rounded-2xl p-[2px]"
                style={{
                  background: "linear-gradient(135deg, #f0d78c, #8b6f2a 50%, #f0d78c)",
                  boxShadow: "0 12px 30px -10px rgba(0,0,0,0.7)",
                }}
              >
                {/* p-4 = 16px ≈ 4 modules quiet zone wrapper around the white QR */}
                <div className="rounded-[14px] bg-white p-4" data-testid="qr-quiet-zone">
                  <canvas
                    ref={canvasRef}
                    width={220}
                    height={220}
                    role="img"
                    aria-label={`${variant.label} preview pointing to ${variant.url}`}
                    data-testid="jersey-qr-canvas"
                    style={{ display: "block" }}
                  >
                    {variant.label} preview for {variant.url}
                  </canvas>
                </div>
              </div>
            </div>

            {qrError && (
              <p
                role="alert"
                aria-live="polite"
                data-testid="jersey-qr-error"
                className="mx-auto mt-4 max-w-sm rounded-md border border-amber-400/40 bg-amber-500/10 px-3 py-2 text-center text-xs text-amber-100"
              >
                ⚠️ {qrError}
              </p>
            )}

            <div className="mt-6 text-center">
              <div
                className="mx-auto h-px w-40"
                style={{ background: "linear-gradient(90deg, transparent, #c9a84c, transparent)" }}
              />
              <p
                className="mt-3 font-display text-[13px] font-bold uppercase tracking-[0.32em]"
                style={{
                  background: "linear-gradient(180deg, #f5e4a8 0%, #c9a84c 100%)",
                  WebkitBackgroundClip: "text",
                  WebkitTextFillColor: "transparent",
                }}
              >
                No Ego · Just ILWIR
              </p>
              <p className="mt-2 text-[10px] uppercase tracking-[0.4em] text-mist">
                Iman · Leadership · Workrate · Ikhlas · Respect
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Controls panel */}
      <div className="rounded-2xl border border-border bg-card p-4 space-y-4">
        <fieldset>
          <legend className="block text-xs uppercase tracking-[0.18em] text-mist mb-2">
            Premium Mode
          </legend>
          <div role="radiogroup" aria-label="Premium mode" className="flex gap-4">
            {(["classic", "king", "legend"] as Mode[]).map((m) => (
              <label key={m} className="flex items-center gap-1.5 text-sm text-pearl capitalize">
                <input
                  type="radio"
                  name="qrMode"
                  value={m}
                  checked={mode === m}
                  onChange={() => setMode(m)}
                  aria-label={`Premium mode ${m}`}
                />
                {m}
              </label>
            ))}
          </div>
        </fieldset>

        <label className="flex items-center gap-2 text-sm text-pearl">
          <input
            type="checkbox"
            checked={crest}
            onChange={(e) => setCrest(e.target.checked)}
            aria-label="Embed ILWIR shield crest in QR center"
            data-testid="qr-crest-toggle"
          />
          Embed ILWIR crest in center (white backing · scan-safe with EC-H)
        </label>

        <div>
          <label
            htmlFor="jersey-qr-url"
            className="block text-xs uppercase tracking-[0.18em] text-mist mb-1"
          >
            Destination
          </label>
          <input
            id="jersey-qr-url"
            type="text"
            value={variant.url}
            readOnly
            aria-readonly="true"
            className="w-full rounded-lg border border-border bg-background/40 px-3 py-2 text-sm text-pearl/80"
          />
        </div>

        <fieldset>
          <legend className="block text-xs uppercase tracking-[0.18em] text-mist mb-2">
            Error Correction Level
          </legend>
          <div role="radiogroup" aria-label="Error correction level" className="flex gap-4">
            {(["L", "M", "Q", "H"] as EcLevel[]).map((l) => (
              <label key={l} className="flex items-center gap-1.5 text-sm text-pearl">
                <input
                  type="radio"
                  name="ecLevel"
                  value={l}
                  checked={ecLevel === l}
                  onChange={() => setEcLevel(l)}
                  aria-label={`Error correction level ${l}`}
                />
                {l}
              </label>
            ))}
          </div>
          <p className="mt-1 text-xs text-mist">
            Level H required for sublimation jersey printing & crest overlay
          </p>
        </fieldset>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label
              htmlFor="jersey-qr-fg"
              className="block text-xs uppercase tracking-[0.18em] text-mist mb-1"
            >
              Foreground
            </label>
            <div className="flex gap-2">
              <input
                id="jersey-qr-fg"
                type="color"
                value={fgColor}
                onChange={(e) => setFgColor(e.target.value)}
                aria-label="Foreground color picker"
                className="h-9 w-12 cursor-pointer rounded border border-border bg-transparent"
              />
              <input
                type="text"
                value={fgColor}
                onChange={(e) => setFgColor(e.target.value)}
                aria-label="Foreground color hex value"
                className="flex-1 rounded-lg border border-border bg-background/40 px-2 text-sm text-pearl"
              />
            </div>
          </div>
          <div>
            <label
              htmlFor="jersey-qr-bg"
              className="block text-xs uppercase tracking-[0.18em] text-mist mb-1"
            >
              Background
            </label>
            <div className="flex gap-2">
              <input
                id="jersey-qr-bg"
                type="color"
                value={bgColor}
                onChange={(e) => setBgColor(e.target.value)}
                aria-label="Background color picker"
                className="h-9 w-12 cursor-pointer rounded border border-border bg-transparent"
              />
              <input
                type="text"
                value={bgColor}
                onChange={(e) => setBgColor(e.target.value)}
                aria-label="Background color hex value"
                className="flex-1 rounded-lg border border-border bg-background/40 px-2 text-sm text-pearl"
              />
            </div>
          </div>
        </div>

        <fieldset>
          <legend className="block text-xs uppercase tracking-[0.18em] text-mist mb-2">Size</legend>
          <div role="radiogroup" aria-label="QR pixel size" className="flex gap-4">
            {([256, 512, 1024] as QrSize[]).map((s) => (
              <label key={s} className="flex items-center gap-1.5 text-sm text-pearl">
                <input
                  type="radio"
                  name="qrSize"
                  value={s}
                  checked={size === s}
                  onChange={() => setSize(s)}
                  aria-label={`Download size ${s} pixels`}
                />
                {s}px
              </label>
            ))}
          </div>
        </fieldset>

        <div className="rounded-lg border border-border/60 bg-background/20 p-2.5">
          <p className="text-[11px] leading-relaxed text-mist">
            Placement: Lower back center · Size: 2.5cm × 2.5cm · Method: Sublimation print only ·
            Error correction: H (recommended) · Quiet zone: 4 modules minimum
          </p>
        </div>

        <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
          <Button id="download-png-btn" onClick={downloadPng}>
            Download PNG
          </Button>
          <Button id="download-svg-btn" variant="outline" onClick={downloadSvg}>
            Download SVG
          </Button>
          <Button
            id="test-link-btn"
            variant="outline"
            onClick={() => window.open(variant.url, "_blank")}
          >
            Test Scan
          </Button>
          <Button
            id="download-print-sheet-btn"
            variant="outline"
            onClick={downloadPrintSheet}
            data-testid="qr-print-sheet"
          >
            Print Sheet
          </Button>
        </div>
      </div>
    </div>
  );
}

// Keep JERSEY_URL referenced for older imports/snapshots.
export const __JERSEY_URL__ = JERSEY_URL;
