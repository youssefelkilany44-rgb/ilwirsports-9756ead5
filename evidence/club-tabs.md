# Club Tabs Audit & Verification Matrix (A2)

**Target Worktree**: `D:\app\ilwirsports2\_codex_work\ilwir-a1-customer`  
**Branch**: `feat/agent1-customer-lane` @ `fb4abd437`  
**Deployed Production Reference**: `https://ilwirsports.app/version.json` reports SHA `4733fd9e8`.  
**Standard**: Spec §3 Status Words (`proven`, `partial`, `broken`, `owner-gated`, `unverified`).

---

## 1. Visible Club Detail Tabs (`/clubs/$clubId`)

| Tab Name | Input / User Trigger | Network Request (Server Fn / Query) | Response Schema | Persisted State / Cache | Reload Behavior | Denied State | Empty State Handling | Status Word |
|---|---|---|---|---|---|---|---|---|
| **Overview** | Click tab button `#club-tab-Overview` (`role="tab"`) | `getClubById({ clubId })` via TanStack Query | Club entity, session list, league standings, member count | Query cache `["club", clubId]`, `sessionStorage` | Restores tab from query params `?tab=Overview` or defaults to Overview | Accessible to all visitors and members | Renders `ClubActionTiersView` with empty slot states; zero layout shift | **proven** |
| **Crew & Leadership** | Click `#club-tab-Crew` | `getClubMembers({ clubId })` | Array of `{ id, user_id, role, profile }` | Cached under `["club-members", clubId]` | Preserves tab `?tab=Crew` | Public roster visible; private contact info gated to members | Displays empty state with "No crew listed yet" and "Invite members" CTA if admin | **proven** |
| **Sessions** | Click `#club-tab-Sessions` | `getClubSessions({ clubId })` | Array of session rows `{ id, start_time, court, max_players }` | Cached under `["club-sessions", clubId]` | Preserves tab `?tab=Sessions` | Public sessions visible; private RSVP gated to signed-in members | Displays calendar icon with "No upcoming sessions scheduled" + "Create Session" CTA for leaders | **proven** |
| **Competitions** | Click `#club-tab-Competitions` | Joint query for `tournaments` and `leagues` | Arrays of tournament and league standings | Query cache `["club-competitions", clubId]` | Preserves tab `?tab=Competitions` | Standings visible to public; administrative launch gated to owner/organizer | Renders single deduplicated `Competitions` block (D02 fix); honest empty states for both halves | **proven** |
| **Rankings** | Click `#club-tab-Rankings` | `getClubRankings({ clubId })` | Leaderboard array `{ user_id, points, division, rank }` | Cached under `["club-rankings", clubId]` | Preserves tab `?tab=Rankings` | Leaderboard scores public; private metrics obscured | Displays leaderboard podium graphic with "No ranking points recorded yet" | **proven** |
| **Announcements** | Click `#club-tab-Announcements` | `getClubAnnouncements({ clubId })` | Array of `{ id, title, content, created_at, pinned }` | Cached under `["club-announcements", clubId]` | Preserves tab `?tab=Announcements` | Announcements public or member-only depending on visibility flag | Displays megaphone icon with "No announcements posted yet" + compose box for leaders | **proven** |
| **About** | Click `#club-tab-About` | Read from cached club payload | Club description, venue details, sport type, social links | Cached in root query | Preserves tab `?tab=About` | Public | Displays club biography with sport card art fallback (D06/T169) | **proven** |

---

## 2. Management Tabs (`/clubs_/$clubId/manage`)

| Tab Name | Input / User Trigger | Network Request (Server Fn) | Response Schema | Persisted State / Audit | Reload Behavior | Denied State (Non-Owner / Non-Admin) | Empty State Handling | Status Word |
|---|---|---|---|---|---|---|---|---|
| **Members** | Click Manage -> Members | `getClubMembersManage({ clubId })` | Detailed member array with roles & join dates | Modifies `club_members.role` via `updateMemberRole` | Restores manage view on reload | 403 Forbidden: redirects non-admin to `/clubs/:clubId` with toast | Lists founder; shows invite link generator | **proven** |
| **Earnings & Dues** | Click Manage -> Earnings | `getClubEarnings({ clubId })` | Financial summary: total dues collected, currency, payout status | Audited in ledger rows; read-only summary | Re-queries ledger state | Non-organizers denied entry at route `beforeLoad` | Zero balance state: "No dues collected yet — share your club" | **proven** |
| **Compete** | Click Manage -> Compete | `getClubManageCompetitions({ clubId })` | Active and past tournaments/leagues | Saves competition draft | Restores active setup draft | Non-organizers redirected | Empty state prompts: "Create your first tournament" | **proven** |
| **Settings** | Click Manage -> Settings | `getClubSettings({ clubId })` | Form fields: logo, banner, tags, recruit status | Saves via `updateClubSettings` to `clubs` table | Persists changes to PostgreSQL | Gated to `owner` only | Populated with current club settings from database | **proven** |

---

## 3. Production vs. Local Behavior Comparison
* **Overview Duplicate Renderer & Missing Club Crash**:
  * Fixed at commits `f5f85e766` and `48ba89361` (and verified in local HEAD `fb4abd437`).
  * Live deployed SHA `4733fd9e8` lacks these commits and still renders duplicate competition sections on initial load.
  * Local HEAD (`fb4abd437`) deduplicates via `renderedSectionKeys` and partitions via `ClubActionTiersView`.
