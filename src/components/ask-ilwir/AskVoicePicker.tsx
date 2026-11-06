/**
 * Curated voice picker for the Ask ILWIR companion (026 T033).
 *
 * A desktop browser can expose 60+ synthesis voices, most of them irrelevant to
 * the player's language and most of them poor. Dumping that list on someone who
 * just wants the reply read aloud is worse than not offering a choice at all.
 *
 * So: show the best few for the active locale, and put the full list behind a
 * search. Selection is owned by the caller — the pill persists it through its
 * existing prefs — and an unsupported browser gets a plain sentence instead of
 * an empty dropdown.
 */
import * as React from "react";
import { ChevronDown, Search } from "lucide-react";
import { cn } from "@/lib/utils";
import { rankVoices } from "@/lib/ask-ilwir/voice-locale";
import type { Locale } from "@/lib/i18n";

export type VoiceOption = {
  voiceURI: string;
  name: string;
  lang: string;
  default?: boolean;
};

export type AskVoicePickerLabels = {
  label: string;
  more: string;
  search: string;
  unsupported: string;
  none: string;
  noMatches: string;
};

export type AskVoicePickerProps = {
  voices: readonly VoiceOption[];
  locale: Locale;
  selectedURI: string | null;
  onSelect: (voiceURI: string) => void;
  /** False when the browser has no speechSynthesis at all. */
  supported: boolean;
  labels: AskVoicePickerLabels;
  /** How many voices to offer before the user asks for more. */
  limit?: number;
};

/** Browser voice locale codes can look like "BS_BA_#CYRL".
 * Surface a human-language description instead of unreadable platform codes. */
export function describeVoiceLocale(raw: string): string {
  const parts = raw.trim().replace(/_#/g, "_").replace(/_/g, "-").split("-").filter(Boolean);
  const language = parts[0]?.toLowerCase();
  if (!language) return "Unknown language";
  const region = parts.slice(1).find((part) => /^[A-Za-z]{2}$/.test(part) || /^\d{3}$/.test(part));
  const script = parts.slice(1).find((part) => /^[A-Za-z]{4}$/.test(part));
  try {
    const langName = new Intl.DisplayNames(["en"], { type: "language" }).of(language) ?? language;
    const regionName = region
      ? new Intl.DisplayNames(["en"], { type: "region" }).of(region.toUpperCase())
      : null;
    const scriptName = script
      ? new Intl.DisplayNames(["en"], { type: "script" }).of(
          script[0].toUpperCase() + script.slice(1).toLowerCase(),
        )
      : null;
    return [langName, regionName, scriptName].filter(Boolean).join(" · ");
  } catch {
    return parts.join(" · ");
  }
}

const ROW_CLASS =
  "flex min-h-[44px] cursor-pointer items-center gap-2 rounded-lg border px-2 py-1.5 text-xs transition";

export function AskVoicePicker({
  voices,
  locale,
  selectedURI,
  onSelect,
  supported,
  labels,
  limit = 5,
}: AskVoicePickerProps) {
  const groupName = React.useId();
  const [showAll, setShowAll] = React.useState(false);
  const [query, setQuery] = React.useState("");

  const shortlist = React.useMemo(() => rankVoices(voices, locale, limit), [voices, locale, limit]);

  const needle = query.trim().toLowerCase();
  const searchResults = React.useMemo(() => {
    if (!needle) return voices;
    return voices.filter(
      (v) => v.name.toLowerCase().includes(needle) || v.lang.toLowerCase().includes(needle),
    );
  }, [voices, needle]);

  const visible = showAll ? searchResults : shortlist;

  if (!supported) {
    return (
      <p data-testid="ask-voice-unsupported" className="px-1 text-[11px] text-amber-300/90">
        {labels.unsupported}
      </p>
    );
  }

  return (
    <div className="space-y-1.5">
      {showAll && (
        <div className="relative">
          <Search
            className="pointer-events-none absolute left-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-white/40"
            aria-hidden
          />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            aria-label={labels.search}
            placeholder={labels.search}
            className="min-h-[44px] w-full rounded-lg border border-white/10 bg-white/[0.04] pl-7 pr-2 text-xs text-white placeholder:text-white/40"
          />
        </div>
      )}
      <fieldset data-testid="ask-voice-picker" className="min-w-0">
        <legend className="mb-1 block text-[10px] font-semibold uppercase tracking-wider text-white/50">
          {labels.label}
        </legend>

        {visible.length === 0 ? (
          <p
            data-testid={showAll && needle ? "ask-voice-no-matches" : "ask-voice-none"}
            className="px-1 text-[11px] text-white/60"
          >
            {showAll && needle ? labels.noMatches : labels.none}
          </p>
        ) : (
          <ul className="max-h-56 space-y-1 overflow-y-auto">
            {visible.map((v) => {
              const checked = v.voiceURI === selectedURI;
              return (
                <li key={v.voiceURI}>
                  <label
                    className={cn(
                      ROW_CLASS,
                      checked
                        ? "border-emerald-400/60 bg-emerald-500/15 text-emerald-100"
                        : "border-white/10 bg-white/[0.03] text-white/75 hover:border-white/20",
                    )}
                  >
                    <input
                      type="radio"
                      name={groupName}
                      value={v.voiceURI}
                      data-lang={v.lang}
                      checked={checked}
                      onChange={() => onSelect(v.voiceURI)}
                      className="h-3.5 w-3.5 shrink-0 accent-emerald-400"
                    />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate">{v.name}</span>
                      <span className="block truncate text-[10px] text-white/50">
                        {describeVoiceLocale(v.lang)}
                      </span>
                    </span>
                  </label>
                </li>
              );
            })}
          </ul>
        )}
      </fieldset>

      {voices.length > limit && (
        <button
          type="button"
          onClick={() => setShowAll((v) => !v)}
          aria-expanded={showAll}
          className="flex min-h-[44px] w-full items-center justify-between rounded-lg px-2 text-[11px] font-semibold text-emerald-300 hover:bg-white/5"
        >
          <span>{labels.more}</span>
          <ChevronDown
            className={cn("h-3.5 w-3.5 transition", showAll && "rotate-180")}
            aria-hidden
          />
        </button>
      )}

    </div>
  );
}
