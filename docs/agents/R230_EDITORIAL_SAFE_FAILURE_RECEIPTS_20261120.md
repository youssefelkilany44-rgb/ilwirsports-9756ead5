# Spec036 R230 — Privacy-safe Article Brain provider failure receipts

Date: 20 November 2026 (MYT). Branch: `fix/036-r230-editorial-provider-failure-diagnostics`.

## Evidence and scope
- Production Article Brain editorial lane for Malaysian Nov 20 exhausted five claims: two real published articles, one factual-quality skip, and two separate failures `editorial_response_invalid_json` and `editorial_response_schema_invalid`. The ledger records only bare failure codes; raw provider completions are intentionally **not** stored. Therefore a factual assertion about their precise malformed JSON characters or missing fields is impossible from current receipts.
- Gemini 2.5 models support response schemas in Google's own compatible API, but *that does not establish* feature support through Lovable's specific `ai.gateway.lovable.dev/v1/chat/completions` proxy. Do not deploy an unverified `json_schema` request, automatically retry a paid model or pretend a prompt alone fixes invalid JSON.

## Small, fail-closed implementation
- Introduce a pure `editorialGatewayFailureDiagnostics` helper; it inspects the untrusted provider completion only in memory and returns *only* fixed categorical enums: envelope/message/content shape, finish reason category, approximate length bucket, complete code-fence marker, opening/closing curly-brace markers, and known schema field names if their types are invalid. No raw body or text snippets, hidden system prompt, raw GSC query, URL, model-made property key or credentials are written to the run ledger. All response sizes are bounded in the existing parser; no salvage.
- On a parser error only, the article worker writes `editorial_response_invalid_json;shape=invalid_json;...` (or schema etc), *retaining the original error prefix*. Its existing three-hour consecutive-failure backoff regex still pauses repeated provider errors. The worker still calls the AI model **at most once** after a durable daily claim; no new paid calls or cron changes.
- An invalid completion still never touches CMS, cannot invent a slug, replace manually authored prose or bypass source, ownership, quality, readiness and publish CAS checks.
- Correctly classify live future evidence before deciding whether the safest next fix is a confirmed schema-mode API, smaller bounded output, or prompt-only correction. Google indexing remains independent.

## Phases and acceptance
- [x] R230 synthetic privacy tests and R186, R209, R214, R225 editorial regression: **30/30 PASS**. Initial test erroneously expected a medium bucket for 800 characters; fixture corrected to >1024 chars and retested. No production edits.
- [ ] Full committed 8GB TypeScript and protected review/CI guard.
- [ ] Reviewed branch PR merged into main without history rewrites, exact Lovable SHA import and ONE production publish request.
- [ ] Production HTTP 200 with exact request x-deployment-id, existing article/public sitemap smoke.
- [ ] Next **natural** editorial provider failure (if any) produces the safe categorization; cannot trigger a paid AI run for a diagnostic receipt. Older two codes cannot be retroactively classified.
- [ ] Real provider reliability improvement and a 5/5 successful/quality-gated daily receipt still unverified.
