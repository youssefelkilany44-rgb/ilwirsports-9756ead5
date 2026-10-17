# PRD 01 — Auth, Profile, Onboarding & i18n (BRD + PRD)
Version 2.0 · 2026-10-17 · Status: partial · Owning specs: 004, 007, 016, 018, 020, 021 · Owner gates: Publish, QA session, email confirmation, OAuth/native proof
Live baseline: e9d1a328 (recorded by spec 021, not re-probed here) · Supersedes: _superseded-2026-10-16/prds/01-auth-profile-i18n.md
Evidence scope: repository inspection, not a new live certification. Paths below are relative to D:/app/ilwirsports2/_codex_work/phase-c-0929/.

## 0. TL;DR (5 lines max)
- Release 021 repairs PHD5-003 with a request-owned locale provider seeded by serialized root data; no singleton compatibility shim.
- Preserve recoverable sign-in, safe redirects, consent exemptions, existing onboarding and private-field grants.
- Profile must expose settings and theme without inventing achievements, attendance, rankings or membership benefits.
- Companion and connector setup are owned by PRD 11; identity and locale are explicit shared contracts.
- New profile-language persistence and onboarding simplification are next-release work, not silently added to 021.

## 1. Business context (BRD)
### 1.1 Problem statement
- Non-English users receive contradictory server text and document direction; historical live PHD5-003 reproduced on eight Arabic/Urdu probes despite green unit tests (HANDOFF.md:10-24).
- Factory-only tests bypassed the production singleton at src/lib/i18n.tsx:6907-6923; source presence cannot close the runtime finding.
- Settings discoverability and stale community invite links are explicit owner requests, not inferred personas (ORL E1/E2/J2; OWNER_REQUEST_LEDGER.md:50-55,89-95).
### 1.2 Business objectives
- Correctness: all seven supported UI locales have identical SSR and first-client visible text, language and direction in the acceptance matrix.
- Recovery: a bare callback reaches a useful sign-in state within five seconds without a consent modal blocking it.
- Identity trust: self/public profile values agree where disclosure permits, and failed private reads never overwrite stored fields.
### 1.3 Why now / unlock / cost
- This is a root dependency for Home, private chats, Deen and admin acceptance; a locale repair confined to HTML attributes leaves the app broken.
- Deferral of the root fix keeps Arabic/Urdu launch acceptance blocked; no claim is made about revenue or adoption uplift.
### 1.4 Constraints
- Constitution I/IV/XV require separate source, deployment and browser evidence; III protects private columns; V forbids false empty states.
- Constitution VII/XII/XIV bind imagery, connected identity, responsive clarity and accessibility (.specify/memory/constitution.md:65-116,130-135,209-255).

## 2. Users & jobs-to-be-done (personas table: persona | JTBD | pains | trust needs)
| Persona | JTBD | Pains | Trust needs |
|---|---|---|---|
| Guest player | Browse before deciding to register | Premature gates and wrong language | No account needed for public value |
| Returning player | Recover access and resume intended route | Expired sessions and unsafe redirects | Clear recovery, private credentials |
| Arabic/Urdu reader | Read the first frame in the chosen language | English SSR and direction flashes | Deterministic RTL and readable numbers |
| Profile owner | Edit identity and control disclosure | Stale fields and hidden settings | Server-confirmed saves, no PII leakage |
| Community host | Share the current session | Old session invitation | Named destination and correct attribution |

## 3. Current state (what is shipped, file:line; what live QA found; ledger status table)
| Capability | Source-confirmed fact | Evidence status |
|---|---|---|
| Auth UI | /login owns login and signup; /signup redirects to signup tab | src/routes/signup.tsx:1-17; live signup UNVERIFIED |
| Callback | Broker/code handling and safe redirect exist; empty callback uses 1500ms session wait | src/routes/auth.callback.tsx:43-111; historical D-056 pass only |
| Consent | Recovery, login and onboarding exemptions exist | src/components/legal/LegalConsentGate.tsx:65-89; verify, do not rewrite blindly |
| Onboarding | Six canonical steps; phone/gender belong in merged step | src/lib/onboarding-manifest.ts:30-103 |
| Profile settings | Theme toggle, gear, hint and explicit settings row are mounted | src/routes/_tabs.profile.tsx:510-519,946-955 |
| Private editing | Public projection plus get_my_profile_sensitive_fields; failed reads throw | src/routes/settings.account.edit.tsx:51-106 |
| Locale | Factory exists but exported useLocaleStore remains module state | src/lib/i18n.tsx:6907-6923,7053-7078 |
| Locale URLs | $locale layout mutates attributes in an effect, not translated SSR | src/routes/$locale.tsx:1-47 |
| Language UI | Existing settings use native labels plus flags; writes cookie/local store only | src/components/settings/LanguageSettings.tsx:14-45,71-100 |
- Historical PHD5-003 live failure remains open under contradiction R1 C14; this analyst did not rerun browsers.
- No preferred UI-locale column appears in generated types: checks for locale/language and preferred-language/preferred-locale found only legal_accepted_language (src/integrations/supabase/types.ts:7306).
- A proposed profile locale must not reuse legal_accepted_language: that field describes consent evidence, not UI preference.

