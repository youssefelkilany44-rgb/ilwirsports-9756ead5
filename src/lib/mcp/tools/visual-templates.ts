import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { requireAdmin, guardError, jsonResult, errorResult } from "./_admin";
import { pageListSchema, pageMutationSchema } from "@/lib/store/visual-page-input";
import { TEMPLATE_ASSIGNMENTS_SLUG } from "@/lib/store/visual-template-input";
const failure = () =>
  errorResult(
    "Template operation refused. Check current entity identities, saved template revisions and the assignment document version. Recover the existing page receipt before retrying an uncertain confirmation.",
    "visual_template_refused",
  );
export const listVisualTemplatesTool = defineTool({
  name: "store_list_templates",
  title: "List reusable visual templates",
  description:
    "Admin-only bounded listing of unarchived reusable template identities and latest saved revision numbers. Does not return draft content, entity data or assignment receipts. Use store_get_page for authorized draft inspection.",
  inputSchema: pageListSchema.shape,
  annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
  handler: async (input, ctx) => {
    const guard = await requireAdmin(ctx);
    if (!guard.ok) return guardError(guard);
    try {
      return jsonResult(
        await (
          await import("@/lib/store/visual-template.server")
        ).listVisualTemplates(guard.userId, pageListSchema.parse(input)),
        "templates",
      );
    } catch {
      return failure();
    }
  },
});
export const assignVisualTemplateTool = defineTool({
  name: "store_assign_template",
  title: "Stage reusable template assignments",
  description:
    "Admin-only signed preview/confirm of create or save for the reserved ilwir-template-assignments landing document. Supply the complete typed document.templateAssignments array, each binding kind, slug, exact current entityId (null only for allowlisted static public pages), templateId and immutable templateRevision. Expected version and requestId are mandatory. This stages a private draft only; explicit store_visual_page_mutate publish/schedule/rollback controls the live assignment release. Template drafts remain private. Reconcile timed-out writes through store_get_visual_page_receipt before retrying.",
  inputSchema: { request: pageMutationSchema, token: z.string().min(1).max(512).optional() },
  annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
  handler: async ({ request, token }, ctx) => {
    const guard = await requireAdmin(ctx);
    if (!guard.ok) return guardError(guard);
    try {
      const parsed = pageMutationSchema.parse(request);
      if (
        !["create", "save"].includes(parsed.action) ||
        parsed.document?.templateAssignments === undefined
      )
        throw new Error("visual_template_request");
      const service = await import("@/lib/store/visual-page.server");
      if (parsed.action === "create") {
        if (parsed.slug !== TEMPLATE_ASSIGNMENTS_SLUG || parsed.kind !== "landing")
          throw new Error("visual_template_request");
      } else {
        const current = await service.getVisualPage(guard.userId, parsed.id);
        if (current.page.slug !== TEMPLATE_ASSIGNMENTS_SLUG || current.page.kind !== "landing")
          throw new Error("visual_template_request");
      }
      return jsonResult(
        token
          ? await service.confirmPageMutation(guard.userId, parsed, token)
          : await service.previewPageMutation(guard.userId, parsed),
        token ? "draft_receipt" : "draft_preview",
      );
    } catch {
      return failure();
    }
  },
});
export const visualTemplateDomainModule = {
  domain: "merchant",
  version: "1.0.0",
  tools: [
    {
      tool: listVisualTemplatesTool,
      domain: "merchant",
      audience: ["admin", "super_admin"],
      enforcement: "handler",
      risk: "read",
      confirmation: "none",
      idempotency: "read_only",
      ownerLane: "agent3",
      version: "1.0.0",
      description: "List exact reusable template identities without content",
    },
    {
      tool: assignVisualTemplateTool,
      domain: "merchant",
      audience: ["admin", "super_admin"],
      enforcement: "handler",
      risk: "reversible_write",
      confirmation: "signed_one_use",
      idempotency: "operation_key",
      ownerLane: "agent3",
      version: "1.0.0",
      description:
        "Save private entity-template assignment drafts; separate explicit publication required",
    },
  ],
} as const;
