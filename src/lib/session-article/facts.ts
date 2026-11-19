import { defaultFormation, formationsFor, type Formation } from "@/lib/lineup/formations";

export type SessionArticleFaq = { question: string; answer: string };

/** FR-021 item 5: formation shape for football and futsal only. Null for every other sport. */
export type SessionArticleFormation = {
  name: string;
  source: "saved" | "default";
  playersPerSide: number;
  positions: string[];
  teamCount: number | null;
};

export type SessionArticleFacts = {
  session: {
    id: string;
    title: string;
    slug: string | null;
    sport: string | null;
    format: string | null;
    startAt: string | null;
    startAtDisplay: string | null;
    endAt: string | null;
    isEnded: boolean;
    isPublic: boolean;
    isCancelled: boolean;
    isQa: boolean;
    minSkill: string | null;
    gender: string | null;
    feeCents: number | null;
    feeLabel: string | null;
    currency: string | null;
    capacity: number | null;
    formationGuide: string | null;
  };
  venue: {
    name: string | null;
    address: string | null;
    city: string | null;
    mapUrl: string | null;
    prayerInfo: string | null;
  };
  counts: {
    booked: number | null;
    spotsLeft: number | null;
    verifiedCheckIns: number | null;
  };
  host: { displayName: string | null; sessionsHosted: number | null };
  venueHistory: {
    pastSessionCount: number | null;
    sports: string[];
    upcomingSessions: Array<{ title: string; slug: string; sport: string | null; startAt: string | null }>;
  };
  reviews: { visibleConsentedCount: number | null; averageStars: number | null };
  recap: {
    attendanceCount: number | null;
    mvpRecorded: boolean;
    hostWriteupWordCount: number | null;
    photoCount: number | null;
  };
  formation: SessionArticleFormation | null;
};

type UnknownRecord = Record<string, unknown>;

function record(value: unknown): UnknownRecord {
  return value !== null && typeof value === "object" ? (value as UnknownRecord) : {};
}

function text(value: unknown, maxLength = 500): string | null {
  if (typeof value !== "string") return null;
  const safe = value
    .replace(/[\w.+-]+@[\w.-]+\.[a-z]{2,}/gi, "")
    .replace(/(?<!\w)\+?\d[\d\s().-]{6,}\d(?!\w)/g, "")
    .replace(/[<>]/g, "")
    .trim()
    .slice(0, maxLength)
    .trim();
  return safe || null;
}

function nonNegativeCount(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const parsed = typeof value === "number" ? value : Number(value);
  return Number.isFinite(parsed) && parsed >= 0 ? Math.floor(parsed) : null;
}

function feeLabel(cents: number | null, currencyValue: unknown): string | null {
  if (cents === null) return null;
  if (cents === 0) return "Free";
  const currency = text(currencyValue, 8)?.toUpperCase();
  if (!currency || !/^[A-Z]{3}$/.test(currency)) return null;
  const amount = (cents / 100).toFixed(2);
  return currency === "MYR" ? `RM${amount}` : `${currency} ${amount}`;
}
function safeSlug(value: unknown): string | null {
  const slug = text(value, 120)?.toLowerCase() ?? null;
  return slug && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) ? slug : null;
}

function safeMapUrl(value: unknown): string | null {
  const candidate = text(value, 1000);
  if (!candidate) return null;
  try {
    const url = new URL(candidate);
    return url.protocol === "https:" ? url.toString() : null;
  } catch {
    return null;
  }
}

const LINEUP_SPORTS = ["Football", "Futsal"] as const;

function formationFacts(
  sport: string | null,
  format: string | null,
  lineupValue: unknown,
): SessionArticleFormation | null {
  if (!sport || !format) return null;
  const canonical = LINEUP_SPORTS.find((name) => name.toLowerCase() === sport.toLowerCase());
  if (!canonical) return null;
  const options: readonly Formation[] = formationsFor(canonical, format);
  if (!options.length) return null;
  const lineup = record(lineupValue);
  const savedName = text(lineup.formation, 20);
  const saved = savedName ? options.find((item) => item.name === savedName) ?? null : null;
  const chosen: Formation | null = saved ?? defaultFormation(canonical, format);
  if (!chosen) return null;
  const rawTeams = lineup.teamCount;
  const teamCount =
    typeof rawTeams === "number" && Number.isInteger(rawTeams) && rawTeams >= 2 && rawTeams <= 4 ? rawTeams : null;
  return {
    name: chosen.name,
    source: saved ? "saved" : "default",
    playersPerSide: chosen.slots.length,
    positions: chosen.slots.map((slot) => slot.label),
    teamCount,
  };
}

