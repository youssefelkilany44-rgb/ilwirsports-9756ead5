/**
 * How an assistant-connection status should be described to the user.
 *
 * Extracted because two surfaces show it (/connect and Settings ->
 * Connections) and because one rule here is easy to get wrong: an
 * indeterminate result is NOT "not connected". If the service role is
 * unavailable we could not look, and telling someone their assistant is
 * disconnected on that basis would be a lie the UI has no way to walk back.
 *
 * The same care applies to "expired". We cannot read a token's expiry — there
 * is no grant table — so expiry is only ever reported from evidence:
 *   1. the server says the most recent call was refused as unauthenticated, or
 *   2. the last successful call is older than the same 30-day window the
 *      call count uses.
 * Case 2 is a suspicion, not a fact, and the copy says so ("may need
 * reconnecting") rather than asserting a token died.
 */
import type { AssistantStatus } from "@/lib/mcp-connection.functions";

export type AssistantTone = "loading" | "unknown" | "connected" | "expired" | "never";

export type AssistantDescription = {
  tone: AssistantTone;
  /** Short state word for a badge. */
  badge: string;
  /** Headline sentence. */
  label: string;
  /** Supporting sentence; empty when there is nothing honest to add. */
  detail: string;
};

const DAY_MS = 24 * 60 * 60 * 1000;
/** Matches the 30-day window `calls30d` counts over, so the two never disagree. */
export const ASSISTANT_STALE_MS = 30 * DAY_MS;

function parseDate(value: string | null | undefined): Date | null {
  if (!value) return null;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d;
}

export function describeAssistantStatus(
  status: AssistantStatus | undefined,
  loading: boolean,
): AssistantDescription {
  if (loading) {
    return { tone: "loading", badge: "…", label: "Checking…", detail: "" };
  }
  if (!status || status.unknown) {
    return {
      tone: "unknown",
      badge: "Unknown",
      label: "Connection status unavailable",
      detail: "We couldn't check right now. The setup steps still work.",
    };
  }
  if (!status.connected) {
    return {
      tone: "never",
      badge: "Not connected",
      label: "No assistant connected yet",
      detail: "This turns green once your assistant does something on your behalf.",
    };
  }
  if (status.lastErrorCode === "unauthenticated") {
    return {
      tone: "expired",
      badge: "Reconnect",
      label: "Your assistant's sign-in has expired",
      detail: "Its last request was refused. Reconnect to keep using ILWIR tools.",
    };
  }

  const lastOk = parseDate(status.lastOkAt);
  if (lastOk && Date.now() - lastOk.getTime() > ASSISTANT_STALE_MS) {
    return {
      tone: "expired",
      badge: "Reconnect",
      label: "Your assistant may need reconnecting",
      detail: `No assistant activity since ${lastOk.toLocaleDateString()}. If it has stopped responding, reconnect.`,
    };
  }

  const plural = status.calls30d === 1 ? "" : "s";
  const last = parseDate(status.lastUsedAt);
  return {
    tone: "connected",
    badge: "Connected",
    label: "Assistant connected",
    detail:
      `${status.calls30d} action${plural} in the last 30 days` +
      (last ? ` · last used ${last.toLocaleDateString()}` : ""),
  };
}
