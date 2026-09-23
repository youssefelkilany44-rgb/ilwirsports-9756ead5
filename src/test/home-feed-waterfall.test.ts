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
const SRC = readFileSync(
  join(process.cwd(), "src/lib/home.functions.ts"),
  "utf8",
);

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
    const route = readFileSync(
      join(process.cwd(), "src/routes/_tabs.index.tsx"),
      "utf8",
    );
    expect(route).toContain("7000");
  });

  it("exactly one request per follow-up (no duplicate query keys)", () => {
    expect(SRC.split('.from("store_public_product_images")').length - 1).toBe(1);
    expect(SRC.split('.from("session_participants")').length - 1).toBe(1);
    expect(
      SRC.split('.from("profiles")').length - 1,
    ).toBeGreaterThanOrEqual(1); // viewer profile + host profiles share the builder
  });
});
