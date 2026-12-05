/**
 * Escape untrusted text before it is interpolated into an HTML string.
 * Use for any value handed to innerHTML or maplibregl.Popup.setHTML —
 * external data (e.g. OpenStreetMap tags) is attacker-controlled.
 */
export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}
