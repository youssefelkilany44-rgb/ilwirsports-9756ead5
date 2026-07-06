# `as any` Inventory — Supabase Function Layer

Generated: 2026-07-06T19:01:45.158Z
Total casts: **1226** across **115** files

Sort key: hot-file → path-risk (admin/staff=3, session/flex=2, other=1) → cast count.

| Rank | File | Casts | Hot | Risk |
|---:|---|---:|:-:|:-:|
| 1 | `src/lib/admin.functions.ts` | 56 | ✓ | 3 |
| 2 | `src/lib/staff-surfaces.functions.ts` | 32 | ✓ | 3 |
| 3 | `src/lib/bland-calls.functions.ts` | 30 | ✓ | 3 |
| 4 | `src/lib/admin-pulse.functions.ts` | 28 | ✓ | 3 |
| 5 | `src/lib/flex-leagues.functions.ts` | 33 | ✓ | 2 |
| 6 | `src/lib/session-wrapup.functions.ts` | 7 | ✓ | 2 |
| 7 | `src/lib/account.functions.ts` | 4 | ✓ | 1 |
| 8 | `src/lib/store-admin.functions.ts` | 35 |  | 3 |
| 9 | `src/lib/admin-player-command.functions.ts` | 21 |  | 3 |
| 10 | `src/lib/admin-articles.functions.ts` | 20 |  | 3 |
| 11 | `src/lib/admin-user-engagement.functions.ts` | 18 |  | 3 |
| 12 | `src/lib/admin-truth.functions.ts` | 17 |  | 3 |
| 13 | `src/lib/admin-security-findings.functions.ts` | 16 |  | 3 |
| 14 | `src/lib/admin-articles-preview.functions.ts` | 10 |  | 3 |
| 15 | `src/lib/membership-admin.functions.ts` | 10 |  | 3 |
| 16 | `src/lib/admin-entity-backfill.functions.ts` | 5 |  | 3 |
| 17 | `src/lib/admin-article-batch.functions.ts` | 4 |  | 3 |
| 18 | `src/lib/admin-users.functions.ts` | 3 |  | 3 |
| 19 | `src/lib/admin-users-geo.functions.ts` | 3 |  | 3 |
| 20 | `src/lib/bland-call-now.functions.ts` | 3 |  | 3 |
| 21 | `src/lib/admin-nav-prefs.functions.ts` | 3 |  | 3 |
| 22 | `src/lib/staff-lens.functions.ts` | 3 |  | 3 |
| 23 | `src/lib/wishlist-admin.functions.ts` | 3 |  | 3 |
| 24 | `src/lib/admin-articles-ai.functions.ts` | 1 |  | 3 |
| 25 | `src/lib/session-arena.functions.ts` | 93 |  | 2 |
| 26 | `src/lib/sessions.functions.ts` | 82 |  | 2 |
| 27 | `src/lib/session-fixtures.functions.ts` | 54 |  | 2 |
| 28 | `src/lib/session-manage.functions.ts` | 51 |  | 2 |
| 29 | `src/lib/sessions-mine.functions.ts` | 6 |  | 2 |
| 30 | `src/lib/session-attendance.functions.ts` | 6 |  | 2 |
| 31 | `src/lib/flex-order-state.functions.ts` | 2 |  | 2 |
| 32 | `src/lib/session-motivation.functions.ts` | 1 |  | 2 |
| 33 | `src/lib/organizer.functions.ts` | 48 |  | 1 |
| 34 | `src/lib/payments-flow.functions.ts` | 45 |  | 1 |
| 35 | `src/lib/venues.functions.ts` | 35 |  | 1 |
| 36 | `src/lib/orders.functions.ts` | 30 |  | 1 |
| 37 | `src/lib/achievements.functions.ts` | 21 |  | 1 |
| 38 | `src/lib/guest-checkout.functions.ts` | 21 |  | 1 |
| 39 | `src/lib/payouts.functions.ts` | 20 |  | 1 |
| 40 | `src/lib/host-ops.functions.ts` | 20 |  | 1 |

## Top 10 files — cast sites


### `src/lib/admin.functions.ts` (56 casts, risk 3, HOT)

