/**
 * Spec 037 A10: public-safe import job contract and sanitized UI projection.
 * Never put raw provider errors, tokens, source query parameters or seller costs
 * into the history response. The database table is strictly service-role only.
 */
import type { ImportAttempt } from "./product-source-types";

export type ImportJobState =
  | "queued" | "running" | "preview_ready" | "retry_wait" | "failed" | "completed";
export type ImportJobSourceKind = "url" | "structured_json";
export type ImportJobErrorCode =
  | "SOURCE_BLOCKED"
  | "SOURCE_TIMEOUT"
  | "PROVIDER_UNAVAILABLE"
  | "RATE_LIMITED"
  | "NO_PRODUCT_FACTS"
  | "DRAFT_SAVE_UNCONFIRMED"
  | "INVALID_JSON"
  | "INVALID_SOURCE"
  | "IMPORT_FAILED";

export type ImportJobDbRecord = {
  request_id: string;
  actor_id: string;
  source_kind: string;
  source_host: string | null;
  source_provider: string | null;
  extractor: string | null;
  state: string;
  attempt_count: number;
  max_attempts: number;
  next_retry_at: string | null;
  last_error_code: string | null;
  last_error_stage: string | null;
  last_error_summary: string | null;
  draft_id: string | null;
  attempts: unknown;
  created_at: string;
  updated_at: string;
};

export type ImportJobSummary = Omit<ImportJobDbRecord,
  "actor_id" | "attempts"> & {
  attempts: Array<{ stage: string; status: string; detail: string }>;
};

/**
 * Preserve only numeric marketplace identity query keys; remove referral,
 * private, signed dataset, access_token, API key, session and tracking params.
 * Do not persist any URL userinfo or fragment. The caller must STILL run the
 * server-only DNS/SSRF check on this canonical URL before any network call.
 */
export function safeImportJobUrl(input: string): string {
  const parsed = new URL(input);
  if (parsed.protocol !== "https:" || parsed.username || parsed.password ||
      !parsed.hostname || parsed.hostname.length > 253) {
    throw new Error("IMPORT_URL_NOT_SAFE_FOR_RETRY");
  }
  const identity = new URLSearchParams();
  const identityKeys = new Set(["goods_id", "goodsId", "item_id"]);
  const tracker = /^(utm_[a-z0-9_]+|fbclid|gclid|msclkid|ttclid|ref|ref_src|spm|aff_id|affiliate_id|campaign_id)$/i;
  for (const [key, value] of parsed.searchParams) {
    if (identityKeys.has(key) && /^\d{5,24}$/.test(value)) {
      if (identity.has(key) && identity.get(key) !== value) {
        throw new Error("IMPORT_URL_QUERY_REVIEW_REQUIRED");
      }
      identity.set(key, value);
    } else if (!tracker.test(key)) {
      // A generic ?product= or ?variant= query may identify a DIFFERENT SKU;
      // silently stripping it would import a wrong product. Credential-like
      // query keys are also refused, not preserved or logged anywhere.
      throw new Error("IMPORT_URL_QUERY_REVIEW_REQUIRED");
    }
  }
  parsed.hash = "";
  parsed.search = identity.toString();
  const normalized = parsed.toString();
  if (normalized.length > 2048) throw new Error("IMPORT_URL_TOO_LONG");
  return normalized;
}

export function safeImportJobError(value: unknown): {
  code: ImportJobErrorCode; stage: string; summary: string;
} {
  const error = value instanceof Error ? value.message : String(value ?? "");
  const normalized = error.toUpperCase();
  if (/SSRF|BLOCKED|PRIVATE|LOCALHOST|UNSAFE|DNS/.test(normalized))
    return { code: "SOURCE_BLOCKED", stage: "security", summary: "The source was blocked by public URL and network safety checks." };
  if (/ABORT|TIMEOUT|TIMED OUT/.test(normalized))
    return { code: "SOURCE_TIMEOUT", stage: "extract", summary: "The source request timed out; a bounded retry may help." };
  if (/429|RATE LIMIT|TOO MANY REQUESTS/.test(normalized))
    return { code: "RATE_LIMITED", stage: "provider", summary: "The extraction provider rate-limited the request." };
  if (/401|403|402|PROVIDER|APIFY|FIRECRAWL|NOT CONFIGURED|API KEY/.test(normalized))
    return { code: "PROVIDER_UNAVAILABLE", stage: "provider", summary: "The configured extraction provider could not complete the request." };
  if (/NO_PRODUCT|NO PRODUCT|NO FACTS|EMPTY SOURCE/.test(normalized))
    return { code: "NO_PRODUCT_FACTS", stage: "extract", summary: "No reliable product facts were recovered; no draft was created." };
  if (/DRAFT|VARIANT|23505/.test(normalized))
    return { code: "DRAFT_SAVE_UNCONFIRMED", stage: "draft", summary: "Draft or variation persistence needs operator review; do not auto-publish." };
  if (/JSON|SYNTAX|SCHEMA/.test(normalized))
    return { code: "INVALID_JSON", stage: "validate", summary: "Structured import data did not pass validation." };
  if (/URL|SOURCE/.test(normalized))
    return { code: "INVALID_SOURCE", stage: "validate", summary: "The product source was not valid for a private draft." };
  return { code: "IMPORT_FAILED", stage: "unknown", summary: "The import did not complete; no publication was performed." };
}

export function safeImportAttemptHistory(
  attempts: readonly ImportAttempt[],
): Array<{ stage: string; status: string; detail: string }> {
  return attempts.slice(0, 12).map((attempt) => {
    // Never persist raw provider messages: they can embed Authorization,
    // signed dataset URLs or unknown secret field names outside regex guards.
    const classified = safeImportJobError(attempt.detail);
    const detail = attempt.status === "failed"
      ? `${classified.code}: ${classified.summary}`
      : attempt.status === "success"
        ? "Authorized extraction stage completed."
        : "Extractor was not available for this source.";
    return {
      stage: typeof attempt.stage === "string" ? attempt.stage.slice(0, 40) : "unknown",
      status: attempt.status === "success" || attempt.status === "failed" ? attempt.status : "skipped",
      detail,
    };
  });
}

/** Returned only after server-side staff permission check. */
export function projectImportJobs(
  records: readonly ImportJobDbRecord[],
): ImportJobSummary[] {
  const valid: ImportJobState[] = [
    "queued", "running", "preview_ready", "retry_wait", "failed", "completed",
  ];
  return records.map((record) => ({
    request_id: record.request_id,
    source_kind: record.source_kind,
    source_host: record.source_host,
    source_provider: record.source_provider,
    extractor: record.extractor,
    state: valid.includes(record.state as ImportJobState) ? record.state : "failed",
    attempt_count: record.attempt_count,
    max_attempts: record.max_attempts,
    next_retry_at: record.next_retry_at,
    last_error_code: record.last_error_code,
    last_error_stage: record.last_error_stage,
    last_error_summary: record.last_error_summary,
    draft_id: record.draft_id,
    attempts: Array.isArray(record.attempts)
      ? record.attempts.slice(-12).map((item) => ({
        stage: typeof item?.stage === "string" ? item.stage.slice(0, 40) : "unknown",
        status: typeof item?.status === "string" ? item.status.slice(0, 20) : "failed",
        detail: typeof item?.detail === "string"
          ? safeImportAttemptHistory([{ stage: "detect", status: "failed", detail: item.detail }])[0].detail
          : "",
      }))
      : [],
    created_at: record.created_at,
    updated_at: record.updated_at,
  }));
}
