import { safeAnalyticsRoute } from "./analytics-route";
/**
 * Emission-time analytics provenance. This observes the existing auth and ads
 * consent authorities; it does not grant consent or create another auth store.
 */
export type AnalyticsActorSnapshot = {
  authConfirmed: boolean;
  actorRevision: number;
  user: { id: string } | null;
};

export type AnalyticsAdsConsent = "granted" | "denied" | "unset" | "unavailable";
export type AnalyticsEmissionContext = Readonly<{
  auth: "signed_in" | "anonymous" | "unconfirmed";
  userId: string | null;
  actorRevision: number;
  sessionId: string;
  path: string | null;
  advertisingConsent: AnalyticsAdsConsent;
}>;

let sessionId: string | null = null;
let sessionActor: string | null = null;

/** Same explicit choice read by AdSenseLoader; unset never means permission. */
export function readAnalyticsAdsConsent(): AnalyticsAdsConsent {
  if (typeof window === "undefined") return "unavailable";
  try {
    const value = window.localStorage.getItem("ilwir.ads_consent");
    return value === "granted" || value === "denied" ? value : "unset";
  } catch {
    return "unavailable";
  }
}

function actorSession(actor: string): string {
  if (!sessionId || sessionActor !== actor) {
    // A session is local to this page lifetime and actor tenure. Reusing an
    // unbound sessionStorage id could link accounts on a shared browser.
    sessionId = globalThis.crypto?.randomUUID?.() ??
      `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    sessionActor = actor;
  }
  return sessionId;
}

export function captureAnalyticsContext(
  actor: AnalyticsActorSnapshot,
): AnalyticsEmissionContext {
  const confirmed = actor.authConfirmed === true &&
    Number.isSafeInteger(actor.actorRevision) && actor.actorRevision >= 0;
  const userId = confirmed && typeof actor.user?.id === "string" && actor.user.id
    ? actor.user.id : null;
  const auth = !confirmed ? "unconfirmed" : userId ? "signed_in" : "anonymous";
  return Object.freeze({
    auth,
    userId,
    actorRevision: confirmed ? actor.actorRevision : -1,
    sessionId: actorSession(`${auth}:${userId ?? ""}:${actor.actorRevision}`),
    path: typeof location === "undefined" ? null : safeAnalyticsRoute(location.pathname),
    advertisingConsent: readAnalyticsAdsConsent(),
  });
}

/** Equality alone is insufficient: A -> B -> A must invalidate A's old queue. */
export function analyticsActorStillCurrent(
  context: AnalyticsEmissionContext,
  actor: AnalyticsActorSnapshot,
): boolean {
  return context.auth !== "unconfirmed" &&
    actor.authConfirmed === true &&
    context.actorRevision === actor.actorRevision &&
    context.userId === (actor.user?.id ?? null);
}

export function resetAnalyticsContextForTests(): void {
  sessionId = null;
  sessionActor = null;
}
