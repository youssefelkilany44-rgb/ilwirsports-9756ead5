import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

/**
 * Guards for the club-page defects found by measuring the live DOM in a signed-in
 * session (Phase D annotations). These are source-level contracts, not runtime
 * proofs — each one pins the specific construct that produced a defect, so the
 * defect cannot be reintroduced silently.
 */
const src = (p: string) => readFileSync(resolve(__dirname, "..", p), "utf8");

describe("club page UI contract", () => {
  it("keeps club identity readable beside the mobile action row", () => {
    const header = src("components/clubs/detail/ClubHeader.tsx");
    // The fixed-width member CTA must not consume the identity column on a
    // narrow viewport and force the club name into one-character lines.
    expect(header).toContain('className="flex flex-col gap-4 sm:flex-row sm:items-end sm:gap-3"');
    expect(header).toContain('className="flex min-w-0 flex-1 items-end gap-3"');
    expect(header).toContain('className="flex shrink-0 justify-end sm:pb-1"');
  });

  it("keeps the hero back control safe, visible, and out of the artwork collision zone", () => {
    const header = src("components/clubs/detail/ClubHeader.tsx");
    expect(header).toContain("absolute start-4 top-[max(env(safe-area-inset-top),1rem)]");
    expect(header).toContain("bg-black/45 text-pearl ring-1 ring-white/15");
    // The shared BackButton remains a 44px control; this contract only owns
    // placement/contrast for the banner context.
    expect(header).toContain('className={bannerBackClass}');
  });

  it("handles a missing club record before reading club metadata", () => {
    const route = src("routes/clubs.$clubId.tsx");
    // Server responses can contain a truthy envelope without a club row (for
    // example after an unauthenticated or missing-record request).
    expect(route).toContain("if (!data?.club)");
    expect(route).toContain("const c: any = data.club");
  });

  it("mounts the Competitions component once on its own tab (D02)", () => {
    const route = src("routes/clubs.$clubId.tsx");
    // Control: the tab must still exist, or this guard is vacuous.
    expect(route).toContain('tab === "Competitions"');

    // renderSection(slot, "leagues") and renderSection(slot, "tournaments") both
    // fall through the same switch case, so calling both mounted the whole
    // component twice: two "Run tournament" and two "Launch league" actions.
    expect(route).not.toContain('renderSection(slot, "tournaments")');
    expect(route).not.toContain('renderSection(slot, "leagues")');
  });

  it("deduplicates shared section renderers on Overview (D02 follow-on)", () => {
    const route = src("routes/clubs.$clubId.tsx");
    // Leagues and tournaments share one Competitions renderer. The Overview
    // dashboard must map the de-duplicated slots, or the entire block appears twice.
    expect(route).toContain("const renderedSectionKeys = new Set<string>()");
    expect(route).toContain("const renderableSlots = slots.filter");
    expect(route).toContain("ClubActionTiersView");
    expect(route).toContain("actionTiers={actionTiers}");
    expect(route).not.toContain("{slots.map((slot) => renderSection(slot))}");
  });

  it("passes both real section states to Competitions (D02 follow-on)", () => {
    const route = src("routes/clubs.$clubId.tsx");
    // Deriving state from the triggering slot reported "ready" for the other half,
    // which paints a failed section as an empty one.
    expect(route).toContain("tournamentsState={(sections.tournaments ?? \"ready\") as SectionState}");
    expect(route).toContain("leaguesState={(sections.leagues ?? \"ready\") as SectionState}");
  });

  it("gives the section switcher real tab semantics and keyboard support (D03)", () => {
    const route = src("routes/clubs.$clubId.tsx");
    expect(route).toContain('role="tablist"');
    expect(route).toContain('role="tab"');
    expect(route).toContain('role="tabpanel"');
    expect(route).toContain("aria-selected={tab === t}");
    expect(route).toContain("aria-controls={`club-tabpanel-${t}`}");
    // Roving tabindex + arrow keys, per the WAI-ARIA tabs pattern.
    expect(route).toContain("tabIndex={tab === t ? 0 : -1}");
    expect(route).toContain("ArrowRight");
    expect(route).toContain("ArrowLeft");
    // aria-pressed is for toggle buttons and must not come back here.
    expect(route).not.toContain("aria-pressed={tab === t}");
  });

  it("keeps club section headings at h2, directly under the page h1 (D01)", () => {
    for (const f of ["components/clubs/detail/SectionStateView.tsx",
                     "components/clubs/detail/Competitions.tsx"]) {
      expect(src(f), `${f} must not reintroduce h3 section titles`).not.toContain("<h3");
    }
  });

  it("renders a sport cover image element with allowlist and onError fallback (D06 / T169)", async () => {
    const page = src("components/seo/PublicClubPage.tsx");
    // Must contain an <img> tag fallback rather than a purely empty gradient div
    expect(page).toContain("og/cards/");
    expect(page).toMatch(/<img[^>]*cover/);
    expect(page).toContain("onError");
    expect(page).toContain("KNOWN_SPORT_CARDS");

    // Dynamic import to test fallback function
    const { getSportCardSrc } = await import("@/components/seo/PublicClubPage");
    expect(getSportCardSrc("football")).toBe("/og/cards/football.png");
    expect(getSportCardSrc("padel")).toBe("/og/cards/padel.png");
    // Control: missing/unknown sports MUST fall back to default.png rather than 404
    expect(getSportCardSrc("curling")).toBe("/og/cards/default.png");
    expect(getSportCardSrc("lacrosse")).toBe("/og/cards/default.png");
    expect(getSportCardSrc(null)).toBe("/og/cards/default.png");
    expect(getSportCardSrc("")).toBe("/og/cards/default.png");
  }, 15000);

  it("avoids duplicate 'Explore the network' h2 on public club page (D08)", () => {
    const page = src("components/seo/PublicClubPage.tsx");
    // Root footer already renders <h2>Explore the network</h2>.
    // PublicClubPage's internal graph must use 'Connected on ILWIR'
    expect(page).not.toContain('title="Explore the network"');
    expect(page).toContain('title="Connected on ILWIR"');
  });
});

