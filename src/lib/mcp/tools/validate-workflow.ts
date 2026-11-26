import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { annotation, readDeveloper } from "../domains/developer-reference.server";
import { visibleDefinition } from "../domains/developer-guidance.server";
import { validateWorkflow, validationOutput } from "../domains/developer-domain-validation.server";
export default defineTool({
  name: "validate_workflow",
  title: "Validate a canonical workflow command without running it",
  description:
    "Admin read-only. Validate the real workflow command and trigger/action/condition compatibility policy used by store_manage_workflow. Does not activate, queue, execute, send, or change any workflow.",
  inputSchema: { payload_json: z.string().max(16000) },
  outputSchema: { result: validationOutput },
  annotations: annotation,
  handler: ({ payload_json }, ctx) =>
    readDeveloper(ctx, (p) =>
      visibleDefinition("store_manage_workflow", p) ? validateWorkflow(payload_json) : null,
    ),
});
