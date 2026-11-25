import { createFileRoute, Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link2, RefreshCw, CheckCircle2, XCircle, Copy, Check } from "lucide-react";
import { toast } from "sonner";
import { getMcpConnectionStatus, type McpConnectionStatus } from "@/lib/mcp-connect.functions";
import { copyTextWithFallback } from "@/lib/clipboard";
import { useAuth } from "@/lib/auth";
import { MCP_SERVER_URL } from "@/lib/mcp-url";
import { validateAskSearch } from "@/lib/ask-ilwir/deep-link";

const STATUS_CACHE_KEY = "ilwir.mcpConnectionStatus.v1";
type ActorStatus = { actorId: string; actorRevision: number; data: McpConnectionStatus };
type CachedStatus = Omit<ActorStatus, "data"> & {
  data: McpConnectionStatus | null;
  error: boolean;
  at: number;
};
function readCachedStatus(actorId: string, actorRevision: number): CachedStatus | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(STATUS_CACHE_KEY);
    const value: unknown = raw ? JSON.parse(raw) : null;
    if (!value || typeof value !== "object" || Array.isArray(value)) return null;
    const cached = value as Record<string, unknown>;
    // Reject old unbound entries and another account/login generation.
    if (
      cached.actorId !== actorId ||
      cached.actorRevision !== actorRevision ||
      typeof cached.error !== "boolean" ||
      typeof cached.at !== "number" ||
      !Number.isFinite(cached.at)
    )
      return null;
    if (cached.data !== null) {
      if (!cached.data || typeof cached.data !== "object" || Array.isArray(cached.data))
        return null;
      const data = cached.data as Record<string, unknown>;
      if (
        typeof data.connected !== "boolean" ||
        typeof data.consents !== "number" ||
        !Number.isSafeInteger(data.consents) ||
        data.consents < 0 ||
        !Array.isArray(data.activeClients)
      )
        return null;
    }
    return cached as CachedStatus;
  } catch {
    return null;
  }
}
function writeCachedStatus(v: CachedStatus) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STATUS_CACHE_KEY, JSON.stringify(v));
  } catch {
    /* ignore */
  }
}

