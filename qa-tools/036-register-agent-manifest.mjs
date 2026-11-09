import fs from "node:fs";
const file = ".lovable/mcp/manifest.json";
const m = JSON.parse(fs.readFileSync(file, "utf8"));
if (!m.mcp.tools.some((tool) => tool.name === "admin_article_agent_status")) {
  m.mcp.tools.push({
    name: "admin_article_agent_status",
    title: "Admin: inspect the autonomous article agent",
    description: "Read-only ILWIR Article Autopilot operations. Reports actual private daily job receipts, generated/published/blocked product articles, recent Search Console snapshot and setup status. No agent command or publication is triggered, no API keys returned, and no success is claimed for an uninstalled scheduler. Admin or super_admin only.",
    annotations: {
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false
    },
    inputSchema: {
      type: "object",
      properties: {
        limit: { type: "integer", minimum: 1, maximum: 25, default: 10 }
      },
      additionalProperties: false,
      "$schema": "http://json-schema.org/draft-07/schema#"
    },
    outputSchema: null
  });
  fs.writeFileSync(file, JSON.stringify(m, null, 2) + "\n");
}
console.log("agent MCP manifest tools:", m.mcp.tools.length);
