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
const JERSEY_URL = "https://ilwirsports.app/play";

function JerseyQrSection() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [ecLevel, setEcLevel] = useState<EcLevel>("H");
  const [fgColor, setFgColor] = useState("#000000");
  const [bgColor, setBgColor] = useState("#FFFFFF");
  const [size, setSize] = useState<QrSize>(512);
  const [qrError, setQrError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setQrError(null);
    import("qrcode")
      .then((QRCode) => {
        if (cancelled || !canvasRef.current) return;
        return QRCode.toCanvas(canvasRef.current, JERSEY_URL, {
          errorCorrectionLevel: ecLevel,
          width: 200,
          margin: 2,
          color: { dark: fgColor, light: bgColor },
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
  }, [ecLevel, fgColor, bgColor]);

  const downloadPng = () => {
    const off = document.createElement("canvas");
    off.width = size;
    off.height = size;
    import("qrcode")
      .then((QRCode) =>
        QRCode.toCanvas(off, JERSEY_URL, {
          errorCorrectionLevel: ecLevel,
          width: size,
          margin: 2,
          color: { dark: fgColor, light: bgColor },
        }),
      )
      .then(() => {
        off.toBlob((blob) => {
          if (!blob) {
            toast.error("PNG export failed");
            return;
          }
          const url = URL.createObjectURL(blob);
          const a = document.createElement("a");
          a.href = url;
          a.download = `ilwir-jersey-qr-${size}px.png`;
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
        QRCode.toString(JERSEY_URL, {
          errorCorrectionLevel: ecLevel,
          type: "svg",
          margin: 2,
          color: { dark: fgColor, light: bgColor },
        }),
      )
      .then((svgStr) => {
        // qrcode emits SVG with viewBox only — inject width/height so the
        // selected pixel size is reflected in the downloaded file.
        const sized = svgStr.replace(
          /<svg\b([^>]*)>/,
          (_m, attrs) => {
            const stripped = String(attrs)
              .replace(/\swidth="[^"]*"/i, "")
              .replace(/\sheight="[^"]*"/i, "");
            return `<svg${stripped} width="${size}" height="${size}">`;
          },
        );
        const blob = new Blob([sized], { type: "image/svg+xml" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `ilwir-jersey-qr-${size}px.svg`;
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

  return (
    <div className="mt-8 space-y-4">
      {/* Premium club-artifact panel */}
      <div
        className="relative overflow-hidden rounded-[28px] p-[1.5px]"
        style={{
          background:
            "linear-gradient(135deg, #c9a84c 0%, #f0d78c 22%, #8b6f2a 50%, #f0d78c 78%, #c9a84c 100%)",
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
          {/* Carbon fiber weave */}
          <div
            aria-hidden
            className="pointer-events-none absolute inset-0 opacity-[0.18] mix-blend-overlay"
            style={{
              backgroundImage:
                "repeating-linear-gradient(45deg, rgba(255,255,255,0.08) 0 1px, transparent 1px 3px), repeating-linear-gradient(-45deg, rgba(0,0,0,0.5) 0 1px, transparent 1px 3px)",
            }}
          />
          {/* Inner gold frame */}
          <div
            aria-hidden
            className="pointer-events-none absolute inset-3 rounded-[22px]"
            style={{
              border: "1px solid rgba(201,168,76,0.35)",
              boxShadow:
                "inset 0 0 0 1px rgba(255,255,255,0.04), inset 0 0 40px rgba(201,168,76,0.08)",
            }}
          />
          {/* Stadium light corner glints (static) */}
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
          {/* Shield watermark */}
          <svg
            aria-hidden
            viewBox="0 0 100 110"
            className="pointer-events-none absolute right-4 bottom-4 h-40 w-40 opacity-[0.06]"
            fill="none"
            stroke="#f0d78c"
            strokeWidth="1.2"
          >
            <path d="M50 4 L94 18 V58 C94 84 74 100 50 106 C26 100 6 84 6 58 V18 Z" />
            <path d="M50 18 L82 28 V58 C82 78 68 90 50 95 C32 90 18 78 18 58 V28 Z" />
          </svg>

          <div className="relative">
            {/* Header */}
            <div className="text-center">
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
              <h2 className="mt-3 font-display text-2xl font-bold text-pearl">Jersey QR · Club Artifact</h2>
              <p className="mt-1 text-[11px] uppercase tracking-[0.3em] text-mist">Scan to Join ILWIR</p>
            </div>

            {/* QR display */}
            <div className="relative mx-auto mt-6 w-fit">
              {/* Emerald aura */}
              <div
                aria-hidden
                className="pointer-events-none absolute -inset-6 rounded-[32px]"
                style={{
                  background:
                    "radial-gradient(closest-side, color-mix(in oklab, var(--emerald-glow) 45%, transparent), transparent 75%)",
                  filter: "blur(14px)",
                }}
              />
              {/* Gold frame around QR */}
              <div
                className="relative rounded-2xl p-[2px]"
                style={{
                  background: "linear-gradient(135deg, #f0d78c, #8b6f2a 50%, #f0d78c)",
                  boxShadow: "0 12px 30px -10px rgba(0,0,0,0.7)",
                }}
              >
                <div className="rounded-[14px] bg-white p-3">
                  <canvas
                    ref={canvasRef}
                    width={200}
                    height={200}
                    role="img"
                    aria-label="Jersey QR code preview pointing to ilwirsports.app/play"
                    data-testid="jersey-qr-canvas"
                    style={{ display: "block" }}
                  >
                    Jersey QR code preview for ilwirsports.app/play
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

            {/* Footer */}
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
        <div>
          <label htmlFor="jersey-qr-url" className="block text-xs uppercase tracking-[0.18em] text-mist mb-1">
            Destination
          </label>
          <input
            id="jersey-qr-url"
            type="text"
            value={JERSEY_URL}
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
          <p className="mt-1 text-xs text-mist">Level H required for sublimation jersey printing</p>
        </fieldset>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label htmlFor="jersey-qr-fg" className="block text-xs uppercase tracking-[0.18em] text-mist mb-1">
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
            <label htmlFor="jersey-qr-bg" className="block text-xs uppercase tracking-[0.18em] text-mist mb-1">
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

        <div className="grid grid-cols-3 gap-2">
          <Button id="download-png-btn" onClick={downloadPng}>
            Download PNG
          </Button>
          <Button id="download-svg-btn" variant="outline" onClick={downloadSvg}>
            Download SVG
          </Button>
          <Button
            id="test-link-btn"
            variant="outline"
            onClick={() => window.open(JERSEY_URL, "_blank")}
          >
            Test Link
          </Button>
        </div>
      </div>
    </div>
  );
}
