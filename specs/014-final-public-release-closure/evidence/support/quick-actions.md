Task:            T-014-046 (guided quick actions + AI truth boundary)
Date:            2026-09-21 (Asia/Kuala_Lumpur)
Repo SHA:        06378d2f6 + this packet
Evidence class:  SOURCE + TESTED_LOCAL
Verdict:         CODE_READY

# Two jobs, deliberately kept apart

## 1. The nine guided quick actions

`src/lib/support-quick-actions.ts` — exactly nine, as FD-6 specifies:

    order_status · payment · refund · sizing · delivery
    membership · session · account · safety

Rendered as chips above the composer in `SupportChat.tsx`, **only while the
thread is empty** so they never crowd a live conversation.

They **seed the composer rather than sending immediately**. A tap fills the
textarea and focuses it; the customer still chooses the words and presses send.
Auto-sending would put words in the customer's mouth in a conversation that may
become a dispute record, which is why this is a deliberate choice and not just
the easiest implementation.

Labels are translated in all seven locales (`en ms ar id tr ur fr`) — asserted
per-locale, not just for English. The `⟦key⟧` DEV marker is asserted absent, so a
missing translation fails the test instead of silently rendering a placeholder.

`SUPPORT_ACTION_KEYS` is **derived** from the action list. A hand-written second
list would drift from the first; the test asserts they match.

## 2. The AI truth boundary — the part that matters

The rule: **an AI may triage and suggest an action. It may never state payment,
refund, order, delivery or membership state.**

### The single gate

Every state value reaches the UI through `authoritativeStateFrom()`, which has
exactly two outcomes:

| Read result | Outcome |
|---|---|
| succeeded, real value | `{ kind: "value", text }` |
| failed, OR loaded-but-empty | `{ kind: "unavailable", text: "We couldn't load this right now…" }` |

There is deliberately **no third outcome**. No default, no fallback value.

### Why the second condition exists

`loaded: true` with a `null` value is *also* unavailable. "Loaded but empty" is
not "the answer is no". A refund that could not be read is not a refund that was
denied, and rendering `null` as "not refunded" would be exactly the class of
confident falsehood this boundary exists to prevent.

### The negative control is a real defect from this repo

004 **S-Z28**: a failed `getMyStreak` read became the literal string `"free"`,
and the user was told something confident and wrong. The test asserts that for
every one of the five state-bearing actions a failed read says *"could not"* and
**never** renders `free / unpaid / not refunded / none / no / 0`.

**Proven, not asserted.** I mutated the guard to reproduce the S-Z28 defect:

    - if (!read.loaded) return { kind: "unavailable", text: UNAVAILABLE_TEXT };
    + if (!read.loaded) return { kind: "value", text: "free" };

Result: `1 failed | 10 passed`, failing exactly the negative control. Then
restored (verified the guard is back at line 81) → 11/11.

This matters because my *previous* negative control in this spec was itself
broken — `return true && X` is just `X`, so the detector was never disabled and
the "control" passed while proving nothing. This one genuinely fails when the
defect is introduced.

### The triage helper is advisory by construction

`triageSupportText()` returns a **`SupportActionId` and nothing else**. The test
slices the function body and asserts it contains no `value:`, `status:`,
`refunded`, `paid` or `amount` — so it cannot drift into being a source of state.

# Tests — 11/11

```
✓ exactly nine actions, and they are the nine the task names
✓ every action has a stable i18n key
✓ every action label is translated in ALL seven locales
✓ the action key list is derived, not duplicated
✓ quick actions are rendered by the chat
✓ state-bearing actions are declared as requiring authoritative reads
✓ advisory-only actions do NOT claim to read state
✓ ACCEPTANCE: a real record renders its real value
✓ NEGATIVE CONTROL (004 S-Z28 class): a FAILED read says so — never a default
✓ NEGATIVE CONTROL: a loaded record with a null value is also unavailable
✓ the AI may suggest an action but is never a source of state
```

# NOT DONE / BLOCKED

- **No live AI triage provider.** `triageSupportText` is a deterministic keyword
  mapper. It is the *boundary* implementation, not an LLM integration. Wiring a
  model behind it is a separate task and must route its output through
  `authoritativeStateFrom` for anything state-bearing.
- **No live support-DB round trip for state values.** `authoritativeStateFrom`
  is proven; the reads that feed it (order, refund, membership) are not yet
  wired, so no state value currently renders in the chat. This is honest: the
  boundary exists and is enforced, the plumbing behind it is not done.
- **Chips not yet visually verified at 375px.** Logic is tested; the chip row's
  wrap behaviour at mobile width is not. Not claiming UI parity.
