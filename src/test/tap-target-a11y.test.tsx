import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { Segmented } from "@/components/ui/ilwir/Segmented";
import fs from "node:fs";
import path from "node:path";

describe("009 T028: Tap-Target & Keyboard Focus A11y Verification", () => {
  it("verifies Segmented renders buttons with min-h-[40px] and focus-visible outlines", () => {
    const items = [
      { value: "nearby", label: "Nearby Sessions" },
      { value: "mine", label: "My Sessions" },
    ];
    render(<Segmented items={items} value="nearby" onChange={() => {}} size="md" />);

    const tabs = screen.getAllByRole("tab");
    expect(tabs).toHaveLength(2);

    for (const tab of tabs) {
      // Must be a real button element
      expect(tab.tagName).toBe("BUTTON");
      // Must have min-h-[40px] or larger in className
      expect(tab.className).toContain("min-h-[40px]");
      // Must have visible keyboard focus outline styling
      expect(tab.className).toContain("focus-visible:ring-2");
      expect(tab.className).toContain("focus-visible:ring-emerald-glow");
    }
  });

  it("verifies public/offline.html exists, has valid HTML structure, retry affordance, and No Ego branding", () => {
    const offlineHtmlPath = path.resolve(process.cwd(), "public/offline.html");
    expect(fs.existsSync(offlineHtmlPath)).toBe(true);

    const content = fs.readFileSync(offlineHtmlPath, "utf-8");
    expect(content).toContain("<!doctype html>");
    expect(content).toContain("Retry Connection");
    expect(content).toContain("No Ego. Just ILWIR SPORTS.");
    expect(content).toContain("Offline Shell");
    expect(content).toContain("min-height: 48px");
  });

  it("verifies firebase-messaging-sw.js precaches offline shell and intercepts navigate requests", () => {
    const swPath = path.resolve(process.cwd(), "public/firebase-messaging-sw.js");
    expect(fs.existsSync(swPath)).toBe(true);

    const swContent = fs.readFileSync(swPath, "utf-8");
    expect(swContent).toContain("OFFLINE_CACHE");
    expect(swContent).toContain("/offline.html");
    expect(swContent).toContain('req.mode === "navigate"');
  });
});
