/**
 * Pure helpers shared by the `/api/public/seo-dispatch` server route, the
 * `scripts/dispatch-seo-workflow.mjs` CLI, the admin diagnostics page, and
 * the Vitest suite. Keeping them isolated lets the test runner import them
 * without booting the TanStack server runtime.
 */

/** Resolve the GitHub repo from either `GITHUB_REPOSITORY` or `GITHUB_REPO`. */
export function resolveRepo(env: NodeJS.ProcessEnv = process.env): string | null {
  const raw = env.GITHUB_REPOSITORY || env.GITHUB_REPO || "";
  return /^[^/\s]+\/[^/\s]+$/.test(raw) ? raw : null;
}

/** Reject empty or too-short shared dispatch keys. */
export function validateDispatchKey(key: string | undefined | null): {
  ok: boolean;
  reason?: string;
} {
  if (!key) return { ok: false, reason: "SEO_DISPATCH_KEY is not configured" };
  if (key.length < 16)
    return { ok: false, reason: "SEO_DISPATCH_KEY must be at least 16 characters" };
  return { ok: true };
}

/** Status codes that warrant a retry under exponential backoff. */
export function isTransient(status: number): boolean {
  return status === 429 || (status >= 500 && status <= 599);
}

/** 500ms → 1s → 2s → 4s schedule used for GitHub API retries. */
export function backoffMs(attempt: number, baseMs = 500): number {
  return baseMs * 2 ** (attempt - 1);
}

/** Retry an HTTP-returning function on transient failures. */
export async function withRetry<T extends { res: Response }>(
  fn: () => Promise<T>,
  { attempts = 4, baseMs = 500, sleep = (ms: number) => new Promise((r) => setTimeout(r, ms)) } = {},
): Promise<T & { attempt: number }> {
  let last!: T;
  for (let attempt = 1; attempt <= attempts; attempt++) {
    last = await fn();
    if (!isTransient(last.res.status)) return { ...last, attempt };
    if (attempt < attempts) await sleep(backoffMs(attempt, baseMs));
  }
  return { ...last, attempt: attempts };
}