- L98: `.from("email_send_log" as any)`
- L119: `.from("email_send_log" as any)`
- L138: `const key = (row as any).message_id || (row as any).id;`
- L270: `} as any);`
- L273: `for (const r of (grants.data ?? []) as any[]) {`
- L504: `.createSignedUploadUrl(QR_KEY, { upsert: true } as any);`
- L644: `.from("user_roles").select("*").eq("user_id", data.user_id).eq("role", data.role as any);`
- L648: `.insert({ user_id: data.user_id, role: data.role as any })`
- L656: `.eq("role", data.role as any);`
- L659: `.from("user_roles").select("*").eq("user_id", data.user_id).eq("role", data.role as any);`
- L890: `: { data: null as any };`
- L1016: `: { data: null as any };`
- L1035: `const firstImage = ((before?.product_images ?? []) as any[])`
- L1090: `const firstImage = ((p.product_images ?? []) as any[])`
- L1208: `const faqDraft = Array.isArray((draft as any).faq) ? (draft as any).faq : null;`
- L1209: `const pillarsDraft = (draft as any).pillars && typeof (draft as any).pillars === "object" ? (draft as any).pillars : null;`
- L1214: `const v = (pillarsDraft as any)[k];`
- L1312: `const meta: any = (p as any).metadata ?? {};`
- L1317: `const faq: any[] = Array.isArray((p as any).faq) ? (p as any).faq : [];`
- L1318: `const pillars: any = (p as any).pillars ?? {};`
- … +36 more

### `src/lib/staff-surfaces.functions.ts` (32 casts, risk 3, HOT)

- L88: `const u = (authRes as any)?.data?.user ?? null;`
- L93: `suspended: !!(suspRes.data && !(suspRes.data as any).lifted_at),`
- L94: `suspendReason: (suspRes.data as any)?.reason ?? null,`
- L95: `tier: (memRes.data as any)?.tier ?? "free",`
- L96: `tierStatus: (memRes.data as any)?.status ?? null,`
- L97: `tierExpiresAt: (memRes.data as any)?.period_end ?? null,`
- L98: `isVerified: !!(profRes.data as any)?.is_verified,`
- L99: `canOrganize: !!(profRes.data as any)?.can_organize,`
- L100: `organizerApprovedAt: (profRes.data as any)?.organizer_approved_at ?? null,`
- L101: `verifiedAt: (profRes.data as any)?.verified_at ?? null,`
- L175: `.update({ status: "void" as any })`
- L189: `await (supabaseAdmin.rpc as any)("recompute_flex_standings", { _league_id: (before as any).league_id });`
- L238: `.update({ status: "confirmed" as any })`
- L295: `providerRef = ((pay as any)?.provider_ref as string | null) ?? null;`
- L331: `.update({ status: "pending_refund" as any })`
- L379: `.eq("id", (s as any).host_id)`
- L388: `.eq("user_id", (s as any).host_id)`
- L394: `const parts = (partsRes.data ?? []) as any[];`
- L410: `if ((s as any).fee_cents) {`
- L415: `.eq("status", "paid" as any);`
- … +12 more

### `src/lib/bland-calls.functions.ts` (30 casts, risk 3, HOT)

- L56: `voice: (data as any).voice || DEFAULT_CONFIG.voice,`
- L57: `script_template: (data as any).script_template || DEFAULT_CONFIG.script_template,`
- L58: `marketing_line: (data as any).marketing_line || "",`
- L59: `marketing_enabled: !!(data as any).marketing_enabled,`
- L161: `const isHost = (session as any).host_id === callerId;`
- L175: `const hostTier = await tierFor(supabase, (session as any).host_id);`
- L181: `.eq("id", (session as any).host_id)`
- L183: `const trialSession = (hostProf as any)?.ai_call_trial_session_id ?? null;`
- L192: `.eq("id", (session as any).host_id);`
- L247: `if (part && (part as any).rsvp_status && ((part as any).rsvp_status === "in" || (part as any).rsvp_status === "late") && (part as any).recon`
- L258: `const profAny = prof as any;`
- L275: `const sessAny = (session ?? {}) as any;`
- L283: `if (sp && (sp as any).name) sportName = (sp as any).name;`
- L300: `const attemptId = (ins as any).id as string;`
- L347: `const hostId = (hostRow as any)?.host_id ?? user_id;`
- L396: `if ((session as any).host_id !== userId) {`
- L417: `const uid = (r as any).user_id;`
- L428: `for (const p of profs ?? []) names.set((p as any).id, (p as any).display_name ?? "Player");`
- L462: `const hostId = (sessForHost as any)?.host_id ?? userId;`
- L473: `const trial = (hostProf as any)?.ai_call_trial_session_id ?? null;`
- … +10 more

