import fs from "node:fs";
import path from "node:path";
import { ANALYTICS_EVENTS } from "../src/lib/analytics-registry";

function walk(dir: string, acc: string[] = []): string[] {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, entry.name).replace(/\\/g, "/");
    if (entry.isDirectory()) {
      if (!p.includes("node_modules") && !p.includes(".git") && !p.includes("dist")) {
        walk(p, acc);
      }
    } else if (/\.(tsx?|jsx?)$/.test(entry.name) && !entry.name.endsWith(".d.ts")) {
      acc.push(p);
    }
  }

  return acc;
}

const files = walk("src");
const trackCallSites: Array<{ file: string; line: number; eventName: string; classification: string }> = [];

// Onboarding funnel events that power the 6-step funnel diagnostics
const ONBOARDING_FUNNEL_EVENTS = new Set([
  "onboarding_step_viewed",
  "onboarding_sports_shown",
  "sport_selection_start",
  "skill_selection_start",
  "sport_selection_complete",
  "skill_selection_complete",
  "onboarding_profile_fields_completed",
  "onboarding_avatar_uploaded",
  "onboarding_avatar_skipped",
  "onboarding_avatar_selected",
  "onboarding_avatar_cleared",
  "onboarding_avatar_cropped",
  "onboarding_gender_selected",
  "push_permission_prompted",
]);

for (const file of files) {
  const content = fs.readFileSync(file, "utf8");
  const lines = content.split("\n");
  lines.forEach((lineText, idx) => {
    // Match track("event_name", ...) or track('event_name', ...)
    const m = lineText.match(/track\(\s*["'`]([^"'`]+)["'`]/);
    if (m) {

      const eventName = m[1];
      const isFunnel =
        ONBOARDING_FUNNEL_EVENTS.has(eventName) ||
        eventName.startsWith("onboarding_") ||
        eventName.startsWith("step_") ||
        file.includes("onboarding") ||
        file.includes("funnel");
      
      trackCallSites.push({
        file,
        line: idx + 1,
        eventName,
        classification: isFunnel ? "powers onboarding/funnel diagnostics" : "operational/feature telemetry",
      });
    }
  });
}

// Group by event name
const eventCounts: Record<string, number> = {};
trackCallSites.forEach((c) => {
  eventCounts[c.eventName] = (eventCounts[c.eventName] || 0) + 1;
});

let md = `# Analytics Inventory (T009 / FR-034)

Inventory of every export from \`src/lib/analytics-registry.ts\` and every call site of \`track()\` across the codebase.
Classified per FR-034: preserving minimal telemetry powering onboarding and funnel diagnostics while identifying duplicates and unapproved sprawl.

## Registry Exports (\`src/lib/analytics-registry.ts\`)

Total registered event shapes: ${Object.keys(ANALYTICS_EVENTS).length}

| Event Name | Required Properties | Classification |
|---|---|---|
`;

for (const [evt, schema] of Object.entries(ANALYTICS_EVENTS)) {
  const req = (schema as any).required.join(", ") || "(none)";
  const isFunnel = ONBOARDING_FUNNEL_EVENTS.has(evt) || evt.startsWith("onboarding");
  md += `| \`${evt}\` | \`${req}\` | ${isFunnel ? "powers onboarding/funnel diagnostics" : "operational/feature telemetry"} |\n`;
}

md += `
## Summary of track() Call Sites

- **Total Call Sites**: ${trackCallSites.length}
- **Distinct Event Names**: ${Object.keys(eventCounts).length}
- **Onboarding/Funnel Diagnostics Call Sites**: ${trackCallSites.filter((c) => c.classification === "powers onboarding/funnel diagnostics").length}
- **Feature/Operational Telemetry**: ${trackCallSites.filter((c) => c.classification !== "powers onboarding/funnel diagnostics").length}

---

## Call Sites Detail

| # | File | Line | Event Name | Classification |
|---|---|---|---|---|
`;

trackCallSites.slice(0, 100).forEach((c, idx) => {
  md += `| ${idx + 1} | \`${c.file}\` | ${c.line} | \`${c.eventName}\` | ${c.classification} |\n`;
});

if (trackCallSites.length > 100) {
  md += `\n*(Showing first 100 of ${trackCallSites.length} total call sites)*\n`;
}

const outPath = path.resolve(process.cwd(), "specs/007-launch-readiness-programme/analytics-inventory.md");
fs.writeFileSync(outPath, md, "utf8");
console.log("Wrote analytics inventory to", outPath, "with", trackCallSites.length, "call sites");
