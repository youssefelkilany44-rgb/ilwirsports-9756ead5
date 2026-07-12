import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { requireAdmin, guardError, errorResult, jsonResult } from "./_admin";
import { validateJsonLd, validateHtmlJsonLd } from "@/lib/seo-jsonld-validate";

export default defineTool({
  name: "validate_product_jsonld",
  title: "Validate JSON-LD (and FAQPage honesty)",
  description:
    "Validate JSON-LD for schema.org completeness (SportsClub/Event/Person/BreadcrumbList/FAQPage). Also flags honesty warnings when a FAQPage is emitted with no authored questions. Accepts a raw JSON-LD object/string OR full HTML with <script type=application/ld+json> blocks. Admin only.",
  inputSchema: {
    json: z
      .union([z.string(), z.record(z.any()), z.array(z.any())])
      .optional()
      .describe("JSON-LD payload (object, array of objects, or JSON string)."),
    html: z.string().optional().describe("Full HTML containing one or more ld+json script tags."),
  },
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: async ({ json, html }, ctx) => {
    const guard = await requireAdmin(ctx);
    if (!guard.ok) return guardError(guard);
    if (!json && !html) return errorResult("Provide `json` or `html`.");
    const result = html ? validateHtmlJsonLd(html) : validateJsonLd(json as any);

    const errors = result.errors.map((e) => ({ severity: "error" as const, ...e }));
    const warnings: Array<{
      severity: "warning";
      type: string;
      missing: string[];
      detail?: string;
    }> = [];

    // FAQPage honesty: emitted with no real Q/A pairs.
    const flat = Array.isArray(json) ? json : json ? [json] : [];
    for (const node of flat) {
      if (node && typeof node === "object") {
        const t = (node as any)["@type"];
        const isFaq = t === "FAQPage" || (Array.isArray(t) && t.includes("FAQPage"));
        if (isFaq) {
          const items = (node as any).mainEntity;
          if (!Array.isArray(items) || items.length === 0) {
            warnings.push({
              severity: "warning",
              type: "FAQPage",
              missing: ["authored-questions"],
              detail:
                "FAQPage emitted without any authored Q/A pairs — remove the JSON-LD or add real content.",
            });
          }
        }
      }
    }
    if (result.validatedTypes.includes("FAQPage") && !flat.length && html) {
      // Best-effort: html path already validates presence via mainEntity.
    }

    return jsonResult(
      {
        ok: errors.length === 0,
        validatedTypes: result.validatedTypes,
        errors,
        warnings,
        blockingErrorCount: errors.length,
        acknowledgeableWarningCount: warnings.length,
      },
      "validation",
    );
  },
});
