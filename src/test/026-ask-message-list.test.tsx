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
import { afterEach, describe, expect, it, vi } from "vitest";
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
