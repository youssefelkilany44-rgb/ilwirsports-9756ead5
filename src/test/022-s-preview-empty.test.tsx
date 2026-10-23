/**
 * T014 — PD D3-F7: "preview-order empty state logged as an error".
 *
 * The finding is on `/admin/store/preview/order/<id>`, not on the checkout
 * wrapper the task line names. The route already distinguishes the two states
 * correctly (`StoreAdminSurfaceState` renders `-empty` for `isEmpty` and
 * `-failed` with `role="alert"` for `error`), so the defect was upstream:
 * `getPreviewOrder` **threw** `new Error("Order not found")` for a row that
 * simply is not there. A missing sandbox order is an absence, not a failure —
 * throwing turned the empty panel into an error boundary and put "Order not
 * found" into the console as an application error, which is exactly what the
 * Phase D log shows (3 occurrences on that route).
 *
 * So the contract under test is: a missing preview order resolves to `null`,
 * and the route then renders the empty state, not the failure state.
 */
import { describe, it, expect, vi } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { renderInProbe } from "./support/route-scan";
import { Route as PreviewOrderRoute } from "@/routes/admin.store.preview.order.$id";

vi.mock("@/lib/store-preview.functions", () => ({ getPreviewOrder: vi.fn() }));
vi.mock("@tanstack/react-start", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useServerFn: () => async () => null,
}));

/** Source with comments removed, so a doc comment cannot satisfy an assertion. */
function readCode(rel: string): string {
  const src = readFileSync(path.resolve(process.cwd(), rel), "utf8");
  return src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
}

const OrderPage = PreviewOrderRoute.options.component as unknown as () => React.ReactElement;

describe("T014 — a missing preview order is an empty state, not an error", () => {
  it("getPreviewOrder returns null instead of throwing for a missing row", () => {
    const code = readCode("src/lib/store-preview.functions.ts");
    const start = code.indexOf("export const getPreviewOrder");
    expect(start, "getPreviewOrder must still exist").toBeGreaterThan(-1);
    // The handler ends at the next top-level `export`.
    const nextExport = code.indexOf("export const", start + 10);
    const handler = code.slice(start, nextExport === -1 ? undefined : nextExport);

    expect(handler, "a missing row must not be thrown as an error").not.toContain(
      'throw new Error("Order not found")',
    );
    expect(handler, "a missing row must resolve to null").toContain("return null");
    // A real database error is still an error — this must not swallow it.
    expect(handler).toContain("if (error) throw new Error(error.message)");
  });

  it("renders the empty state rather than the failure state when the order is absent", async () => {
    const { rendered } = await renderInProbe(<OrderPage />);

    await vi.waitFor(() =>
      expect(
        rendered.container.querySelector('[data-testid="admin-store-preview-order-empty"]'),
      ).not.toBeNull(),
    );
    // The regression: this used to be the `-failed` panel with role="alert".
    expect(
      rendered.container.querySelector('[data-testid="admin-store-preview-order-failed"]'),
    ).toBeNull();
    expect(rendered.container.querySelector('[role="alert"]')).toBeNull();
    expect(rendered.container.textContent).toContain("Order not found");
  });
});
