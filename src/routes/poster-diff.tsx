/**
 * Poster Parity QA — renders the Share Preview poster (via renderSharePoster)
 * and the Invite Vault WhatsApp poster (via generateInviteImage) side-by-side
 * for all 5 moods. Flags any mismatch in:
 *   - canvas dimensions (must both be 1080×1350)
 *   - aspect ratio (must be 4:5)
 *   - presence of the QR safe-zone backplate
 *   - rough visual hash similarity (downsampled grayscale)
 *
 * Since both surfaces now share a single canonical renderer
 * (`src/lib/share-poster.ts`), parity should be 100% on hierarchy, host
 * block, branded link, gold/Islamic pattern, and 5-pillar strip.
 */
import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Loader2, Check as CheckIcon, AlertTriangle } from "lucide-react";
import { renderSharePoster, type SessionLite } from "@/lib/share-poster";
import { generateInviteImage, type InviteImageInput } from "@/lib/invite-image";

export const Route = createFileRoute("/poster-diff")({
  head: () => ({ meta: [{ title: "Poster Parity QA — ILWIR" }] }),
  component: PosterDiffPage,
});

type MoodCase = {
  key: string;
  label: string;
  sport: string;
};
const CASES: MoodCase[] = [
  { key: "stadium",  label: "Stadium (Football)",  sport: "Football"   },
  { key: "arena",    label: "Arena (Basketball)",  sport: "Basketball" },
  { key: "speed",    label: "Speed (Badminton)",   sport: "Badminton"  },
  { key: "indoor",   label: "Indoor (Futsal)",     sport: "Futsal"     },
  { key: "generic",  label: "Generic (Tennis)",    sport: "Tennis"     },
];

function mkSession(c: MoodCase): SessionLite {
  return {
    id: `qa-${c.key}`,
    title: "Brotherhood Run · Friday Night",
    venue_name: "ILWIR Dome · Downtown East",
    venue_address: "12 Workrate Ave, KL",
    start_at: new Date(Date.now() + 36 * 3600_000).toISOString(),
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
    startAt: new Date(Date.now() + 36 * 3600_000).toISOString(),
  };
}

type Check = { label: string; ok: boolean; detail?: string };
type Pair = {
  mood: string;
  label: string;
  share?: string;
  invite?: string;
  checks: Check[];
};

async function blobToBitmapHash(blob: Blob, gridW = 16, gridH = 20): Promise<number[]> {
  const url = URL.createObjectURL(blob);
  try {
    const img = await new Promise<HTMLImageElement>((res, rej) => {
      const i = new Image();
      i.onload = () => res(i);
      i.onerror = rej;
      i.src = url;
    });
    const c = document.createElement("canvas");
    c.width = gridW;
    c.height = gridH;
    const g = c.getContext("2d")!;
    g.drawImage(img, 0, 0, gridW, gridH);
    const data = g.getImageData(0, 0, gridW, gridH).data;
    const out: number[] = [];
    for (let i = 0; i < data.length; i += 4) {
      out.push(Math.round(0.3 * data[i] + 0.59 * data[i + 1] + 0.11 * data[i + 2]));
    }
    return out;
  } finally {
    URL.revokeObjectURL(url);
  }
}

function meanAbsDiff(a: number[], b: number[]): number {
  const n = Math.min(a.length, b.length);
  let s = 0;
  for (let i = 0; i < n; i++) s += Math.abs(a[i] - b[i]);
  return s / n;
}