## 4. Competitive & best-practice benchmark (matrix ✅/⚠️/❌ vs 4–7 products + patterns to copy + anti-patterns) [cite]
Key: documented = supported by R2 cited source; unverified = no vendor claim; partial = ILWIR source exists without live closure.
| Pattern | ILWIR | Playtomic | Pickleheads | Spond public | Apple/W3C guidance |
|---|---|---|---|---|---|
| Value before account | Public routes exist | Account to join [1] | Documented [2] | Public signup [3] | Recommended [4] |
| Progressive profile | Six-step existing wizard | Initial level questionnaire [1] | Skill quiz per R2 | Not verified | Defer nonessential setup [4][5] |
| SSR language continuity | Partial; singleton defect | Not verified | Not verified | Not verified | Explicit remembered choice [6] |
| RTL direction semantics | Partial ar/ur | Not verified | Not verified | Not verified | Logical placement, preserve numbers [7] |
- Copy contextual permission requests, accessible native language names and recovery-first auth.
- Avoid onboarding carousels that block browsing, flags as language identifiers and client-only direction repair.
- These are design references, not claims that competitors provide ILWIR's exact privacy or locale architecture.

## 5. Scope
### 5.1 In scope (v1 = spec 021 slice)
- Request-owned SSR locale, first-client parity, all production locale consumers migrated, consent regression proof and scoped h1 checks.
- Existing profile/settings/onboarding behavior is fully specified as a regression contract, not permission to redesign it during 021.
### 5.2 Next (v2, future spec)
- Proposed 023-identity-localization: profile UI-locale persistence, contextual onboarding simplification, broader translation and profile parity repairs.
- Proposed 024-companion-messaging: companion backing and connector guidance; see PRD 11 for behavior and owner C1/C2/D2/D4/K1/K2.
### 5.3 Non-goals
- No new identity provider, authentication backend, rating formula, payment entitlement engine or collection of worship signals.
- No application edits, migrations, credential access, Publish or provider mutation are performed by this document-writing task.
### 5.4 Parking lot
- Email confirmation, login CSRF nonce and native OAuth acceptance require owner/security decisions; do not equate parked with resolved.

## 6. Key features (feature list with one-paragraph behaviour each)
- Locale foundation: root resolves one supported language before rendering; every translator and document attribute reads that same immutable seed.
- Safe authentication: login/signup, recovery, callback and reauthentication preserve an allowlisted local destination and never render secrets in errors.
- Existing onboarding: the six-step manifest remains authoritative; interrupted setup resumes without treating client telemetry as profile completion.
- Profile integrity: public sporting identity, private edit fields, sharing attribution and settings entry remain coherent through auth changes.
- Settings: account, sports, privacy, data, theme, motion and language remain navigable with one primary save/action per view.

## 7. User flows (numbered happy path + alternate + failure paths per flow; mermaid flowchart allowed)
1. Guest follows a supported locale URL → server resolves its language → public page renders → join requests login → callback resumes allowed local destination.
   - Alternate: an explicit browser choice controls an unprefixed route; a localized deep link overrides only that navigation, without silently rewriting a saved preference.
   - Failure: unsupported URL or invalid choice resolves by policy in section 12, identically on server and first client.
2. New user opens /signup → redirects to /login?tab=signup → accepts current agreements → creates account → manifest-guided onboarding → profile.
   - Alternate: position/avatar can be skipped where the existing manifest/UI allows; changing required fields is next-release work.
   - Failure: provider, captcha or save error leaves inputs and gives retry; never declare onboarded from a viewed final step.
3. Returning user opens forgot/reset → receives/uses recovery capability → saves password → signs in → pending consent appears only after recovery ends.
   - Alternate: bare /auth/callback short-circuits to login under the five-second budget.
   - Failure: expired/reused capability offers a new recovery request, never an endless spinner.
4. Owner edits profile → reads public and sanctioned sensitive fields → saves changed values → invalidates self/public caches → sees server-confirmed state.
   - Alternate: current session invite opens its named session; no eligible session means a share-first explanation.
   - Failure: failed sensitive read disables save rather than replacing phone/gender with blanks.

