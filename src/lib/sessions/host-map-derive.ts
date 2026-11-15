/**
 * Host map is NOT a nearby search: own sessions must remain visible even when
 * private, outside a radius, or outside the discovery seven-day window.
 */
export type HostMapSession = {
  id: string;
  host_id: string;
  start_at: string;
  end_at?: string | null;
  status?: string | null;
  lat?: number | null;
  lng?: number | null;
};

export function eligibleHostedMapSessions<T extends HostMapSession>(
  rows: ReadonlyArray<T>,
  hostId: string,
  nowMs: number = Date.now(),
): T[] {
  return rows.filter((session) => {
    if (session.host_id !== hostId || ["cancelled", "completed"].includes(session.status ?? "")) return false;
    const startMs = Date.parse(session.start_at);
    if (!Number.isFinite(startMs)) return false;
    // Keep in-progress matches, with the existing My Sessions 3h fallback
    // for historical rows lacking an end timestamp.
    const endMs = session.end_at ? Date.parse(session.end_at) : startMs + 3 * 60 * 60 * 1000;
    return Number.isFinite(endMs) && endMs >= nowMs;
  });
}

export function hostedMapLocations<T extends Pick<HostMapSession, "lat" | "lng">>(
  rows: ReadonlyArray<T>,
): T[] {
  return rows.filter((session) =>
    typeof session.lat === "number" &&
    Number.isFinite(session.lat) &&
    Math.abs(session.lat) <= 90 &&
    typeof session.lng === "number" &&
    Number.isFinite(session.lng) &&
    Math.abs(session.lng) <= 180,
  );
}
