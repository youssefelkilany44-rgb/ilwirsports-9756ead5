import { describe, it, expect, vi } from "vitest";
import { QueryClient } from "@tanstack/react-query";
import {
  ADMIN_COMMERCE_QUERY_KEYS,
  invalidateAdminCommerceQueries,
} from "@/lib/admin-realtime-invalidate";

/**
 * Guard for the #384 regression: when the Mission Control bootstrap was
 * batched, its queries moved to new keys and the realtime coordinator kept
 * invalidating the old ones, so commerce changes no longer refreshed the
 * dashboard in real time. The coordinator must invalidate the keys the
 * dashboard actually uses.
 */
describe("admin realtime coordinator keys", () => {
  it("invalidates the consolidated Mission Control queries", () => {
    const qc = new QueryClient();
    const spy = vi.spyOn(qc, "invalidateQueries");
    invalidateAdminCommerceQueries(qc);
    const keys = spy.mock.calls.map((c) => (c[0] as { queryKey: readonly string[] }).queryKey);
    expect(keys).toContainEqual(["admin-dashboard-kpis"]);
    expect(keys).toContainEqual(["admin-dashboard-activity"]);
  });

  it("carries no dead hub keys", () => {
    // ["admin-hub-activity"] matched no query before or after #384.
    expect(ADMIN_COMMERCE_QUERY_KEYS).not.toContainEqual(["admin-hub-activity"]);
  });
});