## 8. Screen-by-screen UX spec
All screens below inherit this binding state contract: loading is a sized skeleton/status, empty is a verified absence plus next action, error is plain language plus retry, restricted is sign-in/permission guidance, success follows authoritative readback, and offline never reports a pending write as saved.
Every screen supports en/ms/ar/id/tr/ur/fr, 44px targets, visible-label accessible names, DOM-order keyboard flow, focus-visible, AA light/dark contrast, 200% zoom and reduced motion. Numeric/contact fields use bidi isolation; RTL mirrors directional arrows, not photos or clocks.
### A01 — /login and /login?tab=signup (src/routes/login.tsx:85,314-325,501-569)
- Purpose/entry: authenticate from a gated action or auth link; primary Sign in or Create account; secondary recovery/provider and browse links.
- 375px: brand/back → one h1 → tabs → provider choices → labeled form → captcha → agreements for signup → one submit → privacy/help.
- Desktop ≥1024px: centered bounded form with optional noninteractive brand panel; field/focus order remains identical.
- States: auth check skeleton; empty fields explained; invalid credentials inline; restricted provider availability explicit; success resumes destination; offline preserves inputs with submit unavailable.
- Copy/trust: “Sign in” and “Create account”; signup versions name the actual legal documents; no guarantee that an email was delivered before provider acknowledgement.
### A02 — /signup alias (src/routes/signup.tsx:11-17)
- Purpose/entry: old bookmarks; primary automatic replace-navigation to /login?tab=signup; fallback link uses the same destination.
- 375px/desktop: brief localized redirect status only, not a second signup form or new onboarding design.
- Loading redirect is announced; empty/restricted are not data states; error offers the canonical link; success removes alias history; offline retains link. Inherit RTL/a11y.
### A03 — /forgot-password (src/routes/forgot-password.tsx:20)
- Purpose: request recovery; primary Send recovery link; secondary Back to sign in.
- 375px: back/title → email label/input → privacy-safe explanation → submit → acknowledged-request state; desktop max-width form.
- Loading disables duplicate submit; empty validates email; error retries without leaking account existence; restricted uses throttling explanation; success is request acknowledged, not inbox proof; offline keeps email.
### A04 — /reset-password (src/routes/reset-password.tsx:25)
- Purpose: redeem recovery; primary Save password; secondary request another link after expiry.
- 375px: title → capability status → new password/confirmation → requirements → save; desktop keeps single column.
- Loading resolves capability; empty is incomplete fields; error preserves safe inputs; restricted expired token shows recovery CTA; success clears secret fields; offline never queues passwords. Consent modal is absent.
### A05 — /auth/callback (src/routes/auth.callback.tsx:11-120)
- Purpose: broker/code return; primary complete routing, secondary login on failure; no marketing or consent interstitial.
- 375px/desktop: localized progress text and loader with bounded wait; reduced motion replaces spinner with static status.
- Loading distinguishes callback payload from bare route; empty payload exits quickly; provider error is escaped; restricted/expired returns login; success scrubs token URL before navigation; offline offers restart.
### A06 — /onboarding (src/routes/onboarding.tsx:236,1922-2368; src/lib/onboarding-manifest.ts:30-90)
- Purpose: existing identity setup; entry post-signup/resume; primary Continue or Finish; secondary Back and only supported Skip controls.
- 375px: progress/step name → current section → validation/help → safe-area sticky action; desktop bounded card, never six panels at once.
- Step welcome: explain sports/community value, privacy and what is required; no location/push permission on mount.
- Step sport_gender_phone: sports selection → gender → normalized phone with reason/consent text; each section has labels and visible completion state.
- Step skill_level: one selectable self-assessment with descriptions; do not label an unverified self-rating as a proven result.
- Step position: sport-relevant choice or supported skip; changing sport clears an invalid position with explanation.
- Step identity_jersey: identity/avatar upload and size; crop/permission failures allow the existing recovery path, never a blank step.
- Step review_finish: review saved values → Finish; completion requires persisted profiles.onboarded, not localStorage or an animation.
- States: resume skeleton; no sports explains required selection; failed save stays on step; auth lapse reauthenticates; success clears scoped resume state; offline draft remains unsaved.
### A07 — /onboarding/gender and /onboarding/phone aliases (src/routes/onboarding.gender.tsx:7-14; src/routes/onboarding.phone.tsx:9-21)
- Purpose: legacy deep links; primary navigate to the merged wizard section; phone next=/settings path uses only validated local routes.
- 375px/desktop: localized redirect status, with no extra form; focus lands at the relevant section heading after navigation.
- Loading/error/offline show fallback; empty next uses wizard; restricted auth resumes setup; success is navigation only. Never widen redirect authority.
### A08 — /profile (src/routes/_tabs.profile.tsx:205,510-519,877-878,946-969)
- Purpose: self sporting identity; primary Edit profile; secondary Settings & privacy, theme, session history and current-session share.
- 375px: name/avatar/tier → gear/theme → real sporting stats → community invitation → companion entry → explicit settings row; desktop separates identity and history columns.
- Components: ThemeQuickToggle, SettingsHint, CommunityBuilderSection and membership seam; companion behavior is PRD 11, not fake AI here.
- States: stats skeleton; genuine no activity invites discovery; error never becomes zero achievements; restricted guest sees sign-in; success reflects latest entitlement; offline shows last-updated state without share fabrication.
- Copy/trust: name the session on every invite; no stale-link fallback to an unrelated session; no public worship statistics or fabricated progress.
### A09 — /u/$handle and /$locale/u/$handle (src/routes/u.$handle.tsx:60-94,274-325; src/routes/$locale.u.$handle.tsx)
- Purpose: public sporting identity; primary Follow/Connect according to relationship; secondary permitted DM/share/report actions.
- 375px: back → public avatar/name → allowed sport facts → relationship action → public history; desktop summary plus content columns.
- Loading is a public-shell skeleton; unknown handle is real not-found; error retries; restricted private fields stay omitted; success changes relationship only after server authority; offline cannot claim follow sent.
- Localized deep link controls request language, not profile owner's language; retain emails/handles LTR and never leak private fields through metadata.
### A10 — /settings (src/routes/settings.tsx:21-35,84-145)
- Purpose: settings directory; primary choose a section; secondary Sign out and confirmed Reset settings.
- 375px: back/h1 → account status → search → section rows → theme/language/region/motion/haptics → consent → support; desktop two-column groups with same order.
- Loading identity does not show somebody else's email; empty search offers clear filters; error retries; restricted requires sign-in; success preference persists; offline indicates local-only changes.
### A11 — /settings/account (src/routes/settings.account.tsx:23-74)
- Purpose: account hub; primary Edit profile; secondary password, sessions and connected accounts.
- 375px: back/title → own account summary → four labeled rows; desktop bounded group; inherit all six states, especially unknown identity versus empty account.
- Trust: connected-account wording lists only provider availability confirmed by runtime; connector-specific guidance is PRD 11.
### A12 — /settings/account/edit (src/routes/settings.account.edit.tsx:35-116)
- Purpose: controlled identity edit; primary Save; secondary cancel/avatar crop.
- 375px: back/title → avatar → display name/handle/bio → private fields → sticky save; desktop 640px form with safe preview.
- Loading disables save; empty profile is distinct from read error; validation is field-level; restricted auth cannot mutate; success invalidates profile caches; offline retains dirty form.
- Inherit a11y/RTL; username/email/phone isolated LTR; tell users phone is private; no raw revoked-column select.
### A13 — /settings/account/change-password and /settings/account/sessions (src/routes/settings.account.change-password.tsx:11-14; src/routes/settings.account.sessions.tsx:11-14)
- Password screen: title → new/confirm fields → one Save; desktop bounded form; loading validates auth, empty validates fields, error retains safe state, restricted reauthenticates, success clears secrets, offline disables submit.
- Sessions screen: title → current device/session info → supported revoke/sign-out action; desktop same ordering; loading list skeleton, empty honest, error retry, restricted sign-in, success re-read, offline no false revoke.
- Each has one primary action, 44px controls and bidi-isolated device metadata; never imply per-device revocation where only global sign-out exists.
### A14 — /settings/phone and /settings/sports (src/routes/settings.phone.tsx:22-25; src/routes/settings.sports.tsx:15-18)
- Phone: back/title → existing private value → normalized edit → reason/consent → Save; desktop bounded form; failed read cannot become blank save.
- Sports: back/title → actual sport identities → sport-specific skill/position → Save; desktop grouped sections; no invented performance values.
- Both distinguish loading/empty/error/restricted/success/offline; save status is announced, selected controls have semantic state and RTL uses logical spacing.
### A15 — /settings/privacy and its visibility/online/invites/reputation/blocked leaves
- Source: src/routes/settings.privacy.tsx:25-97; leaf files settings.privacy.visibility.tsx, settings.privacy.online.tsx, settings.privacy.invites.tsx, settings.privacy.reputation.tsx, settings.privacy.blocked.tsx.
- Hub: back/title → current visibility → online state → invitation rule → blocked/report summaries; primary open a setting, desktop groups remain separate.
- Visibility leaf: explanation → actual public/friends/private selection → Save; online leaf: everyone/friends/hidden → Save; invites leaf: open/friends/clubs/none → Save.
- Reputation leaf: explanation of permitted sporting disclosure → actual visibility control → Save; no private worship score or inferred faith attribute.
- Blocked leaf: named blocked players → unblock action with confirmation; deleted players use “Unavailable account”, not exposed UUIDs.
- Each leaf at 375px is a single-column radio/list card; desktop bounded 640px; all six states apply independently and failed preference reads cannot imply a permissive default.
- Trust/a11y: explain effective audience; radio groups have legends; preserve focus on save and logical RTL back navigation.
### A16 — /settings/data, /settings/data/export and /settings/data/delete
- Source: src/routes/settings.data.tsx:16-75; src/lib/account.functions.ts:10-93; leaves src/routes/settings.data.export.tsx and settings.data.delete.tsx:25-28.
- Hub: back/title → privacy snapshot → export history/status → deletion status; primary choose an action; desktop bounded separate sections.
- Export: scope explanation → one Export data → ready/failed status → local download; no auto-share or analytics payload containing exported data.
- Delete: consequences and retained-record explanation → explicit confirmation → request/cancel scheduled deletion; never label a request as completed erasure.
- 375px stacked cards and safe-area action; desktop readable line length. Loading/error/restricted never become “no request”; success needs readback; offline cannot enqueue deletion.
- Focus returns after confirmation; destructive language is explicit in all locales; preserve required business records without public identity leakage.
### A17 — Language chooser inside /settings and public PageLocaleSwitcher
- Source: src/components/settings/LanguageSettings.tsx:14-100; src/components/seo/PageLocaleSwitcher.tsx.
- Purpose: explicit language choice; primary select language; secondary reset browser preference; profile “remember across devices” is next only.
- 375px one native-name list; desktop may use two columns while preserving radio order; remove language flags in the future design.
- Loading uses root seed, not navigator inference; empty unsupported choices are omitted; error explains persistence failure; restricted profile sync preserves local choice; success announces selected language; offline uses cookie/local behavior honestly.
- Conflict resolution follows section 12, including localized route equivalents; no choice silently rewrites unrelated URL content or profile data.

