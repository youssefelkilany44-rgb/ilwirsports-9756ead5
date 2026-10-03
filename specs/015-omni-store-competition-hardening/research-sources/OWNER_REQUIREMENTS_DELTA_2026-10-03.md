# ILWIR SPORTS — Owner Requirements DELTA (2026-10-03)

Purpose: owner requirements, decisions and complaints from about the last 2 months (Aug to Oct 2026) that are **not already captured**, or only partly captured, in:
- `REQ-*` = `phase-c-0929/evidence/store-first/OWNER_REQUIREMENTS_LEDGER.md`. It is byte-identical to `phase-c-review-0929/OWNER_REQUIREMENTS_LEDGER.md`.
- `UPD-*` = `phase-c-0929/evidence/store-first/LEDGER_UPDATE_2026-10-02.md`
- `ORQ-*` = `phase-c-0929/OWNER_REQUEST_LEDGER.md` (sections A–L)

Column "In ledger?" values:
- `N`: not in any ledger.
- `P(<id>)`: partly covered. The ledger row is narrower than what the owner asked for.
- `Y(<id>)`: already there. These rows are kept only when the owner repeated the item, as context.

Column "Phase D live?" means proven live in `PHASE_D_REPORT_2026-10-02.md` (S01–S32 and Matrices B–F).

## Source aliases (line = file line number)
| Alias | Path |
|---|---|
| AG | `C:/Users/joo/Downloads/ILWIR SPORTS - Review Antigravity Report last last very last.md` |
| RS | `C:/Users/joo/Downloads/ILWIR SPORTS - Release state reconciliation_2026-09-25_02-25.md` |
| IM | `C:/Users/joo/Downloads/ILWIR SPORTS - Implementation model recommendation_2026-09-20_22-33.md` |
| TX | `C:/Users/joo/Documents/webapp-lovable-transcript-019f4238.md` (owner `**User:**` turns) |
| BUS | `C:/Users/joo/Downloads/ILWIR_ALL_IN_ONE/00_Brain/AGENT_BUS.md` |
| PREF | `C:/Users/joo/Downloads/ILWIR_ALL_IN_ONE/00_Brain/PREFERENCES.md` |
| DRIFT | `C:/Users/joo/Documents/Second_Brain/02_Knowledge/ilwirsports_drift_registry.md` |
| MSTORE | `C:/Users/joo/Documents/Second_Brain/04_From_Config/ILWIR SPORTS/Memory/ilwir-store-build-spec.md` |
| SPEC13 | `D:/app/ilwirsports2/_codex_work/phase-c-0929/specs/013-store-platform-expansion/spec.md` |

Sources that could not be mined:
- `ILWIR SPORTS - Implementation model recommendation.md` (no date suffix) is actually a **PDF binary**. It was not mined.
- The 3 `.docx` variants were not mined.
- The Second_Brain `HANDOFF.md` has no owner-voice content. It only holds agent rounds and CV work.

---

