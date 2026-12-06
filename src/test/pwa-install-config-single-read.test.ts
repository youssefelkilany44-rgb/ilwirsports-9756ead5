import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/**
 * Cold-load guard: the single-row pwa_install_config table must be read once
 * per app boot, shared between the install prompt and the update prompt via
 * one query key and fetcher. A second key/fetch costs a duplicate round trip
 * on every cold load.
 */
describe("pwa_install_config is read once per boot", () => {
  const install = readFileSync("src/hooks/use-pwa-install.ts", "utf8");
  const update = readFileSync("src/hooks/use-pwa-update.ts", "utf8");

  it("use-pwa-install exports the shared key and fetcher", () => {
    expect(install).toContain('export const PWA_INSTALL_CONFIG_QUERY_KEY = ["pwa_install_config"]');
    expect(install).toContain("export async function fetchPwaInstallConfig");
  });

  it("use-pwa-update consumes the shared read instead of its own", () => {
    expect(update).toContain("PWA_INSTALL_CONFIG_QUERY_KEY");
    expect(update).toContain("fetchPwaInstallConfig");
    expect(update).not.toContain('.from("pwa_install_config")');
    expect(update).not.toContain('["pwa_update_config"]');
  });
});
