/**
 * Editorial bodies for the city landing pages that already rank.
 * Owner-supplied copy: do not rewrite, shorten or "improve" it here.
 * Keep this file free of imports: vite.config.ts reads it at build time to
 * print each page's measured word count next to the indexing threshold.
 */
export interface CityPageFaq {
  q: string;
  a: string;
}

export interface CityPageEntry {
  path: string;
  title: string;
  meta_description: string;
  h1: string;
  direct_answer: string;
  body_md: string;
  faqs: CityPageFaq[];
}

export const CITY_PAGES: Readonly<Record<string, CityPageEntry>> = {
  "/futsal-kuala-lumpur": {
    "path": "/futsal-kuala-lumpur",
    "title": "Futsal Courts in Kuala Lumpur: Where to Play & What It Costs",
    "meta_description": "How to find a futsal court in Kuala Lumpur, what a session costs, when the good slots go, and how to join a game tonight without a full team.",
    "h1": "Futsal in Kuala Lumpur: courts, costs and how to get a game",
    "direct_answer": "Kuala Lumpur futsal is priced per court, not per player. Off-peak daytime slots commonly start around RM80 an hour, and prime evening slots typically run RM120 to RM200. Split across ten players that is RM12 to RM20 each for the court. Book peak slots days ahead, or play from about 9.30pm when it is cheaper.",
    "body_md": "## How futsal works in Kuala Lumpur\n\nAlmost every KL futsal court rents by the hour to one person who books and then collects from the group. That single fact explains most of what follows: your cost depends on how many players you fill, and your experience depends on whether you booked a good floor or a cheap one.\n\nCourts cluster in commercial and industrial areas rather than residential streets, and the well-known clusters include Mont Kiara, Bangsar and Cheras, with more out towards the city edges. None of them are a short walk from each other, so in practice you pick a court near the players who are actually coming, not the best court in the city.\n\n## What a Kuala Lumpur futsal session costs\n\nTypical ranges in Kuala Lumpur, checked 12 December 2026:\n\n| Slot | Typical hourly rate |\n| --- | --- |\n| Weekday daytime, off-peak | from about RM80 |\n| Weekday evening, 8pm to 11pm | RM120 to RM200 |\n| Weekend prime | at the top of the evening range |\n\nThese are typical ranges, not quotes. Operators change rates by season and by demand, so confirm the current price with the venue before you commit a group. Split ten ways, an RM160 evening court is RM16 a head for two hours of futsal, which is the honest reason futsal stays popular in a city where everything else has become expensive.\n\n## The four things to check before you book\n\n1. Surface. Courts range from proper synthetic turf and sprung vinyl down to bare cement with a thin mat on top. Walk the court and plant a hard change of direction. If your shoe skids or your knee feels the impact, keep looking.\n2. Roof and drainage. The afternoon storm decides KL futsal. Fully indoor courts with real turf play the same in any weather and cost more. Covered outdoor courts are fine in light rain and flood at the edges in a downpour.\n3. Lighting. Even, glare-free floodlights matter more than most players expect. Patchy lighting turns a night game into guesswork.\n4. Parking. In Mont Kiara, Bangsar and Cheras on a weekday night, confirmed parking beats a better court that costs you forty minutes of circling.\n\n## When the good slots go\n\nThe 8pm to 11pm weekday window is the one everybody wants and it disappears days ahead. Two things work better than refreshing a booking page: lock a recurring weekly slot with the same group, or shift your game to 9.30pm or later, when the price often drops and the court is still there.\n\nIf you only ever try to book at peak, you will always be fighting for scraps. A regular Tuesday at 9.30pm is worth more to a squad than a heroic one-off at 8pm that nobody can repeat.\n\n## How to get a game tonight without a full team\n\nYou need ten for a full court, or six for a smaller one. If you have four, do not give up on the evening: host a session on ILWIR with the court details and the fee per head, and let players near you fill the rest. The platform handles the join requests and the roster so you are not chasing confirmations in three group chats.\n\nIf you would rather join than host, browse open futsal sessions in Kuala Lumpur and take a slot in someone else's game. Check the venue, the time and the fee on the session page before you join, and confirm the session's own terms with the host.\n\n## A note on what this page is\n\nThis is ILWIR Editorial guidance on playing futsal in Kuala Lumpur, written from the way courts and sessions actually work here. It is not a venue review and it does not rank specific courts, because rates and operators change faster than any list stays true. Confirm surface, price and availability with the venue before you pay.",
    "faqs": [
      {
        "q": "How much does a futsal court cost in Kuala Lumpur?",
        "a": "Most Kuala Lumpur courts charge per hour rather than per player. Off-peak daytime slots commonly start around RM80, and prime weekday evenings typically run RM120 to RM200. Split across ten players that is often RM12 to RM20 each. Confirm the current rate with the venue, since operators change prices by season."
      },
      {
        "q": "Do I need a full team to book a futsal court in KL?",
        "a": "No. Courts rent to one person, so you can book and then fill the roster. Hosting the session on ILWIR lets nearby players join and pay their share, which is easier than chasing nine friends for a confirmation."
      },
      {
        "q": "What is the best time to play futsal in Kuala Lumpur?",
        "a": "Late evening is the value play. The 8pm to 11pm window is the most expensive and books out days ahead, while slots from about 9.30pm often cost less and are easier to get. Daytime and weekend mornings are the cheapest."
      },
      {
        "q": "What should I check before paying for a futsal court?",
        "a": "Surface, roof, lighting and parking, in that order. Walk the court and turn hard on it, check that the roof actually covers the playing area, look at whether the floodlights are even, and confirm where you will park on a weekday night."
      }
    ]
  },
  "/badminton-petaling-jaya": {
    "path": "/badminton-petaling-jaya",
    "title": "Badminton Courts in Petaling Jaya: Prices and How to Book",
    "meta_description": "Where badminton halls in Petaling Jaya sit, what court hire costs per hour, how to judge a good hall, and how to join a social game this week.",
    "h1": "Badminton in Petaling Jaya: courts, prices and how to book",
    "direct_answer": "Petaling Jaya is dense with badminton halls, from community centres to premium clubs. Court hire typically runs about RM12 to RM15 an hour off-peak and RM20 to RM26 at evening peak. Split across four players for doubles, that is roughly RM3 to RM7 each per hour. Judge a hall on airflow and flooring, not on price alone.",
    "body_md": "## Badminton in Petaling Jaya, briefly\n\nPJ has more badminton halls per square kilometre than almost anywhere in the Klang Valley, and they are not interchangeable. Community halls, premium clubs and shop-lot setups sit side by side, and the difference between a hall you rebook for years and one you tolerate once comes down to two things almost nobody checks before paying: airflow and flooring.\n\n## What a PJ badminton court costs\n\nTypical Klang Valley ranges, checked 12 December 2026:\n\n| Slot | Typical hourly rate |\n| --- | --- |\n| Weekday daytime and off-peak | about RM12 to RM15 |\n| Evening peak | about RM20 to RM26 |\n\nThese are typical ranges, not quotes. Across four players for doubles, an RM24 peak-hour court is RM6 each for an hour. Badminton remains the cheapest court sport in the Klang Valley, which is a large part of why it fills so easily.\n\n## Airflow: the thing nobody checks\n\nA shuttle weighs under six grams, so the smallest draft bends its flight. Good halls are built for still air: high ceilings, baffled vents, and fans aimed away from the courts rather than across them. A hall that blasts air-conditioning onto the court plays worse than a warm, still hall.\n\nTest it with a high serve before you commit a regular slot. If the shuttle drifts on a clear serve, no amount of skill fixes it, and you will spend the season blaming your racket.\n\n## Flooring: mat over a sprung floor, every time\n\nThe standard worth paying for is a proper synthetic badminton mat over a sprung or wooden sub-floor. It grips clean, absorbs landings, and saves your knees across a two-hour session. Be cautious where a thin mat sits straight on bare concrete, or where painted cement has no mat at all. The give in the floor is what protects your joints over years of play, not just one night.\n\n## Ceiling height and lighting\n\nClears and lifts need real vertical clearance. A low ceiling clips your attacking game and kills the overhead, so look for genuinely high roofs with no low beams over the court. Lighting should be even and glare-free from both ends: shadows at the back line, or a lamp in your eyes on the smash, is how you lose easy points to the venue rather than the opponent.\n\n## How to get on a court this week\n\nPJ halls fill in the evening, and the 8pm to 10pm window is the one to plan around. Three routes work:\n\n- Lock a recurring weekly slot with the same four players. This is the only reliable way to keep playing at peak.\n- Play off-peak. Weekday daytime and late-night slots are cheaper and far easier to get.\n- Join someone else's session. Browse open badminton sessions in Petaling Jaya, check the level, the hall and the fee, and take a place. Social badminton is how most people in PJ end up with a regular game.\n\nIf you are hosting, put the hall, the time and the fee per head on the session page before you invite anyone. Players join far faster when the cost is stated up front.\n\n## A note on what this page is\n\nThis is ILWIR Editorial guidance on playing badminton in Petaling Jaya. It is not a review of named halls and it does not rank them, because operators, rates and conditions change faster than any list stays true. Confirm surface, price and availability with the hall before you pay.",
    "faqs": [
      {
        "q": "How much does it cost to book a badminton court in Petaling Jaya?",
        "a": "Typical Klang Valley rates run about RM12 to RM15 an hour off-peak and RM20 to RM26 at evening peak. Split across four players for doubles, that is roughly RM3 to RM7 each per hour. Confirm the current rate with the hall."
      },
      {
        "q": "What should I check before booking a badminton hall in PJ?",
        "a": "Airflow and flooring first. Test with a high serve to see whether the shuttle drifts, and check that a proper mat sits over a sprung or wooden floor rather than bare concrete. Then check ceiling height and even lighting."
      },
      {
        "q": "How do I find a badminton game in Petaling Jaya without a group?",
        "a": "Join an open session. Browse badminton sessions in Petaling Jaya, check the level and fee, and take a place. Most social games in PJ fill through session listings rather than through friends."
      },
      {
        "q": "When is the cheapest time to play badminton in PJ?",
        "a": "Weekday daytime and late-night slots are the cheapest, typically around RM12 to RM15 an hour. Evening peak from about 8pm runs RM20 to RM26 and books out first."
      }
    ]
  },
  "/badminton-kuala-lumpur": {
    "path": "/badminton-kuala-lumpur",
    "title": "Badminton Courts in Kuala Lumpur: Prices and Where to Play",
    "meta_description": "How badminton courts work in Kuala Lumpur: what hire costs per hour, how to judge a hall before you pay, and how to join a social game this week.",
    "h1": "Badminton in Kuala Lumpur: courts, prices and where to play",
    "direct_answer": "Kuala Lumpur badminton runs on hourly court hire, typically about RM12 to RM15 off-peak and RM20 to RM26 at evening peak across the Klang Valley, split across four players. The hall matters more than the price: still air and a proper mat over a sprung floor decide whether you rebook.",
    "body_md": "## How badminton works in Kuala Lumpur\n\nAlmost every KL badminton hall hires by the hour to one person, who then collects from the group. Courts sit in community halls, sports centres and shop-lot conversions, and they vary more than the price list suggests.\n\nBecause you pay per court rather than per player, a full four for doubles is what makes badminton cheap. Turn up with two and the same court costs twice as much per head. That single fact drives most of the behaviour you see in KL halls: people guard a regular four, and a group that loses a player starts looking for a replacement rather than paying more.\n\n## What a Kuala Lumpur badminton court costs\n\nTypical Klang Valley ranges, checked 12 December 2026:\n\n| Slot | Typical hourly rate |\n| --- | --- |\n| Weekday daytime and off-peak | about RM12 to RM15 |\n| Evening peak | about RM20 to RM26 |\n\nThese are typical ranges rather than quotes. KL halls at the premium end charge above this, and halls on the city edge charge less. Confirm the rate with the hall before you commit a group, and ask whether the price includes shuttles. It usually does not.\n\nCost per head is the number that matters. An RM24 peak-hour court across four players is RM6 each for an hour. Add a shuttle between you and you are still under RM10 for the evening, which is why badminton fills faster than any other court sport in the city.\n\n## Judge the hall, not the price\n\nA shuttle weighs under six grams, so a draft bends its flight. Stand on court and serve high before you book a regular slot: if the shuttle drifts, the hall is fighting you all night and no amount of skill fixes it.\n\nThen look at the floor. You want a proper synthetic mat over a sprung or wooden sub-floor, not a thin mat over bare concrete. The give in the floor is what protects knees and ankles across a season, not just one night. If you can feel the impact through your knees on a simple lunge, keep looking.\n\nFinally, check the ceiling and the lights. Clears need vertical clearance, and a low beam over the court kills your attacking game. Lighting should be even from both ends, with no lamp in your eyes on the smash.\n\n## Peak hours, and how to actually get a court\n\nThe 8pm to 10pm weekday window is the hardest to get and the most expensive. It books out days ahead, and refreshing a booking page at 6pm on a Tuesday rarely works.\n\nThree things do work. Lock a recurring weekly slot with the same group, because halls hold regulars and a standing booking survives the season. Play off-peak, where daytime and late-night slots are cheaper and far easier to get. Or skip the booking entirely and join someone else's session, which is how most people in KL end up with a regular game rather than a one-off.\n\nIf you are short of players, host the session on ILWIR with the hall, the time and the fee per head, and let nearby players fill the court. If you would rather just play, browse open badminton sessions in Kuala Lumpur and take a place in an existing game.\n\n## What to bring, and what halls expect\n\n- Your own racket. Most halls do not lend, and the ones that do have a limited stock.\n- Non-marking indoor shoes. Black soles mark the mat, and some halls will ask you to change or leave.\n- Shuttles, unless the fee includes them. Agree before you play who is supplying and whether the cost is shared.\n- Water and a towel. Most halls are not air-conditioned, and a KL evening in a hall is hotter than it looks from outside.\n\nEtiquette matters more than people expect at a shared hall. Warm up off the court if another game is finishing, keep your bag out of the walkway behind the baseline, and clear the court promptly when your hour ends. Halls remember the groups that are easy to host.\n\n## Getting there and parking\n\nKL halls are spread across the city rather than concentrated in one sports district, so travel time usually decides which hall you play at, not quality. On a weekday evening, parking is the difference between starting on time and losing the first fifteen minutes. Confirm where you will park before you book, especially for halls in commercial areas where the nearest parking fills by 7pm.\n\n## A note on what this page is\n\nThis is ILWIR Editorial guidance on playing badminton in Kuala Lumpur, written from the way halls and bookings actually work here. It is not a review of named halls and it does not rank them, because operators, rates and conditions change faster than any list stays true. Confirm surface, price and availability with the hall before you pay, and check the session's own terms before you join.",
    "faqs": [
      {
        "q": "How much is a badminton court in Kuala Lumpur?",
        "a": "Typical Klang Valley rates are about RM12 to RM15 an hour off-peak and RM20 to RM26 at evening peak. KL halls at the premium end charge more. Split across four players for doubles, that is roughly RM3 to RM7 each per hour."
      },
      {
        "q": "Where can I play badminton in KL without booking a court?",
        "a": "Join an open session. Browse badminton sessions in Kuala Lumpur, check the level and the fee per head, and take a place in an existing game. This is usually cheaper than booking a court for two people."
      },
      {
        "q": "What makes a badminton hall good?",
        "a": "Still air and a proper floor. A hall with high ceilings, baffled vents and fans aimed away from the court plays far better than one blasting air-conditioning across it. A synthetic mat over a sprung or wooden sub-floor protects your joints; a thin mat on bare concrete does not."
      },
      {
        "q": "What is the best time to book a badminton court in KL?",
        "a": "Weekday daytime is the cheapest and easiest. Evening peak from about 8pm is the most expensive and books out first. Late-night slots from about 10pm are a good compromise on price and availability."
      },
      {
        "q": "Do I need to bring my own shuttlecocks to a KL badminton hall?",
        "a": "Usually yes. Court hire rarely includes shuttles, so agree with your group who is supplying them and whether the cost is shared. Some halls sell shuttles at the counter, but the price is higher than buying them yourself."
      },
      {
        "q": "Can I play badminton in Kuala Lumpur without four players?",
        "a": "Yes. Join an open session instead of booking a court. A session listing shows the level and the fee per head, and you take a place in someone else's court rather than paying the full hourly rate for two people."
      }
    ]
  },
  "/football-kuala-lumpur": {
    "path": "/football-kuala-lumpur",
    "title": "Football Pitches in Kuala Lumpur: Where to Play and Book",
    "meta_description": "How to find and book a football pitch in Kuala Lumpur: pitch types, surface and lighting checks, peak hours, and how to fill a squad for a social game.",
    "h1": "Football in Kuala Lumpur: pitches, bookings and getting a game",
    "direct_answer": "Kuala Lumpur football runs on hourly pitch hire, usually split across the squad. Most social games are 7-a-side on artificial turf cages or 5-a-side on futsal courts, because full pitches are scarce and priced for a squad of twenty. Check the surface and lighting in person, and fill the squad before you pay.",
    "body_md": "## How football works in Kuala Lumpur\n\nMost KL football is social football: 7-a-side or smaller, on artificial turf cages and futsal courts rather than full grass pitches. Full-size pitches exist but they are limited, usually booked by clubs or leagues, and priced for a squad of twenty rather than ten.\n\nThat shapes everything about how you organise a game here. Your realistic options are an artificial turf cage for 7-a-side, a futsal court for 5-a-side, or a half-pitch booking at a larger sports complex. Each has a different feel: a cage rewards quick passing and a compact shape, a futsal court punishes a heavy first touch, and a half-pitch gives you width but usually at a higher hourly rate.\n\n## What to check before you pay\n\n1. Surface. Artificial turf varies from new and springy to worn and slick. Walk it and turn hard. Worn turf with no infill is where ankles go, and it is the one thing a photograph will never tell you.\n2. Roof. KL rain decides more games than form does. A covered cage plays through an afternoon storm; an open pitch does not, and a 6pm downpour will cancel a game you have already paid for.\n3. Lighting. Evening games need even floodlights. Check the corners, not just the centre circle, because the far corner is where the ball goes and where you cannot see it.\n4. Parking. A weekday 8pm game in a busy area needs confirmed parking, or half your squad arrives late and you lose the first fifteen minutes.\n\n## Filling a squad without chasing people\n\nThe hard part of KL football is not the pitch, it is the ten to fourteen people. Group chats produce maybes, and maybes produce a cancelled game at 7pm on a Tuesday.\n\nTwo things fix it. State the exact time and the fee per head when you post, so nobody has to ask and nobody can drift. And host the session on ILWIR so players can join and confirm themselves, instead of you collecting answers one by one and guessing who is actually coming.\n\nIf you would rather join a game than organise one, browse open football sessions in Kuala Lumpur. Check the format, the surface and the fee on the session page before you commit, and confirm the venue details with the host.\n\n## Peak hours and how the price works\n\nPitches price per hour, not per player, so the per-head cost is a function of how many you fill. Evening slots from about 8pm are the most expensive and the first to go. Weekend mornings are cheaper and easier to book.\n\nThat arithmetic is why squad size matters more than anything else in social football. A court split across fourteen is a fraction of the same court split across seven, and a host who fills the roster can charge less per head than one who books late and absorbs the shortfall.\n\n## What to bring\n\n- Boots matched to the surface. Turf boots for artificial grass, futsal shoes for a hard court. Playing a futsal court in turf boots is how ankles roll.\n- A ball, unless the venue supplies one. Confirm before you arrive.\n- Bibs if you are splitting into teams, or two clearly different shirt colours agreed in advance.\n- Water. Covered cages in KL are hot, and there is rarely a shop inside the fence.\n\n## Getting there and parking\n\nMost cages sit in commercial and industrial areas rather than residential streets, and they are rarely near public transport. On a weekday evening the nearest parking fills early, so agree a meeting point and ask the venue where players should park. A squad that arrives together starts together.\n\n## Choosing a format that actually suits your group\n\nThe format you book decides how good the game feels, more than the pitch does.\n\nA 7-a-side cage gives everyone a role and enough space to pass, and it is the most forgiving format for a mixed group. A 5-a-side futsal court suits a smaller, sharper group: touches have to be quick, and a player who needs three before passing will be found out. An 11-a-side booking sounds like the real thing and usually disappoints in social football, because the pitch is bigger than the squad's fitness and half the players spend the evening in space they cannot reach.\n\nPick the format from the number of players you can actually confirm, not the one you would like to play. Ten confirmed players make a good 5-a-side or a thin 7-a-side. Fourteen make a proper 7-a-side. Anything above sixteen needs substitutes, a rotation plan, or both.\n\n## Weather and the season\n\nKuala Lumpur's rain is not evenly spread through the year. The afternoon storms that cancel evening games cluster in the wetter months, and a 6pm booking in those weeks is a gamble unless the pitch is covered. If you are committing a group to a weekly slot, ask the venue what happens when it rains: some roll the booking forward, some refund, and some keep the fee. That answer matters more than the hourly rate, because a squad that loses two sessions to rain in a month stops turning up.\n\n## A note on what this page is\n\nThis is ILWIR Editorial guidance on playing football in Kuala Lumpur, written from how pitches and social games actually work here. It is not a review of named pitches, and it does not publish rates we cannot confirm. Check surface, price and availability with the venue before you pay.",
    "faqs": [
      {
        "q": "Where can I play football in Kuala Lumpur?",
        "a": "Most social football in KL is played on artificial turf cages and futsal courts, usually 7-a-side or 5-a-side. Full grass pitches are limited and normally booked by clubs or leagues. Browse open sessions to find a game that already has a pitch booked."
      },
      {
        "q": "How much does a football pitch cost in Kuala Lumpur?",
        "a": "Pitches are hired by the hour and split across the squad, so the per-head cost depends on how many players you fill. Confirm the current rate with the venue; we do not publish rates we cannot verify."
      },
      {
        "q": "How do I find enough players for a football game in KL?",
        "a": "State the exact time and the fee per head when you post, and use a session listing so players can join and confirm themselves. Group chats produce maybes; a listing produces a roster."
      },
      {
        "q": "What should I check before booking a pitch?",
        "a": "Surface condition, whether it is covered, the floodlights, and parking. Worn turf and poor lighting cause injuries, and an uncovered pitch loses to a Kuala Lumpur afternoon storm."
      },
      {
        "q": "What shoes should I wear for football in Kuala Lumpur?",
        "a": "Match the boot to the surface. Turf boots for artificial grass cages, futsal shoes for a hard court. Playing a futsal court in turf boots is how ankles roll, and many venues will ask you to change."
      },
      {
        "q": "Is football in Kuala Lumpur usually 5-a-side or 7-a-side?",
        "a": "Most social games are 7-a-side on artificial turf cages, or 5-a-side on futsal courts. Full 11-a-side pitches are limited and usually booked by clubs or leagues, which is why smaller formats dominate."
      }
    ]
  }
};

export function cityPageForPath(path: string | null | undefined): CityPageEntry | undefined {
  if (!path) return undefined;
  return Object.prototype.hasOwnProperty.call(CITY_PAGES, path) ? CITY_PAGES[path] : undefined;
}
