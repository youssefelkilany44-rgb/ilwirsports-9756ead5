/**
 * Part 4 — Bell-badge E2E. Verifies that the `club_competition_published`
 * notification kind fans out to every club member when a league or
 * tournament tied to a club is published.
 *
 * Requires CI env (see docs/bell-badge-e2e.md):
 *   E2E_FIXTURES_ENABLED=1          (server-side; gates the fixture fns)
 *   E2E_OWNER_EMAIL, E2E_OWNER_PASS (admin-role user)
 *   E2E_MEMBER_EMAIL, E2E_MEMBER_PASS, E2E_MEMBER_USER_ID
 *
 * Skipped automatically when those secrets are absent so the suite stays
 * green for contributors without admin credentials.
 */
import { test, expect, type APIRequestContext } from "@playwright/test";

const ENV = {
  ownerEmail: process.env.E2E_OWNER_EMAIL,
  ownerPass: process.env.E2E_OWNER_PASS,
  memberEmail: process.env.E2E_MEMBER_EMAIL,
  memberPass: process.env.E2E_MEMBER_PASS,
  memberUserId: process.env.E2E_MEMBER_USER_ID,
};

const ready = Object.values(ENV).every(Boolean);

async function readCount(request: APIRequestContext): Promise<number> {
  const res = await request.get(
    `/_serverFn/e2eReadBellCounts?data=${encodeURIComponent(
      JSON.stringify({ userId: ENV.memberUserId }),
    )}`,
  );
  expect(res.ok()).toBeTruthy();
  return (await res.json()).club_competition_published as number;
}

async function readLatestRow(
  request: APIRequestContext,
): Promise<{ type: string; data: { club_id?: string } } | null> {
  const res = await request.get(
    `/_serverFn/e2eReadLatestNotification?data=${encodeURIComponent(
      JSON.stringify({ userId: ENV.memberUserId }),
    )}`,
  );
  if (!res.ok()) return null;
  return (await res.json()).row ?? null;
}

test.describe("club_competition_published bell badge", () => {
  test.skip(!ready, "Set E2E_OWNER_* and E2E_MEMBER_* secrets to enable");

  let clubId: string | null = null;

  test.afterEach(async ({ request }) => {
    if (!clubId) return;
    // Hard reset: deletes leagues, tournaments, memberships, club, AND any
    // notifications the publish triggers fanned out to the test member.
    await request.post("/_serverFn/e2eResetClub", {
      data: { data: { clubId, memberUserId: ENV.memberUserId } },
    });
    clubId = null;
  });

  test("league + tournament publish increment bell and write matching rows", async ({
    page,
    request,
  }) => {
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
    clubId = (await club.json()).clubId as string;

    const add = await request.post("/_serverFn/e2eAddClubMember", {
      data: { data: { clubId, userId: ENV.memberUserId } },
    });
    expect(add.ok()).toBeTruthy();

    // 3. Snapshot baseline bell count for the member.
    const baseline = await readCount(request);

    // 4. Publish a league.
    const lg = await request.post("/_serverFn/e2ePublishLeague", {
      data: { data: { clubId, name: "E2E League" } },
    });
    expect(lg.ok()).toBeTruthy();

    // 5. Assert +1 AND that the latest row is the right kind + club.
    expect(await readCount(request)).toBe(baseline + 1);
    const afterLeague = await readLatestRow(request);
    expect(afterLeague?.type).toBe("club_competition_published");
    expect(afterLeague?.data?.club_id).toBe(clubId);

    // 6. Publish a tournament — assert +2 and row shape again.
    const tn = await request.post("/_serverFn/e2ePublishTournament", {
      data: { data: { clubId, name: "E2E Tournament" } },
    });
    expect(tn.ok()).toBeTruthy();

    expect(await readCount(request)).toBe(baseline + 2);
    const afterTourney = await readLatestRow(request);
    expect(afterTourney?.type).toBe("club_competition_published");
    expect(afterTourney?.data?.club_id).toBe(clubId);
  });
});
