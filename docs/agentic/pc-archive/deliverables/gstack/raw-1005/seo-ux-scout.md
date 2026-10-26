# seo-ux-scout — SEO/AEO/GEO + Profile/Settings discoverability (research only)
Repo: D:/app/ilwirsports2/_codex_work/phase-c-0929 (all paths relative to src/ unless noted). Date 2026-10-06.

## A. SEO / AEO / GEO

### Global plumbing (applies to every route)
- Root head `routes/__root.tsx:280-425`: default title/description, og:* (site_name, image 1200x630), twitter:card/title/description/image (generic copy), Organization+SportsOrganization JSON-LD (`@id https://ilwirsports.app#organization`, legalName KILANY (M) SDN BHD, areaServed MY/ID/UK/AE, sameAs x5, logo `/icon-512.png`) at :392-422.
- Root hreflang `__root.tsx:287-296`: EVERY route gets en-MY -> `/en-my{path}`, ms-MY -> `/ms-my{path}`, x-default -> `{path}`. Tested in `test/root-hreflang.test.ts`.
  - GAP (high): only `$locale.index`, `$locale.$sportCity`, `$locale.club.$slug`, `$locale.session.$slug`, `$locale.tournament.$id`, `$locale.u.$handle` exist. `/en-my/sessions`, `/ms-my/clubs`, `/ms-my/deen`, `/en-my/store` all hit `$locale.$sportCity.tsx:150-151` -> `parseSportCitySlug` null -> `notFound()`. So the tab pages advertise hreflang alternates that 404. Verify on prod with curl.
  - GAP: TanStack merges `links` by concatenation (no dedupe; node_modules/@tanstack/react-router/dist/esm/headContentUtils.js:54) while meta is deduped by name/property (:32-34). On `$locale.session.$slug` / `$locale.club.$slug` the root's 3 alternates AND the leaf's ~35 alternates are both emitted -> duplicate en-MY/ms-MY/x-default with conflicting hrefs (root x-default = `/session/slug`, leaf x-default = `/en-my/session/slug`).
  - Because meta dedupes child-first, tab routes that do not set twitter:* inherit the root's generic twitter:title/description (mismatch with og:title).