### `src/lib/admin-pulse.functions.ts` (28 casts, risk 3, HOT)

- L171: `((classRes as any).data ?? []).map((r: any) => [r.user_id, r.account_kind]),`
- L183: `for (const p of presenceRows as any[]) {`
- L190: `((threadsRes.data ?? []) as any[]).map((t) => [t.id, t]),`
- L195: `for (const r of (joinsRes.data ?? []) as any[]) if (eligible(r.user_id)) idsNeedingProfile.add(r.user_id);`
- L196: `for (const r of (attRes.data ?? []) as any[]) if (eligible(r.user_id)) idsNeedingProfile.add(r.user_id);`
- L197: `for (const t of (threadsRes.data ?? []) as any[]) if (eligible(t.user_id)) idsNeedingProfile.add(t.user_id);`
- L198: `for (const r of (susRes.data ?? []) as any[]) if (eligible(r.user_id)) idsNeedingProfile.add(r.user_id);`
- L205: `new Set(((joinsRes.data ?? []) as any[]).map((r) => r.user_id).filter(Boolean)),`
- L208: `new Set(((attRes.data ?? []) as any[]).map((r) => r.user_id).filter(Boolean)),`
- L218: `for (const r of (firsts ?? []) as any[]) {`
- L231: `for (const r of (firsts ?? []) as any[]) {`
- L245: `for (const p of (profs ?? []) as any[]) {`
- L260: `for (const r of (reportsRes.data ?? []) as any[]) {`
- L270: `for (const p of (extra ?? []) as any[])`
- L305: `for (const p of (pays ?? []) as any[]) {`
- L323: `for (const p of (extra ?? []) as any[])`
- L336: `for (const p of (newRes.data ?? []) as any[]) {`
- L357: `for (const p of (ondoneRes.data ?? []) as any[]) {`
- L375: `for (const r of (joinsRes.data ?? []) as any[]) {`
- L405: `for (const r of (attRes.data ?? []) as any[]) {`
- … +8 more

### `src/lib/flex-leagues.functions.ts` (33 casts, risk 2, HOT)

- L270: `} as any);`
- L337: `shipping_name: (season.leagues as any)?.name ?? "Flex League Entry",`
- L359: `name: \`Flex Entry · ${(season.leagues as any)?.name ?? "League"}\`,`
- L396: `} as any);`
- L653: `if (!org || (org as any).leagues?.organizer_id !== userId) throw new Error("not_authorized");`
- L806: `const orgId = (org as any)?.leagues?.organizer_id as string | undefined;`
- L807: `const slug = (org as any)?.leagues?.slug as string | undefined;`
- L842: `const orgId = (org as any)?.leagues?.organizer_id as string | undefined;`
- L912: `.eq("id", (r as any).id);`
- L937: `const leagueRow = (season as any).leagues;`
- L953: `const championRow = (standings ?? [])[0] as any;`
- L960: `league_id: leagueRow.id ?? (season as any).league_id,`
- L963: `payload: { league_name: leagueRow.name, season_name: (season as any).name } as any,`
- L964: `} as any);`
- L970: `const k = (row as any).division_id ?? "_none";`
- L983: `name: \`${leagueRow.name} — ${(season as any).name} Finals\`,`
- L1002: `.eq("id", (p as any).user_id)`
- L1004: `const name = (profile as any)?.display_name ?? "Player";`
- L1009: `captain_id: (p as any).user_id,`
- L1019: `user_id: (p as any).user_id,`
- … +13 more

### `src/lib/session-wrapup.functions.ts` (7 casts, risk 2, HOT)

- L34: `return data as any;`
- L205: `for (const v of (votes ?? []) as any[]) {`
- L215: `const attended = ((parts ?? []) as any[])`
- L232: `pmap = new Map(((profs ?? []) as any[]).map((p) => [p.id, p]));`
- L345: `for (const v of (votes ?? []) as any[]) {`
- L393: `} as any);`
- L435: `const ids = ((parts ?? []) as any[]).map((p) => p.user_id).filter(Boolean);`

### `src/lib/account.functions.ts` (4 casts, risk 1, HOT)

