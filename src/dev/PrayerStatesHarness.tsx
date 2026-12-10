/**
 * DEV-ONLY harness for the prayer card states. Never shipped: the route that
 * imports it does so inside `import.meta.env.DEV`, so a production build has
 * no reference to this module and Rollup drops it from the graph.
 *
 * It renders the real PlayerPrayerCard inside a small session-shaped shell so a
 * screenshot shows which screen the card belongs to. The card still fetches
 * its own data, so scripts/prayer-states-harness.mjs intercepts the server
 * function response to force the three states.
 */
import { PlayerPrayerCard } from "@/components/sessions/PlayerPrayerCard";

const STATE_COPY: Record<string, { label: string; note: string }> = {
  official: {
    label: "Pinned official answer",
    note: "JAKIM resolves for this venue and day. No chip beside the time.",
  },
  calculated: {
    label: "Pinned calculated answer",
    note: "Calculated fallback. The Estimated chip sits beside the time.",
  },
  cannot: {
    label: "Cannot check",
    note: "No window resolved. The card says it cannot check, not a made-up time.",
  },
};

export default function PrayerStatesHarness() {
  const state = new URLSearchParams(window.location.search).get("state") ?? "official";
  const copy = STATE_COPY[state] ?? STATE_COPY.official;
  return (
    <div className="min-h-screen bg-[#0A0A0A] text-white">
      <header className="border-b border-white/10 px-6 py-4">
        <p className="text-xs uppercase tracking-widest text-white/50">ILWIR SPORTS · session</p>
        <h1 className="text-lg font-semibold">Saturday Night Futsal</h1>
        <p className="text-sm text-white/60">Arena Sukan KL · Sat 12 Dec · 9:00–11:00 PM MYT</p>
      </header>
      <main className="mx-auto max-w-2xl space-y-4 px-6 py-6">
        <p className="text-xs uppercase tracking-widest text-amber-300/80">
          harness state: {copy.label}
        </p>
        <p className="text-xs text-white/50">{copy.note}</p>
        <PlayerPrayerCard
          sessionId="527dda96-a25f-4c33-8c83-a3e9cfeeea6b"
          lat={3.193}
          lng={101.717}
          startAt="2026-12-12T13:00:00.000Z"
        />
      </main>
    </div>
  );
}
