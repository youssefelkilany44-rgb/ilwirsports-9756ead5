import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderToStaticMarkup } from "react-dom/server";
import { SkipToContent } from "@/components/navigation/SkipToContent";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("shared keyboard content bypass", () => {
  it("exposes a native same-page link in server markup", () => {
    const html = renderToStaticMarkup(<SkipToContent />);
    expect(html).toContain('href="#main-content"');
    expect(html).toContain("Skip to content");
  });

  it("moves keyboard focus past repeated app chrome and then to the first page action", async () => {
    const user = userEvent.setup();
    render(
      <>
        <SkipToContent />
        <main id="main-content" tabIndex={-1}>
          <header>
            <a href="/notifications">Notifications</a>
          </header>
          <div id="app-shell-content" tabIndex={-1}>
            <h1>Sessions</h1>
            <button type="button">Find a session</button>
          </div>
        </main>
      </>,
    );
    const content = document.getElementById("app-shell-content")!;
    const scroll = vi.spyOn(content, "scrollIntoView").mockImplementation(() => {});
    await user.tab();
    expect(screen.getByRole("link", { name: "Skip to content" })).toHaveFocus();
    await user.keyboard("{Enter}");
    expect(content).toHaveFocus();
    expect(scroll).toHaveBeenCalledWith({ block: "start", behavior: "instant" });
    await user.tab();
    expect(screen.getByRole("button", { name: "Find a session" })).toHaveFocus();
  });

  it("uses the root landmark on standalone pages", async () => {
    const user = userEvent.setup();
    render(
      <>
        <SkipToContent />
        <a href="/">Home</a>
        <main id="main-content" tabIndex={-1}>
          <button type="button">Download</button>
        </main>
      </>,
    );
    const main = screen.getByRole("main");
    vi.spyOn(main, "scrollIntoView").mockImplementation(() => {});
    await user.tab();
    await user.keyboard("{Enter}");
    expect(main).toHaveFocus();
    await user.tab();
    expect(screen.getByRole("button", { name: "Download" })).toHaveFocus();
  });

  it("resolves the currently mounted target after route content changes", () => {
    const { rerender } = render(
      <>
        <SkipToContent />
        <main id="main-content" tabIndex={-1}>
          <div id="app-shell-content" tabIndex={-1} />
        </main>
      </>,
    );
    const oldTarget = document.getElementById("app-shell-content")!;
    const oldFocus = vi.spyOn(oldTarget, "focus");
    rerender(
      <>
        <SkipToContent />
        <main id="main-content" tabIndex={-1} />
      </>,
    );
    const currentTarget = screen.getByRole("main");
    vi.spyOn(currentTarget, "scrollIntoView").mockImplementation(() => {});
    fireEvent.click(screen.getByRole("link", { name: "Skip to content" }));
    expect(currentTarget).toHaveFocus();
    expect(oldFocus).not.toHaveBeenCalled();
  });

  it("preserves modified-link behavior and the native fallback when no target is mounted", () => {
    const { rerender } = render(
      <>
        <SkipToContent />
        <main id="main-content" tabIndex={-1} />
      </>,
    );
    const main = screen.getByRole("main");
    const focus = vi.spyOn(main, "focus");
    const link = screen.getByRole("link", { name: "Skip to content" });
    expect(fireEvent.click(link, { ctrlKey: true })).toBe(true);
    expect(focus).not.toHaveBeenCalled();
    rerender(<SkipToContent />);
    expect(fireEvent.click(screen.getByRole("link", { name: "Skip to content" }))).toBe(true);
  });
});
