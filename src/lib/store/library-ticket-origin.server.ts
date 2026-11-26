/** Only a deployment-configured HTTPS origin matching the actual request may mint a bearer ticket. */
export function libraryTicketOrigin(configured: string | undefined, requestUrl: string | undefined): string | null {
  if (!configured || !requestUrl || configured.trim() !== configured) return null;
  try {
    const trusted = new URL(configured);
    const arrived = new URL(requestUrl);
    if (trusted.protocol !== "https:" || trusted.username || trusted.password ||
        trusted.pathname !== "/" || trusted.search || trusted.hash ||
        (configured !== trusted.origin && configured !== trusted.origin + "/") ||
        arrived.protocol !== "https:" || arrived.username || arrived.password ||
        arrived.origin !== trusted.origin) return null;
    return trusted.origin;
  } catch { return null; }
}
