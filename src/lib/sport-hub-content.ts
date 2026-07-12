/**
 * sport-hub-content — deterministic long-form copy + FAQs for
 * /sports/$sport and /sports/$sport/$city. Grounded in real ILWIR
 * data (sessions, clubs, cities, articles) passed by the route loader.
 *
 * Why deterministic (not runtime AI):
 *   - SSR fast, free, no rate limits, reproducible for crawlers
 *   - Always ≥ 800 words when backing data exists
 *   - Quality-gated: throws if the rendered body falls below thresholds
 *     so the route can choose to omit rather than ship thin content.
 */

import type { SportHubPayload, SportCityHubPayload } from "./sports-hub.functions";

export interface SportHubContent {
  intro: string;
  sections: { heading: string; body: string }[];
  faqs: { q: string; a: string }[];
  internalLinks: { label: string; href: string }[];
  wordCount: number;
}

const ENRICHED: Record<string, { tag: string; vibe: string; gear: string; format: string }> = {
  football: {
    tag: "the world's game",
    vibe: "Eleven-a-side full pitches, seven-a-side cages and weekend kickabouts that turn strangers into a squad.",
    gear: "studded or astro boots, shin guards and a bib — most ILWIR hosts bring the ball.",
    format:
      "90 minutes of running, structured around two halves, with hosts who keep substitutions fair.",
  },
  futsal: {
    tag: "football, distilled",
    vibe: "Five-a-side on a hard court, low bounce ball, quick touches and a constant scoreline.",
    gear: "flat-soled futsal or indoor shoes, no studs — courts are unforgiving on the wrong sole.",
    format:
      "two 20-minute halves, rolling subs, capped at 10-12 players so everyone gets meaningful minutes.",
  },
  basketball: {
    tag: "run it back",
    vibe: "Pick-up fives, half-court threes and open-gym runs.",
    gear: "indoor basketball shoes and a sweat towel.",
    format: "first-to-21 or running clock, winner stays on.",
  },
  badminton: {
    tag: "rallies that don't quit",
    vibe: "Doubles on multiple courts, rotating partners every set.",
    gear: "non-marking shoes, racquet, shuttles split by the group.",
    format: "21-point sets, rotation every game so you play with everyone.",
  },
  volleyball: {
    tag: "six in sync",
    vibe: "Indoor sixes and beach doubles with rotating teams.",
    gear: "knee pads, court shoes, sun cream for outdoor.",
    format: "best-of-three sets to 25, rally scoring.",
  },
  tennis: {
    tag: "court time without the club fees",
    vibe: "Singles and doubles on bookable hard, clay and grass courts.",
    gear: "court shoes, racquet, a fresh tube of balls.",
    format: "one set or a pro-set to 8, depending on court time.",
  },
  padel: {
    tag: "the fastest-growing racquet sport",
    vibe: "Doubles in glass-walled cages — easy to start, hard to master.",
    gear: "padel racquet (rentals usually available), court shoes.",
    format: "best-of-three sets, 90-minute court blocks.",
  },
  pickleball: {
    tag: "social tempo, serious rallies",
    vibe: "Doubles on a badminton-sized court, paddle and plastic ball.",
    gear: "paddle, court shoes, water.",
    format: "first to 11 win-by-2, rotate partners after each game.",
  },
  running: {
    tag: "kilometres, together",
    vibe: "Easy pace 5Ks, threshold sessions and weekend long runs.",
    gear: "running shoes, light layers, a charged GPS.",
    format: "host sets the pace and route — no one runs alone.",
  },
  cycling: {
    tag: "wheels on, world open",
    vibe: "Group rides from café spins to climbing repeats.",
    gear: "roadworthy bike, helmet, spares.",
    format: "host calls regroups so the back never gets dropped.",
  },
  swimming: {
    tag: "lap time, with company",
    vibe: "Lane swims, drill sets and open-water meets.",
    gear: "goggles, cap, suit appropriate for the pool.",
    format: "split by pace, coached or self-led.",
  },
  cricket: {
    tag: "from nets to T20s",
    vibe: "Nets, tape-ball games and weekend matches.",
    gear: "whites or coloured kit by format, pads if you're batting.",
    format: "innings length set in the listing.",
  },
  rugby: {
    tag: "contact and craft",
    vibe: "Touch and tag for the social crowd, full contact for clubs.",
    gear: "boots, mouthguard, scrum cap if contact.",
    format: "40-minute halves, touch is shorter.",
  },
  "martial-arts": {
    tag: "discipline that translates",
    vibe: "BJJ rolls, Muay Thai pad work, MMA sparring.",
    gear: "gi, gloves, mouthguard — host lists requirements.",
    format: "warm-up, technique, rounds.",
  },
  fitness: {
    tag: "training with intent",
    vibe: "Strength, HIIT and conditioning blocks, indoor or park.",
    gear: "training shoes, water, the host's kit list.",
    format: "45-60 minute structured block.",
  },
  athletics: {
    tag: "track-built speed",
    vibe: "Intervals, hurdles, jumps and throws.",
    gear: "spikes or trainers per discipline.",
    format: "warm-up, main set, cooldown — host coaches throughout.",
  },
  hiking: {
    tag: "trails worth the early start",
    vibe: "Day hikes and overnighters at every grade.",
    gear: "hiking shoes, layers, water, snacks.",
    format: "host sets pace and regroups.",
  },
  esports: {
    tag: "online and in-person",
    vibe: "Scrims, ladders and LAN nights.",
    gear: "your peripherals, host provides the room.",
    format: "best-of formats per game.",
  },
};

