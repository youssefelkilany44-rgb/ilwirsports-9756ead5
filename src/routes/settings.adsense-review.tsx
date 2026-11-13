import { createFileRoute } from "@tanstack/react-router";
import { useCallback, useEffect, useState } from "react";

type ReviewStatus = "getting_ready" | "ready" | "requires_review" | "needs_attention";

const STATUS_META: Record<ReviewStatus, { label: string; tone: string; explainer: string }> = {
  getting_ready: {
    label: "Getting ready",
    tone: "bg-amber-500/20 text-amber-300 border-amber-500/30",
    explainer:
      "Google is running checks on your site. This usually takes a few days but can take 2–4 weeks. No action required yet — keep the ads.txt and script tag live.",
  },
  ready: {
    label: "Ready",
    tone: "bg-emerald-500/20 text-emerald-300 border-emerald-500/30",
    explainer:
      "Your site is approved and can show ads. Keep policies compliant — visit the Policy center if any new issue is reported.",
  },
  requires_review: {
    label: "Requires review",
    tone: "bg-sky-500/20 text-sky-300 border-sky-500/30",
    explainer:
      "Your site has not been checked yet, or has gone inactive. Click ‘Request review’ in AdSense to start (or restart) the review process.",
  },
  needs_attention: {
    label: "Needs attention",
    tone: "bg-rose-500/20 text-rose-300 border-rose-500/30",
    explainer:
      "There are policy or setup issues blocking ads. Open the Policy center in AdSense, fix the flagged items, then request a review.",
  },
};

const LS_STATUS = "ilwir.adsense_review.status";
const LS_SINCE = "ilwir.adsense_review.since";
const LS_REMINDER_DAYS = "ilwir.adsense_review.reminder_days";
const LS_LAST_NUDGE = "ilwir.adsense_review.last_nudge";
const LS_PUB_ID = "ilwir.adsense_review.pub_id";
const LS_RELATION = "ilwir.adsense_review.relation";
const LS_LAST_VERIFY = "ilwir.adsense_review.last_verify";
const LS_META_CHANGED_AT = "ilwir.adsense_review.meta_changed_at";
const LS_RESUBMIT_DAYS = "ilwir.adsense_review.resubmit_days";
const LS_INNER_PATH = "ilwir.adsense_review.inner_path";
const LS_ROUTES = "ilwir.adsense_review.routes";
const LS_REVIEW_REQUESTED_AT = "ilwir.adsense_review.requested_at";

const DEFAULT_ROUTES = "/\n/blog\n/about\n/contact\n/privacy\n/terms\n/editorial-policy";
const DEFAULT_HOSTS = ["https://ilwirsports.app", "https://www.ilwirsports.app"];

const DEFAULT_PUB_ID = "pub-8601180242474373";
const DEFAULT_CERT = "f08c47fec0942fa0";
const ADSENSE_SITES_URL = "https://www.google.com/adsense/new/u/0/sites";
const ADSENSE_POLICY_URL = "https://www.google.com/adsense/new/u/0/policy-center";

function buildAdsTxtLine(pubId: string, relation: "DIRECT" | "RESELLER") {
  return `google.com, ${pubId}, ${relation}, ${DEFAULT_CERT}`;
}

type HtmlMetaProbe = {
  url: string;
  status: number | null;
  ok: boolean;
  found: boolean;
  matchedContent: string | null;
  snippet: string | null;
  error?: string;
  checkedAt: number;
};

