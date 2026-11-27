import { defineTool } from "@lovable.dev/mcp-js";
import { errorResult, requireAdmin, guardError, jsonResult } from "./_admin";
import {
  buildVisualAuthoringMetadata,
  visualAuthoringSchema,
} from "../visual-authoring-contracts.server";

export default defineTool({
  name: "store_list_section_types",
  title: "Visual page authoring schema",
  description:
    "Admin-only authoring settings and allowed section/block types; no arbitrary code. Use stable UUIDs and parentId for nested blocks.",
  inputSchema: {},
  outputSchema: { authoring_schema: visualAuthoringSchema },
  annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
  handler: async (_, ctx) => {
    const guard = await requireAdmin(ctx);
    if (!guard.ok) return guardError(guard);
    try {
      return jsonResult(buildVisualAuthoringMetadata(), "authoring_schema");
    } catch {
      return errorResult(
        "Visual page authoring metadata is unavailable.",
        "authoring_schema_unavailable",
      );
    }
  },
});
