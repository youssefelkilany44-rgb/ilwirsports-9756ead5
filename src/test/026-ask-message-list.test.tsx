/**
 * 026 T031 — the Ask message list never hides a message.
 *
 * The bug this guards against is a scroll container that clips, virtualises or
 * silently truncates the thread: a player asks three questions, scrolls, and
 * the first answer is gone. The list must render every message it is given,
 * keep long text wrapped rather than ellipsised, and keep the composer reachable
 * by scrolling (the parent owns the scroll container).
 *
 * `vitest.workspace.ts` sets `globals: false`, so Testing Library's auto-cleanup
 * never registers — every render below would stack.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { AskMessageList, type AskMessage } from "@/components/ask-ilwir/AskMessageList";

afterEach(cleanup);

function message(i: number, role: AskMessage["role"] = "assistant"): AskMessage {
  return {
    id: `m${i}`,
    role,
    text: `message number ${i}`,
    at: Date.parse("2026-10-29T02:05:00.000Z") + i * 1000,
  };
}

describe("026 T031 AskMessageList", () => {
  it("renders every message it is given, however long the thread", () => {
    const messages = Array.from({ length: 60 }, (_, i) =>
      message(i, i % 2 === 0 ? "user" : "assistant"),
    );

    render(<AskMessageList messages={messages} prompts={[]} pending={false} onPrompt={() => {}} />);

    for (const m of messages) {
      expect(screen.getByText(m.text)).toBeTruthy();
    }
    expect(document.querySelectorAll("li")).toHaveLength(60);
  });

  it("keeps long text wrapped instead of clipped", () => {
    const long = "a".repeat(400);
    render(
      <AskMessageList
        messages={[{ id: "long", role: "assistant", text: long, at: 1 }]}
        prompts={[]}
        pending={false}
        onPrompt={() => {}}
      />,
    );

    const row = screen.getByText(long);
    expect(row.className).toContain("whitespace-pre-wrap");
    expect(row.className).not.toContain("truncate");
    expect(row.className).not.toContain("line-clamp");
  });

  it("shows the topic prompts only while the thread is empty", () => {
    const onPrompt = vi.fn();
    const { rerender } = render(
      <AskMessageList
        messages={[]}
        prompts={["Find a session", "Show my profile"]}
        pending={false}
        onPrompt={onPrompt}
      />,
    );

    fireEvent.click(screen.getByText("Find a session"));
    expect(onPrompt).toHaveBeenCalledWith("Find a session");

    rerender(
      <AskMessageList
        messages={[message(1)]}
        prompts={["Find a session", "Show my profile"]}
        pending={false}
        onPrompt={onPrompt}
      />,
    );
    expect(screen.queryByText("Find a session")).toBeNull();
  });

  it("shows the typing indicator only while an answer is pending", () => {
    const { rerender } = render(
      <AskMessageList
        messages={[]}
        prompts={[]}
        pending={true}
        onPrompt={() => {}}
        typingLabel="Thinking…"
      />,
    );
    expect(screen.getByTestId("ask-typing")).toBeTruthy();
    expect(screen.getByText("Thinking…")).toBeTruthy();

    rerender(
      <AskMessageList
        messages={[]}
        prompts={[]}
        pending={false}
        onPrompt={() => {}}
        typingLabel="Thinking…"
      />,
    );
    expect(screen.queryByTestId("ask-typing")).toBeNull();
  });

  it("renders the guides slot under the prompts, and only in the empty state", () => {
    const { rerender } = render(
      <AskMessageList
        messages={[]}
        prompts={["Find a session"]}
        pending={false}
        onPrompt={() => {}}
        footer={<p>Guided walks</p>}
      />,
    );
    expect(screen.getByText("Guided walks")).toBeTruthy();

    rerender(
      <AskMessageList
        messages={[message(1)]}
        prompts={["Find a session"]}
        pending={false}
        onPrompt={() => {}}
        footer={<p>Guided walks</p>}
      />,
    );
    expect(screen.queryByText("Guided walks")).toBeNull();
  });
});

/**
 * T031's remaining acceptance: the thread must scroll itself, must offer a way
 * back when the reader has deliberately scrolled up, and must announce new
 * messages to a screen reader.
 *
 * jsdom performs no layout, so every geometry value is stubbed on the element.
 * That is honest here: the assertions are about the *decisions* the component
 * makes from a geometry (scroll or offer a pill), not about pixels.
 */
