const ORIGIN = "https://ilwirsports.app";
export function normalizeMarketingLink(value: string | null | undefined): string | null {
  if (value == null || value === "") return null;
  // Explicitly reject C0/DEL before URL normalization can remove them.
  // eslint-disable-next-line no-control-regex
  if (value.length > 500 || /[\s\\<>"'\u0000-\u001f\u007f]/u.test(value) || value.startsWith("//"))
    throw new Error("invalid_campaign_link");
  if (!value.startsWith("/") && !value.startsWith(ORIGIN + "/"))
    throw new Error("invalid_campaign_link");
  const u = new URL(value, ORIGIN);
  if (u.origin !== ORIGIN || u.username || u.password || u.href.length > 500)
    throw new Error("invalid_campaign_link");
  return u.href;
}
export function escapeCampaignHtml(value: string): string {
  return value.replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] ?? c,
  );
}
