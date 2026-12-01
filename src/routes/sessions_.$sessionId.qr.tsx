/**
 * R164 / R165 — Branded ILWIR Sports QR Studio Page (`/sessions/$sessionId/qr`).
 *
 * Uses TanStack flat-sibling pathless escape (`sessions_.$sessionId.qr.tsx`) so it
 * renders as a dedicated top-level route rather than nesting under `sessions.$sessionId.tsx`.
 */
import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import QRCode from "qrcode";
import { ArrowLeft, Copy, Download, Check } from "lucide-react";
import { getSessionDetail } from "@/lib/sessions.functions";
import { buildShortInviteUrl, buildJoinUrl, buildInviteUrl } from "@/lib/routes";
import { toast } from "sonner";

export const Route = createFileRoute("/sessions_/$sessionId/qr")({
  validateSearch: (search: Record<string, unknown>) => ({
    u: typeof search.u === "string" && search.u.startsWith("https://ilwirsports.app/") ? search.u : undefined,
    token: typeof search.token === "string" && search.token.trim().length > 0 ? search.token.trim() : undefined,
  }),
  head: () => ({
    meta: [{ title: "Session QR Card · ILWIR Sports" }, { name: "robots", content: "noindex,nofollow" }],
  }),
  component: SessionBrandedQrStudio,
});

const FIVE_PILLARS = "IMAN · LEADERSHIP · WORKRATE · IKHLAS · RESPECT";

