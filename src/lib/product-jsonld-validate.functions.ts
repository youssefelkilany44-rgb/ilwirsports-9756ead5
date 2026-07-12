/**
 * Admin JSON-LD validator server function. Mirrors the MCP
 * `validate_product_jsonld` tool: same rules, same shape, called from the
 * admin UI. Errors are hard failures; warnings (like a FAQPage with no
 * authored questions) are acknowledgeable in the UI before proceeding.
 */
import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";
import { validateJsonLd, validateHtmlJsonLd } from "@/lib/seo-jsonld-validate";

async function assertAdmin(supabase: any, userId: string) {
  const { data, error } = await supabase.rpc("has_role", {
    _user_id: userId,
    _role: "admin",
  });
  if (error) throw new Error(error.message);
  if (!data) throw new Error("Admin access required");
}

export const validateProductJsonLdFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: any) =>
    z
      .object({
        json: z.string().optional().nullable(),
        html: z.string().optional().nullable(),
      })
      .parse(d ?? {}),
  )
  .handler(async ({ data, context }) => {
    await assertAdmin(context.supabase, context.userId);
    if (!data.json && !data.html) throw new Error("Provide json or html");
    let parsed: unknown = null;
    if (data.json) {
      try {
        parsed = JSON.parse(data.json);
      } catch (e: any) {
        return {
          ok: false,
          validatedTypes: [],
          errors: [
            {
              severity: "error",
              type: "JSON",
              missing: [],
              detail: `Invalid JSON: ${e?.message ?? e}`,
            },
          ],
          warnings: [],
        };
      }
    }
    const result = data.html ? validateHtmlJsonLd(data.html) : validateJsonLd(parsed as any);
    const errors = result.errors.map((e) => ({ severity: "error" as const, ...e }));
    const warnings: Array<{
      severity: "warning";
      type: string;
      missing: string[];
      detail?: string;
    }> = [];
    const flat = Array.isArray(parsed) ? parsed : parsed ? [parsed] : [];
    for (const node of flat as any[]) {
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
    return {
      ok: errors.length === 0,
      validatedTypes: result.validatedTypes,
      errors,
      warnings,
    };
  });