## 1. Store / Omni-store
| # | Requirement (owner phrase) | Source | In ledger? | Phase D live? |
|---|---|---|---|---|
| D-STR-01 | Omni-store: the owner can create **any product type**: physical, paid digital, downloadable, **free physical, free digital**. "Can I add any type of products, whether digital, physical, download, free, everything?" | IM:9083, IM:21101 | P(REQ-STR-03 covers physical + paid digital only) | N (only jersey + 3 boosts proven) |
| D-STR-02 | Gumroad-like flow for free and digital products. "you know Gumroad? We can do Gumroad also for free products or digital products" | IM:21101 | N (SPEC13 FR-154 drafted; no ledger row) | N |
| D-STR-03 | Adding a new product or product type must be quick and must not need re-engineering. "Imagine we'll take a long time doing the same thing… make everything future-proof" | IM:19831 | N | N |
| D-STR-04 | Add products in 3 ways: **admin manual upload**, **MCP**, **ChatGPT chat**. "upload the manual product also from there easily… Shopee, AliExpress" | IM:21101, RS:32007, TX:3273 | P(ORQ-K2 import skill only) | N |
| D-STR-05 | From a photo or a product link, AI produces ILWIR-branded photo variants, SEO and a full product page automatically. Admin can edit or remove anything. "full auto" | TX:3273, TX:9853 | P(ORQ-K2) | N |
| D-STR-06 | Brand protection on AI-rebranded product photos: follow the brand bible, with guidance prompts for the AI | TX:9853 | N | N |
| D-STR-07 | Shopify-style per-product custom fields/"blocks", for example jersey name and number captured per order. "maybe can add blocks… like Shopify… WooCommerce" | AG:4288 | P(REQ-STR-06 covers jersey only) | Y for jersey (S23–S29); N for the generic block system |
| D-STR-08 | Document the ideal product photo sizes, and add them to skills and MCP so agents know them. "what is the image of the product perfect photos size" | IM:19831 | N | N |
| D-STR-09 | No catalogue, product-name or photo changes without owner consent. "A lot of things has been changed without my consult… Bring the products of ILWIR Obsidian Energy back" | IM:10046, IM:21101 | P(REQ-STR-05 restored) | Y (Obsidian PDP live) |
| D-STR-10 | Package showcase photos for each Obsidian package must never be removed. "Why the photos has been removed?" | IM:21101 | P(REQ-STR-05) | P (gallery proven; per-package photos not itemised) |
| D-STR-11 | Customer journey after a successful payment, for each persona (guest, new sign-up, free, each tier): what they see and how they open order status | IM:21101 | P(REQ-STR-14/15) | P (guest only) |
| D-STR-12 | Share-from-phone behaviour on the PDP must work ("what will happen if click share while in the phone") | IM:18367 | N | N |
| D-STR-13 | "Can I share now the store, the product link?" The PDP link must be shareable and work as a sales link | IM:9083, RS:20472 | P(ORQ-A1 og:image) | N |
| D-STR-14 | Ask from the owner (founder, 2026-07): guest buys from an ad or link with no signup wall; email captured and a passwordless account created automatically | MSTORE:65-66 | P(REQ-STR-14) | P (guest checkout Y; auto-account N) |

## 2. Payments
| # | Requirement | Source | In ledger? | Phase D live? |
|---|---|---|---|---|
| D-PAY-01 | Every payment flow must be correct in amount and discount everywhere, including session, club, league and membership payments. "make sure all payments flows are working and amount all ok" | TX:20051 | P(REQ-PAY-03, REQ-MEM-03) | P (store only) |
| D-PAY-02 | The "Pro" account discount was not applied when the owner tested. This is a regression to re-verify on a Pro account | TX:20051 | P(REQ-MEM-03) | N (proven on Elite QA only) |
| D-PAY-03 | Successful payment shows an accepted state "fast and responsive" | ORQ-F2 | Y(ORQ-F2) | P (receipt page Y; speed not measured) |
| D-PAY-04 | Session payments path needs the store's rigour: host payment state machine and refund amount checks. This is an agent finding the owner endorsed | IM:10044 | N | N |

## 3. Membership
| # | Requirement | Source | In ledger? | Phase D live? |
|---|---|---|---|---|
| D-MEM-01 | End-to-end purchase test for **each membership tier**, plus new sign-up, existing user and onboarding | IM:18367, RS:4727-4731 | P(REQ-MEM-01) | N (tiers rendered; no purchase per tier) |
| D-MEM-02 | Club benefits come from the main ILWIR tiers (Free/Plus/Pro/Elite), not a separate paid club membership. "this will make ILWIR have more conversion for the memberships" | TX:20246 | P(REQ-CLB-01) | N |
| D-MEM-03 | Propose tier-linked perks proactively for every new feature, inside the same build | PREF:21 | N | n/a |