describe("club wizard media contract", () => {
  it("uses real file inputs, not a URL prompt (D09)", () => {
    const wizard = src("components/clubs/club-wizard-steps.tsx");
    expect(wizard).toContain("MediaUploader");
    expect(wizard).toContain('bucket="club-media"');
    // The founder must never be asked to paste an image URL into a browser dialog.
    expect(wizard).not.toMatch(/window\.prompt/);
    // Remove must be offered once an image exists, or there is no way back out.
    expect(wizard).toContain('clearImage("logo_url")');
    expect(wizard).toContain('clearImage("banner_url")');
  });

  it("previews the canonical public club URL, not an unowned domain", () => {
    const wizard = src("components/clubs/club-wizard-steps.tsx");
    expect(wizard).toContain("publicClubUrl");
    // ilwir.com is not ILWIR's domain, and /clubs/ is the in-app path, not the
    // public one that sitemap-clubs.xml publishes.
    expect(wizard).not.toContain("ilwir.com");
    const canonical = src("lib/club-canonical.ts");
    expect(canonical).toContain('return `/club/${slug}`');
    expect(canonical).toContain('PUBLIC_ORIGIN = "ilwirsports.app"');
  });
});

describe("club-media draft upload path", () => {
  it("puts the uploader's user id in the FIRST path segment", () => {
    const wizard = src("components/clubs/club-wizard-steps.tsx");
    // The pre-existing "club-media admin upload" policy evaluates
    //   is_club_admin(((storage.foldername(name))[1])::uuid, auth.uid())
    // A non-uuid first folder makes that cast raise 22P02, which fails the whole
    // insert rather than falling through to the draft policy. The first attempt
    // at this feature used `club-drafts/<slug>/...` and would have failed for
    // every user on every upload.
    expect(wizard).toContain("`${uid}/club-drafts/");
    expect(wizard).not.toContain("return `club-drafts/");
  });

  it("ships the policy that actually permits a pre-club draft upload", () => {
    const policy = readFileSync(
      resolve(__dirname, "../../supabase/migrations/20260904040000_club_media_draft_uploads.sql"),
      "utf8",
    );
    expect(policy).toContain("(storage.foldername(name))[1] = auth.uid()::text");
    // Scoped to the caller's own prefix only — never a blanket bucket write.
    expect(policy).not.toMatch(/WITH CHECK \(\s*bucket_id = 'club-media'\s*\)/);
  });
});
