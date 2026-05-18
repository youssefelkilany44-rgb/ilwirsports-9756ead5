/**
 * Share & referral analytics — lightweight client-side event bus.
 * Emits to console + dispatches a CustomEvent on window so any future
 * analytics provider (PostHog, Mixpanel, GA) can subscribe without
 * touching individual share components.
 */
export type ShareEvent =
  | "share_opened"
  | "share_mood_changed"
  | "poster_generated"
  | "share_clicked"
  | "referral_joined";

export type ShareEventProps = {
  sessionId?: string;
  mood?: string;
  channel?: string;
  source?: "host" | "player";
  captionSource?: "ai" | "template" | "custom" | null;
  durationMs?: number;
  ok?: boolean;
  reason?: string;
  [k: string]: unknown;
};

export function trackShareEvent(event: ShareEvent, props: ShareEventProps = {}) {
  const payload = { event, ts: Date.now(), ...props };
  try {
    // Visible in browser console + captured by Lovable session replay
    // eslint-disable-next-line no-console
    console.info("[ilwir.share]", event, props);
    if (typeof window !== "undefined") {
      window.dispatchEvent(
        new CustomEvent("ilwir:analytics", { detail: payload }),
      );
      // Optional GTM dataLayer push (no-op when GTM isn't installed)
      const w = window as unknown as { dataLayer?: unknown[] };
      if (Array.isArray(w.dataLayer)) {
        w.dataLayer.push({ event: `ilwir_${event}`, ...props });
      }
    }
  } catch {
    /* never throw from analytics */
  }
}
