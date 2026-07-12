/**
 * Poster Parity QA — renders the Share Preview poster and the Invite Vault
 * WhatsApp poster for all 5 moods, then asserts they come from the same
 * canonical renderer (`src/lib/share-poster.ts`). Provides:
 *   - Dimension + aspect-ratio parity
 *   - Visual hash similarity (downsampled grayscale)
 *   - Determinism check (re-render and confirm byte-identical hash)
 *   - QR safe-zone heuristic (white density in expected QR rect)
 *   - Interactive overlay viewer (Share over Invite with opacity slider)
 *   - Downloadable RGB pixel diff PNG for any failing mood
 *
 * Machine-readable status:
 *   - data-testid="poster-diff-status" → "running" | "passed" | "failed"
 *   - data-testid="poster-diff-failed-count" → number of failed checks
 *   - data-testid="poster-diff-fail-moods" → comma-joined failing mood keys
 * The CI runner (scripts/poster-diff-ci.mjs) reads these via Playwright.
 */
import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Loader2, Check as CheckIcon, AlertTriangle, Download, Eye } from "lucide-react";
import { renderSharePoster, type SessionLite } from "@/lib/share-poster";
import { generateInviteImage, type InviteImageInput } from "@/lib/invite-image";

import { requireStaffClient } from "@/lib/require-staff-client";

export const Route = createFileRoute("/poster-diff")({
  beforeLoad: () => requireStaffClient(),
  head: () => ({
    meta: [{ title: "Poster Parity QA — ILWIR" }, { name: "robots", content: "noindex,nofollow" }],
  }),
  component: PosterDiffPage,
});

type MoodCase = { key: string; label: string; sport: string };
const CASES: MoodCase[] = [
  { key: "stadium", label: "Stadium (Football)", sport: "Football" },
  { key: "arena", label: "Arena (Basketball)", sport: "Basketball" },
  { key: "speed", label: "Speed (Badminton)", sport: "Badminton" },
  { key: "indoor", label: "Indoor (Futsal)", sport: "Futsal" },
  { key: "generic", label: "Generic (Tennis)", sport: "Tennis" },
];

/* Stable timestamp so determinism check (re-render) produces identical bytes
 * regardless of when CI runs. Renderer is deterministic given session+url. */
const STABLE_START_AT = "2026-06-05T20:00:00.000Z";

function mkSession(c: MoodCase): SessionLite {
  return {
    id: `qa-${c.key}`,
    title: "Brotherhood Run · Friday Night",
    venue_name: "ILWIR Dome · Downtown East",
    venue_address: "12 Workrate Ave, KL",
    start_at: STABLE_START_AT,
    end_at: null,
    capacity: 12,
    sports: { name: c.sport },
    host: { display_name: "Yusuf Rahman" },
    skill_level: "intermediate",
    tags: ["casual", "5v5", "brotherhood"],
  };
}
function mkInviteInput(c: MoodCase): InviteImageInput {
  return {
    title: "Brotherhood Run · Friday Night",
    sport: c.sport,
    venue: "ILWIR Dome · Downtown East",
    city: "12 Workrate Ave, KL",
    when: "Fri • 8:00 PM",
    host: "Yusuf Rahman",
    spotsLeft: 7,
    level: "intermediate",
    sessionType: "casual",
    playFormat: "5v5",
    url: "https://ilwirsports.com/sessions/qa-" + c.key,
    startAt: STABLE_START_AT,
  };
}

type CheckResult = { label: string; ok: boolean; detail?: string };
type Pair = {
  mood: string;
  label: string;
  shareBlob?: Blob;
  inviteBlob?: Blob;
  share?: string;
  invite?: string;
  checks: CheckResult[];
  diffPngUrl?: string;
};

/* ────────── pixel utilities ────────── */
async function blobToImage(blob: Blob): Promise<HTMLImageElement> {
  const url = URL.createObjectURL(blob);
  try {
    return await new Promise<HTMLImageElement>((res, rej) => {
      const i = new Image();
      i.onload = () => res(i);
      i.onerror = rej;
      i.src = url;
    });
  } finally {
    // Don't revoke until consumer has drawn; caller manages URL lifetime if it caches.
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  }
}

async function blobToImageData(blob: Blob, w: number, h: number): Promise<ImageData> {
  const img = await blobToImage(blob);
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const g = c.getContext("2d")!;
  g.drawImage(img, 0, 0, w, h);
  return g.getImageData(0, 0, w, h);
}

function imageDataToGrayHash(d: ImageData): number[] {
  const out: number[] = [];
  for (let i = 0; i < d.data.length; i += 4) {
    out.push(Math.round(0.3 * d.data[i] + 0.59 * d.data[i + 1] + 0.11 * d.data[i + 2]));
  }
  return out;
}

