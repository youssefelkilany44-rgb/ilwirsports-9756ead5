/**
 * Prayer TZ Debug — client-side simulator for the shared next-prayer selection
 * used by PremiumSessionMap + PrayerContextPanel. Lets us exercise DST
 * transitions, midnight-crossing kickoffs and reminder-window boundaries
 * without touching production data.
 *
 * Staff/dev use only. Selection helpers come from `src/lib/prayer-next.ts` so
 * this UI proves the same logic the production surfaces render.
 */
import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import {
  selectNextPrayer,
  selectPrayerBeforeKickoff,
  matchedReminderWindow,
  formatMinutesGap,
  to12h,
  tzShortName,
  PRAYER_ORDER,
  type PrayerName,
} from "@/lib/prayer-next";
import { NextPrayerLine } from "@/components/sessions/NextPrayerLine";

export const Route = createFileRoute("/admin/prayer-tz-debug")({
  head: () => ({
    meta: [
      { title: "Prayer TZ Debug · Admin · ILWIR" },
      { name: "robots", content: "noindex,nofollow" },
    ],
  }),
  component: PrayerTzDebug,
});

type Scenario = {
  label: string;
  tz: string;
  kickoffLocal: string; // "YYYY-MM-DDTHH:mm"
  todayTimings: Record<PrayerName, string>;
  prevTimings: Record<PrayerName, string>;
  note: string;
};

const SCENARIOS: Scenario[] = [
  {
    label: "KL 1:15 AM kickoff (Isha from previous day)",
    tz: "Asia/Kuala_Lumpur",
    kickoffLocal: "2026-04-01T01:15",
    prevTimings: { Fajr: "05:56", Dhuhr: "13:15", Asr: "16:31", Maghrib: "19:22", Isha: "20:31" },
    todayTimings: { Fajr: "05:55", Dhuhr: "13:15", Asr: "16:31", Maghrib: "19:22", Isha: "20:31" },
    note: "Selection must reach into the previous venue-local day to pick 20:31 Isha; delta ≈ 4h 44m before kickoff.",
  },
  {
    label: "US spring-forward: LA 20:00, Sun Mar 8 2026",
    tz: "America/Los_Angeles",
    kickoffLocal: "2026-03-08T20:00",
    prevTimings: { Fajr: "05:20", Dhuhr: "12:12", Asr: "15:32", Maghrib: "18:52", Isha: "20:07" },
    todayTimings: { Fajr: "06:18", Dhuhr: "13:11", Asr: "16:31", Maghrib: "19:53", Isha: "21:08" },
    note: "DST jumps LA from UTC-8 → UTC-7 at 2 AM. Maghrib (19:53) is before 20:00 kickoff; delta ≈ 7m.",
  },
  {
    label: "T-45m reminder-window boundary",
    tz: "Asia/Kuala_Lumpur",
    kickoffLocal: nowPlusMinutes(45),
    prevTimings: { Fajr: "05:55", Dhuhr: "13:15", Asr: "16:31", Maghrib: "19:22", Isha: "20:31" },
    todayTimings: { Fajr: "05:55", Dhuhr: "13:15", Asr: "16:31", Maghrib: "19:22", Isha: "20:31" },
    note: "Kickoff set 45 min from now — matchedReminderWindow() should read T-45m.",
  },
  {
    label: "Sydney 06:30 Fajr edge",
    tz: "Australia/Sydney",
    kickoffLocal: "2026-06-14T06:30",
    prevTimings: { Fajr: "05:34", Dhuhr: "11:53", Asr: "14:17", Maghrib: "16:53", Isha: "18:15" },
    todayTimings: { Fajr: "05:35", Dhuhr: "11:53", Asr: "14:17", Maghrib: "16:53", Isha: "18:15" },
    note: "Fajr 05:35 is within 6h before 06:30 kickoff; selection should be Fajr ~55m before.",
  },
];

