/**
 * Part 4 — Bell-badge E2E. Verifies that the `club_competition_published`
 * notification kind fans out to every club member when a league or
 * tournament tied to a club is published — via polling AND realtime —
 * and that counts/rows are isolated to the target club.
 *
 * Required env (see e2e.env.example + docs/bell-badge-e2e.md):
 *   E2E_FIXTURES_ENABLED=1 (server-side)
 *   E2E_OWNER_EMAIL, E2E_OWNER_PASS (admin-role user)
 *   E2E_MEMBER_EMAIL, E2E_MEMBER_PASS, E2E_MEMBER_USER_ID
 */
import { test, expect, type APIRequestContext } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";

const ENV = {
  ownerEmail: process.env.E2E_OWNER_EMAIL,
  ownerPass: process.env.E2E_OWNER_PASS,
  memberEmail: process.env.E2E_MEMBER_EMAIL,
  memberPass: process.env.E2E_MEMBER_PASS,
  memberUserId: process.env.E2E_MEMBER_USER_ID,
  supabaseUrl: process.env.VITE_SUPABASE_URL ?? process.env.SUPABASE_URL,
  supabaseKey:
    process.env.VITE_SUPABASE_PUBLISHABLE_KEY ??
    process.env.SUPABASE_PUBLISHABLE_KEY,
};

const ready = Object.values(ENV).every(Boolean);

// Force full trace/screenshot/video on EVERY attempt (incl. retries) so
// realtime flakes are diagnosable from the HTML report.
test.use({ trace: "on", screenshot: "on", video: "on" });

type LatestRow = {
  type: string;
  title?: string;
  body?: string | null;
  link?: string | null;
} | null;

async function readCount(request: APIRequestContext): Promise<number> {
  const res = await request.get(
    `/_serverFn/e2eReadBellCounts?data=${encodeURIComponent(
      JSON.stringify({ userId: ENV.memberUserId }),
    )}`,
  );
  expect(res.ok()).toBeTruthy();
  return (await res.json()).club_competition_published as number;
}

async function readLatestRow(request: APIRequestContext): Promise<LatestRow> {
  const res = await request.get(
    `/_serverFn/e2eReadLatestNotification?data=${encodeURIComponent(
      JSON.stringify({ userId: ENV.memberUserId }),
    )}`,
  );
  if (!res.ok()) return null;
  return ((await res.json()).row ?? null) as LatestRow;
}

/**
 * Poll for count to reach `target` and the latest row to be a
 * `club_competition_published` for the expected competition kind.
 */
