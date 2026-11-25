# Author profile aggregate — Agent05 preflight and integration contract

Status: reviewed source candidate with focused unit and disposable PGlite validation completed. The 52 profile cases and final 19 approved-profile readiness cases have passing receipts, and scoped lint is clean. No migration version is reserved, no native PostgreSQL rehearsal or production SQL apply has been performed by this slice. Root owns integration; Agent05 owns migration reservation, native verification and production application. Exact failures, corrections and limits are recorded below.

Base source: c90120d10eb1542ca266e86df99d6a6b73ee3b9c. Shared actual-emission helper dependency: d0731411a97029e79ef00f9df6e7ce4234ef2f44. Root independently approved that two-file helper source with no P0/P1/P2. Foundations reported its five cases passing against byte-identical cherry-pick b2b6a00e9aa142ad1000ae7e70e5beac95bacb3c; those five are separate from this package's counts.

Candidate: specs/omnicommerce-agent03-authors/author-profiles.sql

Working-byte SHA256: 0C0F725698495E42F0C37A3CE21ED19A7FDCDA6A149CA364C757C9DAFC3C1AA7

## Scope and preserved authority

- Four new private tables: article_author_profiles, article_author_profile_revisions, article_author_profile_aliases, article_author_profile_receipts.
- Mutable aggregate version/pointers, immutable revision bodies, permanent normalized alias ownership, immutable actor/request receipts. No article, product, customer profile, author_name, article body, hero, metadata.auto, publication policy or schedule is rewritten.
- An authenticated administrator or super administrator may create/save an unpublished draft. Publishing or archiving requires an exact signed preview. store_manager, moderator, customer and anonymous callers have no mutation authority.
- Publication records an authenticated editor's approval. It does not certify credentials externally, assert firsthand reporting or relabel historical articles.
- Seeded Yusuf Hatem, yusuf-hatem, Yusuf Kilany and /authors/yusuf-hatem-avatar.jpg are protected. ILWIR Editorial remains an Organization without a personal portrait. The two seeded identities cannot be archived.
- Seeded biography/facts are copied from existing owner-confirmed public source at the base. created_by/published_by stay NULL for those legacy seeds; no authenticated approval actor is fabricated.
- Real contributors start as unpublished drafts with empty optional credentials. An administrator must supply and approve their actual facts. No author credentials, third-party links, photographs or reviewer roles are generated.
- Creator/product/reviewer bindings and canonical MCP tool registration are separate, unfinished integrations.

## Service and UI contract

New source files:
- src/lib/article-author-profile.ts — bounded strict input/public schemas and protected identity rules.
- src/lib/article-author-profile.server.ts — shared authoritative services.
- src/lib/article-author-profile.functions.ts — authenticated server-function adapters plus the public approved reader.
- src/components/admin/AuthorProfilesPanel.tsx — actual list, create/edit draft, saved-revision history, image selection, review/confirm, archive and uncertain-operation recovery controls.

The services expose:
- listAuthorProfiles(actor, {search, cursor?}) → up to 25 {profile, name} items and nextCursor. name is the current DRAFT name and must never be used directly as an approved article byline.
- getAuthorProfile(actor, {id, revision?}) → aggregate state, one saved revision and the latest 25 history entries.
- saveAuthorProfileDraft(actor, request) → a durable receipt for create/save only.
- previewAuthorProfileMutation(actor, request) → exact saved publication/archive proposal and actor-bound signature.
- confirmAuthorProfileMutation(actor, request, token) → atomic mutation receipt or the immutable existing receipt for the same request.
- getAuthorProfileOperation(actor, exactRequest) → that actor's payload-bound receipt or NULL.
- readPublicAuthorProfile({slug} | {byline}) → one approved public revision or NULL; storage failure throws a sanitized error.

Matching *Fn adapters retain these request/response shapes. Receipt recovery and public byline lookup use POST while remaining read-only, so unpublished draft payloads, approval notes and manually entered bylines do not enter GET query URLs. Root owns public route, article picker, existing identity resolver and canonical JSON-LD integration after source review. Picker integration must read the approved projection and require its revision to equal the chosen publishedRevision, rather than applying list.name.

The public DTO contains only slug, kind, revision, name, exact aliases, bio, role, expertise, sports, education, languages, projects and portraitUrl. It has no draft, approval note, actor, media asset ID or credential-verification badge. The public reader uses one SQL snapshot to join the approved pointer with the immutable revision; no arbitrary revision input exists on that reader.

The panel uses the confirmed actor/user/session plus auth epoch and component lifetime. A per-operation symbol prevents StrictMode predecessors from unlocking a new request. createActorScopedFetch checks those fences after the app's asynchronous auth-header middleware, immediately before network emission, and compares the actual Bearer header to the confirmed current session in memory only. It also fences/cancels stale responses. No tokens are logged or persisted.

