/**
 * Spec037 A21 — customer-facing state derived only from the user's
 * server-authorized entitlement projection. The one-use ticket RPC is still
 * the sole download/consumption authority.
 */
export type LibraryAccessKind =
  | "available"
  | "unlimited"
  | "exhausted"
  | "revoked"
  | "expired"
  | "file_unavailable"
  | "unknown";

export type LibraryDisplayInput = {
  downloadsLeft?: number | null;
  unlimitedDownloads?: boolean;
  accessStatus?: string | null;
  expiresAt?: string | null;
  assetReady?: boolean;
  version?: number | null;
};

export type LibraryAccessPresentation = {
  kind: LibraryAccessKind;
  label: string;
  canDownload: boolean;
};

export function libraryAccessPresentation(
  item: LibraryDisplayInput,
  nowMs: number = Date.now(),
): LibraryAccessPresentation {
  if (item.accessStatus && item.accessStatus !== "active") {
    return { kind: "revoked", label: "Access revoked", canDownload: false };
  }
  if (
    item.expiresAt &&
    Number.isFinite(Date.parse(item.expiresAt)) &&
    Date.parse(item.expiresAt) <= nowMs
  ) {
    return { kind: "expired", label: "Access expired", canDownload: false };
  }
  if (item.assetReady === false || item.version === null) {
    return { kind: "file_unavailable", label: "File currently unavailable", canDownload: false };
  }
  // Unlimited is not inferred from NULL: the current ticket SQL refuses
  // NULL/zero limits. Only an explicit authoritative future flag could
  // truthfully label an entitlement unlimited.
  if (item.unlimitedDownloads === true) {
    return { kind: "unlimited", label: "Unlimited downloads", canDownload: true };
  }
  const left = item.downloadsLeft;
  if (typeof left !== "number" || !Number.isSafeInteger(left) || left < 0) {
    return { kind: "unknown", label: "Download allowance unavailable", canDownload: false };
  }
  if (left === 0) return { kind: "exhausted", label: "Download limit reached", canDownload: false };
  return {
    kind: "available",
    label: `${left} download${left === 1 ? "" : "s"} remaining`,
    canDownload: true,
  };
}

export function libraryTicketFailureCopy(reason: string | null | undefined): string {
  switch (reason) {
    case "revoked":
      return "Access was revoked. Refresh your library or contact support if this looks wrong.";
    case "asset_missing":
      return "The current file is unavailable. Please try again after the publisher restores it.";
    case "limit_reached":
      return "Download limit reached. Refresh for your current allowance.";
    case "unauthenticated":
      return "Your session expired. Sign in and retry.";
    case "not_owner":
    case "not_found":
      return "We couldn't verify access to this file. Refresh your library or contact support.";
    default:
      return "We couldn't open the download. Try again, or contact support if it continues.";
  }
}