## 9. Design preferences (luxury obsidian/gold/emerald tokens, typography, spacing, motion ≤200ms, imagery modesty (Constitution VII; knees covered), one primary CTA per view, light-mode contrast, no pop-ups in money flows)
- Use existing semantic tokens, readable body type, 16px form text and 8px spacing rhythm; gold is emphasis, not low-contrast body text.
- One primary CTA per screen; sticky actions respect keyboard and safe area without overlapping navigation.
- Motion ≤200ms and reduced-motion alternatives; no pulsing “AI thinking” when no request is running.
- Sports imagery covers knees; do not regenerate sacred text or introduce urgency, testimonials or unproven benefit claims.

## 10. Functional requirements
| ID (AREA-FR-nn) | Requirement (MUST/SHOULD) | Priority P0/P1/P2 | Source (ledger/finding) | Acceptance (Given/When/Then) | Release (021 / next) |
|---|---|---|---|---|---|
| AUTH-FR-01 | MUST allocate locale state per server request and client app instance | P0 | PHD5-003; 021 FR-001 | Given overlapping ar/ur requests, When the real root renders, Then stores and snapshots are distinct and each response contains its own translated text | 021 |
| AUTH-FR-02 | MUST serialize root locale and seed all descendants before first render | P0 | PHD5-003; 021 FR-002 | Given an ar cookie, When SSR is hydrated without storage, Then lang, dir and visible strings agree with zero recoverable hydration errors | 021 |
| AUTH-FR-03 | MUST remove production singleton consumers, not retain a compatibility shim | P0 | User mandate; R1 C14 | Given all production imports, When migration is checked, Then no exported module store, getState singleton or module request read remains | 021 |
| AUTH-FR-04 | MUST honor explicit route/choice conflict rules | P0 | OL L030/L125; PHD5-003 | Given saved ms and /ar-sa deep link, When rendered and then unprefixed navigation occurs, Then route is ar and unprefixed returns to ms without overwriting choice | 021 |
| AUTH-FR-05 | MUST preserve recovery consent exemptions and bounded bare callback | P1 | OL L187; D-055/056 | Given a bare callback or reset link, When opened, Then consent never blocks recovery and bare callback reaches login within five seconds | 021 verification |
| AUTH-FR-06 | MUST record signup agreement versions idempotently | P1 | OL L187 D-057 | Given the same signup completion twice, When agreements persist, Then accepted versions remain consistent without duplicate consent records | next 023; regression now |
| AUTH-FR-07 | MUST retain six manifest steps and server completion authority | P1 | R1 onboarding; manifest | Given interrupted setup, When resumed and finished, Then the correct step returns and completion requires profiles.onboarded readback | next 023; regression now |
| AUTH-FR-08 | MUST expose gear, settings row and theme control on Profile | P1 | ORL J2; FR-016-40 | Given a signed-in profile, When viewed at 375px, Then Settings & privacy and theme are keyboard/touch reachable without overflow | next 023; regression now |
| AUTH-FR-09 | MUST share the current eligible session with correct attribution | P1 | ORL E1/E2; R1 R12 | Given session A then B becomes current, When invite is copied, Then destination and share attribution reference B, never cached A | next 023; regression now |
| AUTH-FR-10 | MUST never blank private fields after failed reads | P0 | Constitution III/V; edit source | Given sensitive-field RPC failure, When edit opens and Save is attempted, Then save is blocked and stored phone/gender stay unchanged | next 023; regression now |
| AUTH-FR-11 | MUST use canonical sporting ratings for self/public views | P1 | OL L127/L126/L128 | Given identical authorized sporting records, When both profile views render, Then rating/identity agree and worship data is absent | next 023 |
| AUTH-FR-12 | SHOULD persist an explicitly opted-in UI locale across devices | P2 | R2 [62]; proposed schema | Given an authenticated choice opted into profile sync, When a new device opens an unprefixed page, Then profile preference seeds SSR unless explicit device choice wins | next 023 |
| AUTH-FR-13 | MUST cover translated names, RTL, all six states and light mode | P1 | OL L124/L125/L133; REQ-UUX-01..04 | Given every A-screen in ar/ur and light/dark, When keyboard and 375px audits run, Then no overflow, unlabeled controls or inaccessible state remains | 021 root coverage; broader polish next |
| AUTH-FR-14 | MUST validate local return routes without widening OAuth authority | P0 | OL L187; callback source | Given external or malformed redirect input, When callback resolves, Then only allowlisted local fallback is used and no token enters logs | 021 regression |

