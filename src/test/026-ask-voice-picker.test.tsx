/**
 * 026 T033 — the curated voice picker.
 *
 * Two failures this guards against:
 *   1. A device exposing 60 voices dumps all 60 on a player who only wants the
 *      one that reads English. The default list must be short, ordered, and
 *      limited to voices that actually match the active locale.
 *   2. "Natural"/"Online" voices are the ones people recognise as good. When
 *      the browser exposes one inside the matching locale it must be first,
 *      not whatever the OS happened to return first.
 *
 * The negative control is the search: it must never invent a row that is not
 * in the voice list it was given, and it must say so when nothing matches.
 *
 * `vitest.workspace.ts` sets `globals: false`, so Testing Library's auto-cleanup
 * never registers — every render below would stack.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { AskVoicePicker, describeVoiceLocale, type VoiceOption } from "@/components/ask-ilwir/AskVoicePicker";
import { rankVoices } from "@/lib/ask-ilwir/voice-locale";
import type { Locale } from "@/lib/i18n";

afterEach(cleanup);

const LABELS = {
  label: "Voice",
  more: "More voices",
  search: "Search voices",
  unsupported: "This browser cannot read replies aloud.",
  none: "No voices for this language.",
  noMatches: "No voice matches that search.",
};

/**
 * A realistic desktop spread: several English regions plus 35 other languages,
 * so the picker has to choose rather than render everything.
 */
const TAGS = [
  "en-MY",
  "en-MY",
  "en-GB",
  "en-GB",
  "en-GB",
  "en-US",
  "en-US",
  "en-US",
  "en-US",
  "en-AU",
  "en-AU",
  "en-AU",
  "en-AU",
  "en-AU",
  "ms-MY",
  "ms-MY",
  "id-ID",
  "id-ID",
  "ar-SA",
  "ar-SA",
  "fr-FR",
  "fr-FR",
  "tr-TR",
  "ur-PK",
  "ja-JP",
  "de-DE",
  "es-ES",
  "it-IT",
  "pt-BR",
  "ru-RU",
  "ko-KR",
  "zh-CN",
  "hi-IN",
  "th-TH",
  "vi-VN",
  "nl-NL",
  "pl-PL",
  "sv-SE",
  "da-DK",
  "fi-FI",
  "nb-NO",
  "cs-CZ",
  "el-GR",
  "he-IL",
  "hu-HU",
  "ro-RO",
  "sk-SK",
  "uk-UA",
  "bg-BG",
  "hr-HR",
  "ca-ES",
  "et-EE",
  "lt-LT",
  "lv-LV",
  "sl-SI",
  "sr-RS",
  "is-IS",
  "ga-IE",
  "mt-MT",
  "sw-KE",
] as const;

function voice(i: number, tag: string): VoiceOption {
  return { voiceURI: `voice-${i}`, name: `Voice ${i}`, lang: tag };
}

const SIXTY: VoiceOption[] = TAGS.map((tag, i) => voice(i, tag));

function renderPicker(over: Partial<React.ComponentProps<typeof AskVoicePicker>> = {}) {
  const onSelect = vi.fn();
  const props = {
    voices: SIXTY,
    locale: "en" as Locale,
    selectedURI: null,
    onSelect,
    supported: true,
    labels: LABELS,
    ...over,
  };
  const utils = render(<AskVoicePicker {...props} />);
  return { ...utils, onSelect };
}

function radios() {
  return screen.queryAllByRole("radio") as HTMLInputElement[];
}

