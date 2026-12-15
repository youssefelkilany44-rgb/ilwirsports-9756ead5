/**
 * FloatingAskPill — the in-app "Ask ILWIR" companion entry point.
 *
 * Premium polish pass:
 *   - Compact orb (icon + "Ask") on a translucent obsidian-glass surface
 *     with an emerald rim and subtle gold accent. Very brief one-time pulse
 *     via sessionStorage — no constant animation.
 *   - Sheet opens ABOVE the bottom nav using safe-area math and never
 *     covers CTAs. Mode chips + 2-col quick prompts + footer link to
 *     /ask-ilwir/connect. Preview uses 82dvh; conversations expand safely.
 *   - Voice remains opt-in. When speaking we render a small emerald
 *     waveform bar and a gold pulse ring; reduced-motion collapses these
 *     to a static "Speaking" badge. Voice picker appears only when
 *     multiple usable voices are exposed.
 *
 * Player-facing only. SSR-safe — nothing touches window/document during
 * render; render itself gates on hydration. Wrapped in a local error
 * boundary so any runtime failure never takes down the surrounding page.
 */
import * as React from "react";
import { Link, useRouterState } from "@tanstack/react-router";
import {
  MessageCircle,
  Mic,
  MicOff,
  Send,
  X,
  Volume2,
  VolumeX,
  AlertTriangle,
  ExternalLink,
  Languages,
  Maximize2,
  Minimize2,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { useOverlaySuppressed } from "@/lib/overlay-coordinator";
import { useI18n, LOCALES, LOCALE_META, type Locale } from "@/lib/i18n";
import { recognizerLangFor, pickBestVoice } from "@/lib/ask-ilwir/voice-locale";
import { classifyAsk } from "@/lib/ask-ilwir/intent";
import { chipsForIntent, type ReplyChip } from "@/lib/ask-ilwir/reply-chips";
import { homeGuides } from "@/lib/ask-ilwir/guide-cards";
import { AskMessageList, type AskMessage } from "@/components/ask-ilwir/AskMessageList";
import { AskVoicePicker } from "@/components/ask-ilwir/AskVoicePicker";
import { redactRoute, worshipSafeDetails } from "@/lib/privacy/worship-boundary";
import { parseAskDeepLink } from "@/lib/ask-ilwir/deep-link";
import { transcribeAskVoiceFn } from "@/lib/ask-voice-transcribe.functions";

// Auto-hide route guards. Pathname prefixes hide the pill entirely.
// Store + product surfaces own the bottom-right zone with the sticky buy bar,
// trust rail and upsell sheet — the Ask pill collides with the CTA and dilutes
// purchase focus, so it stays hidden across the whole shopping funnel.
const HIDDEN_PREFIXES = [
  "/admin",
  "/auth",
  "/login",
  "/signup",
  "/onboarding",
  "/checkout",
  "/store",
  "/product",
];
// Additional dynamic-segment matchers (arena scoring, QR check-in, scan).
const HIDDEN_MATCHERS: RegExp[] = [
  /^\/sessions\/[^/]+\/arena(\/|$)/,
  /^\/sessions\/[^/]+\/qr(\/|$)/,
  /^\/sessions\/[^/]+\/scan(\/|$)/,
  /^\/match\/[^/]+\/scan-audit(\/|$)/,
  /^\/staff\/arena(\/|$)/,
];

type Msg = AskMessage;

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
  return (
    isBrowser() &&
    "speechSynthesis" in window &&
    typeof (window as any).SpeechSynthesisUtterance === "function"
  );
}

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
    if (
      isBrowser() &&
      "crypto" in window &&
      typeof (window as any).crypto?.randomUUID === "function"
    ) {
      return (window as any).crypto.randomUUID();
    }
  } catch {
    /* ignore */
  }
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

export function logCompanion(event: string, details?: Record<string, unknown>): void {
  if (!isBrowser()) return;
  // 026 T045: worship use is private. On a worship surface the event carries
  // neither the route nor any detail; elsewhere worship-shaped keys are
  // dropped. See `@/lib/privacy/worship-boundary`.
  const here = window.location?.pathname ?? null;
  const detail: CompanionTelemetryDetail = {
    event,
    route: redactRoute(here),
    sessionState: document.readyState === "complete" ? "ready" : "hydrating",
    ts: Date.now(),
    details: worshipSafeDetails(details, here),
  };
  try {
    console.debug(`[AskILWIR] ${event}`, detail);
  } catch {
    /* noop */
  }
  try {
    window.dispatchEvent(new CustomEvent("ilwir:companion-telemetry", { detail }));
  } catch {
    /* noop */
  }
}

/* -------------------------------- Error boundary ------------------------------ */

interface BoundaryState {
  hasError: boolean;
  message?: string;
}