async function probeHtmlForMeta(url: string, pubId: string): Promise<HtmlMetaProbe> {
  try {
    const res = await fetch(url, { cache: "no-store" });
    const text = await res.text();
    const re = /<meta[^>]+name=["']google-adsense-account["'][^>]*>/i;
    const match = text.match(re);
    const contentMatch = match ? match[0].match(/content=["']([^"']+)["']/i) : null;
    const matchedContent = contentMatch ? contentMatch[1] : null;
    let snippet: string | null = null;
    if (match && typeof match.index === "number") {
      const start = Math.max(0, match.index - 160);
      const end = Math.min(text.length, match.index + match[0].length + 160);
      snippet = text.slice(start, end);
    }
    return {
      url,
      status: res.status,
      ok: res.ok,
      found: Boolean(matchedContent && matchedContent.includes(pubId)),
      matchedContent,
      snippet,
      checkedAt: Date.now(),
    };
  } catch (err) {
    return {
      url,
      status: null,
      ok: false,
      found: false,
      matchedContent: null,
      snippet: null,
      error: err instanceof Error ? err.message : String(err),
      checkedAt: Date.now(),
    };
  }
}

type RouteScanResult = {
  url: string;
  status: number | null;
  ok: boolean;
  hasMeta: boolean;
  hasScript: boolean;
  matchedContent: string | null;
  error?: string;
};

async function scanUrlForAdsense(url: string, pubId: string): Promise<RouteScanResult> {
  try {
    const res = await fetch(url, { cache: "no-store" });
    const text = await res.text();
    const metaRe = /<meta[^>]+name=["']google-adsense-account["'][^>]*content=["']([^"']+)["']/i;
    const scriptRe = new RegExp(
      `<script[^>]*src=["'][^"']*pagead2\\.googlesyndication\\.com[^"']*client=ca-${pubId.replace(/[^a-z0-9-]/gi, "")}[^"']*["']`,
      "i",
    );
    const mm = text.match(metaRe);
    const matchedContent = mm ? mm[1] : null;
    return {
      url,
      status: res.status,
      ok: res.ok,
      hasMeta: Boolean(matchedContent && matchedContent.includes(pubId)),
      // RootShell adds the provider's script after the consent defaults using
      // a head bootstrap: React 19 otherwise hoists async scripts before consent.
      // The raw HTML has the bootstrap JS rather than a literal <script src>.
      hasScript: scriptRe.test(text) ||
        (text.includes("pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=ca-" + pubId) &&
         text.includes("gtag('consent','default'") && text.includes("h.appendChild(s)")),
      matchedContent,
    };
  } catch (err) {
    return {
      url,
      status: null,
      ok: false,
      hasMeta: false,
      hasScript: false,
      matchedContent: null,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

export const Route = createFileRoute("/settings/adsense-review")({
  head: () => ({
    meta: [
      { title: "AdSense Review · ILWIR" },
      {
        name: "description",
        content: "Track AdSense approval status, reminders, and crawler diagnostics.",
      },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: AdsenseReviewPage,
});

type ProbeResult = {
  url: string;
  ok: boolean;
  status: number | null;
  contentType: string | null;
  preview: string;
  error?: string;
};

async function probe(url: string): Promise<ProbeResult> {
  try {
    const res = await fetch(url, { cache: "no-store" });
    const text = await res.text();
    return {
      url,
      ok: res.ok,
      status: res.status,
      contentType: res.headers.get("content-type"),
      preview: text.slice(0, 400),
    };
  } catch (err) {
    return {
      url,
      ok: false,
      status: null,
      contentType: null,
      preview: "",
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

function daysBetween(a: number, b: number) {
  return Math.floor((b - a) / (1000 * 60 * 60 * 24));
}

function AdsenseReviewPage() {
  const [status, setStatus] = useState<ReviewStatus>("getting_ready");
  const [since, setSince] = useState<number>(() => Date.now());
  const [reminderDays, setReminderDays] = useState<number>(5);
  const [probes, setProbes] = useState<ProbeResult[]>([]);
  const [probing, setProbing] = useState(false);
  const [nudge, setNudge] = useState<string | null>(null);

  // ads.txt verifier + editor state
  const [pubId, setPubId] = useState<string>(DEFAULT_PUB_ID);
  const [relation, setRelation] = useState<"DIRECT" | "RESELLER">("DIRECT");
  const [verifying, setVerifying] = useState(false);
  const [verifyResult, setVerifyResult] = useState<null | {
    ok: boolean;
    message: string;
    foundLine?: string;
    checkedAt: number;
  }>(null);
  const [editorCopied, setEditorCopied] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const s = (localStorage.getItem(LS_STATUS) as ReviewStatus | null) ?? "getting_ready";
    const sinceRaw = Number(localStorage.getItem(LS_SINCE) ?? Date.now());
    const days = Number(localStorage.getItem(LS_REMINDER_DAYS) ?? 5);
    setStatus(s);
    setSince(Number.isFinite(sinceRaw) ? sinceRaw : Date.now());
    setReminderDays(Number.isFinite(days) && days > 0 ? days : 5);
    setPubId(localStorage.getItem(LS_PUB_ID) ?? DEFAULT_PUB_ID);
    const rel = localStorage.getItem(LS_RELATION);
    if (rel === "RESELLER" || rel === "DIRECT") setRelation(rel);
    const lv = localStorage.getItem(LS_LAST_VERIFY);
    if (lv) {
      try {
        setVerifyResult(JSON.parse(lv));
      } catch {
        /* ignore */
      }
    }
  }, []);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const now = Date.now();
    const elapsed = daysBetween(since, now);
    const lastNudge = Number(localStorage.getItem(LS_LAST_NUDGE) ?? 0);
    const dueAgain = now - lastNudge > 1000 * 60 * 60 * 24; // once/day max
    if (
      (status === "getting_ready" || status === "requires_review") &&
      elapsed >= reminderDays &&
      dueAgain
    ) {
      setNudge(
        `Your AdSense status has been “${STATUS_META[status].label}” for ${elapsed} day(s). Time to check AdSense.`,
      );
      localStorage.setItem(LS_LAST_NUDGE, String(now));
    }
  }, [status, since, reminderDays]);

  const updateStatus = useCallback((next: ReviewStatus) => {
    setStatus(next);
    const now = Date.now();
    setSince(now);
    if (typeof window !== "undefined") {
      localStorage.setItem(LS_STATUS, next);
      localStorage.setItem(LS_SINCE, String(now));
    }
  }, []);

  // HTML meta tag debug state

  const [innerPath, setInnerPath] = useState<string>("/sessions");
  const [resubmitDays, setResubmitDays] = useState<number>(7);
  const [metaChangedAt, setMetaChangedAt] = useState<number | null>(null);
  const [htmlProbes, setHtmlProbes] = useState<HtmlMetaProbe[]>([]);
  const [htmlProbing, setHtmlProbing] = useState(false);
  const [resubmitNudge, setResubmitNudge] = useState<string | null>(null);

  // Route scan / host compare / snippet / review-requested state
  const [routesText, setRoutesText] = useState<string>(DEFAULT_ROUTES);
  const [routeResults, setRouteResults] = useState<RouteScanResult[]>([]);
  const [routeScanning, setRouteScanning] = useState(false);
  const [hostResults, setHostResults] = useState<RouteScanResult[]>([]);
  const [hostScanning, setHostScanning] = useState(false);
  const [snippetCopied, setSnippetCopied] = useState(false);
  const [reviewRequestedAt, setReviewRequestedAt] = useState<number | null>(null);

  useEffect(() => {
    if (typeof window === "undefined") return;
    setRoutesText(localStorage.getItem(LS_ROUTES) ?? DEFAULT_ROUTES);
    const rq = Number(localStorage.getItem(LS_REVIEW_REQUESTED_AT) ?? 0);
    setReviewRequestedAt(rq > 0 ? rq : null);
  }, []);

  useEffect(() => {
    if (typeof window === "undefined") return;
    setInnerPath(localStorage.getItem(LS_INNER_PATH) ?? "/sessions");
    const rd = Number(localStorage.getItem(LS_RESUBMIT_DAYS) ?? 7);
    setResubmitDays(Number.isFinite(rd) && rd > 0 ? rd : 7);
    const mc = Number(localStorage.getItem(LS_META_CHANGED_AT) ?? 0);
    setMetaChangedAt(mc > 0 ? mc : null);
  }, []);

  useEffect(() => {
    if (typeof window === "undefined" || !metaChangedAt) return;
    const elapsed = daysBetween(metaChangedAt, Date.now());
    if (elapsed >= resubmitDays) {
      setResubmitNudge(
        `It's been ${elapsed} day(s) since you changed the AdSense meta tag. Re-submit your site for verification in AdSense.`,
      );
    }
  }, [metaChangedAt, resubmitDays]);

  // Dynamically keep the live <meta name="google-adsense-account"> in sync with the saved publisher ID
  useEffect(() => {
    if (typeof document === "undefined" || !pubId) return;
    const sel = 'meta[name="google-adsense-account"]';
    let el = document.querySelector<HTMLMetaElement>(sel);
    const expected = pubId.startsWith("ca-") ? pubId : `ca-${pubId}`;
    if (!el) {
      el = document.createElement("meta");
      el.setAttribute("name", "google-adsense-account");
      document.head.appendChild(el);
    }
    if (el.getAttribute("content") !== expected) {
      el.setAttribute("content", expected);
    }
  }, [pubId]);

  const saveInnerPath = useCallback((next: string) => {
    setInnerPath(next);
    if (typeof window !== "undefined") localStorage.setItem(LS_INNER_PATH, next);
  }, []);

  const saveResubmitDays = useCallback((n: number) => {
    setResubmitDays(n);
    if (typeof window !== "undefined") localStorage.setItem(LS_RESUBMIT_DAYS, String(n));
  }, []);

  const markMetaChangedNow = useCallback(() => {
    const now = Date.now();
    setMetaChangedAt(now);
    setResubmitNudge(null);
    if (typeof window !== "undefined") localStorage.setItem(LS_META_CHANGED_AT, String(now));
  }, []);

  const runHtmlProbes = useCallback(async () => {
    setHtmlProbing(true);
    const origin = typeof window !== "undefined" ? window.location.origin : "";
    const urls = [
      `${origin}/`,
      `${origin}${innerPath.startsWith("/") ? innerPath : `/${innerPath}`}`,
    ];
    const results = await Promise.all(urls.map((u) => probeHtmlForMeta(u, pubId)));
    setHtmlProbes(results);
    setHtmlProbing(false);
  }, [innerPath, pubId]);

  const openCandidates = useCallback(() => {
    if (typeof window === "undefined") return;
    const origin = window.location.origin;
    window.open(`${origin}/`, "_blank", "noopener,noreferrer");
    const p = innerPath.startsWith("/") ? innerPath : `/${innerPath}`;
    window.open(`${origin}${p}`, "_blank", "noopener,noreferrer");
  }, [innerPath]);

  const updateReminderDays = useCallback((n: number) => {
    setReminderDays(n);
    if (typeof window !== "undefined") localStorage.setItem(LS_REMINDER_DAYS, String(n));
  }, []);

  const runProbes = useCallback(async () => {
    setProbing(true);
    const origin = typeof window !== "undefined" ? window.location.origin : "";
    const urls = [`${origin}/ads.txt`, `${origin}/robots.txt`, `${origin}/sitemap.xml`];
    const results = await Promise.all(urls.map(probe));
    setProbes(results);
    setProbing(false);
  }, []);

  const verifyAdsTxt = useCallback(async () => {
    setVerifying(true);
    try {
      const origin = typeof window !== "undefined" ? window.location.origin : "";
      const res = await fetch(`${origin}/ads.txt`, { cache: "no-store" });
      const text = await res.text();
      const lines = text
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean);
      const needle = `${pubId}, ${relation}`.toLowerCase();
      const found = lines.find(
        (l) => l.toLowerCase().includes("google.com") && l.toLowerCase().includes(needle),
      );
      const result = {
        ok: Boolean(found),
        message: found
          ? `Confirmed: ${pubId} ${relation} line is live.`
          : `Not found: no line with ${pubId} ${relation} in /ads.txt (HTTP ${res.status}).`,
        foundLine: found,
        checkedAt: Date.now(),
      };
      setVerifyResult(result);
      if (typeof window !== "undefined")
        localStorage.setItem(LS_LAST_VERIFY, JSON.stringify(result));
    } catch (err) {
      const result = {
        ok: false,
        message: `Fetch failed: ${err instanceof Error ? err.message : String(err)}`,
        checkedAt: Date.now(),
      };
      setVerifyResult(result);
    } finally {
      setVerifying(false);
    }
  }, [pubId, relation]);

  const savePubId = useCallback((next: string) => {
    setPubId(next);
    if (typeof window !== "undefined") {
      localStorage.setItem(LS_PUB_ID, next);
      const now = Date.now();
      localStorage.setItem(LS_META_CHANGED_AT, String(now));
      setMetaChangedAt(now);
      setResubmitNudge(null);
    }
  }, []);

  const saveRelation = useCallback((next: "DIRECT" | "RESELLER") => {
    setRelation(next);
    if (typeof window !== "undefined") localStorage.setItem(LS_RELATION, next);
  }, []);

  const adsTxtContent = buildAdsTxtLine(pubId, relation) + "\n";

  const copyAdsTxt = useCallback(async () => {
    if (typeof navigator === "undefined" || !navigator.clipboard) return;
    await navigator.clipboard.writeText(adsTxtContent);
    setEditorCopied(true);
    window.setTimeout(() => setEditorCopied(false), 1800);
  }, [adsTxtContent]);

  const downloadAdsTxt = useCallback(() => {
    if (typeof window === "undefined") return;
    const blob = new Blob([adsTxtContent], { type: "text/plain" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "ads.txt";
    a.click();
    URL.revokeObjectURL(url);
  }, [adsTxtContent]);

  const expectedClient = pubId.startsWith("ca-") ? pubId : `ca-${pubId}`;
  const adsenseSnippet = `<meta name="google-adsense-account" content="${expectedClient}">
<script async src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${expectedClient}"
     crossorigin="anonymous"></script>`;

  const saveRoutesText = useCallback((next: string) => {
    setRoutesText(next);
    if (typeof window !== "undefined") localStorage.setItem(LS_ROUTES, next);
  }, []);

  const scanRoutes = useCallback(async () => {
    setRouteScanning(true);
    const origin = typeof window !== "undefined" ? window.location.origin : "";
    const paths = routesText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean)
      .map((p) => (p.startsWith("/") ? p : `/${p}`));
    const results = await Promise.all(paths.map((p) => scanUrlForAdsense(`${origin}${p}`, pubId)));
    setRouteResults(results);
    setRouteScanning(false);
  }, [routesText, pubId]);

  const compareHosts = useCallback(async () => {
    setHostScanning(true);
    const results = await Promise.all(DEFAULT_HOSTS.map((h) => scanUrlForAdsense(`${h}/`, pubId)));
    setHostResults(results);
    setHostScanning(false);
  }, [pubId]);

  const copySnippet = useCallback(async () => {
    if (typeof navigator === "undefined" || !navigator.clipboard) return;
    await navigator.clipboard.writeText(adsenseSnippet);
    setSnippetCopied(true);
    window.setTimeout(() => setSnippetCopied(false), 1800);
  }, [adsenseSnippet]);

  const markReviewRequested = useCallback(() => {
    const now = Date.now();
    setReviewRequestedAt(now);
    if (typeof window !== "undefined") localStorage.setItem(LS_REVIEW_REQUESTED_AT, String(now));
  }, []);

  const clearReviewRequested = useCallback(() => {
    setReviewRequestedAt(null);
    if (typeof window !== "undefined") localStorage.removeItem(LS_REVIEW_REQUESTED_AT);
  }, []);

  const reviewDaysElapsed = reviewRequestedAt ? daysBetween(reviewRequestedAt, Date.now()) : null;

  const elapsed = daysBetween(since, Date.now());
  const meta = STATUS_META[status];

  return (
    <main className="min-h-screen bg-zinc-950 text-zinc-100 px-4 pt-6 pb-[calc(var(--bottom-nav-h,0px)+1.5rem)]">
      <div className="mx-auto max-w-2xl space-y-6">
        <header>
          <h1 className="text-2xl font-semibold">AdSense Review Tracker</h1>
          <p className="text-sm text-zinc-400 mt-1">
            Track approval status, get reminders, and verify what AdSense crawlers can reach.
          </p>
        </header>

        {nudge && (
          <div
            role="alert"
            className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-sm text-amber-200 flex items-start justify-between gap-3"
          >
            <span>{nudge}</span>
            <button
              type="button"
              onClick={() => setNudge(null)}
              className="text-amber-200/80 hover:text-amber-100"
              aria-label="Dismiss reminder"
            >
              ✕
            </button>
          </div>
        )}

        <section className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-4 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-medium">Current status</h2>
            <span className={`px-2 py-1 rounded-md text-xs border ${meta.tone}`}>{meta.label}</span>
          </div>
          <p className="text-sm text-zinc-300">{meta.explainer}</p>
          <p className="text-xs text-muted-foreground">
            Marked {elapsed} day(s) ago · since {new Date(since).toLocaleDateString()}
          </p>

          {/* FR-002 Mandatory Explainer Notice */}
          <div
            data-testid="adsense-review-preview-explainer"
            className="rounded-lg border border-sky-500/40 bg-sky-500/10 p-3 text-xs text-sky-200 space-y-1.5"
          >
            <p className="font-semibold flex items-center gap-1.5">
              <span>ℹ️</span> Pre-approval notice: Blank ad units are expected
            </p>
            <p className="text-[11px] text-zinc-300 leading-relaxed">
              Ad units on /play and other app surfaces will remain blank until Google AdSense finishes
              reviewing and approving your domain. This is standard Google AdSense policy behavior and not
              a configuration error.
            </p>
            <div className="pt-1">
              <a
                href={ADSENSE_SITES_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="font-medium text-emerald-400 underline hover:text-emerald-300"
              >
                Open Google AdSense Sites Review Dashboard ↗
              </a>
            </div>
          </div>

          <div>
            <label htmlFor="status-select" className="block text-xs text-zinc-400 mb-1">
              Update status
            </label>
            <select
              id="status-select"
              value={status}
              onChange={(e) => updateStatus(e.target.value as ReviewStatus)}
              className="w-full rounded-md bg-zinc-800 border border-zinc-700 px-3 py-2 text-sm"
            >
              {(Object.keys(STATUS_META) as ReviewStatus[]).map((k) => (
                <option key={k} value={k}>
                  {STATUS_META[k].label}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-wrap gap-2">
            <a
              href={ADSENSE_SITES_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center justify-center rounded-md bg-emerald-500 px-3 py-2 text-sm font-medium text-zinc-950 hover:bg-emerald-400"
            >
              Open Request review →
            </a>
            <a
              href={ADSENSE_POLICY_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center justify-center rounded-md border border-zinc-700 px-3 py-2 text-sm font-medium hover:bg-zinc-800"
            >
              Policy center
            </a>
          </div>
        </section>

        <section className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-4 space-y-3">
          <h2 className="text-lg font-medium">Reminder cadence</h2>
          <label htmlFor="days" className="block text-xs text-zinc-400">
            Nudge me after this many days in “Getting ready” or “Requires review”
          </label>
          <input
            id="days"
            type="number"
            min={1}
            max={60}
            value={reminderDays}
            onChange={(e) => updateReminderDays(Math.max(1, Number(e.target.value) || 1))}
            className="w-32 rounded-md bg-zinc-800 border border-zinc-700 px-3 py-2 text-sm"
          />
          <p className="text-xs text-muted-foreground">
            Currently {reminderDays} day(s). Reminders fire at most once per day.
          </p>
        </section>

        <section className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-medium">Crawler accessibility check</h2>
            <button
              type="button"
              onClick={runProbes}
              disabled={probing}
              className="rounded-md bg-zinc-800 border border-zinc-700 px-3 py-1.5 text-xs hover:bg-zinc-700 disabled:opacity-50"
            >
              {probing ? "Checking…" : "Re-check now"}
            </button>
          </div>
          <p className="text-xs text-muted-foreground">
            Verifies HTTP status and a preview of <code>/ads.txt</code>, <code>/robots.txt</code>,
            and <code>/sitemap.xml</code> from this origin.
          </p>
          <ul className="space-y-2">
            {probes.length === 0 && <li className="text-xs text-muted-foreground">No checks run yet.</li>}
            {probes.map((p) => (
              <li
                key={p.url}
                className="rounded-md border border-zinc-800 bg-zinc-950/50 p-3 text-xs space-y-1"
              >
                <div className="flex items-center justify-between gap-2">
                  <a
                    href={p.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-mono truncate hover:underline"
                  >
                    {p.url}
                  </a>
                  <span
                    className={`px-1.5 py-0.5 rounded ${
                      p.ok ? "bg-emerald-500/20 text-emerald-300" : "bg-rose-500/20 text-rose-300"
                    }`}
                  >
                    {p.status ?? "ERR"}
                  </span>
                </div>
                {p.contentType && <div className="text-muted-foreground">{p.contentType}</div>}
                {p.error && <div className="text-rose-400">{p.error}</div>}
                {p.preview && (
                  <pre className="whitespace-pre-wrap break-words text-zinc-400 max-h-32 overflow-auto">
                    {p.preview}
                  </pre>
                )}
              </li>
            ))}
          </ul>
        </section>

        <section className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-medium">Verify ads.txt line</h2>
            <button
              type="button"
              onClick={verifyAdsTxt}
              disabled={verifying}
              className="rounded-md bg-emerald-500 px-3 py-1.5 text-xs font-medium text-zinc-950 hover:bg-emerald-400 disabled:opacity-50"
            >
              {verifying ? "Checking…" : "Verify now"}
            </button>
          </div>
          <p className="text-xs text-muted-foreground">
            Fetches <code>/ads.txt</code> and confirms{" "}
            <code>
              {pubId} {relation}
            </code>{" "}
            is present.
          </p>
          {verifyResult && (
            <div
              className={`rounded-md border p-3 text-xs space-y-1 ${
                verifyResult.ok
                  ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-200"
                  : "border-rose-500/40 bg-rose-500/10 text-rose-200"
              }`}
            >
              <div className="font-medium">{verifyResult.ok ? "✓ Present" : "✗ Missing"}</div>
              <div>{verifyResult.message}</div>
              {verifyResult.foundLine && (
                <pre className="font-mono whitespace-pre-wrap break-words text-zinc-300">
                  {verifyResult.foundLine}
                </pre>
              )}
              <div className="text-muted-foreground">
                Last checked {new Date(verifyResult.checkedAt).toLocaleString()}
              </div>
            </div>
          )}
        </section>

        <section className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-4 space-y-3">
          <h2 className="text-lg font-medium">ads.txt editor</h2>
          <p className="text-xs text-muted-foreground">
            Edit the publisher ID and relationship. Copy or download the file, replace{" "}
            <code>public/ads.txt</code> in your repo, then republish.
          </p>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="pub-id" className="block text-xs text-zinc-400 mb-1">
                Publisher ID
              </label>
              <input
                id="pub-id"
                type="text"
                value={pubId}
                onChange={(e) => savePubId(e.target.value.trim())}
                placeholder="pub-XXXXXXXXXXXXXXXX"
                className="w-full rounded-md bg-zinc-800 border border-zinc-700 px-3 py-2 text-sm font-mono"
              />
            </div>
            <div>
              <label htmlFor="relation" className="block text-xs text-zinc-400 mb-1">
                Relationship
              </label>
              <select
                id="relation"
                value={relation}
                onChange={(e) => saveRelation(e.target.value as "DIRECT" | "RESELLER")}
                className="w-full rounded-md bg-zinc-800 border border-zinc-700 px-3 py-2 text-sm"
              >
                <option value="DIRECT">DIRECT</option>
                <option value="RESELLER">RESELLER</option>
              </select>
            </div>
          </div>
          <pre className="rounded-md border border-zinc-800 bg-zinc-950/70 p-3 text-xs font-mono text-zinc-200 whitespace-pre-wrap break-words">
            {adsTxtContent}
          </pre>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={copyAdsTxt}
              className="rounded-md bg-zinc-800 border border-zinc-700 px-3 py-2 text-xs hover:bg-zinc-700"
            >
              {editorCopied ? "Copied ✓" : "Copy line"}
            </button>
            <button
              type="button"
              onClick={downloadAdsTxt}
              className="rounded-md bg-zinc-800 border border-zinc-700 px-3 py-2 text-xs hover:bg-zinc-700"
            >
              Download ads.txt
            </button>
          </div>
          <div className="rounded-md border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-200">
            Changes to <code>public/ads.txt</code> only go live after a republish — runtime can't
            write to the repo. Update the file in your project, then publish.
          </div>
        </section>

        {resubmitNudge && (
          <div
            role="alert"
            className="rounded-lg border border-sky-500/40 bg-sky-500/10 p-3 text-sm text-sky-200 flex items-start justify-between gap-3"
          >
            <span>{resubmitNudge}</span>
            <button
              type="button"
              onClick={() => setResubmitNudge(null)}
              className="text-sky-200/80 hover:text-sky-100"
              aria-label="Dismiss resubmit reminder"
            >
              ✕
            </button>
          </div>
        )}

        <section className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-4 space-y-3">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <h2 className="text-lg font-medium">Rendered HTML meta check</h2>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={openCandidates}
                className="rounded-md bg-zinc-800 border border-zinc-700 px-3 py-1.5 text-xs hover:bg-zinc-700"
              >
                Open URLs ↗
              </button>
              <button
                type="button"
                onClick={runHtmlProbes}
                disabled={htmlProbing}
                className="rounded-md bg-emerald-500 px-3 py-1.5 text-xs font-medium text-zinc-950 hover:bg-emerald-400 disabled:opacity-50"
              >
                {htmlProbing ? "Fetching…" : "Fetch HTML & verify meta"}
              </button>
            </div>
          </div>
          <p className="text-xs text-muted-foreground">
            Fetches the rendered HTML for your homepage and one inner page, then confirms{" "}
            <code>&lt;meta name="google-adsense-account"&gt;</code> contains <code>{pubId}</code>.
          </p>
          <div>
            <label htmlFor="inner-path" className="block text-xs text-zinc-400 mb-1">
              Inner page path
            </label>
            <input
              id="inner-path"
              type="text"
              value={innerPath}
              onChange={(e) => saveInnerPath(e.target.value)}
              placeholder="/sessions"
              className="w-full rounded-md bg-zinc-800 border border-zinc-700 px-3 py-2 text-sm font-mono"
            />
          </div>
          <ul className="space-y-2">
            {htmlProbes.length === 0 && (
              <li className="text-xs text-muted-foreground">No HTML probes run yet.</li>
            )}
            {htmlProbes.map((p) => (
              <li
                key={p.url}
                className="rounded-md border border-zinc-800 bg-zinc-950/50 p-3 text-xs space-y-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <a
                    href={p.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-mono truncate hover:underline"
                  >
                    {p.url}
                  </a>
                  <span
                    className={`px-1.5 py-0.5 rounded ${
                      p.ok ? "bg-emerald-500/20 text-emerald-300" : "bg-rose-500/20 text-rose-300"
                    }`}
                  >
                    {p.status ?? "ERR"}
                  </span>
                </div>
                {p.error && <div className="text-rose-400">{p.error}</div>}
                <div className={`font-medium ${p.found ? "text-emerald-300" : "text-rose-300"}`}>
                  {p.found
                    ? `✓ Meta tag present (${p.matchedContent})`
                    : p.matchedContent
                      ? `✗ Meta found but content is ${p.matchedContent}`
                      : "✗ google-adsense-account meta tag not found"}
                </div>
                {p.snippet && (
                  <pre className="whitespace-pre-wrap break-words text-zinc-400 max-h-40 overflow-auto rounded bg-black/40 p-2 border border-zinc-800">
                    {p.snippet}
                  </pre>
                )}
              </li>
            ))}
          </ul>
        </section>

        <section className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-4 space-y-3">
          <h2 className="text-lg font-medium">Re-submit reminder</h2>
          <p className="text-xs text-muted-foreground">
            Nudge me to re-submit AdSense verification after I change the publisher ID for this many
            days.
          </p>
          <div className="flex items-center gap-3 flex-wrap">
            <input
              type="number"
              min={1}
              max={60}
              value={resubmitDays}
              onChange={(e) => saveResubmitDays(Math.max(1, Number(e.target.value) || 1))}
              className="w-24 rounded-md bg-zinc-800 border border-zinc-700 px-3 py-2 text-sm"
              aria-label="Resubmit reminder days"
            />
            <span className="text-xs text-muted-foreground">day(s)</span>
            <button
              type="button"
              onClick={markMetaChangedNow}
              className="rounded-md bg-zinc-800 border border-zinc-700 px-3 py-2 text-xs hover:bg-zinc-700"
            >
              Mark meta tag changed now
            </button>
          </div>
          <p className="text-xs text-muted-foreground">
            {metaChangedAt
              ? `Last meta change: ${new Date(metaChangedAt).toLocaleString()} (${daysBetween(metaChangedAt, Date.now())} day(s) ago)`
              : "No meta change recorded yet."}
          </p>
        </section>

        <section className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-4 space-y-3">
          <h2 className="text-lg font-medium">Republish checklist</h2>
          <p className="text-xs text-muted-foreground">
            “Republish” pushes the latest preview build to your live domain. Frontend assets like{" "}
            <code>ads.txt</code> only update after this step.
          </p>
          <ol className="space-y-2 text-sm text-zinc-300 list-decimal pl-5">
            <li>
              Confirm <code>public/ads.txt</code> matches the editor output above.
            </li>
            <li>
              Open the Lovable editor and click <strong>Publish</strong> (top-right).
            </li>
            <li>Wait ~30–60 seconds for the build to deploy to your live domain.</li>
            <li>
              Run <strong>Verify now</strong> above to confirm the line is reachable.
            </li>
            <li>
              In AdSense, click <strong>Request review</strong> once verification passes.
            </li>
          </ol>
          <div className="rounded-md border border-zinc-800 bg-zinc-950/50 p-3 text-xs text-zinc-400 space-y-1">
            <div>
              <strong className="text-zinc-200">Deploy:</strong> ~30–60s after Publish.
            </div>
            <div>
              <strong className="text-zinc-200">AdSense recrawl:</strong> typically 24–48 hours,
              sometimes up to 2 weeks.
            </div>
            <div>
              <strong className="text-zinc-200">Full review:</strong> 2–4 weeks for new sites.
            </div>
          </div>
        </section>

        <section className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-4 space-y-3">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <h2 className="text-lg font-medium">Route-by-route scanner</h2>
            <button
              type="button"
              onClick={scanRoutes}
              disabled={routeScanning}
              className="rounded-md bg-emerald-500 px-3 py-1.5 text-xs font-medium text-zinc-950 hover:bg-emerald-400 disabled:opacity-50"
            >
              {routeScanning ? "Scanning…" : "Scan all routes"}
            </button>
          </div>
          <p className="text-xs text-muted-foreground">
            Fetches each path from this origin and confirms both the AdSense loader script and the
            <code> google-adsense-account </code> meta tag are present.
          </p>
          <textarea
            value={routesText}
            onChange={(e) => saveRoutesText(e.target.value)}
            rows={6}
            spellCheck={false}
            aria-label="Routes to scan, one per line"
            className="w-full rounded-md bg-zinc-800 border border-zinc-700 px-3 py-2 text-xs font-mono"
          />
          <ul className="space-y-2">
            {routeResults.length === 0 && (
              <li className="text-xs text-muted-foreground">No scan run yet.</li>
            )}
            {routeResults.map((r) => {
              const both = r.hasMeta && r.hasScript;
              return (
                <li
                  key={r.url}
                  className="rounded-md border border-zinc-800 bg-zinc-950/50 p-3 text-xs space-y-1"
                >
                  <div className="flex items-center justify-between gap-2">
                    <a
                      href={r.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="font-mono truncate hover:underline"
                    >
                      {r.url}
                    </a>
                    <span
                      className={`px-1.5 py-0.5 rounded ${
                        both ? "bg-emerald-500/20 text-emerald-300" : "bg-rose-500/20 text-rose-300"
                      }`}
                    >
                      {r.status ?? "ERR"}
                    </span>
                  </div>
                  <div className="flex gap-3">
                    <span className={r.hasMeta ? "text-emerald-300" : "text-rose-300"}>
                      {r.hasMeta ? "✓ meta" : "✗ meta"}
                    </span>
                    <span className={r.hasScript ? "text-emerald-300" : "text-rose-300"}>
                      {r.hasScript ? "✓ script" : "✗ script"}
                    </span>
                  </div>
                  {r.error && <div className="text-rose-400">{r.error}</div>}
                </li>
              );
            })}
          </ul>
        </section>

        <section className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-4 space-y-3">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <h2 className="text-lg font-medium">Apex vs www host check</h2>
            <button
              type="button"
              onClick={compareHosts}
              disabled={hostScanning}
              className="rounded-md bg-emerald-500 px-3 py-1.5 text-xs font-medium text-zinc-950 hover:bg-emerald-400 disabled:opacity-50"
            >
              {hostScanning ? "Checking…" : "Compare hosts"}
            </button>
          </div>
          <p className="text-xs text-muted-foreground">
            Tests <code>ilwirsports.app</code> and <code>www.ilwirsports.app</code> to find which
            hostname returns the exact <code>{expectedClient}</code> meta tag and loader script.
            Cross-origin fetches may be blocked by CORS — failures here usually mean the host is
            reachable but blocks browser fetches, so retry with the route scanner from each host.
          </p>
          <ul className="space-y-2">
            {hostResults.length === 0 && (
              <li className="text-xs text-muted-foreground">No host check run yet.</li>
            )}
            {hostResults.map((r) => {
              const both = r.hasMeta && r.hasScript;
              return (
                <li
                  key={r.url}
                  className="rounded-md border border-zinc-800 bg-zinc-950/50 p-3 text-xs space-y-1"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono truncate">{r.url}</span>
                    <span
                      className={`px-1.5 py-0.5 rounded ${
                        both ? "bg-emerald-500/20 text-emerald-300" : "bg-rose-500/20 text-rose-300"
                      }`}
                    >
                      {r.status ?? "ERR"}
                    </span>
                  </div>
                  <div className="flex gap-3">
                    <span className={r.hasMeta ? "text-emerald-300" : "text-rose-300"}>
                      {r.hasMeta ? `✓ meta (${r.matchedContent})` : "✗ meta"}
                    </span>
                    <span className={r.hasScript ? "text-emerald-300" : "text-rose-300"}>
                      {r.hasScript ? "✓ script" : "✗ script"}
                    </span>
                  </div>
                  {r.error && <div className="text-rose-400">{r.error}</div>}
                </li>
              );
            })}
          </ul>
        </section>

        <section className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-4 space-y-3">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <h2 className="text-lg font-medium">Verification snippet (paste into AdSense)</h2>
            <button
              type="button"
              onClick={copySnippet}
              className="rounded-md bg-zinc-800 border border-zinc-700 px-3 py-1.5 text-xs hover:bg-zinc-700"
            >
              {snippetCopied ? "Copied ✓" : "Copy snippet"}
            </button>
          </div>
          <p className="text-xs text-muted-foreground">
            This is the exact pair your site currently serves in <code>&lt;head&gt;</code> for
            client <code>{expectedClient}</code>. Both lines are already live — paste either into
            AdSense if asked.
          </p>
          <pre className="rounded-md border border-zinc-800 bg-zinc-950/70 p-3 text-xs font-mono text-zinc-200 whitespace-pre-wrap break-words">
            {adsenseSnippet}
          </pre>
        </section>

        <section className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-4 space-y-3">
          <h2 className="text-lg font-medium">Request review tracker</h2>
          <p className="text-xs text-muted-foreground">
            Record the moment you clicked <strong>Request review</strong> in AdSense to see how long
            verification has been pending.
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={markReviewRequested}
              className="rounded-md bg-emerald-500 px-3 py-2 text-xs font-medium text-zinc-950 hover:bg-emerald-400"
            >
              I just clicked Request review
            </button>
            {reviewRequestedAt && (
              <button
                type="button"
                onClick={clearReviewRequested}
                className="rounded-md bg-zinc-800 border border-zinc-700 px-3 py-2 text-xs hover:bg-zinc-700"
              >
                Clear
              </button>
            )}
          </div>
          {reviewRequestedAt && reviewDaysElapsed !== null ? (
            <div className="rounded-md border border-zinc-800 bg-zinc-950/50 p-3 text-xs space-y-2">
              <div className="text-zinc-300">
                Requested {new Date(reviewRequestedAt).toLocaleString()} ·{" "}
                <strong>{reviewDaysElapsed} day(s) ago</strong>
              </div>
              <ul className="space-y-1 text-zinc-400">
                <li className={reviewDaysElapsed >= 1 ? "text-emerald-300" : ""}>
                  Crawler recheck window: 24–48 hours{" "}
                  {reviewDaysElapsed >= 2 ? "✓ passed" : "(in progress)"}
                </li>
                <li className={reviewDaysElapsed >= 7 ? "text-emerald-300" : ""}>
                  Typical decision window: 7 days{" "}
                  {reviewDaysElapsed >= 7 ? "✓ passed" : "(in progress)"}
                </li>
                <li className={reviewDaysElapsed >= 14 ? "text-amber-300" : ""}>
                  Slow review window: up to 14 days{" "}
                  {reviewDaysElapsed >= 14 ? "⚠ exceeded — re-check Policy center" : ""}
                </li>
                <li className={reviewDaysElapsed >= 28 ? "text-rose-300" : ""}>
                  Maximum stated window: 2–4 weeks{" "}
                  {reviewDaysElapsed >= 28 ? "✗ exceeded — request review again" : ""}
                </li>
              </ul>
            </div>
          ) : (
            <p className="text-xs text-muted-foreground">No request recorded yet.</p>
          )}
        </section>
      </div>
    </main>
  );
}