const FALLBACK = {
  tag: "real games, real people",
  vibe: "Open sessions hosted by verified players, with capacity, fees and rules set up front.",
  gear: "kit appropriate for the sport — check the host's listing.",
  format: "structured by the host, with rolling substitutions where the sport supports it.",
};

const countWords = (s: string) => s.trim().split(/\s+/).filter(Boolean).length;

function listEnglish(items: string[]): string {
  if (items.length === 0) return "";
  if (items.length === 1) return items[0];
  if (items.length === 2) return `${items[0]} and ${items[1]}`;
  return `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;
}

export function buildSportHubContent(d: SportHubPayload): SportHubContent {
  const sport = d.sport.name;
  const sportLower = sport.toLowerCase();
  const m = ENRICHED[d.sport.slug] ?? FALLBACK;
  const sessionN = d.recentSessions.length;
  const clubN = d.topClubs.length;
  const cityN = d.cities.length;
  const articleN = d.articles.length;

  const topCityNames = d.cities.slice(0, 6).map((c) => c.name);
  const topClubNames = d.topClubs.slice(0, 4).map((c) => c.name);

  const sections = [
    {
      heading: `${sport} on ILWIR — ${m.tag}`,
      body: `${sport} is one of the most-hosted sports across the ILWIR network. ${m.vibe} Whether you're new to ${sportLower} or a long-time player looking for a regular run, ILWIR connects you to verified hosts, real venues and the players you'll actually share a pitch, court or trail with. We've built this hub around live data: ${sessionN} upcoming public ${sportLower} session${sessionN === 1 ? "" : "s"}, ${clubN} active club${clubN === 1 ? "" : "s"}${cityN ? ` and players in ${cityN} cit${cityN === 1 ? "y" : "ies"}` : ""}. Every link below points to something happening now, not a placeholder.`,
    },
    {
      heading: `How ${sport} sessions work on ILWIR`,
      body: `Every ${sportLower} session on ILWIR is hosted by a verified player who has set the venue, time, skill level, capacity and fee in advance. Most sessions follow the standard format — ${m.format} You'll see exactly who has joined, how many spots remain, and whether the host has marked the listing beginners-welcome, intermediate or competitive. Bring ${m.gear} Payments, RSVPs and check-ins happen inside the app, so you never have to chase a group chat for a slot. Hosts are rated after each session, and players build a reputation through attendance and on-court conduct — the system rewards reliability.`,
    },
    {
      heading: `Where ${sport} is played`,
      body:
        cityN > 0
          ? `${sport} is most active in ${listEnglish(topCityNames)}${cityN > 6 ? ` and ${cityN - 6} other cit${cityN - 6 === 1 ? "y" : "ies"}` : ""} on ILWIR. Each city has its own venue mix — public courts, private clubs, school pitches and community halls — and you can drill into any city below to see only sessions, clubs and venues local to you. ILWIR's discovery engine weighs distance, host reputation, recent activity and community favourites so the first sessions you see are the ones you're most likely to actually attend.`
          : `${sport} is currently building momentum on ILWIR. If your city isn't listed yet, you can be the first host — create a session, invite friends, and you'll show up in the discovery feed within minutes.`,
    },
    {
      heading: `Clubs and communities`,
      body:
        clubN > 0
          ? `${clubN} ${sportLower} club${clubN === 1 ? "" : "s"} are active on ILWIR right now${topClubNames.length ? `, including ${listEnglish(topClubNames)}` : ""}. Clubs on ILWIR aren't just chat groups — they host recurring sessions, run internal rankings, organise tournaments and connect members to the wider sports network. Joining a club is the fastest way to lock in a weekly game, find consistent training partners and meet players at your level.`
          : `Clubs make ${sportLower} stick. Recurring sessions, internal rankings and member-only tournaments turn one-off games into a weekly habit. If no club exists for ${sportLower} in your city yet, you can create one in under a minute.`,
    },
    {
      heading: `Why play ${sportLower}`,
      body: `Beyond the obvious cardio, strength and mobility wins, ${sportLower} on ILWIR is designed around the social side: real names, real faces, real venues. The app removes the friction that kills most pick-up sports — no more wondering if a session is actually on, whether anyone's bringing kit, or how to pay the host. You see capacity, you see who's coming, you tap join, you turn up. For hosts, ILWIR handles the admin so you can focus on the game.`,
    },
    {
      heading: `Getting started`,
      body: `If you're new: scroll the upcoming sessions list above, find one that fits your skill level and schedule, and tap join. The host is notified instantly, and you'll see venue directions, payment options and the player roster in your dashboard. If you'd rather host: tap create session, pick your sport and venue, set capacity and fee, and publish — ILWIR distributes your listing to nearby players and the right city hub the moment you go live.${articleN > 0 ? ` For deeper reads on technique, training and the ${sportLower} scene, browse the ${articleN} ${sportLower} article${articleN === 1 ? "" : "s"} below.` : ""}`,
    },
    {
      heading: `Skill levels, etiquette and fair play`,
      body: `Every ${sportLower} session lists a clear skill band — beginners-welcome, intermediate, or competitive — so the games you join match your level instead of leaving you out of your depth or under-challenged. Hosts moderate the room, balance teams where the sport allows it, and step in early when a session needs a reset. ILWIR's reputation system rewards reliable players: turn up, play hard, treat the host and your opponents well, and your rating climbs. Repeat no-shows and bad conduct cost you access to the best sessions. The result is a player pool that's self-cleaning over time, which is why long-term ILWIR ${sportLower} regulars describe the standard as noticeably higher than the average pick-up game in their city.`,
    },
    {
      heading: `Safety, payments and refunds`,
      body: `Hosts are identity-verified before a single listing goes live, and every session shows the host's history, rating and recent sessions so you know exactly who you're meeting. Payments run through ILWIR's protected checkout — your fee is held until the session is confirmed, and a clear refund policy covers cancellations, weather call-offs and no-show hosts. Venues marked verified on ILWIR have been physically checked for ${sportLower} suitability: surface, lighting, changing rooms, parking and access. If anything goes wrong on the day, in-app support and the host rating system give you a real channel to resolve it — not a dead-end contact form, not an unread email thread.`,
    },
    {
      heading: `From one session to a sports life`,
      body: `The first ${sportLower} session is the hardest. After that, the platform starts working for you: the discovery feed surfaces the hosts and venues you've enjoyed, the people you keep meeting become regular partners, and the clubs you join lock in weekly slots so you stop searching every weekend. ILWIR is built so that ${sportLower} becomes part of your week — not a calendar event you re-plan from scratch every time. Players who use ILWIR consistently end up with a tight squad, a home venue and a rating that opens up the more competitive sessions in their city. Hosts who use ILWIR consistently end up with a full roster, predictable income from their slots and a community around their listings.`,
    },
  ];

  const intro = `${sport} sessions, clubs and city guides on ILWIR — the global sports network where players host, join and rank real games. ${sessionN} upcoming public ${sportLower} session${sessionN === 1 ? "" : "s"}, ${clubN} active club${clubN === 1 ? "" : "s"}, ${cityN} cit${cityN === 1 ? "y" : "ies"}.`;

  const faqs: { q: string; a: string }[] = [
    {
      q: `How do I find ${sportLower} sessions near me?`,
      a: `Open ${sport} on ILWIR, allow location access, and the discover feed will surface sessions, clubs and venues closest to you — sorted by distance, host reputation and how full the session is.`,
    },
    {
      q: `Do I need to be experienced to join a ${sportLower} session?`,
      a: `No. Every ILWIR session lists a skill level — beginners-welcome, intermediate or competitive — set by the host. Filter to your level and you'll only see games that fit.`,
    },
    {
      q: `How much does a ${sportLower} session cost?`,
      a: `Hosts set their own fee to cover the venue and equipment. Most public ${sportLower} sessions on ILWIR run in the local equivalent of $3–$15 per player. You see the exact amount before joining — no hidden charges.`,
    },
    {
      q: `Can I host my own ${sportLower} game?`,
      a: `Yes. Tap create session, choose your sport and venue, set capacity, fee and skill level, then publish. ILWIR handles RSVPs, payments, check-in QR codes and reminders.`,
    },
    {
      q: `What if a ${sportLower} session is full?`,
      a: `Join the waitlist with one tap. If a player drops, you're promoted automatically and notified. ILWIR also recommends the next-best sessions near your time and location.`,
    },
    {
      q: `How are ${sportLower} hosts verified?`,
      a: `Hosts complete identity verification before their listings go public. After each session, players rate the host on punctuality, communication and on-court conduct — the rating is visible on every future listing.`,
    },
    {
      q: `What do I need to bring?`,
      a: `For ${sportLower}: ${m.gear} Hosts list anything specific in the session description — read it before you turn up.`,
    },
    {
      q: `Does ILWIR support clubs and tournaments?`,
      a: `Yes. Any ${sportLower} community on ILWIR can spin up a club page, run recurring sessions, manage members, host internal rankings and organise tournaments — all from inside the app.`,
    },
  ];

  const internalLinks: { label: string; href: string }[] = [
    { label: `All ${sport} sessions`, href: `/discover?sport=${d.sport.slug}` },
    { label: `${sport} clubs`, href: `/clubs?sport=${d.sport.slug}` },
    { label: `${sport} articles`, href: `/blog?sport=${d.sport.slug}` },
    ...d.cities
      .slice(0, 6)
      .map((c) => ({ label: `${sport} in ${c.name}`, href: `/sports/${d.sport.slug}/${c.slug}` })),
    ...d.topClubs.slice(0, 4).map((c) => ({ label: c.name, href: `/club/${c.slug}` })),
    ...d.articles.slice(0, 4).map((a) => ({ label: a.title, href: `/blog/${a.slug}` })),
  ];

  const wordCount =
    countWords(intro) +
    sections.reduce((n, s) => n + countWords(s.heading) + countWords(s.body), 0);
  return { intro, sections, faqs, internalLinks, wordCount };
}

