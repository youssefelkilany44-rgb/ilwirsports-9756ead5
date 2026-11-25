import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { buildSelfTargetedTestCampaign } from "@/lib/campaigns.functions";

const ACTOR = "00000000-0000-4000-8000-000000000001";
const OTHER = "00000000-0000-4000-8000-000000000002";

const campaign = {
  title: "Store update",
  body: "New collection is available",
  category: "promos" as const,
  deep_link_target: { type: "store" as const, id: null },
};

describe("campaign test-send targeting", () => {
  it("builds a draft test campaign whose only recipient is the signed-in actor", () => {
    const payload = buildSelfTargetedTestCampaign(campaign, ACTOR);

    expect(payload).toMatchObject({
      title: campaign.title,
      body: campaign.body,
      url: "/store",
      category: "promos",
      deep_link_target: campaign.deep_link_target,
      status: "draft",
      scheduled_at: null,
      is_test: true,
      created_by: ACTOR,
      audience: { type: "tokens", user_ids: [ACTOR] },
    });
    expect(JSON.stringify(payload)).not.toContain(OTHER);
  });

  it("rejects a missing or malformed actor instead of creating a broadcast", () => {
    expect(() => buildSelfTargetedTestCampaign(campaign, "")).toThrow();
    expect(() => buildSelfTargetedTestCampaign(campaign, "not-a-user-id")).toThrow();
  });

  it("rejects a path-like deep-link ID before it enters a push URL", () => {
    expect(() =>
      buildSelfTargetedTestCampaign(
        { ...campaign, deep_link_target: { type: "session", id: "../../admin" } },
        ACTOR,
      ),
    ).toThrow();
  });

  it("guards the send server-side, derives its target from auth, and audits before queueing", () => {
    const source = readFileSync(join(process.cwd(), "src/lib/campaigns.functions.ts"), "utf8");
    const start = source.indexOf("export const sendTestCampaign =");
    const end = source.indexOf("export const cancelCampaign =", start);
    const handler = source.slice(start, end);

    expect(start).toBeGreaterThanOrEqual(0);
    expect(handler).toContain(".middleware([requireSupabaseAuth])");
    expect(handler).toMatch(/await assertAdmin\(context\.supabase as never, context\.userId\)/);
    expect(handler).toContain("buildSelfTargetedTestCampaign(data.campaign, context.userId)");
    expect(handler).toContain("recordAdminAuditWithResult");
    expect(handler.indexOf("if (!audit.ok)")).toBeLessThan(
      handler.indexOf("const approval = await approveExplicitSelfTest"),
    );
    expect(handler.indexOf('if(approval.state !== "confirmed")')).toBeLessThan(
      handler.indexOf("await pingCampaignDispatcher(campaignId)"),
    );
    expect(handler).not.toContain('.update({ status: "queued"');
  });

  it("exposes a self-only test-send control in the campaign composer", () => {
    const source = readFileSync(
      join(process.cwd(), "src/routes/admin.notifications.campaigns.tsx"),
      "utf8",
    );
    expect(source).toContain("testSendFn({ data: { campaign: payload } })");
    expect(source).toContain("Send test to me");
  });
});
