import pathlib, sys

ROOT = pathlib.Path('.')


def patch(path, old, new):
    p = ROOT / path
    s = p.read_text(encoding='utf-8')
    if old not in s:
        print('MISSING in', path, ':', old[:80].replace('\n', '\\n'))
        sys.exit(1)
    if s.count(old) != 1:
        print('NOT UNIQUE in', path, ':', s.count(old))
        sys.exit(1)
    s = s.replace(old, new)
    p.write_text(s, encoding='utf-8')
    print('patched', path)


# 1) PlayerAvatar: clickable avatar gets a 44x44 hit area while the visual size stays the same.
avatar_old = '''  return (
    <span className="relative inline-block" style={wrapperStyle}>
      <button
        type="button"
        onClick={handleOpen}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") handleOpen(e);
        }}
        aria-label={`Open profile of ${displayName ?? "player"}`}
        className={base}
        style={wrapperStyle}
      >
        {inner}
      </button>'''
avatar_new = '''  const hitSize = Math.max(size, 44);

  return (
    <span className="relative inline-block" style={wrapperStyle}>
      <button
        type="button"
        onClick={handleOpen}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") handleOpen(e);
        }}
        aria-label={`Open profile of ${displayName ?? "player"}`}
        className="absolute left-1/2 top-1/2 grid -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full bg-transparent p-0 outline-none focus-visible:ring-2 focus-visible:ring-emerald-glow focus-visible:ring-offset-2 focus-visible:ring-offset-onyx"
        style={{ width: hitSize, height: hitSize }}
      >
        <span className={base} style={wrapperStyle}>
          {inner}
        </span>
      </button>'''
patch('src/components/identity/PlayerAvatar.tsx', avatar_old, avatar_new)

# 2) PremiumSessionCard: distance chip link gets a 44px tall hit area, pill visual unchanged.
dist_old = '''            <Link
              to="/sessions/map"
              search={{ focus: s.id, mode: "discover" } as any}
              onClick={(e) => e.stopPropagation()}
              data-testid="card-distance"
              className="ml-auto inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-1 text-[10px] font-semibold uppercase tracking-[0.16em] transition active:scale-[0.96] hover:brightness-110"
              style={{
                background: "color-mix(in oklab, var(--card-core) 14%, transparent)",
                color: "var(--card-glow-ink, var(--card-glow))",
                boxShadow: "inset 0 0 0 1px color-mix(in oklab, var(--card-glow) 28%, transparent)",
              }}
              aria-label={t("sessions.card.showOnMap", { distance: distanceLabel })}
              title={distanceLabel}
            >
              {distanceLabel}
              <ChevronRight className="h-3 w-3" />
            </Link>'''
dist_new = '''            <Link
              to="/sessions/map"
              search={{ focus: s.id, mode: "discover" } as any}
              onClick={(e) => e.stopPropagation()}
              data-testid="card-distance"
              className="ml-auto inline-flex min-h-11 shrink-0 items-center justify-center rounded-full px-1 text-[10px] font-semibold uppercase tracking-[0.16em] transition active:scale-[0.96] hover:brightness-110"
              aria-label={t("sessions.card.showOnMap", { distance: distanceLabel })}
              title={distanceLabel}
            >
              <span
                className="inline-flex items-center gap-1 rounded-full px-2 py-1"
                style={{
                  background: "color-mix(in oklab, var(--card-core) 14%, transparent)",
                  color: "var(--card-glow-ink, var(--card-glow))",
                  boxShadow: "inset 0 0 0 1px color-mix(in oklab, var(--card-glow) 28%, transparent)",
                }}
              >
                {distanceLabel}
                <ChevronRight className="h-3 w-3" />
              </span>
            </Link>'''
patch('src/components/cards/PremiumSessionCard.tsx', dist_old, dist_new)

# 3) PremiumSessionCard: host row wrapper no longer clips the avatar hit area.
host_old = '''              <span className="min-w-0 flex-1 truncate">
                <PlayerChip'''
host_new = '''              <span className="min-w-0 flex-1">
                <PlayerChip'''
patch('src/components/cards/PremiumSessionCard.tsx', host_old, host_new)

print('done')
