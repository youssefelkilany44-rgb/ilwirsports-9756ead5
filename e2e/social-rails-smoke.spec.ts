/**
 * Social rails smoke — visits routes that mount FriendActivityRail,
 * FriendRequestsCard, and PeopleYouMightKnowRail and asserts the page
 * renders without throwing in their loading / empty / error states.
 *
 * These rails MUST return null when there is no data — never an empty
 * card or skeleton stub — so for an unauthenticated visitor we expect
 * the surrounding shell to mount cleanly with zero console errors
 * originating from the rail components themselves.
 */
import { test, expect, type ConsoleMessage } from "@playwright/test";

const RAIL_NAMES = [
  "FriendActivityRail",
  "FriendRequestsCard",
  "PeopleYouMightKnowRail",
];

function attachRailErrorListener(errors: string[]) {
  return (msg: ConsoleMessage) => {
    if (msg.type() !== "error") return;
    const text = msg.text();
    if (RAIL_NAMES.some((n) => text.includes(n))) {
      errors.push(text);
    }
  };
}

test.describe("social rails — null-contract smoke", () => {
  test("home tab mounts without rail errors (FriendActivityRail)", async ({
    page,
  }) => {
    const railErrors: string[] = [];
    page.on("console", attachRailErrorListener(railErrors));
    const pageErrors: Error[] = [];
    page.on("pageerror", (e) => pageErrors.push(e));

    await page.goto("/", { waitUntil: "domcontentloaded" });
    await page.waitForLoadState("networkidle").catch(() => {});

    expect(railErrors, "FriendActivityRail logged a console error").toEqual([]);
    expect(
      pageErrors.map((e) => e.message),
      "uncaught page error on home",
    ).toEqual([]);
  });

  test("notifications mounts without rail errors (FriendRequestsCard)", async ({
    page,
  }) => {
    const railErrors: string[] = [];
    page.on("console", attachRailErrorListener(railErrors));
    const pageErrors: Error[] = [];
    page.on("pageerror", (e) => pageErrors.push(e));

    // Unauth → likely redirects to /auth; either way the rail must not throw.
    await page.goto("/notifications", { waitUntil: "domcontentloaded" });
    await page.waitForLoadState("networkidle").catch(() => {});

    expect(railErrors).toEqual([]);
    expect(pageErrors.map((e) => e.message)).toEqual([]);
  });

  test("chats tab mounts without rail errors (PeopleYouMightKnowRail)", async ({
    page,
  }) => {
    const railErrors: string[] = [];
    page.on("console", attachRailErrorListener(railErrors));
    const pageErrors: Error[] = [];
    page.on("pageerror", (e) => pageErrors.push(e));

    await page.goto("/chats", { waitUntil: "domcontentloaded" });
    await page.waitForLoadState("networkidle").catch(() => {});

    expect(railErrors).toEqual([]);
    expect(pageErrors.map((e) => e.message)).toEqual([]);
  });
});
