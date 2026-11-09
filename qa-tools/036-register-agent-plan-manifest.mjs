import fs from "node:fs";
const file = ".lovable/mcp/manifest.json";
const manifest = JSON.parse(fs.readFileSync(file, "utf8"));
if (!manifest.mcp.tools.some((t) => t.name === "admin_article_agent_plan")) {
  manifest.mcp.tools.push({
    name: "admin_article_agent_plan",
    title: "Admin: prioritize a verified ILWIR article source",
    description:
      "Admin-only: prioritize a real, public product for the hourly Article Brain. Persisted source-backed editorial memory, never an unguarded publish or AI spend.",
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    inputSchema: {
      type: "object",
      properties: {
        product_id: { type: "string", format: "uuid" },
        intent: { type: "string", maxLength: 120, default: "Research and publish a helpful source-backed product guide" },
      },
      required: ["product_id"],
      additionalProperties: false,
      "$schema": "http://json-schema.org/draft-07/schema#",
    },
    outputSchema: null,
  });
  fs.writeFileSync(file, JSON.stringify(manifest, null, 2) + "\n");
}
console.log("registered protected admin_article_agent_plan; tools:", manifest.mcp.tools.length);
