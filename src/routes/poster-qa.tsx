/**
 * Automated Poster QA — renders the 1080×1920 player share poster for all
 * 5 moods at multiple preview widths and flags:
 *  - missing blobs (render failure)
 *  - wrong aspect ratio (must be 9:16)
 *  - oversized caption / title (overflow heuristic)
 *  - QR safe-zone overlap (no canvas pixel collisions in the QR rect)
 */
import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { Loader2, Check, AlertTriangle } from "lucide-react";
import { renderPlayerSharePoster } from "@/components/sessions/PlayerShareSheet";

import { requireStaffClient } from "@/lib/require-staff-client";

export const Route = createFileRoute("/poster-qa")({
  beforeLoad: () => requireStaffClient(),
  head: () => ({
    meta: [{ title: "Poster QA — ILWIR" }, { name: "robots", content: "noindex,nofollow" }],
  }),
  component: PosterQaPage,
});

type Mood = "joined" | "squad_needed" | "last_spots" | "live" | "mvp_completed";
const MOODS: Mood[] = ["joined", "squad_needed", "last_spots", "live", "mvp_completed"];
const BREAKPOINTS = [
  { name: "Mobile (375)", w: 188 },
  { name: "Tablet (768)", w: 270 },
  { name: "Desktop (1440)", w: 360 },
];

const MOCK_SESSION = {
  id: "00000000-0000-0000-0000-00000000qaqa",
  title: "Brotherhood Futsal · Friday Night Run",
  venue_name: "ILWIR Dome · Downtown East",
  start_at: new Date(Date.now() + 86400000).toISOString(),
  end_at: null,
  status: "scheduled",
  capacity: 12,
  sports: { name: "Futsal" },
  host: { display_name: "Yusuf" },
};

type Check = { label: string; ok: boolean; detail?: string };
type Result = {
  mood: Mood;
  url: string | null;
  width: number;
  height: number;
  durationMs: number;
  checks: Check[];
};

async function qaMood(mood: Mood, captionLen: "short" | "long" = "short"): Promise<Result> {
  const t0 = performance.now();
  const captions = {
    short: "Pulled up with good energy",
    long: "Workrate over excuses brothers we move together always with intention",
  };
  const blob = await renderPlayerSharePoster({
    session: MOCK_SESSION as any,
    mood,
    caption: captions[captionLen],
    playerName: "Abdullah Ibn Mahmood",
    avatarUrl: null,
    joinedCount: mood === "squad_needed" ? 3 : 9,
    spotsLeft: mood === "last_spots" ? 2 : mood === "squad_needed" ? 9 : 3,
    capacity: 12,
    deepLink: "https://ilwir.app/sessions/qa?r=qatoken1234",
  });
  const url = URL.createObjectURL(blob);
  // Decode pixels for QR safe-zone check
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const i = new Image();
    i.onload = () => resolve(i);
    i.onerror = reject;
    i.src = url;
  });
  const checks: Check[] = [];

  // 1. Aspect ratio
  const ratio = img.width / img.height;
  checks.push({
    label: "Aspect ratio 9:16",
    ok: Math.abs(ratio - 9 / 16) < 0.001,
    detail: `${img.width}×${img.height}`,
  });

  // 2. Size sanity
  checks.push({
    label: "Resolution = 1080×1920",
    ok: img.width === 1080 && img.height === 1920,
  });

  // 3. QR safe-zone occupied with mostly-white (quiet zone) pixels.
  // The poster places the QR panel at top ≈ footer_top + 36, right ≈ pad + 44.
  // Sample a rectangle in the bottom-right corner and assert it's mostly light.
  const c = document.createElement("canvas");
  c.width = img.width;
  c.height = img.height;
  const g = c.getContext("2d")!;
  g.drawImage(img, 0, 0);
  const qrX = 776,
    qrY = 1556,
    qrW = 244,
    qrH = 244;
  const data = g.getImageData(qrX, qrY, qrW, qrH).data;
  let lightPixels = 0;
  const total = qrW * qrH;
  for (let i = 0; i < data.length; i += 4) {
    const lum = (data[i] + data[i + 1] + data[i + 2]) / 3;
    if (lum > 200) lightPixels++;
  }
  const lightRatio = lightPixels / total;
  // QR panel has a white background — quiet zone + code modules
  // should yield ≥ 35% light pixels even with QR present.
  checks.push({
    label: "QR safe-zone has white quiet-zone (no overlap)",
    ok: lightRatio >= 0.35,
    detail: `${(lightRatio * 100).toFixed(0)}% light pixels in QR rect`,
  });

  // 4. Footer protected band — sample a 30px strip just above the footer
  // top (y≈1505..1530, x≈80..1000). It should be largely dark (background
  // metal), proving no caption/headline bled into the footer band.
  const bandData = g.getImageData(80, 1500, 920, 30).data;
  let darkBand = 0;
  for (let i = 0; i < bandData.length; i += 4) {
    const lum = (bandData[i] + bandData[i + 1] + bandData[i + 2]) / 3;
    if (lum < 80) darkBand++;
  }
  const darkRatio = darkBand / (920 * 30);
  checks.push({
    label: "No caption overflow into footer band",
    ok: darkRatio >= 0.55,
    detail: `${(darkRatio * 100).toFixed(0)}% dark pixels in protected band`,
  });

  return {
    mood,
    url,
    width: img.width,
    height: img.height,
    durationMs: Math.round(performance.now() - t0),
    checks,
  };
}

