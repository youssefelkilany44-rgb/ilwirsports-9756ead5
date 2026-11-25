# Agent01 Round7: verified role evidence

Base d033b4053283d614507297f44c8cc26e5b48e26f. Spec038 L405/L409/L428/L432/L434, T010/T014/T023 partial.

Admin authorization now accepts only explicit boolean true; super_admin fallback follows explicit false. Staff guard rejects malformed results, missing verified user/token and thrown backend exceptions. Principal resolution rejects nonboolean roles and malformed host evidence and sanitizes rejected client/RPC/host reads at source. No permission expansion, issuer/resource binding or production config changes.

Official references: https://supabase.com/docs/guides/database/postgres/row-level-security and https://ts.sdk.modelcontextprotocol.io/v2/serving/authorization . Service-role calls bypass RLS and require independent server authorization; no cross-resource token acceptance.

Independent static review found one P2: unsanitized principal backend exceptions. Corrected and added rejection tests. Final 5 suites 49/49 exit 0 including real signed SDK role listing. Inventory 214 registered /49 output schemas /167 direct guard observations /zero discrepancies or orphans. Full integration and live refresh/revoke remain open. No live mutation or schema change.
