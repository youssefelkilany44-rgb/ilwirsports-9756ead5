/**
 * FloatingAskPill — the in-app "Ask ILWIR" companion entry point.
 *
 * Player-facing only. Free-first: uses the browser's Web Speech API for both
 * speech-to-text (SpeechRecognition) and text-to-speech (SpeechSynthesis).
 * Falls back to text-only when unavailable. Hidden on admin/arena/QR flows
 * so it never sits over scoring UI or scan overlays.
 */
import * as React from "react";
import { useRouterState } from "@tanstack/react-router";
import { MessageCircle, Mic, MicOff, Send, X, Volume2, VolumeX } from "lucide-react";
import { cn } from "@/lib/utils";

const HIDDEN_PREFIXES = [
  "/admin",
  "/auth",
  "/onboarding",
  "/checkout",
]; // routes where the companion must never overlay
const HIDDEN_MATCHERS: RegExp[] = [
  /^\/sessions_\/[^/]+\/arena/,   // arena scoring
  /^\/sessions\/[^/]+\/qr/,        // QR check-in
  /^\/sessions\/[^/]+\/scan/,      // scan
];

type Msg = { id: string; role: "user" | "assistant"; text: string };

function shouldHide(path: string): boolean {
  if (HIDDEN_PREFIXES.some((p) => path.startsWith(p))) return true;
  return HIDDEN_MATCHERS.some((rx) => rx.test(path));
}

function getRecognitionCtor(): any {
  if (typeof window === "undefined") return null;
  return (window as any).SpeechRecognition ?? (window as any).webkitSpeechRecognition ?? null;
}

const STARTERS = [
  "What should I do next?",
  "Find a session near me",
  "How do I check in?",
  "What's my profile status?",
];

export function FloatingAskPill() {
  const path = useRouterState({ select: (s) => s.location.pathname });
  const [open, setOpen] = React.useState(false);
  const [messages, setMessages] = React.useState<Msg[]>([]);
  const [input, setInput] = React.useState("");
  const [listening, setListening] = React.useState(false);
  const [speakOn, setSpeakOn] = React.useState(false);
  const recRef = React.useRef<any>(null);

  const hidden = shouldHide(path);

  const speak = React.useCallback((text: string) => {
    if (!speakOn || typeof window === "undefined" || !window.speechSynthesis) return;
    try {
      const u = new SpeechSynthesisUtterance(text);
      u.rate = 1;
      window.speechSynthesis.cancel();
      window.speechSynthesis.speak(u);
    } catch { /* noop */ }
  }, [speakOn]);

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
    const userMsg: Msg = { id: crypto.randomUUID(), role: "user", text: clean };
    const answer = reply(clean);
    const botMsg: Msg = { id: crypto.randomUUID(), role: "assistant", text: answer };
    setMessages((m) => [...m, userMsg, botMsg]);
    setInput("");
    speak(answer);
  }, [reply, speak]);

  const toggleMic = React.useCallback(() => {
    const Ctor = getRecognitionCtor();
    if (!Ctor) {
      send("(Voice input isn't supported on this device — you can type instead.)");
      return;
    }
    if (listening && recRef.current) {
      try { recRef.current.stop(); } catch { /* noop */ }
      setListening(false);
      return;
    }
    const rec = new Ctor();
    rec.lang = typeof navigator !== "undefined" ? navigator.language || "en-US" : "en-US";
    rec.interimResults = false;
    rec.maxAlternatives = 1;
    rec.onresult = (e: any) => {
      const heard = e.results?.[0]?.[0]?.transcript ?? "";
      if (heard) send(heard);
    };
    rec.onend = () => setListening(false);
    rec.onerror = () => setListening(false);
    recRef.current = rec;
    try {
      rec.start();
      setListening(true);
    } catch {
      setListening(false);
    }
  }, [listening, send]);

  React.useEffect(() => {
    return () => {
      try { recRef.current?.stop?.(); } catch { /* noop */ }
      if (typeof window !== "undefined") window.speechSynthesis?.cancel?.();
    };
  }, []);

  if (hidden) return null;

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
                  onClick={() => setSpeakOn((v) => !v)}
                  aria-label={speakOn ? "Mute voice" : "Enable voice"}
                  className="rounded-full p-2 text-muted-foreground hover:bg-muted"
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
                onClick={toggleMic}
                aria-label={listening ? "Stop listening" : "Start voice input"}
                className={cn(
                  "rounded-full p-2.5 transition",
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

export default FloatingAskPill;
