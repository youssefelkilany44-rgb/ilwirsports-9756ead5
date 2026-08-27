/**
 * How an assistant-connection status should be described to the user.
 *
 * Extracted because two surfaces show it (/connect and Settings ->
 * Connections) and because one rule here is easy to get wrong: an
 * indeterminate result is NOT "not connected". If the service role is
 * unavailable we could not look, and telling someone their assistant is
 * disconnected on that basis would be a lie the UI has no way to walk back.
 */
import type { AssistantStatus } from "@/lib/mcp-connection.functions";

export type AssistantTone = "loading" | "unknown" | "connected" | "disconnected";

export type AssistantDescription = {
  tone: AssistantTone;
  /** Short state word for a badge. */
  badge: string;
  /** Headline sentence. */
  label: string;
  /** Supporting sentence; empty when there is nothing honest to add. */
  detail: string;
};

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
      tone: "disconnected",
      badge: "Not connected",
      label: "No assistant connected yet",
      detail: "This turns green once your assistant does something on your behalf.",
    };
  }
  const plural = status.calls30d === 1 ? "" : "s";
  const last = status.lastUsedAt ? new Date(status.lastUsedAt) : null;
  return {
    tone: "connected",
    badge: "Connected",
    label: "Assistant connected",
    detail:
      `${status.calls30d} action${plural} in the last 30 days` +
      (last && !Number.isNaN(last.getTime()) ? ` · last used ${last.toLocaleDateString()}` : ""),
  };
}
