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
  { key: "jersey", label: "Jersey QR", url: "https://ilwirsports.app/play", scanCta: "Scan to Join ILWIR" },
  { key: "event", label: "Event QR", url: "https://ilwirsports.app/events", scanCta: "Scan to Enter" },
  { key: "club", label: "Club QR", url: "https://ilwirsports.app/clubs", scanCta: "Scan to Join Club" },
  { key: "invite", label: "Invite QR", url: "https://ilwirsports.app/invite", scanCta: "Scan to Join Session" },
  { key: "store", label: "Store QR", url: "https://ilwirsports.app/store", scanCta: "Scan to Visit Store" },
];
// Back-compat for tests/snapshots that reference the original constant.
const JERSEY_URL = QR_VARIANTS[0].url;

const SHIELD_PATH =
  "M50 4 L94 18 V58 C94 84 74 100 50 106 C26 100 6 84 6 58 V18 Z";

/** Overlay a centered shield crest on a freshly-rendered canvas. EC=H tolerates ~30% damage; we keep the patch ~18% of canvas. */
function drawCrestOverlay(canvas: HTMLCanvasElement) {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const w = canvas.width;
  const patch = Math.round(w * 0.18);
  const x = (w - patch) / 2;
  const y = (w - patch) / 2;
  // White backing plate with rounded corners
  const r = Math.round(patch * 0.18);
  ctx.fillStyle = "#ffffff";
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + patch, y, x + patch, y + patch, r);
  ctx.arcTo(x + patch, y + patch, x, y + patch, r);
  ctx.arcTo(x, y + patch, x, y, r);
  ctx.arcTo(x, y, x + patch, y, r);
  ctx.closePath();
  ctx.fill();
  // Shield silhouette
  const inner = Math.round(patch * 0.72);
  const sx = (w - inner) / 2;
  const sy = (w - inner * 1.1) / 2;
  const path = new Path2D(SHIELD_PATH);
  ctx.save();
  ctx.translate(sx, sy);
  ctx.scale(inner / 100, (inner * 1.1) / 110);
  ctx.fillStyle = "#0b3b2e";
  ctx.fill(path);
  ctx.restore();
}