describe("033 Android voice picker clarity", () => {
  it("translates raw TTS locale codes to human-readable language and region", () => {
    expect(describeVoiceLocale("BS_BA_#CYRL")).toMatch(/Bosnian.*Bosnia.*Cyrillic/i);
    expect(describeVoiceLocale("AS_IN")).toMatch(/Assamese.*India/i);
    expect(describeVoiceLocale("BG_BG")).toMatch(/Bulgarian.*Bulgaria/i);
    expect(describeVoiceLocale("BN_BD")).toMatch(/(?:Bangla|Bengali).*Bangladesh/i);
  });

  it("keeps voice search above the expanded list on Android-sized screens", () => {
    renderPicker();
    fireEvent.click(screen.getByRole("button", { name: "More voices" }));
    const search = screen.getByRole("searchbox", { name: "Search voices" });
    const picker = screen.getByTestId("ask-voice-picker");
    expect(search.compareDocumentPosition(picker) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getAllByText(/English · Malaysia/).length).toBeGreaterThan(0);
  });
});

describe("026 T033 — the default list is short and ordered", () => {
  it("shows at most five of sixty voices for en-MY", () => {
    expect(SIXTY).toHaveLength(60);

    renderPicker({ locale: "en" });

    const shown = radios();
    expect(shown.length).toBeGreaterThan(0);
    expect(shown.length).toBeLessThanOrEqual(5);
    // Every default must actually be English — no filler rows from other languages.
    for (const r of shown) {
      expect(r.dataset.lang?.startsWith("en")).toBe(true);
    }
  });

  it("shows at most five for en-GB too, and prefers en-GB over en-US", () => {
    renderPicker({ locale: "en" });

    const langs = radios().map((r) => r.dataset.lang ?? "");
    expect(langs.length).toBeLessThanOrEqual(5);
    const firstGb = langs.indexOf("en-GB");
    const firstUs = langs.indexOf("en-US");
    expect(firstGb).toBeGreaterThanOrEqual(0);
    if (firstUs >= 0) expect(firstGb).toBeLessThan(firstUs);
  });

  it("puts a Natural voice from the matching locale first", () => {
    const voices: VoiceOption[] = [
      { voiceURI: "plain-gb", name: "Daniel", lang: "en-GB" },
      {
        voiceURI: "natural-gb",
        name: "Microsoft Libby Online (Natural) - English (United Kingdom)",
        lang: "en-GB",
      },
      { voiceURI: "plain-us", name: "Samantha", lang: "en-US" },
    ];

    renderPicker({ voices, locale: "en" });

    expect(radios()[0].value).toBe("natural-gb");
  });

  it("keeps the exact locale ahead of a Natural voice from another region", () => {
    const voices: VoiceOption[] = [
      {
        voiceURI: "natural-us",
        name: "Microsoft Aria Online (Natural) - English (United States)",
        lang: "en-US",
      },
      { voiceURI: "plain-my", name: "Malaysian English", lang: "en-MY" },
    ];

    renderPicker({ voices, locale: "en" });

    expect(radios()[0].value).toBe("plain-my");
  });

  it("says so honestly when the locale has no voice at all", () => {
    renderPicker({ voices: [voice(1, "ja-JP"), voice(2, "de-DE")], locale: "en" });

    expect(radios()).toHaveLength(0);
    expect(screen.getByTestId("ask-voice-none").textContent).toBe(LABELS.none);
  });
});

