import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { isInternalQaCatalogDraft, splitCatalogDrafts } from "@/lib/store/catalog-draft-classification";

const server = readFileSync("src/lib/store-admin.functions.ts", "utf8");
const admin = readFileSync("src/routes/admin.store.tsx", "utf8");
const merchantNavigation = readFileSync("src/components/admin/StoreMerchantNav.tsx", "utf8");

describe("037 catalog release — private QA fixtures never become public accidentally", () => {
  it("recognizes exactly the existing QA fixture convention", () => {
    expect(isInternalQaCatalogDraft({ slug: "qa-phase-d-free-digital-1011", title: "QA TEST — Phase D free digital download" })).toBe(true);
    expect(isInternalQaCatalogDraft({ slug: "qa-training-tee", title: "[QA] Training Tee" })).toBe(true);
    expect(isInternalQaCatalogDraft({ slug: "training-tee", title: "[QA]-Training Tee" })).toBe(true);
    expect(isInternalQaCatalogDraft({ slug: "ilwir-obsidian-energy", title: "ILWIR Obsidian Energy" })).toBe(false);
    expect(isInternalQaCatalogDraft({ slug: "equator-tee", title: "Equator Tee" })).toBe(false);
    expect(isInternalQaCatalogDraft({ slug: "qa-certified-kit", title: "QA Certified (merchant testing product)" })).toBe(true);
    expect(isInternalQaCatalogDraft({ slug: "quality-assurance-kit", title: "Quality Assurance Kit" })).toBe(false);
  });

  it("keeps QA and merchant draft counts disjoint without modifying them", () => {
    const draftRows = [
      { id: "1", slug: "qa-phase-d-free-digital-1011", title: "QA TEST — Phase D" },
      { id: "2", slug: "qa-training-tee", title: "[QA] Training Tee" },
      { id: "3", slug: "jersey-2027", title: "Jersey 2027" },
    ];
    const result = splitCatalogDrafts(draftRows);
    expect(result.qa).toHaveLength(2);
    expect(result.merchant).toHaveLength(1);
    expect(draftRows).toHaveLength(3);
  });

  it("counts all and QA separately; never treats a truncated read as zero", () => {
    expect(server).toContain("merchantDraft: classifiedDrafts.merchant.length");
    expect(server).toContain("qaDraft: classifiedDrafts.qa.length");
    expect(server).toContain("(draftCountsRes.count ?? 0) > (draftCountsRes.data?.length ?? 0)");
    expect(server).toContain('throw new Error("Catalog draft classification is incomplete.');
  });

  it("keeps high-risk publish RPC unchanged until an atomic database guard is approved", () => {
    expect(server).toContain('supabase.rpc("deploy_store_live"');
    expect(server).not.toContain("splitCatalogDrafts(staged)");
  });

  it("keeps QA drafts private while allowing a snapshot of already-published products", () => {
    expect(admin).toContain("const draftCount = data?.counts?.merchantDraft ?? 0;");
    expect(admin).toContain("const qaDraftCount = data?.counts?.qaDraft ?? 0;");
    expect(admin).toContain("const hasDrafts = draftCount > 0");
    expect(admin).toContain("private QA draft(s), not live");
    expect(admin).toContain("const canSnapshot = stagingQ.isSuccess");
    expect(admin).toContain("perms.deploy && canSnapshot");
    expect(admin).toContain("QA draft(s) excluded");
    expect(merchantNavigation).toContain("View store");
  });
});