A lost mutation response retains its exact request and blocks a second change in that mounted panel. Check saved result and Retry same request use the same request ID and immutable payload. A known committed receipt is kept even when the separate read-back fails. Durable receipts live in PostgreSQL; automatic browser reload recovery of an unsent/in-flight local draft is not claimed, and no private form payload or token is written to browser storage.

## Database prerequisites and protection

- Existing public.user_roles, including admin and super_admin values.
- Existing public.store_media_assets from the reviewed media-library chain. Library portraits are JPEG, PNG or WebP only, content-addressed public paths, and must pass the existing bounded verified-byte reader before save/publication.
- Every retained revision with a library portrait has an ON DELETE RESTRICT foreign key to that asset. No asset deletion is introduced.
- Existing Node signing authority used by _confirm-token; no new credential source or fallback key.
- The backend's service role must have the same BYPASSRLS/SELECT behavior as the existing media service. Do not validate using an inaccurate native service-role fixture.
- No direct INSERT/UPDATE/DELETE grants exist for application roles on these aggregate tables. Only the service role can execute the mutation RPC, which rechecks the supplied authenticated actor's current admin/super_admin role.
- Anonymous/authenticated callers may execute only the explicit public projection RPC. RLS and table grants deny direct history, draft and receipt access.
- A verified confirmation nonce is unique within the immutable receipt table. Request replay is resolved before stale-version/media checks and returns the original receipt; changed payload reuse fails.
- Publication locks the aggregate and selected asset, checks the exact saved revision, and claims aliases in deterministic order. Alias claims survive archival so a later identity cannot take historical attribution.
- New portrait references are protected by foreign keys. The existing media usage/backfill inventory does not yet count these new tables; coordinate that source addition before claiming complete reference counts or any future deletion capability.

## Required native rehearsal before reservation/application

Execute the exact candidate in ONE transaction against a disposable PostgreSQL 17 fixture with the real prerequisite contract; then verify at least:

1. Seeded canonical identities, aliases and portrait match source; no fake approval actor is inserted.
2. Anonymous/authenticated direct table reads/writes and mutation RPC execution are denied; public reader emits only the explicit approved DTO.
3. Admin and super_admin pass; store_manager, moderator, customer and missing actor fail, including direct privileged RPC calls with those actor IDs.
4. Create/save remain unpublished. Draft edits never change the approved reader; publishing an explicit historical revision returns exactly that revision.
5. Two concurrent writers with one expected version have exactly one winner; losing writes create no revision, pointer change, alias claim or receipt.
6. Same actor/request/payload replay returns an identical receipt after later edits, archival or image availability changes; changed payload, cross-actor lookup and reused confirmation nonce fail appropriately.
7. Two profiles publishing a colliding alias cannot both succeed. Removed/archived historical aliases cannot be reassigned to a different profile. Multi-alias ordering does not deadlock.
8. Every revision, alias claim and receipt rejects UPDATE/DELETE. Protected identity fields cannot change and the two seeded profiles cannot be archived.
9. A request that fails approval, portrait checks, nonce uniqueness or alias ownership leaves no partial write. Rollback removes the entire attempted operation.
10. Library asset archival racing publication is serialized. A retained portrait cannot be physically deleted. Private/signed URLs, unsupported MIME, stale asset provenance and mismatched hashes fail.
11. Missing/future/private/unpublished/archived/QA profiles return no public projection. Draft aliases, approval notes, actor IDs and asset IDs never escape.
12. Rehearse schema rollback only on the disposable fixture; production recovery is forward-only, with no deletion of accepted revision/receipt history.

Agent05 must reserve a non-conflicting timestamp after reviewing the exact checksum and current target definitions. This file does not authorize production SQL.

## Activation, failure behavior and remaining evidence

Apply the reviewed schema before enabling the new panel or changing public consumers. With missing schema, staff reads/mutations fail closed with author_profile_storage_unavailable, the initial panel never becomes ready, and no empty-success result is invented. The public reader also reports storage failure; root may use a bounded fallback only for the pre-existing verified seeded identities. An actual known absent/unpublished/archived profile is NULL and must not acquire a fabricated fallback.

The dynamic author-readiness followup at f753a225e3c476f192d8a6a9367c56441dbe8218 must ship only together with the applied, native-verified author SQL and public RPC. It checks the exact stored byline against one approved public revision within a 750 ms deadline, including module import. Missing schema or an unavailable reader fails closed, including for the canonical seeded identities; it does not fall back to the interim canonical-only readiness rule. Known absent, unpublished or archived profiles cannot regain readiness through historical aliases. The weight, historical byline label, article body and Agent04 pipeline are unchanged.

Existing public author pages and article bylines are untouched by this isolated profile package. Root's integration must render page and JSON-LD from the same approved revision, preserve visible legacy bylines, and keep all Agent04 manual-content/artwork/source-event protections.