function malaysiaDateTime(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return null;
  return new Intl.DateTimeFormat("en-MY", {
    timeZone: "Asia/Kuala_Lumpur",
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}
function wordCount(value: unknown): number | null {
  if (value === null || value === undefined) return null;
  const safe = text(value, 20_000);
  return safe ? safe.split(/\s+/).filter(Boolean).length : 0;
}

/** Builds an allow-listed article payload. Reviewer and attendee identity fields never enter it. */
export function buildSessionArticleFacts(
  sessionValue: unknown,
  venueValue: unknown,
  countsValue: unknown,
  venueHistoryValue: unknown,
  reviewsValue: unknown,
  recapValue: unknown,
  lineupValue: unknown = null,
): SessionArticleFacts {
  const session = record(sessionValue);
  const venue = record(venueValue);
  const counts = record(countsValue);
  const history = record(venueHistoryValue);
  const recap = record(recapValue);
  const sessionStatus = String(session.status ?? "").toLowerCase();
  const visibility = String(session.visibility ?? "").toLowerCase();
  const booked = nonNegativeCount(counts.booked);
  const rawCapacity = session.capacity;
  const capacity = typeof rawCapacity === "number" && Number.isFinite(rawCapacity) && rawCapacity >= 0
    ? Math.floor(rawCapacity)
    : null;
  const rawFee = session.fee_cents;
  const feeCents = typeof rawFee === "number" && Number.isFinite(rawFee) && rawFee >= 0
    ? Math.floor(rawFee)
    : null;
  const verifiedCheckIns = nonNegativeCount(counts.verified_check_ins ?? recap.attendance_count);
  const reviews = Array.isArray(reviewsValue) ? reviewsValue.map(record) : [];
  // Match the public recap/IndexNow evidence rule: unverified or non-consented
  // reviews may be displayed through their own policy, but cannot make a
  // session story eligible for search indexing or raise its aggregate rating.
  const publicReviews = reviews.filter(
    (review) => review.status === "visible" && review.consent_public === true
      && review.verified_attendance === true && review.reviewer_kind === "verified",
  );
  const stars = publicReviews
    .map((review) => review.stars)
    .filter((value): value is number => typeof value === "number" && Number.isFinite(value) && value >= 1 && value <= 5);
  const upcoming = Array.isArray(history.upcoming_sessions) ? history.upcoming_sessions : [];
  const upcomingSessions = upcoming.flatMap((value) => {
    const item = record(value);
    const slug = safeSlug(item.slug);
    const title = text(item.title, 160);
    if (!slug || !title) return [];
    return [{ title, slug, sport: text(item.sport, 80), startAt: text(item.start_at, 80) }];
  });
  const endAt = text(session.end_at, 80);
  const isEnded = session.is_ended === true || sessionStatus === "completed";
  const prayerInfo = venue.prayer_info_verified === true ? text(venue.prayer_info, 300) : null;
  const recapText = recap.host_write_up ?? recap.host_writeup ?? recap.recap_text;
  const mvpRecorded = recap.mvp_recorded === true || Boolean(recap.mvp_user_id || recap.mvp_name);
  const rawHostedSessions = counts.hosted_sessions;

  return {
    session: {
      id: text(session.id, 80) ?? "",
      title: text(session.title, 160) ?? "",
      slug: safeSlug(session.slug),
      sport: text(session.sport ?? session.sport_name, 80),
      format: text(session.format ?? session.play_format, 40),
      startAt: text(session.start_at, 80),
      startAtDisplay: malaysiaDateTime(session.start_at),
      endAt,
      isEnded,
      isPublic: visibility === "public",
      isCancelled: sessionStatus === "cancelled" || sessionStatus === "canceled",
      isQa: session.is_qa === true || session.qa === true,
      minSkill: text(session.min_skill, 80),
      gender: text(session.gender ?? session.gender_policy, 80),
      feeCents,
      feeLabel: feeLabel(feeCents, session.currency),
      currency: text(session.currency, 8)?.toUpperCase() ?? null,
      capacity,
      formationGuide: text(session.formation_guide, 300),
    },
    venue: {
      name: text(venue.name ?? session.venue_name, 160),
      address: text(venue.address ?? session.venue_address, 300),
      city: text(venue.city ?? session.city, 100),
      mapUrl: safeMapUrl(venue.map_url),
      prayerInfo,
    },
    counts: {
      booked,
      spotsLeft: capacity === null || booked === null ? null : Math.max(0, capacity - booked),
      verifiedCheckIns,
    },
    host: {
      displayName: text(session.host_display_name, 100),
      sessionsHosted:
        typeof rawHostedSessions === "number" && Number.isFinite(rawHostedSessions) && rawHostedSessions >= 0
          ? Math.floor(rawHostedSessions)
          : null,
    },
    venueHistory: {
      pastSessionCount: nonNegativeCount(history.past_session_count),
      sports: Array.isArray(history.sports)
        ? history.sports.flatMap((sport) => {
            const safe = text(sport, 80);
            return safe ? [safe] : [];
          })
        : [],
      upcomingSessions,
    },
    reviews: {
      visibleConsentedCount: Array.isArray(reviewsValue) ? publicReviews.length : null,
      averageStars: stars.length ? Math.round((stars.reduce((sum, star) => sum + star, 0) / stars.length) * 10) / 10 : null,
    },
    recap: {
      attendanceCount: verifiedCheckIns,
      mvpRecorded,
      hostWriteupWordCount: wordCount(recapText),
      photoCount: nonNegativeCount(recap.photo_count),
    },
    formation: formationFacts(
      text(session.sport ?? session.sport_name, 80),
      text(session.format ?? session.play_format, 40),
      lineupValue,
    ),
  };
}
