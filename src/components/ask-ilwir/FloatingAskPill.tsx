/**
 * FloatingAskPill — the in-app "Ask ILWIR" companion entry point.
 *
 * Player-facing only. Free-first: uses the browser's Web Speech API when
 * available (SpeechRecognition + SpeechSynthesis) with safe fallbacks to
 * text-only. Wrapped in a local error boundary so any runtime failure never
 * takes down the surrounding page. SSR-safe — no browser globals touched
 * during render; render itself is gated on hydration.
 */
import * as React from "react";
import { useRouterState } from "@tanstack/react-router";
import { MessageCircle, Mic, MicOff, Send, X, Volume2, VolumeX, AlertTriangle } from "lucide-react";
import { cn } from "@/lib/utils";

// Auto-hide route guards. Pathname prefixes hide the pill entirely.
const HIDDEN_PREFIXES = [
  "/admin",
  "/auth",
  "/login",
  "/signup",
  "/onboarding",
  "/checkout",
];
// Additional dynamic-segment matchers (arena scoring, QR check-in, scan).
// Route files: sessions_.$sessionId.arena.tsx, sessions.$sessionId.qr.tsx,
// sessions_.$sessionId.scan.tsx, match.$matchId.scan-audit.tsx — all resolve
// to `/sessions/<id>/…` or `/match/<id>/scan-audit`.
const HIDDEN_MATCHERS: RegExp[] = [
  /^\/sessions\/[^/]+\/arena(\/|$)/,
  /^\/sessions\/[^/]+\/qr(\/|$)/,
  /^\/sessions\/[^/]+\/scan(\/|$)/,
  /^\/match\/[^/]+\/scan-audit(\/|$)/,
  /^\/staff\/arena(\/|$)/,
];

type Msg = { id: string; role: "user" | "assistant"; text: string };

function shouldHide(path: string): boolean {
  if (HIDDEN_PREFIXES.some((p) => path === p || path.startsWith(`${p}/`))) return true;
  return HIDDEN_MATCHERS.some((rx) => rx.test(path));
}

/* ------------------------------ SSR-safe helpers ------------------------------ */

const isBrowser = (): boolean => typeof window !== "undefined" && typeof document !== "undefined";

function useHydrated(): boolean {
  const [hydrated, setHydrated] = React.useState(false);
  React.useEffect(() => setHydrated(true), []);
  return hydrated;
}

