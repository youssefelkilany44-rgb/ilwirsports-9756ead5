/**
 * 026 T031/T032 — the Ask thread.
 *
 * Extracted from `FloatingAskPill.tsx` so the one thing a chat must never do —
 * hide a message — can be tested without standing up the whole pill (route
 * guards, voice, speech, prefs).
 *
 * Rules encoded here:
 *  - every message in the array is rendered; there is no cap and no
 *    virtualisation, so a long thread stays complete in the DOM;
 *  - long text wraps (`whitespace-pre-wrap`) and is never ellipsised;
 *  - each row carries a `<time dateTime>` with the exact instant, so the thread
 *    can answer "just now, or yesterday?";
 *  - the prompts and the optional footer (the guided walks) appear only while
 *    the thread is empty — once a conversation starts they would push the
 *    answer off a 375 px screen.
 *
 * The component owns its scroll region. Two rules matter and are easy to get
 * backwards:
 *  - a new message scrolls into view **only when the reader is already at the
 *    bottom**. If they scrolled up to re-read something, moving the viewport
 *    under them is a bug, not a feature;
 *  - when the reader is scrolled up, a "New messages" control appears instead,
 *    so the thread never silently grows off-screen.
 *
 * `min-h-0` on the scroll region is load-bearing: without it a flex child
 * refuses to shrink below its content and `overflow-y-auto` never engages.
 */
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { AskTypingIndicator } from "@/components/ask-ilwir/AskTypingIndicator";
import { AskMessageText } from "@/components/ask-ilwir/AskMessageText";

/** Within this many pixels of the bottom still counts as "following along". */
const NEAR_BOTTOM_PX = 48;

export type AskMessage = {
  id: string;
  role: "user" | "assistant";
  text: string;
  /** Epoch milliseconds. */
  at: number;
};

export type AskMessageListProps = {
  messages: readonly AskMessage[];
  prompts: readonly string[];
  pending: boolean;
  onPrompt: (prompt: string) => void;
  /** BCP-47 tag for the clock format; defaults to the runtime locale. */
  locale?: string;
  typingLabel?: string;
  /** Rendered under the prompts, empty state only. */
  footer?: ReactNode;
  /** Greeting shown above the prompts, empty state only. */
  greeting?: string;
  /** Ways forward after a conversational reply. Empty after a data answer. */
  suggestions?: readonly { label: string; prompt: string }[];
  /** Label for the "jump to newest" control. */
  newMessagesLabel?: string;
  /** Topic actions are deliberately opt-in after the first message. */
  showTopicActions?: boolean;
  /** Incremented only by an explicit topic-button press. */
  topicRevision?: number;
  /** Close sheet before following an approved in-app link. */
  onNavigate?: () => void;
};

function clock(at: number, locale?: string): string {
  try {
    return new Intl.DateTimeFormat(locale, { hour: "2-digit", minute: "2-digit" }).format(at);
  } catch {
    return new Intl.DateTimeFormat(undefined, { hour: "2-digit", minute: "2-digit" }).format(at);
  }
}