function injectCrestIntoSvg(svg: string, sizePx: number): string {
  const patch = Math.round(sizePx * 0.18);
  const x = (sizePx - patch) / 2;
  const inner = Math.round(patch * 0.72);
  const sx = (sizePx - inner) / 2;
  const sy = (sizePx - inner * 1.1) / 2;
  const overlay =
    `<rect x="${x}" y="${x}" width="${patch}" height="${patch}" rx="${Math.round(
      patch * 0.18,
    )}" fill="#ffffff"/>` +
    `<g transform="translate(${sx} ${sy}) scale(${inner / 100} ${(inner * 1.1) / 110})">` +
    `<path d="${SHIELD_PATH}" fill="#0b3b2e"/></g>`;
  return svg.replace(/<\/svg>/i, `${overlay}</svg>`);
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
    import("qrcode")
      .then((QRCode) => {
        if (cancelled || !canvasRef.current) return;
        return QRCode.toCanvas(canvasRef.current, variant.url, {
          errorCorrectionLevel: ecLevel,
          width: 220,
          margin: 2,
          color: { dark: fgColor, light: bgColor },
        }).then(() => {
          if (cancelled || !canvasRef.current) return;
          if (crest) drawCrestOverlay(canvasRef.current);
        });
      })
      .catch((err) => {
        if (cancelled) return;
        setQrError("Failed to render QR preview. Check colors are valid hex.");
        // eslint-disable-next-line no-console
        console.warn("[jersey-qr] preview render failed", err);
      });
    return () => {
      cancelled = true;
    };
  }, [ecLevel, fgColor, bgColor, variant.url, crest]);

  const renderToCanvas = async (target: HTMLCanvasElement, px: number) => {
    const QRCode = await import("qrcode");
    target.width = px;
    target.height = px;
    await QRCode.toCanvas(target, variant.url, {
      errorCorrectionLevel: ecLevel,
      width: px,
      margin: 2,
      color: { dark: fgColor, light: bgColor },
    });
    if (crest) drawCrestOverlay(target);
  };

  const downloadPng = () => {
    const off = document.createElement("canvas");
    renderToCanvas(off, size)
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
        // eslint-disable-next-line no-console
        console.warn("[jersey-qr] PNG export failed", err);
      });
  };

  const downloadSvg = () => {
    import("qrcode")
      .then((QRCode) =>
        QRCode.toString(variant.url, {
          errorCorrectionLevel: ecLevel,
          type: "svg",
          margin: 2,
          color: { dark: fgColor, light: bgColor },
        }),
      )
      .then((svgStr) => {
        let sized = svgStr.replace(/<svg\b([^>]*)>/, (_m, attrs) => {
          const stripped = String(attrs)
            .replace(/\swidth="[^"]*"/i, "")
            .replace(/\sheight="[^"]*"/i, "");
          return `<svg${stripped} width="${size}" height="${size}">`;
        });
        if (crest) sized = injectCrestIntoSvg(sized, size);
        const blob = new Blob([sized], { type: "image/svg+xml" });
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
        // eslint-disable-next-line no-console
        console.warn("[jersey-qr] SVG export failed", err);
      });
  };

  const downloadPrintSheet = async () => {
    try {
      const QRCode = await import("qrcode");
      const tiles = await Promise.all(
        QR_VARIANTS.map(async (v) => {
          const svg = await QRCode.toString(v.url, {
            errorCorrectionLevel: "H",
            type: "svg",
            margin: 2,
            color: { dark: "#000000", light: "#FFFFFF" },
          });
          const sized = svg.replace(/<svg\b([^>]*)>/, (_m, attrs) => {
            const stripped = String(attrs)
              .replace(/\swidth="[^"]*"/i, "")
              .replace(/\sheight="[^"]*"/i, "");
            return `<svg${stripped} width="100%" height="100%">`;
          });
          return { v, svg: crest ? injectCrestIntoSvg(sized, 512) : sized };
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
      // eslint-disable-next-line no-console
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
            style={{ background: "radial-gradient(closest-side, rgba(201,168,76,0.25), transparent 70%)" }}
          />
          <div
            aria-hidden
            className="pointer-events-none absolute -bottom-28 -right-20 h-72 w-72 rounded-full"
            style={{ background: "radial-gradient(closest-side, color-mix(in oklab, var(--emerald-glow) 55%, transparent), transparent 70%)" }}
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
                  <path d="M4 26 L10 8 L22 20 L32 4 L42 20 L54 8 L60 26 Z" fill="url(#kc)" stroke="#8b6f2a" />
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
              <div className="mx-auto mt-2 h-px w-32" style={{ background: "linear-gradient(90deg, transparent, #c9a84c, transparent)" }} />
              <h2 className="mt-3 font-display text-2xl font-bold text-pearl">{variant.label} · Club Artifact</h2>
              <p className="mt-1 text-[11px] uppercase tracking-[0.3em] text-mist">{variant.scanCta}</p>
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
              <div className="mx-auto h-px w-40" style={{ background: "linear-gradient(90deg, transparent, #c9a84c, transparent)" }} />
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
          <legend className="block text-xs uppercase tracking-[0.18em] text-mist mb-2">Premium Mode</legend>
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
          <label htmlFor="jersey-qr-url" className="block text-xs uppercase tracking-[0.18em] text-mist mb-1">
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
          <p className="mt-1 text-xs text-mist">Level H required for sublimation jersey printing & crest overlay</p>
        </fieldset>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label htmlFor="jersey-qr-fg" className="block text-xs uppercase tracking-[0.18em] text-mist mb-1">Foreground</label>
            <div className="flex gap-2">
              <input id="jersey-qr-fg" type="color" value={fgColor} onChange={(e) => setFgColor(e.target.value)} aria-label="Foreground color picker" className="h-9 w-12 cursor-pointer rounded border border-border bg-transparent" />
              <input type="text" value={fgColor} onChange={(e) => setFgColor(e.target.value)} aria-label="Foreground color hex value" className="flex-1 rounded-lg border border-border bg-background/40 px-2 text-sm text-pearl" />
            </div>
          </div>
          <div>
            <label htmlFor="jersey-qr-bg" className="block text-xs uppercase tracking-[0.18em] text-mist mb-1">Background</label>
            <div className="flex gap-2">
              <input id="jersey-qr-bg" type="color" value={bgColor} onChange={(e) => setBgColor(e.target.value)} aria-label="Background color picker" className="h-9 w-12 cursor-pointer rounded border border-border bg-transparent" />
              <input type="text" value={bgColor} onChange={(e) => setBgColor(e.target.value)} aria-label="Background color hex value" className="flex-1 rounded-lg border border-border bg-background/40 px-2 text-sm text-pearl" />
            </div>
          </div>
        </div>

        <fieldset>
          <legend className="block text-xs uppercase tracking-[0.18em] text-mist mb-2">Size</legend>
          <div role="radiogroup" aria-label="QR pixel size" className="flex gap-4">
            {([256, 512, 1024] as QrSize[]).map((s) => (
              <label key={s} className="flex items-center gap-1.5 text-sm text-pearl">
                <input type="radio" name="qrSize" value={s} checked={size === s} onChange={() => setSize(s)} aria-label={`Download size ${s} pixels`} />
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
          <Button id="download-png-btn" onClick={downloadPng}>Download PNG</Button>
          <Button id="download-svg-btn" variant="outline" onClick={downloadSvg}>Download SVG</Button>
          <Button id="test-link-btn" variant="outline" onClick={() => window.open(variant.url, "_blank")}>Test Scan</Button>
          <Button id="download-print-sheet-btn" variant="outline" onClick={downloadPrintSheet} data-testid="qr-print-sheet">
            Print Sheet
          </Button>
        </div>
      </div>
    </div>
  );
}

// Keep JERSEY_URL referenced for older imports/snapshots.
export const __JERSEY_URL__ = JERSEY_URL;