Focused test files:

- src/test/omnicommerce-03-author-profile-input.test.ts
- src/test/omnicommerce-03-author-profile-server.test.ts
- src/test/omnicommerce-03-author-profile-panel.test.tsx
- src/test/omnicommerce-03-author-profile-transport.test.ts
- src/test/omnicommerce-03-author-profile-db.test.ts
- src/test/omnicommerce-03-author-readiness.test.ts (separate readiness worktree)
- src/test/actor-scoped-fetch.test.ts (separate dependency commit)

## Actual focused validation, 25 November 2026 UTC

Raw per-run reports and logs remain untracked in D:/app/ilwir-omni-agent03-r10-author-profiles/.qa. Sanitized results are recorded here without treating reruns as additional coverage.

| Run | Actual result | Evidence and limit |
| --- | --- | --- |
| run01 | Preflight refused; no tests | Fresh scan observed a heavy process. No lease was acquired. The refusal did not identify its owner. |
| run02 | 51/52 passed; exit 1 | The 38 input/server/panel/transport cases passed; DB13/14 passed. Only the portrait-delete SQLSTATE expectation failed. No readiness, formatter or linter ran in this run. |
| run03 | Diagnostic probe passed; exit 0 | A fresh disposable PGlite fixture returned SQLSTATE 23001, constraint article_author_profile_revisions_portrait_asset_id_fkey, table article_author_profile_revisions; the portrait asset row remained present. This was a diagnostic, not a passing suite. |
| run04 | Preflight refused; no tests | Another lease existed at the check and was absent by the follow-up read. Its owner is unknown; no foreign state was changed. |
| run05 | DB14/14, interim readiness11/11 and approved readiness19/19 passed; overall exit 1 at lint | No unhandled errors. Formatting completed. Profile lint found one intentional control-regex rule and two panel effect warnings. The FAILED-at-lint receipt is retained. Own lease released at 02:12:03.732Z. |
| run06 | Affected panel11/11 passed; exit 0 | No unhandled errors. Nine profile TypeScript files and the two new readiness files each linted with zero errors and zero warnings; scoped formatting completed. Own lease released at 02:18:18.674Z, then the slot was explicitly handed to templates. |

The final profile aggregate has 52 covered passing cases: 38 non-DB cases from run02 and the corrected 14-case DB suite from run05; run06 rechecks the same 11 panel cases after the narrow effect cleanup correction. The final approved-profile readiness has 19 passing cases at f753a225e3c476f192d8a6a9367c56441dbe8218. The interim canonical-only 11-case result is separate historical evidence, not the final readiness behavior. Full-file lint or reformatting of shared admin-articles.functions.ts was deliberately not performed; only the owned new readiness helper and test were scoped for lint.

Source and correction pins:

- 1018d616d8977ad456acc66837a35171e7246bb0: original profile aggregate.
- 432a89fcff09b7ec6d06ce9350a03e6abdaa0035: GIF rejection and circular person portraits.
- f1824c419483303aa5f0886c41ac1ea637eed7d7: POST transport privacy correction.
- 11278f89cc1b68d67fa824fd64deeae515ee2235: actual disposable 14-case DB contract suite.
- 5f1f88e55d5f9d14149ec2dc560b9a3a563c5151: assert the observed named RESTRICT constraint/table and retained row, with no SQL change.
- e82691633c89416944378e013739db423d9df0e4: nine-file Prettier-only formatting.
- 8de63c8ce484535b5de20ad6239f42b18e530936: stable actor callback and captured layout-cleanup scope; documented intentional control-regex annotation.
- aa55dc07208907da36e7b11091486549b2356321: interim canonical readiness.
- f753a225e3c476f192d8a6a9367c56441dbe8218: final approved-revision readiness and 19 cases.

Root independently approved the profile/panel corrections, DB suite, exact FK assertion and effect cleanup deltas. Templates independently approved the SQL/backend after the POST recovery correction. These are source reviews; they do not substitute for the runtime receipts or native rehearsal.

The PGlite suite uses the actual media prerequisite, an accurate service_role BYPASSRLS fixture, and the exact candidate in one transaction. It covers seeded projection/grants, draft-versus-approved pointers, explicit historical publication, CAS failures, exact payload/nonce replay, permanent aliases after archive, immutable rows, portrait provenance/FK protection, role denial and malformed requests. One connection does not establish real multi-session races, lock ordering, native PostgreSQL behavior or production migration acceptance. The SQL SHA256 above remains unchanged.

Full coherent typecheck/guard, native PostgreSQL concurrency, migration reservation/application, root consumer integration, deployment and authenticated live acceptance remain separate requirements. No push, production SQL, release, campaign, browser or heap run was performed by this profile slice.
