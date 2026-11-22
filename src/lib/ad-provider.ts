/**
 * Spec036 R248: independent publisher toggles + reusable placements.
 * Keep the R247 single-provider key for backward compatibility only.
 * Public state contains no credentials or arbitrary injected snippets.
 */
export type AdProvider = "off" | "adsense" | "ezoic" | "infolinks" | "hilltopads" | "monetag" | "adcash";
export type AdNetwork = Exclude<AdProvider, "off">;
export const NETWORK_ORDER: readonly AdNetwork[] = ["adsense", "ezoic", "infolinks", "hilltopads", "monetag", "adcash"];
export const DEFAULT_INFOLINKS_PID = 3449806; // Provided by the site owner (Infolinks welcome page).

export type PublicAdProviderSettings = {
  /** R247 compatibility: the first selected network, or "off". */
  provider: AdProvider;
  enabledProviders: AdNetwork[];
  ezoicPlaceholderId: number | null;
  ezoicApproved: boolean;
  adsenseAccountApproved?: boolean;
  adsenseServingEnabled?: boolean;
  adsenseSlotId?: string | null;
  monetagAccountApproved?: boolean;
  hilltopBannerOnlyApproved?: boolean;
  adcashAccountApproved?: boolean;
  adcashServingEnabled?: boolean;
  adcashDisplayZoneId?: string | null;
  ezoicServingEnabled: boolean;
  infolinksPid: number | null;
  infolinksApproved: boolean;
  infolinksServingEnabled: boolean;
  monetagVerificationName: string | null;
  monetagVerificationContent: string | null;
};

export const DEFAULT_AD_PROVIDER_SETTINGS: PublicAdProviderSettings = {
  provider: "adsense",
  enabledProviders: ["adsense"],
  ezoicPlaceholderId: null,
  ezoicApproved: false,
  adsenseAccountApproved: false,
  adsenseServingEnabled: false,
  adsenseSlotId: null,
  monetagAccountApproved: false,
  hilltopBannerOnlyApproved: false,
  adcashAccountApproved: false,
  adcashServingEnabled: false,
  adcashDisplayZoneId: null,
  ezoicServingEnabled: false,
  infolinksPid: DEFAULT_INFOLINKS_PID,
  infolinksApproved: false,
  infolinksServingEnabled: false,
  monetagVerificationName: null,
  monetagVerificationContent: null,
};

export function resolveAdProvider(value: unknown): AdProvider {
  return value === "off" || value === "adsense" || value === "ezoic" || value === "infolinks" || value === "hilltopads" || value === "monetag" || value === "adcash"
    ? value : "adsense";
}

export function parseAdNetworks(value: unknown, legacy: unknown = "adsense"): AdNetwork[] {
  if (Array.isArray(value)) {
    // Deterministic stack; never trust arbitrary provider names or duplicates.
    return NETWORK_ORDER.filter((name) => value.includes(name));
  }
  const prior = resolveAdProvider(legacy);
  return prior === "off" ? [] : [prior];
}

/** Publisher dashboard IDs, not generated values; 900-999 are Ezoic dynamic IDs. */
export function parseEzoicPlaceholderId(value: unknown): number | null {
  const raw = typeof value === "number" ? String(value) : typeof value === "string" ? value.trim() : "";
  if (!/^[1-9]\d{0,7}$/.test(raw)) return null;
  const id = Number(raw);
  if (!Number.isSafeInteger(id) || (id >= 900 && id <= 999)) return null;
  return id;
}
/**
 * Adcash Display has a different zone ID from AutoTag czvp8ttfqo.
 * Never enable their 4-in-1 AutoTag (pop-under, interstitial, IPP,
 * slider) as if it were a fixed banner.
 */
