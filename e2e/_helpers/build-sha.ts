/**
 * Reading the deployed build SHA — and refusing to invent one.
 *
 * Every lane that claims "verified against production" is required to name the
 * SHA it measured. Seven e2e specs read `/version.json` and did:
 *
 *     const sha = (json.build ?? "UNKNOWN").slice(0, 9);
 *
 * `"UNKNOWN"` is a non-empty string, so every truthiness guard downstream
 * accepted it. `admin-store-routes-sweep.spec.ts` even threw an error whose text
 * said "refusing to stamp rows with UNKNOWN" — while returning `"unknown"`.
 *
 * On 2026-10-29 production served `build: "unknown"`: Lovable's build has no git
 * metadata, and `scripts/bump-version.mjs` gives `timestamp` and `branch` a
 * fallback to the previously committed file but gives `sha` none. So the
 * document looked populated while carrying no commit at all, and every run
 * stamped its evidence with a value that proves nothing.
 *
 * A SHA is a SHA or it is an error. There is no third state, because the third
 * state is how "verified" becomes a lie.
 */

/** A commit id as git writes it: 7-40 lowercase hex characters. */
const SHA = /^[a-f0-9]{7,40}$/;

export class UnverifiableBuildError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "UnverifiableBuildError";
  }
}

/**
 * Returns the deployed commit, or throws `UnverifiableBuildError`.
 *
 * Never returns a placeholder. A caller that cannot get a SHA must stop, because
 * anything it records afterwards cannot be attributed to a build.
 */
export async function readBuildSha(
  base: string,
  { timeoutMs = 15_000, full = false }: { timeoutMs?: number; full?: boolean } = {},
): Promise<string> {
  const root = base.replace(/\/$/, "");
  let res: Response;
  try {
    res = await fetch(`${root}/version.json`, {
      signal: AbortSignal.timeout(timeoutMs),
      cache: "no-store",
    });
  } catch (e) {
    throw new UnverifiableBuildError(
      `UNREACHABLE: ${(e as Error).message} — network/CDN outage, NOT an auth failure. Do not classify anything in this state.`,
    );
  }
  if (!res.ok) {
    throw new UnverifiableBuildError(
      `UNREACHABLE: ${root}/version.json answered HTTP ${res.status} — network/CDN fault, NOT an auth failure. Do not classify anything in this state.`,
    );
  }

  let json: { build?: unknown };
  try {
    json = (await res.json()) as { build?: unknown };
  } catch {
    throw new UnverifiableBuildError(
      `UNREACHABLE: ${root}/version.json answered 200 but was not JSON — a proxy or error page is serving this path.`,
    );
  }

  const raw = typeof json.build === "string" ? json.build.trim() : "";
  if (!SHA.test(raw)) {
    // Name what was actually found, so the failure is diagnosable rather than a
    // generic "missing build".
    throw new UnverifiableBuildError(
      `UNVERIFIABLE: ${root}/version.json reports build="${raw || "<absent>"}", which is not a commit id. ` +
        `The deployed build carries no git metadata, so nothing measured against it can be attributed to a commit. ` +
        `Fix the build stamp before trusting any result from this origin.`,
    );
  }
  return full ? raw : raw.slice(0, 9);
}

/** True when a value looks like a commit id. Exported for assertions. */
export function isCommitSha(value: unknown): value is string {
  return typeof value === "string" && SHA.test(value.trim());
}