function nowPlusMinutes(mins: number): string {
  const d = new Date(Date.now() + mins * 60_000);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function parseLocalAsUtcInTz(dateTimeLocal: string, tz: string): Date {
  // Reuse zonedWallToUtcMs semantics by re-implementing inline (same math).
  const m = dateTimeLocal.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/);
  if (!m) return new Date(NaN);
  const y = +m[1],
    mo = +m[2],
    d = +m[3],
    hh = +m[4],
    mm = +m[5];
  const utcGuess = Date.UTC(y, mo - 1, d, hh, mm, 0);
  try {
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone: tz,
      hour12: false,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    }).formatToParts(new Date(utcGuess));
    const g = (t: string) => Number(parts.find((p) => p.type === t)?.value ?? 0);
    const asIfLocal = Date.UTC(
      g("year"),
      g("month") - 1,
      g("day"),
      g("hour") === 24 ? 0 : g("hour"),
      g("minute"),
      g("second"),
    );
    return new Date(utcGuess - (asIfLocal - utcGuess));
  } catch {
    return new Date(utcGuess);
  }
}

function PrayerTzDebug() {
  const [scenarioIdx, setScenarioIdx] = useState(0);
  const s = SCENARIOS[scenarioIdx];
  const [tz, setTz] = useState(s.tz);
  const [kickoffLocal, setKickoffLocal] = useState(s.kickoffLocal);
  const [today, setToday] = useState<Record<PrayerName, string>>(s.todayTimings);
  const [prev, setPrev] = useState<Record<PrayerName, string>>(s.prevTimings);

  const applyScenario = (idx: number) => {
    const sc = SCENARIOS[idx];
    setScenarioIdx(idx);
    setTz(sc.tz);
    setKickoffLocal(sc.kickoffLocal);
    setToday(sc.todayTimings);
    setPrev(sc.prevTimings);
  };

  const kickoff = useMemo(() => parseLocalAsUtcInTz(kickoffLocal, tz), [kickoffLocal, tz]);
  const kickoffValid = !Number.isNaN(kickoff.getTime());

  const beforeKickoff = useMemo(
    () => (kickoffValid ? selectPrayerBeforeKickoff(today, prev, kickoff, tz) : null),
    [today, prev, kickoff, tz, kickoffValid],
  );
  const nextAfterKickoff = useMemo(
    () => (kickoffValid ? selectNextPrayer(today, kickoff, tz) : null),
    [today, kickoff, tz, kickoffValid],
  );
  const minsUntil = useMemo(() => {
    if (!kickoffValid) return null;
    return Math.round((kickoff.getTime() - Date.now()) / 60_000);
  }, [kickoff, kickoffValid]);
  const window = minsUntil != null ? matchedReminderWindow(minsUntil) : null;

  return (
    <main className="mx-auto max-w-3xl px-5 py-8 text-pearl">
      <header className="mb-6">
        <h1 className="font-display text-2xl font-bold">Prayer TZ debug</h1>
        <p className="mt-1 text-xs text-mist">
          Client-side simulator for the shared next-prayer selection. Same helpers power the map
          chip and the host prayer-context panel.
        </p>
      </header>

      <section aria-label="Scenarios" className="mb-6 flex flex-wrap gap-2">
        {SCENARIOS.map((sc, i) => (
          <button
            key={sc.label}
            type="button"
            onClick={() => applyScenario(i)}
            className={`rounded-full border px-3 py-1.5 text-[11px] font-medium ${
              i === scenarioIdx
                ? "border-emerald-core/60 bg-emerald-core/15 text-emerald-glow"
                : "border-white/15 bg-white/5 text-mist hover:text-pearl"
            }`}
          >
            {sc.label}
          </button>
        ))}
      </section>

      <section className="grid gap-4 rounded-2xl border border-white/10 bg-white/5 p-4 sm:grid-cols-2">
        <label className="text-xs">
          <span className="mb-1 block text-mist">Venue IANA tz</span>
          <input
            value={tz}
            onChange={(e) => setTz(e.target.value)}
            className="w-full rounded-lg border border-white/15 bg-black/40 px-2 py-1.5 text-sm"
            placeholder="Asia/Kuala_Lumpur"
          />
          <span className="mt-1 block text-[10px] text-mist">Short: {tzShortName(tz) || "—"}</span>
        </label>
        <label className="text-xs">
          <span className="mb-1 block text-mist">Kickoff (venue-local)</span>
          <input
            type="datetime-local"
            value={kickoffLocal}
            onChange={(e) => setKickoffLocal(e.target.value)}
            className="w-full rounded-lg border border-white/15 bg-black/40 px-2 py-1.5 text-sm"
          />
          <span className="mt-1 block text-[10px] text-mist">
            UTC: {kickoffValid ? kickoff.toISOString() : "—"}
          </span>
        </label>

        {(["Today", "Previous day"] as const).map((label, ci) => {
          const state = ci === 0 ? today : prev;
          const setter = ci === 0 ? setToday : setPrev;
          return (
            <fieldset key={label} className="col-span-full">
              <legend className="mb-2 text-[10px] font-bold uppercase tracking-wider text-mist">
                {label} timings ({tz})
              </legend>
              <div className="grid grid-cols-5 gap-2">
                {PRAYER_ORDER.map((p) => (
                  <label key={p} className="text-xs">
                    <span className="mb-1 block text-mist">{p}</span>
                    <input
                      value={state[p] ?? ""}
                      onChange={(e) => setter({ ...state, [p]: e.target.value })}
                      placeholder="HH:mm"
                      className="w-full rounded-lg border border-white/15 bg-black/40 px-2 py-1.5 text-center text-sm tabular-nums"
                    />
                  </label>
                ))}
              </div>
            </fieldset>
          );
        })}
      </section>

      <p className="mt-3 rounded-xl border border-amber-300/20 bg-amber-300/5 p-3 text-[11px] text-amber-100/90">
        Scenario note: {s.note}
      </p>

      <section aria-label="Result" className="mt-6 space-y-4">
        <div className="rounded-2xl border border-emerald-core/30 bg-emerald-core/5 p-4">
          <h2 className="mb-2 text-[10px] font-bold uppercase tracking-wider text-emerald-glow">
            Prayer before kickoff (server-parity)
          </h2>
          {beforeKickoff ? (
            <NextPrayerLine
              variant="inline"
              name={beforeKickoff.name}
              timeHHmm={beforeKickoff.at}
              tz={tz}
              deltaMode="before-kickoff"
              deltaMinutes={beforeKickoff.minsBefore}
            />
          ) : (
            <p className="text-xs text-mist">No prayer within 6h before kickoff.</p>
          )}
        </div>

        <div className="rounded-2xl border border-white/10 bg-white/5 p-4">
          <h2 className="mb-2 text-[10px] font-bold uppercase tracking-wider text-mist">
            Next prayer after kickoff (map-parity)
          </h2>
          {nextAfterKickoff ? (
            <NextPrayerLine
              variant="inline"
              name={nextAfterKickoff.name}
              timeHHmm={nextAfterKickoff.at}
              tz={tz}
              deltaMode="until"
              deltaMinutes={nextAfterKickoff.mins}
              anchoredToSession
            />
          ) : (
            <p className="text-xs text-mist">No forthcoming prayer in today's timings.</p>
          )}
        </div>

        <div className="rounded-2xl border border-white/10 bg-white/5 p-4 text-xs">
          <h2 className="mb-2 text-[10px] font-bold uppercase tracking-wider text-mist">
            Reminder window
          </h2>
          <p className="text-pearl">
            Minutes from now → kickoff:{" "}
            <span className="tabular-nums">
              {minsUntil != null
                ? `${minsUntil}m (${formatMinutesGap(Math.abs(minsUntil))}${minsUntil < 0 ? " ago" : ""})`
                : "—"}
            </span>
          </p>
          <p className="mt-1 text-pearl">
            matchedReminderWindow():{" "}
            <span className="font-semibold text-emerald-glow">{window ?? "none"}</span>
          </p>
          <p className="mt-2 text-[10px] text-mist">
            Windows: T-90m = (75, 105], T-60m = (50, 75], T-45m = [30, 50].
          </p>
        </div>

        <details className="rounded-2xl border border-white/10 bg-white/5 p-4 text-[11px] text-mist">
          <summary className="cursor-pointer text-pearl">Raw HH:mm → 12h check</summary>
          <ul className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1 tabular-nums">
            {PRAYER_ORDER.map((p) => (
              <li key={p}>
                <span className="w-16 inline-block">{p}</span>
                today {today[p] || "—"} → {to12h(today[p])} · prev {prev[p] || "—"} →{" "}
                {to12h(prev[p])}
              </li>
            ))}
          </ul>
        </details>
      </section>
    </main>
  );
}
