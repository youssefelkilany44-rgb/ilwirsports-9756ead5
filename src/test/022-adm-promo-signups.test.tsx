/**
 * T071 — `/admin/promo-codes` and `/admin/signups`.
 *
 * **Promo codes were already built.** `listDiscountCodes`, `upsertDiscountCode`
 * and `deleteDiscountCode` live in `store-offers.functions.ts`, and the full
 * `PromoCodesSection` UI (list, create/edit, delete) already renders on
 * `/admin/store/offers`. The task's requirement is "list and act through the
 * existing server functions", which is satisfied there. Adding a second route
 * would duplicate a working surface and give two places to keep in sync, so
 * this test pins what exists instead of building a copy.
 *
 * **Signups had no surface at all.** `getLivePlayerPulse` folds new profiles
 * into a mixed activity feed with a free-text `action`, so it can say "someone
 * signed up" but cannot answer "are they finishing onboarding" — which is the
 * only reason a signups list exists. `/admin/signups` reads `profiles`
 * directly through a staff-gated function, with the onboarding split shown.
 */
import { describe, it, expect, vi, afterEach } from "vitest";
import { cleanup, fireEvent, waitFor } from "@testing-library/react";
import { readFileSync } from "node:fs";
import path from "node:path";
import { renderInProbe } from "./support/route-scan";
import { Route as SignupsRoute } from "@/routes/admin.signups";
import { applySignupFilters } from "@/lib/admin-signups.functions";

const listMock = vi.fn();
const sentinels = vi.hoisted(() => ({ list: { __fn: "list" } }));

vi.mock("@/lib/admin-signups.functions", async (importOriginal) => {
  const actual = await importOriginal<Record<string, unknown>>();
  return { ...actual, listRecentSignups: sentinels.list };
});
vi.mock("@tanstack/react-start", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useServerFn: () => listMock,
}));

afterEach(cleanup);

function readCode(rel: string): string {
  const src = readFileSync(path.resolve(process.cwd(), rel), "utf8");
  return src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
}

function recordingQuery(): { calls: [string, ...unknown[]][] } {
  const calls: [string, ...unknown[]][] = [];
  const q: any = new Proxy(
    {},
    {
      get(_t, prop: string) {
        if (prop === "calls") return calls;
        if (prop === "then") return undefined;
        return (...args: unknown[]) => {
          calls.push([prop, ...args]);
          return q;
        };
      },
    },
  );
  return q;
}

describe("T071 — signup filters", () => {
  it("drops a blank search", () => {
    const q = recordingQuery();
    applySignupFilters(q, { search: "  " });
    expect(q.calls.map((c) => c[0])).not.toContain("or");
  });

  it("searches both display_name and username", () => {
    const q = recordingQuery();
    applySignupFilters(q, { search: "aiman" });
    const or = q.calls.find((c) => c[0] === "or");
    expect(String(or?.[1])).toContain("display_name.ilike.%aiman%");
    expect(String(or?.[1])).toContain("username.ilike.%aiman%");
  });

  it("maps the onboarding filter to the boolean column", () => {
    const complete = recordingQuery();
    applySignupFilters(complete, { onboarding: "complete" });
    expect(complete.calls).toContainEqual(["eq", "onboarded", true]);

    const pending = recordingQuery();
    applySignupFilters(pending, { onboarding: "pending" });
    expect(pending.calls).toContainEqual(["eq", "onboarded", false]);
  });

  it("does not constrain onboarding for 'all'", () => {
    const q = recordingQuery();
    applySignupFilters(q, { onboarding: "all" });
    expect(q.calls.map((c) => c[0])).not.toContain("eq");
  });

  it("applies a lower bound only when a window is set", () => {
    const all = recordingQuery();
    applySignupFilters(all, { windowDays: 0 });
    expect(all.calls.map((c) => c[0])).not.toContain("gte");

    const week = recordingQuery();
    const now = Date.parse("2026-10-23T00:00:00.000Z");
    applySignupFilters(week, { windowDays: 7 }, now);
    const gte = week.calls.find((c) => c[0] === "gte");
    expect(gte?.[1]).toBe("created_at");
    expect(gte?.[2]).toBe("2026-10-16T00:00:00.000Z");
  });
});

describe("T071 — the /admin/signups page", () => {
  const Page = SignupsRoute.options.component as unknown as () => React.ReactElement;

  it("shows the onboarding split, because that is the point of the page", async () => {
    listMock.mockResolvedValue({
      rows: [
        { id: "a", display_name: "Aiman", username: null, city: "KL", created_at: "2026-10-22T00:00:00Z", onboarded: true },
        { id: "b", display_name: null, username: "sara", city: null, created_at: "2026-10-21T00:00:00Z", onboarded: false },
      ],
      total: 2,
      onboardedInView: 1,
      pendingInView: 1,
      limit: 100,
    });
    const { rendered } = await renderInProbe(<Page />);

    await waitFor(() =>
      expect(rendered.container.querySelectorAll('[data-testid="admin-signup-row"]').length).toBe(2),
    );
    expect(rendered.container.textContent).toContain("Aiman");
    // Falls back to the username when there is no display name.
    expect(rendered.container.textContent).toContain("sara");
    expect(rendered.container.querySelector('[data-testid="admin-signups-onboarded"]')?.textContent).toContain("1");
    expect(rendered.container.querySelector('[data-testid="admin-signups-pending"]')?.textContent).toContain("1");
  });

  it("shows the empty state rather than a blank list", async () => {
    listMock.mockResolvedValue({ rows: [], total: 0, onboardedInView: 0, pendingInView: 0, limit: 100 });
    const { rendered } = await renderInProbe(<Page />);

    await waitFor(() =>
      expect(rendered.container.querySelector('[data-testid="admin-signups-empty"]')).not.toBeNull(),
    );
    expect(rendered.container.textContent).toContain("No signups in this window");
  });

  it("re-queries when the window changes", async () => {
    listMock.mockResolvedValue({ rows: [], total: 0, onboardedInView: 0, pendingInView: 0, limit: 100 });
    const { rendered } = await renderInProbe(<Page />);
    await waitFor(() => expect(listMock).toHaveBeenCalled());

    fireEvent.change(rendered.getByLabelText("Look-back window"), { target: { value: "30" } });
    await waitFor(() =>
      expect(
        listMock.mock.calls.some((c) => c[0]?.data?.windowDays === 30),
      ).toBe(true),
    );
  });
});

describe("T071 — promo codes already exist and stay server-gated", () => {
  const offers = readCode("src/lib/store-offers.functions.ts");

  it("keeps the three discount-code server functions", () => {
    expect(offers).toContain("export const listDiscountCodes");
    expect(offers).toContain("export const upsertDiscountCode");
    expect(offers).toContain("export const deleteDiscountCode");
  });

  it("the promo-codes section drives them through useServerFn, not a client write", () => {
    const section = readCode("src/routes/admin.store.offers/-promo-codes-section.tsx");
    expect(section).toContain("useServerFn(listDiscountCodes)");
    expect(section).toContain("useServerFn(upsertDiscountCode)");
    expect(section).toContain("useServerFn(deleteDiscountCode)");
    // No direct browser-client table write anywhere in the section.
    expect(section).not.toContain('.from("discount_codes")');
  });
});
