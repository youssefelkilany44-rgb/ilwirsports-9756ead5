/**
 * R209 — strict parsing boundary for a paid, automated editorial completion.
 *
 * A provider response is untrusted. Never salvage incomplete JSON, infer body
 * text from a partial result, adopt a model-returned slug/status, or consume a
 * model message as an instruction. The caller alone chooses the article slug,
 * source URLs, author, draft ownership and publish CAS/readiness gates.
 */
import type { GeneratedGuide } from "@/lib/article-editorial-autopilot-policy";

type JsonMap = Record<string, unknown>;
function record(v: unknown): v is JsonMap {
  return v !== null && typeof v === "object" && !Array.isArray(v);
}

/** Keep error receipts categorical: never log AI body, raw GSC query or prompt. */
export function parseEditorialGatewayCompletion(payload: unknown): GeneratedGuide {
  if (!record(payload) || !Array.isArray(payload.choices) || payload.choices.length === 0) {
    throw new Error("editorial_response_empty");
  }
  const candidate: unknown = payload.choices[0];
  if (!record(candidate)) throw new Error("editorial_response_empty");
  const reason = candidate.finish_reason;
  // A syntactically valid object after a length cutoff is still an incomplete
  // provider result. Do not use a partial article or charge another model call.
  if (reason === "length" || reason === "MAX_TOKENS") {
    throw new Error("editorial_output_truncated");
  }
  if (typeof reason === "string" && !["stop", "STOP"].includes(reason)) {
    const safe = /^[a-z_]{1,28}$/i.test(reason) ? reason.toLowerCase() : "unknown";
    throw new Error("editorial_finish_reason_" + safe);
  }
  if (!record(candidate.message)) throw new Error("editorial_response_empty");
  const raw = candidate.message.content;
  if (typeof raw !== "string" || !raw.trim()) throw new Error("editorial_response_empty");
  if (raw.length > 135_000) throw new Error("editorial_response_oversized");
  let contents = raw.trim();
  // Some OpenAI-compatible gateways include a wrapping Markdown fence despite
  // response_format=json_object. Unwrap ONLY the entire JSON block, preserving
  // every interior byte; do not strip commentary or attempt regex JSON repair.
  const fence = /^\`\`\`(?:json)?[ \t]*\r?\n([\s\S]*?)\r?\n\`\`\`$/i.exec(contents);
  if (fence) contents = fence[1].trim();
  let output: unknown;
  try { output = JSON.parse(contents); }
  catch { throw new Error("editorial_response_invalid_json"); }
  if (!record(output)
    || typeof output.body_md !== "string"
    || typeof output.excerpt !== "string"
    || typeof output.seo_title !== "string"
    || typeof output.meta_description !== "string"
    || !Array.isArray(output.faq)
    || !output.faq.every((entry: unknown) =>
      record(entry) && typeof entry.q === "string" && typeof entry.a === "string")) {
    throw new Error("editorial_response_schema_invalid");
  }
  return {
    excerpt: output.excerpt,
    seo_title: output.seo_title,
    meta_description: output.meta_description,
    body_md: output.body_md,
    faq: output.faq.map((item: { q: string; a: string }) => ({ q: item.q, a: item.a })),
  };
}
