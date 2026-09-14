# D-04 — Host override vs verified attendance: backend integrity escalation

**Owner:** Session 2 (frontend) → routed to Session 1 / Session 3
**Status:** FRONTEND MITIGATED · BACKEND UNSAFE · **OWNER-GATED, DO NOT APPLY BLINDLY**
**Date:** 2026-09-14
**Base:** `df24a78c0bbcff2a871a9e5d83a29391efc9bd5d`

---

## 1. The finding

The brief for D-04 asked whether a single host tap can make an unverified manual
action masquerade as QR verification.

**It can — and it already awards verification-equivalent XP.**

The attendance *action* is correctly audited. The attendance *consequence* is not.

### 1.1 The action side is sound

`src/lib/host-ops.functions.ts` → `markParticipantAttended` (line ~600):

- `await assertHost(...)` — host-only gate, before any write.
- Deliberately does **not** require `is_session_unlocked` — bypassing the unlock
  gate is the documented point (QR/camera failed).
- Writes `attendance_audit_log` with `action='manual_check_in'`,
  `source='host_override'`, `actor_id`, `previous_status`, `new_status`, `note`.

So the override is **identifiable and auditable**. That half is correct.

### 1.2 The consequence side is NOT sound

`session_participants.status` is set to `'attended'` — the **same value a verified
QR scan writes**. The XP trigger fires on that status flip and never consults the
audit log.

Latest definition, `supabase/migrations/20260613170122_85f4a028-575d-4703-b1fb-0bbdff82b810.sql`
(re-issues the 2026-05-12 original; verified as the newest by grepping every
`FUNCTION public.xp_on_participant_change()`):

```sql
CREATE OR REPLACE FUNCTION public.xp_on_participant_change() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.status = 'joined' OR NEW.status = 'attended' THEN
      PERFORM award_xp(NEW.user_id, 20, 'session_joined', 'session', NEW.session_id);
    END IF;
    IF NEW.status = 'attended' THEN
      PERFORM award_xp(NEW.user_id, 40, 'session_attended', 'session', NEW.session_id);
    END IF;
  ELSIF TG_OP = 'UPDATE' THEN
    -- ⚠️ NO source check. Any flip to 'attended' awards the full reward.
    IF NEW.status = 'attended' AND OLD.status <> 'attended' THEN
      PERFORM award_xp(NEW.user_id, 40, 'session_attended', 'session', NEW.session_id);
    END IF;
  END IF;
  RETURN NEW;
END $$;
```

### 1.3 Consequence table

| Path | `status` | audit `source` | XP awarded |
|---|---|---|---|
| Host camera scan (`scanAttendance` → `verify_qr_scan`) | `attended` | `scan_audit_log` trail | +40 `session_attended` |
| Self QR check-in (`checkin_with_qr_self` RPC) | `attended` | `self_qr` | +40 `session_attended` |
| Bulk reconcile (`reconcileAttendance`) | `attended` | `host_reconcile` | +40 `session_attended` |
| **Single host override tap** (`markParticipantAttended`) | `attended` | `host_override` | **+40 `session_attended`** |

Row 4 is the defect. A host can unilaterally mint a full attendance reward with no
QR proof and no second party — while the audit trail privately records that it was
an override.

This is exactly the case the brief calls out: *"manual override must not grant
verification-only reward unless backend explicitly authorizes that behavior."*
The backend does not currently distinguish, so it cannot be read as authorizing it.

---

## 2. What Session 2 changed (frontend, truthful state only)

No backend behaviour was changed or faked. The UI was made truthful about what the
override actually is:

1. **`ParticipantActionSheet.tsx`** — the override is no longer a one-tap action:
   - CTA renamed `Mark attended` → **`Record attended (host override)`**.
   - Tapping it now opens a confirm step requiring a **reason (min 3 chars)**,
     mirroring the existing refund idiom.
   - Toast changed from `toast.success(...)` to **`toast.info(...)`** —
     *"Host override recorded for {name} — QR check-in was bypassed. Logged to the
     audit trail."* An unverified action no longer borrows success styling.
   - Inline disclosure: *"This bypasses QR verification, credits the player as
     attended (including attendance XP), and is recorded in the audit log."*
   - `data-testid`: `attend-cta-*`, `attend-reason-*`, `attend-confirm-*`.

