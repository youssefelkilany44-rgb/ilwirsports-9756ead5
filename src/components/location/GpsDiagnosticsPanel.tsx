import * as React from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Satellite, Radar, WifiOff, RefreshCw, X, Clock, Crosshair } from "lucide-react";
import { useGeoStore, type GeoConfidence } from "@/lib/geo";
import { track } from "@/lib/analytics";

function formatRel(ts: number | null): string {
  if (!ts) return "never";
  const diff = Date.now() - ts;
  if (diff < 5_000) return "just now";
  if (diff < 60_000) return `${Math.floor(diff / 1000)}s ago`;
  if (diff < 3_600_000) return `${Math.floor(diff / 60_000)}m ago`;
  if (diff < 86_400_000) return `${Math.floor(diff / 3_600_000)}h ago`;
  return `${Math.floor(diff / 86_400_000)}d ago`;
}

function labelFor(
  confidence: GeoConfidence,
  status: "idle" | "loading" | "granted" | "denied" | "unavailable",
) {
  if (status === "denied") return { label: "GPS off", tone: "rose" as const };
  if (status === "unavailable") return { label: "GPS unavailable", tone: "rose" as const };
  if (confidence === "precise") return { label: "Live GPS", tone: "emerald" as const };
  if (confidence === "approximate") return { label: "Approximate", tone: "emerald" as const };
  if (confidence === "cached") return { label: "Cached location", tone: "gold" as const };
  return { label: "Locating", tone: "mist" as const };
}

export function GpsDiagnosticsPanel({ open, onClose }: { open: boolean; onClose: () => void }) {
  const status = useGeoStore((s) => s.status);
  const confidence = useGeoStore((s) => s.confidence);
  const fromCache = useGeoStore((s) => s.fromCache);
  const accuracy = useGeoStore((s) => s.accuracy);
  const lastUpdated = useGeoStore((s) => s.lastUpdated);
  const ttffMs = useGeoStore((s) => s.ttffMs);
  const lat = useGeoStore((s) => s.lat);
  const lng = useGeoStore((s) => s.lng);
  const request = useGeoStore((s) => s.request);

  // Re-render every 15s so the relative time label stays fresh.
  const [, setTick] = React.useState(0);
  React.useEffect(() => {
    if (!open) return;
    const t = setInterval(() => setTick((n) => n + 1), 15_000);
    return () => clearInterval(t);
  }, [open]);

  const meta = labelFor(confidence, status);
  const Icon =
    status === "denied" || status === "unavailable"
      ? WifiOff
      : confidence === "precise" || confidence === "approximate"
        ? Satellite
        : Radar;

  function handleRefresh() {
    track("discovery.gps_refresh_clicked", {
      from_confidence: confidence,
      from_status: status,
    });
    request();
  }

  return (
    <AnimatePresence>
      {open && (
        <>
          <motion.div
            aria-hidden
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            className="fixed inset-0 z-[80] bg-onyx/60 backdrop-blur-sm"
            onClick={onClose}
          />
          <motion.div
            role="dialog"
            aria-label="GPS diagnostics"
            initial={{ opacity: 0, y: 12, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.98 }}
            transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
            className="fixed left-1/2 top-1/2 z-[81] w-[min(420px,92vw)] -translate-x-1/2 -translate-y-1/2 overflow-hidden rounded-3xl border border-border bg-gradient-onyx p-5 shadow-elegant"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div
                  className={
                    "relative grid h-11 w-11 place-items-center rounded-2xl " +
                    (meta.tone === "emerald"
                      ? "bg-emerald-core/10 text-emerald-glow"
                      : meta.tone === "gold"
                        ? "bg-gold/10 text-gold"
                        : meta.tone === "rose"
                          ? "bg-rose-500/10 text-rose-200"
                          : "bg-onyx/40 text-mist")
                  }
                >
                  <Icon className="h-5 w-5" />
                </div>
                <div>
                  <p className="text-[10px] font-semibold uppercase tracking-[0.3em] text-mist">
                    GPS Status
                  </p>
                  <p className="font-display text-[17px] font-bold leading-tight text-pearl">
                    {meta.label}
                  </p>
                </div>
              </div>
              <button
                type="button"
                aria-label="Close"
                onClick={onClose}
                className="grid h-8 w-8 place-items-center rounded-full border border-border bg-onyx/40 text-mist transition hover:text-pearl"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 grid grid-cols-2 gap-2">
              <DiagRow
                icon={<Clock className="h-3 w-3" />}
                label="Last updated"
                value={formatRel(lastUpdated)}
              />
              <DiagRow
                icon={<Crosshair className="h-3 w-3" />}
                label="Accuracy"
                value={accuracy != null ? `±${Math.round(accuracy)} m` : "—"}
              />
              <DiagRow
                icon={<Radar className="h-3 w-3" />}
                label="Source"
                value={fromCache ? "Cached" : confidence === "precise" ? "Fresh GPS" : "Network"}
              />
              <DiagRow
                icon={<Satellite className="h-3 w-3" />}
                label="Time to fix"
                value={ttffMs != null ? `${(ttffMs / 1000).toFixed(1)}s` : "—"}
              />
            </div>

            <div className="mt-3 rounded-2xl border border-border/60 bg-onyx/40 p-3 text-[12px] leading-snug text-mist">
              {status === "denied" ? (
                <>
                  Location is blocked. Enable it for ILWIR in your browser/site settings, then press{" "}
                  <span className="text-pearl">Try again</span>.
                </>
              ) : status === "unavailable" ? (
                <>This device does not expose a GPS API to ILWIR.</>
              ) : confidence === "precise" ? (
                <>Fresh high-accuracy fix — nearby sessions are at peak precision.</>
              ) : confidence === "approximate" ? (
                <>Coarse fix from network signals. A precise fix usually lands within seconds.</>
              ) : confidence === "cached" ? (
                <>
                  Using your last known area while we lock a fresh fix. Tap{" "}
                  <span className="text-pearl">Refresh GPS</span> to retry now.
                </>
              ) : (
                <>Locating you — this should take under a few seconds.</>
              )}
              {lat != null && lng != null && (
                <p className="mt-2 text-[10px] uppercase tracking-[0.2em] text-mist/70">
                  {lat.toFixed(4)}, {lng.toFixed(4)}
                </p>
              )}
            </div>

            <button
              type="button"
              onClick={handleRefresh}
              disabled={status === "loading"}
              className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-2xl border border-emerald-core/50 bg-emerald-core/10 px-4 py-2.5 text-[13px] font-semibold uppercase tracking-[0.18em] text-emerald-glow transition hover:bg-emerald-core/20 disabled:opacity-50"
            >
              <RefreshCw
                className={"h-3.5 w-3.5 " + (status === "loading" ? "animate-spin" : "")}
              />
              {status === "loading" ? "Locating…" : "Refresh GPS"}
            </button>
          </motion.div>
        </>
      )}
    </AnimatePresence>
  );
}

function DiagRow({ icon, label, value }: { icon: React.ReactNode; label: string; value: string }) {
  return (
    <div className="rounded-2xl border border-border/60 bg-onyx/40 px-3 py-2">
      <p className="flex items-center gap-1 text-[9px] font-semibold uppercase tracking-[0.2em] text-mist">
        {icon}
        {label}
      </p>
      <p className="mt-0.5 font-display text-[14px] font-bold leading-tight text-pearl">{value}</p>
    </div>
  );
}
