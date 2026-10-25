export type ConnectorOutcome = "success" | "failure";

export interface ConnectorEvent {
  occurredAt: string;
  outcome: ConnectorOutcome;
}

export interface ConnectorEvidence {
  configured: boolean | null;
  configurationIssue?: boolean;
  historyAvailable: boolean;
  tracksFailures: boolean;
  events: ConnectorEvent[];
}

export type ConnectorState = "connected" | "attention" | "configured" | "not_configured" | "unknown";

export interface ConnectorSummary {
  state: ConnectorState;
  lastSuccessAt: string | null;
  lastErrorAt: string | null;
  historyAvailable: boolean;
  tracksFailures: boolean;
}

/**
 * Summarizes only persisted provider outcomes. Configuration alone is never
 * called a connection, and each adapter decides which outcome counts as success.
 */
export function summarizeConnectorEvidence(evidence: ConnectorEvidence): ConnectorSummary {
  const events = evidence.historyAvailable
    ? evidence.events
        .filter((event) => Number.isFinite(Date.parse(event.occurredAt)))
        .slice()
        .sort((left, right) => Date.parse(right.occurredAt) - Date.parse(left.occurredAt))
    : [];
  const latest = events[0];
  const lastSuccessAt = events.find((event) => event.outcome === "success")?.occurredAt ?? null;
  const lastErrorAt =
    evidence.tracksFailures
      ? events.find((event) => event.outcome === "failure")?.occurredAt ?? null
      : null;

  let state: ConnectorState;
  if (evidence.configured === false) {
    state = "not_configured";
  } else if (evidence.configurationIssue) {
    state = "attention";
  } else if (latest?.outcome === "success") {
    state = "connected";
  } else if (latest?.outcome === "failure") {
    state = "attention";
  } else if (evidence.configured === true) {
    state = "configured";
  } else {
    state = "unknown";
  }

  return {
    state,
    lastSuccessAt,
    lastErrorAt,
    historyAvailable: evidence.historyAvailable,
    tracksFailures: evidence.tracksFailures,
  };
}
