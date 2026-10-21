import { describe, expect, it } from "vitest";
import { Route } from "@/routes/admin.users";

// T018 / FR-004 — every Player Command Center filter must survive in the URL.
// The validator is called with a raw URL search object (no component state),
// which is what a fresh route context receives on a cold load or back/forward.
const USER_ID = "11111111-2222-4333-8444-555555555555";

function fromUrl(raw: Record<string, unknown>) {
  return (Route as unknown as { options: { validateSearch: (s: Record<string, unknown>) => Record<string, unknown> } })
    .options.validateSearch(raw);
}

describe("T018 / FR-004: PCC filters round-trip through the URL", () => {
  it("query (q) survives a fresh load", () => {
    expect(fromUrl({ q: "  ahmad  " }).q).toBe("ahmad");
  });

  it("signup range (signupSince) survives a fresh load", () => {
    expect(fromUrl({ signupSince: "2026-01-15" }).signupSince).toBe("2026-01-15");
  });

  it("suspended-only survives a fresh load", () => {
    expect(fromUrl({ suspendedOnly: "true" }).suspendedOnly).toBe(true);
  });

  it("include internal/test survives a fresh load", () => {
    expect(fromUrl({ includeInternalTest: "true" }).includeInternalTest).toBe(true);
  });

  it("account kind survives a fresh load", () => {
    expect(fromUrl({ kind: "needs_classification" }).kind).toBe("needs_classification");
  });

  it("page survives a fresh load, numeric or string", () => {
    expect(fromUrl({ page: 3 }).page).toBe(3);
    expect(fromUrl({ page: "4" }).page).toBe(4);
  });

  it("city survives a fresh load", () => {
    expect(fromUrl({ city: "Kuala Lumpur" }).city).toBe("Kuala Lumpur");
  });

  it("the sheet survives only alongside a valid userId", () => {
    const out = fromUrl({ userId: USER_ID, sheet: "safety" });
    expect(out.userId).toBe(USER_ID);
    expect(out.sheet).toBe("safety");
  });

  it("negative control: a filter that is not in the URL does not exist after a fresh load", () => {
    // Component state cannot leak into the route: a bare URL yields no filter.
    const bare = fromUrl({});
    expect(bare.q).toBeUndefined();
    expect(bare.city).toBeUndefined();
    expect(bare.suspendedOnly).toBeUndefined();
    expect(bare.includeInternalTest).toBeUndefined();
    expect(bare.kind).toBeUndefined();
    expect(bare.page).toBeUndefined();
  });

  it("negative control: invalid filter values are dropped, not forwarded", () => {
    const out = fromUrl({
      suspendedOnly: "yes",
      kind: "bogus",
      page: "-1",
      signupSince: "yesterday",
      sheet: "safety",
    });
    expect(out.suspendedOnly).toBeUndefined();
    expect(out.kind).toBeUndefined();
    expect(out.page).toBeUndefined();
    expect(out.signupSince).toBeUndefined();
    // a sheet with no userId is sanitised out
    expect(out.sheet).toBeUndefined();
  });
});
