/**
 * ClubFixtureHeader — `[ Crest A ] vs [ Crest B ]` for club-vs-club sessions.
 *
 * Renders ONLY when the session carries a real fixture (both clubs resolved).
 * Crests fall back to initials on the club's brand surface; reduced-motion
 * safe; no invented data — a missing crest is an initials tile, never a fake
 * logo.
 */
type ClubLite = { id: string; name: string; logo_url: string | null };

function Crest({ club, side }: { club: ClubLite | null; side: "home" | "away" }) {
  const initials = (club?.name ?? side).slice(0, 2).toUpperCase();
  return (
    <div className="flex flex-col items-center gap-1.5">
      {club?.logo_url ? (
        <img
          src={club.logo_url}
          alt={`${club.name} crest`}
          className="h-16 w-16 rounded-2xl border border-border object-cover"
          loading="lazy"
        />
      ) : (
        <div
          aria-hidden
          className="flex h-16 w-16 items-center justify-center rounded-2xl border border-border bg-gradient-onyx font-display text-lg font-black text-emerald-200/70"
        >
          {initials}
        </div>
      )}
      <span className="max-w-[110px] truncate text-center text-xs font-semibold text-emerald-50">
        {club?.name ?? side.toUpperCase()}
      </span>
    </div>
  );
}

export function ClubFixtureHeader({
  fixture,
}: {
  fixture: {
    home: ClubLite | null;
    away: ClubLite | null;
    sides: Record<string, "home" | "away" | "neutral"> | null;
  } | null;
}) {
  if (!fixture?.home || !fixture?.away) return null;
  const counts = { home: 0, away: 0, neutral: 0 };
  if (fixture.sides) {
    for (const side of Object.values(fixture.sides)) {
      counts[side] = (counts[side] ?? 0) + 1;
    }
  }
  return (
    <section
      aria-label="Club challenge"
      data-testid="club-fixture-header"
      className="px-5 pt-4"
    >
      <div className="flex items-center justify-between gap-3 rounded-3xl border border-border bg-gradient-onyx p-5 shadow-elegant">
        <Crest club={fixture.home} side="home" />
        <div className="flex flex-col items-center gap-1">
          <span className="rounded-full border border-emerald-400/30 bg-emerald-500/10 px-3 py-1 text-[10px] font-bold uppercase tracking-[0.22em] text-emerald-200">
            Club Challenge
          </span>
          <span className="font-display text-2xl font-black text-emerald-100" role="text">
            vs
          </span>
          <span className="text-[11px] text-emerald-200/50">
            {fixture.sides
              ? `${counts.home ?? 0} home · ${counts.away ?? 0} away`
              : "rosters forming"}
          </span>
        </div>
        <Crest club={fixture.away} side="away" />
      </div>
    </section>
  );
}
