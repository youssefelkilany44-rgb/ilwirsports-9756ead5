import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { classifyAsk, tourTargetFor } from "@/lib/ask-ilwir/intent";

describe("the question a new player actually asks", () => {
  it("understands 'How i book session' — the exact phrasing that used to fail", () => {
    // Screenshotted from the live app: this got "I didn't catch that".
    // The router recognised the literal "how do i" and nothing else.
    const r = classifyAsk("How i book session");
    expect(r.kind).toBe("tour");
    expect(r.tourTarget).toBe("join_session");
  });

  it.each([
    "how do i book a session",
    "how to book a session",
    "how can i join a game",
    "how i join session",
    "how do you rsvp",
    "where do i sign up",
  ])("understands %j", (q) => {
    expect(classifyAsk(q).kind).toBe("tour");
  });

  it("understands booking words with no question lead at all", () => {
    // "join a session" had no vocabulary anywhere in the router.
    expect(classifyAsk("book a session").kind).toBe("tour");
    expect(classifyAsk("rsvp").kind).toBe("tour");
  });

  it("never answers a booking question with the shrug", () => {
    for (const q of ["how i book session", "how do i book", "i want to join a game"]) {
      expect(classifyAsk(q).kind).not.toBe("unknown");
    }
  });
});

describe("routing that already worked keeps working", () => {
  it("still lists sessions rather than opening a tutorial about them", () => {
    // Rule order is load-bearing: "show me" appears in the tour rule too.
    const r = classifyAsk("show me sessions in penang");
    expect(r.kind).toBe("action");
    expect(r.action).toBe("find_sessions");
    expect(r.input.city).toBe("penang");
  });

  it("keeps greeting, help, thanks and profile", () => {
    expect(classifyAsk("salam").kind).toBe("greeting");
    expect(classifyAsk("what can you do").kind).toBe("help");
    expect(classifyAsk("shukran").kind).toBe("thanks");
    expect(classifyAsk("profile").action).toBe("my_profile_summary");
    expect(classifyAsk("").kind).toBe("empty");
  });

  it("keeps the deen / store / check-in shortcuts", () => {
    expect(classifyAsk("qibla direction").kind).toBe("deen");
    expect(classifyAsk("my order receipt").kind).toBe("store");
    expect(classifyAsk("scan qr").kind).toBe("checkin");
  });

  it("still has an unknown branch for genuinely unrelated text", () => {
    expect(classifyAsk("pineapple").kind).toBe("unknown");
  });
});

describe("walkthrough targeting", () => {
  it("sends each question to the guide that answers it", () => {
    expect(tourTargetFor("how do i check in")).toBe("check_in_qr");
    expect(tourTargetFor("how do i host a session")).toBe("create_session");
    expect(tourTargetFor("how do i organise a game")).toBe("create_session");
    expect(tourTargetFor("how do i find a mosque")).toBe("find_mosque");
    expect(tourTargetFor("how do i change my phone")).toBe("update_profile");
    expect(tourTargetFor("how do i book")).toBe("join_session");
  });
});

describe("the companion uses the shared router", () => {
  it("no longer keeps its own copy of the rules", () => {
    const src = readFileSync("src/components/ask-ilwir/FloatingAskPill.tsx", "utf8");
    expect(src).toContain("classifyAsk");
    // The inline table is gone — a second copy is a second place to be wrong.
    expect(src).not.toContain('kind: "unknown", input: p');
  });
});
