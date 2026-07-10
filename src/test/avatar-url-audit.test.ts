/**
 * Regression: raw `<img src={...avatar_url}>` renders should not creep back
 * into player/session/admin/notification surfaces. Any new occurrence must
 * be converted to <PlayerAvatar/> or added to KNOWN_EXCEPTIONS with a
 * documented reason.
 *
 * Exceptions are for:
 *  - Test fixtures that intentionally render a raw <img>
 *  - Club/team crests (not player avatars)
 *  - The user's own edit-avatar big square tile
 *  - shadcn <AvatarImage/> which already enforces layout
 */
import { describe, it, expect } from "vitest";
import { execSync } from "node:child_process";

const KNOWN_EXCEPTIONS = [
  "src/test/profile-cache-and-rendering.test.tsx", // test fixture
  "src/routes/u.$handle.tsx",                       // club crest (c.avatar_url)
  "src/components/identity/PlayerQuickSheet.tsx",   // club crest (c.avatar_url)
  "src/routes/_tabs.profile.tsx",                   // user's own big square avatar
  "src/routes/settings.account.tsx",                // shadcn AvatarImage
  "src/routes/sessions.map.tsx",                    // map marker DOM
  "src/components/sessions/SessionWrapupCard.tsx",  // stylized wrap-up composition
  "src/routes/admin.index.tsx",                     // admin dashboard chip
  "src/test/avatar-url-audit.test.ts",              // this audit script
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
      `Convert these to <PlayerAvatar/> or add to KNOWN_EXCEPTIONS with a reason:\n${offenders.join("\n")}`,
    ).toEqual([]);
  });
});