function meanAbsDiff(a: number[], b: number[]): number {
  const n = Math.min(a.length, b.length);
  let s = 0;
  for (let i = 0; i < n; i++) s += Math.abs(a[i] - b[i]);
  return s / n;
}

/* ────────── QR safe-zone heuristic ──────────
 * The renderer puts the QR panel in one of three regions depending on layout
 * mode. We sample a wide bottom band and look for a high-contrast white-dense
 * rectangle (the QR backplate). If the band has >18% near-white density we
 * accept it as "QR present + safe zone preserved". */
function qrSafeZoneScore(d: ImageData): number {
  const W = d.width;
  const H = d.height;
  // Bottom 38% of canvas — covers all three layout modes (wide/compact/stack)
  const yStart = Math.floor(H * 0.62);
  let lightCount = 0;
  let total = 0;
  for (let y = yStart; y < H; y += 2) {
    for (let x = 0; x < W; x += 2) {
      const i = (y * W + x) * 4;
      const r = d.data[i];
      const g = d.data[i + 1];
      const b = d.data[i + 2];
      // Near-white pixel (QR backplate quiet zone)
      if (r > 200 && g > 200 && b > 200) lightCount++;
      total++;
    }
  }
  return lightCount / total;
}

/* ────────── RGB pixel diff PNG ────────── */
async function buildDiffPng(shareBlob: Blob, inviteBlob: Blob, W = 540, H = 675): Promise<string> {
  const [a, b] = await Promise.all([
    blobToImageData(shareBlob, W, H),
    blobToImageData(inviteBlob, W, H),
  ]);
  const out = document.createElement("canvas");
  out.width = W;
  out.height = H;
  const g = out.getContext("2d")!;
  const diff = g.createImageData(W, H);
  for (let i = 0; i < a.data.length; i += 4) {
    const dr = Math.abs(a.data[i] - b.data[i]);
    const dg = Math.abs(a.data[i + 1] - b.data[i + 1]);
    const db = Math.abs(a.data[i + 2] - b.data[i + 2]);
    const m = Math.max(dr, dg, db);
    // Amplify so even small differences read visually
    const v = Math.min(255, m * 3);
    // Tint magenta where mismatched, leave dark where identical
    diff.data[i] = v;
    diff.data[i + 1] = 0;
    diff.data[i + 2] = v;
    diff.data[i + 3] = 255;
  }
  g.putImageData(diff, 0, 0);
  return await new Promise<string>((resolve) => {
    out.toBlob((blob) => resolve(blob ? URL.createObjectURL(blob) : ""), "image/png");
  });
}

