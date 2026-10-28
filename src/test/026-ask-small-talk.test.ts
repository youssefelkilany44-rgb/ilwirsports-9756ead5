/**
 * 026 T034 — small talk is answered, never stonewalled.
 *
 * The pill must always leave the player a way forward: a greeting gets a warm
 * line, an unrecognised question gets an honest one, and both end with the same
 * three chips. This file pins the pure half (classifier + chips) and the wiring
 * half (the pill passes the chips to the list) without mounting the chat.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { classifyAsk } from "@/lib/ask-ilwir/intent";
import { NEVER_DEAD_END_CHIPS, chipsForIntent } from "@/lib/ask-ilwir/reply-chips";
import { DOMAIN_DICTIONARIES } from "@/lib/i18n-domain-resources";

const ROOT = process.cwd();
const read = (path: string) => readFileSync(join(ROOT, path), "utf8");

describe("026 T034 small talk and never dead-end", () => {
  it("classifies a greeting as a greeting", () => {
    expect(classifyAsk("hello").kind).toBe("greeting");
    expect(classifyAsk("salam").kind).toBe("greeting");
  });

  it("treats 'how is everything' as small talk, not as an action", () => {
    const intent = classifyAsk("how is everything");
    expect(intent.kind).toBe("unknown");
    expect(chipsForIntent(intent.kind)).toHaveLength(3);
  });

  it("offers the three ways forward after a thank-you and a help request", () => {
    expect(chipsForIntent("thanks")).toHaveLength(3);
    expect(chipsForIntent("help")).toHaveLength(3);
    expect(NEVER_DEAD_END_CHIPS.map((chip) => chip.labelKey)).toEqual([
      "ask.chips.findSession",
      "ask.chips.myProfile",
      "ask.chips.checkin",
    ]);
    // The prompt is canonical English even when the label is translated.
    expect(NEVER_DEAD_END_CHIPS.map((chip) => chip.prompt)).toEqual([
      "find a session",
      "show my profile",
      "how do I check in?",
    ]);
  });

  it("offers no chips after an answer that already contains data", () => {
    expect(chipsForIntent("action")).toEqual([]);
    expect(chipsForIntent("tour")).toEqual([]);
    expect(chipsForIntent("checkin")).toEqual([]);
  });

  it("the pill asks for the chips by intent and passes them to the list", () => {
    const pill = read("src/components/ask-ilwir/FloatingAskPill.tsx");
    expect(pill).toContain("chipsForIntent(");
    expect(pill).toContain("suggestions={suggestions.map((chip) => ({");
    expect(pill).toContain("label: t(chip.labelKey)");
    expect(pill).toContain("prompt: chip.prompt");
    // The chips are rendered as buttons that send a prompt, not as dead text.
    const list = read("src/components/ask-ilwir/AskMessageList.tsx");
    expect(list).toContain("suggestions");
    expect(list).toContain("onPrompt(suggestion.prompt)");
  });

  it("T036: every new Ask key is translated in all seven locales", () => {
    const keys = [
      "ask.pill.greeting",
      "ask.pill.thinking",
      "ask.pill.guides",
      "ask.chips.findSession",
      "ask.chips.myProfile",
      "ask.chips.checkin",
    ] as const;
    for (const locale of ["ms", "ar", "id", "tr", "ur", "fr"] as const) {
      for (const key of keys) {
        expect(DOMAIN_DICTIONARIES[locale][key], `${locale} ${key}`).toBeTruthy();
        expect(DOMAIN_DICTIONARIES[locale][key], `${locale} ${key}`).not.toBe(
          DOMAIN_DICTIONARIES.en[key],
        );
      }
    }
  });
});