- L62: `.update({ deletion_requested_at: new Date().toISOString() } as any)`
- L74: `.update({ deletion_requested_at: null } as any)`
- L89: `const requestedAt = (data as any)?.deletion_requested_at ?? null;`
- L155: `.update(defaults as any)`

### `src/lib/store-admin.functions.ts` (35 casts, risk 3)

- L63: `const { supabase, userId } = context as any;`
- L86: `const { supabase, userId } = context as any;`
- L101: `const { supabase, userId } = context as any;`
- L108: `: { data: null as any };`
- L130: `const { supabase, userId } = context as any;`
- L172: `const { supabase, userId } = context as any;`
- L187: `const { supabase, userId } = context as any;`
- L194: `: { data: null as any };`
- L216: `const { supabase, userId } = context as any;`
- L238: `const { supabase, userId } = context as any;`
- L278: `const { supabase, userId } = context as any;`
- L291: `after: result as any,`
- L301: `const { supabase, userId } = context as any;`
- L313: `after: result as any,`
- L322: `const { supabase, userId } = context as any;`
- L331: `const snap: any = (row as any).snapshot ?? {};`
- L339: `version: { id: row.id, label: (row as any).label, created_at: (row as any).created_at },`
- L360: `const { supabase, userId } = context as any;`
- L397: `const { supabase, userId } = context as any;`
- L423: `const { supabase, userId } = context as any;`
- … +15 more

### `src/lib/admin-player-command.functions.ts` (21 casts, risk 3)

- L66: `const { supabase, userId: actorId } = context as any;`
- L131: `: Promise.resolve({ data: [] as any[] }),`
- L312: `((reportsRes as any).data ?? []).forEach((r: any) => {`
- L340: `const { supabase, userId: actorId } = context as any;`
- L443: `const { supabase, userId: actorId } = context as any;`
- L504: `const { supabase, userId: actorId } = context as any;`
- L520: `const { supabase, userId: actorId } = context as any;`
- L575: `const { supabase, userId: actorId } = context as any;`
- L587: `for (const r of (classes ?? []) as any[]) {`
- L605: `const { supabase, userId: actorId } = context as any;`
- L626: `const { supabase, userId: actorId } = context as any;`
- L635: `for (const r of (rows ?? []) as any[]) byUser[r.user_id] = r.account_kind;`
- L648: `const { supabase, userId: actorId } = context as any;`
- L661: `for (const r of (rows ?? []) as any[]) {`
- L698: `const { supabase, userId: actorId } = context as any;`
- L722: `const { supabase, userId: actorId } = context as any;`
- L746: `const { supabase, userId: actorId } = context as any;`
- L770: `const requestedAt = (privateRes.data as any)?.deletion_requested_at ?? null;`
- L805: `account_kind: (classRes.data as any)?.account_kind ?? null,`
- L806: `classified_at: (classRes.data as any)?.classified_at ?? null,`
- … +1 more

### `src/lib/admin-articles.functions.ts` (20 casts, risk 3)

- L48: `const e = error as any;`
- L74: `await assertAdmin((context as any).userId);`
- L141: `.contains("metadata", { trace_id: traceId, outcome: "success" } as any)`
- L144: `const prior = (priorRows ?? [])[0] as any;`
- L166: `await assertAdmin((context as any).userId);`
- L182: `actorId: (context as any).userId,`
- L183: `actorEmail: (context as any).claims?.email ?? null,`
- L214: `actorId: (context as any).userId,`
- L215: `actorEmail: (context as any).claims?.email ?? null,`
- L248: `await assertAdmin((context as any).userId);`
- L467: `const sim = jaccard(draftShingles, shingleSet(normalizeBody((row as any).body_md ?? "")));`
- L468: `if (sim > bestSim) { bestSim = sim; bestSlug = (row as any).slug; }`
- L534: `await assertAdmin((context as any).userId);`
- L542: `await assertAdmin((context as any).userId);`
- L561: `: { data: null as any };`
- L573: `actorUserId: (context as any).userId,`
- L574: `actorEmail: (context as any).claims?.email ?? null,`
- L595: `await assertAdmin((context as any).userId);`
- L602: `actorUserId: (context as any).userId,`
- L603: `actorEmail: (context as any).claims?.email ?? null,`

## Next-refactor recommendation

The highest-value single-file refactor is the top hot file with the most casts. Non-hot files with high cast counts (e.g. `session-arena`, `sessions`) are the next tier once the hot set is clean.
