import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

const admin = readFileSync("src/lib/admin.functions.ts", "utf8");
const detail = readFileSync("src/routes/admin.orders.$id.tsx", "utf8");
const list = readFileSync("src/routes/admin.orders.tsx", "utf8");
const mcp = readFileSync("src/lib/store-order-ops.server.ts", "utf8");
const status = readFileSync("src/lib/store-admin.functions.ts", "utf8");

describe("Spec 037 order classification contract", () => {
  it("joins competition entitlements for staff-only list and order detail", () => {
    expect(admin).toContain("order_entitlements(id,kind,state)");
    expect(admin).toContain("order_entitlements(id,kind,state,competition_league_id,competition_season_id)");
    expect(admin).toContain("classifyOrderBusinessDomain");
  });

  it("shows a competition-specific receipt and prevents parcel stepper on its detail", () => {
    expect(detail).toContain('data-testid="competition-entitlement-only"');
    expect(detail).toContain("competitionReview && (");
    expect(detail).toContain("!competitionReview && (() => {");
    expect(detail).toContain("!competitionReview && (");
    expect(detail).toContain('to="/admin/competitions"');
  });

  it("leaves the league in the list for audit but excludes fulfillment quick actions", () => {
    expect(list).toContain('data-testid="competition-entitlement-badge"');
    expect(list).toContain("requiresCompetitionReview(o) ? null : nextOrderAction(o.status)");
    expect(list).toContain("!requiresCompetitionReview(o) && canCancelOrder(o.status)");
    expect(list).toContain("lateCount(merchandiseRows)");
  });

  it("guards admin, production lock, status transitions and MCP preview server-side", () => {
    expect(admin).toContain("entitlementOnlyFulfilmentRefusal(adminClient, data.id)");
    expect(status).toContain("entitlementOnlyFulfilmentRefusal(supabaseAdmin, data.order_id)");
    expect(mcp).toContain("entitlementOnlyFulfilmentRefusal(sb, input.order_id)");
  });
});
