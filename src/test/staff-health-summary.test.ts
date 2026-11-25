import { describe, expect, it } from "vitest";
import { authMethodSummary, errorOverview, perfOverview } from "@/lib/staff-health-summary";

const now = Date.parse("2026-11-26T02:00:00Z");
const settings = { email: true, google: true, apple: false };
const identity = {
  provider: "google",
  recent_identities: 1,
  last_sign_in_at: "2026-11-26T01:00:00Z",
};
describe("Staff health summary", () => {
  it("uses positive recent evidence, does not infer green from settings alone, and reports disabled configuration", () => {
    expect(
      authMethodSummary(settings, [identity], [], false, now).methods.map((x) => x.status),
    ).toEqual(["unknown", "recent", "issue"]);
    expect(authMethodSummary(settings, null, [], false, now).methods.map((x) => x.status)).toEqual([
      "unknown",
      "unknown",
      "issue",
    ]);
    expect(authMethodSummary(settings, [identity], [], true, now).methods[1].status).toBe(
      "unknown",
    );
  });
  it("rejects duplicate, future, stale or malformed positive observations", () => {
    for (const rows of [
      [identity, identity],
      [{ ...identity, last_sign_in_at: "2026-11-26T03:00:00Z" }],
      [{ ...identity, last_sign_in_at: "2026-11-24T01:00:00Z" }],
      [{ ...identity, recent_identities: -1 }],
      [{ ...identity, recent_identities: 0 }],
    ]) {
      expect(authMethodSummary(settings, rows, [], false, now).methods[1].status).toBe("unknown");
    }
  });
  it("distinguishes serious client reports from cancellation and does not expose raw error data", () => {
    const rows = authMethodSummary(
      settings,
      [identity],
      [
        { name: "auth.oauth_error", props: { provider: "google", code: "access_denied" } },
        {
          name: "auth.oauth_error",
          props: { provider: "google", code: "no_session", email: "private@example.invalid" },
        },
      ],
      false,
      now,
    );
    expect(rows.unattributedReports).toBe(1);
    expect(rows.methods[1]).toMatchObject({ status: "unknown" });
    expect(rows.methods[1]).not.toHaveProperty("reports");
    expect(JSON.stringify(rows)).not.toContain("private@example.invalid");
  });
  it("returns fixed error categories, distinct known people, repeat counts and anonymous incidents", () => {
    const rows = [
      {
        user_id: "secret-user-id",
        occurred_at: "2026-11-26T00:00:00Z",
        message: "SecurityError private@example.invalid",
      },
      {
        user_id: "secret-user-id",
        occurred_at: "2026-11-25T00:00:00Z",
        message: "chunk load failed /private/token",
      },
      {
        user_id: null,
        occurred_at: "2026-11-24T00:00:00Z",
        message: "unclassified secret message",
      },
    ];
    const result = errorOverview(rows, "2026-11-24T02:00:00Z", false);
    expect(result).toMatchObject({
      users2d: 1,
      users7d: 1,
      total2d: 2,
      total7d: 3,
      anonymous7d: 1,
    });
    expect(result.causes.map((x) => x.cause).sort()).toEqual(["assets", "other", "storage"]);
    expect(JSON.stringify(result)).not.toMatch(
      /secret-user-id|private@example|private\/token|secret message/,
    );
  });
  it("reports p95 only for finite nonnegative sampled tab-switch timings", () => {
    expect(
      perfOverview(
        [
          { name: "perf.tab_switch_tti", props: { ms: 100 } },
          { name: "perf.tab_switch_tti", props: { ms: 600 } },
          { name: "perf.tab_switch_tti", props: { ms: -1 } },
          { name: "perf.tab_switch_tti", props: { ms: "200" } },
          { name: "other", props: { ms: 900 } },
        ],
        false,
      ),
    ).toEqual({ samples: 2, p95Ms: 600, truncated: false });
    expect(perfOverview([], false)).toEqual({ samples: 0, p95Ms: null, truncated: false });
  });
});
