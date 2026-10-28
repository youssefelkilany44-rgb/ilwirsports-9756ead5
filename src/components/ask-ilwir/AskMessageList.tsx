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
 */
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { AskTypingIndicator } from "@/components/ask-ilwir/AskTypingIndicator";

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
}: AskMessageListProps) {
  const empty = messages.length === 0;

  return (
    <div className="space-y-3">
      {empty ? (
        <div className="space-y-3">
          {greeting ? <p className="text-[13px] text-white/80">{greeting}</p> : null}
          {prompts.length > 0 ? (
            <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
              {prompts.map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  onClick={() => onPrompt(prompt)}
                  disabled={pending}
                  className="rounded-xl border border-white/10 bg-neutral-900/60 px-3 py-2 text-left text-[12px] font-medium text-white/90 transition hover:border-emerald-400/50 hover:bg-emerald-500/10 disabled:opacity-50"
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
                  : "bg-white/[0.05] text-white/90",
              )}
            >
              <p className="whitespace-pre-wrap break-words">{m.text}</p>
              <time
                dateTime={new Date(m.at).toISOString()}
                className={cn(
                  "mt-1 block text-[10px] tabular-nums",
                  m.role === "user" ? "text-white/60" : "text-white/40",
                )}
              >
                {clock(m.at, locale)}
              </time>
            </li>
          ))}
        </ul>
      )}

      {pending ? <AskTypingIndicator label={typingLabel} /> : null}

      {!empty && !pending && suggestions.length > 0 ? (
        <div className="flex flex-wrap gap-1.5" data-testid="ask-suggestions">
          {suggestions.map((suggestion) => (
            <button
              key={suggestion.prompt}
              type="button"
              onClick={() => onPrompt(suggestion.prompt)}
              className="rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-1 text-[11px] font-medium text-white/80 transition hover:border-emerald-400/50 hover:bg-emerald-500/10"
            >
              {suggestion.label}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
