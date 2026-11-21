/**
 * R247: one owner-selected ad network per ILWIR ad placement.
 * This public configuration deliberately contains no credentials or advertiser snippets.
 * Google AdSense is the compatibility default so its existing verification remains intact.
 */
export type AdProvider = "off" | "adsense" | "ezoic";

export type PublicAdProviderSettings = {
  provider: AdProvider;
  ezoicPlaceholderId: number | null;
  ezoicApproved: boolean;
  ezoicServingEnabled: boolean;
};

export const DEFAULT_AD_PROVIDER_SETTINGS: PublicAdProviderSettings = {
  provider: "adsense",
  ezoicPlaceholderId: null,
  ezoicApproved: false,
  ezoicServingEnabled: false,
};

export function resolveAdProvider(value: unknown): AdProvider {
  return value === "off" || value === "adsense" || value === "ezoic"
    ? value
    : "adsense";
}

/** Ezoic IDs are created in the publisher dashboard, never auto-generated here.
 * 900-999 are runtime dynamic IDs and must not be passed as saved placeholders.
 */
export function parseEzoicPlaceholderId(value: unknown): number | null {
  const raw = typeof value === "number" ? String(value) : typeof value === "string" ? value.trim() : "";
  if (!/^[1-9]\d{0,7}$/.test(raw)) return null;
  const id = Number(raw);
  if (!Number.isSafeInteger(id) || (id >= 900 && id <= 999)) return null;
  return id;
}

export function resolvePublicAdSettings(
  raw: Record<string, unknown> | null | undefined,
): PublicAdProviderSettings {
  if (!raw) return { ...DEFAULT_AD_PROVIDER_SETTINGS };
  return {
    provider: resolveAdProvider(raw.ad_network_provider),
    ezoicPlaceholderId: parseEzoicPlaceholderId(raw.ezoic_placeholder_id),
    ezoicApproved: raw.ezoic_account_approved === true,
    ezoicServingEnabled: raw.ezoic_ads_enabled === true,
  };
}

export function ezoicConnectionAllowed(pathname: string): boolean {
  const p = pathname.toLowerCase();
  if (p === "/" || p === "/play" || p === "/blog") return true;
  return p.startsWith("/blog/");
}

/** The publisher must explicitly attest approval and enable serving.
 * ADS_ENABLED is a second independent, owner-level release gate.
 */
export function ezoicMayServe(
  settings: PublicAdProviderSettings,
  adsEnabled: boolean,
  pathname: string,
): boolean {
  return settings.provider === "ezoic" &&
    settings.ezoicApproved &&
    settings.ezoicServingEnabled &&
    settings.ezoicPlaceholderId !== null &&
    adsEnabled &&
    ezoicConnectionAllowed(pathname);
}
