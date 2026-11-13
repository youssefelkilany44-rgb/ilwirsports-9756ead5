import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { publicClubCopy } from "@/lib/public-club-copy";

const read = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8");

describe("Spec036 R72 — public sports hubs are not invitation-only chapters", () => {
  it("describes an open directory hub as an open joinable player community", () => {
    const copy = publicClubCopy({ listing_kind: "directory", join_policy: "open", is_recruiting: true });
    expect(copy.isHub).toBe(true);
    expect(copy.eyebrow).toBe("Public community hub");
    expect(copy.action).toBe("Join public hub");
    expect(copy.description).toMatch(/open community meeting hub/i);
    expect(copy.description).not.toMatch(/private|founder-led|invitation/i);
  });
  it("does not invite guests into a closed hub", () => {
    expect(publicClubCopy({ listing_kind: "directory", join_policy: "closed" }).action).toBe("Explore club");
    expect(publicClubCopy({ listing_kind: "directory", is_recruiting: false }).action).toBe("Explore club");
  });
  it("respects request-only and open community chapters", () => {
    expect(publicClubCopy({ listing_kind: "community", join_policy: "request" }).action).toBe("Request to join");
    expect(publicClubCopy({ listing_kind: "community", join_policy: "open" }).action).toBe("Join club");
    expect(publicClubCopy({ listing_kind: "community", join_policy: "closed" }).description).toMatch(/not currently accepting/);
  });
  it("uses the same actual mode in both public page calls to action", () => {
    const publicPage = read("../components/seo/PublicClubPage.tsx");
    expect(publicPage).toContain("publicClubCopy(club)");
    expect(publicPage.match(/\{access\.action\}/g)?.length).toBe(2);
    expect(publicPage).not.toContain("Private chapter. Founder-led");
    expect(publicPage).toContain("params={{ clubId: club.slug }}");
    const loader = read("../lib/seo-public.functions.ts");
    expect(loader).toContain("is_recruiting,join_policy,created_at,listing_kind,verified");
    expect(publicPage).toContain("listing_kind?: string | null");
  });
});