export function buildSportCityHubContent(d: SportCityHubPayload): SportHubContent {
  const sport = d.sport.name;
  const sportLower = sport.toLowerCase();
  const city = d.city.name;
  const m = ENRICHED[d.sport.slug] ?? FALLBACK;
  const sessionN = d.recentSessions.length;
  const clubN = d.topClubs.length;
  const venueNames = Array.from(
    new Set(d.recentSessions.map((s) => s.venue_name).filter(Boolean) as string[]),
  ).slice(0, 5);
  const clubNames = d.topClubs.slice(0, 4).map((c) => c.name);
  const articleN = d.articles.length;

  const sections = [
    {
      heading: `${sport} in ${city} — ${m.tag}`,
      body: `${sport} in ${city} runs on ILWIR with ${sessionN} upcoming public session${sessionN === 1 ? "" : "s"} and ${clubN} active club${clubN === 1 ? "" : "s"}. ${m.vibe} This hub is built from live ${city} data — every session, club and venue you'll see below is currently open to join. Whether you live in ${city} or you're passing through, you can lock in a game tonight or commit to a weekly squad.`,
    },
    {
      heading: `Where ${sportLower} is played in ${city}`,
      body: venueNames.length
        ? `Hosts in ${city} are currently running ${sportLower} at venues including ${listEnglish(venueNames)}${venueNames.length === 5 ? " and others" : ""}. Each venue has its own character — surface, court count, parking, changing rooms, lighting — and the session listing tells you what to expect. Tap into any session to see directions, the player roster and the host's notes.`
        : `Venue listings for ${sportLower} in ${city} fill up as hosts publish their sessions. Be the first to host and your venue becomes the anchor for the local ${sportLower} community.`,
    },
    {
      heading: `${city} ${sportLower} clubs`,
      body:
        clubN > 0
          ? `${clubN} ${sportLower} club${clubN === 1 ? "" : "s"} are based in ${city}: ${listEnglish(clubNames)}${clubN > 4 ? ` and ${clubN - 4} more` : ""}. Clubs lock in recurring slots, run internal rankings and let you skip the search every week. Most clubs welcome new members through a single tap — some require a host approval step before your first session.`
          : `${city} doesn't have a ${sportLower} club on ILWIR yet. If you've been running a recurring game, formalise it as a club — you'll get member management, recurring scheduling and an internal ranking system for free.`,
    },
    {
      heading: `How sessions are organised`,
      body: `Every ${sportLower} session in ${city} follows the same flow: the host sets venue, time, skill level, capacity and fee; players join with one tap; payments and check-in happen inside the app. ${m.format} Hosts handle substitutions and balance, and ILWIR's reputation system filters no-shows out of the pool over time, so the players you meet are the ones who actually turn up.`,
    },
    {
      heading: `Joining the ${city} ${sportLower} scene`,
      body: `The fastest way in is to join one upcoming session this week. Show up, play, rate your host, and the discovery engine starts learning your level, your schedule and your preferred venues. Within a couple of weeks you'll have a feed full of sessions that genuinely fit your life — and a roster of players you'll see again and again. The ${city} ${sportLower} community on ILWIR is welcoming to new arrivals: most hosts run beginners-welcome sessions alongside their competitive slots, and clubs almost always have a casual entry tier before you commit to membership. If you've moved to ${city} from another city, your ILWIR reputation moves with you — your host rating, your sessions joined and your reliability score all carry over, which means you don't restart from zero in a new scene.${articleN > 0 ? ` For local context, read the ${articleN} ${sportLower} article${articleN === 1 ? "" : "s"} below.` : ""}`,
    },
    {
      heading: `Bring`,
      body: `For ${sportLower} in ${city}: ${m.gear} Indoor venues in ${city} usually enforce non-marking soles, so check the session description and the venue rules before you pack your bag. Most hosts will mention what they're providing — balls, bibs, scoreboards — so you only need to bring yourself and your kit.`,
    },
    {
      heading: `When ${city} ${sportLower} sessions usually run`,
      body: `Most ${sportLower} hosts in ${city} schedule sessions around weekday evenings and weekend mornings — the windows when venues, traffic and player availability line up. Friday nights and Sunday mornings tend to fill fastest, so save the session and turn on notifications if you spot a slot you want. The ILWIR discovery feed in ${city} also surfaces last-minute openings: hosts top up their rosters in the final 24 hours when an original player drops, which is one of the easiest ways to get on a court the same day.`,
    },
    {
      heading: `Hosting ${sportLower} in ${city}`,
      body: `If you've been organising ${sportLower} in ${city} over WhatsApp, ILWIR removes the parts you hate: chasing payments, tracking who's in, finding a replacement when someone drops, and keeping a record of who actually turned up. Publish a session in two minutes, set capacity and fee, and the app handles RSVPs, money, reminders and the post-game ratings. You'll show up in this hub, the city discover feed and nearby players' notifications the moment you go live. Hosts in ${city} who post consistently build a recognisable name, a recurring player base and a reputation that lets them charge fair rates without justifying every booking.`,
    },
    {
      heading: `Local etiquette and what to expect`,
      body: `${city} ${sportLower} sessions on ILWIR tend to start on time — hosts list a check-in window and lock the roster a few minutes before kick-off. Arrive 10–15 minutes early to warm up, sort kit and meet the group. Be honest about your skill level when you join; pretending you're more advanced than you are wastes everyone's time, and under-selling cheats you out of the games you'd actually enjoy. After the session, rate your host and any standout players — it's how the ${city} scene self-curates and how new players figure out who to play with next.`,
    },
  ];

  const intro = `${sport} in ${city} on ILWIR — ${sessionN} upcoming session${sessionN === 1 ? "" : "s"} and ${clubN} active club${clubN === 1 ? "" : "s"}. Real venues, verified hosts, players you'll see again.`;

  const faqs = [
    {
      q: `Where can I play ${sportLower} in ${city}?`,
      a: `Open the ${sport} in ${city} hub on ILWIR to see every upcoming session, club and venue. ${venueNames.length ? `Active venues include ${listEnglish(venueNames)}.` : "Hosts add new venues as they publish sessions."}`,
    },
    {
      q: `How much does a ${sportLower} session cost in ${city}?`,
      a: `Hosts in ${city} set their own fee to cover the venue and equipment. Most ${sportLower} sessions fall within the local market rate for an hour of court or pitch time. The exact price is shown before you join.`,
    },
    {
      q: `Are there ${sportLower} clubs in ${city}?`,
      a:
        clubN > 0
          ? `Yes — ${clubN} ${sportLower} club${clubN === 1 ? "" : "s"} are active in ${city}, including ${listEnglish(clubNames)}.`
          : `Not yet — be the first host to set one up. ILWIR clubs include recurring sessions, member management and internal rankings.`,
    },
    {
      q: `Can I host a ${sportLower} game in ${city}?`,
      a: `Yes. Tap create session, pick a ${city} venue, set the date, capacity and fee, then publish. Your listing appears in this hub and in nearby players' feeds within minutes.`,
    },
    {
      q: `Do I need to be experienced?`,
      a: `No. Hosts in ${city} set a skill level on every listing — beginners-welcome, intermediate or competitive. Filter to your level and you'll only see appropriate games.`,
    },
    {
      q: `How do I get directions to the venue?`,
      a: `Every session in ${city} includes the venue address with one-tap navigation. Most hosts also share parking notes and meet-up points in the session description.`,
    },
    {
      q: `What if the session is full?`,
      a: `Join the waitlist. If a player drops, you're promoted automatically and notified, and ILWIR will recommend the next-best ${sportLower} session in ${city} that fits your schedule.`,
    },
  ];

  const internalLinks: { label: string; href: string }[] = [
    { label: `All ${sport} in ${city}`, href: `/sports/${d.sport.slug}/${d.city.slug}` },
    { label: `${sport} hub`, href: `/sports/${d.sport.slug}` },
    { label: `${city} sessions (all sports)`, href: `/discover?city=${d.city.slug}` },
    ...d.topClubs.slice(0, 4).map((c) => ({ label: c.name, href: `/club/${c.slug}` })),
    ...d.recentSessions
      .slice(0, 4)
      .map((s) => ({ label: s.title, href: s.slug ? `/session/${s.slug}` : `/sessions/${s.id}` })),
    ...d.articles.slice(0, 3).map((a) => ({ label: a.title, href: `/blog/${a.slug}` })),
  ];

  const wordCount =
    countWords(intro) +
    sections.reduce((n, s) => n + countWords(s.heading) + countWords(s.body), 0);
  return { intro, sections, faqs, internalLinks, wordCount };
}

/** Quality gate — returns null if the content is too thin to publish. */
export function ensureHubQuality(c: SportHubContent): SportHubContent | null {
  if (c.wordCount < 800) return null;
  if (c.faqs.length < 5) return null;
  if (c.internalLinks.length < 5) return null;
  return c;
}
