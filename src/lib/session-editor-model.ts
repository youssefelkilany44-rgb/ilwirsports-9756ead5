/**
 * Canonical Session Editor Model (Batch 1A extraction).
 *
 * This is the single typed source of truth for the Manage Session editor
 * (Essentials + Schedule). It replaces the inlined per-field state that lived
 * in ManageSessionSheet.tsx so mobile and desktop editors, and any future
 * host command surface, share the same draft, diff, validator, and impact
 * computation.
 *
 * Scope is deliberately narrow and honest:
 *   - Only fields that `updateSessionFields` already supports are modelled.
 *   - Venue, Communication, History, and Danger Zone are NOT modelled here.
 *     They remain owned by their existing surfaces until their batches land.
 *   - No new mutation, no generic PATCH, no invented conflict version.
 */
import type { SessionLite } from "@/components/sessions/manage-session-types";

/* -------------------------------------------------------------------------- */
/* Sections                                                                   */
/* -------------------------------------------------------------------------- */

export type SessionEditorSection =
  | "essentials"
  | "schedule"
  | "venue" // deferred (Batch 1B)
  | "communication" // deferred (Player Note integration)
  | "history" // read-only bridge, owned by HistoryView
  | "danger"; // read-only bridge, owned by CancelView

/* -------------------------------------------------------------------------- */
/* Draft                                                                      */
/* -------------------------------------------------------------------------- */

/**
 * The live editor draft. Only fields updateSessionFields accepts today.
 * Storage of times is the raw <input type="datetime-local"> string so the
 * form can round-trip user input without timezone drift; ISO conversion
 * happens in computeSessionDraftDiff.
 */
export interface SessionDraft {
  title: string;
  description: string;
  capacity: string;
  fee: string; // major-unit string, e.g. "12.50"
  minSkill: string; // "" means "Any"
  startLocal: string; // datetime-local value
  endLocal: string; // datetime-local value ("" = null)
}

/**
 * Immutable baseline snapshot taken from the persisted server row.
 * Used for diff and for "reset baseline after successful save".
 */
export interface SessionDraftSnapshot {
  title: string;
  description: string | null;
  capacity: number;
  fee_cents: number;
  min_skill: string | null;
  start_at: string;
  end_at: string | null;
}

/* -------------------------------------------------------------------------- */
/* Field registry                                                             */
/* -------------------------------------------------------------------------- */

export interface SessionFieldDescriptor {
  key: keyof SessionDraft | "venue" | "note";
  section: SessionEditorSection;
  label: string;
  status: "editable" | "immutable" | "deferred";
  /** Column in public.sessions this field maps to, when applicable. */
  column?: string;
  /** Server fn / RPC that persists this field. */
  mutation:
    | "updateSessionFields"
    | "updateSessionVenue" // deferred
    | "postPlayerNote" // deferred (or reclassified in Communication batch)
    | "cancelSessionWithBroadcast"
    | null;
  /** Audit destination if the mutation writes one. */
  audit?: "session_change_log" | "none";
  /** Player-facing impact copy, only where the server actually notifies. */
  impact?: string;
}

export const SessionFieldRegistry: readonly SessionFieldDescriptor[] = [
  {
    key: "title",
    section: "essentials",
    label: "Title",
    status: "editable",
    column: "title",
    mutation: "updateSessionFields",
    audit: "session_change_log",
    impact: "Title change is announced to joined players.",
  },
  {
    key: "description",
    section: "essentials",
    label: "Description",
    status: "editable",
    column: "description",
    mutation: "updateSessionFields",
    audit: "session_change_log",
    impact: "Cosmetic edit — no notification sent.",
  },
  {
    key: "capacity",
    section: "essentials",
    label: "Capacity",
    status: "editable",
    column: "capacity",
    mutation: "updateSessionFields",
    audit: "session_change_log",
    impact: "Capacity change re-evaluates waitlist promotion.",
  },
  {
    key: "fee",
    section: "essentials",
    label: "Fee",
    status: "editable",
    column: "fee_cents",
    mutation: "updateSessionFields",
    audit: "session_change_log",
    impact: "Fee change is visible to players immediately.",
  },
  {
    key: "minSkill",
    section: "essentials",
    label: "Minimum skill",
    status: "editable",
    column: "min_skill",
    mutation: "updateSessionFields",
    audit: "session_change_log",
  },
  {
    key: "startLocal",
    section: "schedule",
    label: "Kickoff",
    status: "editable",
    column: "start_at",
    mutation: "updateSessionFields",
    audit: "session_change_log",
    impact: "Time change notifies the squad (push + chat).",
  },
  {
    key: "endLocal",
    section: "schedule",
    label: "End time",
    status: "editable",
    column: "end_at",
    mutation: "updateSessionFields",
    audit: "session_change_log",
    impact: "Time change notifies the squad (push + chat).",
  },
  {
    key: "venue",
    section: "venue",
    label: "Venue",
    status: "deferred",
    mutation: "updateSessionVenue",
  },
  // Player note is a one-time broadcast (sendSessionPlayerUpdate), NOT a
  // persistent sessions column — intentionally excluded from SessionDraft
  // and its diff. It lives in the Communication section as its own action
  // with its own idempotency key and audit trail (session_change_log +
  // session chat system card + per-player notification enqueue).
  {
    key: "note",
    section: "communication",
    label: "Player note",
    status: "editable",
    mutation: "postPlayerNote",
    audit: "session_change_log",
    impact:
      "Broadcasts a system chat card and notifies joined, attended, and waitlisted players (host excluded). Delivery via push/email depends on each player's preferences.",
  },
] as const;

/* -------------------------------------------------------------------------- */
/* Time helpers                                                               */
/* -------------------------------------------------------------------------- */

