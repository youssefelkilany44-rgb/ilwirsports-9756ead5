/**
 * requireAuthAction — wrap a click/RSVP/join/chat handler so that
 * unauthenticated visitors are routed to /login with the current URL
 * preserved as ?redirect=, instead of silently failing with a 401.
 *
 * Use on public deep-link pages (session/$slug, invite/$code, join/$slug,
 * clubs/$clubId) for any CTA that performs a write or requires a session.
 *
 * Usage:
 *   <button onClick={requireAuthAction(() => join.mutate({ data: { id } }))}>
 *     Join
 *   </button>
 */
import { authBoot } from "@/lib/auth-boot";

export function requireAuthAction<E extends React.SyntheticEvent | undefined>(
  fn: (e: E) => void | Promise<void>,
): (e: E) => void {
  return (e: E) => {
    if (authBoot.getState().user) {
      void fn(e);
      return;
    }
    if (e && typeof (e as any).preventDefault === "function") {
      (e as any).preventDefault();
    }
    if (typeof window !== "undefined") {
      const redirect = window.location.pathname + window.location.search;
      window.location.assign(`/login?redirect=${encodeURIComponent(redirect)}`);
    }
  };
}

/** Synchronous check — true if the caller can proceed without auth-gating. */
export function isAuthed(): boolean {
  return !!authBoot.getState().user;
}