## 4. Sessions
| # | Requirement | Source | In ledger? | Phase D live? |
|---|---|---|---|---|
| D-SES-01 | Sessions are **Priority 2** after the store: "making the sessions works and no errors at all" | AG:4288 | P(REQ-SES-01) | P |
| D-SES-02 | Guest view must not show "0/0" players. "Why the guest sees on the player's zero zero?… big mistake of logic" | AG:3781 | N | N |
| D-SES-03 | Session **creation** walkthrough: is it fast or laggy, and does it pass every condition? "especially creating session" | RS:15908, ORQ-I3 | P(ORQ-I3) | N |
| D-SES-04 | The shared session link must stay stable after the host edits the session. "the link gets change… after saving the edit" | TX:12230, TX:12381 | N | N |
| D-SES-05 | Live session join failures reported by real users ("people cant join"). Needs a regression guard | TX:12230, TX:12349 | P(REQ-SES-01) | P (no live join journey) |
| D-SES-06 | Host scans joined players' QR at the session. This is an explicit test journey | RS:32007 | P(REQ-SES-06) | N |
| D-SES-07 | Sessions must be extensible, so a new feature can be added without breaking create, join or leave. "if you're gonna add a future in the future, so it should be added easily" | AG:1628, IM:21159 | P(REQ-SES-07 CI gate) | n/a |

## 5. Flex League
| # | Requirement | Source | In ledger? | Phase D live? |
|---|---|---|---|---|
| D-FLX-01 | Flex League is modelled on "Kotam League" (ladder, fixtures, prep, tournaments). This **conflicts** with the BUS:1379 brand lock "Honours, never Kotam". Use Kotam as a reference only and never in copy | TX:15602, AG:1628 | N | n/a |
| D-FLX-02 | When the Flex season ends, the top players **automatically** go to a playoff or tournament | TX:15919, TX:17223 | N (REQ-TLG-04 covers Team only) | N |
| D-FLX-03 | Two users join Flex, pay, and scan each other. This is a mandated live test | RS:32007 | Y(REQ-FLX-02/04) | BLOCKED (DEF-D04) |
| D-FLX-04 | Admin creates a Flex League and judges how friendly the flow is "like the famous ones" | RS:32007 | N | N |

## 6. Team League
| # | Requirement | Source | In ledger? | Phase D live? |
|---|---|---|---|---|
| D-TLG-01 | Full end-to-end journey for each user and each tier, "from beginning of the journey and end of the journey" | AG:1628, TX:15963 | P(REQ-TLG-*) | N |
| D-TLG-02 | Leagues are controlled by **ILWIR staff** (admin and staff lens). A coordinator role is secondary. Staff can delete, cancel, postpone, update and notify (FCM) | TX:15919 | N | N |

## 7. Tournaments
| # | Requirement | Source | In ledger? | Phase D live? |
|---|---|---|---|---|
| D-TRN-01 | Tournaments are created **automatically** from Flex and Team season ends (qualifiers); manual creation is also allowed | TX:15919, TX:16218 | P(REQ-TLG-04) | N |
| D-TRN-02 | Duplicated tournaments listing: fix. Clubs and tournaments need lock chips | MSTORE:50 | N | N |
| D-TRN-03 | Delete the `klklkk` test tournament | ORQ-B2 | Y(ORQ-B2) | N |

## 8. QR / Attendance
| # | Requirement | Source | In ledger? | Phase D live? |
|---|---|---|---|---|
| D-QR-01 | **Distance/location check on QR.** The code registry records "GPS 200m radius + QR token validation". **No owner-voice quote was found** in the mined transcripts. The owner must confirm the radius and the policy for missing GPS | DRIFT:36 | N | N |
| D-QR-02 | "No fake stats": a session counts as validated only after at least 1 real non-host scan. Hosts of sessions that have already ended must not be nagged | TX:983, TX:3878 | N | N |
| D-QR-03 | Host QR scanner failed with "permission denied for table sessions" after the qr_token lockdown. Needs a regression guard | RS:6426 | P(REQ-SES-05/06) | N |

