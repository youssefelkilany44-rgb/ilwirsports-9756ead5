/**
 * Spec 037 A10 — server-only bounded import-job ledger.
 * Never expose service-role writes, raw source URLs or raw provider diagnostics
 * in browser responses. Requires reviewed SQL migration before feature enable.
 */
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { detectSourceProvider, type ImportAttempt } from "@/lib/product-source-types";
import {
  projectImportJobs,
  safeImportAttemptHistory,
  safeImportJobError,
  safeImportJobUrl,
  type ImportJobDbRecord,
  type ImportJobSummary,
} from "@/lib/store-import-job-policy";

export type ImportJobTicket = {
  claimed: boolean;
  attemptNumber: number;
  state: string;
  draftId: string | null;
  retryAfter: string | null;
};

export function importJobLedgerEnabled(): boolean {
  return process.env["ILWIR_IMPORT_JOB_LEDGER_ENABLED"] === "1";
}

export function importJobAutoRetryEnabled(): boolean {
  return importJobLedgerEnabled() && process.env["ILWIR_IMPORT_JOB_AUTO_RETRY_ENABLED"] === "1";
}

export async function fingerprintImportSource(value: string): Promise<string> {
  // Web Crypto only: node:crypto is unavailable in the browser bundle and workerd.
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

export async function beginImportJob(args: {
  requestId: string;
  userId: string;
  sourceKind: "url" | "structured_json";
  sourceUrl?: string | null;
  fingerprint?: string;
  preferredExtractor?: string | null;
  authorizeDraft?: boolean;
}): Promise<ImportJobTicket> {
  const safeUrl = args.sourceKind === "url" && args.sourceUrl
    ? safeImportJobUrl(args.sourceUrl) : null;
  if (args.sourceKind === "url" && !safeUrl) throw new Error("IMPORT_JOB_SOURCE_REQUIRED");
  const source = safeUrl ? new URL(safeUrl) : null;
  const digest = args.fingerprint ?? await fingerprintImportSource(safeUrl ?? "");
  const { data, error } = await supabaseAdmin.rpc("spec037_claim_import_job" as never, {
    _request_id: args.requestId,
    _actor_id: args.userId,
    _source_kind: args.sourceKind,
    _source_url: safeUrl,
    _source_host: source?.hostname ?? null,
    _source_provider: safeUrl ? detectSourceProvider(safeUrl) : "structured_json",
    _extractor: args.preferredExtractor ?? null,
    _source_fingerprint: digest,
    _authorize_draft: args.authorizeDraft === true,
  } as never);
  if (error) throw new Error("IMPORT_JOB_CLAIM_FAILED: " + (error.code ?? "database unavailable"));
  const row: any = Array.isArray(data) ? data[0] : data;
  if (!row || typeof row.claimed !== "boolean") throw new Error("IMPORT_JOB_CLAIM_UNCONFIRMED");
  return {
    claimed: row.claimed,
    attemptNumber: row.attempt_number,
    state: row.job_state,
    draftId: row.existing_draft_id ?? null,
    retryAfter: row.retry_after ?? null,
  };
}

export async function finishImportJob(args: {
  requestId: string;
  userId: string;
  attemptNumber: number;
  outcome: "completed" | "preview_ready" | "failed";
  draftId?: string | null;
  attempts?: readonly ImportAttempt[];
  error?: unknown;
}): Promise<string> {
  const reason = args.outcome === "failed" ? safeImportJobError(args.error) : null;
  const attempts = safeImportAttemptHistory(args.attempts ?? []);
  const { data, error } = await supabaseAdmin.rpc("spec037_finish_import_job" as never, {
    _request_id: args.requestId,
    _actor_id: args.userId,
    _attempt_number: args.attemptNumber,
    _outcome: args.outcome,
    _draft_id: args.draftId ?? null,
    _details: attempts,
    _error_code: reason?.code ?? null,
    _error_stage: reason?.stage ?? null,
    _error_summary: reason?.summary ?? null,
  } as never);
  if (error) throw new Error("IMPORT_JOB_RECEIPT_UNCONFIRMED: " + (error.code ?? "database unavailable"));
  if (typeof data !== "string") throw new Error("IMPORT_JOB_RECEIPT_UNCONFIRMED");
  return data;
}

/** Ensure a URL import was actually previewed by the same authorized actor. */
export async function assertImportPreviewReady(
  requestId: string, userId: string, sourceUrl: string,
): Promise<void> {
  const safeUrl = safeImportJobUrl(sourceUrl);
  const { data, error } = await supabaseAdmin.from("store_import_jobs" as never)
    .select("actor_id,source_kind,source_url,source_fingerprint,state")
    .eq("request_id" as never, requestId).maybeSingle();
  if (error || !data) throw new Error("IMPORT_JOB_PREVIEW_NOT_VERIFIED");
  const row: any = data;
  if (row.actor_id !== userId || row.source_kind !== "url" ||
      row.source_url !== safeUrl ||
      row.source_fingerprint !== await fingerprintImportSource(safeUrl)) {
    throw new Error("IMPORT_JOB_REQUEST_CONFLICT");
  }
  if (row.state !== "preview_ready" && row.state !== "completed") {
    throw new Error("IMPORT_JOB_PREVIEW_NOT_READY");
  }
}

/** Staff-confirmed URL preview may convert to a private draft; preview alone cannot. */
export async function authorizeImportPreviewDraft(
  requestId: string, userId: string, sourceUrl: string,
): Promise<void> {
  const safeUrl = safeImportJobUrl(sourceUrl);
  const { data, error } = await supabaseAdmin.rpc("spec037_authorize_import_job_draft" as never, {
    _request_id: requestId, _actor_id: userId,
    _source_fingerprint: await fingerprintImportSource(safeUrl),
  } as never);
  if (error || data !== true) throw new Error("IMPORT_JOB_DRAFT_AUTHORIZATION_FAILED");
}

/** Mark a preview-ready request complete after an operator confirms/saves its private draft. */
export async function completePreviewImportJob(
  requestId: string, userId: string, sourceUrl: string, draftId: string,
): Promise<void> {
  const safeUrl = safeImportJobUrl(sourceUrl);
  const { data, error } = await supabaseAdmin.from("store_import_jobs" as never)
    .select("actor_id,source_kind,source_url,source_fingerprint,state,attempt_count,draft_id")
    .eq("request_id" as never, requestId).maybeSingle();
  if (error || !data) throw new Error("IMPORT_JOB_PREVIEW_NOT_VERIFIED");
  const row: any = data;
  if (row.actor_id !== userId || row.source_kind !== "url" ||
      row.source_url !== safeUrl ||
      row.source_fingerprint !== await fingerprintImportSource(safeUrl)) {
    throw new Error("IMPORT_JOB_REQUEST_CONFLICT");
  }
  if (row.state === "completed" && row.draft_id === draftId) return;
  if (row.state !== "preview_ready") throw new Error("IMPORT_JOB_PREVIEW_NOT_READY");
  await finishImportJob({
    requestId, userId, attemptNumber: row.attempt_count,
    outcome: "completed", draftId,
    attempts: [{ stage: "normalize", status: "success", detail: "Private draft confirmed against reviewed source." }],
  });
}

/** Staff-only caller must authorize first; this projection excludes private URLs. */
export async function listImportJobsForStaff(limit = 25): Promise<ImportJobSummary[]> {
  const { data, error } = await supabaseAdmin.from("store_import_jobs" as never)
    .select("request_id,actor_id,source_kind,source_host,source_provider,extractor,state,attempt_count,max_attempts,next_retry_at,last_error_code,last_error_stage,last_error_summary,draft_id,attempts,created_at,updated_at")
    .order("created_at" as never, { ascending: false }).limit(Math.min(50, Math.max(1, limit)));
  if (error) throw new Error("IMPORT_JOBS_HISTORY_UNAVAILABLE");
  return projectImportJobs((data ?? []) as unknown as ImportJobDbRecord[]);
}

/** Internal processor only; queries bounded due jobs and no raw URL reaches clients. */
export async function listDueImportJobs(limit = 3): Promise<Array<{
  requestId: string; actorId: string; sourceUrl: string; preferredExtractor: string | null;
}>> {
  if (!importJobAutoRetryEnabled()) return [];
  const { data, error } = await supabaseAdmin.from("store_import_jobs" as never)
    .select("request_id,actor_id,source_url,extractor,state")
    .eq("source_kind" as never, "url")
    .eq("draft_authorized" as never, true)
    .eq("state" as never, "retry_wait")
    .lte("next_retry_at" as never, new Date().toISOString())
    .order("next_retry_at" as never, { ascending: true })
    .limit(Math.min(3, Math.max(1, limit)));
  if (error) throw new Error("IMPORT_JOB_RETRIES_QUERY_FAILED");
  return (data ?? []).filter((item: any) => typeof item.source_url === "string").map((item: any) => ({
    requestId: item.request_id,
    actorId: item.actor_id,
    sourceUrl: item.source_url,
    preferredExtractor: item.extractor,
  }));
}