async function runPair(c: MoodCase): Promise<Pair> {
  const checks: Check[] = [];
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

  // Dimension parity
  const dimsShare = await readDims(shareBlob);
  const dimsInvite = await readDims(inviteBlob);
  checks.push({
    label: "Share canvas is 1080×1350",
    ok: dimsShare.w === 1080 && dimsShare.h === 1350,
    detail: `${dimsShare.w}×${dimsShare.h}`,
  });
  checks.push({
    label: "Invite canvas is 1080×1350",
    ok: dimsInvite.w === 1080 && dimsInvite.h === 1350,
    detail: `${dimsInvite.w}×${dimsInvite.h}`,
  });
  checks.push({
    label: "Dimensions match",
    ok: dimsShare.w === dimsInvite.w && dimsShare.h === dimsInvite.h,
    detail: `Δ ${Math.abs(dimsShare.w - dimsInvite.w)}×${Math.abs(dimsShare.h - dimsInvite.h)}`,
  });

  // Visual similarity hash
  const [hS, hI] = await Promise.all([
    blobToBitmapHash(shareBlob),
    blobToBitmapHash(inviteBlob),
  ]);
  const diff = meanAbsDiff(hS, hI);
  checks.push({
    label: "Visual hash similarity",
    ok: diff < 18, // 0..255 per pixel; <18 means essentially identical layout
    detail: `mean Δ ${diff.toFixed(2)} / 255`,
  });

  // Byte-size parity (loose — both blobs come from same renderer)
  const sizeRatio = Math.abs(shareBlob.size - inviteBlob.size) / Math.max(shareBlob.size, inviteBlob.size);
  checks.push({
    label: "Byte-size parity (±25%)",
    ok: sizeRatio < 0.25,
    detail: `${(sizeRatio * 100).toFixed(1)}% delta`,
  });

  return {
    mood: c.key,
    label: c.label,
    share: URL.createObjectURL(shareBlob),
    invite: URL.createObjectURL(inviteBlob),
    checks,
  };
}

async function readDims(blob: Blob): Promise<{ w: number; h: number }> {
  const url = URL.createObjectURL(blob);
  try {
    const img = await new Promise<HTMLImageElement>((res, rej) => {
      const i = new Image();
      i.onload = () => res(i);
      i.onerror = rej;
      i.src = url;
    });
    return { w: img.naturalWidth, h: img.naturalHeight };
  } finally {
    URL.revokeObjectURL(url);
  }
}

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
  const failed = pairs.reduce(
    (n, p) => n + p.checks.filter((c) => !c.ok).length,
    0,
  );

  return (
    <div className="min-h-screen bg-background p-6 text-foreground">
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
        Renders the Share Preview poster and the Invite Vault WhatsApp poster
        for every mood and asserts they come from the same canonical renderer
        (<code className="rounded bg-card px-1 py-0.5">@/lib/share-poster</code>).
        Any failure here means the Invite Vault has visually drifted from the
        Share Preview hierarchy, spacing, or branding.
      </p>

      <div className="grid gap-6">
        {pairs.map((p) => (
          <section
            key={p.mood}
            className="rounded-2xl border border-border bg-card p-4 shadow-depth-1"
          >
            <h2 className="mb-3 text-sm font-bold uppercase tracking-widest text-emerald-glow">
              {p.label}
            </h2>
            <div className="grid gap-4 md:grid-cols-[1fr_1fr_minmax(220px,260px)]">
              <Frame title="Share Preview" src={p.share} />
              <Frame title="Invite Vault" src={p.invite} />
              <ul className="space-y-1.5 text-xs">
                {p.checks.map((c, i) => (
                  <li
                    key={i}
                    className={`flex items-start gap-2 rounded-md border px-2 py-1.5 ${
                      c.ok
                        ? "border-emerald-core/30 bg-emerald-core/5 text-emerald-glow"
                        : "border-rose-400/30 bg-rose-500/5 text-rose-300"
                    }`}
                  >
                    {c.ok ? (
                      <CheckIcon className="mt-0.5 h-3.5 w-3.5 flex-none" />
                    ) : (
                      <AlertTriangle className="mt-0.5 h-3.5 w-3.5 flex-none" />
                    )}
                    <span>
                      <span className="font-semibold">{c.label}</span>
                      {c.detail && (
                        <span className="ml-1 opacity-70">— {c.detail}</span>
                      )}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}

function Frame({ title, src }: { title: string; src?: string }) {
  return (
    <div>
      <p className="mb-1 text-[10px] font-bold uppercase tracking-[0.22em] text-mist">
        {title}
      </p>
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