export function isoToLocalInput(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function localInputToIso(local: string): string | null {
  if (!local) return null;
  const d = new Date(local);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

/* -------------------------------------------------------------------------- */
/* Draft / snapshot construction                                              */
/* -------------------------------------------------------------------------- */

export function snapshotFromSession(s: SessionLite): SessionDraftSnapshot {
  return {
    title: s.title,
    description: s.description ?? null,
    capacity: s.capacity,
    fee_cents: s.fee_cents,
    min_skill: s.min_skill ?? null,
    start_at: s.start_at,
    end_at: s.end_at ?? null,
  };
}

export function draftFromSnapshot(snap: SessionDraftSnapshot): SessionDraft {
  return {
    title: snap.title,
    description: snap.description ?? "",
    capacity: String(snap.capacity),
    fee: (snap.fee_cents / 100).toFixed(2),
    minSkill: snap.min_skill ?? "",
    startLocal: isoToLocalInput(snap.start_at),
    endLocal: isoToLocalInput(snap.end_at),
  };
}

/* -------------------------------------------------------------------------- */
/* Diff                                                                       */
/* -------------------------------------------------------------------------- */

/** Server-shaped patch for updateSessionFields. */
export interface SessionPatch {
  title?: string;
  description?: string | null;
  capacity?: number;
  fee_cents?: number;
  min_skill?: string | null;
  start_at?: string;
  end_at?: string | null;
}

export function computeSessionDraftDiff(
  draft: SessionDraft,
  snap: SessionDraftSnapshot,
): SessionPatch {
  const p: SessionPatch = {};

  const title = draft.title.trim();
  if (title !== snap.title) p.title = title;

  const desc = draft.description.trim() || null;
  if (desc !== (snap.description ?? null)) p.description = desc;

  const capNum = parseInt(draft.capacity, 10);
  if (Number.isFinite(capNum) && capNum !== snap.capacity) p.capacity = capNum;

  const feeNum = Math.round(parseFloat(draft.fee || "0") * 100);
  if (Number.isFinite(feeNum) && feeNum !== snap.fee_cents) p.fee_cents = feeNum;

  const skill = draft.minSkill || null;
  if (skill !== (snap.min_skill ?? null)) p.min_skill = skill;

  const startIso = localInputToIso(draft.startLocal);
  if (startIso && startIso !== snap.start_at) p.start_at = startIso;

  const endIso = localInputToIso(draft.endLocal);
  if ((endIso ?? null) !== (snap.end_at ?? null)) p.end_at = endIso;

  return p;
}

/* -------------------------------------------------------------------------- */
/* Validation                                                                 */
/* -------------------------------------------------------------------------- */

export interface SessionDraftValidation {
  ok: boolean;
  errors: Partial<Record<keyof SessionDraft, string>>;
}

export function validateSessionDraftSection(
  draft: SessionDraft,
  section: SessionEditorSection,
): SessionDraftValidation {
  const errors: SessionDraftValidation["errors"] = {};

  if (section === "essentials") {
    if (!draft.title.trim()) errors.title = "Title is required.";
    const cap = parseInt(draft.capacity, 10);
    if (!Number.isFinite(cap) || cap < 2 || cap > 200) {
      errors.capacity = "Capacity must be between 2 and 200.";
    }
    const fee = parseFloat(draft.fee || "0");
    if (!Number.isFinite(fee) || fee < 0) errors.fee = "Fee cannot be negative.";
  }

  if (section === "schedule") {
    const start = localInputToIso(draft.startLocal);
    const end = localInputToIso(draft.endLocal);
    if (!start) errors.startLocal = "Kickoff is required.";
    if (start && end && new Date(end) < new Date(start)) {
      errors.endLocal = "End must be after start.";
    }
  }

  return { ok: Object.keys(errors).length === 0, errors };
}

/* -------------------------------------------------------------------------- */
/* Change impact                                                              */
/* -------------------------------------------------------------------------- */

export type SessionChangeImpact = readonly string[];

export function computeChangeImpact(patch: SessionPatch): SessionChangeImpact {
  const out: string[] = [];
  if (patch.title !== undefined) out.push("Title change is announced to joined players.");
  if (patch.start_at !== undefined || patch.end_at !== undefined) {
    out.push("Time change notifies the squad (push + chat).");
  }
  if (patch.capacity !== undefined) {
    out.push("Capacity change re-evaluates waitlist promotion.");
  }
  if (patch.fee_cents !== undefined) {
    out.push("Fee change is visible to players immediately.");
  }
  if (patch.description !== undefined && out.length === 0) {
    out.push("Cosmetic edit — no notification sent.");
  }
  return out;
}

/* -------------------------------------------------------------------------- */
/* Server response → new baseline                                             */
/* -------------------------------------------------------------------------- */

/**
 * When updateSessionFields returns the persisted row, rebuild the snapshot
 * from it so the editor's baseline reflects server truth (no local-first).
 * Falls back to the previous snapshot if the server response is opaque.
 */
export function applyPersistedSessionResult(
  prev: SessionDraftSnapshot,
  result: unknown,
): SessionDraftSnapshot {
  const r = result as Partial<SessionLite> | { session?: Partial<SessionLite> } | null;
  const row = (r && typeof r === "object" && "session" in r ? r.session : r) as
    | Partial<SessionLite>
    | null
    | undefined;
  if (!row) return prev;
  return {
    title: row.title ?? prev.title,
    description: row.description ?? prev.description,
    capacity: row.capacity ?? prev.capacity,
    fee_cents: row.fee_cents ?? prev.fee_cents,
    min_skill: (row.min_skill ?? prev.min_skill) as string | null,
    start_at: row.start_at ?? prev.start_at,
    end_at: (row.end_at ?? prev.end_at) as string | null,
  };
}
