# REQUESTS — Spec 030 (cross-lane)

Format: `[open|done] <from lane> -> <to lane>: <file>: <change>`

- [done] POSITION -> COORD: src/routes/sessions.$sessionId.tsx: remove :99-100 imports and :1852-1865 mount — applied in Release A 0188d3dfe.
- [open] VENUE-MAP -> COORD: src/routes/sessions.$sessionId.tsx: replace the six mounts at :1995/:2006/:2012/:2021/:2034/:2190 with one <VenuePrayerSurface />; preserve isHost / isJoinedPlayer gates.
- [open] COMPASS -> COORD: src/routes/sessions.$sessionId.tsx: no new mount needed; the compass lives inside VenuePrayerSurface.
- [open] PERF -> COORD: src/routes/sessions.$sessionId.tsx: add staleTime/gcTime/placeholderData to all 8 useQuery, lazy-mount PremiumSessionMap.
- [open] PERF -> CREATE-MAP: src/routes/sessions.new.tsx: lazy-mount the venue map only while Basics is visible (CREATE-MAP is the sole writer).
