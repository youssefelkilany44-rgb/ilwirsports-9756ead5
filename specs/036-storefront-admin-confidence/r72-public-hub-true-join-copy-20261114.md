# Spec036 R72 — Public club hub membership copy (2026-11-14 MYT)

## A: Owner intent and observed defect
- Six 14 Nov owner screenshot annotations include #3: 112 worldwide public hubs act as open player community meeting points, not invitation-only founder chapters. Each hub should show an honest join CTA and eventually source-backed editorial.
- Actual production database, read-only 14 Nov: 112 public unsuspended `listing_kind=directory` all have `join_policy=open`, `is_recruiting=true`. Some community clubs use `join_policy=request` or `open`.
- Existing `src/components/seo/PublicClubPage.tsx` hardcoded “Private chapter. Founder-led. Entry is by invitation or quiet apply.” and “Apply to join” on EVERY public page, including ownerless directory hubs. This is false for public hubs and contradicted screenshot.
- Actual `/clubs/$clubId` slug route resolves via `getClubPublicPreview` and `getClubDetail`. Current canonical/public SEO gate R70 already noindexes thin one-member directory hubs; don't bypass it with filler.
- Explicit Google review `Getting ready`, ad slots must remain off. Publishing 112 near-duplicate generic articles would risk scaled content abuse and does not assure indexing.

## B: Small shared correction
- Project the authoritative `join_policy` with existing `listing_kind` and `is_recruiting` from public club loader.
- One pure access/copy policy for top and bottom public CTAs: open directory => “Join public hub”, closed => “Explore club”; request chapter => “Request to join”; open chapter => “Join club”.
- Describe community directory honestly without invented members, sessions, content or claims of paid owner support. Preserve privacy and existing club route, schema and sitemap.
- No backend mutations, ad unit activations, article mass-publishing, payment or QR code changes.

## C/D gate
- Unit tests cover open/closed/request policies, shared CTA source, absent hardcoded false chapter text, and server projection; legacy club page tests. **28/28 focused regressions PASS across four suites; code review zero findings.**
- 8GB full main protected guard, nonforce PR review/merge, Lovable exact SHA import, live HTTP/SSR public directory and community checks, no changes to paid session paths.
- Further hub indexed editorial, real moderation/chats, duplicate hub cleanup, article Agent Brain source research and AdSense approval remain separate tasks.