2. **`sessions_.$sessionId.host.tsx`** — the `AuditLogDrawer` now renders the
   `source` provenance it was already fetching but never displaying:
   - `manual_check_in` relabelled **"Host override"** (was "Manual check-in").
   - New provenance chip: `host_override` → **"QR bypassed"** in an amber
     (non-verified) tone; `self_qr` → "Self QR"; `host_reconcile` → "Bulk reconcile";
     `host_action` → "Host action".
   - `data-testid="audit-source"`.

   `getAttendanceAuditLog` already selected `source` and returned it — the data was
   on the client and simply unused. No server change was needed.

Tests: `src/test/host-participant-actions.test.ts` — 25 passing, +3 new assertions
covering the reason gate, the bypass disclosure, the no-`toast.success` rule, and
the provenance chip.

**What this does NOT fix:** the +40 XP still lands. The frontend now *discloses*
that honestly instead of hiding it. Closing the hole requires the backend change
below.

---

## 3. Backend contract request

### Option A (preferred) — suppress verification-only reward for overrides

Make the reward depend on provenance. Two sub-options:

**A1 — guard inside the trigger (smallest blast radius).** The trigger cannot see
`attendance_audit_log` for the row being written in the same transaction ordering,
so pass intent explicitly instead:

```sql
-- DRAFT. OWNER-GATED. NOT APPLIED.
-- Add an explicit "verified" flag so the XP trigger stops inferring verification
-- from a status value that two different trust levels share.
ALTER TABLE public.session_participants
  ADD COLUMN IF NOT EXISTS attendance_verified boolean NOT NULL DEFAULT false;

CREATE OR REPLACE FUNCTION public.xp_on_participant_change() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.status IN ('joined','attended') THEN
      PERFORM award_xp(NEW.user_id, 20, 'session_joined', 'session', NEW.session_id);
    END IF;
    IF NEW.status = 'attended' AND NEW.attendance_verified THEN
      PERFORM award_xp(NEW.user_id, 40, 'session_attended', 'session', NEW.session_id);
    END IF;
  ELSIF TG_OP = 'UPDATE' THEN
    IF NEW.status = 'attended' AND OLD.status <> 'attended' AND NEW.attendance_verified THEN
      PERFORM award_xp(NEW.user_id, 40, 'session_attended', 'session', NEW.session_id);
    END IF;
  END IF;
  RETURN NEW;
END $$;
```

Then:
- QR scan / self QR / bulk reconcile set `attendance_verified = true`.
- `markParticipantAttended` (host override) leaves it `false`.

**Migration hazard to check before applying:** every existing `attended` row would
default to `false`. A backfill is required or historical XP stays correct but the
flag is wrong for future reads:

```sql
UPDATE public.session_participants p
SET attendance_verified = true
WHERE p.status = 'attended'
  AND EXISTS (
    SELECT 1 FROM public.attendance_audit_log a
    WHERE a.participant_id = p.id
      AND a.source IN ('self_qr','host_reconcile')
  );
-- Rows with source='host_override' intentionally stay false.
-- Rows with NO audit row at all (legacy camera scans) need an owner decision.
```

**A2 — a distinct status value.** Add `host_override_attended` to the
`participant_status` enum. Cleaner semantically, but every `status = 'attended'`
read across the app (roster filters, attendance-rate math at
`host-ops.functions.ts:141`, `isOccupiedSeatStatus`, reliability DIS axis) must be
audited first. **Higher risk — recommend A1.**

### Option B — accept the reward, document it as authorized

If the owner decides an emergency check-in *should* earn full attendance XP
(argument: the player did attend), then no code change is needed — but that must be
recorded as an explicit product decision, because it means attendance XP is not a
verified-attendance signal and nothing downstream may treat it as one.

---

## 4. Open questions for the owner (Session 1 / Session 3)

1. **Should a host override grant attendance XP?** A1 assumes no. Option B assumes yes.
   This is a product call, not an engineering one.
2. **Legacy rows with no audit entry.** Camera scans historically wrote to
   `scan_audit_log`, not `attendance_audit_log`. Can those be treated as verified?
   If not, A1's backfill will under-flag them.
3. **Reliability / no-show axis.** `host-ops.functions.ts:141` computes attendance
   rate from joined-minus-attended. If overrides stay `attended`, they also inflate
   the host's own attendance rate. Confirm whether that is acceptable.
4. **Co-host authority.** `assertHost` is used for the override. Confirm a co-host
   may exercise it, or restrict to the primary host.

---

## 5. Do not do this

- Do **not** remove the host override. The product needs emergency manual check-in;
  the brief is explicit that a host-only path may exist.
- Do **not** apply the draft SQL without the backfill decision in §4.2 — it silently
  changes reward behaviour for every future attended row.
- Do **not** treat the frontend disclosure as closing the hole. It narrows the
  blast radius; it does not restore the integrity property.
