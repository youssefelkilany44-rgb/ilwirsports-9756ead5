## Findings

**Nearby Sessions (`SessionCard`)** — ✅ Correct.
- `src/components/cards/SessionCard.tsx` uses `<Link to="/sessions/$sessionId" params={{ sessionId: s.id }}>`.
- The detail route `src/routes/sessions.$sessionId.tsx` reads `sessionId` via `Route.useParams()` and loads the right session through `getSessionDetail({ id: sessionId })`. Working as intended.

**LIVE NEAR YOU (`LiveNearYou`)** — ⚠️ Does NOT open a session detail page.
- Currently links to `/sessions` (the list) — it's a banner, not a card. Tapping it goes to the sessions index, never to `/sessions/:id`.
- This is the only gap relative to your requirement.

## Plan

Convert `LiveNearYou` from a list-banner into a real entry to a live session detail:

1. **Fetch the nearest live session** from the home query (or a small dedicated query against `getNearbySessions` filtered by `live=true`, ordered by start time / distance, limit 1).
2. **Update `src/components/LiveNearYou.tsx`**:
   - Accept the live session (or `id`) as a prop from the home page.
   - Change `<Link to="/sessions">` to `<Link to="/sessions/$sessionId" params={{ sessionId: liveSession.id }}>`.
   - If no live session exists, fall back to `/sessions?filter=live` and disable the "Quick join" affordance.
3. **Update the home page** (where `<LiveNearYou />` is rendered) to pass the top live session and the live count.
4. **Verify**:
   - Tap a SessionCard → lands on `/sessions/:id` with the matching id (already working).
   - Tap LIVE NEAR YOU → lands on `/sessions/:liveId` and `getSessionDetail` loads that exact session.
   - When no sessions are live → banner still navigates safely (fallback to filtered list).

No UI redesign, no color/layout changes — only the link target and a passed prop.
