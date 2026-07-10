/**
 * Regression: raw `<img src={...avatar_url}>` renders must not creep back into
 * player, session, admin, or notification surfaces. All player avatars must
 * flow through `<PlayerAvatar/>` so:
 *
 *   1. Layout invariants (aspect-square, rounded-full, object-cover/center)
 *      stay consistent across the app.
 *   2. Membership tier can be wired into the gold (`elite`) / emerald (`pro`)
 *      ring via the shared `tier` prop.
 *   3. Cache-busting, SmartImage resizing, and click-to-open Player sheet
 *      behavior are honored everywhere.
 *
 * ── Allowlist rules ──────────────────────────────────────────────────
 * A file may appear in KNOWN_EXCEPTIONS only if it renders `avatar_url`
 * for one of the following legitimate reasons — every entry MUST include
 * the reason inline as a comment:
 *
 *   a) Test fixture that intentionally constructs a raw <img> to assert
 *      caching / rendering (not a real user surface).
 *   b) Non-player asset that happens to reuse the `avatar_url` column
 *      (club crest, team crest, brand logo). Ring rendering does not
 *      apply — these are not player identities.
 *   c) Owner's own-avatar edit tile (big square preview with a crop
 *      overlay). PlayerAvatar's round crop is inappropriate here.
 *   d) shadcn <AvatarImage/> inside a shadcn <Avatar/> shell that
 *      already enforces layout via component variants.
 *   e) Non-DOM string usage (map marker HTML injected into Leaflet,
 *      SVG/canvas composition) where PlayerAvatar's React tree cannot
 *      be reused.
 *
 * New raw `avatar_url` usage OUTSIDE this allowlist fails CI. When in
 * doubt, migrate the surface to `<PlayerAvatar tier={...}/>` and pass
 * membership tier so the premium ring renders correctly.
 */
import { describe, it, expect } from "vitest";
import { execSync } from "node:child_process";

const KNOWN_EXCEPTIONS = [
  "src/test/profile-cache-and-rendering.test.tsx", // (a) test fixture
  "src/routes/u.$handle.tsx",                       // (b) club crest (c.avatar_url)
  "src/components/identity/PlayerQuickSheet.tsx",   // (b) club crest (c.avatar_url)
  "src/routes/_tabs.profile.tsx",                   // (c) owner's big square avatar
  "src/routes/settings.account.tsx",                // (d) shadcn AvatarImage
  "src/routes/sessions.map.tsx",                    // (e) Leaflet marker HTML string
  "src/components/sessions/SessionWrapupCard.tsx",  // (e) stylized wrap-up composition
  "src/routes/admin.index.tsx",                     // (d) shadcn Avatar chip
  "src/test/avatar-url-audit.test.ts",              // this audit script
  "src/test/player-avatar-rings.test.tsx",          // ring snapshot suite
];

describe("Raw avatar_url render audit", () => {
  it("no new raw <img src={...avatar_url}> renders outside the allowlist", () => {
    let output = "";
    try {
      output = execSync(
        `rg -l --no-messages "<img[^>]*avatar_url|src=\\{[^}]*\\.avatar_url" src -g '*.tsx' -g '*.ts' || true`,
        { encoding: "utf8" },
      );
    } catch {
      output = "";
    }
    const offenders = output
      .split("\n")
      .map((l) => l.trim())
      .filter(Boolean)
      .filter((f) => !KNOWN_EXCEPTIONS.includes(f));
    expect(
      offenders,
      `Convert these to <PlayerAvatar tier={...}/> or add to KNOWN_EXCEPTIONS with a documented reason:\n${offenders.join("\n")}`,
    ).toEqual([]);
  });
});
