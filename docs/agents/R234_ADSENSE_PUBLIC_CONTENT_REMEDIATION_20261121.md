# R234 — AdSense recurring rejection investigation and public content remediation
Date: 2026-11-21 MYT. Scope is evidence-based website improvement, NOT Google AdSense account approval.

## A. Account vs site: observed facts
- The owner's authenticated AdSense screenshot for publisher pub-8601180242474373 says "Your account wasn't approved", offers compliance checkbox and Resubmit. It shows NO personalized violated policy, rejected property, duplicate-account flag, or reviewer note. The Ukraine banner is Google's general notice, unrelated to the rejection.
- Nine real AdSense Gmail messages July 1–November 19 2026, all from the same publisher, use nearly identical generic advice. None says why this application failed, that it has a duplicate, or which site violated a policy. Rejections predate the latest Lovable rollout, so it is unsupported to blame that deployment.
- A Googlebot-style HTTP request returned 200 for homepage, ads.txt, robots.txt, About, Contact, Privacy, Terms, blog, and play page. ads.txt record: google.com, pub-8601180242474373, DIRECT, f08c47fec0942fa0.
- Production staff SEO audit sampled 10 public routes: all HTTP 200, correct ca-pub-8601180242474373 AdSense verification metadata, appropriate canonical, and zero ad units; site stays in review mode until approved.
- Actual anonymous Chrome on ten page/viewport cases waited 8.7 seconds after SSR; every case HTTP 200, no browser page error/overflow. Home ~318 visible hydrated words, blog ~1725, two deep articles ~1331 and ~3586; SSR home only ~108. Reproduced TWO article H1s on 11v11 checklist.
- New OpenSEO 50-page audit aa549307-a3b5-478d-bc4f-dd9969496628 showed six recurring RSX duplicate meta descriptions, three CMS articles with multiple H1s, thin homepage, 802 URLs beyond sample limit; zero critical in sample. This is a quality gap, not confirmation Google rejected for these exact reasons.
- Google Search Console URL-inspection cache (sample of 84 observations): 57 unknown, 20 discovered-not-indexed, 1 crawled-not-indexed, 6 indexed. This is not whole-site coverage, nor an AdSense diagnosis.
- Existing AdSense Gmail belongs to user's y55 account. A different y44 connected Gmail had no AdSense notification emails. That fact alone is NOT an error. No authenticated AdSense Sites/Policies/Payments details were accessible with current browser connector; don't invent cause or payee.

## B. Code changes (presentation only)
- Add a useful public home guide in SSR skeleton AND post-hydration guest homepage: finding games, checking host rules/fees, preparing for the match, and links to two real sports guides. No manufactured traction, new ads or misleading ranking claims.
- CMS article page already owns H1. When its saved Markdown body has another distinct H1, shift body heading hierarchy down one during public render. Preserve the exact manually authored body and all CMS locks; no database writes. Standalone Markdown remains unchanged.
- Recurring /session/:slug public metadata now includes the true date/time (Malaysia timezone), sport and venue near the beginning to distinguish six weekly RSX sessions. Never invent fees, place or availability.
- Add deterministic tests for distinct weekly metadata, heading hierarchy without modifying the manual body, verified homepage links and both SSR/hydrated insertion points.
- Focused tests 72/72 initially passed. See final section once full 8GB TypeScript, protected guard, PR and Lovable source deployment are verified.

## C/D. Release acceptance (must update from actual evidence)
- Branch fix/036-r234-adsense-public-content was based on GitHub main 611d94e27aed2bc0f37aa5ac720ad8d479ec865e, isolated clean worktree. No other Spec036 changes.
- Use signed-off local 8GB TypeScript, focused tests + full committed prepush security/test guard, non-force PR, expected-head merge, exact Lovable source SHA and ONE production publish. After x-deployment-id matches, independently audit browser home content, three problematic article H1s and two RSX metadata values. No local production build.
- NOTE: Site-quality release does NOT guarantee AdSense approval or Google indexing. No synthetic signup/payment/provider paid model calls and no dashboard Resubmit without owner review.

## External owner / Google account checklist
1. Review existing AdSense dashboard Sites / Policy Center if available; verify the requested property is ilwirsports.app. The rejection screenshot does not expose the category. Never delete/recreate the same account based on a guess.
2. Check existing account type (Individual/Organization), payee/business identity, accurate address and Google payments profile consistency; check whether another AdSense or AdSense for YouTube account under same payee actually exists. y55 vs y44 email use is not itself a violation.
3. If no detailed category is accessible, request account-vs-site classification from official Help Center/community or eligible AdSense support using sanitized screenshots and dates. This is not solved by Lovable source code.
4. Owner may choose to confirm compliance and click Resubmit only after live code/content review; then wait for Google's independent decision. There is no guaranteed trick, number of posts or turnaround. Don't mass publish thin autogenerated pages.

## Official references
https://support.google.com/adsense/answer/81904
https://support.google.com/adsense/answer/12176698
https://support.google.com/adsense/answer/9729
https://support.google.com/adsense/answer/12170222
https://support.google.com/publisherpolicies/answer/11112688
https://support.google.com/adsense/thread/475304374 (community experience, not a definitive account finding)