## 11. Non-functional requirements (security/RLS/column grants, privacy/PDPA, performance p75 targets, SSR determinism, i18n/RTL, a11y WCAG 2.2 AA, observability, idempotency for money)
- Security: retain RLS and column grants; never select phone/email/country/bank fields from the public profile projection.
- SSR: root result is a validated language/direction/source tuple, serialized safely by the framework; no request state stored in module scope.
- Caching: authenticated/profile-sensitive HTML is private; language-varying cache keys cannot share one user's locale/profile with another.
- Performance targets, not measured claims: p75 LCP ≤2.5s, INP ≤200ms, CLS ≤0.1; record test environment and sample, not “fast” without data.
- Accessibility: WCAG 2.2 AA plus product target ≥44px; focus restoration and error summary must work in Arabic/Urdu and at 200% zoom.
- Privacy: never log callback tokens, passwords, private edits or worship data; diagnostic reason codes are fixed and non-PII.
- Payment: this area never mints entitlements from client state; existing authoritative membership updates remain owned by membership/commerce.

## 12. Data & technical design (tables/columns from types.ts, RPCs, server fns, MCP tools, events; what changes)
### Existing boundaries
- Profiles carry public identity and onboarded outcome; profiles_private carries legal agreement evidence (src/integrations/supabase/types.ts:7285-7306).
- get_my_profile_sensitive_fields is the sanctioned private edit seam; buildProfileUpdate only includes changed phone/gender (src/routes/settings.account.edit.tsx:51-97).
- getLocaleDocumentAttributes and translate are reusable pure functions; useI18n currently reads singleton state (src/lib/i18n.tsx:6939-6941,7037-7063).
### Proposed 021 root contract
- Introduce a request resolver at src/lib/locale-resolution.ts and a provider in src/lib/i18n.tsx; these are proposed paths/change shapes, not shipped files.
- Resolve in __root loader/beforeLoad from that request, return {locale,dir,source}; create one provider store with useState/useRef from serialized root data for the whole tree.
- All hooks and non-React callers must consume provider context or accept locale explicitly; SSR outside provider fails visibly in development, never falls back to a hidden singleton.
- Remove useLocaleStore export, .persist.rehydrate() root call and route-level language effects; do not keep a compatibility store or lazy getRequest at import time.
### Locale conflict policy
- Supported UI languages are en/ms/ar/id/tr/ur/fr (src/lib/i18n.tsx:19); regional market registry is broader and must not masquerade as translated UI support.
- For supported localized routes: route language wins for that navigation, then explicit cookie choice, then a securely available profile UI preference, then weighted Accept-Language, then en.
- Invalid nonempty ilwir_locale resolves to en on both sides for 021, matching spec.md:163; missing cookie permits browser negotiation. Never infer language from IP.
- Visiting a deep link does not persist a new choice. Selecting a language on a localized route navigates to an existing equivalent; if none exists, preserve content and explain availability instead of inventing a route.
- Cookie beats conflicting profile preference on this device. Login never silently overwrites an explicit choice; offer “Use account language” after hydration as an explicit action only.
- Existing profile preference storage is not implemented by 021; until approved next-schema work exists, resolver omits that stage rather than reusing legal_accepted_language or assuming a column.
- localStorage is not a server seed and may not rehydrate over first paint. Legacy localStorage may only be offered as a user-confirmed preference after hydration.
- Logout clears identity-bound preference cache but retains an explicitly chosen device cookie; reset language clears cookie and next request negotiates again.
- /ar alias redirection is an owner decision (D-059); unknown paths remain real 404s, not generalized locale redirects.
### Proposed next schema
- If approved, add nullable profiles_private.ui_locale with a seven-language check and explicit opt-in save function; self-only access, no public projection and no backfill from consent language.
- account/functions and auth transition caches must invalidate by user identity; delayed prior-user responses cannot overwrite a later sign-in.

