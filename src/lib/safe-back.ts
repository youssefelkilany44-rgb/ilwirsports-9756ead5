// Back navigation that never dead-ends.
//
// A raw `history.back()` assumes there is somewhere to go back TO. On a deep
// link — a shared URL, a push notification, an ad click, a fresh tab — the
// product page is the FIRST history entry, so "back" leaves the app entirely
// (or lands on about:blank). This helper only steps back when real in-app
// history exists; otherwise it routes to a sensible in-app fallback.
//
// Usage:
//   goBackOr(() => navigate({ to: "/leagues/$leagueId", params: { leagueId } }));
export function goBackOr(fallback: () => void): void {
  if (typeof window !== "undefined" && window.history.length > 1) {
    window.history.back();
    return;
  }
  fallback();
}
