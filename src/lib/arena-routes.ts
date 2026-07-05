/**
 * Centralized Arena route detection.
 *
 * Every full-screen ILWIR Arena surface must match this predicate so the
 * global AdSlot, BottomNav, and any other chrome stay suppressed. Reuse
 * this — do NOT duplicate the regex inline in other files.
 *
 * Covers:
 *  - Session Arena:   /sessions/{id}/arena  (and the underscore file-route
 *                     variant /sessions_/{id}/arena if the router ever
 *                     surfaces it as-is)
 *  - Standalone:      /arena, /arena/*, /staff/arena, /staff/arena/*
 */
const ARENA_SESSION_RE = /^\/sessions_?\/[^/]+\/arena(\/|$)/;
const ARENA_STANDALONE_RE = /^\/(staff\/)?arena(\/|$)/;

export function isArenaRoute(pathname: string): boolean {
  return ARENA_SESSION_RE.test(pathname) || ARENA_STANDALONE_RE.test(pathname);
}

/** Alias for readability at call sites that talk about "surfaces". */
export const isArenaSurface = isArenaRoute;
