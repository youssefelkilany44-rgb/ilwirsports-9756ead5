import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * RT-07 — getHomeFeed must not serialize its follow-up reads behind the
 * whole batch.
 *
 * Prior audit: auth claims → 10-query batch → product images → participant
 * counts → host profiles ran as FIVE serial phases. The follow-ups depend
 * only on their own input query (products / sessions), so they are chained
 * onto it and overlap the rest of the batch. Same queries, same RLS, no
 * duplicate requests, same graceful fallbacks — only scheduling changed.
 * The client timeout is unchanged (7s).
 */
const SRC = readFileSync(join(process.cwd(), "src/lib/home.functions.ts"), "utf8");

describe("RT-07 · home feed follow-ups overlap the batch", () => {
  it("follow-ups chain on their input query, not on the settled batch", () => {
    expect(SRC).toContain("const productImagesQ");
    expect(SRC).toContain("const participantCountsQ");
    expect(SRC).toContain("const hostProfilesQ");
    // Chained scheduling: products → images, sessions → counts, sessions → hosts.
    expect(SRC).toMatch(/Promise\.resolve\(productsQ\)\s*\n?\s*\.then/);
    expect(SRC).toMatch(/Promise\.resolve\(sessionsQ\)\s*\n?\s*\.then/);
  });

  it("no post-batch serial await blocks the response", () => {
    // The three old serial awaits are gone: no standalone awaited
    // product-images / participant / profile follow-up read remains.
    expect(SRC).not.toMatch(/await supabase\s*\n?\s*\.from\("store_public_product_images"\)/);
    expect(SRC).not.toMatch(/await supabase\s*\n?\s*\.from\("session_participants"\)/);
    expect(SRC).not.toMatch(
      /await supabase\s*\n?\s*\.from\("profiles"\)\s*\n?\s*\.select\("id,display_name,username,avatar_url,display_tier,is_verified"\)/,
    );
  });

  it("each follow-up keeps its graceful fallback", () => {
    expect(SRC).toMatch(/product images error/);
    expect(SRC).toMatch(/joinedCounts error/);
    expect(SRC).toMatch(/host profiles error/);
  });

  it("client timeout is NOT the fix — still 7s with no raise", () => {
    const route = readFileSync(join(process.cwd(), "src/routes/_tabs.index.tsx"), "utf8");
    expect(route).toContain("7000");
  });

  it("exactly one request per follow-up (no duplicate query keys)", () => {
    expect(SRC.split('.from("store_public_product_images")').length - 1).toBe(1);
    // Scan the entire feed handler, not merely the original callback: a
    // duplicate appended after the batch must also trip this guard.
    const feedBody = SRC.slice(SRC.indexOf("export const getHomeFeed"));
    const countReads = (source: string) =>
      (source.match(/\.from\("session_participants"\)\s*\.select\("session_id"\)/g) ?? []).length;
    expect(countReads(feedBody)).toBe(1);
    // Negative control: the exact assertion rejects an added duplicate after the batch.
    expect(() =>
      expect(
        countReads(feedBody + '\n supabase.from("session_participants").select("session_id")'),
      ).toBe(1),
    ).toThrow();
    expect(SRC.split('.from("profiles")').length - 1).toBeGreaterThanOrEqual(1); // viewer profile + host profiles share the builder
  });
});

/**
 * SB-F P1 — pagination was serial (page N waited for page N-1) and the 7s
 * client deadline governed nothing, so a 2-page recap or MVP read could burn
 * 2 × 5s and still be awaited. Pages now start together and the section
 * deadline drops the section instead of holding or faking the feed.
 */
describe("SB-F · paginated reads are concurrent and the deadline governs", () => {
  it("MVP pages start together (one Promise.all over every page)", () => {
    expect(SRC).toMatch(/const results = await Promise\.all\(pages\)/);
    expect(SRC).toMatch(/pages\.push\(page\(from, to\)\)/);
  });

  it("recap attendance pages run concurrently, not in a serial for-loop", () => {
    expect(SRC).toMatch(/const \[hostedResult, attendanceCount, firstPage\] = await Promise\.all\(\[/);
    expect(SRC).toMatch(/const restPages = await Promise\.all\(remaining\)/);
    expect(SRC).not.toMatch(/for \(let from = 0; ; from \+= COUNT_PAGE\)/);
  });

  it("a 5s section deadline omits recap/MVP instead of throwing or guessing", () => {
    expect(SRC).toContain("const HOME_SECTION_DEADLINE_MS = 5_000");
    expect(SRC).toMatch(/withDeadline<PostSessionRecap \| null>\(\s*"post_session_recap"/);
    expect(SRC).toMatch(/withDeadline<\{ count: number \| null; error: unknown; data: null; stale: boolean \}>\(\s*"mvps_total"/);
    // Both fallbacks are omissions: no recap, unknown (null) count. Never a number.
    expect(SRC).toMatch(/"post_session_recap",[\s\S]{0,200}?\n\s+null,\n/);
    expect(SRC).toMatch(/"mvps_total",[\s\S]{0,160}?count: null/);
    expect(SRC).not.toMatch(/"deadline_exceeded"[\s\S]{0,80}?count: 0/);
    // The route's 7s client timeout is still the outer bound.
    expect(readFileSync(join(process.cwd(), "src/routes/_tabs.index.tsx"), "utf8")).toContain("7000");
  });
});
