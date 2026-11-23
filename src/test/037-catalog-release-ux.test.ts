import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

const root = readFileSync("src/routes/admin.store.tsx", "utf8");
const versions = readFileSync("src/routes/admin.store.versions.tsx", "utf8");
const server = readFileSync("src/lib/store-admin.functions.ts", "utf8");

describe("Spec 037-06 catalog publishing contextual UX", () => {
  it("removes the omnipresent Deploy live button and old wording", () => {
    expect(root).not.toContain("Deploy live");
    expect(root).toContain("catalog draft${draftCount === 1");
    expect(root).toContain("Catalog in sync");
  });

  it("shows version publication only for deploy-permitted staff on the Versions route with drafts", () => {
    expect(root).toContain('const isCatalogReleaseScreen = pathname === "/admin/store/versions"');
    expect(root).toContain("perms.deploy && canBulkPublish && (isCatalogReleaseScreen ?");
    expect(root).toContain("Publish catalog version");
  });

  it("other store tabs link to draft review instead of publishing directly", () => {
    expect(root).toContain('to="/admin/store/versions"');
    expect(root).toContain("Review {draftCount} draft");
    expect(root).toContain("!perms.deploy && (");
    expect(root).toContain("Read-only");
  });

  it("preserves explicit release confirmation and immutable version context", () => {
    expect(root).toContain("setShowDeploy(true)");
    expect(root).toContain("deployMut.mutate({ label, notes })");
    expect(root).toContain("This will publish ALL currently staged catalog drafts");
    expect(root).toContain("disabled={!label || deployMut.isPending || !canBulkPublish}");
    expect(root).toContain("Publish catalog");
  });

  it("does not remove real server publication or rollback paths", () => {
    expect(root).toContain("deployStoreLive");
    expect(root).toContain("rollbackStoreVersion");
    expect(server).toContain('supabase.rpc("deploy_store_live"');
    expect(versions).toContain("getVersionDiff");
    expect(versions).toContain("Every catalog publication creates a versioned snapshot");
  });
});