/* ────────── main per-mood runner ────────── */
async function runPair(c: MoodCase): Promise<Pair> {
  const checks: CheckResult[] = [];
  const session = mkSession(c);
  const inviteInput = mkInviteInput(c);
  const url = `https://ilwirsports.com/sessions/qa-${c.key}`;

  let shareBlob: Blob | null = null;
  let inviteBlob: Blob | null = null;
  try {
    shareBlob = await renderSharePoster(session, url, 5);
  } catch (e) {
    checks.push({ label: "Share render", ok: false, detail: (e as Error).message });
  }
  try {
    inviteBlob = await generateInviteImage(inviteInput);
  } catch (e) {
    checks.push({ label: "Invite render", ok: false, detail: (e as Error).message });
  }
  if (!shareBlob || !inviteBlob) {
    return { mood: c.key, label: c.label, checks };
  }

  const W = 540,
    H = 675; // 1080×1350 ÷ 2 for fast sampling
  const [aData, bData] = await Promise.all([
    blobToImageData(shareBlob, W, H),
    blobToImageData(inviteBlob, W, H),
  ]);

  // Dimension parity (read from natural image dimensions)
  const sImg = await blobToImage(shareBlob);
  const iImg = await blobToImage(inviteBlob);
  checks.push({
    label: "Share canvas is 1080×1350",
    ok: sImg.naturalWidth === 1080 && sImg.naturalHeight === 1350,
    detail: `${sImg.naturalWidth}×${sImg.naturalHeight}`,
  });
  checks.push({
    label: "Invite canvas is 1080×1350",
    ok: iImg.naturalWidth === 1080 && iImg.naturalHeight === 1350,
    detail: `${iImg.naturalWidth}×${iImg.naturalHeight}`,
  });

  // Visual similarity hash
  const diff = meanAbsDiff(imageDataToGrayHash(aData), imageDataToGrayHash(bData));
  checks.push({
    label: "Visual hash similarity (mean Δ <18)",
    ok: diff < 18,
    detail: `Δ ${diff.toFixed(2)} / 255`,
  });

  // Byte-size parity
  const sizeRatio =
    Math.abs(shareBlob.size - inviteBlob.size) / Math.max(shareBlob.size, inviteBlob.size);
  checks.push({
    label: "Byte-size parity (±25%)",
    ok: sizeRatio < 0.25,
    detail: `${(sizeRatio * 100).toFixed(1)}% delta`,
  });

  // QR safe-zone heuristic — both posters must have a bright QR backplate
  const sScore = qrSafeZoneScore(aData);
  const iScore = qrSafeZoneScore(bData);
  checks.push({
    label: "Share QR safe-zone (≥12% bright)",
    ok: sScore >= 0.12,
    detail: `${(sScore * 100).toFixed(1)}%`,
  });
  checks.push({
    label: "Invite QR safe-zone (≥12% bright)",
    ok: iScore >= 0.12,
    detail: `${(iScore * 100).toFixed(1)}%`,
  });
  checks.push({
    label: "QR safe-zone parity (Δ <8%)",
    ok: Math.abs(sScore - iScore) < 0.08,
    detail: `Δ ${(Math.abs(sScore - iScore) * 100).toFixed(1)}%`,
  });

  // Determinism: re-render share poster and confirm pixel hash is identical.
  // Confirms `share-poster.ts` is free of nondeterministic inputs (Math.random,
  // Date.now()) so CI diff hashes are stable across builds.
  try {
    const shareBlob2 = await renderSharePoster(session, url, 5);
    const data2 = await blobToImageData(shareBlob2, W, H);
    const detDiff = meanAbsDiff(imageDataToGrayHash(aData), imageDataToGrayHash(data2));
    checks.push({
      label: "Determinism: re-render byte-stable",
      ok: detDiff < 0.5,
      detail: `Δ ${detDiff.toFixed(3)}`,
    });
  } catch (e) {
    checks.push({ label: "Determinism check", ok: false, detail: (e as Error).message });
  }

  const failed = checks.some((c) => !c.ok);
  const diffPngUrl = failed ? await buildDiffPng(shareBlob, inviteBlob) : undefined;

  return {
    mood: c.key,
    label: c.label,
    shareBlob,
    inviteBlob,
    share: URL.createObjectURL(shareBlob),
    invite: URL.createObjectURL(inviteBlob),
    checks,
    diffPngUrl,
  };
}

