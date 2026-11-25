export type PushClientEvent =
  | "received"
  | "displayed"
  | "opened"
  | "clicked"
  | "route_resolved"
  | "route_failed";

/** Native shells load bundled assets, so relative URLs do not reach ILWIR. */
export function pushTrackingUrl(
  native = typeof window !== "undefined" &&
    Boolean(
      (
        window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }
      ).Capacitor?.isNativePlatform?.(),
    ),
): string {
  return native ? "https://ilwirsports.app/api/public/push-track" : "/api/public/push-track";
}
export async function recordPushClientEvent(data: unknown, type: PushClientEvent): Promise<void> {
  if (!data || typeof data !== "object") return;
  const row = data as Record<string, unknown>;
  if (
    typeof row.trackToken !== "string" ||
    !row.trackToken.startsWith("v2.") ||
    row.trackToken.length > 2048 ||
    typeof row.notificationId !== "string" ||
    typeof row.campaignId !== "string"
  )
    return;
  try {
    await fetch(pushTrackingUrl(), {
      method: "POST",
      credentials: "omit",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        notificationId: row.notificationId,
        campaignId: row.campaignId,
        trackToken: row.trackToken,
        type,
      }),
      keepalive: true,
    });
  } catch {
    /* Missing receipts remain unknown; never substitute success. */
  }
}
