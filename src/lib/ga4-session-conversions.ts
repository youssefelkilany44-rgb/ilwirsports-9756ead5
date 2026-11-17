/**
 * Spec036 R187 — privacy-minimal conversion bridge.
 * This does not replace ILWIR's RLS-scoped internal join funnel.
 * Only a server-confirmed session join (not waitlist) or persisted host-created
 * session emits an event to the existing GA4 gtag/Consent Mode bootstrap.
 * No user id, session id, payment, venue, GPS, team or private attributes.
 */
export type Ga4Conversion = {
  name: "session_join_confirmed" | "host_session_created";
  parameters: { flow: "paid" | "free"; source: "confirmed_server_result" };
};
export function mapGa4SessionConversion(
  name: string, props?: Record<string, unknown>,
): Ga4Conversion | null {
  if (!props || typeof props !== "object") return null;
  if (name === "join_success") {
    const flow = props.flow;
    // The internal join_success also records successful WAITLIST transitions.
    // They are not booked seats and must not count as conversions.
    if ((flow !== "paid" && flow !== "free") || props.outcome !== flow) return null;
    return { name: "session_join_confirmed", parameters: { flow, source: "confirmed_server_result" } };
  }
  if (name === "host_create_confirmed") {
    const flow = props.flow;
    if ((flow !== "paid" && flow !== "free") ||
        (props.result !== "created" && props.result !== "reconciled")) return null;
    return { name: "host_session_created", parameters: { flow, source: "confirmed_server_result" } };
  }
  return null;
}
/** Best-effort browser-only emission. Never interferes with joining or hosting. */
export function emitGa4SessionConversion(name: string, props?: Record<string, unknown>): boolean {
  const conversion = mapGa4SessionConversion(name, props);
  if (!conversion || typeof window === "undefined") return false;
  const gtag = (window as unknown as {
    gtag?: (command: "event", eventName: string, payload: Record<string, string>) => void;
  }).gtag;
  if (typeof gtag !== "function") return false;
  try {
    // Existing Google Consent Mode defaults to analytics_storage denied in
    // required regions; gtag itself decides which consent-safe pings are sent.
    gtag("event", conversion.name, conversion.parameters);
    return true;
  } catch {
    return false;
  }
}
