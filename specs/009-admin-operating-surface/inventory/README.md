# Spec 009 W0 consolidated runtime inventory

Rows: 116 (required: 116)
Classes: A=87; B=27; C=1; D=1

| Route file | Domain | Route | Class | Evidence |
|---|---|---|---|---|
| admin.ai-calls.tsx | analytics | /admin/ai-calls | A | runtime open; final=/admin/ai-calls; console=0; failed=0 |
| admin.analytics.tsx | analytics | /admin/analytics | A | runtime open; final=/admin/analytics; console=0; failed=0 |
| admin.announcements.tsx | seo-content | /admin/announcements | A | runtime open; final=/admin/announcements; console=0; failed=0 |
| admin.article-clusters.tsx | seo-content | /admin/article-clusters | A | runtime open; final=/admin/article-clusters; console=0; failed=0 |
| admin.articles.$id.tsx | seo-content | /admin/articles/__a3_missing__ | A | runtime open; final=/admin/articles/__a3_missing__; console=0; failed=0 |
| admin.articles.tsx | seo-content | /admin/articles | A | runtime open; final=/admin/articles; console=0; failed=0 |
| admin.audit-log.tsx | system | /admin/audit-log | A | runtime open; final=/admin/audit-log; console=0; failed=0 |
| admin.audit.tsx | system | /admin/audit | A | runtime open; final=/admin/audit-log; console=0; failed=0 |
| admin.auth-email-diagnostics.tsx | system | /admin/auth-email-diagnostics | B | runtime open; final=/admin/auth-email-diagnostics; console=0; failed=0 |
| admin.auth-emails.tsx | system | /admin/auth-emails | B | runtime open; final=/admin/auth-emails; console=0; failed=0 |
| admin.authorization-outcomes.tsx | people-access | /admin/authorization-outcomes | B | runtime open; final=/admin/authorization-outcomes; console=2; failed=1 |
| admin.branding.tsx | seo-content | /admin/branding | A | runtime open; final=/admin/branding; console=0; failed=0 |
| admin.competitions-queue.tsx | competition | /admin/competitions-queue | A | runtime open; final=/admin/competitions-queue; console=0; failed=0 |
| admin.competitions.tsx | competition | /admin/competitions | B | runtime open; final=/admin/competitions; console=0; failed=0 |
| admin.debug.tsx | system | /admin/debug | A | runtime open; final=/admin/debug; console=0; failed=0 |
| admin.diagnostics.tsx | system | /admin/diagnostics | B | runtime open; final=/admin/diagnostics; console=1; failed=1 |
| admin.dm-security.tsx | people-access | /admin/dm-security | A | runtime open; final=/admin/dm-security; console=0; failed=0 |
| admin.email-domains.tsx | system | /admin/email-domains | A | runtime open; final=/admin/email-domains; console=0; failed=0 |
| admin.email-health.tsx | system | /admin/email-health | B | runtime open; final=/admin/email-health; console=0; failed=0 |
| admin.entity-backfill.tsx | system | /admin/entity-backfill | A | runtime open; final=/admin/entity-backfill; console=0; failed=0 |
| admin.errors.tsx | system | /admin/errors | B | runtime open; final=/admin/errors; console=0; failed=0 |
| admin.features.tsx | shell-and-other | /admin/features | A | runtime open; final=/admin/features; console=0; failed=0 |
| admin.flex-disputes.$matchId.tsx | competition | /admin/flex-disputes/__a3_missing__ | B | runtime open; final=/admin/flex-disputes/__a3_missing__; console=2; failed=0 |
| admin.forgot-password.tsx | shell-and-other | /admin/forgot-password | A | runtime open; final=/admin/forgot-password; console=0; failed=0 |
| admin.funnel.tsx | analytics | /admin/funnel | A | runtime open; final=/admin/funnel; console=0; failed=0 |
| admin.import-audit.tsx | system | /admin/import-audit | B | runtime open; final=/admin/import-audit; console=2; failed=1 |
| admin.import-verify.tsx | system | /admin/import-verify | A | runtime open; final=/admin/import-verify; console=0; failed=0 |
| admin.index.tsx | shell-and-other | /admin/ | A | runtime open; final=/admin; console=0; failed=0 |
| admin.installs.tsx | system | /admin/installs | A | runtime open; final=/admin/installs; console=0; failed=0 |
| admin.invite-analytics.tsx | people-access | /admin/invite-analytics | A | runtime open; final=/admin/invite-analytics; console=0; failed=0 |
| admin.invite-tokens.tsx | people-access | /admin/invite-tokens | A | runtime open; final=/admin/invite-tokens; console=0; failed=0 |
| admin.invite.$token.tsx | people-access | /admin/invite/__a3_missing__ | A | runtime open; final=/admin/invite/__a3_missing__; console=0; failed=0 |
| admin.leagues.$leagueId.tsx | competition | /admin/leagues/__a3_missing__ | B | runtime open; final=/admin/login; console=0; failed=0 |
| admin.leagues.index.tsx | competition | /admin/leagues/ | B | runtime open; final=/admin/leagues; console=1; failed=1 |
| admin.leagues.tsx | competition | /admin/leagues | A | runtime open; final=/admin/leagues; console=0; failed=0 |
| admin.login.tsx | shell-and-other | /admin/login | B | runtime open; final=/; console=3; failed=2 |
| admin.memberships.tsx | people-access | /admin/memberships | A | runtime open; final=/admin/memberships; console=0; failed=0 |
| admin.mosque-metrics.tsx | venues | /admin/mosque-metrics | B | runtime open; final=/admin/mosque-metrics; console=2; failed=1 |
| admin.mvp.tsx | competition | /admin/mvp | A | runtime open; final=/admin/mvp; console=0; failed=0 |
| admin.notifications.audit.tsx | notifications | /admin/notifications/audit | B | runtime open; final=/admin/notifications/campaigns; console=0; failed=0; navigation-timeout |
| admin.notifications.campaigns.$campaignId.tsx | notifications | /admin/notifications/campaigns/__a3_missing__ | B | runtime open; final=/admin/notifications/campaigns; console=5; failed=0; navigation-timeout |
| admin.notifications.campaigns.status.tsx | notifications | /admin/notifications/campaigns/status | B | runtime open; final=/admin/notifications/campaigns; console=5; failed=0; navigation-timeout |
| admin.notifications.campaigns.tsx | notifications | /admin/notifications/campaigns | B | runtime open; final=/admin/notifications/campaigns; console=5; failed=0; navigation-timeout |
| admin.notifications.deep-link-tester.tsx | notifications | /admin/notifications/deep-link-tester | C | runtime open; final=/admin/notifications/campaigns; console=2; failed=0; navigation-timeout |
| admin.notifications.monitoring.tsx | notifications | /admin/notifications/monitoring | B | runtime open; final=/admin/notifications/campaigns; console=5; failed=0; navigation-timeout |
| admin.notifications.sw-failures.tsx | notifications | /admin/notifications/sw-failures | B | runtime open; final=/admin/notifications/campaigns; console=5; failed=0; navigation-timeout |
| admin.notifications.tsx | notifications | /admin/notifications | B | runtime open; final=/admin/notifications/campaigns; console=5; failed=0; navigation-timeout |
| admin.onboarding-diagnostics.tsx | system | /admin/onboarding-diagnostics | A | runtime open; final=/admin/onboarding-diagnostics; console=5; failed=0 |
| admin.operations-coverage.tsx | system | /admin/operations-coverage | B | runtime open; final=/admin/operations-coverage; console=0; failed=0 |
| admin.orders.$id.tsx | money | /admin/orders/__a3_missing__ | A | runtime open; final=/admin/orders/__a3_missing__; console=0; failed=0 |
| admin.orders.tsx | money | /admin/orders | A | runtime open; final=/admin/orders; console=0; failed=0 |
| admin.orders_.$id.slip.tsx | money | /admin/orders_/__a3_missing__/slip | B | runtime open; final=/admin/orders_/__a3_missing__/slip; console=0; failed=0 |
| admin.organizers.tsx | competition | /admin/organizers | A | runtime open; final=/admin/organizers; console=0; failed=0 |
| admin.payments-health.tsx | money | /admin/payments-health | A | runtime open; final=/admin/payments-health; console=0; failed=0 |
| admin.payments.tsx | money | /admin/payments | A | runtime open; final=/admin/payments; console=0; failed=0 |
| admin.payouts.tsx | money | /admin/payouts | A | runtime open; final=/admin/payouts; console=0; failed=0 |
| admin.perf.tsx | system | /admin/perf | A | runtime open; final=/admin/perf; console=0; failed=0 |
| admin.permission-denied-analytics.tsx | analytics | /admin/permission-denied-analytics | A | runtime open; final=/admin/permission-denied-analytics; console=0; failed=0 |
| admin.permissions-test.tsx | people-access | /admin/permissions-test | B | runtime open; final=/admin/permissions-test; console=2; failed=1 |
| admin.personal-motivation-errors.tsx | shell-and-other | /admin/personal-motivation-errors | A | runtime open; final=/admin/personal-motivation-errors; console=0; failed=0 |
| admin.play-page-audit.tsx | shell-and-other | /admin/play-page-audit | A | runtime open; final=/admin/play-page-audit; console=0; failed=0 |
| admin.prayer-tz-debug.tsx | system | /admin/prayer-tz-debug | A | runtime open; final=/admin/prayer-tz-debug; console=0; failed=0 |
| admin.push-diagnostics.tsx | system | /admin/push-diagnostics | B | runtime open; final=/admin/push-diagnostics; console=0; failed=0 |
| admin.pwa.tsx | system | /admin/pwa | A | runtime open; final=/admin/pwa; console=0; failed=0 |
| admin.qr.tsx | shell-and-other | /admin/qr | B | runtime open; final=/admin/qr; console=0; failed=0 |
| admin.reports.tsx | analytics | /admin/reports | A | runtime open; final=/admin/reports; console=0; failed=0 |
| admin.reputation-verify.tsx | shell-and-other | /admin/reputation-verify | A | runtime open; final=/admin/reputation-verify; console=0; failed=0 |
| admin.reset-password.tsx | shell-and-other | /admin/reset-password | A | runtime open; final=/admin/reset-password; console=0; failed=0 |
| admin.roles.tsx | people-access | /admin/roles | A | runtime open; final=/admin/roles; console=0; failed=0 |
| admin.sandbox-checklist.tsx | system | /admin/sandbox-checklist | A | runtime open; final=/admin/sandbox-checklist; console=0; failed=0 |
| admin.security-findings.tsx | system | /admin/security-findings | D | runtime open; final=/admin/security-findings; console=0; failed=0 |
| admin.seo-audit.tsx | seo-content | /admin/seo-audit | A | runtime open; final=/admin/seo-audit; console=0; failed=0 |
| admin.seo-dispatch.tsx | seo-content | /admin/seo-dispatch | A | runtime open; final=/admin/seo-dispatch; console=0; failed=0 |
| admin.seo-findings.tsx | seo-content | /admin/seo-findings | B | runtime open; final=/admin/seo-findings; console=0; failed=0; navigation-timeout |
| admin.seo-hub-qa.tsx | seo-content | /admin/seo-hub-qa | A | runtime open; final=/admin/seo-hub-qa; console=0; failed=0 |
| admin.seo-insights.tsx | seo-content | /admin/seo-insights | A | runtime open; final=/admin/seo-insights; console=0; failed=0 |
| admin.seo-scan.tsx | seo-content | /admin/seo-scan | A | runtime open; final=/admin/seo-scan; console=0; failed=0 |
| admin.session-edit-emails.tsx | shell-and-other | /admin/session-edit-emails | A | runtime open; final=/admin/session-edit-emails; console=0; failed=0 |
| admin.shipping.tsx | money | /admin/shipping | A | runtime open; final=/admin/shipping; console=0; failed=0 |
| admin.splash.tsx | shell-and-other | /admin/splash | A | runtime open; final=/admin/splash; console=0; failed=0 |
| admin.sponsors.tsx | shell-and-other | /admin/sponsors | A | runtime open; final=/admin/sponsors; console=0; failed=0 |
| admin.store.analytics.tsx | store | /admin/store/analytics | A | runtime open; final=/admin/store/analytics; console=0; failed=0 |
| admin.store.audit-events.$productId.tsx | store | /admin/store/audit-events/__a3_missing__ | A | runtime open; final=/admin/store/audit-events/__a3_missing__; console=0; failed=0 |
| admin.store.audit-trail.tsx | store | /admin/store/audit-trail | A | runtime open; final=/admin/store/audit-trail; console=0; failed=0 |
| admin.store.audit.tsx | store | /admin/store/audit | A | runtime open; final=/admin/store/audit; console=0; failed=0 |
| admin.store.boosts.tsx | store | /admin/store/boosts | A | runtime open; final=/admin/store/boosts; console=0; failed=0 |
| admin.store.brain.tsx | store | /admin/store/brain | A | runtime open; final=/admin/store/brain; console=0; failed=0 |
| admin.store.collections.tsx | store | /admin/store/collections | A | runtime open; final=/admin/store/collections; console=0; failed=0 |
| admin.store.feed-diff.tsx | store | /admin/store/feed-diff | A | runtime open; final=/admin/store/feed-diff; console=0; failed=0 |
| admin.store.homepage.tsx | store | /admin/store/homepage | A | runtime open; final=/admin/store/homepage; console=0; failed=0 |
| admin.store.jsonld-check.tsx | store | /admin/store/jsonld-check | A | runtime open; final=/admin/store/jsonld-check; console=0; failed=0 |
| admin.store.mcp-audit.tsx | store | /admin/store/mcp-audit | A | runtime open; final=/admin/store/mcp-audit; console=0; failed=0 |
| admin.store.mcp-control.tsx | store | /admin/store/mcp-control | A | runtime open; final=/admin/store/mcp-control; console=0; failed=0 |
| admin.store.offers.tsx | store | /admin/store/offers | A | runtime open; final=/admin/store/offers; console=0; failed=0 |
| admin.store.pdp-check.tsx | store | /admin/store/pdp-check | A | runtime open; final=/admin/store/pdp-check; console=0; failed=0 |
| admin.store.preview.cart.tsx | store | /admin/store/preview/cart | A | runtime open; final=/admin/store/preview/cart; console=0; failed=0 |
| admin.store.preview.checkout.tsx | store | /admin/store/preview/checkout | A | runtime open; final=/admin/store/preview/checkout; console=0; failed=0 |
| admin.store.preview.index.tsx | store | /admin/store/preview/ | A | runtime open; final=/admin/store/preview/; console=0; failed=0 |
| admin.store.preview.order.$id.tsx | store | /admin/store/preview/order/__a3_missing__ | A | runtime open; final=/admin/store/preview/order/__a3_missing__; console=0; failed=0 |
| admin.store.preview.product.$slug.tsx | store | /admin/store/preview/product/__a3_missing__ | A | runtime open; final=/admin/store/preview/product/__a3_missing__; console=0; failed=0 |
| admin.store.preview.tsx | store | /admin/store/preview | A | runtime open; final=/admin/store/preview; console=0; failed=0 |
| admin.store.products.tsx | store | /admin/store/products | A | runtime open; final=/admin/store/products; console=0; failed=0 |
| admin.store.settings.tsx | store | /admin/store/settings | A | runtime open; final=/admin/store/settings; console=0; failed=0 |
| admin.store.tsx | store | /admin/store | A | runtime open; final=/admin/store; console=0; failed=0 |
| admin.store.versions.tsx | store | /admin/store/versions | A | runtime open; final=/admin/store/versions; console=0; failed=0 |
| admin.store.wishlist.tsx | store | /admin/store/wishlist | A | runtime open; final=/admin/store/wishlist; console=0; failed=0 |
| admin.support.tsx | shell-and-other | /admin/support | A | runtime open; final=/admin/support; console=0; failed=0 |
| admin.tsx | shell-and-other | /admin | A | runtime open; final=/admin; console=0; failed=0 |
| admin.users.tsx | people-access | /admin/users | A | runtime open; final=/admin/users; console=0; failed=0 |
| admin.venue-coverage-reports.tsx | venues | /admin/venue-coverage-reports | A | runtime open; final=/admin/venue-coverage-reports; console=0; failed=0 |
| admin.venue-coverage.tsx | venues | /admin/venue-coverage | A | runtime open; final=/admin/venue-coverage; console=0; failed=0 |
| admin.venue-signals.tsx | venues | /admin/venue-signals | B | runtime open; final=/admin/venue-signals; console=0; failed=0 |
| admin.venues.tsx | venues | /admin/venues | A | runtime open; final=/admin/venues; console=0; failed=0 |
| admin.webhook-logs.tsx | system | /admin/webhook-logs | A | runtime open; final=/admin/webhook-logs; console=0; failed=0 |
| admin.wishlist-alerts-preview.tsx | shell-and-other | /admin/wishlist-alerts-preview | A | runtime open; final=/admin/wishlist-alerts-preview; console=0; failed=0 |
| admin.xp-audit.tsx | analytics | /admin/xp-audit | A | runtime open; final=/admin/xp-audit; console=0; failed=0 |

Inventory reconciliation finding: the spec table lists `invite-analytics` in both people and analytics but omits `admin.session-edit-emails.tsx`. The runtime inventory uses all 91 non-store route files plus 25 store route files exactly once across all domains: invite analytics is people/access, session-edit-emails is shell/other, and store admin comprises 25 store domain routes (total 116).
