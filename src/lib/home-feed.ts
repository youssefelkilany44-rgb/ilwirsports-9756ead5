// Pure helpers for normalizing the home feed payload. No side effects so this
// is easy to unit-test independently from the route component.

export type PostSessionRecap = {
  id: string;
  title: string;
  slug: string | null;
  endAt: string;
  role: "host" | "attended";
  alreadyReviewed: boolean;
};

export type HomeFeedSession = {
  id: string;
  title?: string | null;
  venue_name?: string | null;
  venue_address?: string | null;
  start_at: string;
  capacity?: number | null;
  fee_cents?: number | null;
  currency?: string | null;
  status?: string | null;
  sports?: { name?: string | null; slug?: string | null } | null;
};

export type HomeFeed = {
  sessions: HomeFeedSession[];
  joinedCounts: Record<string, number>;
  preferredDistanceKm: number | null;
  liveCount: number;
  liveSessionId: string | null;
  clubs: any[];
  products: any[];
  sponsors: any[];
  whatsapp: any[];
  profile: { display_name?: string | null } | null;
  latestPostSessionRecap: PostSessionRecap | null;
  stats: {
    sessions: number | null;
    mvps: number | null;
    clubs: number | null;
    /** 021 FR-003 — the APP-WIDE public open-session count. Never the viewer's joined count. */
    openSessions: number | null;
    /** 021 FR-004 — why openSessions is null or stale: a failed read, or a last-good value past TTL. */
    openSessionsState: "error" | "stale" | null;
    /** Historical sessions hosted worldwide, distinct from validated sessions. */
    hostedSessions: number | null;
    hostedSessionsState: "error" | "stale" | null;
    /** Attendance-validated public session count, not raw hosted/open sessions. */
    validatedSessions: number | null;
    validatedSessionsState: "error" | "stale" | null;
  };
  featuredTournament: {
    id: string;
    name?: string | null;
    starts_at: string;
    banner_url?: string | null;
  } | null;
};

const EMPTY: HomeFeed = {
  sessions: [],
  joinedCounts: {},
  preferredDistanceKm: null,
  liveCount: 0,
  liveSessionId: null,
  clubs: [],
  products: [],
  sponsors: [],
  whatsapp: [],
  profile: null,
  latestPostSessionRecap: null,
  stats: {
    sessions: null,
    mvps: null,
    clubs: null,
    openSessions: null,
    openSessionsState: null,
    hostedSessions: null,
    hostedSessionsState: null,
    validatedSessions: null,
    validatedSessionsState: null,
  },
  featuredTournament: null,
};

const arr = (v: unknown): any[] => (Array.isArray(v) ? v : []);
const num = (v: unknown, d = 0): number => (typeof v === "number" && Number.isFinite(v) ? v : d);
const count = (v: unknown): number | null =>
  typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : null;

/**
 * Normalize an arbitrary/partial response into a fully-shaped HomeFeed,
 * filling missing fields and dropping rows that lack a usable `id`.
 */
export function normalizeHomeFeed(raw: unknown): HomeFeed {
  if (!raw || typeof raw !== "object") return { ...EMPTY };
  const r = raw as Record<string, unknown>;

  const sessions = arr(r.sessions).filter(
    (s) => s && typeof s === "object" && (s as any).id && (s as any).start_at,
  );

  const stats = (r.stats && typeof r.stats === "object" ? r.stats : {}) as Record<string, unknown>;
  const profile =
    r.profile && typeof r.profile === "object" ? (r.profile as HomeFeed["profile"]) : null;

  const recapRaw = r.latestPostSessionRecap;
  const recap =
    recapRaw && typeof recapRaw === "object" ? (recapRaw as Record<string, unknown>) : null;
  const latestPostSessionRecap =
    recap &&
    typeof recap.id === "string" &&
    typeof recap.title === "string" &&
    typeof recap.endAt === "string" &&
    (typeof recap.slug === "string" || recap.slug === null) &&
    typeof recap.alreadyReviewed === "boolean" &&
    (recap.role === "host" || recap.role === "attended")
      ? (recap as PostSessionRecap)
      : null;

  const ft = r.featuredTournament;
  const featuredTournament =
    ft && typeof ft === "object" && (ft as any).id && (ft as any).starts_at
      ? (ft as HomeFeed["featuredTournament"])
      : null;

  const rawJoined = (
    r.joinedCounts && typeof r.joinedCounts === "object" ? r.joinedCounts : {}
  ) as Record<string, unknown>;
  const joinedCounts: Record<string, number> = {};
  for (const [k, v] of Object.entries(rawJoined)) {
    if (typeof v === "number" && Number.isFinite(v) && v >= 0) joinedCounts[k] = Math.floor(v);
  }

  return {
    sessions,
    joinedCounts,
    preferredDistanceKm:
      typeof r.preferredDistanceKm === "number" && Number.isFinite(r.preferredDistanceKm)
        ? r.preferredDistanceKm
        : null,
    liveCount: num(r.liveCount),
    liveSessionId: typeof r.liveSessionId === "string" ? r.liveSessionId : null,
    clubs: arr(r.clubs).filter((c) => c && (c as any).id),
    products: arr(r.products).filter((p) => p && (p as any).id),
    sponsors: arr(r.sponsors).filter((s) => s && (s as any).id),
    whatsapp: arr(r.whatsapp).filter((w) => w && (w as any).id),
    profile,
    latestPostSessionRecap,
    stats: {
      sessions: count(stats.sessions),
      mvps: count(stats.mvps),
      clubs: count(stats.clubs),
      openSessions: count(stats.openSessions),
      openSessionsState:
        stats.openSessionsState === "error" || stats.openSessionsState === "stale"
          ? stats.openSessionsState
          : null,
      hostedSessions: count(stats.hostedSessions),
      hostedSessionsState:
        stats.hostedSessionsState === "error" || stats.hostedSessionsState === "stale"
          ? stats.hostedSessionsState
          : null,
      validatedSessions: count(stats.validatedSessions),
      validatedSessionsState:
        stats.validatedSessionsState === "error" || stats.validatedSessionsState === "stale"
          ? stats.validatedSessionsState
          : null,
    },
    featuredTournament,
  };
}
