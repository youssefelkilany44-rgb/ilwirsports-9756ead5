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
    <div className="mt-6 rounded-2xl border border-border bg-card p-4 space-y-4">
      <div>
        <h2 className="font-display text-xl font-bold text-pearl">Jersey QR Code</h2>
        <p className="mt-1 text-sm text-mist">
          Print-ready QR code for the back of the kit. URL is locked to ilwirsports.app/play.
        </p>
      </div>

      <div>
        <label htmlFor="jersey-qr-url" className="block text-xs uppercase tracking-[0.18em] text-mist mb-1">
          URL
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

      <div className="rounded-xl bg-background/30 p-3">
        <canvas
          ref={canvasRef}
          width={200}
          height={200}
          role="img"
          aria-label="Jersey QR code preview pointing to ilwirsports.app/play"
          data-testid="jersey-qr-canvas"
          style={{
            borderRadius: 8,
            border: "1px solid rgba(255,255,255,0.15)",
            background: "#fff",
            display: "block",
            margin: "0 auto",
          }}
        >
          Jersey QR code preview for ilwirsports.app/play
        </canvas>
        {qrError && (
          <p
            role="alert"
            aria-live="polite"
            data-testid="jersey-qr-error"
            className="mt-2 rounded-md border border-amber-400/40 bg-amber-500/10 px-3 py-2 text-xs text-amber-100"
          >
            ⚠️ {qrError}
          </p>
        )}
      </div>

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
  );
}