## 9. Clubs
| # | Requirement | Source | In ledger? | Phase D live? |
|---|---|---|---|---|
| D-CLB-01 | Clubs, leagues, team leagues, Flex and tournaments are "totally like a maze". The owner needs a clear, connected structure and step-by-step journeys | TX:15333, TX:18716 | P(ORQ-B4/B6) | N |
| D-CLB-02 | Benchmark against olok.ing and sportall.my (last 30 days) | TX:15404, TX:15602 | P(ORQ-B5) | n/a |
| D-CLB-03 | Delete the 72 legacy test club rows and the junk "klllll" club | ORQ-B1 | Y(ORQ-B1) | N |

## 10. Chats
| # | Requirement | Source | In ledger? | Phase D live? |
|---|---|---|---|---|
| D-CHT-01 | Remove the word "LIVE" in chats ("better remove the live, it's like WhatsApp"); show active state instead | TX:15333 | N | N |
| D-CHT-02 | Chat filters (pins or tabs): Sessions / Host / Direct, with readable session names | TX:15333 | P(REQ-CHT-03) | P |
| D-CHT-03 | Unread-badge mismatch: "There is bubble one and there is nothing on the chat tab" | AG:3781 | P(REQ-CHT-01) | N |
| D-CHT-04 | **Support is chat, not email.** "It's chats, bro… Remember this." The user opens ILWIR Support, and admins see support threads | IM:21101 | N | P (support channel accessible) |
| D-CHT-05 | Support chat shows order status and an AI assistant/guidance layer | IM:21101 | N | N |

## 11. Deen
| # | Requirement | Source | In ledger? | Phase D live? |
|---|---|---|---|---|
| D-DEN-01 | Knee-covering compression bottoms in **all** generative media (Canva, image, story) | TX:251 | Y(REQ-DEN-03) | n/a |
| D-DEN-02 | No new Deen asks found in the window beyond the ledger | — | — | — |

## 12. Admin / Ops
| # | Requirement | Source | In ledger? | Phase D live? |
|---|---|---|---|---|
| D-ADM-01 | Admin orders "no logic at all seems maze… click view, nothing happens. Mimic Shopify when an order comes" | RS:25569 | P(REQ-STR-08, ORQ-G6) | P (detail and slip Y; "View" dead-click not retested) |
| D-ADM-02 | Admin dashboard is "kind of weird… confusing". Needs contrast, clarity and phone-size fit on every admin sub-tab | RS:20472 | P(REQ-ADM-01, ORQ-G1) | P (viewports only) |
| D-ADM-03 | Admin user map "supposed to be like the Shopify map" | RS:20472 | P(ORQ-G3) | N |
| D-ADM-04 | Admin analytics must be real input/output, "is logic or not, or fake data", like Facebook/Stripe dashboards | RS:15908, RS:17348 | P(REQ-STR-10) | N |
| D-ADM-05 | MCP admin and staff **full control**: cancel a session, remove or block a player, inform players, push promos, fix errors. "Make sure the MCP connection can control everywhere" | TX:4947, TX:23103 | P(ORQ-K1) | N |
| D-ADM-06 | Hosts can manage their sessions through MCP | TX:4947 | P(ORQ-K1) | N |
| D-ADM-07 | Users connect their ChatGPT or Claude account to the ILWIR MCP "under one click" | TX:4444, TX:4604 | P(ORQ-D4) | N |
| D-ADM-08 | Agents must detect Lovable security findings and errors without owner screenshots | TX:14107 | N | N |
| D-ADM-09 | /play page and its admin page are audited ("every icon and button and input and output") | RS:16000 | N | N |
| D-ADM-10 | Data lives in **Lovable Cloud Supabase**, not the owner's own Supabase project | RS:30074 | N | n/a |