## 13. Edge cases & alternative scenarios (≥10 per area; think one step ahead: concurrency, refunds, timezones/prayer times, deleted users, role changes mid-session, slow network, duplicate taps, locale switch, guest→signed-in)
1. Concurrent ar/ur SSR: separate providers, query caches and serialized data; test actual root integration.
2. Missing cookie with Accept-Language ms-MY: supported weighted fallback without client language flash.
3. Invalid nonempty cookie: deterministic en until user chooses; malformed cookie parsing must not throw.
4. ms cookie plus ar-sa deep link: ar for that page; cookie stays ms.
5. Profile fr plus explicit ur cookie: ur wins; no sign-in surprise.
6. localStorage ar plus SSR en seed: no automatic hydration overwrite; offer explicit import only.
7. User A logs out while request resolves for A after B signs in: ignore stale A result and clear private caches.
8. Expired recovery token: show fresh-request CTA; do not gate with legal consent.
9. Bare callback offline: bounded failure and sign-in link, not an indefinite loader.
10. Duplicate Finish taps: one completion authority and no duplicate agreement record.
11. Failed sensitive profile read: Save remains disabled; retry does not overwrite dirty safe fields.
12. Username collision or deleted public user: conflict/not-found state without leaking account metadata.
13. Avatar permission denied: file-picker/skip path consistent with required manifest fields.
14. Current invite session is cancelled: show unavailable/current-session selection rather than stale cached URL.
15. Locale switch mid-edit: preserve safe dirty form, keep phone/handle order and translate validation without losing focus.
16. Role/membership changes mid-session: refetch authority; never infer entitlements from a theme or tier ring.

