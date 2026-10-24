/**
 * SeoDiagnosticsPanel — opt-in via `?seo=1`.
 *
 * Shows for the CURRENT page:
 *   - InternalLinkGraph block detection (DOM scan)
 *   - JSON-LD @types currently emitted
 *   - SportsEvent location.name + startDate + ISO 8601 validity
 *
 * Plus a real-time crawl summary from /api/public/seo-coverage covering an
 * editable allowlist (defaults to /sports-malaysia, /blog, /tournament/*,
 * /u/*) — flagging pages missing InternalLinkGraph or SportsEvent JSON-LD.
 *
 * Exports: JSON report, HTML report, and the raw coverage payload.
 */
import { useEffect, useMemo, useState } from "react";

const ISO_8601 = /^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})?)?$/;

type LiveReport = {
  hasInternalLinkGraph: boolean;
  types: string[];
  sportsEvent?: {
    locationName?: string;
    startDate?: string;
    startDateIsoValid: boolean;
    startDateParses: boolean;
  };
};

type CoverageRow = {
  kind?: string;
  path: string;
  url: string;
  ok: boolean;
  errors: { type: string; missing: string[] }[];
  validatedTypes: string[];
  hasInternalLinks: boolean;
};
type CoverageMeta = { runId?: string; branch?: string; generatedAt?: string };
type Coverage = {
  ok: boolean;
  count: number;
  passing: number;
  results: CoverageRow[];
  meta?: CoverageMeta;
};

function scanLive(): LiveReport {
  const types: string[] = [];
  let sportsEvent: LiveReport["sportsEvent"];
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
  const hasInternalLinkGraph = Array.from(document.querySelectorAll("section h2")).some((h) =>
    /Explore the network/i.test(h.textContent || ""),
  );
  return { hasInternalLinkGraph, types: Array.from(new Set(types)), sportsEvent };
}

const PREV_KEY = "ilwir:seo-diagnostics:prev";
const ALLOW_KEY = "ilwir:seo-diagnostics:allow";
const SETTINGS_KEY = "ilwir:seo-diagnostics:settings";
const DEFAULT_ALLOW = "/sports-malaysia,/blog,/tournament/*,/u/*";
const ALLOW_EXAMPLES = [
  "/sports-malaysia",
  "/blog",
  "/tournament/*",
  "/u/*",
  "/club/*",
  "/session/*",
];

// Exported for unit tests.
export const ALLOWLIST_PATTERN = /^\/[A-Za-z0-9._~\-/]*(\*)?$/;
export function validateAllowlist(input: string): { valid: string[]; invalid: string[] } {
  const parts = input
    .split(/[\n,]/)
    .map((s) => s.trim())
    .filter(Boolean);
  const valid: string[] = [];
  const invalid: string[] = [];
  for (const p of parts) {
    const ok =
      p.startsWith("/") && ALLOWLIST_PATTERN.test(p) && (!p.includes("*") || p.endsWith("/*"));
    (ok ? valid : invalid).push(p);
  }
  return { valid, invalid };
}

export type RegressionDiff = {
  baseline: { generatedAt: string; runId: string | null; branch: string | null } | null;
  newFailures: string[];
  fixed: string[];
};

type PrevSnapshot = {
  failingPaths: string[];
  generatedAt: string;
  baselineRunId?: string;
  baselineBranch?: string;
};