describe("026 T031 — the thread follows the conversation", () => {
  /** jsdom does not implement scrollIntoView; without a stub the call throws. */
  const scrollIntoView = vi.fn();
  beforeEach(() => {
    scrollIntoView.mockReset();
    Element.prototype.scrollIntoView = scrollIntoView as unknown as typeof Element.prototype.scrollIntoView;
  });

  function thread(count: number) {
    return Array.from({ length: count }, (_, i) => message(i, i % 2 === 0 ? "user" : "assistant"));
  }

  /** Gives the scroll region a geometry jsdom cannot compute. */
  function stubGeometry(el: HTMLElement, scrollHeight: number, clientHeight: number, scrollTop: number) {
    Object.defineProperty(el, "scrollHeight", { value: scrollHeight, configurable: true });
    Object.defineProperty(el, "clientHeight", { value: clientHeight, configurable: true });
    Object.defineProperty(el, "scrollTop", { value: scrollTop, writable: true, configurable: true });
  }

  it("owns a real scroll container that cannot collapse", () => {
    render(<AskMessageList messages={thread(3)} prompts={[]} pending={false} onPrompt={() => {}} />);
    const scroller = screen.getByTestId("ask-thread-scroll");

    // `min-h-0` is the part that matters: without it a flex child refuses to
    // shrink below its content and the overflow never engages.
    expect(scroller.className).toContain("min-h-0");
    expect(scroller.className).toContain("flex-1");
    expect(scroller.className).toContain("overflow-y-auto");
  });

  it("announces the thread politely so a screen reader hears the answer", () => {
    render(<AskMessageList messages={thread(2)} prompts={[]} pending={false} onPrompt={() => {}} />);
    const scroller = screen.getByTestId("ask-thread-scroll");

    expect(scroller.getAttribute("aria-live")).toBe("polite");
    expect(scroller.getAttribute("aria-relevant")).toContain("additions");
  });

  it("scrolls to the newest message when the reader is already at the bottom", () => {
    const { rerender } = render(
      <AskMessageList messages={thread(20)} prompts={[]} pending={false} onPrompt={() => {}} />,
    );
    const scroller = screen.getByTestId("ask-thread-scroll");
    // 1000 tall, 400 visible, scrolled to 600 → exactly at the bottom.
    stubGeometry(scroller, 1000, 400, 600);
    fireEvent.scroll(scroller);
    scrollIntoView.mockReset();

    rerender(<AskMessageList messages={thread(21)} prompts={[]} pending={false} onPrompt={() => {}} />);

    expect(scrollIntoView).toHaveBeenCalled();
    expect(screen.queryByTestId("ask-new-messages")).toBeNull();
  });

  it("offers a way back instead of yanking the view when the reader scrolled up", () => {
    const { rerender } = render(
      <AskMessageList messages={thread(20)} prompts={[]} pending={false} onPrompt={() => {}} />,
    );
    const scroller = screen.getByTestId("ask-thread-scroll");
    // 1000 tall, 400 visible, scrolled to 0 → 600px above the bottom.
    stubGeometry(scroller, 1000, 400, 0);
    fireEvent.scroll(scroller);
    scrollIntoView.mockReset();

    rerender(<AskMessageList messages={thread(21)} prompts={[]} pending={false} onPrompt={() => {}} />);

    // The reader is reading something older; do not move it under them.
    expect(scrollIntoView).not.toHaveBeenCalled();
    const pill = screen.getByTestId("ask-new-messages");
    expect(pill).toBeTruthy();

    fireEvent.click(pill);
    expect(scrollIntoView).toHaveBeenCalled();
    expect(screen.queryByTestId("ask-new-messages")).toBeNull();
  });

  // Negative control: the chips/prompts disappearing must never take messages
  // with them. If this ever fails, the thread is hiding history.
  it("still renders every message once the prompts are gone", () => {
    const messages = thread(20);
    render(
      <AskMessageList
        messages={messages}
        prompts={["Find a session", "Show my profile"]}
        pending={false}
        onPrompt={() => {}}
      />,
    );

    expect(screen.queryByText("Find a session")).toBeNull();
    expect(document.querySelectorAll("li")).toHaveLength(20);
    for (const m of messages) expect(screen.getByText(m.text)).toBeTruthy();
  });
});
