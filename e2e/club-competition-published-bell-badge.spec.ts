/**
 * Part 4 — Bell-badge E2E. Verifies that the `club_competition_published`
 * notification kind fans out to every club member when a league or
 * tournament tied to a club is published.
 *
 * Required env (see e2e.env.example + docs/bell-badge-e2e.md):
 *   E2E_FIXTURES_ENABLED=1 (server-side)
 *   E2E_OWNER_EMAIL, E2E_OWNER_PASS (admin-role user)
 *   E2E_MEMBER_EMAIL, E2E_MEMBER_PASS, E2E_MEMBER_USER_ID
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

// Force full trace + screenshot + video on EVERY attempt (incl. retries)
// for this spec so notification-fanout flakes are diagnosable straight
// from the Playwright HTML report.
test.use({
  trace: "on",
  screenshot: "on",
  video: "on",
});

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

/**
 * Notification fan-out is async (DB trigger → fan-out fn → row insert →
 * realtime). Poll up to `timeoutMs` for the count to reach `target` and
 * the latest row to match the expected club. Reduces flake without
 * masking real failures.
 */
async function waitForCountAndRow(
  request: APIRequestContext,
  target: number,
  clubId: string,
  timeoutMs = 10_000,
): Promise<{ count: number; row: { type: string; data: { club_id?: string } } | null }> {
  const deadline = Date.now() + timeoutMs;
  let lastCount = -1;
  let lastRow: Awaited<ReturnType<typeof readLatestRow>> = null;
  while (Date.now() < deadline) {
    lastCount = await readCount(request);
    lastRow = await readLatestRow(request);
    if (
      lastCount === target &&
      lastRow?.type === "club_competition_published" &&
      lastRow?.data?.club_id === clubId
    ) {
      return { count: lastCount, row: lastRow };
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  return { count: lastCount, row: lastRow };
}

test.describe("club_competition_published bell badge", () => {
  test.skip(!ready, "Set E2E_OWNER_* and E2E_MEMBER_* secrets to enable");

  let clubId: string | null = null;

  test.afterEach(async ({ request }, testInfo) => {
    if (!clubId) return;
    const id = clubId;
    clubId = null;

    await request.post("/_serverFn/e2eResetClub", {
      data: { data: { clubId: id, memberUserId: ENV.memberUserId } },
    });

    // Verify the reset actually landed before the next test starts —
    // any leftover row would corrupt the next baseline snapshot.
    const verify = await request.get(
      `/_serverFn/e2eVerifyClubReset?data=${encodeURIComponent(
        JSON.stringify({ clubId: id, memberUserId: ENV.memberUserId }),
      )}`,
    );
    expect(verify.ok(), "reset verification call failed").toBeTruthy();
    const state = await verify.json();
    testInfo.annotations.push({
      type: "reset-state",
      description: JSON.stringify(state),
    });
    const fullyReset =
      state.club === 0 &&
      state.leagues === 0 &&
      state.tournaments === 0 &&
      state.members === 0 &&
      state.notifications === 0;
    if (!fullyReset) {
      // Dump latest notifications + remaining rows so the CI log shows
      // exactly what leaked.
      const dump = await request.get(
        `/_serverFn/e2eDebugDumpClub?data=${encodeURIComponent(
          JSON.stringify({ clubId: id, memberUserId: ENV.memberUserId, limit: 10 }),
        )}`,
      );
      const dumpBody = dump.ok() ? await dump.json() : { error: dump.status() };
      const pretty = JSON.stringify(dumpBody, null, 2);
      testInfo.annotations.push({ type: "debug-dump", description: pretty });
      // eslint-disable-next-line no-console
      console.error("[bell-badge teardown] club not reset:\n" + pretty);
    }
    expect(state, "club state not fully reset after teardown").toMatchObject({
      club: 0,
      leagues: 0,
      tournaments: 0,
      members: 0,
      notifications: 0,
    });
  });

  test("league + tournament publish increment bell and write matching rows", async ({
    page,
    request,
  }) => {
    await page.goto("/auth");
    await page.getByLabel(/email/i).fill(ENV.ownerEmail!);
    await page.getByLabel(/password/i).fill(ENV.ownerPass!);
    await page.getByRole("button", { name: /sign in/i }).click();
    await page.waitForURL((u) => !u.pathname.startsWith("/auth"), { timeout: 15_000 });

    const club = await request.post("/_serverFn/e2eCreateClub", {
      data: { data: { name: `E2E Club ${Date.now()}` } },
    });
    expect(club.ok()).toBeTruthy();
    clubId = (await club.json()).clubId as string;

    const add = await request.post("/_serverFn/e2eAddClubMember", {
      data: { data: { clubId, userId: ENV.memberUserId } },
    });
    expect(add.ok()).toBeTruthy();

    const baseline = await readCount(request);

    // League publish → wait for +1.
    const lg = await request.post("/_serverFn/e2ePublishLeague", {
      data: { data: { clubId, name: "E2E League" } },
    });
    expect(lg.ok()).toBeTruthy();

    const afterLeague = await waitForCountAndRow(request, baseline + 1, clubId!);
    expect(afterLeague.count).toBe(baseline + 1);
    expect(afterLeague.row?.type).toBe("club_competition_published");
    expect(afterLeague.row?.data?.club_id).toBe(clubId);

    // Tournament publish → wait for +2.
    const tn = await request.post("/_serverFn/e2ePublishTournament", {
      data: { data: { clubId, name: "E2E Tournament" } },
    });
    expect(tn.ok()).toBeTruthy();

    const afterTourney = await waitForCountAndRow(request, baseline + 2, clubId!);
    expect(afterTourney.count).toBe(baseline + 2);
    expect(afterTourney.row?.type).toBe("club_competition_published");
    expect(afterTourney.row?.data?.club_id).toBe(clubId);
  });
});
