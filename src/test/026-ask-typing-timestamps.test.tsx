/**
 * 026 T032 — every Ask message carries a readable time.
 *
 * A chat without timestamps cannot answer "did it answer me just now, or is
 * this yesterday's reply?". Each row gets a `<time dateTime>` element: the
 * machine value is the ISO instant, the visible value is the locale's clock
 * format. The attribute is what the test pins, because a visible "2:05 PM"
 * depends on the ICU data the runner happens to ship.
 *
 * `globals: false` in `vitest.workspace.ts` means no auto-cleanup.
 */
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { AskMessageList, type AskMessage } from "@/components/ask-ilwir/AskMessageList";

afterEach(cleanup);

const AT = Date.parse("2026-10-29T02:05:00.000Z");

describe("026 T032 Ask timestamps", () => {
  it("gives every row a time element carrying the exact instant", () => {
    const messages: AskMessage[] = [
      { id: "u", role: "user", text: "how do I check in?", at: AT },
      { id: "a", role: "assistant", text: "Open the session and tap Check in.", at: AT + 4000 },
    ];

    const { container } = render(
      <AskMessageList
        messages={messages}
        prompts={[]}
        pending={false}
        onPrompt={() => {}}
        locale="en"
      />,
    );

    const times = Array.from(container.querySelectorAll("time"));
    expect(times).toHaveLength(2);
    expect(times[0]?.getAttribute("datetime")).toBe("2026-10-29T02:05:00.000Z");
    expect(times[1]?.getAttribute("datetime")).toBe("2026-10-29T02:05:04.000Z");
    expect(times[0]?.textContent?.trim()).not.toBe("");
  });

  it("keeps the timestamp out of the screen-reader sentence for the message", () => {
    const { container } = render(
      <AskMessageList
        messages={[{ id: "u", role: "user", text: "hello", at: AT }]}
        prompts={[]}
        pending={false}
        onPrompt={() => {}}
      />,
    );

    const row = container.querySelector("li");
    expect(row?.textContent).toContain("hello");
    // The time is a sibling of the bubble text, not concatenated into it, so a
    // screen reader announces the message and then the time as separate nodes.
    const text = row?.querySelector("p");
    expect(text?.textContent).toBe("hello");
    expect(text?.querySelector("time")).toBeNull();
    expect(row?.querySelector("time")?.textContent).not.toContain("hello");
  });

  it("labels the typing indicator for screen readers and stops it under reduced motion", () => {
    render(
      <AskMessageList
        messages={[]}
        prompts={[]}
        pending={true}
        onPrompt={() => {}}
        typingLabel="Thinking…"
      />,
    );

    const indicator = screen.getByTestId("ask-typing");
    expect(indicator.getAttribute("role")).toBe("status");
    expect(indicator.querySelector(".sr-only")?.textContent).toBe("Thinking…");
    // The dots are decorative and must not animate when motion is reduced.
    const dots = indicator.querySelectorAll(".motion-reduce\\:animate-none");
    expect(dots.length).toBeGreaterThan(0);
    expect(indicator.querySelector('[aria-hidden="true"]')).toBeTruthy();
  });
});
