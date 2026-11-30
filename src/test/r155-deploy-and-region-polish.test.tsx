// @vitest-environment node
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  MAPLIBRE_STYLE_DAY,
  MAPLIBRE_STYLE_NIGHT,
  resolveMapLibreStyle,
} from "@/components/map/MapLibreDiscoveryMap";

const ROOT = resolve(process.cwd());

describe("R155 — Build Blockers, MapLibre CSP/Day Fix, Day Pills, Hydration, MCP Health & RegionPicker Polish", () => {
  it("maps both 'day' and 'light' to OpenFreeMap liberty and 'night'/'dark' to dark", () => {
    expect(resolveMapLibreStyle("day")).toBe(MAPLIBRE_STYLE_DAY);
    expect(resolveMapLibreStyle("light")).toBe(MAPLIBRE_STYLE_DAY);
    expect(resolveMapLibreStyle("night")).toBe(MAPLIBRE_STYLE_NIGHT);
    expect(resolveMapLibreStyle("dark")).toBe(MAPLIBRE_STYLE_NIGHT);
  });

  it("wires notifySearchEnginesOnArticlePublish, DigitalDeliveryCard imports, and get-mcp-health verifyClientBinding", () => {
    const autopilot = readFileSync(resolve(ROOT, "src/lib/article-autopilot.server.ts"), "utf8");
    const digitalCard = readFileSync(resolve(ROOT, "src/components/store/DigitalDeliveryCard.tsx"), "utf8");
    const mcpHealth = readFileSync(resolve(ROOT, "src/lib/mcp/tools/get-mcp-health.ts"), "utf8");

    expect(autopilot).toContain("notifySearchEnginesOnArticlePublish");
    expect(autopilot).not.toContain("pingSearchEnginesOnPublish");
    expect(digitalCard).toContain("DigitalReaderModal");
    expect(digitalCard).toContain("BookOpen");
    expect(mcpHealth).toContain("verifyClientBinding");
    expect(mcpHealth).toContain("resource_binding:z.string()");
  });

  it("places html.light body .bg-pearl.text-onyx AFTER .light .text-onyx override in styles.css", () => {
    const css = readFileSync(resolve(ROOT, "src/styles.css"), "utf8");
    const onyxIdx = css.indexOf('.text-onyx, [class*="text-onyx/"]');
    const pillIdx = css.indexOf("html.light body .bg-pearl.text-onyx");
    expect(onyxIdx).toBeGreaterThan(0);
    expect(pillIdx).toBeGreaterThan(onyxIdx);
  });

  it("upgrades TooltipContent off bg-primary and removes raw telemetry & Windows double-code from RegionPicker", () => {
    const tooltip = readFileSync(resolve(ROOT, "src/components/ui/tooltip.tsx"), "utf8");
    const picker = readFileSync(resolve(ROOT, "src/components/location/RegionPicker.tsx"), "utf8");
    expect(tooltip).toContain("bg-popover/95");
    expect(tooltip).not.toContain("bg-primary");
    expect(picker).toContain("CountryFlag");
    expect(picker).toContain("ChevronDown");
    expect(picker).toContain('align="end"');
    expect(picker).not.toContain("Source:");
    expect(picker).not.toContain("Confidence:");
  });

  it("aligns R148 and R154 SQL migrations with real live Postgres columns and lock_timeout", () => {
    const r148 = readFileSync(
      resolve(ROOT, "supabase/migrations/20261130053000_r148_companion_prayer_and_session_momentum_v1.sql"),
      "utf8",
    );
    const r154 = readFileSync(
      resolve(ROOT, "supabase/migrations/20261130073000_r154_free_reward_14d_loop_v1.sql"),
      "utf8",
    );
    expect(r148).toContain("SET lock_timeout = '3s'");
    expect(r148).toContain("pp.id AS user_id");
    expect(r148).toContain("pp.reminder_timezone");
    expect(r148).toContain("s.start_at");
    expect(r148).not.toContain("pp.user_id");
    expect(r148).not.toContain("s.starts_at");

    expect(r154).toContain("SET lock_timeout = '3s'");
    expect(r154).toContain("COALESCE(g.percent, 10)");
    expect(r154).not.toContain("g.code");
  });
});