describe("026 T033 — more voices, searchable", () => {
  it("opens the full list only on request", () => {
    renderPicker({ locale: "en" });
    expect(radios().length).toBeLessThanOrEqual(5);

    fireEvent.click(screen.getByRole("button", { name: LABELS.more }));

    expect(radios()).toHaveLength(60);
  });

  it("filters by name", () => {
    const voices: VoiceOption[] = [
      { voiceURI: "a", name: "Zira", lang: "en-US" },
      { voiceURI: "b", name: "Daniel", lang: "en-GB" },
      { voiceURI: "c", name: "Aisyah", lang: "ms-MY" },
    ];
    // Three voices, two offered up front — so "More voices" has something to reveal.
    renderPicker({ voices, locale: "en", limit: 2 });
    fireEvent.click(screen.getByRole("button", { name: LABELS.more }));

    const search = screen.getByRole("searchbox", { name: LABELS.search });
    fireEvent.change(search, { target: { value: "zir" } });

    const shown = radios();
    expect(shown).toHaveLength(1);
    expect(shown[0].value).toBe("a");
  });

  it("filters by language tag, case-insensitively", () => {
    renderPicker({ locale: "en" });
    fireEvent.click(screen.getByRole("button", { name: LABELS.more }));

    fireEvent.change(screen.getByRole("searchbox", { name: LABELS.search }), {
      target: { value: "FR-fr" },
    });

    const shown = radios();
    expect(shown).toHaveLength(2);
    for (const r of shown) expect(r.dataset.lang).toBe("fr-FR");
  });

  it("never invents a voice, and says so when nothing matches", () => {
    renderPicker({ locale: "en" });
    fireEvent.click(screen.getByRole("button", { name: LABELS.more }));

    fireEvent.change(screen.getByRole("searchbox", { name: LABELS.search }), {
      target: { value: "no-such-voice-anywhere" },
    });

    expect(radios()).toHaveLength(0);
    expect(screen.getByTestId("ask-voice-no-matches").textContent).toBe(LABELS.noMatches);

    // Negative control: the search only filters the list it was handed. Every
    // row that comes back is a row that went in.
    fireEvent.change(screen.getByRole("searchbox", { name: LABELS.search }), {
      target: { value: "voice 1" },
    });
    const input = new Set(SIXTY.map((v) => v.voiceURI));
    for (const r of radios()) expect(input.has(r.value)).toBe(true);
  });
});

describe("026 T033 — selection and unsupported browsers", () => {
  it("reports the chosen voiceURI so the pill can persist it", () => {
    const { onSelect } = renderPicker({ locale: "en" });

    const first = radios()[0];
    fireEvent.click(first);

    expect(onSelect).toHaveBeenCalledTimes(1);
    expect(onSelect).toHaveBeenCalledWith(first.value);
  });

  it("marks the persisted selection as checked", () => {
    renderPicker({ locale: "en", selectedURI: "voice-2" });

    const checked = radios().filter((r) => r.checked);
    expect(checked).toHaveLength(1);
    expect(checked[0].value).toBe("voice-2");
  });

  it("gives an honest note instead of an empty picker when speech is unsupported", () => {
    renderPicker({ locale: "en", supported: false });

    expect(radios()).toHaveLength(0);
    expect(screen.queryByRole("button", { name: LABELS.more })).toBeNull();
    expect(screen.getByTestId("ask-voice-unsupported").textContent).toBe(LABELS.unsupported);
  });

  it("groups the radios under a labelled fieldset", () => {
    renderPicker({ locale: "en" });

    const group = screen.getByRole("group", { name: LABELS.label });
    expect(within(group).getAllByRole("radio").length).toBeGreaterThan(0);
  });
});

describe("026 T033 — rankVoices", () => {
  it("never returns more than the limit", () => {
    expect(rankVoices(SIXTY, "en", 5)).toHaveLength(5);
    expect(rankVoices(SIXTY, "en", 3)).toHaveLength(3);
  });

  it("keeps the original order when nothing distinguishes two voices", () => {
    const tied: VoiceOption[] = [
      { voiceURI: "first", name: "A", lang: "en-GB" },
      { voiceURI: "second", name: "B", lang: "en-GB" },
    ];
    expect(rankVoices(tied, "en", 5).map((v) => v.voiceURI)).toEqual(["first", "second"]);
  });

  it("drops voices that share no language with the locale", () => {
    const mixed: VoiceOption[] = [
      { voiceURI: "ja", name: "Kyoko", lang: "ja-JP" },
      { voiceURI: "en", name: "Daniel", lang: "en-GB" },
    ];
    expect(rankVoices(mixed, "en", 5).map((v) => v.voiceURI)).toEqual(["en"]);
  });
});