export function AskMessageList({
  messages,
  prompts,
  pending,
  onPrompt,
  locale,
  typingLabel = "Thinking…",
  footer,
  greeting,
  suggestions = [],
  newMessagesLabel = "New messages",
  showTopicActions = false,
  topicRevision = 0,
  onNavigate,
}: AskMessageListProps) {
  const empty = messages.length === 0;

  const scrollRef = useRef<HTMLDivElement | null>(null);
  const endRef = useRef<HTMLDivElement | null>(null);
  /** Whether the reader is following the conversation. */
  const nearBottomRef = useRef(true);
  const [showNewMessages, setShowNewMessages] = useState(false);
  const lastCountRef = useRef(messages.length);

  const jumpToEnd = useCallback(() => {
    endRef.current?.scrollIntoView?.({ block: "end" });
    nearBottomRef.current = true;
    setShowNewMessages(false);
  }, []);

  const handleScroll = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    const distance = el.scrollHeight - el.scrollTop - el.clientHeight;
    const atBottom = distance <= NEAR_BOTTOM_PX;
    nearBottomRef.current = atBottom;
    if (atBottom) setShowNewMessages(false);
  }, []);

  useEffect(() => {
    const grew = messages.length > lastCountRef.current;
    const startedThinking = pending;
    lastCountRef.current = messages.length;
    if (!grew && !startedThinking) return;
    if (nearBottomRef.current) {
      endRef.current?.scrollIntoView?.({ block: "end" });
      setShowNewMessages(false);
    } else if (grew) {
      // Something arrived while the reader was higher up. Offer it; do not
      // move the viewport they deliberately positioned.
      setShowNewMessages(true);
    }
  }, [messages.length, pending]);

  // Switching topics is an explicit user action: reveal the new choices even
  // when the previous conversation is long or the reader was scrolled up.
  // Normal incoming messages still respect the reader's scroll position.
  useEffect(() => {
    if (topicRevision > 0 && !empty) jumpToEnd();
  }, [topicRevision, empty, jumpToEnd]);

  return (
    <div className="relative flex min-h-0 flex-1 flex-col">
      <div
        ref={scrollRef}
        data-testid="ask-thread-scroll"
        onScroll={handleScroll}
        aria-live="polite"
        aria-relevant="additions text"
        className="min-h-0 flex-1 space-y-3 overflow-y-auto"
      >
        {empty ? (
          <div className="space-y-3">
            {greeting ? <p className="text-[13px] text-[var(--ask-ink-muted)]">{greeting}</p> : null}
            {prompts.length > 0 ? (
              <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                {prompts.map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    onClick={() => onPrompt(prompt)}
                    disabled={pending}
                    className="rounded-xl border border-[var(--ask-border)] bg-[var(--ask-well)] px-3 py-2 text-left text-[12px] font-medium text-[var(--ask-ink)] transition hover:border-emerald-400/60 hover:bg-emerald-500/10 disabled:opacity-50"
                  >
                    {prompt}
                  </button>
                ))}
              </div>
            ) : null}
            {footer}
          </div>
        ) : (
          <ul className="space-y-2">
            {messages.map((m) => (
              <li
                key={m.id}
                className={cn(
                  "max-w-[85%] rounded-2xl px-3 py-2 text-[13px] leading-snug",
                  m.role === "user"
                    ? "ml-auto bg-emerald-600 text-white"
                    : "border border-[var(--ask-border)] bg-[var(--ask-well)] text-[var(--ask-ink)]",
                )}
              >
                {m.role === "assistant" ? (
                  <AskMessageText text={m.text} onNavigate={onNavigate} />
                ) : (
                  <p className="whitespace-pre-wrap break-words">{m.text}</p>
                )}
                <time
                  dateTime={new Date(m.at).toISOString()}
                  className={cn(
                    "mt-1 block text-[10px] tabular-nums",
                    m.role === "user" ? "text-white/75" : "text-[var(--ask-ink-muted)]",
                  )}
                >
                  {clock(m.at, locale)}
                </time>
              </li>
            ))}
          </ul>
        )}

        {!empty && showTopicActions && prompts.length > 0 ? (
          <section data-testid="ask-topic-actions" aria-label="Selected topic actions" className="mt-2 space-y-2">
            <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-emerald-ink">Choose your next move</p>
            <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
              {prompts.map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  disabled={pending}
                  onClick={() => onPrompt(prompt)}
                  className="min-h-11 rounded-xl border border-emerald-core/30 bg-emerald-core/10 px-3 py-2 text-left text-[12px] font-semibold text-[var(--ask-ink)] transition-colors hover:border-emerald-core/60 hover:bg-emerald-core/15 disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-core"
                >
                  {prompt}
                </button>
              ))}
            </div>
          </section>
        ) : null}

        {pending ? <AskTypingIndicator label={typingLabel} /> : null}

        {!empty && !pending && suggestions.length > 0 ? (
          <div className="flex flex-wrap gap-1.5" data-testid="ask-suggestions">
            {suggestions.map((suggestion) => (
              <button
                key={suggestion.prompt}
                type="button"
                onClick={() => onPrompt(suggestion.prompt)}
                className="rounded-full border border-[var(--ask-border)] bg-[var(--ask-well)] px-2.5 py-1 text-[11px] font-medium text-[var(--ask-ink)] transition hover:border-emerald-core/50 hover:bg-emerald-core/10"
              >
                {suggestion.label}
              </button>
            ))}
          </div>
        ) : null}

        {/* Scroll target. Empty by design: it marks the end of the thread. */}
        <div ref={endRef} aria-hidden="true" />
      </div>

      {showNewMessages ? (
        <button
          type="button"
          data-testid="ask-new-messages"
          onClick={jumpToEnd}
          className="absolute bottom-2 left-1/2 -translate-x-1/2 rounded-full border border-emerald-core/45 bg-[var(--ask-sheet)] px-3 py-1 text-[11px] font-semibold text-emerald-ink shadow-lg backdrop-blur"
        >
          {newMessagesLabel} ↓
        </button>
      ) : null}
    </div>
  );
}
