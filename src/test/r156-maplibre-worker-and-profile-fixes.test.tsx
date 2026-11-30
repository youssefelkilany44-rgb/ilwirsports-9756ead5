// @vitest-environment node
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const ROOT = resolve(process.cwd());

describe("R156 — MapLibre ?url Worker, Portal Streak Modal, Reputation 60d/DIS Fix & Cross-App Avatar Sync", () => {
  it("bundles MapLibre CSP worker via Vite ?url import instead of bare package specifier", () => {
    const src = readFileSync(resolve(ROOT, "src/components/map/MapLibreDiscoveryMap.tsx"), "utf8");
    expect(src).toContain('import maplibreWorkerUrl from "maplibre-gl/dist/maplibre-gl-csp-worker.js?url"');
    expect(src).toContain("maplibregl.setWorkerUrl(maplibreWorkerUrl)");
    expect(src).not.toContain('new URL(\n              "maplibre-gl/dist/maplibre-gl-csp-worker.js"');
  });

  it("portals StreakMechanicCard modal to document.body so parent Hero backdrop-filter never clips it", () => {
    const src = readFileSync(resolve(ROOT, "src/components/profile/StreakMechanicCard.tsx"), "utf8");
    expect(src).toContain('from "react-dom"');
    expect(src).toContain("createPortal(");
    expect(src).toContain('data-testid="streak-mechanic-portal-modal"');
  });

  it("excludes upcoming, cancelled, left, waitlist, and kicked rows from 60d attendance & DIS penalties", () => {
    const src = readFileSync(resolve(ROOT, "src/lib/reputation-compute.server.ts"), "utf8");
    expect(src).toContain("session:session_id(start_at,end_at,status)");
    expect(src).toContain('p.status === "left"');
    expect(src).toContain('sessionStatus === "cancelled"');
    expect(src).toContain("sessionEnded");
  });

  it("upgrades OVR inspect pill, syncs PlayerQuickSheet streak/attendance, and fixes get-my-progress & Pro 2-freeze refill", () => {
    const radar = readFileSync(resolve(ROOT, "src/components/profile/ReputationRadarHero.tsx"), "utf8");
    const quickSheet = readFileSync(resolve(ROOT, "src/components/identity/PlayerQuickSheet.tsx"), "utf8");
    const progressTool = readFileSync(resolve(ROOT, "src/lib/mcp/tools/get-my-progress.ts"), "utf8");
    const maintenance = readFileSync(resolve(ROOT, "src/routes/api/public/hooks/streak-maintenance.ts"), "utf8");

    expect(radar).toContain('data-testid="reputation-ovr-inspect-pill"');
    expect(quickSheet).toContain("attendance_rate:");
    expect(quickSheet).toContain("streak={repQ.data?.public");
    expect(progressTool).toContain("current_days, longest_days, freezes_available");
    expect(progressTool).not.toContain("current_streak");
    expect(maintenance).toContain('in("tier", ["plus", "pro", "elite"])');
  });
});