## 14. Dependencies (other areas/PRDs, owner gates, external providers)
- PRD 02 consumes the root locale contract and real public routes; PRD 11 consumes safe identity/locale for chat and connector setup.
- PRD 12 consumes locale without emitting worship analytics; root instrumentation changes must respect its strict exclusion.
- Owner provides approved QA sessions, provider configuration decisions, migration approval for next schema, and Publish/exact-build evidence.
- Email confirmation and real Google/Apple/native sign-ins remain external evidence obligations, not completed by source tests.

## 15. Metrics (North Star, inputs, guardrails; each with source table/event "exists file:line" or "missing")
- North Star: correct first-paint locale across seven languages; measured by root SSR/hydration acceptance artifacts, not claimed production user counts.
- Input: onboarding completion uses profiles.onboarded, explicitly documented at src/lib/onboarding-manifest.ts:94-103.
- Input: onboarding step events exist in the manifest at src/lib/onboarding-manifest.ts:38-88; telemetry is not completion authority.
- Guardrail: zero cross-request locale leaks and zero recovery-route consent interceptions in the test matrix.
- Guardrail: zero sensitive profile fields in public responses; source/RLS and browser artifacts are separate evidence.
- Missing/proposed: a locale-parity live dashboard is not asserted to exist; use release QA artifacts instead of inventing analytics.
- Deen routes and worship interactions never contribute analytics, including page events; section 15 does not override PRD 12.

## 16. Risks (likelihood × impact, mitigation)
| Risk | Likelihood × impact | Mitigation |
|---|---|---|
| Singleton retained through an import helper | High × High | Migrate every production consumer and prohibit compatibility state |
| Factory tests pass while root fails | High × High | Concurrent actual-root SSR plus hydrateRoot test with storage unavailable |
| Shared cache leaks profile language | Medium × High | Private authenticated response and request/user-scoped cache tests |
| Broader locale registry promises untranslated UI | Medium × Medium | Explicit seven-language support matrix and honest unavailable route |
| Onboarding redesign grows 021 | Medium × High | Freeze manifest; next-release requirements separate from regression gates |

## 17. Open questions / owner decisions (only genuinely open; cite contradiction IDs)
- R1 C14: close only after real root and published ar/ur probes; accepting an en-only launch would be a distinct owner release decision, not closure.
- D-059: approve /ar and /ar/ → /ar-sa, or retain honest 404; no alias invented by the analyst.
- Email confirmation/CSRF/native OAuth: owner/security approves configuration and acceptable sign-in evidence; historical “zero real sign-ins” remains UNVERIFIED here.
- Profile locale sync is next 023 and requires explicit schema/retention approval; baseline 021 does not depend on inventing this storage.
- R1 C1/C2: profile tier links consume authoritative membership truth; no stale RM19.90 prices or assumption that NULL provider plans are impossible.