function readPrev(): PrevSnapshot | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(PREV_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function writePrev(snap: PrevSnapshot) {
  try {
    window.localStorage.setItem(PREV_KEY, JSON.stringify(snap));
  } catch {}
}

type Settings = { autoRescan: boolean; lastRunAt?: string };
function readSettings(): Settings {
  if (typeof window === "undefined") return { autoRescan: false };
  try {
    const raw = window.localStorage.getItem(SETTINGS_KEY);
    return raw ? { autoRescan: false, ...JSON.parse(raw) } : { autoRescan: false };
  } catch {
    return { autoRescan: false };
  }
}
function writeSettings(s: Settings) {
  try {
    window.localStorage.setItem(SETTINGS_KEY, JSON.stringify(s));
  } catch {}
}

export function computeRegression(
  failingPaths: string[],
  prev: PrevSnapshot | null,
): RegressionDiff {
  const prevSet = new Set(prev?.failingPaths ?? []);
  const nowSet = new Set(failingPaths);
  return {
    baseline: prev
      ? {
          generatedAt: prev.generatedAt,
          runId: prev.baselineRunId ?? null,
          branch: prev.baselineBranch ?? null,
        }
      : null,
    newFailures: failingPaths.filter((p) => !prevSet.has(p)),
    fixed: [...prevSet].filter((p) => !nowSet.has(p)),
  };
}

function buildReport(live: LiveReport, coverage: Coverage | null, path: string) {
  const failingPaths = (coverage?.results ?? []).filter((r) => !r.ok).map((r) => r.path);
  const regression = computeRegression(failingPaths, readPrev());
  return {
    generatedAt: new Date().toISOString(),
    route: path,
    live,
    coverage: coverage
      ? {
          count: coverage.count,
          passing: coverage.passing,
          meta: coverage.meta ?? null,
          missingInternalLinkGraph: coverage.results
            .filter((r) => !r.hasInternalLinks)
            .map((r) => r.path),
          missingSportsEvent: coverage.results
            .filter((r) => r.kind === "tournament" || r.kind === "session")
            .filter((r) => !r.validatedTypes.includes("SportsEvent"))
            .map((r) => r.path),
          results: coverage.results,
        }
      : null,
    regression,
  };
}

function downloadBlob(name: string, mime: string, content: string) {
  const url = URL.createObjectURL(new Blob([content], { type: mime }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function toHtml(report: ReturnType<typeof buildReport>) {
  const esc = (s: string) =>
    s.replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c]!);
  const rows = (report.coverage?.results ?? [])
    .map(
      (r) =>
        `<tr><td>${esc(r.path)}</td><td>${r.ok ? "✓" : "✗"}</td><td>${r.hasInternalLinks ? "✓" : "<b>missing</b>"}</td><td>${esc(Array.from(new Set(r.validatedTypes)).join(", ") || "—")}</td></tr>`,
    )
    .join("");
  const b = report.regression.baseline;
  const baselineLine = b
    ? `vs baseline · generated ${esc(b.generatedAt)}${b.runId ? ` · run <code>${esc(b.runId)}</code>` : ""}${b.branch ? ` · branch <code>${esc(b.branch)}</code>` : ""}`
    : "no prior baseline";
  return `<!doctype html><meta charset="utf-8"><title>SEO diagnostics — ${esc(report.route)}</title>
<style>body{font:13px/1.5 system-ui;margin:24px;background:#0b0b0e;color:#eee}table{border-collapse:collapse;width:100%;margin-top:12px}td,th{border:1px solid #333;padding:6px 8px;text-align:left}th{background:#1a1a20}h1{font-size:18px}code{background:#222;padding:2px 6px;border-radius:4px}</style>
<h1>SEO diagnostics</h1>
<p>Route: <code>${esc(report.route)}</code> · Generated ${esc(report.generatedAt)}</p>
<h2>Live page</h2>
<pre>${esc(JSON.stringify(report.live, null, 2))}</pre>
<h2>Coverage scan (${report.coverage?.passing ?? 0}/${report.coverage?.count ?? 0} passing)</h2>
<table><thead><tr><th>Path</th><th>OK</th><th>InternalLinkGraph</th><th>JSON-LD types</th></tr></thead><tbody>${rows}</tbody></table>
<h2>Regression diff <small>${baselineLine}</small></h2>
<p><b>New failures (${report.regression.newFailures.length}):</b></p>
<ul>${report.regression.newFailures.map((p) => `<li><code>${esc(p)}</code></li>`).join("") || "<li><em>none</em></li>"}</ul>
<p><b>Newly fixed (${report.regression.fixed.length}):</b></p>
<ul>${report.regression.fixed.map((p) => `<li><code>${esc(p)}</code></li>`).join("") || "<li><em>none</em></li>"}</ul>`;
}

export function SeoDiagnosticsPanel() {
  const [enabled, setEnabled] = useState(false);
  const [live, setLive] = useState<LiveReport | null>(null);
  const [coverage, setCoverage] = useState<Coverage | null>(null);
  const [coverageBusy, setCoverageBusy] = useState(false);
  const [path, setPath] = useState("/");
  const [allow, setAllow] = useState<string>(DEFAULT_ALLOW);
  const [coverageError, setCoverageError] = useState<string | null>(null);
  const [coverageAttempt, setCoverageAttempt] = useState(0);
  const [settings, setSettings] = useState<Settings>({ autoRescan: false });
  const [progress, setProgress] = useState<
    {
      pattern: string;
      status: "pending" | "scanning" | "ok" | "failed";
      failingPaths?: string[];
      error?: string;
    }[]
  >([]);
  const [dispatchKey, setDispatchKey] = useState("");
  const [extraInputs, setExtraInputs] = useState("{}");
  const [dispatchBusy, setDispatchBusy] = useState(false);
  const [dispatchResult, setDispatchResult] = useState<any | null>(null);

  async function runWorkflow() {
    setDispatchBusy(true);
    setDispatchResult(null);
    const extra: Record<string, string> = {};
    const trimmed = extraInputs.trim();
    if (trimmed && trimmed !== "{}") {
      try {
        const parsed = JSON.parse(trimmed);
        if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
          throw new Error("must be a JSON object");
        }
        for (const [k, v] of Object.entries(parsed)) {
          if (typeof v !== "string") throw new Error(`input "${k}" must be a string`);
          extra[k] = v;
        }
      } catch (e: any) {
        setDispatchBusy(false);
        setDispatchResult({
          ok: false,
          stage: "client-validate",
          error: `extra inputs invalid: ${e?.message ?? e}`,
        });
        return;
      }
    }
    const cleaned = validation.valid.join(",");
    const inputs = { ...(cleaned ? { only: cleaned } : {}), ...extra };

    const MAX = 3;
    for (let attempt = 1; attempt <= MAX; attempt++) {
      try {
        const res = await fetch("/api/public/seo-dispatch", {
          method: "POST",
          headers: { "Content-Type": "application/json", "x-seo-dispatch-key": dispatchKey },
          body: JSON.stringify({ inputs }),
        });
        const data = await res.json().catch(() => ({}));
        setDispatchResult({ httpStatus: res.status, clientAttempt: attempt, ...data });
        if (res.status < 500 || attempt === MAX) break;
      } catch (e: any) {
        if (attempt === MAX) {
          setDispatchResult({ ok: false, error: e?.message ?? "network error" });
          break;
        }
      }
      await new Promise((r) => setTimeout(r, 500 * 2 ** (attempt - 1)));
    }
    setDispatchBusy(false);
  }

  const validation = useMemo(() => validateAllowlist(allow), [allow]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    setEnabled(new URLSearchParams(window.location.search).get("seo") === "1");
    setPath(window.location.pathname);
    try {
      const saved = window.localStorage.getItem(ALLOW_KEY);
      if (saved) setAllow(saved);
    } catch {}
    setSettings(readSettings());
  }, []);

  // Persist allowlist on every change so the next reload restores it.
  useEffect(() => {
    if (!enabled) return;
    try {
      window.localStorage.setItem(ALLOW_KEY, allow);
    } catch {}
  }, [allow, enabled]);

  useEffect(() => {
    if (!enabled) return;
    const tick = () => setLive(scanLive());
    tick();
    const id = window.setTimeout(tick, 600);
    return () => window.clearTimeout(id);
  }, [enabled]);

  async function loadCoverage() {
    const { valid, invalid } = validation;
    if (invalid.length > 0) {
      setCoverageError(`invalid pattern(s): ${invalid.join(", ")}`);
      return;
    }
    if (valid.length === 0) {
      setCoverageError("allowlist is empty");
      return;
    }
    setCoverage(null);
    setCoverageError(null);
    setCoverageBusy(true);
    setCoverageAttempt(0);
    setProgress(valid.map((p) => ({ pattern: p, status: "pending" })));

    const MAX_ATTEMPTS = 4;
    const merged: CoverageRow[] = [];
    let meta: CoverageMeta | undefined;

    // Sequential per-pattern scan gives real-time progress feedback.
    for (let i = 0; i < valid.length; i++) {
      const pattern = valid[i];
      setProgress((prev) => prev.map((p, idx) => (idx === i ? { ...p, status: "scanning" } : p)));
      let lastErr: string | null = null;
      for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
        setCoverageAttempt(attempt);
        try {
          const r = await fetch(
            `/api/public/seo-coverage?only=${encodeURIComponent(pattern)}&b=${Date.now()}`,
          );
          if (r.status >= 500 || r.status === 429) throw new Error(`HTTP ${r.status}`);
          if (!r.ok) throw new Error(`HTTP ${r.status}`);
          const data: Coverage = await r.json();
          merged.push(...data.results);
          meta = meta ?? data.meta;
          const failing = data.results.filter((x) => !x.ok).map((x) => x.path);
          setProgress((prev) =>
            prev.map((p, idx) => (idx === i ? { ...p, status: "ok", failingPaths: failing } : p)),
          );
          lastErr = null;
          break;
        } catch (e: any) {
          lastErr = e?.message ?? "scan failed";
          if (attempt < MAX_ATTEMPTS) {
            await new Promise((res) => setTimeout(res, 600 * attempt));
          }
        }
      }
      if (lastErr) {
        setProgress((prev) =>
          prev.map((p, idx) => (idx === i ? { ...p, status: "failed", error: lastErr! } : p)),
        );
      }
    }

    const passing = merged.filter((r) => r.ok).length;
    const finalCoverage: Coverage = {
      ok: passing === merged.length,
      count: merged.length,
      passing,
      results: merged,
      meta,
    };
    setCoverage(finalCoverage);
    writePrev({
      generatedAt: new Date().toISOString(),
      failingPaths: merged.filter((x) => !x.ok).map((x) => x.path),
      baselineRunId: meta?.runId,
      baselineBranch: meta?.branch,
    });
    const next = { ...settings, lastRunAt: new Date().toISOString() };
    setSettings(next);
    writeSettings(next);
    setCoverageBusy(false);
    setCoverageAttempt(0);
  }

  const missingILG = useMemo(
    () => (coverage?.results ?? []).filter((r) => !r.hasInternalLinks),
    [coverage],
  );
  const missingEvent = useMemo(
    () =>
      (coverage?.results ?? [])
        .filter((r) => r.kind === "tournament" || r.kind === "session")
        .filter((r) => !r.validatedTypes.includes("SportsEvent")),
    [coverage],
  );

  const prev = enabled ? readPrev() : null;

  if (!enabled || !live) return null;

  const ev = live.sportsEvent;
  const isEventPage = live.types.includes("SportsEvent");
  const report = buildReport(live, coverage, path);

  function exportJson() {
    downloadBlob(
      `seo-diagnostics-${path.replace(/[^a-z0-9]+/gi, "-") || "root"}.json`,
      "application/json",
      JSON.stringify(report, null, 2),
    );
  }
  function exportHtml() {
    downloadBlob(
      `seo-diagnostics-${path.replace(/[^a-z0-9]+/gi, "-") || "root"}.html`,
      "text/html",
      toHtml(report),
    );
  }
  function exportRaw() {
    if (!coverage) return;
    downloadBlob(
      `seo-coverage-raw-${Date.now()}.json`,
      "application/json",
      JSON.stringify(coverage, null, 2),
    );
  }

  return (
    <div
      role="complementary"
      aria-label="SEO diagnostics"
      className="fixed bottom-3 right-3 z-[9999] max-h-[80vh] w-[360px] overflow-auto rounded-xl border border-gold/30 bg-black/90 p-3 text-[11px] text-pearl shadow-xl backdrop-blur-md"
    >
      <div className="mb-2 flex items-center justify-between gap-2">
        <span className="font-bold uppercase tracking-[0.2em] text-gold">SEO diag</span>
        <button onClick={() => setEnabled(false)} className="text-mist hover:text-pearl">
          ×
        </button>
      </div>

      <div className="text-[10px] uppercase tracking-wider text-mist">This page</div>
      <ul className="mt-1 space-y-1">
        <li>
          <Dot ok={live.hasInternalLinkGraph} /> InternalLinkGraph{" "}
          <span className="text-mist">{live.hasInternalLinkGraph ? "detected" : "missing"}</span>
        </li>
        <li>
          <Dot ok={live.types.length > 0} /> JSON-LD types{" "}
          <span className="text-mist">{live.types.join(", ") || "none"}</span>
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

      <div className="mt-3 text-[10px] uppercase tracking-wider text-mist">
        Allowlist (comma or newline separated)
      </div>
      <textarea
        value={allow}
        onChange={(e) => setAllow(e.target.value)}
        rows={2}
        spellCheck={false}
        placeholder={DEFAULT_ALLOW}
        className="mt-1 w-full rounded-md border border-gold/20 bg-black/60 px-2 py-1 font-mono text-[10px] text-pearl outline-none focus:border-gold"
      />
      <div className="mt-1 flex flex-wrap gap-1">
        {ALLOW_EXAMPLES.map((ex) => (
          <button
            key={ex}
            onClick={() => {
              const parts = new Set(
                allow
                  .split(/[\n,]/)
                  .map((s) => s.trim())
                  .filter(Boolean),
              );
              parts.add(ex);
              setAllow(Array.from(parts).join(","));
            }}
            className="rounded border border-gold/20 px-1.5 py-0.5 text-[9px] text-mist hover:border-gold hover:text-pearl"
          >
            +{ex}
          </button>
        ))}
        <button
          onClick={() => setAllow(DEFAULT_ALLOW)}
          className="rounded border border-gold/20 px-1.5 py-0.5 text-[9px] text-mist hover:border-gold hover:text-pearl"
        >
          reset
        </button>
      </div>
      {validation.invalid.length > 0 && (
        <div className="mt-1 text-rose-300">
          invalid pattern{validation.invalid.length > 1 ? "s" : ""}:{" "}
          <code className="text-pearl">{validation.invalid.join(", ")}</code>
          <div className="text-[9px] text-mist">
            patterns must start with “/”, use only A–Z, a–z, 0–9, “.”, “_”, “-”, “~”, “/”, and may
            end with “/*”
          </div>
        </div>
      )}

      <div className="mt-3 flex items-center justify-between gap-2">
        <span className="text-[10px] uppercase tracking-wider text-mist">Crawl coverage</span>
        <div className="flex gap-1">
          <button
            onClick={loadCoverage}
            disabled={
              coverageBusy || validation.invalid.length > 0 || validation.valid.length === 0
            }
            title={
              validation.invalid.length > 0
                ? "fix invalid patterns first"
                : validation.valid.length === 0
                  ? "add at least one pattern"
                  : "scan"
            }
            className="rounded-md border border-gold/30 px-2 py-0.5 text-[10px] text-pearl hover:border-gold disabled:opacity-50"
          >
            {coverageBusy ? `scanning… (${coverageAttempt}/4)` : coverage ? "Re-run scan" : "Scan"}
          </button>
        </div>
      </div>
      {coverageError && <div className="mt-1 text-rose-300">scan failed: {coverageError}</div>}
      {coverageBusy && (
        <div className="mt-1 text-mist">retrying on transient errors with backoff…</div>
      )}
      {progress.length > 0 && (
        <ul className="mt-2 space-y-0.5">
          {progress.map((p) => (
            <li key={p.pattern} className="flex items-start gap-1">
              <span
                aria-hidden
                className={`mt-1 inline-block h-2 w-2 rounded-full ${
                  p.status === "ok"
                    ? "bg-emerald-400"
                    : p.status === "failed"
                      ? "bg-rose-400"
                      : p.status === "scanning"
                        ? "bg-amber-300 animate-pulse"
                        : "bg-graphite"
                }`}
              />
              <span className="flex-1 break-all">
                <code className="text-pearl">{p.pattern}</code>{" "}
                <span className="text-mist">
                  {p.status === "scanning"
                    ? "crawling…"
                    : p.status === "ok"
                      ? p.failingPaths && p.failingPaths.length > 0
                        ? `failing: ${p.failingPaths.join(", ")}`
                        : "all pass"
                      : p.status === "failed"
                        ? `failed (${p.error})`
                        : "queued"}
                </span>
              </span>
            </li>
          ))}
        </ul>
      )}

      {coverage && (
        <div className="mt-2">
          <div className="text-mist">
            {coverage.passing}/{coverage.count} passing
            {coverage.meta?.runId && (
              <>
                {" "}
                · run <code className="text-pearl">{coverage.meta.runId}</code>
              </>
            )}
            {coverage.meta?.branch && (
              <>
                {" "}
                · <code className="text-pearl">{coverage.meta.branch}</code>
              </>
            )}
          </div>
          {missingILG.length > 0 && (
            <details className="mt-1">
              <summary className="cursor-pointer text-rose-300">
                ✗ InternalLinkGraph missing on {missingILG.length}
              </summary>
              <ul className="mt-1 space-y-0.5 pl-3 text-mist">
                {missingILG.map((r) => (
                  <li key={r.path} className="break-all">
                    {r.path}
                  </li>
                ))}
              </ul>
            </details>
          )}
          {missingEvent.length > 0 && (
            <details className="mt-1">
              <summary className="cursor-pointer text-rose-300">
                ✗ SportsEvent JSON-LD missing on {missingEvent.length}
              </summary>
              <ul className="mt-1 space-y-0.5 pl-3 text-mist">
                {missingEvent.map((r) => (
                  <li key={r.path} className="break-all">
                    {r.path}
                  </li>
                ))}
              </ul>
            </details>
          )}
          {missingILG.length === 0 && missingEvent.length === 0 && (
            <div className="mt-1 text-emerald-300">All key routes pass.</div>
          )}
        </div>
      )}

      {coverage && (
        <div className="mt-3">
          <div className="text-[10px] uppercase tracking-wider text-mist">Regression diff</div>
          <div className="mt-1 text-[10px] text-mist">
            {prev ? (
              <>
                vs baseline · {new Date(prev.generatedAt).toLocaleString()}
                {prev.baselineRunId && (
                  <>
                    {" "}
                    · run <code className="text-pearl">{prev.baselineRunId}</code>
                  </>
                )}
                {prev.baselineBranch && (
                  <>
                    {" "}
                    · branch <code className="text-pearl">{prev.baselineBranch}</code>
                  </>
                )}
              </>
            ) : (
              <>no prior baseline yet — this scan becomes the baseline</>
            )}
          </div>
          {report.regression.newFailures.length > 0 && (
            <div className="mt-1 text-rose-300">
              New failures: {report.regression.newFailures.join(", ")}
            </div>
          )}
          {report.regression.fixed.length > 0 && (
            <div className="mt-1 text-emerald-300">
              Newly fixed: {report.regression.fixed.join(", ")}
            </div>
          )}
        </div>
      )}

      <div className="mt-3 grid grid-cols-3 gap-2">
        <button
          onClick={exportJson}
          className="rounded-md border border-gold/30 px-2 py-1 text-[10px] hover:border-gold"
        >
          JSON
        </button>
        <button
          onClick={exportHtml}
          className="rounded-md border border-gold/30 px-2 py-1 text-[10px] hover:border-gold"
        >
          HTML
        </button>
        <button
          onClick={exportRaw}
          disabled={!coverage}
          title="Download full raw /api/public/seo-coverage response"
          className="rounded-md border border-gold/30 px-2 py-1 text-[10px] hover:border-gold disabled:opacity-40"
        >
          Raw
        </button>
      </div>

      <div className="mt-4 border-t border-gold/20 pt-2">
        <div className="text-[10px] uppercase tracking-wider text-mist">
          Run SEO workflow (workflow_dispatch)
        </div>
        <input
          type="password"
          value={dispatchKey}
          onChange={(e) => setDispatchKey(e.target.value)}
          placeholder="x-seo-dispatch-key"
          className="mt-1 w-full rounded-md border border-gold/20 bg-black/60 px-2 py-1 font-mono text-[10px] text-pearl outline-none focus:border-gold"
        />
        <textarea
          value={extraInputs}
          onChange={(e) => setExtraInputs(e.target.value)}
          rows={2}
          spellCheck={false}
          placeholder='extra inputs as JSON, e.g. { "branch": "main" }'
          className="mt-1 w-full rounded-md border border-gold/20 bg-black/60 px-2 py-1 font-mono text-[10px] text-pearl outline-none focus:border-gold"
        />
        <button
          onClick={runWorkflow}
          disabled={dispatchBusy || !dispatchKey}
          className="mt-1 w-full rounded-md border border-gold/30 px-2 py-1 text-[10px] text-pearl hover:border-gold disabled:opacity-40"
        >
          {dispatchBusy ? "dispatching…" : "Run SEO diagnostics"}
        </button>
        {dispatchResult && (
          <div className="mt-2 text-[10px]">
            {dispatchResult.ok ? (
              <div className="text-emerald-300">
                ✓ dispatched (attempts {dispatchResult.attempts ?? 1}) — status{" "}
                {dispatchResult.status}
                {dispatchResult.runUrl && (
                  <>
                    {" — "}
                    <a
                      href={dispatchResult.runUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="underline hover:text-pearl"
                    >
                      open run
                    </a>
                  </>
                )}
              </div>
            ) : (
              <div className="text-rose-300">
                ✗ {dispatchResult.stage ? `[${dispatchResult.stage}] ` : ""}
                {dispatchResult.error ?? `HTTP ${dispatchResult.httpStatus}`}
              </div>
            )}
            <details className="mt-1">
              <summary className="cursor-pointer text-mist">diagnostic JSON</summary>
              <pre className="mt-1 max-h-40 overflow-auto rounded bg-black/60 p-1 text-[9px] text-pearl">
                {JSON.stringify(dispatchResult, null, 2)}
              </pre>
            </details>
          </div>
        )}
      </div>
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