## 13. Notifications
| # | Requirement | Source | In ledger? | Phase D live? |
|---|---|---|---|---|
| D-NOT-01 | Each new support message notifies admins immediately: in-app bubble, admin email and **admin FCM**. "This is a must" | IM:21101, AG:1628, AG:4288 | N | N |
| D-NOT-02 | Each paid order sends email to **all admins** plus admin FCM/push | RS:32007, AG:4288 | P(REQ-NOT-01) | P (3 merchant_email jobs enqueued; delivery and FCM not proven) |
| D-NOT-03 | Push notifications for **store promotions**, under full MCP control | TX:4947 | N | N |
| D-NOT-04 | Branded ILWIR emails for everything (sessions and more), not only receipts | TX:4947 | P(REQ-NOT-03) | N |
| D-NOT-05 | Test push without a phone (Chrome dev methods); "make sure it's 100% reached". Includes in-app bell and outside push | RS:15908 | P(REQ-NOT-02) | N |
| D-NOT-06 | Verify notification and email receipt through the admin Gmail inbox | RS:15908, IM:9083 | N | N |

## 14. UI / UX
| # | Requirement | Source | In ledger? | Phase D live? |
|---|---|---|---|---|
| D-UX-01 | App-wide "space tightening" makes the UI look broken. Check "head to toe" | AG:4288, AG:4362 | N | P (overflow 0px only) |
| D-UX-02 | Never show "↻ Network — check connection, then retry" to users. The app must load "like bolt and thunder" on slow networks and weak hardware | TX:6295 | P(UPD-OPS-02) | N |
| D-UX-03 | The Edit Profile **Save button is hidden behind the bottom nav** | TX:6295 | N | N |
| D-UX-04 | Test with the mobile keyboard open | RS:1148 | N | N |
| D-UX-05 | Profile photo upload works like Facebook/Instagram: simple, fits, and is consistent everywhere | TX:10687, TX:5004 | N | N |
| D-UX-06 | Light-mode clarity is "very bad"; it must stand out like famous apps | TX:10867, TX:11390 | P(ORQ-J1) | N |
| D-UX-07 | Full instant translation of every tab and page. **Arabic must not flip or switch the Home tab layout.** Compete must be translated | TX:10867, TX:11390, TX:20025 | N | N |
| D-UX-08 | PWA install on /play: premium, "say its downloading" (not "adding to home screen"), show progress and where the icon lands | TX:6421 | N | N |
| D-UX-09 | Google sign-in fails with "couldn't establish session from Google" | TX:12466 | N | N |
| D-UX-10 | Malaysian phone format validation (`+60…`) | TX:5630 | N | N |
| D-UX-11 | Each compete screen explains what is happening and what the user will get: step-by-step user guidance | TX:17223 | N | N |
| D-UX-12 | Do not add a separate "Arena" tab. Compete lives where it already is ("why you have made another tab which is for arena?") | TX:15919 | N | n/a |
| D-UX-13 | Links open the tab or app like famous apps, with no error on click. Scan for the same class of problem across the app | TX:20847 | N | N |
| D-UX-14 | "Five-star native Apple + Android", "UI Pro Max", "no AI slop" | IM:18279, RS:1148 | P(REQ-UUX-01) | P |
| D-UX-15 | Tier-ring border on cards (matching the avatar ring) | TX:10673 | N | N |
| D-UX-16 | XP and Honours stay distinct: **Honours = leagues**; XP = sharing, streaks, momentum and leaderboard, and is used in the store. Award XP for joining a league; explore redeeming XP in the store | TX:23369, TX:23776, TX:23973 | N | P (XP boost on profile only) |

## 15. SEO / Ads
| # | Requirement | Source | In ledger? | Phase D live? |
|---|---|---|---|---|
| D-SEO-01 | Auto SEO, GEO and AEO plus auto articles. "number one top website… everywhere in Malaysia" | IM:14457, TX:13430 | P(ORQ-H1/H2) | N |
| D-SEO-02 | Get AdSense approval and indexing working "100%" | TX:9206, IM:4717 | P(REQ-SEO-02) | N |
| D-SEO-03 | MCP marketing talks **only to users** (booking, joining, finding sessions), not admin features | TX:3615 | N | n/a |

