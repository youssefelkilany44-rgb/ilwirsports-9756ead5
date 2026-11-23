import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

const root = readFileSync("src/routes/admin.store.tsx", "utf8");
const versions = readFileSync("src/routes/admin.store.versions.tsx", "utf8");
const server = readFileSync("src/lib/store-admin.functions.ts", "utf8");

describe("Spec 037-06 catalog publishing contextual UX", () => {
  it("removes the omnipresent Deploy live button and old wording", () => {
    expect(root).not.toContain("Deploy live");
    expect(root).toContain("merchant draft${draftCount === 1");
    expect(root).toContain("public products · no merchant drafts");
    expect(root).toContain("Checking catalog status");
    expect(root).not.toContain("Catalog in sync");
  });

  it("offers a version snapshot only to deploy-permitted staff when published products exist", () => {
    expect(root).toContain('const isCatalogReleaseScreen = pathname === "/admin/store/versions"');
    expect(root).toContain("const canSnapshot = stagingQ.isSuccess");
    expect(root).toContain("perms.deploy && canSnapshot && (isCatalogReleaseScreen ?");
    expect(root).toContain("Create catalog version");
  });

  it("other store tabs link to published version review instead of publishing directly", () => {
    expect(root).toContain('to="/admin/store/versions"');
    expect(root).toContain("Review published catalog");
    expect(root).toContain("!perms.deploy && (");
    expect(root).toContain("Read-only");
  });

  it("preserves explicit release confirmation and immutable version context", () => {
    expect(root).toContain("setShowDeploy(true)");
    expect(root).toContain("deployMut.mutate({ label, notes })");
    expect(root).toContain("This creates a version of products already approved");
    expect(root).toContain("Product drafts stay private");
    expect(root).toContain("disabled={!label.trim() || deployMut.isPending || !canSnapshot}");
    expect(root).toContain("<DialogContent");
    expect(root).toContain("Create catalog version");
  });

  it("does not remove real server publication or rollback paths", () => {
    expect(root).toContain("deployStoreLive");
    expect(versions).toContain("rollbackStoreVersion");
    expect(versions).toContain("previewRollbackVersion");
    expect(root).not.toContain("rollbackStoreVersion");
    expect(server).toContain('supabase.rpc("deploy_store_live"');
    expect(versions).toContain("getVersionDiff");
    expect(versions).toContain("A version captures approved public products");
  });
});