- Two Organization nodes with the same `@id` but different logo/description: root (`icon-512.png`) vs `lib/seo-jsonld.ts:57-75` `buildOrganizationNode` (`og-default.jpg`, different description, no areaServed). Should be one source.
- GEO inconsistency: `public/llms.txt:3` says "16+ countries" but Org areaServed lists 4. `llms.txt:20-21` lists /clubs and /deen as public pages, but /deen is `noindex` and auth-gated (see below).
- robots.txt (`public/robots.txt`): `User-agent: *` + explicit groups for GPTBot, OAI-SearchBot, ChatGPT-User, ClaudeBot, Claude-Web, PerplexityBot, Google-Extended, Applebot-Extended — all `Allow: /` with the same private disallows (/admin, /api/, /settings, /onboarding, /notifications, /orders, /gallery...). Nothing blocks /, /sessions, /clubs, /deen, /session/*, /club/*. /profile is not disallowed (relies on meta noindex — fine). Sitemap line :229.
- llms.txt exists (`public/llms.txt`, 58 lines). No llms-full.txt.
- Sitemap index `routes/sitemap[.]xml.ts` -> children pages/clubs/sessions/blog/sports/products/venues(+articles). `lib/sitemap-shared.ts:59-96` STATIC_PAGE_ENTRIES contains `/` and `/store` but NOT `/sessions`, `/clubs`, `/deen`.
- Tab auth guard: `lib/tabs-auth-guard.ts:13-22` public = `/`, `/store`, `/product/*`, `/sessions`, `/sessions/*`, `/clubs`. `/deen` is NOT public. Guard is client-only (`:46 if (!isClient) return {allow:true}`), so SSR renders but a guest browser is bounced to /login.
- There is no SSR query prefetch: no tab route has a `loader`; `router.tsx` has no `setupRouterSsrQueryIntegration`. Everything driven by `useQuery` renders its loading state in SSR HTML.

### Reusable helpers
- `lib/seo-jsonld.ts`: buildOrganizationNode :57, buildFaqJsonLd :132, buildArticleGraph :150, buildSportsEventJsonLd :188, buildBreadcrumbJsonLd :223, buildSportsOrganizationJsonLd :244, jsonLdScript :259.
- `lib/seo-landing-meta.ts:17` buildSeoLandingHead (WebPage + Breadcrumb + FAQPage graph, og:locale en_MY/ms_MY). Good template for tab hubs.
- `lib/seo-public-meta.ts` buildCitySeoHead :94, buildClubSeoHead :186 (SportsClub + BreadcrumbList + FAQPage), buildTournamentSeoHead :267.
- `lib/seo-i18n.ts:314` localizedPath; `lib/locales.ts:300` ALL_LOCALES; `lib/routes.ts:184` shareUrl.
- `lib/seo-public.functions.ts` public (no auth) server fns: getPublicClub :250, getCitySeoData :74, isSubstantialClub :587.
- Public data fns: `lib/home.functions.ts:85` getHomeFeed (no auth middleware); `lib/sessions.functions.ts:1184` listNearbySessions (no auth middleware); `lib/prayer-times.functions.ts:83` getPrayerTimes (no auth middleware).
- Existing faith article: `routes/blog.match-day-prayer-scheduling.tsx` (buildSeoArticleHead) — natural internal link from Deen.
- `/faq` (`routes/faq.tsx`) redirects to `/settings/support/faq` (noindex, and /settings is robots-disallowed) — so the FAQPage at `settings.support.faq.tsx:45-52` is never crawlable.

### Per route
| Route | head() | JSON-LD | SSR body for signed-out crawler | Sitemap | Gaps |
|---|---|---|---|---|---|
| `/` `_tabs.index.tsx:74-117` | title, desc, og:title/desc/image/url, keywords, geo.region, canonical. No twitter override, no og:locale | WebSite (:100-116), no SearchAction | NO. `HomePage` :516 useQuery(getHomeFeed) -> SSR `isLoading` -> `HomeSkeleton` :584 (no h1, no copy). Real h1 at :712 only after client fetch | yes (`/`) | Prefetch getHomeFeed in a loader (fn is public) or render a static SSR intro block (h1 + 2-3 sentence entity summary + FAQ). Add Organization ref/FAQPage, SearchAction optional, twitter:* |
| `/sessions` `_tabs.sessions.tsx:115-132` | title "Sessions — ILWIR", desc, og:title/desc/url, canonical | none | Partial: h1 `:707` renders; list is client-only (`useInfiniteQuery :380`, `enabled: viewerId !== undefined :441` — undefined while auth loading, i.e. always on SSR) | NO | Add to STATIC_PAGE_ENTRIES; ItemList of upcoming public SportsEvents (from listNearbySessions w/ default KL coords) or BreadcrumbList+FAQPage; twitter:*; og:image; fix hreflang |
| `/clubs` `_tabs.clubs.tsx:32-50` | title, desc ("private ... chapters"), og:*, canonical | none | NO, and worse for guests: `listClubs` requires auth (`lib/clubs.functions.ts:550-551`) and `withAuthFallbackArray` returns [] -> guests (and crawlers) see the empty state. ClubCard links to auth-gated `/clubs/$clubId` (`components/clubs/ClubCard.tsx:87`) instead of public `/club/$slug` | NO | Add a public listing fn (reuse seo-public pattern, `is_public=true` + isSubstantialClub), link cards to `/club/$slug` for guests, ItemList JSON-LD, sitemap entry, desc copy says "private" which hurts |
| `/deen` `_tabs.deen.tsx:45-65` | title, desc, `robots noindex,nofollow,noarchive` (:54), og:*, canonical | none | NO. Not a public tab path; `getDeenFeed` requires auth (`lib/deen.functions.ts:44-45`) and mixes public (`duas` :60-62, `quran_cards`) with private (`prayer_logs`, `dua_bookmarks`, `user_deen_settings`). Page renders skeleton/AuthLapseEmpty (:763-764) | NO | Owner wants public: (1) add `/deen` to isPublicTabPath; (2) split a new unauthenticated `getPublicDeenContent` (duas + quran_cards only) and keep logs/bookmarks/settings behind auth; (3) public prayer times via existing `getPrayerTimes` (no auth) for a default zone (KL / JAKIM WLY01) — no geolocation on SSR; (4) drop noindex; (5) FAQPage ("When is Zuhr in KL today?", "Can I pray before futsal?", "Dua before a match") + HowTo optional + Breadcrumb; link to blog.match-day-prayer-scheduling; (6) never render prayer_logs/streak/dhikr counts for guests or in SSR |
| `/$locale/session/$slug` `$locale.session.$slug.tsx:38-127` | full: title, desc, og:* incl locale, twitter:*, canonical, hreflang over ALL_LOCALES (:24-36) | SportsEvent (:84-106) with inLanguage, Place name only, organizer Person | Head yes (loader :39-65). Body NO: component re-queries (`useQuery :138`, no `initialData`) -> SSR shows PublicSessionPreview loading | NO (sitemap uses `/session/slug`) | Pass loader data as initialData; dedupe hreflang vs root; add address/geo to Place, BreadcrumbList; organizer -> Organization (avoid exposing host personal name?) |
| `/session/$slug` `session.$slug.tsx:21-119` | full og/twitter, canonical (shareUrl) | `Event` (not SportsEvent), no inLanguage/sport | Same: body client query (`useQuery`, no initialData) | YES (`sitemap-sessions[.]xml.ts`, public+scheduled, last 30d) | Use buildSportsEventJsonLd; initialData; Breadcrumb |
| `/$locale/club/$slug` `$locale.club.$slug.tsx:32-133` | full incl. robots index/noindex via isSubstantialClub (:74-88), og:locale, canonical->canonical_slug, hreflang | SportsOrganization + PostalAddress | YES (loader + `PublicClubPage` via useLoaderData :131) | NO (sitemap uses `/club/slug`) | No twitter:*; duplicate hreflang w/ root. Otherwise the best-in-class route |
| `/club/$clubId` `club.$clubId.tsx` (public twin) | buildClubSeoHead | SportsClub + Breadcrumb + FAQPage | YES | YES | reference implementation |
| `/clubs/$clubId` `clubs.$clubId.tsx:59-127` | title, desc, og:*, twitter:image, canonical = `/clubs/{id}` (self) | SportsOrganization w/ areaServed region | `requireAuthClient` (:60) is client-only (`lib/require-auth-client.ts:21`), so SSR renders but guests are redirected; content is member surface | no | Self-canonical competes with `/club/{slug}`. Set canonical to `/club/{slug}` when public, else `noindex` |

### AEO/GEO summary of gaps
1. Tabs have zero FAQ/Q&A blocks; FAQPage exists only on sport/city landings, blog, and public club pages.
2. No SSR body text on /, /sessions, /clubs, /deen for crawlers (skeletons). AI crawlers mostly do not execute JS.
3. Entity facts inconsistent (Org node x2, areaServed 4 vs llms "16+").
4. hreflang alternates point to non-existent locale tab routes (404) + duplicated on locale leaves.
5. /sessions, /clubs, /deen missing from sitemap-pages.

## B. Profile & Settings discoverability

### How a user reaches Settings today
- Only primary entry: icon-only gear in profile header `routes/_tabs.profile.tsx:510-516` (`Link to="/settings"`, aria-label `profile.accessibility.openSettings`, i18n exists in 7 langs `lib/i18n.tsx:6655`). It is the 4th of 4 identical 40px round buttons: `ProfileBellLink` :500, Moon -> `/deen` :502-508 (aria "barakah" but navigates to Deen — confusing), `ThemeQuickToggle` :509, gear :510.
- Bottom nav (`lib/main-nav.ts:26-34`): 7 tabs, no Settings (owner decision; don't add).
- Global `TopBar` (`components/layout/TopBar.tsx`): logo, Barakah toggle, notifications bell :198-221. No settings/avatar menu. Result: on /profile the bell appears twice (TopBar + profile header).
- Secondary entries: `components/settings/SettingsSearch.tsx:182,189`, `routes/clubs_.$clubId.manage.tsx:667`, `routes/membership.overview.tsx:152`, phone chip -> `/settings/account/edit` :604-610.
- Quick-links list `_tabs.profile.tsx:936-1005` (My orders, Rewards, History, Gallery, Membership) has NO "Settings & privacy" row. The Membership row has `to: null` -> renders an inert `<button>` with chevron (:976, :1000) — dead tap.
- Settings hub `routes/settings.tsx:21-23` (requireAuthClient, title only). Groups: Account :87, Barakah+Notifications :99, Privacy+Data :108, inline Theme/Language/Region/Motion/Haptics/Consent :117-124, Support+Privacy policy+Terms :128-136.

### Coachmark / hint infra
- No generic coachmark/tour component (grep coachmark|tour|spotlight|FirstVisit -> only `MembershipHomeSpotlight` promo card `components/membership/MembershipEntry.tsx:130`). `components/onboarding/` only has AvatarCropModal.
- Reusable bits: Radix tooltip `components/ui/tooltip.tsx`; first-run localStorage pattern `components/ask-ilwir/FloatingAskPill.tsx:266-267` (`ilwir:ask_pill_seen_v1` / `..._dismissed_v1`); `PushPromptBanner.tsx:38` DISMISS_KEY.

### Profile section order (render path `_tabs.profile.tsx:469-1019`)
1. Brand header (logo, "Identity" h1, bell, moon, theme, gear) :474-517
2. BoostBanner :519-521
3. MembershipProfileCard :524
4. Identity hero (avatar, name, @handle, phone chip, tier, builder chip, ILW id, PersonalMotivation, BoostDetailsCard, XP+Honours rail, Rings: attendance/streak/wins) :527-727
5. PlayerCard (AI insights) :730-740
6. ReferralInviteCard :742-747
7. ReputationRadarHero + AchievementBadges + ProfileCardExport :750-778
8. ProfileTopAchievements :780
9. ProfileRanks :782
10. SessionHeatmap + ProgressionChart :784-789
11. Stat tiles (Sessions, Hosted, MVPs, Salah, Honours) :791-852
12. ViewBreakdownCTA (scrolls back UP to radar) :854-871
13. CommunityBuilderSection :874
14. MvpHistorySection :882
15. Clubs (only section with an h2) :887-923
16. XpActivityFeed :928
17. ReminderCompanionCard :931
18. LegalAcceptanceCard :934
19. Quick links :936-1005
20. Sign out :1007-1014, SponsorDock :1016

### Confusion points
- ~20 stacked blocks, only one `<h2>` (Clubs :889); no grouping (Identity / Performance / Community / Account).
- Duplicated metrics: Honours in hero rail (:646-654) and stat tile (:821-827); wins/attendance rings vs stat tiles; achievements in AchievementBadges (:761) and ProfileTopAchievements (:780); XP in hero and XpActivityFeed.
- ViewBreakdownCTA below the stats scrolls back up to the radar — reversed flow.
- Moon icon labelled Barakah goes to /deen; TopBar has a separate Barakah toggle.
- Duplicate bell (TopBar + header).
- Inert Membership row; Settings missing from the list a user scans.
- LegalAcceptanceCard sits mid-page between reminders and links.
- `ReminderSettingsCard` (:2296) defined but never rendered (dead code).
- Privacy note: "Salah" (prayerDays30) stat tile :815-819 on the self profile — fine for self-view, but make sure the same tile/data never ships on public `/u/$handle` or OG cards (worship data must stay private).

### Recommended minimal premium pattern
1. Header: keep logo + title; right side = bell (or drop since TopBar has it) + single gear (Settings). Move theme toggle and moon/Deen out of the header (theme lives in Settings; Deen is a bottom tab). Gear gets `aria-label` already translated.
2. Add a first row "Settings & privacy" (Settings icon, subtitle "Account, notifications, privacy, language") to the quick-links card at :941, plus "Help & support" -> /settings/support. Make Membership row a Link (`/membership` / membershipEntry.to) or remove the chevron.
3. First-visit hint: small Radix Popover/Tooltip anchored to the gear, shown once after `identityState === "ready"`, text "Settings & privacy live here", dismiss on tap/outside, localStorage key e.g. `ilwir:profile_settings_hint_v1` (same pattern as FloatingAskPill:266). Respect reduced motion; no overlay/dim.
4. Group sections under 4 small h2 eyebrows: Identity (hero) / Performance (radar, stats, heatmap, MVPs) / Community (builder, clubs, referral) / Account (reminders, links, legal, sign out). Remove one of the duplicate Honours/achievement surfaces.
