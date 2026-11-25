import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {readMcpSourceManifestParity} from "./support/mcp-source-manifest-parity";

// Lovable reads the COMMITTED manifest at deployment time. Merely importing
// a tool in src/lib/mcp/index.ts is not sufficient to expose it to clients.
const manifest = JSON.parse(readFileSync(resolve(process.cwd(), ".lovable/mcp/manifest.json"), "utf8")) as {
  version: number;
  auth: { type: string; issuer: string };
  mcp: { tools: Array<{
    name: string; title?: string; description: string;
    inputSchema: { properties: Record<string, any> };
  }> };
};
const tools = manifest.mcp.tools;
const byName = new Map(tools.map((tool) => [tool.name, tool]));

describe("ILWIR committed MCP manifest", () => {
  it("matches every authored and registered tool and retains merchant/health contracts", () => {
    const parity = readMcpSourceManifestParity();
    expect(parity.errors, parity.errors.join("\n")).toEqual([]);
    expect(parity.authoredNames).toEqual(parity.registeredNames);
    expect(parity.registeredNames).toEqual(parity.manifestNames);
    expect(byName.size).toBe(tools.length);
    for (const name of ["store_operations_health", "store_manage_kit_prices",
      "store_manage_shipping_policy"]) {
      expect(byName.get(name), name + " must be in manifest before Lovable publish").toBeDefined();
    }
  });

  it("retains OAuth and readable descriptions with argument schemas", () => {
    expect(manifest.auth.type).toBe("oauth");
    expect(manifest.auth.issuer).toMatch(/^https:\/\/[a-z0-9-]+\.supabase\.co\/auth\/v1$/);
    for (const tool of tools) {
      expect(tool.name).toMatch(/^[a-z0-9_]+$/);
      expect(tool.description?.length).toBeGreaterThan(0);
      expect(tool.inputSchema?.properties).toBeDefined();
    }
  });

  it("gives merchant pricing a confirmation hash and three explicit amounts", () => {
    const props = byName.get("store_manage_kit_prices")!.inputSchema.properties;
    expect(props.diff_hash).toBeDefined();
    expect(props.confirm).toBeDefined();
    expect(props.prices?.properties).toHaveProperty("signal_jersey_cents");
    expect(props.prices?.properties).toHaveProperty("match_kit_cents");
    expect(props.prices?.properties).toHaveProperty("complete_player_system_cents");
  });

  it("gives shipping editable region, rate and free-above fields", () => {
    const props = byName.get("store_manage_shipping_policy")!.inputSchema.properties;
    for (const key of ["region", "rate_cents", "free_above_cents", "action", "diff_hash"]) {
      expect(props).toHaveProperty(key);
    }
    expect(props.action.enum).toEqual(["list", "preview", "confirm"]);
  });
});
