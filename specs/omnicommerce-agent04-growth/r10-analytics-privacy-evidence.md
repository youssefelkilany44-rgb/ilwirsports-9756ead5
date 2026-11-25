# R10 analytics emission privacy correction

The independent review of f8946eace3f0bbb878344bcf8122e9a448b978ed..29be0a19e4a0a7138b360e220bb3ae129478abf3 found that raw pathname in the new emission context could disclose invite capabilities. This correction applies route templates before the CustomEvent, queue snapshot, or persistence.

- Route template data is generated from the existing route tree (428 templates), without importing runtime route modules. Known dynamic segments become parameter names; unknown or malformed paths are omitted.
- Absolute URLs, query strings, hashes, credentials, encoded path segments, localized paths and nested path/URL props pass through the same boundary. Invite signatures and short codes are redacted.
- Worship exclusion is evaluated on raw and decoded inputs before route sanitization. Actor/session revision and immutable emission-time consent remain unchanged.

## Executed validation

Windows Agent04 focused run on 25 November 2026: 4 files, 58 passing tests, process exit 0. Suites: omnicommerce-analytics-identity (23), 021-d8f1-worship-analytics (8), 026-worship-origin-events (5), 038-push-campaign-approval (22). The approval suite also verifies the integrated schedule/replay corrections. No mocked-RPC result is native SQL proof. git diff --check passed.

The privacy regression uses actual invite, staff-invite and locale path shapes and checks the emitted CustomEvent, buffer, pending batch and inserted payload. Absolute/encoded worship paths remain excluded.

## Remaining gates

Exact-SHA independent review, combined repository guards and deployed actor/consent readback are separate gates. No deployment or live analytics acceptance is claimed by this evidence file.
