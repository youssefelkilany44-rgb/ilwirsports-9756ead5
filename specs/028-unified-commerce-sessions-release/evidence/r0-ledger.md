# T006 — Task Ledger Recount & Spec 026 / 027 Disposition (`SOURCE`)

- **Timestamp**: `2026-10-31T18:33:00+08:00`
- **Agent**: `gemini4argon-20261031-1818-a8f2`
- **Evidence Class**: `SOURCE` (direct recount of `specs/*/tasks.md` `- [ ]` vs `- [x]` checkboxes + `docs/agentic/bus/TASK_LEDGER.generated.md`)

---

## 1. Per-Spec Checkbox Recount (All 28 Spec Folders)

| Spec Folder | Open (`- [ ]`) | Done (`- [x]`) | Total | Notes |
|---|---:|---:|---:|---|
| `001-connected-competition-platform` | 6 | 150 | 156 | Owner-gated sandbox/push/SQL + stale baseline pin |
| `002-club-chat` | 1 | 17 | 18 | Owner SQL apply |
| `003-competition-operations` | 2 | 35 | 37 | Owner-gated sandbox/SQL |
| `004-ilwir-experience-expansion` | 55 | 151 | 206 | Historical `/teams` & Phase R backlog |
| `005-mcp-staff-operations` | 3 | 32 | 35 | Owner live DB checks |
| `006-store-commerce-operations` | 36 | 85 | 121 | Deployed browser / sandbox runtime proofs |
| `007-launch-readiness-programme` | 11 | 78 | 89 | Code-level i18n literals, signed-in RTL, light-mode parity, CUJ runtime |
| `008-club-competition-journey` | 1 | 25 | 26 | Deployed `/version.json` SHA (`T018b`) |
| `009-admin-operating-surface` | 10 | 30 | 40 | Reconciled/superseded notes + 375px runtime |
| `010-adsense-monetisation` | 0 | 18 | 18 | Closed |
| `011-store-cutover` | 8 | 35 | 43 | Seeded screenshots + live cutover (owner-gated) |
| `012-final-release-convergence` | 19 | 47 | 66 | Post-publish live verification gates |
| `013-store-platform-expansion` | 0 | 0 | 0 | No `tasks.md` |
| `014-final-public-release-closure` | 0 | 7 | 7 | Closed in tasks.md (residuals tracked in Spec 028 Phase C table) |
| `015-omni-store-competition-hardening` | 0 | 48 | 48 | Closed |
| `016-launch-money-and-growth` | 0 | 0 | 0 | No `tasks.md` |
| `018-phase-d-v4-remediation` | 5 | 36 | 41 | `T031–T034` owner confirmation + duplicate test line |
| `019-self-marketing-store-and-hitpay-live` | 1 | 29 | 30 | `T904` Phase C/D handoff |
| `020-release-journey-closure` | 11 | 25 | 36 | Final release shards + frontier review + Publish |
| `021-trust-admin-mcp-closure` | 0 | 75 | 75 | Closed |
| **`022-launch-exit-control-and-growth`** | **158** | **174** | **332** | `4` Phase C/D release gates (`T001`, `T130–T132`) + `154` Phase R (`T200–T353`) |
| **`023-session-lineup-and-clarity`** | **0** | **27** | **27** | Closed (`27/27`) |
| **`024-team-league-phase-a`** | **4** | **54** | **58** | `T055–T058` owner-gated SQL apply + post-Publish 375px/timing |
| **`025-store-future-proof`** | **7** | **16** | **23** | `D01–D07` Phase D live marketplace import & sandbox refund |
| **`026-owner-requests-1028`** | **6** | **45** | **51** | Mapped item-by-item below |
| **`027-safe-release-convergence`** | **7** | **48** | **55** | Mapped item-by-item below |
| `admin-order-management` | 0 | 16 | 16 | Closed |
| `club-page-rebuild` | 1 | 57 | 58 | `T058` Owner Publish |
| `supabase-env-hotfix` | 2 | 12 | 14 | Owner Publish + `/store` live check |
| `tier-ranker` | 10 | 0 | 10 | Standalone feature backlog |
| **TOTAL (All 28 Specs)** | **364** | **1,307** | **1,671** | Matches `TASK_LEDGER.generated.md` (`Total open: 364`) |
| **Subtotal (`022–027`)** | **182** | **364** | **546** | `158 + 0 + 4 + 7 + 6 + 7 = 182` |