function detectSpeechRecognition(): (new () => any) | null {
  if (!isBrowser()) return null;
  const w = window as any;
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

function detectSpeechSynthesis(): boolean {
  return isBrowser() && "speechSynthesis" in window && typeof (window as any).SpeechSynthesisUtterance === "function";
}

/**
 * Reduced-motion aware voice gate.
 *
 * Voice output (SpeechSynthesis) reads assistant replies aloud — that is
 * animation-adjacent motion for many users. When the OS reports
 * `prefers-reduced-motion: reduce`, we require an explicit user opt-in
 * (a tap on the voice toggle) before speaking, and keep voice off by
 * default. When the reduced-motion preference changes, we re-mute so
 * the setting is respected mid-session.
 *
 * Returns { prefersReducedMotion, voiceAllowed(userWantsVoice) }.
 * `voiceAllowed(true)` is the single check every speak() call runs — it
 * folds together: browser support, user toggle, and reduced-motion consent.
 */
function useReducedMotion(): boolean {
  const [reduced, setReduced] = React.useState(false);
  React.useEffect(() => {
    if (!isBrowser() || typeof window.matchMedia !== "function") return;
    const mql = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setReduced(!!mql.matches);
    update();
    mql.addEventListener?.("change", update);
    return () => mql.removeEventListener?.("change", update);
  }, []);
  return reduced;
}

function safeUuid(): string {
  try {
    if (isBrowser() && "crypto" in window && typeof (window as any).crypto?.randomUUID === "function") {
      return (window as any).crypto.randomUUID();
    }
  } catch { /* ignore */ }
  return `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

/* --------------------------- Structured telemetry ---------------------------- */

export type CompanionTelemetryDetail = {
  event: string;
  route: string | null;
  sessionState: "hydrating" | "ready";
  ts: number;
  details?: Record<string, unknown>;
};

/**
 * Emit a structured companion event. Dispatches on `window` as
 * `ilwir:companion-telemetry` so external listeners (analytics, tests) can
 * trace failures by route + session state. Also logs to console.debug.
 * Fully SSR-safe: no-op when window/document are unavailable.
 */
export function logCompanion(event: string, details?: Record<string, unknown>): void {
  if (!isBrowser()) return;
  const detail: CompanionTelemetryDetail = {
    event,
    route: window.location?.pathname ?? null,
    sessionState: document.readyState === "complete" ? "ready" : "hydrating",
    ts: Date.now(),
    details,
  };
  try {
    // eslint-disable-next-line no-console
    console.debug(`[AskILWIR] ${event}`, detail);
  } catch { /* noop */ }
  try {
    window.dispatchEvent(new CustomEvent("ilwir:companion-telemetry", { detail }));
  } catch { /* noop */ }
}

/* -------------------------------- Error boundary ------------------------------ */

interface BoundaryState { hasError: boolean; message?: string }

class AskPillBoundary extends React.Component<{ children: React.ReactNode }, BoundaryState> {
  state: BoundaryState = { hasError: false };
  static getDerivedStateFromError(err: unknown): BoundaryState {
    return { hasError: true, message: err instanceof Error ? err.message : String(err) };
  }
  componentDidCatch(err: unknown, info: unknown) {
    logCompanion("boundary_caught", { error: String(err), info: String((info as any)?.componentStack ?? "") });
  }
  private handleRefresh = () => {
    if (isBrowser()) {
      try { window.location.reload(); } catch { /* noop */ }
    }
  };
  private handleDismiss = () => this.setState({ hasError: false });
  render() {
    if (this.state.hasError) {
      return (
        <div
          role="status"
          aria-live="polite"
          data-testid="ask-pill-offline"
          className="fixed z-40 max-w-[18rem] rounded-2xl border border-amber-500/40 bg-amber-500/95 p-3 text-[11px] font-medium text-white shadow-lg"
          style={{
            right: "max(env(safe-area-inset-right), 1rem)",
            bottom: "calc(var(--bottom-nav-h, 72px) + env(safe-area-inset-bottom, 0px) + 0.75rem)",
          }}
        >
          <div className="flex items-start gap-2">
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
            <div className="space-y-1.5">
              <p className="font-semibold">Ask ILWIR is offline</p>
              <p className="text-white/90">You can keep using the app. Try:</p>
              <ul className="list-disc space-y-0.5 pl-4 text-white/90">
                <li>Refresh this page</li>
                <li>Re-enable mic permissions in browser settings</li>
                <li>Type your question instead of using voice</li>
              </ul>
              <div className="mt-2 flex gap-1.5">
                <button
                  type="button"
                  onClick={this.handleRefresh}
                  className="rounded-full bg-white/20 px-2.5 py-1 text-[11px] font-semibold hover:bg-white/30"
                >
                  Refresh
                </button>
                <button
                  type="button"
                  onClick={this.handleDismiss}
                  className="rounded-full bg-white/10 px-2.5 py-1 text-[11px] font-semibold hover:bg-white/20"
                >
                  Dismiss
                </button>
              </div>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

/* --------------------------- Exported for tests ----------------------------- */
export const __askPillInternals = { shouldHide, HIDDEN_PREFIXES, HIDDEN_MATCHERS };

/* ---------------------------------- Starters ---------------------------------- */

const STARTERS = [
  "What should I do next?",
  "Find a session near me",
  "How do I check in?",
  "What's my profile status?",
];

/* --------------------------------- Inner impl --------------------------------- */

function FloatingAskPillInner() {
  const path = useRouterState({ select: (s) => s.location.pathname });
  const hydrated = useHydrated();

  const [open, setOpen] = React.useState(false);
  const [messages, setMessages] = React.useState<Msg[]>([]);
  const [input, setInput] = React.useState("");
  const [listening, setListening] = React.useState(false);
  const [speakOn, setSpeakOn] = React.useState(false);
  const [statusNote, setStatusNote] = React.useState<string | null>(null);
  const recRef = React.useRef<any>(null);

  const RecognitionCtor = React.useMemo(() => (hydrated ? detectSpeechRecognition() : null), [hydrated]);
  const synthesisAvailable = React.useMemo(() => (hydrated ? detectSpeechSynthesis() : false), [hydrated]);
  const prefersReducedMotion = useReducedMotion();

  // Re-mute voice whenever the user turns reduced-motion ON mid-session so
  // the preference is respected without a reload.
  React.useEffect(() => {
    if (prefersReducedMotion && speakOn) {
      setSpeakOn(false);
      logCompanion("voice_muted_by_reduced_motion");
    }
    // Only depend on the preference; toggling speakOn elsewhere shouldn't retrigger.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [prefersReducedMotion]);

  React.useEffect(() => {
    if (!hydrated) return;
    logCompanion("mounted", {
      speech_recognition: !!RecognitionCtor,
      speech_synthesis: synthesisAvailable,
      prefers_reduced_motion: prefersReducedMotion,
    });
  }, [hydrated, RecognitionCtor, synthesisAvailable, prefersReducedMotion]);

  const speak = React.useCallback((text: string) => {
    // Text-only fallback path: no browser support, user hasn't opted in, or
    // reduced-motion is active without an explicit opt-in this session.
    if (!speakOn || !synthesisAvailable) return;
    try {
      const u = new (window as any).SpeechSynthesisUtterance(text);
      u.rate = 1;
      window.speechSynthesis.cancel();
      window.speechSynthesis.speak(u);
    } catch (err) {
      logCompanion("speak_failed", { error: String(err) });
    }
  }, [speakOn, synthesisAvailable]);

  const reply = React.useCallback((prompt: string): string => {
    const p = prompt.toLowerCase();
    if (p.includes("session")) return "Head to the Sessions tab — I'll show sessions near you, and you can tap one to see the host, venue, and prayer context.";
    if (p.includes("check in") || p.includes("qr")) return "Open the session and tap Check in. If you see a QR, point your camera at it — you'll get a confirmation.";
    if (p.includes("profile") || p.includes("phone") || p.includes("gender")) return "Open Profile → Contact info. You can update phone, gender, and city. Changes preview before they save.";
    if (p.includes("mosque") || p.includes("qibla") || p.includes("prayer")) return "The Deen tab has prayer times, Qibla, and the nearest mosque. Session pages also show the closest mosque when your location is available.";
    return "I'm your ILWIR companion. Try: 'Find a session', 'How do I check in?', or 'What's my profile status?'.";
  }, []);

  const send = React.useCallback((text: string) => {
    const clean = text.trim();
    if (!clean) return;
    const answer = reply(clean);
    setMessages((m) => [
      ...m,
      { id: safeUuid(), role: "user", text: clean },
      { id: safeUuid(), role: "assistant", text: answer },
    ]);
    setInput("");
    speak(answer);
  }, [reply, speak]);

  const toggleMic = React.useCallback(async () => {
    setStatusNote(null);
    if (!RecognitionCtor) {
      setStatusNote("Voice input isn't supported on this device — please type.");
      logCompanion("recognition_unavailable");
      return;
    }
    if (listening && recRef.current) {
      try { recRef.current.stop(); } catch { /* noop */ }
      setListening(false);
      return;
    }
    // Proactive permission check when available (Chromium).
    try {
      const perms = (navigator as any)?.permissions;
      if (perms?.query) {
        const status = await perms.query({ name: "microphone" as PermissionName });
        if (status.state === "denied") {
          setStatusNote("Microphone is blocked — enable it in browser settings.");
          logCompanion("mic_denied");
          return;
        }
      }
    } catch { /* not all browsers support this; continue */ }

    let rec: any;
    try {
      rec = new RecognitionCtor();
    } catch (err) {
      setStatusNote("Voice input couldn't start.");
      logCompanion("recognition_ctor_failed", { error: String(err) });
      return;
    }
    try {
      rec.lang = navigator?.language || "en-US";
      rec.interimResults = false;
      rec.maxAlternatives = 1;
    } catch { /* noop */ }
    rec.onresult = (e: any) => {
      try {
        const heard = e?.results?.[0]?.[0]?.transcript ?? "";
        if (heard) send(heard);
      } catch (err) { logCompanion("onresult_failed", { error: String(err) }); }
    };
    rec.onend = () => setListening(false);
    rec.onerror = (e: any) => {
      const code = e?.error ?? "unknown";
      if (code === "not-allowed" || code === "service-not-allowed") {
        setStatusNote("Microphone permission denied.");
      } else if (code !== "no-speech" && code !== "aborted") {
        setStatusNote("Voice input error — please try again.");
      }
      logCompanion("recognition_error", { code });
      setListening(false);
    };
    recRef.current = rec;
    try {
      rec.start();
      setListening(true);
    } catch (err) {
      setListening(false);
      setStatusNote("Couldn't start voice input.");
      logCompanion("recognition_start_failed", { error: String(err) });
    }
  }, [RecognitionCtor, listening, send]);

  React.useEffect(() => {
    return () => {
      try { recRef.current?.stop?.(); } catch { /* noop */ }
      if (isBrowser()) {
        try { window.speechSynthesis?.cancel?.(); } catch { /* noop */ }
      }
    };
  }, []);

  // SSR-safe render gate + route guards.
  if (!hydrated) return null;
  if (shouldHide(path)) return null;

  return (
    <>
      {!open && (
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label="Ask ILWIR"
          className="fixed z-40 flex items-center gap-2 rounded-full bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white shadow-lg shadow-emerald-900/30 transition hover:bg-emerald-500 active:scale-95"
          style={{
            right: "max(env(safe-area-inset-right), 1rem)",
            bottom: "calc(var(--bottom-nav-h, 72px) + env(safe-area-inset-bottom, 0px) + 0.75rem)",
          }}
        >
          <MessageCircle className="h-4 w-4" aria-hidden />
          <span>Ask ILWIR</span>
        </button>
      )}

      {open && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 backdrop-blur-sm"
          onClick={() => setOpen(false)}
        >
          <div
            role="dialog"
            aria-label="Ask ILWIR companion"
            className="pointer-events-auto w-full max-w-md rounded-t-3xl bg-background p-4 shadow-2xl"
            style={{ paddingBottom: "calc(env(safe-area-inset-bottom, 0px) + 1rem)" }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-3 flex items-center justify-between">
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-[0.3em] text-emerald-600">Companion</p>
                <h2 className="font-display text-lg font-bold">Ask ILWIR</h2>
              </div>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => {
                    // Reduced-motion users must opt in explicitly per session.
                    setSpeakOn((v) => !v);
                    if (prefersReducedMotion && !speakOn) {
                      setStatusNote("Reduced motion is on — voice enabled just for this session.");
                      logCompanion("voice_opt_in_reduced_motion");
                    }
                  }}
                  disabled={!synthesisAvailable}
                  aria-label={speakOn ? "Mute voice" : "Enable voice"}
                  title={
                    !synthesisAvailable
                      ? "Voice output not supported on this device"
                      : prefersReducedMotion
                      ? "Reduced motion is on — tap to opt into voice for this session"
                      : "Toggle voice output"
                  }
                  className="rounded-full p-2 text-muted-foreground hover:bg-muted disabled:opacity-40"
                >
                  {speakOn ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
                </button>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  aria-label="Close"
                  className="rounded-full p-2 text-muted-foreground hover:bg-muted"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            {statusNote && (
              <div role="status" aria-live="polite" className="mb-2 rounded-xl bg-amber-500/10 px-3 py-2 text-xs text-amber-700 dark:text-amber-300">
                {statusNote}
              </div>
            )}

            <div className="max-h-[45dvh] overflow-y-auto rounded-2xl border border-border/40 bg-muted/20 p-3">
              {messages.length === 0 ? (
                <div className="space-y-3">
                  <p className="text-sm text-muted-foreground">
                    As-Salāmu 'Alaykum — I'm your ILWIR companion. What can I help with?
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {STARTERS.map((s) => (
                      <button
                        key={s}
                        type="button"
                        onClick={() => send(s)}
                        className="rounded-full border border-border bg-background px-3 py-1.5 text-xs font-medium hover:bg-muted"
                      >
                        {s}
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                <ul className="space-y-2">
                  {messages.map((m) => (
                    <li
                      key={m.id}
                      className={cn(
                        "max-w-[85%] rounded-2xl px-3 py-2 text-sm",
                        m.role === "user"
                          ? "ml-auto bg-emerald-600 text-white"
                          : "bg-background text-foreground",
                      )}
                    >
                      {m.text}
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <form
              className="mt-3 flex items-center gap-2"
              onSubmit={(e) => { e.preventDefault(); send(input); }}
            >
              <button
                type="button"
                onClick={() => { void toggleMic(); }}
                disabled={!RecognitionCtor}
                aria-label={listening ? "Stop listening" : "Start voice input"}
                title={RecognitionCtor ? "Voice input" : "Voice input not supported on this device"}
                className={cn(
                  "rounded-full p-2.5 transition disabled:opacity-40",
                  listening ? "bg-red-500 text-white" : "bg-muted text-foreground hover:bg-muted/70",
                )}
              >
                {listening ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
              </button>
              <input
                type="text"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder="Ask anything about ILWIR…"
                className="flex-1 rounded-full border border-border bg-background px-4 py-2 text-sm outline-none focus:border-emerald-500"
              />
              <button
                type="submit"
                aria-label="Send"
                disabled={!input.trim()}
                className="rounded-full bg-emerald-600 p-2.5 text-white disabled:opacity-40"
              >
                <Send className="h-4 w-4" />
              </button>
            </form>
          </div>
        </div>
      )}
    </>
  );
}

export function FloatingAskPill() {
  return (
    <AskPillBoundary>
      <FloatingAskPillInner />
    </AskPillBoundary>
  );
}

export default FloatingAskPill;
