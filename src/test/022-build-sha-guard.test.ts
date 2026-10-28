import { afterEach, describe, expect, it, vi } from "vitest";
import { UnverifiableBuildError, isCommitSha, readBuildSha } from "../../e2e/_helpers/build-sha";

/**
 * T243 / S-Y11 — every "live" claim must name the SHA it measured.
 *
 * On 2026-10-29 production served `build: "unknown"`: Lovable's build has no git
 * metadata, and `scripts/bump-version.mjs` gives `timestamp` and `branch` a
 * fallback to the committed file but gives `sha` none. Seven e2e specs read that
 * field and wrote `?? "UNKNOWN"`, so a placeholder flowed into evidence as if it
 * were a commit.
 *
 * These tests pin the rule that replaces it: a SHA is a SHA, or it is an error.
 */
const SHA = "29c8f3b0e342f1c78176f9489e50962fe2f112ca";

function respond(body: unknown, status = 200) {
  // A Response body can only be read once, so each call must mint a new one —
  // otherwise a second assertion in the same test sees an empty stream and the
  // failure looks like "not JSON" instead of the thing under test.
  return vi.fn().mockImplementation(() =>
    Promise.resolve(
      new Response(typeof body === "string" ? body : JSON.stringify(body), {
        status,
        headers: { "content-type": "application/json" },
      }),
    ),
  );
}

afterEach(() => vi.unstubAllGlobals());

describe("022 T243 — a build SHA is never invented", () => {
  it("returns the nine-character prefix of a real commit", async () => {
    vi.stubGlobal("fetch", respond({ build: SHA }));
    await expect(readBuildSha("https://ilwirsports.app")).resolves.toBe("29c8f3b0e");
  });

  it("returns the full id when asked", async () => {
    vi.stubGlobal("fetch", respond({ build: SHA }));
    await expect(readBuildSha("https://ilwirsports.app", { full: true })).resolves.toBe(SHA);
  });

  // NEGATIVE CONTROL — this is the exact production state on 2026-10-29.
  // If this ever resolves, a placeholder is flowing into evidence again.
  it('rejects build="unknown" instead of returning it', async () => {
    vi.stubGlobal("fetch", respond({ build: "unknown" }));
    await expect(readBuildSha("https://ilwirsports.app")).rejects.toThrow(UnverifiableBuildError);
    await expect(readBuildSha("https://ilwirsports.app")).rejects.toThrow(/UNVERIFIABLE/);
  });

  it('rejects build="UNKNOWN" in any case', async () => {
    vi.stubGlobal("fetch", respond({ build: "UNKNOWN" }));
    await expect(readBuildSha("https://ilwirsports.app")).rejects.toThrow(/UNVERIFIABLE/);
  });

  it("rejects an absent build field", async () => {
    vi.stubGlobal("fetch", respond({ timestamp: 1, branch: "main" }));
    await expect(readBuildSha("https://ilwirsports.app")).rejects.toThrow(/<absent>/);
  });

  it("rejects a value that is not hex, such as a branch name", async () => {
    vi.stubGlobal("fetch", respond({ build: "edit/edt-898ab1e7-14bb-4109-b7c5" }));
    await expect(readBuildSha("https://ilwirsports.app")).rejects.toThrow(/not a commit id/);
  });

  it("rejects a short or overlong value", async () => {
    vi.stubGlobal("fetch", respond({ build: "abc123" }));
    await expect(readBuildSha("https://x")).rejects.toThrow(/not a commit id/);
    vi.stubGlobal("fetch", respond({ build: SHA + "0" }));
    await expect(readBuildSha("https://x")).rejects.toThrow(/not a commit id/);
  });

  it("names an HTTP failure as unreachable, not as an auth failure", async () => {
    vi.stubGlobal("fetch", respond({}, 503));
    await expect(readBuildSha("https://x")).rejects.toThrow(/UNREACHABLE: .*503/);
  });

  it("names a network failure as unreachable", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("getaddrinfo ENOTFOUND")));
    await expect(readBuildSha("https://x")).rejects.toThrow(/UNREACHABLE: getaddrinfo/);
  });

  it("rejects a 200 that is not JSON, because a proxy page is serving the path", async () => {
    vi.stubGlobal("fetch", respond("<html>not json</html>"));
    await expect(readBuildSha("https://x")).rejects.toThrow(/not JSON/);
  });

  it("tolerates surrounding whitespace on a real SHA", async () => {
    vi.stubGlobal("fetch", respond({ build: `  ${SHA}\n` }));
    await expect(readBuildSha("https://x")).resolves.toBe("29c8f3b0e");
  });

  it("isCommitSha agrees with the reader", () => {
    expect(isCommitSha(SHA)).toBe(true);
    expect(isCommitSha("29c8f3b")).toBe(true);
    expect(isCommitSha("unknown")).toBe(false);
    expect(isCommitSha("")).toBe(false);
    expect(isCommitSha(null)).toBe(false);
    expect(isCommitSha(undefined)).toBe(false);
  });
});