export function parseAdcashDisplayZoneId(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const zoneId = value.trim();
  if (!/^[a-zA-Z0-9_-]{6,32}$/.test(zoneId)) return null;
  return zoneId === "czvp8ttfqo" ? null : zoneId;
}
export function parseInfolinksPid(value: unknown): number | null {
  const raw = typeof value === "number" ? String(value) : typeof value === "string" ? value.trim() : "";
  if (!/^[1-9]\d{0,11}$/.test(raw)) return null;
  const id = Number(raw);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

/**
 * Monetag "Other options -> Insert code" publishes only a safe <meta> name/content
 * pair. The owner must supply the exact dashboard token. Never accept an ad
 * script, service worker, HTML fragment, or untrusted tag attributes here.
 */
export function parseMonetagMetaValue(value: unknown, attribute: "name" | "content"): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  const valid = attribute === "name"
    ? /^[a-zA-Z0-9_.:-]{1,128}$/.test(trimmed)
    : /^[a-zA-Z0-9_.:+=/-]{1,256}$/.test(trimmed);
  return valid ? trimmed : null;
}

export function resolvePublicAdSettings(
  raw: Record<string, unknown> | null | undefined,
): PublicAdProviderSettings {
  if (!raw) return { ...DEFAULT_AD_PROVIDER_SETTINGS, enabledProviders: ["adsense"] };
  const enabledProviders = parseAdNetworks(raw.ad_networks_enabled, raw.ad_network_provider);
  return {
    provider: enabledProviders[0] ?? "off",
    enabledProviders,
    ezoicPlaceholderId: parseEzoicPlaceholderId(raw.ezoic_placeholder_id),
    ezoicApproved: raw.ezoic_account_approved === true,
    adsenseAccountApproved: raw.google_ad_account_approved === true,
    adsenseServingEnabled: raw.google_ad_enabled === true,
    adsenseSlotId: typeof raw.google_ad_slot_id === "string" && /^\d{9,11}$/.test(raw.google_ad_slot_id.trim())
      ? raw.google_ad_slot_id.trim() : null,
    monetagAccountApproved: raw.monetag_account_approved === true,
    hilltopBannerOnlyApproved: raw.hilltopads_banner_only_approved === true,
    adcashAccountApproved: raw.adcash_account_approved === true,
    adcashServingEnabled: raw.adcash_ads_enabled === true,
    adcashDisplayZoneId: parseAdcashDisplayZoneId(raw.adcash_display_zone_id),
    ezoicServingEnabled: raw.ezoic_ads_enabled === true,
    infolinksPid: raw.infolinks_pid == null || raw.infolinks_pid === ""
      ? DEFAULT_INFOLINKS_PID
      : parseInfolinksPid(raw.infolinks_pid),
    infolinksApproved: raw.infolinks_account_approved === true,
    infolinksServingEnabled: raw.infolinks_ads_enabled === true,
    monetagVerificationName: parseMonetagMetaValue(raw.monetag_verification_name, "name"),
    monetagVerificationContent: parseMonetagMetaValue(raw.monetag_verification_content, "content"),
  };
}

export function ezoicConnectionAllowed(pathname: string): boolean {
  const p = pathname.toLowerCase();
  if (p === "/" || p === "/play" || p === "/blog") return true;
  return p.startsWith("/blog/");
}

/** Infolinks auto-inserts formats; start only on /play, not all published articles. */
export function infolinksConnectionAllowed(pathname: string): boolean {
  return pathname.toLowerCase() === "/play";
}

export function ezoicMayServe(
  settings: Pick<PublicAdProviderSettings, "provider" | "ezoicPlaceholderId" | "ezoicApproved" | "ezoicServingEnabled"> &
    Partial<Pick<PublicAdProviderSettings, "enabledProviders">>,
  globalAdsEnabled: boolean,
  pathname: string,
): boolean {
  return (settings.enabledProviders?.includes("ezoic") ?? settings.provider === "ezoic") &&
    settings.ezoicApproved && settings.ezoicServingEnabled &&
    settings.ezoicPlaceholderId !== null && globalAdsEnabled && ezoicConnectionAllowed(pathname);
}

export function infolinksMayServe(
  settings: Pick<PublicAdProviderSettings, "enabledProviders" | "infolinksPid" | "infolinksApproved" | "infolinksServingEnabled">,
  globalAdsEnabled: boolean,
  pathname: string,
): boolean {
  return settings.enabledProviders.includes("infolinks") &&
    settings.infolinksApproved && settings.infolinksServingEnabled &&
    settings.infolinksPid !== null && globalAdsEnabled && infolinksConnectionAllowed(pathname);
}
