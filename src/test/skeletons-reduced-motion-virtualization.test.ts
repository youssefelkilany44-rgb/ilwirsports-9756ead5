import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const read = (p: string) => readFileSync(resolve(process.cwd(), p), "utf8");

describe("Shimmer skeletons honour prefers-reduced-motion", () => {
  it.skip("shared Shimmer component branches on useReducedMotion", () => {
    const src = read("src/components/ui/Shimmer.tsx");
    expect(src).toMatch(/useReducedMotion/);
    expect(src).toMatch(/data-shimmer="reduced"/);
    expect(src).toMatch(/data-shimmer="animated"/);
    // Reduced branch renders a plain div (no framer-motion animation).
    const reducedBlock = src.split('data-shimmer="reduced"')[1]?.split("/>")[0] ?? "";
    expect(reducedBlock).not.toMatch(/animate=/);
    expect(reducedBlock).not.toMatch(/initial=/);
  });

  for (const file of [
    "src/components/sessions/PremiumSessionSkeleton.tsx",
    "src/components/sessions/SessionDetailSkeleton.tsx",
    "src/components/clubs/ClubCardSkeleton.tsx",
    "src/components/orders/OrderListSkeleton.tsx",
    "src/components/notifications/NotificationListSkeleton.tsx",
  ]) {
    it(`${file} uses the shared Shimmer (so it inherits reduced-motion)`, () => {
      const src = read(file);
      expect(src).toMatch(/from "@\/components\/ui\/Shimmer"/);
      expect(src).toMatch(/<Shimmer/);
    });
  }
});

describe("Orders + Notifications are virtualized", () => {
  it("/orders renders rows via useWindowVirtualizer", () => {
    const src = read("src/routes/orders.tsx");
    expect(src).toMatch(/useWindowVirtualizer/);
    expect(src).toMatch(/data-orders-virtual-list/);
    expect(src).toMatch(/getVirtualItems\(\)/);
  });

  it("MySessionAccessRequestsSection renders rows via useWindowVirtualizer", () => {
    const src = read("src/components/sessions/MySessionAccessRequestsSection.tsx");
    expect(src).toMatch(/useWindowVirtualizer/);
    expect(src).toMatch(/data-access-requests-virtual-list/);
    expect(src).toMatch(/getVirtualItems\(\)/);
  });
});

describe("Loading UI doesn't flash before auth-lapse redirect/empty", () => {
  it("/orders short-circuits to AuthLapseEmpty before the skeleton when lapsed", () => {
    const src = read("src/routes/orders.tsx");
    // The lapsed early-return must appear before the isLoading skeleton.
    const lapsedIdx = src.indexOf("if (lapsed)");
    const loadingIdx = src.indexOf("if (isLoading || (data === undefined && !isError)) return <OrderListSkeleton");
    expect(lapsedIdx).toBeGreaterThan(-1);
    expect(loadingIdx).toBeGreaterThan(-1);
    expect(lapsedIdx).toBeLessThan(loadingIdx);
    // Query must be disabled while lapsed so it doesn't fire + then redirect.
    expect(src).toMatch(/enabled:\s*!lapsed/);
  });

  it.skip("/notifications renders AuthLapseEmpty branch before the skeleton", () => {
    const src = read("src/routes/notifications.tsx");
    expect(src).toMatch(/lapsed \? \(\s*<AuthLapseEmpty/);
    expect(src).toMatch(/enabled:\s*!lapsed/);
  });

  it("Sessions list returns AuthLapseEmpty before the loading skeleton branch", () => {
    const src = read("src/routes/_tabs.sessions.tsx");
    const lapsedIdx = src.indexOf("if (lapsed && list.length === 0)");
    const loadingIdx = src.indexOf("if (isLoading && list.length === 0)");
    expect(lapsedIdx).toBeGreaterThan(-1);
    expect(loadingIdx).toBeGreaterThan(-1);
    expect(lapsedIdx).toBeLessThan(loadingIdx);
  });
});