function SessionBrandedQrStudio() {
  const { sessionId } = Route.useParams();
  const { u: searchUrl, token: searchToken } = Route.useSearch();
  const detailFn = useServerFn(getSessionDetail);
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const cardCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const { data: session, isLoading } = useQuery({
    queryKey: ["session-qr-studio", sessionId],
    queryFn: () => detailFn({ data: { id: sessionId } }),
  });

  const s = (session as any)?.session ?? (session as any);
  const title: string = s?.title ?? "ILWIR Sports Session";
  const slug: string = s?.slug ?? title;
  const isPublic = !s?.visibility || s.visibility === "public";
  const shareUrl = searchUrl
    ? searchUrl
    : searchToken
      ? isPublic && s?.slug
        ? buildShortInviteUrl(slug, searchToken)
        : buildInviteUrl(searchToken)
      : s?.slug && isPublic
        ? buildJoinUrl(s.slug)
        : `https://ilwirsports.app/sessions/${sessionId}`;

  useEffect(() => {
    let active = true;
    QRCode.toDataURL(shareUrl, {
      width: 512,
      margin: 3,
      color: { dark: "#050707", light: "#FFFFFF" },
      errorCorrectionLevel: "H",
    })
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {
        if (active) setQrDataUrl(null);
      });
    return () => {
      active = false;
    };
  }, [shareUrl]);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      toast.success("Invite link copied");
      setTimeout(() => setCopied(false), 1800);
    } catch {
      toast.error("Could not copy link");
    }
  };

  const handleDownloadPng = async () => {
    if (!qrDataUrl) return;
    const canvas = cardCanvasRef.current ?? document.createElement("canvas");
    canvas.width = 1080;
    canvas.height = 1440;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const grad = ctx.createLinearGradient(0, 0, 1080, 1440);
    grad.addColorStop(0, "#05090B");
    grad.addColorStop(0.55, "#0B1615");
    grad.addColorStop(1, "#05090B");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 1080, 1440);

    ctx.strokeStyle = "rgba(212, 175, 55, 0.45)";
    ctx.lineWidth = 4;
    ctx.strokeRect(48, 48, 984, 1344);

    ctx.textAlign = "center";
    ctx.fillStyle = "#D4AF37";
    ctx.font = "700 32px system-ui, -apple-system, sans-serif";
    ctx.fillText("ILWIR SPORTS", 540, 140);

    ctx.fillStyle = "rgba(240, 217, 138, 0.85)";
    ctx.font = "600 18px system-ui, -apple-system, sans-serif";
    ctx.fillText(FIVE_PILLARS, 540, 185);

    ctx.fillStyle = "#F8FAFC";
    ctx.font = "800 44px system-ui, -apple-system, sans-serif";
    ctx.fillText(title.slice(0, 38), 540, 290);

    if (s?.venue_name) {
      ctx.fillStyle = "#94A3B8";
      ctx.font = "500 24px system-ui, -apple-system, sans-serif";
      ctx.fillText(String(s.venue_name).slice(0, 48), 540, 340);
    }

    const qrImg = new Image();
    qrImg.src = qrDataUrl;
    await new Promise<void>((resolve) => {
      qrImg.onload = () => resolve();
      qrImg.onerror = () => resolve();
    });
    ctx.fillStyle = "#FFFFFF";
    ctx.fillRect(260, 420, 560, 560);
    ctx.drawImage(qrImg, 284, 444, 512, 512);

    ctx.fillStyle = "#E5C158";
    ctx.font = "700 26px system-ui, -apple-system, sans-serif";
    ctx.fillText(shareUrl.replace(/^https?:\/\//, ""), 540, 1080);

    ctx.fillStyle = "#94A3B8";
    ctx.font = "500 20px system-ui, -apple-system, sans-serif";
    ctx.fillText("Scan to join the squad · No Ego. Just ILWIR.", 540, 1140);

    const a = document.createElement("a");
    a.href = canvas.toDataURL("image/png");
    a.download = `ilwir-qr-${sessionId.slice(0, 8)}.png`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    toast.success("Branded QR card downloaded");
  };

  return (
    <div className="min-h-dvh bg-background px-4 py-6 text-foreground">
      <div className="mx-auto max-w-md">
        <Link
          to="/sessions/$sessionId"
          params={{ sessionId }}
          className="inline-flex min-h-[44px] items-center gap-2 text-xs font-semibold uppercase tracking-[0.18em] text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="h-4 w-4" /> Back to session
        </Link>

        <div
          data-testid="branded-qr-card"
          className="mt-4 overflow-hidden rounded-3xl border border-gold/40 bg-gradient-to-b from-[#070B0E] via-[#0B1615] to-[#070B0E] p-6 text-center shadow-2xl"
        >
          <p className="font-display text-sm font-black tracking-[0.28em] text-gold">
            ILWIR SPORTS
          </p>
          <p className="mt-1 text-[9px] font-semibold uppercase tracking-[0.22em] text-gold/80">
            {FIVE_PILLARS}
          </p>

          <h1 className="mt-4 font-display text-xl font-bold text-white">
            {isLoading ? "Loading session…" : title}
          </h1>
          {s?.venue_name ? (
            <p className="mt-1 text-xs text-slate-300">{s.venue_name}</p>
          ) : null}

          <div
            data-testid="invite-qr-frame"
            className="mx-auto mt-6 inline-block rounded-2xl bg-white p-4 shadow-lg ring-2 ring-gold/40"
          >
            {qrDataUrl ? (
              <img
                src={qrDataUrl}
                alt={`QR code for ${title}`}
                className="h-56 w-56 object-contain"
              />
            ) : (
              <div className="grid h-56 w-56 place-items-center text-xs text-slate-500">
                Generating QR…
              </div>
            )}
          </div>

          <p
            data-testid="branded-qr-short-url"
            className="mt-5 break-all text-xs font-bold tracking-wide text-[#E5C158]"
          >
            {shareUrl.replace(/^https?:\/\//, "")}
          </p>
          <p className="mt-1 text-[11px] text-slate-400">
            Scan to join · No Ego. Just ILWIR.
          </p>

          <div className="mt-6 grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-full border border-gold/40 bg-gold/10 px-4 text-xs font-bold uppercase tracking-wider text-gold hover:bg-gold/20"
            >
              {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
              {copied ? "Copied" : "Copy link"}
            </button>
            <button
              type="button"
              onClick={handleDownloadPng}
              disabled={!qrDataUrl}
              data-testid="download-branded-qr-btn"
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-full bg-gold px-4 text-xs font-bold uppercase tracking-wider text-black hover:bg-gold/90 disabled:opacity-50"
            >
              <Download className="h-4 w-4" />
              Download PNG
            </button>
          </div>
        </div>
        <canvas ref={cardCanvasRef} className="hidden" aria-hidden />
      </div>
    </div>
  );
}