## 18. Ledger traceability (every ledger row for this area → FR id or explicit non-goal/deferral with reason)
Lineage format: original owner/spec → frozen ledger row → verified boundary → FR → PIP phase → evidence required. DONE in an old ledger is not automatically live closure.
| Ledger / original source | Disposition / requirement mapping | PIP phase / proof |
|---|---|---|
| ORL E1/E2, OWNER_REQUEST_LEDGER.md:54-55 | AUTH-FR-09; preserve source fix, live verification outstanding | P3; current-session invite + attribution readback |
| ORL J2, OWNER_REQUEST_LEDGER.md:94 | AUTH-FR-08; theme control exists, maintain regression | P3; 375px profile |
| ORL D1, OWNER_REQUEST_LEDGER.md:43 | AUTH-FR-13/14 navigation cross-reference; connect details owned by 11 | P3; explicit safe fallback |
| ORL J1/J3, OWNER_REQUEST_LEDGER.md:93-95 | AUTH-FR-13; broad polish next 023, owner light-mode gate retained | P3/P4; state-by-state contrast |
| ORL C1/C2/D2/D4/K1/K2, OWNER_REQUEST_LEDGER.md:36-46,101-102 | Explicit handoff to PRD 11 MSG-FR-08..13; no loss through area bucketing | PRD 11 P2/P3 |
| REQ-UUX-01/02/03/04, master ledger:156-159 | AUTH-FR-08/13/14; no wholesale DONE inheritance | P3/P4; tokens, viewport, Back, AA |
| REQ-MEM-07, master ledger:67 | AUTH-FR-08 profile display consumes membership authority; grant logic out of scope | P3 cross-area readback |
| OL L030 → specs/004-ilwir-experience-expansion/tasks.md:273 | AUTH-FR-01..04/13 RTL verification, not a language-attribute-only pass | P1/P4; route matrix |
| OL L041 → specs/004-ilwir-experience-expansion/tasks.md:452 | Avatar cropping sub-obligation AUTH-FR-10; club media remains PRD 04; next 023 | P3; denied/crop states |
| OL L124 → specs/007-launch-readiness-programme/tasks.md:195 | AUTH-FR-13; visible strings and accessible names, broader inventory next | P3/P4 |
| OL L125 → specs/007-launch-readiness-programme/tasks.md:197 | AUTH-FR-04/13; 375px reading/focus/overflow evidence | P1/P4 |
| OL L126 → specs/007-launch-readiness-programme/tasks.md:207 | AUTH-FR-11; verify displayed XP source only; no XP engine rewrite | P3; next 023 |
| OL L127 → specs/007-launch-readiness-programme/tasks.md:208 | AUTH-FR-11 self/public canonical rating equality | P3; next 023 |
| OL L128 → specs/007-launch-readiness-programme/tasks.md:210 | AUTH-FR-11/13 identity coverage; PRD 11 owns message surfaces | P3/P4 |
| OL L132 → specs/007-launch-readiness-programme/tasks.md:216 | Full companion backing deferred to PRD 11 MSG-FR-08/09; not silently closed | PRD 11 P3 |
| OL L133 → specs/007-launch-readiness-programme/tasks.md:224 | AUTH-FR-13; owner-gated light parity, deep admin excluded | P3/P4 |
| OL L187 → specs/018-phase-d-v4-remediation/tasks.md:75 | AUTH-FR-05/06/14; D-055/056/057 individually proven | P2/P4 |
| PHD5-003, HANDOFF.md:13-14 | AUTH-FR-01..04; R1 C14 source/live contradiction retained | P1/P4; first HTML and live hydration |
| FR-016-40, specs/016-launch-money-and-growth/spec.md:62 | AUTH-FR-08; original requirement read directly; no invented live completion | P3 verification only |
- Cross-area release obligations (Publish/build identity/QA sessions) remain owner/release gates, not product FR completion.
- Frozen open-ledger evidence is null; this PRD maps obligations but does not mutate or close that ledger.

## 19. Sources
- Primary owner evidence: OWNER_REQUEST_LEDGER.md:32-55,89-109; evidence/store-first/OWNER_REQUIREMENTS_LEDGER.md:120-159.
- Frozen lineage: specs/020-release-journey-closure/open-ledger.json:445-451,1385-1481; original task paths are named in section 18.
- Current release authority: specs/021-trust-admin-mcp-closure/spec.md:30-39,163-182; research/_prd-pip-standard.md:9-23,106-117.
- Historical live evidence: HANDOFF.md:10-24,31-41; research/R1-user-evidence.md:43-93,662-683 (secondary synthesis).
- Repository implementation: src/lib/i18n.tsx:6907-7078; src/routes/__root.tsx:451; src/routes/$locale.tsx:15-47; source screen citations in section 8.
- External research: research/R2-competitive-consumer.md:289-322; external behavior is reported as documented there, not freshly re-fetched by this analyst.
- [1] Playtomic account/initial level references, R2 [5]/[6]: https://playerhelp.playtomic.com/hc/en-gb/articles/19832151055121-How-to-sign-up-for-an-Open-Match-Padel-Tennis
- [2] Pickleheads Pro: https://www.pickleheads.com/pro
- [3] Spond public events: https://help.spond.com/app/en/articles/682684-public-events-beta
- [4] Apple onboarding: https://developer.apple.com/design/human-interface-guidelines/onboarding
- [5] NN/g onboarding: https://www.nngroup.com/articles/mobile-app-onboarding/
- [6] W3C language negotiation: https://www.w3.org/International/questions/qa-site-conneg
- [7] Material RTL: https://m3.material.io/foundations/layout/bidirectionality-rtl
