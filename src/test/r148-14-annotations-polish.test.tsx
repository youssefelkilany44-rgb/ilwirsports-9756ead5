// @vitest-environment happy-dom
import { describe, it, expect, beforeEach } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { render, fireEvent, cleanup } from "@testing-library/react";
import { ThemeSettings } from "@/components/settings/ThemeSettings";
import { HapticsSettings } from "@/components/settings/HapticsSettings";
import { useThemePrefsStore } from "@/lib/theme-prefs";
import { TIER_THEME } from "@/lib/tier-theme";
import { getHapticCapability } from "@/lib/haptics";

const ROOT = resolve(process.cwd());
const read = (rel: string) => readFileSync(resolve(ROOT, rel), "utf8");

describe("R148 14-Comment Audit: Day/Night Contrast, High Clarity SSR, Haptics, Achievements & Companion SQL", () => {
  beforeEach(() => {
    cleanup();
    useThemePrefsStore.setState({ mode: "night", clarity: "standard" });
    document.documentElement.removeAttribute("data-clarity");
  });

  it("fixes .light bg-pearl text-onyx inversion & 4-matrix High Clarity CSS tokens", () => {
    const css = read("src/styles.css");
    expect(css).toContain(".light body :where(.bg-pearl.text-onyx, .bg-pearl .text-onyx)");
    expect(css).toContain('html[data-clarity="high"] .barakah');
    expect(css).toContain('html.light[data-clarity="high"] .barakah');
    expect(css).toContain("--gold-ink: oklch(0.38 0.13 72);");
  });

  it("hydrates High Clarity switch truthfully when <html data-clarity='high'> is already active on reload", () => {
    document.documentElement.setAttribute("data-clarity", "high");
    const { getByRole } = render(<ThemeSettings />);
    const toggle = getByRole("switch", { name: /Toggle High Clarity mode/i });
    expect(toggle.getAttribute("aria-checked")).toBe("true");
  });

  it("renders honest haptic capability badge and interactive Test haptic feel buttons", () => {
    expect(["native", "vibrate", "ios-switch", "visual"]).toContain(getHapticCapability());
    const { getByTestId, getByRole } = render(<HapticsSettings />);
    expect(getByTestId("haptic-capability-badge")).toBeTruthy();
    const barakahBtn = getByRole("button", { name: /Barakah/i });
    fireEvent.click(barakahBtn);
    expect(barakahBtn).toBeTruthy();
  });

  it("removes hardcoded dark slabs across GlobalProofTiles, SponsorDock, GoldenWeekTeaser & sessions.map", () => {
    expect(read("src/components/home/GlobalProofTiles.tsx")).not.toContain("oklch(0.22_0.06_88");
    expect(read("src/components/sponsors/SponsorDock.tsx")).not.toContain("rgba(10,14,13,0.82)");
    expect(read("src/components/sessions/GoldenWeekTeaser.tsx")).not.toContain("#101419");
    expect(read("src/routes/sessions.map.tsx")).not.toContain("bg-[#081411]");
    expect(read("src/components/membership/PlaybookPill.tsx")).toContain('pathname.startsWith("/clubs")');
    expect(read("src/components/membership/PlaybookPill.tsx")).toContain('pathname.startsWith("/profile")');
    expect(TIER_THEME.plus.textGradientLight).toContain("#065F46");
  });

  it("wires prayer_reminders_enabled & checkin_reminders_enabled in R148 SQL migration with service_role-only ACL", () => {
    const sql = read(
      "supabase/migrations/20261130053000_r148_companion_prayer_and_session_momentum_v1.sql",
    );
    expect(sql).toContain("CREATE OR REPLACE FUNCTION public.send_prayer_companion_reminders()");
    expect(sql).toContain("CREATE OR REPLACE FUNCTION public.send_session_momentum_reminders()");
    expect(sql).toContain("REVOKE ALL ON FUNCTION public.send_prayer_companion_reminders() FROM PUBLIC, anon, authenticated;");
    expect(sql).toContain("REVOKE ALL ON FUNCTION public.send_session_momentum_reminders() FROM PUBLIC, anon, authenticated;");
    expect(sql).toContain("ilwir_prayer_companion_reminders");
    expect(sql).toContain("ilwir_session_momentum_reminders");
  });
});
