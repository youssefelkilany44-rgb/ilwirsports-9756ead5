import { describe, expect, it } from "vitest";
import {
  backgroundJob,
  backgroundJobsInput,
  backgroundJobsResult,
  paidDeliveryJobRow,
  paidDeliveryState,
  projectPaidDeliveryJob,
} from "@/lib/store/background-jobs";
import { CHECKED_AT, paidJobPage, paidJobRow } from "./fixtures/paid-job-read";

describe("paid-delivery persisted job evidence", () => {
  it.each(paidDeliveryState.options)(
    "preserves recorded %s without inventing a transition or delivery receipt",
    (status) => {
      const result = projectPaidDeliveryJob(
        paidJobRow(1, { status, last_error: "private customer@example.invalid token=secret" }),
        new Date(CHECKED_AT),
      );
      expect(result).toMatchObject({
        recorded_status: status,
        attempts: 1,
        diagnostic_recorded: true,
        lease_observation: "not_recorded",
      });
      expect(result.created_at).toBe("2026-11-25T05:00:00.123456Z");
      expect(result).not.toHaveProperty("completed_at");
      expect(result).not.toHaveProperty("last_error");
      expect(JSON.stringify(result)).not.toMatch(/customer@|secret|token/);
    },
  );
  it.each([
    { until: null, expected: "not_recorded" },
    { until: "2026-11-25T05:59:59.999999Z", expected: "expired" },
    { until: CHECKED_AT, expected: "expired" },
    { until: "2026-11-25T06:00:00.000001Z", expected: "not_expired" },
    { until: "2026-11-25T14:00:00.000001+08:00", expected: "not_expired" },
    { until: "2026-11-25T06:05:00Z", expected: "not_expired" },
  ])("observes $until without changing a persisted sending state", ({ until, expected }) => {
    const result = projectPaidDeliveryJob(
      paidJobRow(1, { status: "sending", lease_until: until }),
      new Date(CHECKED_AT),
    );
    expect(result.recorded_status).toBe("sending");
    expect(result.lease_observation).toBe(expected);
    expect(result.lease_expires_at).toBe(until);
  });
  it.each([
    { label: "unknown persisted state", patch: { status: "delivered" } },
    { label: "unknown family kind", patch: { kind: "campaign" } },
    { label: "negative attempts", patch: { attempts: -1 } },
    { label: "fractional attempts", patch: { attempts: 1.5 } },
    { label: "invalid calendar day", patch: { created_at: "2026-02-30T00:00:00Z" } },
    { label: "invalid UTC offset", patch: { created_at: "2026-11-25T00:00:00+99:99" } },
    {
      label: "unsupported submicrosecond timestamp",
      patch: { created_at: "2026-11-25T00:00:00.1234567Z" },
    },
    { label: "unrequested private column", patch: { recipient_user_id: "private" } },
  ])("rejects $label", ({ patch }) =>
    expect(paidDeliveryJobRow.safeParse({ ...paidJobRow(), ...patch }).success).toBe(false),
  );
  it("rejects invalid offsets in result timestamps before UI date formatting", () => {
    const invalid = "2026-11-25T00:00:00+99:99";
    const page = paidJobPage();
    expect(backgroundJobsResult.safeParse({ ...page, checked_at: invalid }).success).toBe(false);
    expect(
      backgroundJobsResult.safeParse({ ...page, jobs: [{ ...page.jobs[0], created_at: invalid }] })
        .success,
    ).toBe(false);
    expect(
      backgroundJobsResult.safeParse({
        ...page,
        jobs: [{ ...page.jobs[0], next_attempt_at: invalid }],
      }).success,
    ).toBe(false);
    expect(
      backgroundJobsResult.safeParse({
        ...page,
        jobs: [{ ...page.jobs[0], lease_expires_at: invalid, lease_observation: "not_expired" }],
      }).success,
    ).toBe(false);
  });
  it.each([
    { family: "all" },
    { limit: 0 },
    { limit: 101 },
    { limit: 1.5 },
    { actor_id: "someone-else" },
  ])("refuses unsupported or actor-supplied input %j", (input) =>
    expect(backgroundJobsInput.safeParse(input).success).toBe(false),
  );
  it("rejects internally inconsistent pages and lease fields", () => {
    expect(backgroundJobsResult.safeParse(paidJobPage({ returned: 0 })).success).toBe(false);
    expect(backgroundJobsResult.safeParse(paidJobPage({ has_more: true })).success).toBe(false);
    expect(
      backgroundJobsResult.safeParse(paidJobPage({ next_before: "cursor_without_more" })).success,
    ).toBe(false);
    expect(
      backgroundJobsResult.safeParse(
        paidJobPage({ jobs: [paidJobPage().jobs[0], paidJobPage().jobs[0]], returned: 2 }),
      ).success,
    ).toBe(false);
    expect(
      backgroundJob.safeParse({ ...paidJobPage().jobs[0], lease_observation: "expired" }).success,
    ).toBe(false);
    expect(
      backgroundJobsResult.safeParse(
        paidJobPage({ provider_delivery_verified: true } as unknown as Partial<
          ReturnType<typeof paidJobPage>
        >),
      ).success,
    ).toBe(false);
  });
});
