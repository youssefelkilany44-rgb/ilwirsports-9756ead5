/**
 * Safe handoff prompt for an external, authorized agent to prepare a public
 * dataset URL. No automated scraping is triggered in the admin UI.
 */
export const APIFY_DATASET_AGENT_PROMPT = `You are preparing product facts for an ILWIR SPORTS *private draft* importer.

SOURCE PRODUCT URL: [PASTE AN AUTHORIZED PUBLIC LISTING URL HERE]
TARGET PLATFORM: [Shopee / Lazada / AliExpress / Amazon / other permitted public site]

Use Apify or a rights-compliant public extractor that works with this listing. Respect site terms, licensing, robots restrictions where applicable and request limits. Do NOT bypass login, CAPTCHA, rate limits, paywalls or access controls. If extraction is blocked, report that and request a licensed dataset or manual details instead.

Extract only verified public fields: title, full description, currency, numerical price, brand, source URL, SKU/variation options and available HTTPS image references. Do not invent stock, ratings, claims, certifications, seller identity or image rights. Do not upload/copy images unless the user owns or licenses them.

If Apify is used, run an appropriate permitted Actor, open its Dataset page, and return the dataset's accessible JSON items endpoint, for example:
https://api.apify.com/v2/datasets/{DATASET_ID}/items?format=json
If the dataset is restricted, use an appropriately scoped and expiring share link. Never expose an API token or secret in chat, source code, commit history, URL query parameters or logs. Do not return a private URL that the ILWIR server cannot fetch.

Validate that the dataset endpoint returns a JSON array (or an object with an items/data array); include a minimal redacted sample field map, total count, source details, extraction limitations and any image rights uncertainties.

The ILWIR admin will paste the accessible dataset URL into Import from Apify dataset, click Fetch, review missing fields, and then explicitly select items to import as INACTIVE DRAFTS. No automatic publication or orders.
`;
