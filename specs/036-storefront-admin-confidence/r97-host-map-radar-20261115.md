# Spec 036 R97 — two owner annotations, grouped (15 Nov 2026, MYT)

Baseline: R96 GitHub main merge `6440d8f7b95bd319a768455f10373faea0d2327e`, exact Lovable production deployment `1c54590a-d84d-4a85-a1b5-a5007a2fcaa7`, confirmed HTTP 200 on public domain. Group requested after two live browser comment screenshots.

## Group A157 — Hosting map, screenshot #1
Owner: `/sessions/map?focus=ac41c1ef-5a9a-4524-9087-c55d52cefe61&mode=discover`. They selected HOSTING and saw no owned session pins plus a false generic “Your radar is narrow right now” result.

Root cause in R96: `src/routes/sessions.map.tsx` queried only the first 30 **public/club nearby** records filtered by location, radius, time, sport, and pagination; then `mode==="hosting"` performed a client `host_id === user.id` filter over that already-pruned subset. Private, distant, future or paginated owned sessions disappeared. Hosting also incorrectly depended on geolocation readiness, and personal pin highlighting depended on a separate participant lookup.

R97:
- New `listMyHostedMapSessions` authenticated server action, Supabase RLS + `.eq("host_id",userId)`, bounded 200 upcoming/in-progress owner records, allowed all visibility/distance, excludes cancelled/complete/ended, includes nullable end_at fallback per My Sessions, and returns safe card projection and occupancy best effort.
- Hosting disables nearby query, bypasses GPS dependence/prompt, and filters locally by typed session title only. Tab switch resets discovery-only search and hides location/radius controls. “Hosting · All locations” status reports true count; separate hosted sheet and empty/error states.
- Hosted map marker displays gold crown and HOST label; Leaflet fits all valid hosted coordinates regardless of selected regional centre; focus on selected marker still works.
- Hosted sessions without latitude/longitude remain discoverable as list entries with explicit “Location not mapped”/venue guidance, no fabricated pin. Search-with-no-results and no hosted sessions are distinct. Capped list warns of the 200-row upper bound.
- Browser and host-privilege QA still needed: verify actual signed-in account's host sessions, including one private/distant and an in-progress game; validate setting venue, map focus, selected marker and join flows. Authenticated ILWIR plugin lookup returned an internal error during this session; do not misrepresent actual records.

## Group A158 — Home discovery icon, screenshot #2
Owner selected the 40px radar icon in the home “Selected region / 2 football sessions within 15km” card; requests an authentic animated radar.
R97 implements a single clockwise conic-sector scan behind the static accessible radar glyph. CSS rotation 4.8s, React IntersectionObserver `useInView` means only when visible, `useMotionPreference` honors OS reduced motion, and CSS `@media (prefers-reduced-motion: reduce)` hard-stops animation. Only this icon animates; R96 stopped other expensive infinite home-feed decorations.

## Engineering and review
- PC WorkBuddy Senior Developer and Webapp Testing Expert skill procedures reviewed; Impeccable animate/craft-floor playbooks used.
- External references: official Leaflet `fitBounds` API and MDN/W3C `prefers-reduced-motion`.
- [x] Grouped code implementation and a new R97 focused test suite; existing R96 contracts kept intact.
- [ ] Final tests, TypeScript guard, commit/push, PR merge, exact Lovable import and production x-deployment-id verification.
- [ ] Role-specific hosted account and authenticated map interaction acceptance (do not fake).