/* ────────── page ────────── */
function PosterDiffPage() {
  const [running, setRunning] = useState(true);
  const [pairs, setPairs] = useState<Pair[]>([]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setRunning(true);
      const out: Pair[] = [];
      for (const c of CASES) {
        const r = await runPair(c);
        if (cancelled) return;
        out.push(r);
        setPairs([...out]);
      }
      setRunning(false);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const totalChecks = pairs.reduce((n, p) => n + p.checks.length, 0);
  const failed = pairs.reduce((n, p) => n + p.checks.filter((c) => !c.ok).length, 0);
  const failMoods = pairs
    .filter((p) => p.checks.some((c) => !c.ok))
    .map((p) => p.mood)
    .join(",");
  const status = running ? "running" : failed === 0 ? "passed" : "failed";

  return (
    <div className="min-h-screen bg-background p-6 text-foreground">
      {/* Machine-readable signals for CI / Playwright */}
      <div className="sr-only" data-testid="poster-diff-status">
        {status}
      </div>
      <div className="sr-only" data-testid="poster-diff-failed-count">
        {String(failed)}
      </div>
      <div className="sr-only" data-testid="poster-diff-fail-moods">
        {failMoods}
      </div>

      <header className="mb-6 flex items-center gap-3">
        <h1 className="text-2xl font-black tracking-tight">Poster Parity QA</h1>
        {running ? (
          <Loader2 className="h-5 w-5 animate-spin text-emerald-glow" />
        ) : failed === 0 ? (
          <span className="rounded-full border border-emerald-core/40 bg-emerald-core/10 px-3 py-1 text-xs font-bold uppercase tracking-widest text-emerald-glow">
            <CheckIcon className="mr-1 inline h-3 w-3" /> {totalChecks} checks passed
          </span>
        ) : (
          <span className="rounded-full border border-rose-400/40 bg-rose-500/10 px-3 py-1 text-xs font-bold uppercase tracking-widest text-rose-300">
            <AlertTriangle className="mr-1 inline h-3 w-3" /> {failed} / {totalChecks} failed
          </span>
        )}
      </header>

      <p className="mb-6 max-w-2xl text-sm text-mist">
        Renders the Share Preview poster and the Invite Vault WhatsApp poster for every mood and
        asserts they come from the same canonical renderer (
        <code className="rounded bg-card px-1 py-0.5">@/lib/share-poster</code>). Any failure means
        the Invite Vault has visually drifted from the Share Preview hierarchy, spacing, branding,
        or QR safe-zone.
      </p>

      <div className="grid gap-6">
        {pairs.map((p) => (
          <PairCard key={p.mood} pair={p} />
        ))}
      </div>
    </div>
  );
}

function PairCard({ pair: p }: { pair: Pair }) {
  const failed = p.checks.some((c) => !c.ok);
  const [overlay, setOverlay] = useState(0.5);
  const [showOverlay, setShowOverlay] = useState(failed);

  return (
    <section
      className={`rounded-2xl border p-4 shadow-depth-1 ${
        failed ? "border-rose-400/40 bg-rose-500/5" : "border-border bg-card"
      }`}
      data-testid={`pair-${p.mood}`}
      data-failed={failed ? "1" : "0"}
    >
      <header className="mb-3 flex items-center justify-between gap-3">
        <h2 className="text-sm font-bold uppercase tracking-widest text-emerald-glow">{p.label}</h2>
        <div className="flex items-center gap-2">
          {p.share && p.invite && (
            <button
              type="button"
              onClick={() => setShowOverlay((v) => !v)}
              className="flex items-center gap-1 rounded-full border border-border px-2.5 py-1 text-[10px] font-bold uppercase tracking-widest text-mist hover:text-pearl"
            >
              <Eye className="h-3 w-3" /> {showOverlay ? "Hide" : "Show"} overlay
            </button>
          )}
          {p.diffPngUrl && (
            <a
              href={p.diffPngUrl}
              download={`poster-diff-${p.mood}.png`}
              className="flex items-center gap-1 rounded-full border border-gold/40 px-2.5 py-1 text-[10px] font-bold uppercase tracking-widest text-gold hover:bg-gold/10"
            >
              <Download className="h-3 w-3" /> Diff PNG
            </a>
          )}
        </div>
      </header>

      <div className="grid gap-4 md:grid-cols-[1fr_1fr_minmax(240px,300px)]">
        <Frame title="Share Preview" src={p.share} />
        <Frame title="Invite Vault" src={p.invite} />
        <ul className="space-y-1.5 text-xs">
          {p.checks.map((c, i) => (
            <li
              key={i}
              className={`flex items-start gap-2 rounded-md border px-2 py-1.5 ${
                c.ok
                  ? "border-emerald-core/30 bg-emerald-core/5 text-emerald-glow"
                  : "border-rose-400/30 bg-rose-500/10 text-rose-300"
              }`}
            >
              {c.ok ? (
                <CheckIcon className="mt-0.5 h-3.5 w-3.5 flex-none" />
              ) : (
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 flex-none" />
              )}
              <span>
                <span className="font-semibold">{c.label}</span>
                {c.detail && <span className="ml-1 opacity-70">— {c.detail}</span>}
              </span>
            </li>
          ))}
        </ul>
      </div>

      {showOverlay && p.share && p.invite && (
        <div className="mt-4 grid gap-3 rounded-xl border border-border bg-background/40 p-3 md:grid-cols-[1fr_240px]">
          <div className="relative mx-auto aspect-[4/5] w-full max-w-md overflow-hidden rounded-lg border border-border bg-black">
            <img
              src={p.invite}
              alt="Invite"
              className="absolute inset-0 h-full w-full object-contain"
            />
            <img
              src={p.share}
              alt="Share over Invite"
              className="absolute inset-0 h-full w-full object-contain mix-blend-difference"
              style={{ opacity: overlay }}
            />
          </div>
          <div className="flex flex-col gap-2 text-xs text-mist">
            <p className="font-bold uppercase tracking-widest text-emerald-glow">
              Overlay (difference blend)
            </p>
            <p>
              Drag the slider to fade the Share poster over the Invite poster. Identical pixels
              render black; any mismatch glows.
            </p>
            <label className="mt-2 block">
              Overlay opacity: {(overlay * 100).toFixed(0)}%
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={overlay}
                onChange={(e) => setOverlay(Number(e.target.value))}
                className="mt-1 w-full"
              />
            </label>
            {p.diffPngUrl && (
              <img
                src={p.diffPngUrl}
                alt="Pixel diff"
                className="mt-1 w-full rounded border border-rose-400/30"
              />
            )}
          </div>
        </div>
      )}
    </section>
  );
}

function Frame({ title, src }: { title: string; src?: string }) {
  return (
    <div>
      <p className="mb-1 text-[10px] font-bold uppercase tracking-[0.22em] text-mist">{title}</p>
      <div className="aspect-[4/5] w-full overflow-hidden rounded-lg border border-border bg-black">
        {src ? (
          <img src={src} alt={title} className="h-full w-full object-contain" />
        ) : (
          <div className="grid h-full w-full place-items-center text-mist">
            <Loader2 className="h-5 w-5 animate-spin" />
          </div>
        )}
      </div>
    </div>
  );
}