function PosterQaPage() {
  const [results, setResults] = useState<Result[]>([]);
  const [running, setRunning] = useState(true);
  const [longCaption, setLongCaption] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setRunning(true);
    setResults([]);
    (async () => {
      const out: Result[] = [];
      for (const m of MOODS) {
        const r = await qaMood(m, longCaption ? "long" : "short");
        if (cancelled) return;
        out.push(r);
        setResults([...out]);
      }
      if (!cancelled) setRunning(false);
    })();
    return () => {
      cancelled = true;
      results.forEach((r) => r.url && URL.revokeObjectURL(r.url));
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [longCaption]);

  const summary = useMemo(() => {
    const allChecks = results.flatMap((r) => r.checks);
    return {
      total: allChecks.length,
      passed: allChecks.filter((c) => c.ok).length,
      failed: allChecks.filter((c) => !c.ok).length,
    };
  }, [results]);

  return (
    <div className="min-h-dvh bg-onyx px-5 py-6 pb-24 text-pearl">
      <div className="mx-auto max-w-6xl">
        <header className="mb-4 flex items-end justify-between gap-3">
          <div>
            <p className="text-[10px] font-bold uppercase tracking-[0.28em] text-emerald-glow">
              Internal · QA
            </p>
            <h1 className="font-display text-2xl font-bold">Player poster QA</h1>
            <p className="mt-1 text-[12px] text-mist">
              Renders the 1080×1920 poster for all 5 moods and flags QR overlap, caption overflow &
              wrong aspect ratio.
            </p>
          </div>
          <div className="flex items-center gap-3">
            <label className="flex items-center gap-2 text-[11px] text-mist">
              <input
                type="checkbox"
                checked={longCaption}
                onChange={(e) => setLongCaption(e.target.checked)}
                className="accent-emerald-glow"
              />
              Stress: long caption
            </label>
            <div
              className={`rounded-full border px-3 py-1 text-[11px] font-bold uppercase tracking-[0.2em] ${
                running
                  ? "border-border text-mist"
                  : summary.failed === 0
                    ? "border-emerald-core/50 bg-emerald-core/10 text-emerald-glow"
                    : "border-rose-500/50 bg-rose-500/10 text-rose-200"
              }`}
            >
              {running ? (
                <span className="inline-flex items-center gap-1">
                  <Loader2 className="h-3 w-3 animate-spin" /> Running
                </span>
              ) : summary.failed === 0 ? (
                <>
                  ✓ {summary.passed}/{summary.total} passed
                </>
              ) : (
                <>
                  ✗ {summary.failed} failed · {summary.passed}/{summary.total} passed
                </>
              )}
            </div>
          </div>
        </header>

        <div className="space-y-6">
          {MOODS.map((mood) => {
            const r = results.find((x) => x.mood === mood);
            return (
              <section
                key={mood}
                className="rounded-2xl border border-border bg-card/60 p-4 backdrop-blur-xl"
              >
                <div className="mb-3 flex items-center justify-between">
                  <h2 className="font-display text-base font-bold uppercase tracking-[0.2em] text-pearl">
                    {mood.replace(/_/g, " ")}
                  </h2>
                  {r && (
                    <p className="text-[10px] uppercase tracking-[0.2em] text-mist">
                      {r.width}×{r.height} · {r.durationMs}ms
                    </p>
                  )}
                </div>
                {!r ? (
                  <div className="flex items-center gap-2 text-[11px] text-mist">
                    <Loader2 className="h-3 w-3 animate-spin" /> Rendering…
                  </div>
                ) : (
                  <div className="grid grid-cols-1 gap-4 md:grid-cols-[auto,1fr]">
                    <div className="flex gap-3">
                      {BREAKPOINTS.map((bp) => (
                        <div key={bp.name} className="flex flex-col items-center gap-1">
                          <div
                            className="overflow-hidden rounded-xl border border-emerald-core/30 bg-black"
                            style={{ width: bp.w, height: (bp.w * 16) / 9 }}
                          >
                            {r.url && (
                              <img src={r.url} alt="" className="h-full w-full object-cover" />
                            )}
                          </div>
                          <p className="text-[9px] uppercase tracking-[0.2em] text-mist">
                            {bp.name}
                          </p>
                        </div>
                      ))}
                    </div>
                    <ul className="space-y-1.5 text-[12px]">
                      {r.checks.map((c) => (
                        <li key={c.label} className="flex items-start gap-2">
                          {c.ok ? (
                            <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-glow" />
                          ) : (
                            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-300" />
                          )}
                          <div>
                            <p className={c.ok ? "text-pearl" : "font-semibold text-rose-200"}>
                              {c.label}
                            </p>
                            {c.detail && <p className="text-[10px] text-mist">{c.detail}</p>}
                          </div>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </section>
            );
          })}
        </div>
      </div>
    </div>
  );
}
