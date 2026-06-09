/**
 * SeoDiagnosticsPanel — small floating panel that inspects the live DOM
 * for the SEO contract this project enforces:
 *
 *   - InternalLinkGraph block presence (looks for the section heading
 *     element rendered by `<InternalLinkGraph />`)
 *   - JSON-LD @types currently emitted on this page
 *   - SportsEvent detail (location.name + startDate parsed + ISO check)
 *
 * Always-on but opt-in: only renders when `?seo=1` is in the URL, so it
 * never ships on real public pageviews. Operators can flip it on with
 * `?seo=1` on /sports-malaysia, /blog, /tournament/*, /u/*, etc.
 */
import { useEffect, useState } from "react";

const ISO_8601 =
  /^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})?)?$/;

type Report = {
  hasInternalLinkGraph: boolean;
  types: string[];
  sportsEvent?: {
    locationName?: string;
    startDate?: string;
    startDateIsoValid: boolean;
    startDateParses: boolean;
  };
};

function scan(): Report {
  const types: string[] = [];
  let sportsEvent: Report["sportsEvent"];
  const scripts = document.querySelectorAll<HTMLScriptElement>(
    'script[type="application/ld+json"]',
  );
  for (const s of scripts) {
    try {
      const json = JSON.parse(s.textContent || "null");
      const arr = Array.isArray(json) ? json : [json];
      for (const node of arr) {
        if (!node || typeof node !== "object") continue;
        const t = node["@type"];
        if (typeof t === "string") types.push(t);
        if (t === "SportsEvent") {
          const sd = typeof node.startDate === "string" ? node.startDate : undefined;
          sportsEvent = {
            locationName: node?.location?.name,
            startDate: sd,
            startDateIsoValid: !!sd && ISO_8601.test(sd),
            startDateParses: !!sd && !Number.isNaN(new Date(sd).getTime()),
          };
        }
      }
    } catch {
      /* ignore malformed JSON-LD */
    }
  }
  const hasInternalLinkGraph = Array.from(document.querySelectorAll("section h2"))
    .some((h) => /Explore the network/i.test(h.textContent || ""));
  return { hasInternalLinkGraph, types: Array.from(new Set(types)), sportsEvent };
}

export function SeoDiagnosticsPanel() {
  const [enabled, setEnabled] = useState(false);
  const [r, setR] = useState<Report | null>(null);

  useEffect(() => {
    if (typeof window === "undefined") return;
    setEnabled(new URLSearchParams(window.location.search).get("seo") === "1");
  }, []);

  useEffect(() => {
    if (!enabled) return;
    const tick = () => setR(scan());
    tick();
    const id = window.setTimeout(tick, 600); // re-scan after JSON-LD mounts
    return () => window.clearTimeout(id);
  }, [enabled]);

  if (!enabled || !r) return null;

  const ev = r.sportsEvent;
  const isEventPage = r.types.includes("SportsEvent");

  return (
    <div
      role="complementary"
      aria-label="SEO diagnostics"
      className="fixed bottom-3 right-3 z-[9999] max-w-xs rounded-xl border border-gold/30 bg-black/85 p-3 text-[11px] text-pearl shadow-xl backdrop-blur-md"
    >
      <div className="mb-2 flex items-center justify-between gap-2">
        <span className="font-bold uppercase tracking-[0.2em] text-gold">SEO diag</span>
        <button onClick={() => setEnabled(false)} className="text-mist hover:text-pearl">×</button>
      </div>
      <ul className="space-y-1">
        <li>
          <Dot ok={r.hasInternalLinkGraph} /> InternalLinkGraph{" "}
          <span className="text-mist">{r.hasInternalLinkGraph ? "detected" : "missing"}</span>
        </li>
        <li>
          <Dot ok={r.types.length > 0} /> JSON-LD types{" "}
          <span className="text-mist">{r.types.join(", ") || "none"}</span>
        </li>
        {isEventPage && (
          <>
            <li>
              <Dot ok={!!ev?.locationName} /> location.name{" "}
              <span className="text-mist break-all">{ev?.locationName || "—"}</span>
            </li>
            <li>
              <Dot ok={!!ev?.startDateIsoValid && !!ev?.startDateParses} /> startDate{" "}
              <span className="text-mist break-all">{ev?.startDate || "—"}</span>
              {ev?.startDate && !ev.startDateIsoValid && (
                <div className="ml-3 text-amber-300">not ISO 8601</div>
              )}
            </li>
          </>
        )}
      </ul>
    </div>
  );
}

function Dot({ ok }: { ok: boolean }) {
  return (
    <span
      aria-hidden
      className={`mr-1 inline-block h-2 w-2 rounded-full ${ok ? "bg-emerald-400" : "bg-rose-400"}`}
    />
  );
}
