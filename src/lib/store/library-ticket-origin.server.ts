/** Only the configured HTTPS origin (or fixed canonical production origin when unset) matching the actual request may mint a bearer ticket. */
export function libraryTicketOrigin(configured: string | undefined, requestUrl: string | undefined): string | null {
  // Production can omit this optional Workers binding. Only the fixed canonical
  // ILWIR origin may serve as a fallback; never derive trust from Host headers.
  const expected = configured === undefined || configured === "" ? "https://ilwirsports.app" : configured;
  if (!requestUrl || expected.trim() !== expected) return null;
  try {
    const trusted = new URL(expected);
    const arrived = new URL(requestUrl);
    if (trusted.protocol !== "https:" || trusted.username || trusted.password ||
        trusted.pathname !== "/" || trusted.search || trusted.hash ||
        (expected !== trusted.origin && expected !== trusted.origin + "/") ||
        arrived.protocol !== "https:" || arrived.username || arrived.password ||
        arrived.origin !== trusted.origin) return null;
    return trusted.origin;
  } catch { return null; }
}
