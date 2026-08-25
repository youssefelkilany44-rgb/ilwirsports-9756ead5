import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import {
  getAdSenseDebug,
  getAdSenseLastFailure,
  getAdSenseStatus,
  getAdsConsent,
  setAdsConsent,
  type AdSenseDebugEntry,
  type AdsStatus,
} from "@/components/ads/AdSenseLoader";

export const Route = createFileRoute("/settings/ads-debug")({
  head: () => ({
    meta: [
      { title: "AdSense Debug · ILWIR" },
      {
        name: "description",
        content: "Diagnose AdSense script status, consent, and crawler verification.",
      },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: AdsDebugPage,
});

const CHECKLIST = [
  "Publish the latest build so the new tag is live.",
  "Verify the SSR HTML at view-source: contains the <script ...adsbygoogle.js?client=ca-pub-8601180242474373> tag in <head>.",
  "Open AdSense → Sites → click Verify (Code snippet method).",
  "Confirm crawler reaches the published origin (no CSP / Cloudflare bot block).",
  "Wait up to 30 minutes for Google to revisit; refresh the AdSense status.",
];

function StatusPill({ status }: { status: AdsStatus }) {
  const map: Record<AdsStatus, string> = {
    idle: "bg-zinc-500/20 text-zinc-300",
    injecting: "bg-amber-500/20 text-amber-300",
    loaded: "bg-emerald-500/20 text-emerald-300",
    failed: "bg-rose-500/20 text-rose-300",
    denied: "bg-zinc-700/40 text-zinc-400",
  };
  return (
    <span
      className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${map[status]}`}
    >
      {status}
    </span>
  );
}

function AdsDebugPage() {
  const [status, setStatus] = useState<AdsStatus>(getAdSenseStatus());
  const [consent, setConsentState] = useState(getAdsConsent());
  const [entries, setEntries] = useState<readonly AdSenseDebugEntry[]>(getAdSenseDebug());
  const [failure, setFailure] = useState(getAdSenseLastFailure());

  useEffect(() => {
    const refresh = () => {
      setStatus(getAdSenseStatus());
      setEntries([...getAdSenseDebug()]);
      setFailure(getAdSenseLastFailure());
      setConsentState(getAdsConsent());
    };
    const onStatus = () => refresh();
    const onDebug = () => refresh();
    const onConsent = () => refresh();
    window.addEventListener("ilwir:ads-status", onStatus);
    window.addEventListener("ilwir:ads-debug", onDebug);
    window.addEventListener("ilwir:ads-consent", onConsent);
    window.addEventListener("ilwir:ads-failed", onStatus);
    const t = window.setInterval(refresh, 2000);
    return () => {
      window.removeEventListener("ilwir:ads-status", onStatus);
      window.removeEventListener("ilwir:ads-debug", onDebug);
      window.removeEventListener("ilwir:ads-consent", onConsent);
      window.removeEventListener("ilwir:ads-failed", onStatus);
      window.clearInterval(t);
    };
  }, []);

  function toggleConsent() {
    const next = consent === "granted" ? "denied" : "granted";
    setAdsConsent(next);
    setConsentState(next);
  }

  return (
    <div className="mx-auto max-w-2xl space-y-6 px-4 pt-6 pb-[calc(var(--bottom-nav-h,0px)+1.5rem)] text-zinc-100">
      <header className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">AdSense Debug</h1>
        <p className="text-sm text-zinc-400">
          Inspect script status, simulate consent, and run crawler verification.
        </p>
      </header>

      <section className="rounded-2xl border border-white/10 bg-white/5 p-4 space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-medium text-zinc-300">Status</h2>
          <StatusPill status={status} />
        </div>
        <dl className="grid grid-cols-2 gap-2 text-xs">
          <dt className="text-muted-foreground">Consent</dt>
          <dd className="text-right text-zinc-200">{consent}</dd>
          <dt className="text-muted-foreground">Last failure</dt>
          <dd className="text-right text-zinc-200">
            {failure ? `${failure.reason} (${new Date(failure.ts).toLocaleTimeString()})` : "—"}
          </dd>
        </dl>
        <button
          onClick={toggleConsent}
          className="w-full rounded-xl bg-emerald-500/90 px-3 py-2 text-sm font-medium text-zinc-950 hover:bg-emerald-400 transition"
        >
          Simulate consent: switch to {consent === "granted" ? "denied" : "granted"}
        </button>
        <p className="text-[11px] text-muted-foreground">
          Toggling consent re-injects or removes the script live without a reload.
        </p>
      </section>

      <section className="rounded-2xl border border-white/10 bg-white/5 p-4 space-y-2">
        <h2 className="text-sm font-medium text-zinc-300">Verification checklist</h2>
        <ol className="list-decimal pl-5 space-y-1.5 text-sm text-zinc-300">
          {CHECKLIST.map((step) => (
            <li key={step}>{step}</li>
          ))}
        </ol>
        <pre className="mt-2 overflow-auto rounded-lg bg-black/40 p-3 text-[11px] text-emerald-200">
          {`<script async
  src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=ca-pub-8601180242474373"
  crossorigin="anonymous"></script>`}
        </pre>
      </section>

      <section className="rounded-2xl border border-white/10 bg-white/5 p-4 space-y-2">
        <h2 className="text-sm font-medium text-zinc-300">Debug log ({entries.length})</h2>
        {entries.length === 0 ? (
          <p className="text-xs text-muted-foreground">No events yet.</p>
        ) : (
          <ul className="space-y-1.5 text-xs">
            {[...entries].reverse().map((e, i) => (
              <li
                key={i}
                className={`rounded-md border border-white/5 px-2 py-1.5 ${
                  e.level === "error"
                    ? "bg-rose-500/10 text-rose-200"
                    : e.level === "warn"
                      ? "bg-amber-500/10 text-amber-200"
                      : "bg-white/5 text-zinc-300"
                }`}
              >
                <div className="flex justify-between gap-2">
                  <span className="font-medium">{e.message}</span>
                  <span className="text-muted-foreground">{new Date(e.ts).toLocaleTimeString()}</span>
                </div>
                {e.detail ? (
                  <pre className="mt-1 overflow-auto text-[10px] text-zinc-400">
                    {JSON.stringify(e.detail, null, 2)}
                  </pre>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