class AskPillBoundary extends React.Component<{ children: React.ReactNode }, BoundaryState> {
  state: BoundaryState = { hasError: false };
  static getDerivedStateFromError(err: unknown): BoundaryState {
    return { hasError: true, message: err instanceof Error ? err.message : String(err) };
  }
  componentDidCatch(err: unknown, info: unknown) {
    logCompanion("boundary_caught", {
      error: String(err),
      info: String((info as any)?.componentStack ?? ""),
    });
  }
  private handleRefresh = () => {
    if (isBrowser()) {
      try {
        window.location.reload();
      } catch {
        /* noop */
      }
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
          className="fixed z-[45] max-w-[18rem] rounded-2xl border border-amber-500/40 bg-amber-500/95 p-3 text-[11px] font-medium text-white shadow-lg"
          style={{
            right: "var(--floating-safe-right, 1rem)",
            bottom:
              "var(--floating-safe-bottom, calc(72px + env(safe-area-inset-bottom, 0px) + 0.75rem))",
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

type Mode = "session" | "match" | "profile" | "deen" | "store";

const MODES: Array<{ id: Mode; label: string }> = [
  { id: "session", label: "Find session" },
  { id: "match", label: "Match day" },
  { id: "profile", label: "Profile" },
  { id: "deen", label: "Deen" },
  { id: "store", label: "Store" },
];

// Every starter must map to an actual registry action, a supported tour, or
// an honest Deen/Store hand-off. We do not infer friends, GPS or trend metrics.
const PROMPTS_BY_MODE: Record<Mode, string[]> = {
  session: [
    "Find upcoming sessions",
    "How do I join a session?",
    "How can I host a session?",
    "How do I check in?",
  ],
  match: [
    "How do I check in?",
    "Where's my QR?",
    "How do I join a session?",
    "Find upcoming sessions",
  ],
  profile: [
    "Show my profile",
    "How do I edit my phone?",
    "How do I join a session?",
    "Find upcoming sessions",
  ],
  deen: ["How do I find a mosque?", "When is Maghrib?", "Show Qibla", "How do I join a session?"],
  store: ["Show my orders", "Where's my receipt?", "How do I edit my profile?", "Find upcoming sessions"],
};

/* ---------------------- Session-persisted UX state -------------------------- */

const SEEN_KEY = "ilwir:ask_pill_seen_v1";
const DISMISS_KEY = "ilwir:ask_pill_dismissed_v1";
const PREFS_KEY = "ilwir:ask_pill_prefs_v1";

type PersistedPrefs = {
  chatLocale?: Locale | null;
  voiceURI?: string | null;
  speakOn?: boolean;
  expanded?: boolean;
};

function readSession(key: string): boolean {
  if (!isBrowser()) return false;
  try {
    return window.sessionStorage.getItem(key) === "1";
  } catch {
    return false;
  }
}
function writeSession(key: string, val: boolean): void {
  if (!isBrowser()) return;
  try {
    if (val) window.sessionStorage.setItem(key, "1");
    else window.sessionStorage.removeItem(key);
  } catch {
    /* noop */
  }
}
function readPrefs(): PersistedPrefs {
  if (!isBrowser()) return {};
  try {
    return JSON.parse(window.localStorage.getItem(PREFS_KEY) || "{}") as PersistedPrefs;
  } catch {
    return {};
  }
}
function writePrefs(patch: PersistedPrefs): void {
  if (!isBrowser()) return;
  try {
    const merged = { ...readPrefs(), ...patch };
    window.localStorage.setItem(PREFS_KEY, JSON.stringify(merged));
  } catch {
    /* noop */
  }
}

/* --------------------------------- Sheet handle --------------------------------- */

/**
 * Drag handle for the mobile companion sheet.
 * - Tap → toggle expand/collapse (delegated to parent).
 * - Swipe down > 60px → dismiss (delegated to parent).
 * - Fully keyboard-operable (button + aria labels).
 */
function SheetHandle({
  expanded,
  onToggle,
  onDismiss,
}: {
  expanded: boolean;
  onToggle: () => void;
  onDismiss: () => void;
}) {
  const { t } = useI18n();
  const startYRef = React.useRef<number | null>(null);
  const onTouchStart = (e: React.TouchEvent) => {
    startYRef.current = e.touches[0]?.clientY ?? null;
  };
  const onTouchEnd = (e: React.TouchEvent) => {
    const start = startYRef.current;
    startYRef.current = null;
    if (start == null) return;
    const dy = (e.changedTouches[0]?.clientY ?? 0) - start;
    if (dy > 60) {
      // A swipe is not a tap; suppress its synthetic click so the dismissed
      // sheet does not immediately toggle open again on touch browsers.
      e.preventDefault();
      onDismiss();
    }
    // Ordinary taps are handled by onClick once, including touch-generated
    // clicks. Running onToggle in both places caused double-toggle on phones.
  };

  return (
    <button
      type="button"
      onClick={onToggle}
      onTouchStart={onTouchStart}
      onTouchEnd={onTouchEnd}
      aria-label={expanded ? t("ask.pill.collapseHint") : t("ask.pill.expandHint")}
      className="grid min-h-[44px] w-full touch-none place-items-center"
    >
      <span aria-hidden className="h-1.5 w-10 shrink-0 rounded-full bg-white/25 transition hover:bg-white/40 active:bg-white/60" />
    </button>
  );
}

/* --------------------------------- Inner impl --------------------------------- */

function FloatingAskPillInner() {
  const path = useRouterState({ select: (s) => s.location.pathname });
  const hydrated = useHydrated();

  const [open, setOpen] = React.useState(false);
  const [dismissed, setDismissed] = React.useState(false);
  const [messages, setMessages] = React.useState<Msg[]>([]);
  /** Ways forward after a conversational reply; cleared by a data answer. */
  const [suggestions, setSuggestions] = React.useState<readonly ReplyChip[]>([]);
  const [input, setInput] = React.useState("");
  const [listening, setListening] = React.useState(false);
  const [speakOn, setSpeakOn] = React.useState(false);
  const [speaking, setSpeaking] = React.useState(false);
  const [mode, setMode] = React.useState<Mode>("session");
  const [showTopicActions, setShowTopicActions] = React.useState(false);
  const [topicRevision, setTopicRevision] = React.useState(0);
  const [statusNote, setStatusNote] = React.useState<string | null>(null);
  const [pending, setPending] = React.useState(false);
  const [errorNote, setErrorNote] = React.useState<string | null>(null);
  // 026 T043: the in-flight request, so the player can stop waiting, and the
  // prompt that failed, so Retry re-runs the same action instead of asking
  // them to type it again.
  const abortRef = React.useRef<AbortController | null>(null);
  const [retryText, setRetryText] = React.useState<string | null>(null);
  const [pulseOnce, setPulseOnce] = React.useState(false);
  const [voices, setVoices] = React.useState<SpeechSynthesisVoice[]>([]);
  const [voiceURI, setVoiceURI] = React.useState<string | null>(null);
  const [chatLocale, setChatLocaleState] = React.useState<Locale | null>(null);
  const [expanded, setExpanded] = React.useState(false);
  const [showLangMenu, setShowLangMenu] = React.useState(false);
  const [showVoiceSettings, setShowVoiceSettings] = React.useState(false);
  const [transcribing, setTranscribing] = React.useState(false);
  const recRef = React.useRef<any>(null);
  const mediaRecorderRef = React.useRef<MediaRecorder | null>(null);
  const mediaStreamRef = React.useRef<MediaStream | null>(null);
  const mediaChunksRef = React.useRef<Blob[]>([]);
  const mediaTimerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const dialogRef = React.useRef<HTMLDivElement | null>(null);
  const restoreFocusRef = React.useRef<HTMLElement | null>(null);
  const [footerLinkVisible, setFooterLinkVisible] = React.useState(false);
  const [modalActive, setModalActive] = React.useState(false);

  // R160: Auto-hide the closed Ask pill whenever another modal/sheet is open
  // so it never overlaps modal close buttons, sticky footers, or action bars.
  React.useEffect(() => {
    if (!hydrated || !isBrowser()) return;
    const checkModal = () => {
      const hasBodyLock = document.body.classList.contains("modal-open");
      const openExternalDialog = Array.from(
        document.querySelectorAll<HTMLElement>(
          '[role="dialog"][aria-modal="true"], [role="dialog"][data-state="open"]',
        ),
      ).some((el) => el.getAttribute("data-testid") !== "ask-sheet");
      setModalActive(hasBodyLock || openExternalDialog);
    };
    checkModal();
    const obs = new MutationObserver(checkModal);
    obs.observe(document.body, {
      attributes: true,
      attributeFilter: ["class"],
      childList: true,
      subtree: true,
    });
    return () => obs.disconnect();
  }, [hydrated]);

  const RecognitionCtor = React.useMemo(
    () => (hydrated ? detectSpeechRecognition() : null),
    [hydrated],
  );
  const synthesisAvailable = React.useMemo(
    () => (hydrated ? detectSpeechSynthesis() : false),
    [hydrated],
  );
  const prefersReducedMotion = useReducedMotion();
  const { locale, t } = useI18n();
  // 026 T035 / Spec036 R71: four scrollable guided walks, including profile photo.
  const guides = React.useMemo(() => homeGuides(locale), [locale]);

  // Effective locale for voice/recognizer: chat override wins, else app locale.

  const effectiveLocale: Locale = (chatLocale ?? locale) as Locale;

  // 026 T038: a cold load of /ask-ilwir?chat=open must open the sheet. The
  // route only accepts `chat=open`; an unknown value parses to false, so a
  // stale campaign link cannot open a panel the player did not ask for.
  React.useEffect(() => {
    if (!hydrated || !isBrowser()) return;
    if (parseAskDeepLink(window.location.search).open) setOpen(true);
  }, [hydrated]);

  const openSheet = React.useCallback(() => {
    if (isBrowser()) {
      const active = document.activeElement;
      restoreFocusRef.current =
        active instanceof HTMLElement && active !== document.body ? active : null;
    }
    setOpen(true);
  }, []);

  const dismissSheet = React.useCallback(() => {
    setShowLangMenu(false);
    setOpen(false);
    // Restore focus cleanly so it is not lost to the page root.
    // The pill re-mounts after `open` flips to false, so schedule the
    // lookup on the next frame; fall back to #main-content, then body.
    if (isBrowser()) {
      window.requestAnimationFrame(() => {
        const pill = document.querySelector<HTMLElement>("[data-ask-pill]");
        if (pill) {
          pill.focus();
          return;
        }
        const main = document.querySelector<HTMLElement>("#main-content");
        if (main) {
          if (!main.hasAttribute("tabindex")) main.setAttribute("tabindex", "-1");
          main.focus();
          return;
        }
        (document.body as unknown as HTMLElement | null)?.focus?.();
      });
    }
  }, []);

  const setChatLocale = React.useCallback(
    (next: Locale | null) => {
      setChatLocaleState(next);
      writePrefs({ chatLocale: next });
      setVoiceURI(null); // force voice re-selection for the new language
      writePrefs({ voiceURI: null });
      logCompanion("chat_locale_changed", { chatLocale: next, appLocale: locale });
    },
    [locale],
  );

  // Hydrate session + persisted prefs.
  React.useEffect(() => {
    if (!hydrated) return;
    setDismissed(readSession(DISMISS_KEY));
    const prefs = readPrefs();
    if (prefs.chatLocale && (LOCALES as readonly string[]).includes(prefs.chatLocale)) {
      setChatLocaleState(prefs.chatLocale);
    }
    if (typeof prefs.speakOn === "boolean") setSpeakOn(prefs.speakOn);
    if (typeof prefs.expanded === "boolean") setExpanded(prefs.expanded);
    if (prefs.voiceURI) setVoiceURI(prefs.voiceURI);
    if (!readSession(SEEN_KEY)) {
      setPulseOnce(true);
      writeSession(SEEN_KEY, true);
      const t = window.setTimeout(() => setPulseOnce(false), 2400);
      return () => window.clearTimeout(t);
    }
  }, [hydrated]);

  // Load synthesis voices (async on some browsers via onvoiceschanged).
  React.useEffect(() => {
    if (!hydrated || !synthesisAvailable) return;
    const load = () => {
      try {
        const list = window.speechSynthesis.getVoices() ?? [];
        setVoices(list);
        if (!voiceURI && list.length) {
          const preferred = pickBestVoice(list, effectiveLocale) ?? list[0];
          setVoiceURI(preferred?.voiceURI ?? null);
        }
      } catch (err) {
        logCompanion("voices_load_failed", { error: String(err) });
      }
    };
    load();
    try {
      window.speechSynthesis.onvoiceschanged = load;
    } catch {
      /* noop */
    }
    return () => {
      try {
        window.speechSynthesis.onvoiceschanged = null as any;
      } catch {
        /* noop */
      }
    };
  }, [hydrated, synthesisAvailable, voiceURI, effectiveLocale]);

  // When the app locale changes (and no manual chat override), forget the
  // current voice pick so it re-selects for the new language.
  React.useEffect(() => {
    if (!chatLocale) setVoiceURI(null);
  }, [locale, chatLocale]);

  // Re-mute voice when reduced-motion turns ON mid-session.
  React.useEffect(() => {
    if (prefersReducedMotion && speakOn) {
      setSpeakOn(false);
      logCompanion("voice_muted_by_reduced_motion");
    }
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

  // ESC closes the language menu first, then the sheet. Tab stays inside the
  // open dialog, and the trigger regains focus after the sheet is dismissed.
  React.useEffect(() => {
    if (!hydrated || !open) return;
    const dialog = dialogRef.current;
    if (!dialog) return;
    const focusableSelector =
      'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
    const focusable = () =>
      Array.from(dialog.querySelectorAll<HTMLElement>(focusableSelector)).filter(
        (element) => element.getClientRects().length > 0,
      );
    const focusFrame = window.requestAnimationFrame(() => {
      if (!dialog.contains(document.activeElement)) focusable()[0]?.focus();
    });
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        if (showLangMenu) {
          setShowLangMenu(false);
          logCompanion("language_menu_closed_via_esc");
        } else {
          dismissSheet();
          logCompanion("sheet_closed_via_esc");
        }
        return;
      }
      if (e.key !== "Tab") return;
      const elements = focusable();
      if (elements.length === 0) {
        e.preventDefault();
        return;
      }
      const first = elements[0];
      const last = elements[elements.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.cancelAnimationFrame(focusFrame);
      window.removeEventListener("keydown", onKey);
    };
  }, [dismissSheet, hydrated, open, showLangMenu]);

  React.useEffect(() => {
    if (open || !isBrowser()) return;
    const previous = restoreFocusRef.current;
    restoreFocusRef.current = null;
    // Post-close focus restore: prefer the element that opened the sheet,
    // otherwise re-focus the pill trigger; never leave focus on the page root.
    const frameId = window.requestAnimationFrame(() => {
      if (typeof document === "undefined" || !document) return;
      if (previous && document.contains?.(previous)) {
        previous.focus?.();
        return;
      }
      const pill = document.querySelector<HTMLElement>("[data-ask-pill]");
      if (pill) {
        pill.focus?.();
        return;
      }
      const main = document.querySelector<HTMLElement>("#main-content");
      if (main) {
        if (!main.hasAttribute("tabindex")) main.setAttribute("tabindex", "-1");
        main.focus?.();
        return;
      }
      (document.body as unknown as HTMLElement | null)?.focus?.();
    });
    return () => window.cancelAnimationFrame(frameId);
  }, [open]);

  // The site footer is always present for crawlable location links. Hide the
  // fixed pill while the padel guide link is visible so the link never sits
  // beneath the pill at the end of a page.
  React.useEffect(() => {
    if (!hydrated || typeof IntersectionObserver === "undefined") return;
    const footerLink = document.querySelector<HTMLAnchorElement>(
      'a[href="/padel-malaysia"]',
    );
    if (!footerLink) {
      setFooterLinkVisible(false);
      return;
    }
    const observer = new IntersectionObserver(
      ([entry]) => setFooterLinkVisible(entry?.isIntersecting ?? false),
      { threshold: 0.01 },
    );
    observer.observe(footerLink);
    return () => observer.disconnect();
  }, [hydrated, path]);

  const speak = React.useCallback(
    (text: string) => {
      if (!speakOn || !synthesisAvailable) return;
      try {
        const u = new (window as any).SpeechSynthesisUtterance(text) as SpeechSynthesisUtterance;
        u.rate = 0.97;
        u.pitch = 1.0;
        if (voiceURI) {
          const v = voices.find((v) => v.voiceURI === voiceURI);
          if (v) u.voice = v;
        }
        u.onstart = () => setSpeaking(true);
        u.onend = () => setSpeaking(false);
        u.onerror = () => setSpeaking(false);
        window.speechSynthesis.cancel();
        window.speechSynthesis.speak(u);
      } catch (err) {
        logCompanion("speak_failed", { error: String(err) });
        setSpeaking(false);
      }
    },
    [speakOn, synthesisAvailable, voiceURI, voices],
  );

  /**
   * Intent routing lives in `@/lib/ask-ilwir/intent` so it can be tested
   * against real phrasings. It used to sit here as a closure, which is how
   * "How i book session" — the commonest question a new player asks — reached
   * the catch-all reply for months without anyone being able to write a test
   * that showed it.
   */
  const classify = React.useCallback(
    (prompt: string) => classifyAsk(prompt),
    [],
  );

  const cancelSend = React.useCallback(() => {
    abortRef.current?.abort();
  }, []);

  const send = React.useCallback(
    async (text: string, opts?: { retry?: boolean }) => {
      const clean = text.trim();
      if (!clean || pending) return;
      // A retry re-runs the request that failed; the player's message is
      // already in the thread, so appending it again would read as a new ask.
      const userMsg: Msg = { id: safeUuid(), role: "user", text: clean, at: Date.now() };
      if (!opts?.retry) setMessages((m) => [...m, userMsg]);
      // Chat deserves more space than the preview sheet once a player writes.
      setExpanded(true);
      setInput("");
      setShowTopicActions(false);
      setErrorNote(null);
      setRetryText(null);
      setPending(true);
      const controller = new AbortController();
      abortRef.current = controller;
      // Cancelling must end the wait even when the request never settles.
      // Racing the abort is what makes `pending` false again — awaiting a
      // promise that ignores the signal would leave the UI spinning forever.
      const aborted = new Promise<never>((_, reject) => {
        controller.signal.addEventListener(
          "abort",
          () => reject(new DOMException("aborted", "AbortError")),
          { once: true },
        );
      });
      let answer: string | null = "";
      try {
        const intent = classify(clean);
        // 026 T034: a conversational reply always leaves a way forward; a
        // data answer (sessions found, profile shown) does not need chips.
        setSuggestions(chipsForIntent(intent.kind));
        switch (intent.kind) {
          case "greeting":
            answer =
              "Wa alaykum as-salām 👋 — try 'find a session', 'show my profile', or 'how do I check in?'.";
            break;
          case "help":
            answer =
              "I can find upcoming public sessions, show your own profile when signed in, and guide you through joining or check-in. I only use confirmed ILWIR data. What’s your next move?";
            break;
          case "thanks":
            answer = "Anytime — barakah on your game.";
            break;
          case "deen":
            answer =
              "Open Deen for prayer times, Qibla and mosque search. Session pages show verified mosque results when the directory is available.";
            break;
          case "store":
            answer =
              "Store → My orders shows receipts. Active XP boosts appear in your Profile banner.";
            break;
          case "checkin":
            answer = "Open the session and tap Check in — point your camera at the QR to confirm.";
            break;
          case "action": {
            const res: any = await Promise.race([
              import("@/lib/ask-ilwir/actions.functions").then((mod) =>
                mod.runAskActionFn({
                  data: { action: intent.action!, input: intent.input ?? {} },
                  signal: controller.signal,
                }),
              ),
              aborted,
            ]);
            if (!res?.ok) {
              answer = res?.message ?? "That didn't work — try again in a moment.";
              break;
            }
            if (intent.action === "find_sessions") {
              const sessions = (res.data?.sessions ?? []) as any[];
              if (sessions.length === 0) {
                answer = "No upcoming public sessions match that yet. Try another city or check again later.";
              } else {
                const proximityRequested = /\b(?:near me|nearby|closest)\b/i.test(clean);
                const intro = proximityRequested
                  ? "These are upcoming public sessions, not ranked by GPS distance. Check each venue before travelling:"
                  : `Found ${sessions.length} upcoming public session${sessions.length === 1 ? "" : "s"}:`;
                const list = sessions.slice(0, 5).map((s) =>
                  `• ${s.title} — ${new Date(s.start_at).toLocaleString()} · ${s.venue_name ?? s.city ?? "Venue not listed"}`,
                ).join("\n");
                const first = sessions.find((s) =>
                  typeof s.id === "string" &&
                  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s.id),
                );
                answer = intro + "\n" + list + (first
                  ? `\n\nOpen the first session: https://ilwirsports.app/sessions/${first.id}`
                  : "");
              }
            } else if (intent.action === "my_profile_summary") {
              const d = res.data ?? {};
              const headline = `${d.display_name ?? "Player"}${d.username ? ` (@${d.username})` : ""}`;
              const stats = `Level ${d.level ?? 1} · ${d.xp_total ?? 0} XP${d.tier ? ` · ${d.tier}` : ""}${d.city ? ` · ${d.city}` : ""}`;
              answer = [
                headline,
                stats,
                "",
                "View full profile: https://ilwirsports.app/profile",
                "Edit profile details: https://ilwirsports.app/settings/account/edit",
                "Change profile photo guide: https://ilwirsports.app/deep/walkthrough/change_profile_photo",
              ].join("\n");
            } else {
              answer = res.message ?? "Done.";
            }
            break;
          }
          case "tour": {
            const res: any = await Promise.race([
              import("@/lib/ask-ilwir/actions.functions").then((mod) =>
                mod.runAskActionFn({
                  data: {
                    action: "start_walkthrough",
                    input: { walkthrough_id: intent.tourTarget },
                  },
                  signal: controller.signal,
                }),
              ),
              aborted,
            ]);
            answer =
              res?.ok && res?.deep_link
                ? `Opening the walkthrough — tap here: ${res.deep_link}`
                : (res?.message ?? "Couldn't open that walkthrough.");
            break;
          }
          default:
            // Deliberately NOT the greeting's wording. Two identical replies in
            // a row read as a broken bot rather than a bot that missed once.
            answer =
              "I can’t verify that detail yet. I can find upcoming public sessions, open a joining/check-in walkthrough, or show your own profile. Try a topic above.";
        }
      } catch (err) {
        if (controller.signal.aborted) {
          // Cancelled. Say nothing and claim nothing: a cancelled request
          // has no answer, and inventing one is the failure this task closes.
          answer = null;
        } else {
          logCompanion("send_failed", { error: String(err) });
          setErrorNote(t("ask.pill.actionFailed"));
          setRetryText(clean);
          answer = null;
        }
      } finally {
        if (abortRef.current === controller) abortRef.current = null;
        setPending(false);
      }
      if (answer) {
        setMessages((m) => [
          ...m,
          { id: safeUuid(), role: "assistant", text: answer, at: Date.now() },
        ]);
        // Speech should describe the action, not recite a long technical URL.
        speak(answer.replace(/https:\/\/ilwirsports\.app\/[^\s]+/g, "the ILWIR link in chat"));
      }
    },
    [classify, speak, pending, t],
  );

  const normalizeDomainTerms = React.useCallback(
    (raw: string) =>
      raw
        .replace(/\bil[\s-]?wear\b/gi, "ILWIR")
        .replace(/\bbaraka\b/gi, "Barakah")
        .replace(/\bwhisper\s*flow\b/gi, "Whisper Flow")
        .replace(/\bduit\s*now\b/gi, "DuitNow")
        .trim(),
    [],
  );

  const releaseMediaCapture = React.useCallback(() => {
    if (mediaTimerRef.current) {
      clearTimeout(mediaTimerRef.current);
      mediaTimerRef.current = null;
    }
    try {
      mediaStreamRef.current?.getTracks().forEach((tr) => tr.stop());
    } catch {
      /* noop */
    }
    mediaStreamRef.current = null;
  }, []);

  const startMediaRecorderFallback = React.useCallback(async (): Promise<boolean> => {
    if (
      !isBrowser() ||
      typeof MediaRecorder === "undefined" ||
      !navigator.mediaDevices?.getUserMedia
    ) {
      return false;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaStreamRef.current = stream;
      mediaChunksRef.current = [];
      const preferredMime =
        typeof MediaRecorder.isTypeSupported === "function" &&
        MediaRecorder.isTypeSupported("audio/webm;codecs=opus")
          ? "audio/webm;codecs=opus"
          : typeof MediaRecorder.isTypeSupported === "function" &&
              MediaRecorder.isTypeSupported("audio/mp4")
            ? "audio/mp4"
            : "";
      const recorder = preferredMime
        ? new MediaRecorder(stream, { mimeType: preferredMime })
        : new MediaRecorder(stream);
      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) mediaChunksRef.current.push(ev.data);
      };
      recorder.onerror = () => {
        releaseMediaCapture();
        setListening(false);
        setTranscribing(false);
        setStatusNote(t("ask.voice.unavailable"));
      };
      recorder.onstop = async () => {
        const mime = recorder.mimeType || preferredMime || "audio/webm";
        const blob = new Blob(mediaChunksRef.current, { type: mime });
        mediaChunksRef.current = [];
        mediaRecorderRef.current = null;
        releaseMediaCapture();
        setListening(false);
        if (blob.size < 128) {
          setStatusNote(t("ask.voice.noSpeech"));
          return;
        }
        setTranscribing(true);
        setStatusNote(t("ask.voice.transcribing"));
        try {
          const audioBase64 = await new Promise<string>((resolve, reject) => {
            const reader = new FileReader();
            reader.onloadend = () => resolve(String(reader.result ?? ""));
            reader.onerror = () => reject(new Error("read_failed"));
            reader.readAsDataURL(blob);
          });
          const res = await transcribeAskVoiceFn({
            data: {
              audioBase64,
              mimeType: mime,
              language: effectiveLocale,
            },
          });
          if (res.ok && res.text) {
            const heard = normalizeDomainTerms(res.text);
            setStatusNote(null);
            if (heard) {
              setInput("");
              send(heard);
            }
          } else {
            setStatusNote(
              !res.ok && res.reason === "empty"
                ? t("ask.voice.noSpeech")
                : t("ask.voice.unavailable"),
            );
          }
        } catch {
          setStatusNote(t("ask.voice.unavailable"));
        } finally {
          setTranscribing(false);
        }
      };
      mediaRecorderRef.current = recorder;
      recorder.start();
      setListening(true);
      setStatusNote(t("ask.voice.recordingFallback"));
      logCompanion("mediarecorder_fallback_started");
      mediaTimerRef.current = setTimeout(() => {
        if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
          try {
            mediaRecorderRef.current.stop();
          } catch {
            /* noop */
          }
        }
      }, 20_000);
      return true;
    } catch (err) {
      releaseMediaCapture();
      logCompanion("mediarecorder_fallback_failed", { error: String(err) });
      return false;
    }
  }, [effectiveLocale, normalizeDomainTerms, releaseMediaCapture, send, t]);

  const toggleMic = React.useCallback(async () => {
    if (transcribing) return;
    setStatusNote(null);
    if (listening && mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
      try {
        mediaRecorderRef.current.stop();
      } catch {
        releaseMediaCapture();
        setListening(false);
      }
      return;
    }
    if (!RecognitionCtor) {
      const started = await startMediaRecorderFallback();
      if (!started) {
        setStatusNote(t("ask.voice.notSupported"));
        logCompanion("recognition_unavailable");
      }
      return;
    }
    if (listening && recRef.current) {
      try {
        recRef.current.stop();
      } catch {
        /* noop */
      }
      setListening(false);
      return;
    }
    try {
      const perms = (navigator as any)?.permissions;
      if (perms?.query) {
        const status = await perms.query({ name: "microphone" as PermissionName });
        if (status.state === "denied") {
          setStatusNote(t("ask.voice.micBlocked"));
          logCompanion("mic_denied");
          return;
        }
      }
    } catch {
      /* continue */
    }

    let rec: any;
    try {
      rec = new RecognitionCtor();
    } catch (err) {
      const started = await startMediaRecorderFallback();
      if (!started) {
        setStatusNote(t("ask.voice.couldNotStart"));
        logCompanion("recognition_ctor_failed", { error: String(err) });
      }
      return;
    }
    try {
      rec.lang = recognizerLangFor(effectiveLocale, navigator?.language);
      rec.interimResults = true;
      rec.maxAlternatives = 1;
    } catch {
      /* noop */
    }

    rec.onresult = (e: any) => {
      try {
        const res = e?.results?.[e.results.length - 1];
        const heard = normalizeDomainTerms(res?.[0]?.transcript ?? "");
        if (!heard) return;
        if (res?.isFinal) {
          setInput("");
          send(heard);
        } else {
          // Live interim transcript preview in composer while speaking
          setInput(heard);
        }
      } catch (err) {
        logCompanion("onresult_failed", { error: String(err) });
      }
    };
    rec.onend = () => setListening(false);
    rec.onerror = (e: any) => {
      const code = e?.error ?? "unknown";
      logCompanion("recognition_error", { code });
      setListening(false);
      if (code === "network" || code === "service-not-allowed") {
        void startMediaRecorderFallback().then((started) => {
          if (!started) {
            setStatusNote(t("ask.voice.networkBlocked"));
          }
        });
        return;
      }
      if (code === "not-allowed") {
        setStatusNote(t("ask.voice.micBlocked"));
      } else if (code === "audio-capture") {
        setStatusNote(t("ask.voice.noMic"));
      } else if (code === "no-speech") {
        setStatusNote(t("ask.voice.noSpeech"));
      } else if (code !== "aborted") {
        setStatusNote(t("ask.voice.unavailable"));
      }
    };
    recRef.current = rec;
    try {
      rec.start();
      setListening(true);
    } catch (err) {
      setListening(false);
      const started = await startMediaRecorderFallback();
      if (!started) {
        setStatusNote(t("ask.voice.couldNotStart"));
        logCompanion("recognition_start_failed", { error: String(err) });
      }
    }
  }, [
    RecognitionCtor,
    listening,
    transcribing,
    send,
    effectiveLocale,
    normalizeDomainTerms,
    releaseMediaCapture,
    startMediaRecorderFallback,
    t,
  ]);

  React.useEffect(() => {
    return () => {
      try {
        recRef.current?.stop?.();
      } catch {
        /* noop */
      }
      try {
        if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
          mediaRecorderRef.current.stop();
        }
      } catch {
        /* noop */
      }
      releaseMediaCapture();
      if (isBrowser()) {
        try {
          window.speechSynthesis?.cancel?.();
        } catch {
          /* noop */
        }
      }
    };
  }, [releaseMediaCapture]);

  // Contrast pass: one floating overlay at a time. The Ask pill sits at the
  // persistent tier, so any transient overlay (install sheet, Playbook pill)
  // hides the floating button until it closes. The open sheet is unaffected.
  const overlaySuppressed = useOverlaySuppressed("ask-pill", 30);

  // 2026-12-15: on a phone the pill sat on top of body copy while scrolling -
  // "Join one for fixtures and a roster" on the Clubs tab. The FAB already
  // hides on scroll-down and returns on scroll-up; the pill now does the same,
  // so it never covers text you are reading. It always comes back on idle.
  const [scrollingAway, setScrollingAway] = React.useState(false);
  React.useEffect(() => {
    if (!isBrowser()) return;
    let last = window.scrollY;
    let idle: ReturnType<typeof setTimeout> | undefined;
    const onScroll = () => {
      const y = window.scrollY;
      if (y > last + 8) setScrollingAway(true);
      else if (y < last - 8) setScrollingAway(false);
      last = y;
      if (idle) clearTimeout(idle);
      idle = setTimeout(() => setScrollingAway(false), 900);
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      if (idle) clearTimeout(idle);
    };
  }, []);

  // SSR-safe render gate + route guards.
  if (!hydrated) return null;
  if (shouldHide(path)) return null;
  if (dismissed && !open) return null;

  const promptsForMode = PROMPTS_BY_MODE[mode];
  // The picker owns the "which voices" question: it ranks by locale, shows a
  // shortlist, and has its own honest note for unsupported browsers. The pill
  // only decides whether voice is on at all.
  const showVoicePicker = speakOn && hydrated && showVoiceSettings;

  return (
    <>
      {!open && !footerLinkVisible && !modalActive && !overlaySuppressed && !scrollingAway && (
        <button
          type="button"
          onClick={openSheet}
          aria-label={t("ask.pill.label")}
          data-testid="floating-ask-pill"
          data-ask-pill
          className={cn(
            "fixed z-[45] flex min-h-[44px] items-center gap-1.5 rounded-full border border-[var(--ask-border)] bg-[var(--ask-sheet)] px-3 py-2 text-[13px] font-semibold text-[var(--ask-ink)] shadow-lg shadow-emerald-950/30 backdrop-blur-md transition active:scale-95 hover:border-emerald-core/60",
            pulseOnce && !prefersReducedMotion && "animate-[pulse_1.2s_ease-in-out_2]",
          )}
          style={{
            right: "var(--floating-safe-right, 0.75rem)",
            bottom:
              "var(--floating-safe-bottom, calc(72px + env(safe-area-inset-bottom, 0px) + 0.75rem))",
          }}
        >
          <span className="grid h-5 w-5 place-items-center rounded-full bg-gradient-to-br from-emerald-400 to-amber-300/90 text-neutral-900">
            <MessageCircle className="h-3 w-3" aria-hidden />
          </span>
          <span>Ask</span>
        </button>
      )}

      {open && (
        <div
          className="fixed inset-0 z-[var(--z-dialog,110)] flex items-end justify-center bg-black/50 backdrop-blur-sm"
          onClick={dismissSheet}
        >
          <div
            ref={dialogRef}
            role="dialog"
            aria-modal="true"
            aria-label={t("ask.pill.companion")}
            data-testid="ask-sheet"
            className="pointer-events-auto flex w-full max-w-md min-h-0 flex-col overflow-hidden rounded-t-[28px] border border-[var(--ask-border)] bg-[var(--ask-sheet)] text-[var(--ask-ink)] shadow-[0_-15px_65px_rgba(0,0,0,0.45)]"
            style={{
              maxHeight: expanded
                ? "calc(100dvh - var(--bottom-nav-h, 0px) - env(safe-area-inset-bottom, 0px) - 0.75rem)"
                : "min(82dvh, 690px)",
              transition: prefersReducedMotion ? "none" : "max-height 240ms ease",
              marginBottom: "calc(var(--bottom-nav-h, 0px) + env(safe-area-inset-bottom, 0px))",
              paddingBottom: "max(env(safe-area-inset-bottom, 0px), 0.5rem)",
            }}
            onClick={(e) => e.stopPropagation()}
          >
            {/* Drag handle — tap to toggle expand, swipe down to close */}
            <SheetHandle
              expanded={expanded}
              onToggle={() => {
                const next = !expanded;
                setExpanded(next);
                writePrefs({ expanded: next });
                logCompanion("sheet_toggle_expanded", { expanded: next });
              }}
              onDismiss={() => {
                dismissSheet();
                logCompanion("sheet_closed_via_swipe");
              }}
            />

            {/* Header */}
            <div className="flex shrink-0 items-start justify-between gap-1.5 px-4 pt-2 sm:pt-3">
              <div className="min-w-0">
                <p className="text-[10px] font-semibold uppercase tracking-[0.28em] text-emerald-ink">
                  Companion
                </p>
                <h2 className="font-display text-xl font-black leading-tight tracking-tight text-[var(--ask-ink)]">Ask ILWIR</h2>
                <p className="mt-0.5 text-[11px] text-[var(--ask-ink-muted)] truncate">
                  {LOCALE_META[effectiveLocale].flag} {LOCALE_META[effectiveLocale].native}
                  {chatLocale ? " · custom" : ""}
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-0.5">
                {speakOn &&
                  speaking &&
                  (prefersReducedMotion ? (
                    <span className="rounded-full bg-emerald-500/20 px-2 py-0.5 text-[10px] font-semibold text-emerald-200">
                      {t("ask.voice.speaking")}
                    </span>
                  ) : (
                    <span aria-hidden className="flex h-5 items-end gap-[2px] px-1">
                      <span className="block h-2 w-[3px] rounded-full bg-emerald-400 animate-[pulse_0.9s_ease-in-out_infinite]" />
                      <span className="block h-3 w-[3px] rounded-full bg-emerald-400 animate-[pulse_1.1s_ease-in-out_infinite]" />
                      <span className="block h-4 w-[3px] rounded-full bg-amber-300 animate-[pulse_0.7s_ease-in-out_infinite]" />
                      <span className="block h-2 w-[3px] rounded-full bg-emerald-400 animate-[pulse_1.3s_ease-in-out_infinite]" />
                    </span>
                  ))}
                <button
                  type="button"
                  onClick={() => setShowLangMenu((v) => !v)}
                  aria-label={t("ask.pill.changeLanguage")}
                  aria-expanded={showLangMenu}
                  title={t("ask.pill.changeLanguage")}
                  className={cn(
                    "grid min-h-[44px] min-w-[44px] place-items-center rounded-full p-2 text-white/70 hover:bg-white/10",
                    showLangMenu && "bg-white/10 text-white",
                  )}
                >
                  <Languages className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const next = !speakOn;
                    setSpeakOn(next);
                    if (!next) {
                      window.speechSynthesis?.cancel?.();
                      setSpeaking(false);
                      setShowVoiceSettings(false);
                    }
                    writePrefs({ speakOn: next });
                    if (prefersReducedMotion && next) {
                      setStatusNote("Reduced motion is on — voice enabled just for this session.");
                      logCompanion("voice_opt_in_reduced_motion");
                    }
                  }}
                  disabled={!synthesisAvailable}
                  aria-label={speakOn ? t("ask.pill.muteVoice") : t("ask.pill.enableVoice")}
                  aria-pressed={speakOn}
                  data-testid="ask-voice-toggle"
                  title={
                    !synthesisAvailable
                      ? "Voice output not supported on this device"
                      : prefersReducedMotion
                        ? "Reduced motion is on — tap to opt into voice for this session"
                        : "Toggle voice output (browser voice, not human)"
                  }
                  className={cn(
                    "grid min-h-[44px] min-w-[44px] place-items-center rounded-full p-2 transition-colors disabled:opacity-40",
                    speakOn ? "bg-emerald-500/25 text-emerald-200 ring-1 ring-emerald-400/45" : "text-white/70 hover:bg-white/10",
                  )}
                >
                  {speakOn ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const next = !expanded;
                    setExpanded(next);
                    writePrefs({ expanded: next });
                  }}
                  aria-label={expanded ? t("ask.pill.collapseCompanion") : t("ask.pill.expandCompanion")}
                  className="grid min-h-[44px] min-w-[44px] place-items-center rounded-full p-2 text-white/70 hover:bg-white/10"
                >
                  {expanded ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
                </button>
                <button
                  type="button"
                  onClick={dismissSheet}
                  aria-label={t("common.close")}
                  className="grid min-h-[44px] min-w-[44px] place-items-center rounded-full p-2 text-white/70 hover:bg-white/10"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            {/* The browser voice is opt-in, not a hosted neural service.
                Keep its state visible without crowding the transcript with a
                60-voice list until the player asks to change voices. */}
            <div
              data-testid="ask-voice-state"
              role="status"
              aria-live="polite"
              className="flex min-h-9 shrink-0 items-center justify-between gap-2 border-b border-emerald-400/10 px-4 py-1.5 text-[11px]"
            >
              <span className="inline-flex min-w-0 items-center gap-2 text-white/70">
                <span className={cn(
                  "h-1.5 w-1.5 shrink-0 rounded-full",
                  speakOn ? "bg-emerald-400 shadow-[0_0_10px_rgba(16,185,129,0.8)]" : "bg-white/35",
                )} aria-hidden />
                {speakOn
                  ? speaking
                    ? t("ask.voice.speakingBrowser")
                    : t("ask.voice.onBrowser")
                  : synthesisAvailable
                    ? t("ask.voice.offHint")
                    : t("ask.voice.outputUnavailable")}
              </span>
              {speakOn && (
                <button
                  type="button"
                  aria-expanded={showVoiceSettings}
                  onClick={() => setShowVoiceSettings((v) => !v)}
                  className="min-h-9 shrink-0 rounded-full border border-emerald-400/30 px-3 text-[11px] font-bold text-emerald-200 hover:bg-emerald-500/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300"
                >
                  {showVoiceSettings ? t("ask.voice.done") : t("ask.voice.choose")}
                </button>
              )}
            </div>

            {/* Language menu */}
            {showLangMenu && (
              <div className="mx-3 mt-2 rounded-2xl border border-white/10 bg-white/[0.04] p-2 sm:mx-4">
                <p className="mb-1 px-1 text-[10px] font-semibold uppercase tracking-wider text-white/50">
                  Chat language{" "}
                  {chatLocale ? "(override)" : `(follows app · ${LOCALE_META[locale].native})`}
                </p>
                <div className="grid grid-cols-2 gap-1">
                  <button
                    type="button"
                    onClick={() => {
                      setChatLocale(null);
                      setShowLangMenu(false);
                    }}
                    className={cn(
                      "rounded-lg px-2 py-1.5 text-left text-[12px] font-medium transition",
                      !chatLocale
                        ? "bg-emerald-500/20 text-emerald-100"
                        : "text-white/80 hover:bg-white/10",
                    )}
                  >
                    Auto ({LOCALE_META[locale].flag})
                  </button>
                  {LOCALES.map((lc) => (
                    <button
                      key={lc}
                      type="button"
                      onClick={() => {
                        setChatLocale(lc);
                        setShowLangMenu(false);
                      }}
                      className={cn(
                        "rounded-lg px-2 py-1.5 text-left text-[12px] font-medium transition",
                        chatLocale === lc
                          ? "bg-emerald-500/20 text-emerald-100"
                          : "text-white/80 hover:bg-white/10",
                      )}
                    >
                      {LOCALE_META[lc].flag} {LOCALE_META[lc].native}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Mode chips */}
            <div data-testid="ask-topic-row" role="group" aria-label={t("ask.pill.topics")} className="flex shrink-0 items-center gap-1.5 overflow-x-auto border-b border-white/10 px-4 py-2 scroll-px-4 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              {MODES.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => {
                    setMode(m.id);
                    setShowTopicActions(true);
                    setTopicRevision((previous) => previous + 1);
                  }}
                  aria-pressed={mode === m.id}
                  className={cn(
                    "min-h-11 shrink-0 rounded-full border px-3 py-2 font-display text-[11px] font-bold tracking-wide transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300",
                    mode === m.id
                      ? "border-emerald-300/70 bg-gradient-to-r from-emerald-600/80 to-emerald-500/35 text-white shadow-[0_0_16px_rgba(16,185,129,0.22)]"
                      : "border-white/15 bg-white/[0.04] text-white/75 hover:border-emerald-300/40 hover:text-white",
                  )}
                >
                  {m.label}
                </button>
              ))}
            </div>

            {/* Voice picker — curated shortlist, full list behind a search */}
            {showVoicePicker && (
              <div className="max-h-48 shrink-0 overflow-y-auto border-b border-emerald-400/20 px-4 py-2">
                <AskVoicePicker
                  voices={voices}
                  locale={effectiveLocale}
                  selectedURI={voiceURI}
                  onSelect={(uri) => {
                    setVoiceURI(uri);
                    writePrefs({ voiceURI: uri });
                    setShowVoiceSettings(false);
                    logCompanion("voice_selected");
                  }}
                  supported={synthesisAvailable}
                  labels={{
                    label: t("ask.voice.label"),
                    more: t("ask.voice.more"),
                    search: t("ask.voice.search"),
                    unsupported: t("ask.voice.unsupported"),
                    none: t("ask.voice.none"),
                    noMatches: t("ask.voice.noMatches"),
                  }}
                />
              </div>
            )}

            {statusNote && (
              <div
                role="status"
                aria-live="polite"
                className="mx-4 mt-2 rounded-xl border border-amber-400/30 bg-amber-500/15 px-3 py-2 text-[11px] text-amber-200"
              >
                {statusNote}
              </div>
            )}
            {errorNote && (
              <div
                role="alert"
                aria-live="assertive"
                className="mx-4 mt-2 flex items-start gap-2 rounded-xl border border-red-400/30 bg-red-500/10 px-3 py-2 text-[11px] text-red-200"
              >
                <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" aria-hidden />
                <span className="min-w-0 flex-1">{errorNote}</span>
                {/* 026 T043: a failure offers the same request again rather
                    than asking the player to retype it. */}
                {retryText && (
                  <button
                    type="button"
                    onClick={() => void send(retryText, { retry: true })}
                    className="shrink-0 rounded-full border border-red-300/40 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-red-100 hover:bg-red-400/20"
                  >
                    {t("ask.pill.retry")}
                  </button>
                )}
              </div>
            )}
            {/* Body. The thread owns its own scroll region (T031), so this is a
                flex column that may shrink — not a second overflow container,
                which would clip the list's own scrolling and its jump control. */}
            <div className="flex min-h-0 flex-1 flex-col px-4 pt-3 pb-1">
              <div className="flex min-h-0 flex-1 flex-col rounded-2xl border border-white/10 bg-white/[0.03] p-3">
                <AskMessageList
                  messages={messages}
                  prompts={promptsForMode}
                  showTopicActions={showTopicActions}
                  topicRevision={topicRevision}
                  pending={pending}
                  onPrompt={(prompt) => {
                    void send(prompt);
                  }}
                  locale={locale}
                  typingLabel={t("ask.pill.thinking")}
                  newMessagesLabel={t("ask.pill.newMessages")}
                  onNavigate={() => {
                    setOpen(false);
                    setShowVoiceSettings(false);
                  }}
                  suggestions={suggestions.map((chip) => ({
                    label: t(chip.labelKey),
                    prompt: chip.prompt,
                  }))}
                  greeting={t("ask.pill.greeting")}
                  footer={
                    guides.length > 0 ? (
                      <div data-testid="ask-guides" className="space-y-1.5">
                        <p className="text-[11px] font-medium text-[var(--ask-ink-muted)]">
                          {t("ask.pill.guides")}
                        </p>
                        {guides.map((guide) => (
                          <Link
                            key={guide.destination.to}
                            to={guide.destination.to}
                            onClick={() => setOpen(false)}
                            className="block rounded-xl border border-[var(--ask-border)] bg-[var(--ask-well)] px-3 py-2 transition hover:border-emerald-core/50 hover:bg-emerald-core/10"
                          >
                            <span className="block text-[12px] font-medium text-[var(--ask-ink)]">
                              {guide.title}
                            </span>
                            <span className="mt-0.5 block text-[11px] leading-snug text-[var(--ask-ink-muted)]">
                              {guide.intro}
                            </span>
                          </Link>
                        ))}
                      </div>
                    ) : null
                  }
                />
              </div>
            </div>

            {/* Composer & Footer */}
            <div data-testid="ask-composer" className="z-10 shrink-0 border-t border-[var(--ask-border)] bg-[var(--ask-composer)] pb-[calc(env(safe-area-inset-bottom,0px)+0.5rem)] backdrop-blur-md">
              {pending && (
                <div className="flex justify-end px-4 pt-2">
                  <button
                    type="button"
                    onClick={cancelSend}
                    className="rounded-full border border-[var(--ask-border)] px-3 py-1 text-[10px] font-bold uppercase tracking-wider text-[var(--ask-ink-muted)] hover:border-emerald-core/50 hover:text-[var(--ask-ink)]"
                  >
                    {t("ask.pill.cancel")}
                  </button>
                </div>
              )}
              <form
                className="flex items-center gap-2 px-4 pb-2 pt-3"
                onSubmit={(e) => {
                  e.preventDefault();
                  void send(input);
                }}
              >
                <button
                  type="button"
                  onClick={() => {
                    void toggleMic();
                  }}
                  disabled={!RecognitionCtor}
                  aria-label={listening ? t("ask.pill.stopListening") : t("ask.pill.startVoiceInput")}
                  title={listening ? t("ask.pill.stopListening") : t("ask.pill.startVoiceInput")}
                  className={cn(
                    "grid min-h-[44px] min-w-[44px] place-items-center rounded-full p-2.5 transition disabled:opacity-40",
                    listening
                      ? "bg-red-500 text-white"
                      : "bg-[var(--ask-well)] text-[var(--ask-ink)] hover:bg-emerald-core/15",
                  )}
                >
                  {listening ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
                </button>
                <input
                  type="text"
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  placeholder={t("ask.pill.inputPlaceholder")}
                  aria-label={t("ask.pill.inputPlaceholder")}
                  className="flex-1 rounded-full border border-[var(--ask-border)] bg-[var(--ask-well)] px-4 py-2 text-base sm:text-[13px] text-[var(--ask-ink)] outline-none placeholder:text-[var(--ask-ink-muted)] focus:border-emerald-core/60"
                />
                <button
                  type="submit"
                  aria-label={t("ask.pill.send")}
                  disabled={!input.trim() || pending}
                  aria-busy={pending}
                  className="grid min-h-[44px] min-w-[44px] place-items-center rounded-full bg-gradient-to-br from-emerald-500 to-emerald-600 p-2.5 text-white shadow-md shadow-emerald-950/40 disabled:opacity-40"
                >
                  <Send className="h-4 w-4" />
                </button>
              </form>

              {/* Footer link + minimize */}
              <div className="flex items-center justify-between gap-2 px-4 pb-1 pt-1">
                <Link
                  to="/connect"
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-300/90 hover:text-emerald-200"
                >
                  Open ChatGPT / Claude setup
                  <ExternalLink className="h-3 w-3" aria-hidden />
                </Link>
                <button
                  type="button"
                  onClick={() => {
                    writeSession(DISMISS_KEY, true);
                    setDismissed(true);
                    dismissSheet();
                    logCompanion("pill_dismissed_for_session");
                  }}
                  className="text-[11px] text-white/50 hover:text-white/80"
                >
                  Hide for this session
                </button>
              </div>
            </div>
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