export const Route = createFileRoute("/ask-ilwir")({
  head: () => ({
    meta: [
      { title: "Ask ILWIR — Your Premium Player Assistant" },
      {
        name: "description",
        content:
          "Ask ILWIR finds the session, shows the venue, remembers your QR check-in, and keeps you match-day ready. Connected to your real ILWIR account.",
      },
      { property: "og:title", content: "Ask ILWIR — Your Premium Player Assistant" },
      { property: "og:description", content: "Find the session. Show up ready. Earn it." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  // 026 T038: `?chat=open` opens the pill's sheet on a cold load; the pill
  // reads the same string. `?setup=assistant` scrolls the setup block into
  // view. Unknown values are dropped, never an error — this page is public.
  validateSearch: validateAskSearch,
  component: AskIlwirPage,
});

const CAPABILITIES: ReadonlyArray<{
  group: string;
  items: ReadonlyArray<{ q: string; note: string }>;
}> = [
  {
    group: "Find & join",
    items: [
      {
        q: "Find me a futsal session near KL tonight.",
        note: "Real public sessions with spots left.",
      },
      { q: "Can I still join this match?", note: "Preview before you confirm — no silent joins." },
      { q: "Find clubs for badminton.", note: "Real ILWIR clubs by city and sport." },
      {
        q: "Find tournaments I can join.",
        note: "Leagues, tournaments, flex ladders — real ones only.",
      },
    ],
  },
  {
    group: "Match-day ready",
    items: [
      { q: "What time should I arrive?", note: "15-min-early arrival plan." },
      { q: "Where is the venue?", note: "Venue name, address, and OSM directions." },
      {
        q: "Have I checked in for this session?",
        note: "Live QR check-in status with the next step.",
      },
      { q: "What do I need before check-in?", note: "QR, fee, modest kit, water." },
    ],
  },
  {
    group: "Deen & progress",
    items: [
      {
        q: "Is there a mosque nearby?",
        note: "Qibla bearing + nearest mosque from OpenStreetMap.",
      },
      { q: "Show my XP and next level.", note: "Live XP, tier, streaks, next move." },
      { q: "What sessions am I joining this week?", note: "Every joined and hosted session." },
      { q: "What did I unlock this week?", note: "Orders, boosts, achievements." },
    ],
  },
];

const CANVA_CAROUSEL: ReadonlyArray<{
  slide: number;
  headline: string;
  body: string;
  cta: string;
}> = [
  {
    slide: 1,
    headline: "Meet Ask ILWIR.",
    body: "Your premium player assistant. Built for real players, real sessions, real venues.",
    cta: "Swipe →",
  },
  {
    slide: 2,
    headline: "Find the session.",
    body: "“Find me a futsal session near KL tonight.” Real sessions. Real spots. No fake listings.",
    cta: "Swipe →",
  },
  {
    slide: 3,
    headline: "Show up ready.",
    body: "Arrival time. Venue directions. QR check-in status. Nearest mosque. All in one place.",
    cta: "Swipe →",
  },
  {
    slide: 4,
    headline: "Earn it.",
    body: "XP, boosts, streaks and validation — the honest way. No ego. No shortcuts.",
    cta: "Swipe →",
  },
  {
    slide: 5,
    headline: "Safe by design.",
    body: "Ask ILWIR never joins or leaves a session silently. Every action needs your confirmation.",
    cta: "Swipe →",
  },
  {
    slide: 6,
    headline: "Ask ILWIR.",
    body: "Connect from Claude, ChatGPT or Cursor. Your account. Your data. Your game.",
    cta: "Try it →",
  },
];

const UGC_SCRIPTS: ReadonlyArray<{
  id: string;
  title: string;
  hook: string;
  beats: ReadonlyArray<string>;
  cta: string;
}> = [
  {
    id: "ugc-1",
    title: "The 15-second find",
    hook: "POV: it's 6pm, you want to ball but every group chat is dead.",
    beats: [
      "Open Ask ILWIR.",
      "'Find me a futsal session near me tonight.'",
      "Real session, 4 spots left, 12 mins away.",
      "Confirm → QR ready.",
    ],
    cta: "Ask ILWIR. Find the session. Show up ready. Earn it.",
  },
  {
    id: "ugc-2",
    title: "Never miss check-in",
    hook: "Ever paid for a session and forgotten to check in?",
    beats: [
      "Open Ask ILWIR.",
      "'Have I checked in for tonight?'",
      "Status: pending. Next step: scan your QR at the venue.",
      "Scan → validated → XP unlocked.",
    ],
    cta: "No ghost sessions. Only real reps.",
  },
  {
    id: "ugc-3",
    title: "Prayer-aware players",
    hook: "The one thing no other sports app does for us.",
    beats: [
      "Open Ask ILWIR before the match.",
      "'Is there a mosque nearby the venue?'",
      "Qibla bearing + nearest mosque, straight from OpenStreetMap.",
      "Pray. Play. Repeat.",
    ],
    cta: "Iman · Leadership · Workrate · Ikhlas · Respect.",
  },
  {
    id: "ugc-4",
    title: "One tap, full brief",
    hook: "Stop scrolling five apps to prep for a match.",
    beats: [
      "Open Ask ILWIR.",
      "'Give me the brief for this session.'",
      "What, when, where, spots, fee, QR, prayer, next step.",
      "Everything the player needs — nothing the player doesn't.",
    ],
    cta: "The premium player assistant.",
  },
  {
    id: "ugc-5",
    title: "From Claude to court",
    hook: "Yes — you can literally ask ChatGPT or Claude to run your sports life.",
    beats: [
      "Connect Ask ILWIR as an MCP tool in Claude / ChatGPT / Cursor.",
      "'Show me the sessions I'm joining this week.'",
      "Real sessions from your real ILWIR account.",
      "Approve any action. Nothing silent.",
    ],
    cta: "Your assistant. Your account. Your game.",
  },
];

const PILLARS = ["Iman", "Leadership", "Workrate", "Ikhlas", "Respect"];

function AskIlwirPage() {
  const search = Route.useSearch();
  useEffect(() => {
    if (search.setup !== "assistant") return;
    const el = document.getElementById("assistant-setup");
    el?.scrollIntoView?.({ block: "center", behavior: "smooth" });
    el?.focus?.();
  }, [search.setup]);
  return (
    <main className="min-h-dvh bg-background pb-24 text-pearl">
      <section className="relative overflow-hidden px-5 pt-10 pb-8">
        <div className="mx-auto max-w-3xl">
          <p className="text-[10px] font-semibold uppercase tracking-[0.35em] text-emerald-glow">
            Ask ILWIR
          </p>
          <h1 className="mt-2 font-display text-4xl font-bold leading-tight md:text-5xl">
            Ask ILWIR. Find the session. Show up ready. Earn it.
          </h1>
          <p className="mt-4 max-w-2xl text-base text-pearl/75">
            Your premium player assistant — connected to your real ILWIR account. No ego. No noise.
            Just the next move.
          </p>
          <div className="mt-5 flex flex-wrap gap-2">
            {PILLARS.map((p) => (
              <span
                key={p}
                className="rounded-full border border-emerald-glow/30 bg-emerald-glow/5 px-3 py-1 text-xs font-semibold text-emerald-glow"
              >
                {p}
              </span>
            ))}
          </div>
          <div className="mt-6 flex flex-col items-stretch gap-3 sm:flex-row sm:flex-wrap sm:items-center">
            <Link
              to="/connect"
              className="inline-flex items-center justify-center gap-2 rounded-full border border-emerald-glow/40 bg-emerald-glow/10 px-4 py-2 text-sm font-semibold text-emerald-glow transition hover:bg-emerald-glow/15"
            >
              <Link2 className="h-4 w-4" /> Connect to ChatGPT or Claude
            </Link>
            <AskIlwirConnectionShell>
              <CopyMcpUrlButton />
              <ConnectionStatusBadge />
            </AskIlwirConnectionShell>
          </div>
        </div>
      </section>

      <section aria-labelledby="companion" className="mx-auto max-w-3xl px-5 pb-2">
        <h2 id="companion" className="font-display text-xl font-bold">
          Ask ILWIR, like a teammate
        </h2>
        <ol className="mt-3 grid gap-3 sm:grid-cols-2">
          {[
            ["Find a session", "Ask for futsal near you tonight — real spots, real venues."],
            [
              "Join with confidence",
              "Preview before you confirm. No silent joins, no surprise fees.",
            ],
            [
              "Prepare for match day",
              "Arrival time, venue directions, kit list — all in one brief.",
            ],
            ["Check in with QR", "See your check-in status and the exact next step."],
            ["Respect prayer time", "Nearest mosque + Qibla bearing before the whistle."],
            ["Track XP and levels", "Progress, streaks, and what unlocks next."],
            ["Find clubs, leagues, tournaments", "Real communities and competitions in your city."],
            ["Manage your profile", "Update phone, city, or gender — you confirm every change."],
            ["You stay in control", "Contact info stays private. Every action needs your yes."],
          ].map(([title, body]) => (
            <li key={title} className="rounded-2xl border border-pearl/10 bg-pearl/[0.02] p-4">
              <p className="font-semibold text-pearl">{title}</p>
              <p className="mt-1 text-sm text-pearl/70">{body}</p>
            </li>
          ))}
        </ol>
      </section>

      <section aria-labelledby="capabilities" className="mx-auto max-w-3xl px-5">
        <h2 id="capabilities" className="font-display text-xl font-bold">
          What can Ask ILWIR do?
        </h2>
        <p className="mt-1 text-sm text-pearl/60">
          Grouped by what you'd actually ask — pick a prompt, paste it into your assistant.
        </p>
        <div className="mt-4 space-y-6">
          {CAPABILITIES.map((section) => (
            <div key={section.group}>
              <h3 className="text-xs font-semibold uppercase tracking-[0.25em] text-pearl/50">
                {section.group}
              </h3>
              <ul className="mt-3 grid gap-3 sm:grid-cols-2">
                {section.items.map((p) => (
                  <li key={p.q} className="rounded-2xl border border-pearl/10 bg-pearl/[0.02] p-4">
                    <p className="font-semibold text-pearl">“{p.q}”</p>
                    <p className="mt-1 text-sm text-pearl/70">{p.note}</p>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </section>

      <section aria-labelledby="canva" className="mx-auto mt-12 max-w-3xl px-5">
        <h2 id="canva" className="font-display text-xl font-bold">
          Canva carousel — 6 slides
        </h2>
        <p className="mt-1 text-sm text-pearl/60">
          Drop each slide into your Canva template as-is. Obsidian bg, emerald depth, gold accents.
        </p>
        <ol className="mt-4 grid gap-3 sm:grid-cols-2">
          {CANVA_CAROUSEL.map((s) => (
            <li
              key={s.slide}
              className="rounded-2xl border border-emerald-glow/15 bg-emerald-glow/[0.03] p-4"
            >
              <p className="text-[10px] font-semibold uppercase tracking-[0.3em] text-emerald-glow">
                Slide {s.slide}
              </p>
              <p className="mt-1 font-display text-lg font-bold text-pearl">{s.headline}</p>
              <p className="mt-2 text-sm text-pearl/75">{s.body}</p>
              <p className="mt-2 text-xs font-semibold text-emerald-glow">{s.cta}</p>
            </li>
          ))}
        </ol>
      </section>

      <section aria-labelledby="ugc" className="mx-auto mt-12 max-w-3xl px-5">
        <h2 id="ugc" className="font-display text-xl font-bold">
          5 UGC scripts (Reels / TikTok)
        </h2>
        <p className="mt-1 text-sm text-pearl/60">
          Short, honest, player-first. 15–30 seconds each. No fake stats, no fake crowds.
        </p>
        <div className="mt-4 space-y-4">
          {UGC_SCRIPTS.map((u) => (
            <article key={u.id} className="rounded-2xl border border-pearl/10 bg-pearl/[0.02] p-5">
              <p className="text-[10px] font-semibold uppercase tracking-[0.3em] text-emerald-glow">
                {u.id.toUpperCase()}
              </p>
              <h3 className="mt-1 font-display text-lg font-bold text-pearl">{u.title}</h3>
              <p className="mt-2 text-sm italic text-pearl/75">Hook: {u.hook}</p>
              <ol className="mt-3 list-decimal space-y-1 pl-5 text-sm text-pearl/80">
                {u.beats.map((b, i) => (
                  <li key={i}>{b}</li>
                ))}
              </ol>
              <p className="mt-3 text-sm font-semibold text-emerald-glow">CTA: {u.cta}</p>
            </article>
          ))}
        </div>
      </section>

      <section className="mx-auto mt-10 max-w-3xl rounded-2xl border border-emerald-glow/20 bg-emerald-glow/[0.04] px-5 py-6">
        <h2 className="font-display text-lg font-bold">Safe by design</h2>
        <p className="mt-2 text-sm text-pearl/80">
          Ask ILWIR never joins or leaves a session silently. Every action shows a preview first and
          needs your confirmation. Your data stays yours.
        </p>
      </section>

      <footer className="mx-auto mt-8 max-w-3xl px-5 text-xs text-pearl">
        Powered by the ILWIR MCP · connect from Claude, ChatGPT, Cursor.
      </footer>
    </main>
  );
}

function AskIlwirConnectionShell({ children }: { children: ReactNode }) {
  return (
    <div
      id="assistant-setup"
      tabIndex={-1}
      className="flex scroll-mt-24 flex-col items-stretch gap-2 outline-none sm:flex-row sm:items-center"
    >
      {children}
    </div>
  );
}

function ConnectionStatusBadge() {
  const [mounted, setMounted] = useState(false);
  const [cached, setCached] = useState<CachedStatus | null>(null);
  const { loading, isConfirmedAuthenticated, user, actorRevision } = useAuth();
  const actorId = isConfirmedAuthenticated ? (user?.id ?? null) : null;
  const liveActor = useRef({ actorId, actorRevision, active: false });
  liveActor.current.actorId = actorId;
  liveActor.current.actorRevision = actorRevision;
  const fetchStatus = useServerFn(getMcpConnectionStatus);

  useEffect(() => {
    const binding = liveActor.current;
    binding.active = true;
    setMounted(true);
    setCached(actorId ? readCachedStatus(actorId, actorRevision) : null);
    return () => {
      binding.active = false;
    };
  }, [actorId, actorRevision]);

  const q = useQuery({
    queryKey: ["mcp-connection-status", actorId, actorRevision],
    queryFn: async (): Promise<ActorStatus> => {
      if (!actorId) throw new Error("Connection status requires a signed-in account.");
      return { actorId, actorRevision, data: await fetchStatus({}) };
    },
    retry: 1,
    throwOnError: false,
    enabled: mounted && !loading && !!actorId,
    staleTime: 30_000,
    refetchOnWindowFocus: true,
    refetchInterval: 60_000,
  });

  const currentResult =
    q.data?.actorId === actorId && q.data.actorRevision === actorRevision ? q.data : null;
  const currentCache =
    cached?.actorId === actorId && cached.actorRevision === actorRevision ? cached : null;

  // Persist last successful status / error state across refreshes.
  useEffect(() => {
    if (!mounted || !actorId) return;
    if (q.isError)
      writeCachedStatus({
        actorId,
        actorRevision,
        data: currentResult?.data ?? currentCache?.data ?? null,
        error: true,
        at: Date.now(),
      });
    else if (currentResult) writeCachedStatus({ ...currentResult, error: false, at: Date.now() });
  }, [mounted, actorId, actorRevision, currentResult, currentCache, q.isError]);

  const effective =
    currentResult?.data ?? (currentCache?.error ? null : currentCache?.data) ?? null;
  const connected = mounted && !q.isError && effective?.connected === true;
  const isUnavailable = mounted && (q.isError || (!loading && !isConfirmedAuthenticated));
  const label =
    !mounted || loading || (!!actorId && !effective && !q.isError)
      ? "Checking connection…"
      : !isConfirmedAuthenticated
        ? "Sign in to check connection"
        : q.isError
          ? "Connection status unavailable"
          : connected
            ? `Connected · ${effective?.consents ?? 0} assistant${(effective?.consents ?? 0) === 1 ? "" : "s"}`
            : "Disconnected";
  const Icon = connected ? CheckCircle2 : XCircle;
  const tone = connected
    ? "border-emerald-glow/40 bg-emerald-glow/10 text-emerald-glow"
    : isUnavailable
      ? "border-rose-300/30 bg-rose-400/10 text-rose-100"
      : "border-pearl/20 bg-pearl/5 text-pearl/70";
  const canRetry = mounted && !loading && isConfirmedAuthenticated && !q.isFetching;

  async function retryStatus(e: React.MouseEvent) {
    e.preventDefault();
    e.stopPropagation();
    if (!canRetry) return;
    const result = await q.refetch({ cancelRefetch: false });
    // The click may belong to an account that has since changed or unmounted.
    if (
      !liveActor.current.active ||
      liveActor.current.actorId !== actorId ||
      liveActor.current.actorRevision !== actorRevision
    )
      return;
    if (result.isError) {
      toast.error("Connection check failed", {
        description: "Please try again, or open Connect to reconnect your assistant.",
      });
    } else if (
      result.data?.actorId === actorId &&
      result.data.actorRevision === actorRevision &&
      result.data.data.connected
    ) {
      toast.success("Assistant connection is active");
    } else {
      toast.message("No assistant connected yet", {
        description: "Open Connect and paste the MCP URL into ChatGPT or Claude.",
      });
    }
  }

  return (
    <div
      className={`inline-flex min-h-10 w-full items-center justify-between gap-1 rounded-full border px-3 py-1.5 text-xs font-semibold transition hover:brightness-110 sm:w-auto ${tone}`}
    >
      <Link
        to="/connect"
        aria-label="Open Connect to copy the MCP URL"
        title="Open Connect to copy the MCP URL"
        className="flex min-w-0 flex-1 items-center gap-2"
      >
        <Icon className="h-3.5 w-3.5 shrink-0" />
        <span className="truncate">{label}</span>
      </Link>
      <button
        type="button"
        onClick={retryStatus}
        disabled={!canRetry}
        aria-label="Retry connection status"
        title="Retry connection status"
        className="ml-1 inline-flex h-6 w-6 items-center justify-center rounded-full border border-pearl/20 text-pearl/70 transition hover:bg-pearl/10 disabled:opacity-50"
      >
        <RefreshCw className={`h-3 w-3 ${mounted && q.isFetching ? "animate-spin" : ""}`} />
      </button>
    </div>
  );
}

function CopyMcpUrlButton() {
  const [copied, setCopied] = useState(false);
  const attemptsRef = useRef(0);
  const url = MCP_SERVER_URL;

  async function onCopy() {
    if (!url) {
      toast.error("MCP URL is temporarily unavailable", {
        description: "Retrying automatically — you can also open Connect to copy manually.",
        action: {
          label: "Open Connect",
          onClick: () => {
            window.location.href = "/connect";
          },
        },
      });
      return;
    }
    const ok = await copyTextWithFallback(url);
    if (ok) {
      attemptsRef.current = 0;
      setCopied(true);
      toast.success("MCP URL copied", {
        description: "Paste it into ChatGPT or Claude to connect Ask ILWIR.",
      });
      setTimeout(() => setCopied(false), 1800);
      return;
    }
    attemptsRef.current += 1;
    if (attemptsRef.current < 2) {
      toast.message("Retrying copy…", {
        description: "One more try — grant clipboard access if prompted.",
      });
      setTimeout(() => {
        void onCopy();
      }, 400);
      return;
    }
    toast.error("Couldn't copy MCP URL", {
      description: "Open Connect to copy the URL manually.",
      action: {
        label: "Open Connect",
        onClick: () => {
          window.location.href = "/connect";
        },
      },
    });
  }

  return (
    <button
      type="button"
      onClick={onCopy}
      aria-label="Copy MCP server URL"
      className="inline-flex min-h-10 w-full items-center justify-center gap-2 rounded-full border border-pearl/20 bg-pearl/5 px-3 py-1.5 text-xs font-semibold text-pearl/80 transition hover:bg-pearl/10 sm:w-auto"
    >
      {copied ? (
        <Check className="h-3.5 w-3.5 text-emerald-glow" />
      ) : (
        <Copy className="h-3.5 w-3.5" />
      )}
      <span className="max-w-[220px] truncate">{copied ? "Copied MCP URL" : "Copy MCP URL"}</span>
    </button>
  );
}
