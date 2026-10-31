import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { requireStaff, guardStaffError, STORE_ROLES } from "./_staff";
import { errorResult, jsonResult } from "./_admin";

export default defineTool({
  name: "admin_generate_pillar_copy",
  title: "Admin: generate pillar copy",
  description:
    "Staff only. Generates athlete-focused product copy and SEO tags grounded in the five ILWIR pillars (Iman, Leadership, Workrate, Ikhlas, Respect). It never publishes and never invents specs.",
  inputSchema: {
    product_title: z.string().trim().min(1).max(150),
    category: z.string().trim().max(80).optional(),
    raw_specs: z.string().trim().min(1).max(4000),
  },
  annotations: { readOnlyHint: true, idempotentHint: false, openWorldHint: true },
  handler: async (input, ctx) => {
    const guard = await requireStaff(ctx, STORE_ROLES);
    if (!guard.ok) return guardStaffError(guard);
    const key = process.env.LOVABLE_API_KEY;
    if (!key) return errorResult("Copy generation is not configured.", "not_configured");
    const res = await fetch("https://ai.gateway.lovable.dev/v1/chat/completions", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: "google/gemini-3-flash-preview",
        max_tokens: 900,
        messages: [
          {
            role: "system",
            content:
              "You write premium, grounded product copy for ILWIR SPORTS. Tone: disciplined, premium, energetic, respectful. Use the five pillars only where they genuinely fit. Never invent materials, performance claims, prices, reviews or certifications. Return JSON: {headline, description, seo_title, seo_description, pillars:[...] }.",
          },
          {
            role: "user",
            content: `Product: ${input.product_title}\nCategory: ${input.category ?? "sports"}\nReal specs: ${input.raw_specs}`,
          },
        ],
        response_format: { type: "json_object" },
      }),
      signal: AbortSignal.timeout(20_000),
    });
    if (!res.ok) return errorResult(`Copy generation failed with status ${res.status}.`, "ai_failed");
    const json = await res.json();
    const text = json?.choices?.[0]?.message?.content ?? "";
    let parsed: unknown = text;
    try {
      parsed = JSON.parse(text);
    } catch {
      /* return raw text */
    }
    return jsonResult({ copy: parsed, published: false }, "pillar_copy");
  },
});