## 16. Process
| # | Requirement | Source | In ledger? | Phase D live? |
|---|---|---|---|---|
| D-PRC-01 | Loop Phase A (spec-kit plan) → B (implement) → C (code review and push) → D (Publish, then live-URL test of "every inch"), then repeat | AG:4935 | N | n/a |
| D-PRC-02 | Testing happens **only after Lovable Publish, on the live URL**. Do not stall on local Wrangler or Node | AG:1628, RS:18600 | P(ORQ-L "live render") | Y (Phase D did this) |
| D-PRC-03 | Testers act "like human… think and feel and react", report every click and what they saw, and give opinions on premium additions | RS:32007 | N | P |
| D-PRC-04 | Each task names and uses a dedicated skill (900-skill index, ECC). The final report lists the skills used as proof | RS:17358, IM:21159, TX:13892 | N | n/a |
| D-PRC-05 | Long-running agents keep a live checklist with progress percentage ("tick, tick") | AG:2429, IM:10046 | N | n/a |
| D-PRC-06 | Commit skills, AGENTS.md, Brain Boot and the resume guide into the repo so cloud planners (Notion, Opus) can read them | RS:1148 | N | n/a |
| D-PRC-07 | Remove scattered worktree and repo copies that waste disk space | AG:1628, IM:10046 | N | n/a |
| D-PRC-08 | Make everything "future-proof": any agent adding a feature must not break the app; follow a documented safe-change guide | AG:1628, AG:1924, IM:21159 | P(REQ-SES-07) | n/a |
| D-PRC-09 | The owner applies SQL by pasting it into the Lovable SQL editor. Agents must say exactly which files to apply and in what order | TX:21769, IM:9083, IM:12177 | N | n/a |
| D-PRC-10 | Keep the main focus: store, then HitPay, then everything else. "dont go off of our main focus" | IM:14457, IM:7757 | N | n/a |

---

## Explicit owner decisions
| # | Decision | Source | In ledger? |
|---|---|---|---|
| DEC-01 | Launch catalogue = 1 physical jersey (ILWIR Obsidian Energy) + 3 digital boosts. The other 8 physical products are archived or deleted | IM:6054 | Y(REQ-STR-04) |
| DEC-02 | The flagship is **ILWIR Obsidian Energy**, not "House Jersey" | IM:10046 | P(REQ-STR-05) |
| DEC-03 | Jersey print name and number in **English** only | AG:4767 | Y(REQ-STR-06) |
| DEC-04 | Priority order: (1) store E2E + admin email/FCM + support; (2) sessions with zero errors | AG:4288 | N |
| DEC-05 | Support channel = in-app chats, not email; admins get notified by bubble + email + FCM | IM:21101 | N |
| DEC-06 | Flex = padel, tennis, badminton; Team = futsal 5v5/6v6, football 11v11 | TX:15404 | Y(REQ-TLG-01/FLX-01) |
| DEC-07 | The 113 club pages are SEO/GEO/AEO pages: keep them | TX:15602 | Y(REQ-CLB-03) |
| DEC-08 | Leagues are owned and controlled by ILWIR staff; a coordinator role is secondary | TX:15919 | N |
| DEC-09 | Club perks come from the main ILWIR tiers | TX:20246 | P(REQ-CLB-01) |
| DEC-10 | Honours = league currency; XP = activity and store | TX:23369 | N |
| DEC-11 | Remove the "allow ads" prompt | IM:14457 | Y(REQ-SEO-02) |
| DEC-12 | HitPay stays SANDBOX until the owner flips it; flip "by today" once the store is green | IM:19831, RS:20472 | Y(REQ-PRC-04) |
| DEC-13 | Test only on the live URL after Publish | AG:1628 | P(ORQ-L) |
| DEC-14 | Backend = Lovable Cloud Supabase (project `mvsmlwgemeyhdeaecimf`) | RS:30074 | N |
| DEC-15 | Store manager can refund | REQ-STR-13 | Y |
| **Open (owner has not decided)** | | | |
| OPEN-01 | Stay native or move to WooCommerce/headless ("Should we go to WooCommerce?") | RS:4711 | N |
| OPEN-02 | Flex vanity slug/product URL (C28c) | RS:25080 | N |
| OPEN-03 | Discount messaging copy option A/B/C | BUS:1968 | N |
| OPEN-04 | QR GPS radius policy (see D-QR-01) | DRIFT:36 | N |

