# Contract — New i18n keys (added once by T006, all 7 locales: en, ms, ar, id, tr, ur, fr)

The English copy below is the source text. Translators keep the tone: disciplined, premium and respectful, with no fake urgency.

| Key | en |
|---|---|
| `home.stats.openSessions` | Open sessions |
| `home.stats.unknown` | Not available right now |
| `home.stats.stale` | Updated a moment ago |
| `home.intro.nearYou` | Sessions near you |
| `home.intro.inCity` | Sessions in {city} |
| `sessions.empty.radius.title` | No sessions within {km} km |
| `sessions.empty.radius.beyondCount` | {count} more beyond this distance |
| `sessions.empty.radius.beyondUnknown` | More sessions may be further away |
| `sessions.empty.radius.widen` | Widen to {km} km |
| `sessions.empty.radius.showAll` | Show all distances |
| `sessions.empty.radius.updated` | Showing sessions within {km} km |
| `admin.kpi.authLapse` | Session expired — sign in again to see this |
| `admin.kpi.error` | Couldn't load — retry |
| `admin.kpi.offline` | You're offline |
| `admin.list.range` | Showing {from}–{to} of {total} |
| `admin.journey.title` | Journey |
| `admin.journey.timeUnknown` | Time unknown |
| `admin.journey.loadMore` | Load older activity |
| `admin.journey.partial` | Some sources couldn't load: {sources} |
| `admin.store.businessDay` | {date} · business day ({tz}) |
| `membership.perk.comingSoon` | Coming soon |
| `membership.tier.unknown` | We couldn't confirm your plan — retry |
| `membership.tier.unavailable` | This plan isn't available to buy right now |
| `boost.state.pending` | Payment received — activating |
| `boost.state.delayed` | Taking longer than usual — we'll update you |

**Rules**
- Interpolation uses the existing `{name}` style in `src/lib/i18n.tsx`.
- `i18n-no-missing-keys.test.ts` must pass.
- RTL strings must not be hard-reversed; set the direction through `dir`.
