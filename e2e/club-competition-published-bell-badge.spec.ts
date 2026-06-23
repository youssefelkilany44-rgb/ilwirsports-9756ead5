/**
 * Part 4 — Bell-badge E2E. Verifies that the `club_competition_published`
 * notification kind fans out to every club member when a league or
 * tournament tied to a club is published.
 *
 * Requires CI env:
 *   E2E_FIXTURES_ENABLED=1          (server-side; gates the fixture fns)
 *   E2E_OWNER_EMAIL, E2E_OWNER_PASS (admin-role user)
 *   E2E_MEMBER_EMAIL, E2E_MEMBER_PASS, E2E_MEMBER_USER_ID
 *
 * Skipped automatically when those secrets are absent so the suite stays
 * green for contributors without admin credentials.
 */
import { test, expect } from "@playwright/test";

const ENV = {
  ownerEmail: process.env.E2E_OWNER_EMAIL,
  ownerPass: process.env.E2E_OWNER_PASS,
  memberEmail: process.env.E2E_MEMBER_EMAIL,
  memberPass: process.env.E2E_MEMBER_PASS,
  memberUserId: process.env.E2E_MEMBER_USER_ID,
};

const ready = Object.values(ENV).every(Boolean);

test.describe("club_competition_published bell badge", () => {
  test.skip(!ready, "Set E2E_OWNER_* and E2E_MEMBER_* secrets to enable");

  let clubId: string | null = null;

  test.afterEach(async ({ request }) => {
    if (!clubId) return;
    await request.post("/_serverFn/e2eResetClub", {
      data: { data: { clubId } },
    });
    clubId = null;
  });

  test("league publish increments member bell count by 1", async ({ page, request }) => {
    // 1. Sign in as owner via the app's auth page.
    await page.goto("/auth");
    await page.getByLabel(/email/i).fill(ENV.ownerEmail!);
    await page.getByLabel(/password/i).fill(ENV.ownerPass!);
    await page.getByRole("button", { name: /sign in/i }).click();
    await page.waitForURL((u) => !u.pathname.startsWith("/auth"), { timeout: 15_000 });

    // 2. Owner creates club + adds the test member.
    const club = await request.post("/_serverFn/e2eCreateClub", {
      data: { data: { name: `E2E Club ${Date.now()}` } },
    });
    expect(club.ok()).toBeTruthy();
    clubId = (await club.json()).clubId;

    const add = await request.post("/_serverFn/e2eAddClubMember", {
      data: { data: { clubId, userId: ENV.memberUserId } },
    });
    expect(add.ok()).toBeTruthy();

    // 3. Snapshot baseline bell count for the member.
    const before = await request.get(
      `/_serverFn/e2eReadBellCounts?data=${encodeURIComponent(JSON.stringify({ userId: ENV.memberUserId }))}`,
    );
    const baseline = (await before.json()).club_competition_published as number;

    // 4. Publish a league.
    const lg = await request.post("/_serverFn/e2ePublishLeague", {
      data: { data: { clubId, name: "E2E League" } },
    });
    expect(lg.ok()).toBeTruthy();

    // 5. Assert +1 via the same admin read.
    const after = await request.get(
      `/_serverFn/e2eReadBellCounts?data=${encodeURIComponent(JSON.stringify({ userId: ENV.memberUserId }))}`,
    );
    expect((await after.json()).club_competition_published).toBe(baseline + 1);

    // 6. Publish a tournament — assert +2.
    const tn = await request.post("/_serverFn/e2ePublishTournament", {
      data: { data: { clubId, name: "E2E Tournament" } },
    });
    expect(tn.ok()).toBeTruthy();
    const after2 = await request.get(
      `/_serverFn/e2eReadBellCounts?data=${encodeURIComponent(JSON.stringify({ userId: ENV.memberUserId }))}`,
    );
    expect((await after2.json()).club_competition_published).toBe(baseline + 2);
  });
});
