# Article public-heading evidence correction

Base: `be8c825e6b77de09eddf30e656d3e192103bb680`. Branch: `feat/omnicommerce-04-article-heading-r10`. Two application/test paths; no database, dependency or configuration change.

## Failure and correction

The real public observer rejected valid React SSR headings containing angle brackets and interpreted plain database title text as HTML. The baseline observer suite ran 28 cases: 10 passed, 18 failed. The raw RED02 report and source/test snapshots preserve that reproduction. RED01 stopped at four unnecessary fixture escapes with zero tests; those escapes were fixed before RED02.

Plain database titles now receive whitespace/case normalization only. Observed heading HTML is separated at original markup boundaries, each text segment decodes supported references once, and the decoded segments are joined. This preserves literal encoded tags and entities, keeps ordinary inline text adjacency, and prevents a reference from being manufactured across an element boundary. Numeric references follow the linked primary WHATWG replacement rules. Unsupported direct named references or missing-semicolon forms remain unverified by the evidence policy.

## Actual validation

`green01` completed all five steps with exit 0: bounded formatting, strict observer-test ESLint, baseline-comparative source ESLint, test format check, and the actual observer Vitest suite. It ran 30 cases: 30 passed, zero failed or pending. The suite uses installed React SSR and the real observer with fixture HTTP responses; it retains the existing Vitest environment. It does not contact a provider or public deployment. The successful source hashes and every raw log are bound by manifest.json. All attempts and raw nonzero exits are retained.

A single atomic shared validation lease was held; actual child close and an empty final descendant/tinypool census preceded release. No full compiler, full release guard or production build was run by this child. The parent owns those combined gates.

## Review and delivery

Independent prepared review identified a split-reference false positive, which was corrected with per-segment decoding and named/numeric negative controls. Final independent review must bind the committed candidate and the successful receipt. This file does not claim that approval in advance.

No migrations, database writes, feature flag changes, schedule activation, provider calls, pushes or deployments occur in this package. Existing canonical, schema, noindex, sitemap and hero evidence requirements remain in place. The Article Brain requirement of at least ten distinct quality-approved first publications per Asia/Kuala_Lumpur day remains live-unverified; this correction only makes one existing public-evidence comparison accurate.

## Live acceptance handoff

After Agent05 deploys the exact approved candidate, use approved QA flows to inspect an existing article whose stored title contains an angle bracket, ampersand, quote or literal entity. Compare its canonical SSR H1, sitemap and stored public observation receipt. A matching heading can satisfy only the heading predicate; all other public and quality gates must also pass. Confirm mismatched visible text does not create a verified receipt. Do not republish a manual article or initiate paid generation to manufacture evidence.

## Portable failed-lint evidence

The preserved RED01 ESLint output ends with a blank line, which the normal staged whitespace guard rejects. Its exact original bytes are encoded in `red01-strict-lint.raw.base64.txt`; decode base64 to inspect them. `manifest.json` records both the original raw SHA256 and the encoded artifact SHA256. The original bus log remains unchanged. `commit-attempt01-failure.json` preserves the actual failed guard; the check is rerun normally after this evidence-only correction.
