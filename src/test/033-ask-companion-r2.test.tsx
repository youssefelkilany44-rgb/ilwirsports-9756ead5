import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { AskMessageList } from "@/components/ask-ilwir/AskMessageList";
import { trustedAskUrl } from "@/lib/ask-ilwir/trusted-link";

afterEach(cleanup);

describe("Spec 033 R2 — trustworthy Ask walkthrough actions", () => {
  it("accepts only HTTPS links to actual ILWIR journeys", () => {
    expect(trustedAskUrl("https://ilwirsports.app/deep/walkthrough/check_in_qr"))
      .toBe("https://ilwirsports.app/deep/walkthrough/check_in_qr");
    expect(trustedAskUrl("https://ilwirsports.app/join/rsx-9pm-to-11pm"))
      .toBe("https://ilwirsports.app/join/rsx-9pm-to-11pm");
    expect(trustedAskUrl("https://ilwirsports.app.evil.test/deep/walkthrough/check_in_qr")).toBeNull();
    expect(trustedAskUrl("http://ilwirsports.app/deep/walkthrough/check_in_qr")).toBeNull();
    expect(trustedAskUrl("javascript:alert(1)")).toBeNull();
    expect(trustedAskUrl("https://ilwirsports.app/checkout?payment=secret")).toBeNull();
  });

  it("shows an actual link and copies the verified walkthrough URL", async () => {
    const writeText = vi.fn(async () => {});
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
    const url = "https://ilwirsports.app/deep/walkthrough/check_in_qr";
    const onNavigate = vi.fn();
    render(
      <AskMessageList
        messages={[{ id: "a1", role: "assistant", text: "Opening the walkthrough — tap here: " + url, at: Date.now() }]}
        prompts={[]}
        pending={false}
        onPrompt={() => {}}
        onNavigate={onNavigate}
      />,
    );
    const link = screen.getByRole("link", { name: /open walkthrough/i });
    expect(link.getAttribute("href")).toBe(url);
    fireEvent.click(screen.getByRole("button", { name: /copy link/i }));
    await waitFor(() => expect(writeText).toHaveBeenCalledWith(url));
    expect(screen.getByRole("status").textContent).toMatch(/copied/i);
    fireEvent.click(link);
    expect(onNavigate).toHaveBeenCalledTimes(1);
  });

  it("does not turn a forged URL into a clickable link", () => {
    render(
      <AskMessageList
        messages={[{ id: "a2", role: "assistant", text: "https://ilwirsports.app.evil.test/join/fake", at: Date.now() }]}
        prompts={[]}
        pending={false}
        onPrompt={() => {}}
      />,
    );
    expect(screen.queryByTestId("ask-internal-link")).toBeNull();
    expect(screen.getByText(/ilwirsports.app.evil.test/)).toBeTruthy();
  });
});

describe("Spec 033 R2 — sheet controls never compete with the transcript", () => {
  const src = readFileSync("src/components/ask-ilwir/FloatingAskPill.tsx", "utf8");
  it("reserves height for fixed header, topic row and composer", () => {
    expect(src).toContain('data-testid="ask-topic-row"');
    expect(src).toContain('data-testid="ask-sheet"');
    expect(src).toContain('data-testid="ask-composer"');
    expect(src).toContain("shrink-0");
    expect(src).not.toContain('maxHeight: expanded ? "95dvh" : "62dvh"');
  });
  it("keeps voice opt-in and status visible without automatically expanding its full picker", () => {
    expect(src).toContain("aria-pressed={speakOn}");
    expect(src).toContain("setShowVoiceSettings");
    expect(src).toContain('data-testid="ask-voice-state"');
  });
});

describe("Spec 033 R2 — honest player prompts", () => {
  const src = readFileSync("src/components/ask-ilwir/FloatingAskPill.tsx", "utf8");
  it("does not promise friend analytics, unverified trends or GPS proximity", () => {
    expect(src).not.toContain("What sessions do my friends join?");
    expect(src).not.toContain("Show trending venues");
    expect(src).not.toContain("What's my reputation?");
    expect(src).toContain('"Find upcoming sessions"');
    expect(src).toContain("not ranked by GPS distance");
  });
  it("touch handle uses click once, not touch-end and click twice", () => {
    expect(src).not.toContain("if (!movedRef.current) onToggle()");
    expect(src).toContain("onClick={onToggle}");
    expect(src).toContain("e.preventDefault()");
  });
});
