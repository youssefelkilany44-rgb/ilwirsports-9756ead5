I’ll fix the session quick-action navigation so tapping **Attendance Scanner** and **Payments Console** opens their actual pages instead of staying on / scrolling within Session Detail.

Plan:
1. Update `src/routes/sessions.$sessionId.tsx` so the two cards use explicit click navigation with `useNavigate`, `resetScroll: true`, and a fallback `window.location.assign(...)` if client navigation is blocked by the current nested route/render state.
2. Keep the existing card visuals and host-only/paid-session visibility exactly as-is; only adjust the navigation behavior.
3. Add lightweight `aria-label`s so the cards are clearly recognized as navigation actions.
4. Verify in the preview by opening the same session on mobile size and clicking both cards, confirming the URL changes to `/sessions/:id/scan` and `/sessions/:id/payments` and the page content is no longer the session detail view.