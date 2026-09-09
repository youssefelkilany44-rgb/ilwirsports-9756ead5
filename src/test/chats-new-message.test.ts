import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

/**
 * Lane C: the "New message" button in _tabs.chats.tsx had an aria-label but
 * no onClick (dead control). It is now wired to the REAL compose entry
 * that already exists in this codebase — universal search → player sheet
 * → Message → /dm/$userId — by focusing the search input. No second
 * messaging architecture. Plus bundled RTL/keyboard polish assertions.
 */
const FILE = "src/routes/_tabs.chats.tsx";
const src = () => readFileSync(resolve(process.cwd(), FILE), "utf8");

describe("Lane C: dead New-message button is wired to the real compose entry", () => {
  it("button has an onClick that focuses the search input", () => {
    const s = src();
    expect(s).toContain('data-testid="new-message-btn"');
    expect(s).toMatch(/onClick=\{[^}]*focusSearch[^}]*\}/);
    expect(s).toContain("searchInputRef.current?.focus()");
    expect(s).toContain('aria-label={t("chats.action.newMessage")}');
  });

  it("search input is the documented compose entry (universal search → openPlayer → /dm)", () => {
    const s = src();
    // Input carries the ref the button focuses.
    expect(s).toMatch(/<Input[\s\S]*?ref=\{searchInputRef\}/);
    // Universal search results route players through the quick sheet…
    expect(s).toContain("openPlayer(p.id)");
    // …whose Message action targets the canonical DM route.
    const sheet = readFileSync(
      resolve(process.cwd(), "src/components/identity/PlayerQuickSheet.tsx"),
      "utf8",
    );
    expect(sheet).toContain('to="/dm/$userId"');
  });

  it("search input is labelled for assistive tech + keyboard reachability", () => {
    const s = src();
    expect(s).toMatch(/<Input[\s\S]*?aria-label=\{t\("chats\.search\.placeholder"\)\}/);
    expect(s).toMatch(/<Input[\s\S]*?id="chats-search"/);
  });
});

describe("Lane C: inbox RTL + keyboard polish (Arabic/RTL)", () => {
  it("uses logical properties (no physical left/right/margin in inbox)", () => {
    const s = src();
    expect(s).not.toMatch(/absolute left-4/);
    expect(s).toContain("absolute start-4");
    expect(s).not.toMatch(/[^s]pl-11/); // input padding follows start
    expect(s).toContain("ps-11");
    expect(s).toContain("ms-2 inline-flex");
    expect(s).toContain("ms-auto shrink-0");
    expect(s).not.toContain("text-left");
    expect(s).toContain("text-start");
  });

  it("segment pills + archived + new-message are keyboard-focus visible", () => {
    const s = src();
    const focusCount = (s.match(/focus-visible:outline/g) ?? []).length;
    // new-message btn + segment pills + archived toggle
    expect(focusCount).toBeGreaterThanOrEqual(3);
  });

  it("unread stays single-source (read markers; no parallel badge state)", () => {
    const s = src();
    // Per-row unread comes from marker-derived counts…
    expect(s).toContain("row.unread");
    // …and the tab total hook reuses the same markers, not a second system.
    const total = readFileSync(
      resolve(process.cwd(), "src/hooks/use-chats-unread-total.ts"),
      "utf8",
    );
    expect(total).toContain("dm_reads");
    expect(total).toContain("session_chat_reads");
    expect(s).not.toMatch(/setUnread\(\s*\(u\)\s*=>\s*u\s*\+\s*1/);
  });
});
