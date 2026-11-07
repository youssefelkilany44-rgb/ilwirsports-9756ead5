/** Peak hourly rain probability near the *venue*, not a route forecast.
 * Open-Meteo time stamps and probability samples must be validated upstream. */
export type RainWindow = {
  peakHourlyPercent: number;
  firstSampleIso: string;
  lastSampleIso: string;
  kind: "arrival" | "match";
  label: string;
};

export function selectVenueRainWindow(
  hourly: { time: string[]; precipitation_probability: number[] } | null,
  startAt: string | null | undefined,
  endAt: string | null | undefined,
  outdoor: boolean,
): RainWindow | null {
  if (!hourly || !startAt || !Array.isArray(hourly.time) ||
      !Array.isArray(hourly.precipitation_probability)) return null;
  const kickoff = new Date(startAt).getTime();
  if (!Number.isFinite(kickoff)) return null;
  const finishValue = endAt ? new Date(endAt).getTime() : NaN;
  const finish = Number.isFinite(finishValue) && finishValue > kickoff
    ? finishValue : kickoff + 2 * 60 * 60_000;
  // Indoor: only the hour BEFORE kickoff, when the player is approaching the
  // venue. Outdoor: scheduled playing window. This is venue weather only;
  // it cannot truthfully predict the player's arbitrary journey route.
  const from = outdoor ? kickoff : kickoff - 60 * 60_000;
  const through = outdoor ? finish : kickoff;
  const samples: Array<{ at: number; percent: number }> = [];
  for (let i = 0; i < hourly.time.length; i++) {
    const at = new Date(hourly.time[i]).getTime();
    const pct = hourly.precipitation_probability[i];
    if (!Number.isFinite(at) || at < from || at > through) continue;
    if (typeof pct !== "number" || !Number.isFinite(pct) || pct < 0 || pct > 100) continue;
    samples.push({ at, percent: pct });
  }
  if (!samples.length) return null;
  samples.sort((a, b) => a.at - b.at);
  return {
    peakHourlyPercent: Math.round(Math.max(...samples.map((s) => s.percent))),
    firstSampleIso: new Date(samples[0]!.at).toISOString(),
    lastSampleIso: new Date(samples[samples.length - 1]!.at).toISOString(),
    kind: outdoor ? "match" : "arrival",
    label: outdoor ? "During outdoor play" : "Approaching indoor venue",
  };
}