## Things the owner said NOT to do
| # | Do NOT | Source | In ledger? |
|---|---|---|---|
| NOT-01 | Do not message the Lovable agent or spend its credits ("why messged it bro i told you not to") | TX:14211, IM:14457 | Y(REQ-PRC-01) |
| NOT-02 | Do not change products, names or photos without consulting the owner | IM:10046, IM:21101 | N |
| NOT-03 | Do not run long local test servers before Publish ("Why is local thing taking so?") | AG:1628 | N |
| NOT-04 | Do not show the "Network — check connection, retry" error to users | TX:6295 | N |
| NOT-05 | Do not say "adding to home screen"; say "downloading" | TX:6421 | N |
| NOT-06 | Do not use the "LIVE" label in chats | TX:15333 | N |
| NOT-07 | Do not reorder or flip tabs when switching to Arabic | TX:10867 | N |
| NOT-08 | Do not create an extra Arena tab | TX:15919 | N |
| NOT-09 | Do not market admin MCP features; market to users only | TX:3615 | N |
| NOT-10 | Do not email support messages; support is chat | IM:21101 | N |
| NOT-11 | No "AI slop"; no fake data in analytics or stats | IM:18279, TX:23103 | P(REQ-UUX-01) |
| NOT-12 | Do not make the owner repeat himself, and do not ask option menus | PREF:31-32, IM:1791 | Y(ORQ-L) |
| NOT-13 | Do not claim done without live evidence | PREF:29 | Y(REQ-PRC-02) |
| NOT-14 | Do not go off focus from store and HitPay | IM:14457 | N |
| NOT-15 | Do not use "Kotam" in product copy (brand lock), even though Kotam is the reference model | BUS:1379 vs TX:15602 | N |
| NOT-16 | Do not produce physical marketing videos unasked; put ideas in the marketing brain | TX:13031 | N |

## Complaints (owner voice)
| # | Complaint | Source |
|---|---|---|
| C-01 | Having to repeat himself; agents forget earlier weeks. "I don't want to keep repeating myself" | IM:9083, IM:1791, RS:18600, AG:2429 |
| C-02 | About a month on the store and still not live. "wasting our precious time on nothing i am crying" | AG:4935, IM:19831 |
| C-03 | Nothing pushed or published to Lovable despite "done" reports | AG:2178, RS:2774, RS:9306 |
| C-04 | Product and photos changed or removed without consent (House vs Obsidian) | IM:10046, IM:21101 |
| C-05 | Admin orders are a "maze"; View does nothing; the admin dashboard is confusing | RS:25569, RS:20472 |
| C-06 | Clubs and leagues are "totally like a maze" | TX:15333 |
| C-07 | Chats are not WhatsApp-like; unread bubble shows 1 but the chat is empty | AG:3781, IM:18367 |
| C-08 | Guest sees "0/0" players | AG:3781 |
| C-09 | New errors right after "future-proof" claims; features break the app | AG:1924, IM:21159 |
| C-10 | Live session join broke after a fix; share link changes after edit; Google sign-in fails | TX:12230, TX:12349, TX:12466 |
| C-11 | Light mode unclear; translations incomplete; Save hidden behind bottom nav | TX:11390, TX:6295 |
| C-12 | Agents stall or stop and ask for authorisation | RS:3699, IM:1093 |
