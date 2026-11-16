import { describe, expect, it } from "vitest";
import {
  isPublishedMarketplaceCandidate,
  filterPublishedMarketplaceCandidates,
} from "@/lib/store/marketplace-catalog-scope";

const live = {
  id: "p-live",
  title: "ILWIR Match Kit",
  status: "published",
  is_active: true,
  catalog_visible: true,
  archived_at: null,
  draft_of: null,
  publish_at: null,
  product_kind: "physical",
  metadata: {},
};

describe("Spec036 A171 live marketplace scope", () => {
  it("includes only genuine public physical and digital, not power-ups or test products", () => {
    const products = [
      live,
      { ...live, id: "digital", product_kind: "digital_download" },
      { ...live, id: "boost", product_kind: "power_up" },
      { ...live, id: "hidden", catalog_visible: false },
      { ...live, id: "off", is_active: false },
      { ...live, id: "draft", status: "draft" },
      { ...live, id: "archived", archived_at: "2026-11-01T00:00:00Z" },
      { ...live, id: "copy", draft_of: "source-id" },
      { ...live, id: "future", publish_at: "2027-01-01T00:00:00Z" },
      { ...live, id: "qa", title: "[QA] Dummy Listing" },
      { ...live, id: "flag", metadata: { qa_only: true } },
    ];
    expect(filterPublishedMarketplaceCandidates(products, new Date("2026-11-16T00:00:00Z")).map((p) => p.id))
      .toEqual(["p-live", "digital"]);
  });

  it("fails closed for missing visibility fields and invalid publish dates", () => {
    expect(isPublishedMarketplaceCandidate({ title: "Missing fields" })).toBe(false);
    expect(isPublishedMarketplaceCandidate({ ...live, publish_at: "invalid" })).toBe(false);
  });
});
