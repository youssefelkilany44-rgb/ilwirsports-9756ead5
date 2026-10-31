# US6 link consistency (T044)

Verified on 2026-10-30 in `w-ms-1028`. One row per destination shape. No consistency fix was
demonstrated, so no link code changed.

| Consumer | Public session with a slug | Public session without a slug | Private / gated | Story |
|---|---|---|---|---|
| Session page / recap (`sessions_.$sessionId.recap.tsx`) | `/sessions/<uuid>/recap` (id is the canonical key; the route redirects a non-UUID to `/sessions`) | same | the loader returns `null` and the page says the recap is not available | `<APP_ORIGIN>/blog/<slug>` only when the article is published with a slug |
| Player share (`buildSessionShareUrl`) | `/join/<slug>` | `/sessions/<uuid>` | `/invite/<CODE>`, else `/sessions/<uuid>` | not part of the share link |
| MCP review link (`buildSessionReviewMcpLinks`) | `/session/<slug>/review` | `/sessions/<uuid>/review` | unchanged; the tool refuses a caller who is not host, participant or staff | `article_url` is null for a draft |
| MCP article tool (`get_session_article`) | n/a | n/a | private draft returns `article_status: private_draft`, `article_url: null` | `/blog/<slug>` for a published article |
| Story page (`blog.$slug.tsx`) | n/a | n/a | n/a | route exists and serves `/blog/<slug>` |

Route files present for every shape: `join.$slug.tsx`, `invite.$code.tsx`,
`session_.$slug.review.tsx`, `sessions_.$sessionId.review.tsx`, `sessions_.$sessionId.recap.tsx`,
`blog.$slug.tsx`.

## Titles and fallbacks

| Surface | Title | Absent / failed fallback |
|---|---|---|
| Recap head | `<session title> — recap \| ILWIR`, description from the write-up or "What players said about …" | `Session Recap — ILWIR`, `noindex,nofollow` |
| Recap story block | "The full story" + "Read the full story" | pending / private / absent / failed, each with its own sentence and no link |
| MCP review link | the session title, or "this session" | "Session not found, or this account cannot open its review link." (one message for both, so existence is not revealed) |
| MCP article tool | the article title when present | `none` with a null URL; `private_draft` with a null URL |

## What the tests pin

- `027-mcp-links.test.ts` (20 tests): slug path, UUID fallback, encoded slug, private-draft URL
  null, absent URL null, published-without-slug URL null, noindex reason preserved, readiness and
  actual status kept as separate fields, review link hidden outside the window.
- `027-recap-story.test.tsx` (20 tests): every story outcome, the failure-aware lookup, the route
  no longer imports the manual article path.
- `invite-vault-canonical.test.ts`: `/join/<slug>` and `/invite/<CODE>` shapes.

## Not proven

- That a deployed `/session/<slug>/review` resolves for a real slug: needs the target database.
- That a story slug resolves on the deployed `/blog/<slug>`: same.
