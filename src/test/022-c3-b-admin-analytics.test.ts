import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const read = (path: string) => readFileSync(join(process.cwd(), path), "utf8");

describe("C3-B admin analytics query states", () => {
  const installs = read("src/routes/admin.installs.tsx");
  const pwaInstallHook = read("src/hooks/use-pwa-install.ts");
  const invites = read("src/routes/admin.invite-analytics.tsx");
  const funnel = read("src/routes/admin.funnel.tsx");
  const funnelServer = read("src/lib/admin-truth.functions.ts");

  it("keeps failed install reads separate from a real empty result and offers retry", () => {
    expect(installs).toContain("Unable to load install analytics. Try again.");
    expect(installs).toContain('role="alert"');
    expect(installs).toContain("setTick((tick) => tick + 1)");
    expect(installs).not.toContain("setEvents([])");
  });

  it("keeps install figures tied to a selected date window and discloses the row cap", () => {
    expect(installs).toContain("const WINDOWS = [7, 30, 90] as const");
    expect(installs).toContain('.gte("created_at", since)');
    expect(installs).toContain("setEventTotal(count ?? null)");
    expect(installs).toContain("newest {events.length.toLocaleString()} of {eventTotal.toLocaleString()}");
    expect(installs).toContain("No install events in this period.");
  });

  it("uses only event names emitted by the PWA hook and does not call prompt acceptance an install", () => {
    expect(pwaInstallHook).toContain('logEvent("shown"');
    expect(pwaInstallHook).toContain('logEvent("accepted"');
    expect(pwaInstallHook).toContain('logEvent("maybe_later"');
    expect(installs).toContain('by("shown")');
    expect(installs).toContain('by("accepted")');
    expect(installs).toContain('by("maybe_later")');
    expect(installs).toContain("These rows track prompt outcomes, not completed app installs.");
    expect(installs).not.toContain('by("prompt_shown")');
    expect(installs).not.toContain('by("installed")');
    expect(installs).not.toContain('by("update_shown")');
  });

  it("does not show zero invite metrics as an empty result after a failed read", () => {
    expect(invites).toContain("Unable to load invite-share analytics. Try again.");
    expect(invites).toMatch(/!error\s*&&\s*filtered\.length\s*===\s*0/);
    expect(invites).toContain("No invite_share events match these filters.");
    expect(invites).toContain("Showing {filtered.length} of {rows?.length ?? 0} (latest 500).");
    expect(invites).not.toContain("setError(error.message)");
  });

  it("fails closed when required join funnel projections fail", () => {
    expect(funnelServer).toContain("sessionError || !sess");
    expect(funnelServer).toContain("paymentError || !pays");
    expect(funnelServer).toContain("let browserJoinTaps: number | null = 0");
    expect(funnelServer).toContain("let attendanceAuditCheckins: number | null = 0");
  });

  it("shows a safe retry state instead of raw query errors or a blank funnel", () => {
    expect(funnel).toContain("Join funnel data is temporarily unavailable. Try again.");
    expect(funnel).toContain('role="alert"');
    expect(funnel).toContain("refetch()");
    expect(funnel).not.toContain("(error as Error).message");
    expect(funnel).not.toContain("<AdminAccessDeniedNotice");
  });
});
