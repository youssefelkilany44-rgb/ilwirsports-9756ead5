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
    expect([...NEVER_DEAD_END_CHIPS]).toEqual([
      "Find a session",
      "My profile",
      "How check-in works",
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
    expect(pill).toMatch(/suggestions=\{[^}]+\}/);
    // The chips are rendered as buttons that send a prompt, not as dead text.
    const list = read("src/components/ask-ilwir/AskMessageList.tsx");
    expect(list).toContain("suggestions");
    expect(list).toContain("onPrompt(suggestion)");
  });
});