---

## 2. Resolving "200 vs 364"

- **364** is the exact raw `- [ ]` checkbox sum across every `specs/*/tasks.md` in `w-ms-1028` (`docs/agentic/bus/TASK_LEDGER.generated.md` generated at local HEAD).
- **Why an earlier report quoted ~200 (`199`–`206`)**:
  1. Subtracting `Spec 022`'s `154` consolidated `Phase R` cross-spec reconciliation backlog rows (`T200–T353`, which mirror open runtime proof items from `001–020`) and `Spec 027`'s `7` local-only unpushed rows yields `364 - 154 - 7 = 203` (or `364 - 158 - 7 = 199` excluding all of `022`).
  2. Within `022–027` specifically, the open count is **182** (`158` in `022`, `0` in `023`, `4` in `024`, `7` in `025`, `6` in `026`, `7` in `027`).

---

## 3. Mapping Every Open Row in `Spec 026` & `Spec 027`

### Spec 026 (`6` open rows)
| 026 Task | Summary | Spec 028 Mapping / Disposition |
|---|---|---|
| `T027 [N2]` | Confirm Lovable Mapbox public (`pk.`) + secret tokens | **OWNER-GATED** (Phase C carry-over table row `026 T027 Mapbox`) |
| `T048 [N3]` | Phase D live evidence for M14–M19 after `/version.json` SHA fix | **Spec 028 Phase C `C7` + Phase D** (after Publish) |
| `T057 [N5]` | Link WhatsApp Business connector + approve template in Lovable | **OWNER-GATED** (Phase C carry-over table row `026 T057 WhatsApp connector`) |
| `T071+ [N7]` | Standing template row for future store audit findings | **BACKLOG (standing template)** — active store/commerce fixes are tracked in Spec 028 `L1`–`L4` (`T010–T045`, `T101–T109`) |
| `T080 [N8]` | "Export TikTok Shop template (.xlsx)" button + parcel fields | **Spec 028 `L7` (`T080`, `T082`, `T083`, `T085`) + Phase C `C3` (`20261030100000_product_parcels.sql`)** |
| `T101` | Apply `20261028100000_whatsapp_opt_in_and_log.sql` + regen types | **Spec 028 `T004` + Phase C `C3`/`C4`** (`NEEDS-APPLY` verified in `r0-migration-drift.md`) |

### Spec 027 (`7` open rows)
| 027 Task | Summary | Spec 028 Mapping / Disposition |
|---|---|---|
| `T038 [US5]` | US5 MCP suites + live browser-vs-assistant bench confirmation | **Spec 028 `L5` (`T050–T055`, `T110`) + Phase D** (live MCP verification) |
| `T045 [US6]` | Rendered `375x812x3` recap/session/worship acceptance on deployed build | **Spec 028 `L6` (`T060–T072`) + Phase D** (deployed browser acceptance) |
| `C-T01` | Deployed `/version.json` == SHA + `375x812x3` reduced-motion screenshots | **Spec 028 Phase C `C7`/`C9` + Phase D** |
| `C-T02` | Live registered MCP preview/confirm/stale-token refusal check | **Spec 028 `L5` (`T055`) + Phase D** |
| `C-T03` | Compare TikTok Shop MY & Shopee exports against seller-centre workbooks | **Spec 028 `L7` (`T080–T085`) + Phase C `C6`** |
| `C-T04` | Read-only schema probe + owner-approved pending migration apply | **Spec 028 `L0` (`T003`, `T004`) + Phase C `C2`/`C3`** |
| `C-T05` | Verify production `/version.json` equals pushed SHA before Phase D | **Spec 028 Phase C `C7`/`C9` + Phase D gate** |
