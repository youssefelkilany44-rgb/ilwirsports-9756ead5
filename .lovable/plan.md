# Plan — Free vs Paid Join Flow + Dua → Confirmation/Payment Routing

## Goal

When a non-host user taps **+ Join Session**:

1. Dua modal appears (existing `DuaBeforeLeavingModal`, repurposed as a join dua).
2. User taps **"Ameen, Let's Play"**.
3. Routing splits cleanly:
   - **Free** (`fee_cents === 0`) → call `joinSession`, show cinematic **"YOU'RE IN"** celebration, instantly land in the joined session detail with QR Pass + Session Chat unlocked.
   - **Paid** (`fee_cents > 0`) → call `joinSession`, then immediately scroll to (and animate-in) the **PaymentSelector** with `Upload Receipt` + `Pay At Venue`. No page flash, no QR shown until host approves.

No business-logic / DB changes. Frontend only — wire what already exists (`joinSession`, `PaymentSelector`, `choosePayAtVenue`, `submitReceipt`, `QrAttendancePass`, `CompletionScene`) into one coherent flow.

## Scope (this slice only)

In:
- `src/routes/sessions.$sessionId.tsx` — join CTA, Dua wiring, post-join routing, celebration scene.
- `src/components/sessions/DuaBeforeLeavingModal.tsx` — accept a `mode: "leave" | "join"` prop so copy + CTA reflect joining.
- New small component `src/components/sessions/JoinConfirmationScene.tsx` — emerald stadium burst + "YOU'RE IN" + slot/QR/chat/XP unlock list (used for free flow).
- `src/components/sessions/PaymentSelector.tsx` — make sure it auto-focuses (scrollIntoView + ring) when revealed after join.

Out (not this turn):
- Host control center, scanner UI, AI insights, XP backend, performance/realtime cleanup, profile hub, rewards store. These are separate slices.

## UX details

### Free flow
- Tap Join → Dua modal (copy: "Begin with intention. Read the dua, then commit to your brothers.").
- Tap "Ameen, Let's Play" → modal closes, optimistic participant is added (already in `doJoin`).
- On success: full-screen `JoinConfirmationScene` for ~2.4s with:
  - emerald radial burst + gold particles
  - headline **"YOU'RE IN"**, subline session title
  - 4-row unlock list with check-in animation:
    - ✓ Slot Confirmed
    - ✓ QR Attendance Ready
    - ✓ Session Chat Unlocked
    - ✓ +20 Brotherhood XP (visual preview only — no XP backend change here)
  - "Continue" button (and auto-dismiss).
- Scene closes → user is on the same `/sessions/$sessionId` page, now showing QR Pass section + chat shortcut, because `myPart` is now set.

### Paid flow
- Same Dua modal.
- Tap "Ameen, Let's Play" → `joinSession` runs (becomes pending participant; existing logic).
- Modal closes, no full-screen scene. Instead:
  - The page scrolls smoothly to the **PaymentSelector** card, which gets a one-shot emerald ring + "Choose how to pay" pulse.
  - QR Pass tab/section stays in **locked** state ("Unlocks after host confirms your payment.") — already supported by `PaymentSelector` status logic.
- Picking **Upload Receipt** → existing `ReceiptUploadSheet`. After submit: card flips to "Awaiting host approval" (existing `PaymentStatusCard`).
- Picking **Pay At Venue** → existing `choosePayAtVenue`. Card flips to "Pay at venue selected. QR unlocks after host confirms."

### Stability rules
- Never navigate to a different route during the join. Everything happens inside `/sessions/$sessionId`.
- Never render the QR before payment is approved (paid flow) — keep current `PaymentSelector` gating.
- Single source of truth for `myPart` after join: rely on the existing `qc.invalidateQueries({ queryKey: ["session", sessionId] })`.
- No duplicate animations: the celebration scene is mounted once, controlled by a single `joinedScene` state.

## Technical changes

```text
src/routes/sessions.$sessionId.tsx
  - In doJoin(), branch on s.fee_cents > 0:
      free → setJoinedScene("joined") (uses new JoinConfirmationScene)
      paid → setShowPaymentFocus(true); requestAnimationFrame → scroll PaymentSelector into view
  - Replace existing CompletionScene render for joined-free with <JoinConfirmationScene />.
  - Add a ref on the PaymentSelector wrapper for scroll-into-view.
  - Keep waitlist branch as-is.

src/components/sessions/DuaBeforeLeavingModal.tsx
  - Add optional `mode?: "leave" | "join"` prop (default "leave" to preserve existing leave usage).
  - When mode === "join": title "Begin with intention", body line about brotherhood, CTA stays "Ameen, Let's Play".

src/components/sessions/JoinConfirmationScene.tsx (new)
  - Fullscreen overlay, framer-motion burst, gold particles, 4 unlock rows w/ stagger.
  - Props: { open, sessionTitle, onDone }. Auto-dismiss 2400ms; tap to dismiss.
  - Pure visual; no data fetching.

src/components/sessions/PaymentSelector.tsx
  - Forward a `highlight?: boolean` prop. When true, briefly add an emerald ring + scale pulse on mount.
  - No logic change.
```

## QA checklist (manual, after build)

- Free public session, signed-in non-host: Join → Dua → Ameen → "YOU'RE IN" scene → page now shows QR Pass + chat shortcut. No URL change, no flash.
- Paid session, signed-in non-host: Join → Dua → Ameen → page scrolls to PaymentSelector with both cards visible. QR Pass stays locked. Upload Receipt sheet opens and submits. Pay-at-venue card flips to status card.
- Already-joined user: CTA shows "Leave session", Dua modal still wired to leave (existing behaviour, mode defaults to "leave").
- Past / cancelled session: action bar still shows the existing "Session ended" / "Session cancelled" panels — no Dua, no celebration.
- Host viewing own session: still sees Cancel + Show QR; no Dua.

No DB migrations. No new server functions. No new dependencies.