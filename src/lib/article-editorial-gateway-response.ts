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

/**
 * First '{' and its matching '}', respecting quoted strings and escapes.
 * Returns null when no complete object exists (for example a cut-off reply).
 */
export function firstBalancedJsonObject(text: string): string | null {
  const start = text.indexOf("{");
  if (start < 0) return null;
  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let i = start; i < text.length; i++) {
    const ch = text[i];
    if (inString) {
      if (escaped) escaped = false;
      else if (ch === "\\") escaped = true;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') inString = true;
    else if (ch === "{") depth++;
    else if (ch === "}") {
      depth--;
      if (depth === 0) return text.slice(start, i + 1);
    }
  }
  return null;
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
  catch {
    // Tolerant second attempt: parse ONLY the first complete, balanced JSON
    // object in the reply (stray commentary before or after it is dropped).
    // Nothing is repaired or completed: an unbalanced or unparseable object
    // still fails, and every schema guard below still applies.
    const balanced = firstBalancedJsonObject(contents);
    if (balanced === null) throw new Error("editorial_response_invalid_json");
    try { output = JSON.parse(balanced); }
    catch { throw new Error("editorial_response_invalid_json"); }
  }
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


/**
 * R230 — categorical evidence for a genuine provider contract failure.
 * Never return model output, a model-authored object key, snippets, URLs,
 * user queries, JWTs, prompts or human article text to a run ledger.
 * Output is assembled EXCLUSIVELY from fixed allow-listed labels and counts.
 * An incomplete or malformed response remains rejected by the strict parser.
 */
export function editorialGatewayFailureDiagnostics(payload: unknown): string {
  if (!record(payload) || !Array.isArray(payload.choices) || !payload.choices.length) {
    return "shape=missing_choices";
  }
  const choice = payload.choices[0];
  if (!record(choice)) return "shape=invalid_choice";
  const rawReason = choice.finish_reason;
  const finish = rawReason === "stop" || rawReason === "STOP" ? "stop"
    : rawReason === "length" || rawReason === "MAX_TOKENS" ? "length"
    : rawReason === null || rawReason === undefined ? "absent" : "other";
  const message = choice.message;
  if (!record(message)) return "shape=missing_message;finish=" + finish;
  const raw = message.content;
  if (typeof raw !== "string") return "shape=non_string_content;finish=" + finish;
  if (!raw.trim()) return "shape=empty_content;finish=" + finish;

  const n = raw.length;
  const size = n <= 1024 ? "small"
    : n <= 4096 ? "medium"
    : n <= 16_384 ? "large"
    : n <= 65_536 ? "very_large" : "oversized";
  let json = raw.trim();
  const fence = /^\x60\x60\x60(?:json)?[ \t]*\r?\n([\s\S]*?)\r?\n\x60\x60\x60$/i.exec(json);
  if (fence) json = fence[1].trim();
  const prefix = json.startsWith("{") ? "object" : "other";
  const suffix = json.endsWith("}") ? "object" : "other";
  const info = "finish=" + finish + ";size=" + size +
    ";fence=" + (fence ? "yes" : "no") +
    ";open=" + prefix + ";close=" + suffix;
  if (n > 135_000) return "shape=oversized;" + info;

  let object: unknown;
  try { object = JSON.parse(json); }
  catch { return "shape=invalid_json;" + info; }
  if (!record(object)) return "shape=non_object_json;" + info;
  // Fixed names only; never enumerate or stringify arbitrary provider keys.
  const invalid: string[] = (["body_md", "excerpt", "seo_title", "meta_description"] as const)
    .filter(field => typeof object[field] !== "string");
  if (!Array.isArray(object.faq) || !object.faq.every((item: unknown) =>
    record(item) && typeof item.q === "string" && typeof item.a === "string")) {
    invalid.push("faq");
  }
  return "shape=" + (invalid.length ? "schema_invalid" : "schema_valid") +
    ";fields=" + (invalid.length ? invalid.join(",") : "none") + ";" + info;
}
