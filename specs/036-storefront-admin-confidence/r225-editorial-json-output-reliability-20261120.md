# Spec036 R225 — reduce malformed JSON in the paid autonomous editorial publisher

## Observed actual production evidence: 20 November 2026 (Malaysia day)

The live `article_agent_runs` ledger confirms:
- 00:17 MYT: `basketball-court-sharing-etiquette-guide` completed and
  published with readiness 100; public page HTTP200, canonical and sitemap.
- 01:17 MYT: `futsal-friendly-goalkeeper-rotation-plan` completed and
  published with readiness 100; public page HTTP200, canonical and sitemap.
- 02:17 MYT: one paid editorial generation attempt failed with
  `editorial_response_invalid_json`. The strict R209 parser refused to
  save any article from that malformed content, correctly protecting
  readers, the index and manual drafts.
- The R217 worker still uses an 8k output-token budget with
  `google/gemini-2.5-flash`, a default five attempts per Malaysia day,
  65 second request timeout, no automatic costly retry.
- This categorical receipt does **not** establish whether the malformed
  JSON came from early truncation, a quotation-mark escaping error,
  malformed wrapping, or a provider defect. Never log raw content.
- Google Gemini documents schema-constrained outputs in its native API
  and OpenAI-compatibility API, but Lovable's particular proxy forwarding
  support for `response_format:json_schema` could not be verified from its
  public documentation. Do NOT silently switch the entire production
  publisher to an unverified response type.

## R225 scoped intervention

1. Keep the existing paid Lovable AI gateway model `gemini-2.5-flash`,
   `response_format:{type:"json_object"}`, single provider call,
   8000 max tokens, 65s timeout, daily 5 attempts default/hard 10 cap,
   and automatic backoff after repeat provider failures.
2. Request roughly **1200–1450** useful original words instead of
   1150–1600, still entirely inside the R209 quality-gate accepted
   1100–2400-word range and with seven substantial sections, a
   worked hypothetical example, practical checklist and four to six FAQs.
   This creates more JSON encoding headroom; actual improvement needs
   future production receipts before claiming success.
3. Add explicit guidance to properly JSON-escape double quotes,
   backslashes and newline characters within string values, and
   return exactly one object with no comments, code fences or trailing
   commas. This is prompt-level hygiene only, **not JSON repair**.
4. Lower `temperature` from 0.45 to 0.25 to discourage output-format
   variability. Source URLs, factual constraints and anti-spam quality
   gates stay fixed.
5. Keep R209 parser strict against incomplete/invalid model outputs,
   and manual CMS guard/compare-and-swap unchanged. No raw AI body in
   logs, no new API keys or GSC external spend.
6. If schema support is later verified in the actual Lovable gateway,
   a separate protected release can pilot `json_schema` with a bounded
   paid attempt. No untested API assumptions in R225.

## Acceptance

- New tests assert one provider call, unchanged paid-attempt budget,
  same model and source backoff, strict parser, unchanged source,
  quality and manual-draft CAS gates, and correct prompt contract.
- Existing R209 gateway parser/quality tests, R217 snapshot-budget
  tests and R214 provider backoff tests must remain green.
- Full 8GB Windows protected pre-push TypeScript, migration/security
  scan, guard tests, frozen lockfile, source-closure and diff review
  before exact SHA GitHub merge/Lovable import/deploy.
- Once live, monitor the next real Malaysia-day hourly hub receipts
  for completion rate; do not claim five published from five paid
  attempts or confuse cron tick completion with actual published:true.
- R224 live acceptance PASS before this change; recheck seven actual
  editorial guides and 29 sitemap URLs, R223 no-JS shipping policy,
  R224 no-JS store catalog, R222 city sitemap/noindex parity, and
  premium session/join/review/login public routes.

Sources:
https://blog.google/innovation-and-ai/technology/developers-tools/gemini-api-structured-outputs/
https://tanstack.com/ai/latest/docs/adapters/lovable
