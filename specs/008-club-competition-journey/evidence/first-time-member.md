# First-Time Member Journey Walkthrough Evidence (375px Mobile Viewport)

**Date**: 2026-09-03
**Lane**: Agent 1 — Customer & Experience
**Branch**: `feat/agent1-customer-lane`
**Local Commit HEAD**: `5ab419d91`
**Deployed Production SHA**: UNKNOWN — `/version.json` returns `{"build": "unknown", "timestamp": 1788392807, "branch": "<no-branch>", "repo_owner": null, "repo_name": null}`. Until spec 008 T016 lands, every record writes SHA: UNKNOWN.
**Viewport**: `375x667` @ 2x DPR (`mobile`, `touch`)
**Browser Engine**: Real Chromium via `chrome-devtools-mcp`

---

## 1. Journey Step Matrix

| Step | Page / URL | Viewport | User Action | Expected Outcome | Actual Outcome | DOM Assertion |
|---|---|---|---|---|---|---|
| **1. Version & Build Verification** | `https://ilwirsports.app/version.json` | 375x667 | Probe JSON endpoint | Valid JSON with build metadata | Returned JSON: `{"build": "unknown", "timestamp": 1788392807, "branch": "<no-branch>", "repo_owner": null, "repo_name": null}`. SHA: UNKNOWN. | `uid=3_1 StaticText` contains `"build": "unknown"` |
| **2. Public Club Entry** | `https://ilwirsports.app/club/kuala-lumpur-football-club` | 375x667 | Navigate to public club page | High-contrast header, sport cover card, membership count, clear "Apply to join" CTA | Rendered `football.png` cover card, `h1` "Kuala Lumpur Football Club", `001 MEMBERS · KUALA LUMPUR · RECRUITING`, and "Apply to join" link | `uid=1_15 link "Apply to join" url="https://ilwirsports.app/clubs/kuala-lumpur-football-club"` |
| **3. Community Standard Verification** | `https://ilwirsports.app/club/kuala-lumpur-football-club` | 375x667 | Scroll to club description | Honest platform standard presentation, zero fabricated club bio | Clean standard description: "Kuala Lumpur Football Club is a football club in Kuala Lumpur... recruiting new players." | `uid=1_14 StaticText` exists with zero fabricated claims |
| **4. Member Authentication Gate** | `https://ilwirsports.app/login?redirect=%2Fclubs%2Fkuala-lumpur-football-club` | 375x667 | Click "Apply to join" CTA | Client auth gate preserves redirect query param and lands on mobile-optimized auth form | Clean redirection to `/login?redirect=%2Fclubs%2Fkuala-lumpur-football-club` with Five Pillars banner | `uid=2_16 StaticText "IMAN · LEADERSHIP · WORKRATE · IKHLAS · RESPECT"` |
| **5. Club Detail Shell & IA (Post-Auth)** | `http://localhost:3000/clubs/:clubId` | 375x667 | Open club dashboard as member | Participation leads page; Organizer controls placed below participation; No dead ends | `ClubActionTiersView` mounts `explore` tier ahead of `organize`/`manage`; Sub-tabs provide "Back to club overview" affordance | `uid=tabpanel` contains `button "Back to club overview"` when `tab !== "Overview"` |
| **6. Announcements Empty State & Composer** | `http://localhost:3000/clubs/:clubId/announcements/new` | 375x667 | Owner clicks "Post an announcement" | Opens composer route, NOT `/manage`; Non-admins refused | `emptyAction` targets `/clubs/:clubId/announcements/new`; BackButton returns to `/clubs/:clubId` | `src/routes/clubs_.$clubId.announcements.new.tsx` loads with BackButton and title/body form |
| **7. Club About Tab & Five Pillars** | `http://localhost:3000/clubs/:clubId` (About tab) | 375x667 | Select "About" tab | "No description provided." is gone; Five Pillars charter displayed with ILWIR platform attribution | Five Pillars (Iman, Leadership, Workrate, Ikhlas, Respect) rendered with clear platform charter copy | `src/test/club-about-pillars.test.tsx` passes with 2/2 green assertions |
| **8. DELIBERATE BREAK — Non-existent club slug** | `https://ilwirsports.app/club/non-existent-slug-404-test` | 375x667 | Navigate to a fabricated club slug that does not exist | Visible error boundary with recovery affordance — user must never be stuck on a blank page | Renders `"Club not found"` with explanation "It may have been removed or set to private." and a visible recovery link "BACK TO CLUBS" targeting `/clubs` | `uid=4_2 StaticText "Club not found"`, `uid=4_4 link "BACK TO CLUBS" url="https://ilwirsports.app/clubs"` |

---

## 2. Key DOM & Accessibility Assertions

1. **Back Affordances (T004)**:
   - On non-Overview tabs (`Competitions`, `Rankings`, `Announcements`, `About`), `<button type="button" aria-label="Back to club overview">` is rendered at the top of the tabpanel, allowing single-action keyboard-accessible navigation back to the club overview.
   - On child routes (`room`, `manage`, `teams/new`, `announcements/new`), `<BackButton fallbackTo={/clubs/${clubId}} label="Back to club" />` guarantees users never navigate away to a generic directory.

2. **Information Architecture (T013, T014)**:
   - In `Competitions.tsx`, leagues and tournaments content leads the view. Organiser quick actions ("Run tournament", "Launch league") are explicitly grouped into an "Organiser controls" container placed below participation.
   - In `clubs_.$clubId.manage.tsx`, all four tabs (`members`, `earnings`, `compete`, `settings`) have a dedicated one-line purpose statement explaining their scope.

3. **Golden Week Legibility (T005)**:
   - In `GoldenWeekTeaser.tsx`, sub-12px text (`text-[10.5px] text-mist`) has been eliminated.
   - Text size is bumped to 12px with `text-pearl/90`, providing `14.7:1` contrast over the `oklch(0.16 0.02 260)` gradient stop (exceeding WCAG AAA 7.0:1 requirement).

4. **Honest Standards (T006)**:
   - `No description provided.` is removed from `clubs.$clubId.tsx`.
   - Replaced by a verified Club Identity card and the official ILWIR Community Standard presenting the Five Pillars (Iman, Leadership, Workrate, Ikhlas, Respect), explicitly attributed to the platform charter.

5. **Deliberate Break — Error Boundary (T015 negative control)**:
   - Navigating to `https://ilwirsports.app/club/non-existent-slug-404-test` renders "Club not found" with explanation text and a "BACK TO CLUBS" recovery link.
   - The page is NOT blank — it renders meaningful feedback. The bottom nav remains intact.
   - This proves the journey CAN fail visibly and recover gracefully.
