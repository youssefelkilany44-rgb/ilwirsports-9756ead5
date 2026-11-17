# Spec036 R196 — Server-owned Search Console topic intake (2026-11-18 MYT)

## Goal and scope
Close the actual integration gap between the target SEO Intelligence Team diagram and the hourly Article Brain: genuine Search Console demand should guide what the already-operational editorial agent considers, instead of remaining a dormant research-only memory note. **This is not 100% architectural completion or a guarantee of article count or Google indexing.**

## Engineering change
- Read GSC Search Analytics **once per hourly request before** separate editorial and product lanes. The former implementation fetched queries only after the product AI-generation gate, frequently bypassed if editorial had already claimed its model call. The same read-only source response now powers research memory, editorial topic selection and product priority. Missing server runtime credentials still produce a named unavailable state; no fake zero-demand fallback.
- Add `pickGscEditorialTopic` pure gate: classify only actual GSC queries for six ILWIR sports through six bounded educational facet plans (player rotation, communication, preparation, organization, roles and etiquette). Minimum five observed impressions, approved sport, explicit local-buy/near-me/venue/price/medical/rules exclusions. Favor these grounded opportunities over the 18 existing evergreen suggestions, falling back to curated topics when no qualifying query exists.
- GSC user search phrases are **untrusted research input**. Neither raw query text nor prompt-injection phrases enter AI prompts, public article titles, body, slugs or CMS metadata. The model receives a fixed, reviewed facet angle with the existing verified first-party ILWIR source URLs only. Search demand is not passed off as proof of factual claims or verified local inventory.
- Check all existing manually authored, draft and published article titles/slugs for ownership and overlap before claiming a model budget slot. Keep once-per-tick call, 5 default / 10 maximum daily hub *attempts*, durable provider-spend accounting, readiness >=80, factual claim guard, revision/owner locks, CAS and sitemap submission receipt. Do not make a new article just to meet the numerical ambition.
- Store only the source trigger `google_search_console` and aggregate observed impressions in the new agent-owned CMS metadata; no raw search strings. Research-memory records remain separate from published-content receipts.
- Keep the real existing product source discovery; re-use GSC response there rather than fetching a second copy.
- Cover these with focused tests for verified learning intent, privacy/prompt injection, near-me/price/rules exclusions, duplicate ownership, source pack parity and basketball.

## Target diagram vs engineering completion
| Team / lane | Current measured state | Still open |
|---|---|---|
| SEO intelligence, GSC | Server-side Google Search Analytics + URL Inspection + snapshots, cron receipts and R196 shared search-intent read | Evidence-based GA4 join/payment/host *key events* and full indexed-page reconciler |
| Keyword/topic agent | R196 bounded, GSC-triggered original-educational-intent queue with dedup; evergreen fallback | Broad but source-grounded ongoing topic supply, gap triage, SERP research without repetitive template scaling |
| Editorial research agent | Verified ILWIR public source pack and factual preflight | Automated authoritative third-party sports-rule sourcing, citations/evidence audit |
| Product/session agent | Existing hourly product lifecycle, scheduled session stories and original CMS quality check | Immediate source-event-triggered product launch planning, promotional opt-in and real source-aware recap distribution |
| SEO/AEO/GEO agent | Existing sitemap, canonical, structured data, FAQ/direct answers and R195 correction | Verified AI search answer appearances and competitor monitors |
| Quality and publication gate | Manual locks, insert-only editorial, CAS, content readiness/facts, AI budget and worker receipts | Full E2E browser production acceptance and independent human-edit conflict testing |
| Distribution | Canonical sitemaps and Google submission receipts, public pages | Consented social/email triggers and exact channel attribution; no mass unsanctioned messaging |
| Performance/recovery | GSC inspection sampling, scheduled workers, run ledger, historical 404 charts | URL-level 404 classification, index recovery, GA4 confirmed conversions and alert/retry dashboards |

## Acceptance / limits
Source implementation + regression tests do not demonstrate live publication. Require protected pre-push guard, GitHub main merge SHA, Lovable exact SHA import and `x-deployment-id` of serving domain, plus subsequent real agent result and public CMS URL. Search Analytics queries can contain strange text; the no-raw-query boundary is deliberate.

The user’s Nov 18 GSC aggregate export showed 1,244 indexed Aug21 versus 240 indexed Nov13 and 7,451 accumulated 404 exclusions. It provided no affected URL samples: do not issue blanket 301s, and do not claim Google accepted any new page until Google reports it.

**No real user, payment, session, inventory, production table or manually authored article was modified by this source release.**