async function waitForCountAndRow(
  request: APIRequestContext,
  target: number,
  expectedLinkPrefix: "/leagues/" | "/tournaments/",
  timeoutMs = 10_000,
): Promise<{ count: number; row: LatestRow }> {
  const deadline = Date.now() + timeoutMs;
  let lastCount = -1;
  let lastRow: LatestRow = null;
  while (Date.now() < deadline) {
    lastCount = await readCount(request);
    lastRow = await readLatestRow(request);
    if (
      lastCount === target &&
      lastRow?.type === "club_competition_published" &&
      typeof lastRow?.link === "string" &&
      lastRow.link.startsWith(expectedLinkPrefix)
    ) {
      return { count: lastCount, row: lastRow };
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  return { count: lastCount, row: lastRow };
}

async function signInOwnerUI(page: import("@playwright/test").Page) {
  await page.goto("/auth");
  await page.getByLabel(/email/i).fill(ENV.ownerEmail!);
  await page.getByLabel(/password/i).fill(ENV.ownerPass!);
  await page.getByRole("button", { name: /sign in/i }).click();
  await page.waitForURL((u) => !u.pathname.startsWith("/auth"), { timeout: 15_000 });
}

/**
 * @pretest-cleanup — admin-gated bulk reset, run by CI before the main
 * suite via `--grep "@pretest-cleanup"` so state from a crashed previous
 * run never bleeds into this one.
 */
test.describe("@pretest-cleanup bell-badge pre-test cleanup", () => {
  test.skip(!ready, "Set E2E_* secrets to enable");
  test("purge member notifications + leftover e2e-* clubs", async ({
    page,
    request,
  }) => {
    await signInOwnerUI(page);
    const res = await request.post("/_serverFn/e2eGlobalCleanupMember", {
      data: { data: { memberUserId: ENV.memberUserId } },
    });
    expect(res.ok(), `cleanup failed: ${res.status()}`).toBeTruthy();
    const body = await res.json();
    test.info().annotations.push({
      type: "cleanup",
      description: JSON.stringify(body),
    });
  });
});

test.describe("club_competition_published bell badge", () => {
  test.skip(!ready, "Set E2E_OWNER_* and E2E_MEMBER_* secrets to enable");

  let clubIds: string[] = [];

  test.afterEach(async ({ request }, testInfo) => {
    const ids = [...clubIds];
    clubIds = [];
    for (const id of ids) {
      await request.post("/_serverFn/e2eResetClub", {
        data: { data: { clubId: id, memberUserId: ENV.memberUserId } },
      });
      const verify = await request.get(
        `/_serverFn/e2eVerifyClubReset?data=${encodeURIComponent(
          JSON.stringify({ clubId: id, memberUserId: ENV.memberUserId }),
        )}`,
      );
      expect(verify.ok(), "reset verification call failed").toBeTruthy();
      const state = await verify.json();
      testInfo.annotations.push({
        type: "reset-state",
        description: `${id}: ${JSON.stringify(state)}`,
      });
      const fullyReset =
        state.club === 0 &&
        state.leagues === 0 &&
        state.tournaments === 0 &&
        state.members === 0 &&
        state.notifications === 0;
      if (!fullyReset) {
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
      expect(state, `club ${id} not fully reset`).toMatchObject({
        club: 0,
        leagues: 0,
        tournaments: 0,
        members: 0,
        notifications: 0,
      });
    }
  });

  test("league + tournament publish increment bell and write matching rows", async ({
    page,
    request,
  }) => {
    await signInOwnerUI(page);

    const club = await request.post("/_serverFn/e2eCreateClub", {
      data: { data: { name: `E2E Club ${Date.now()}` } },
    });
    expect(club.ok()).toBeTruthy();
    const clubId = (await club.json()).clubId as string;
    clubIds.push(clubId);

    const add = await request.post("/_serverFn/e2eAddClubMember", {
      data: { data: { clubId, userId: ENV.memberUserId } },
    });
    expect(add.ok()).toBeTruthy();

    const baseline = await readCount(request);

    const lg = await request.post("/_serverFn/e2ePublishLeague", {
      data: { data: { clubId, name: "E2E League" } },
    });
    expect(lg.ok()).toBeTruthy();
    const afterLeague = await waitForCountAndRow(request, baseline + 1, "/leagues/");
    expect(afterLeague.count).toBe(baseline + 1);
    expect(afterLeague.row?.type).toBe("club_competition_published");
    expect(afterLeague.row?.link).toMatch(/^\/leagues\//);

    const tn = await request.post("/_serverFn/e2ePublishTournament", {
      data: { data: { clubId, name: "E2E Tournament" } },
    });
    expect(tn.ok()).toBeTruthy();
    const afterTourney = await waitForCountAndRow(request, baseline + 2, "/tournaments/");
    expect(afterTourney.count).toBe(baseline + 2);
    expect(afterTourney.row?.type).toBe("club_competition_published");
    expect(afterTourney.row?.link).toMatch(/^\/tournaments\//);
  });

  test("realtime channel delivers club_competition_published insert", async ({
    page,
    request,
  }) => {
    test.skip(
      !ENV.supabaseUrl || !ENV.supabaseKey,
      "VITE_SUPABASE_URL / VITE_SUPABASE_PUBLISHABLE_KEY required for realtime",
    );
    await signInOwnerUI(page);

    // Sign member into a Node-side Supabase client and subscribe to
    // INSERTs on their own notifications row. RLS scopes by user_id.
    const memberClient = createClient(ENV.supabaseUrl!, ENV.supabaseKey!, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const auth = await memberClient.auth.signInWithPassword({
      email: ENV.memberEmail!,
      password: ENV.memberPass!,
    });
    expect(auth.error, `member sign-in failed: ${auth.error?.message}`).toBeNull();

    const received: Array<{ type: string; link: string | null }> = [];
    const channel = memberClient
      .channel(`e2e-bell-${Date.now()}`)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "notifications",
          filter: `user_id=eq.${ENV.memberUserId}`,
        },
        (payload) => {
          const row = payload.new as { type?: string; link?: string | null };
          if (row?.type === "club_competition_published") {
            received.push({ type: row.type, link: row.link ?? null });
          }
        },
      );
    // Wait for the realtime channel to be fully SUBSCRIBED (websocket joined +
    // postgres_changes binding active) before triggering any inserts.
    // Without this, the publish can race ahead of the binding and the INSERT
    // is silently dropped from the channel — the #1 source of flake here.
    const subStatus: string = await new Promise((resolve, reject) => {
      const timer = setTimeout(
        () => reject(new Error("realtime SUBSCRIBE timed out after 15s")),
        15_000,
      );
      channel.subscribe((status, err) => {
        if (status === "SUBSCRIBED") {
          clearTimeout(timer);
          resolve(status);
        } else if (
          status === "CHANNEL_ERROR" ||
          status === "TIMED_OUT" ||
          status === "CLOSED"
        ) {
          clearTimeout(timer);
          reject(
            new Error(`realtime subscribe failed: ${status} ${err?.message ?? ""}`),
          );
        }
      });
    });
    expect(subStatus).toBe("SUBSCRIBED");
    // Small settle window so the postgres_changes binding is registered
    // server-side before we generate the INSERT we want to observe.
    await new Promise((r) => setTimeout(r, 500));

    try {
      const club = await request.post("/_serverFn/e2eCreateClub", {
        data: { data: { name: `E2E RT Club ${Date.now()}` } },
      });
      expect(club.ok()).toBeTruthy();
      const clubId = (await club.json()).clubId as string;
      clubIds.push(clubId);

      const add = await request.post("/_serverFn/e2eAddClubMember", {
        data: { data: { clubId, userId: ENV.memberUserId } },
      });
      expect(add.ok()).toBeTruthy();

      const lg = await request.post("/_serverFn/e2ePublishLeague", {
        data: { data: { clubId, name: "E2E RT League" } },
      });
      expect(lg.ok()).toBeTruthy();

      // Wait for realtime event (NOT polling the DB).
      const deadline = Date.now() + 15_000;
      while (Date.now() < deadline && received.length === 0) {
        await new Promise((r) => setTimeout(r, 250));
      }
      expect(
        received.length,
        "realtime channel did not deliver the club_competition_published row",
      ).toBeGreaterThan(0);
      expect(received[0]?.type).toBe("club_competition_published");
      expect(received[0]?.link ?? "").toMatch(/^\/leagues\//);
    } finally {
      await memberClient.removeChannel(channel);
      await memberClient.auth.signOut();
    }
  });

  test("two clubs publish in isolation — counts/rows scoped to target club", async ({
    page,
    request,
  }) => {
    await signInOwnerUI(page);

    // Club A — member IS added.
    const a = await request.post("/_serverFn/e2eCreateClub", {
      data: { data: { name: `E2E ClubA ${Date.now()}` } },
    });
    expect(a.ok()).toBeTruthy();
    const clubA = (await a.json()).clubId as string;
    clubIds.push(clubA);
    expect(
      (
        await request.post("/_serverFn/e2eAddClubMember", {
          data: { data: { clubId: clubA, userId: ENV.memberUserId } },
        })
      ).ok(),
    ).toBeTruthy();

    // Club B — member NOT added. Any fan-out here must NOT touch member.
    const b = await request.post("/_serverFn/e2eCreateClub", {
      data: { data: { name: `E2E ClubB ${Date.now()}` } },
    });
    expect(b.ok()).toBeTruthy();
    const clubB = (await b.json()).clubId as string;
    clubIds.push(clubB);

    const baseline = await readCount(request);

    // Publish in BOTH clubs.
    expect(
      (
        await request.post("/_serverFn/e2ePublishLeague", {
          data: { data: { clubId: clubA, name: "A League" } },
        })
      ).ok(),
    ).toBeTruthy();
    expect(
      (
        await request.post("/_serverFn/e2ePublishLeague", {
          data: { data: { clubId: clubB, name: "B League" } },
        })
      ).ok(),
    ).toBeTruthy();

    // Member should see +1 (from clubA only) — clubB has no member rows
    // to fan out to. Poll long enough that a leaky fan-out would surface.
    const result = await waitForCountAndRow(
      request,
      baseline + 1,
      "/leagues/",
      8_000,
    );
    expect(result.count, "clubB leaked into member's count").toBe(baseline + 1);

    // Give a generous extra window — if clubB's publish ever fanned out
    // to the member by mistake we'd see baseline+2 here.
    await new Promise((r) => setTimeout(r, 2_500));
    const finalCount = await readCount(request);
    expect(finalCount, "clubB publish reached member after delay").toBe(baseline + 1);
  });
});
