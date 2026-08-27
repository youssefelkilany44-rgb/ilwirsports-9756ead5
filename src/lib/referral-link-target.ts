/**
 * Which session should the Community Builder invite link point at?
 *
 * It used to point at whatever the user shared LAST — `player_shares` ordered
 * by created_at. For anyone who has shared more than once that is a finished
 * session from weeks ago, so the "your invite link" on the profile invited
 * people to a game that already happened.
 *
 * The link should follow the session the user is actually in: the soonest
 * upcoming one they host, else the soonest they've joined. Only when there is
 * no upcoming session at all does the last share remain the best we have, and
 * then it is labelled as past rather than presented as live.
 *
 * A referral token only exists once a real share has been recorded, and
 * recording one awards XP — so this never mints a token to make the UI look
 * finished. When the right session has no token yet it says so, and the UI
 * sends the user to the share sheet, which creates it properly.
 */

export type UpcomingSession = {
  sessionId: string;
  slug: string | null;
  title: string | null;
  startAt: string | null;
};

export type PastShare = {
  token: string;
  sessionId: string;
  slug: string | null;
  title: string | null;
  mood: string | null;
};

export type ReferralTargetSource =
  | "upcoming_hosted"
  | "upcoming_joined"
  | "past_share"
  | "none";

export type ReferralTarget = {
  token: string | null;
  sessionId: string | null;
  slug: string | null;
  title: string | null;
  startAt: string | null;
  mood: string | null;
  source: ReferralTargetSource;
  /** A live session is the right target but has no share token yet. */
  needsShare: boolean;
};

const EMPTY: ReferralTarget = {
  token: null,
  sessionId: null,
  slug: null,
  title: null,
  startAt: null,
  mood: null,
  source: "none",
  needsShare: false,
};

function startMs(s: UpcomingSession): number {
  const t = s.startAt ? Date.parse(s.startAt) : NaN;
  return Number.isNaN(t) ? Number.POSITIVE_INFINITY : t;
}

export function pickReferralTarget(input: {
  hosted: UpcomingSession | null;
  joined: UpcomingSession | null;
  /** Token for whichever upcoming session wins, if the user already shared it. */
  tokenForUpcoming?: (sessionId: string) => string | null;
  latestShare: PastShare | null;
}): ReferralTarget {
  const { hosted, joined, latestShare } = input;

  let chosen: UpcomingSession | null = null;
  let source: ReferralTargetSource = "none";

  if (hosted && joined) {
    // Hosting wins a tie — it is the session the user is responsible for
    // filling, and the one they are most likely to be sharing.
    if (startMs(joined) < startMs(hosted)) {
      chosen = joined;
      source = "upcoming_joined";
    } else {
      chosen = hosted;
      source = "upcoming_hosted";
    }
  } else if (hosted) {
    chosen = hosted;
    source = "upcoming_hosted";
  } else if (joined) {
    chosen = joined;
    source = "upcoming_joined";
  }

  if (chosen) {
    const token = input.tokenForUpcoming?.(chosen.sessionId) ?? null;
    return {
      token,
      sessionId: chosen.sessionId,
      slug: chosen.slug,
      title: chosen.title,
      startAt: chosen.startAt,
      mood: null,
      source,
      needsShare: !token,
    };
  }

  if (latestShare) {
    return {
      token: latestShare.token,
      sessionId: latestShare.sessionId,
      slug: latestShare.slug,
      title: latestShare.title,
      startAt: null,
      mood: latestShare.mood,
      source: "past_share",
      needsShare: false,
    };
  }

  return EMPTY;
}
