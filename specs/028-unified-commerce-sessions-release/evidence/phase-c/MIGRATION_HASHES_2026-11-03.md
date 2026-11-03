# Spec 028 candidate migration hashes — 2026-11-03

**Read-only recheck, 2026-11-04:** all 24 versions listed below are present in live tracking. The stored source hash matches the current local file for 23; the legacy `20261031000000` row has no stored statements or hash. All 24 local file hashes match this inventory. No migration file is changed in the current uncommitted repair diff. This checks this candidate inventory and tracking only; it does not prove every historical migration or every live definition. No SQL was applied in this recheck.

**Update, 2026-11-03 19:46 MYT:** `20261103030000` was applied and tracked atomically after compatible Publish, a rollback rehearsal, fresh lock checks and an eight-second lock timeout. Independent readback found the source hash below, expected function grants and both trusted internal callers. Synthetic owner/service access passed and cross-user access was denied. The previous inventory paragraph is the pre-apply snapshot; do not reapply this migration. Deployed privacy and Arena evidence remains open.

Candidate source checked at `312a70ea2` against `origin/main`. Local SHA-256 values below are byte hashes. Live tracking was read only: 22 source hashes match; one legacy tracked row has no source hash; one migration is untracked and intentionally held until after the compatible application is published. A tracking match does not alone prove live object definitions or grants. Do not replay tracked migrations. No production SQL was changed during this inventory.

| File | Local SHA-256 | Live tracking disposition |
|---|---|---|
| `20261029120000_marketing_email_delivery_idempotency.sql` | `a4e80b6a159db3c092b83d5277ae57b1ab2b1b4af319d773b8d6c06191b6ee8e` | TRACKED — source hash matches |
| `20261030100000_product_parcels.sql` | `828e91c38bc8d39c6e5929569ce9c13bb3553499a9384065508d949c58af94f3` | TRACKED — source hash matches |
| `20261031000000_multirail_payment_orchestration.sql` | `e7450ba43204818ee970d132db6b5cd61507fd7d280bd77d102fd95a5818421c` | TRACKED — legacy, no source hash |
| `20261101090000_payment_rail_effective_availability.sql` | `1f7f0c15c8d3524c3f5abb5cfe0a3400b86bfcc62f133994b7f8574439bd9c46` | TRACKED — source hash matches |
| `20261101091000_order_production_lock.sql` | `6104d3c4f4eebfe147700a524a1dc188487a7dd24ae35a1744a55813e17dc852` | TRACKED — source hash matches |
| `20261101092000_realtime_session_lineup_spots.sql` | `edcc4ffa2fb38b2799b7a2edce6e90f8d978ac52078453853c74148334ee913a` | TRACKED — source hash matches |
| `20261101093000_rail_scoping_and_product_rails.sql` | `42fbd45773026ae0a0ea59c3418e6d82329e4730a9a756070197a907a18579fb` | TRACKED — source hash matches |
| `20261101094000_product_license_codes.sql` | `d48328aa74ad0cb6c4699fede5085f49a66519a422e4eccd2d76b5becf0723ae` | TRACKED — source hash matches |
| `20261101095500_payment_provider_whatsapp.sql` | `a09dbf5555a282693eed8bb66b8fbd591ea9d3af4786aa18f4b7ff2a0ba707ab` | TRACKED — source hash matches |
| `20261101100000_atomic_competition_fulfilment.sql` | `a857cfb49ba4682c855518bccda753ba7014828220c70dd065371d87d8db634b` | TRACKED — source hash matches |
| `20261101101000_whatsapp_order_claim.sql` | `0e4280d3e26d6860983ab0b18731731509d69f0a53bd93b63326cff8ebda6730` | TRACKED — source hash matches |
| `20261101102000_store_duitnow_qr_atomic.sql` | `a1f9dda1207443b2bc9ded171e121a03ab657c4b8e08d3b3a96a0d65f4155a1a` | TRACKED — source hash matches |
| `20261101102500_store_product_rails_audit_atomic.sql` | `841cc96afa66eb9ca41cfe03860df4aeebaa3864019def9ed31861d4786bee21` | TRACKED — source hash matches |
| `20261101104000_product_tier_claim_guard.sql` | `c323cc9417e55f107a3217fe84e07ee600da47b8912269ed695477cba42e0abd` | TRACKED — source hash matches |
| `20261101113000_session_host_seat_safe.sql` | `7e13b7c8f81148b016fd25e6450dbada8b71a2ac55a34806ffc496e219ed35d6` | TRACKED — source hash matches |
| `20261101114000_free_host_session_cap.sql` | `c83d6df894bd5bbaa481e47a55eb45392adebde008a4e9665de498ec07cb4a6a` | TRACKED — source hash matches |
| `20261102020500_guest_review_attended_eligibility.sql` | `840e33f19f1c50adeccaaa78de92d043aa6235d080d0356707a80a29f796285c` | TRACKED — source hash matches |
| `20261102142902_league_staff_fixture_rpc.sql` | `3727d87039f605cfb79fc7b64a6d039229a5f4edb1fc6abe73df8f3f494c49ce` | TRACKED — source hash matches |
| `20261102150000_mirror_drizzle_league_standings_snapshot_admin_read.sql` | `d7efcf1344c842d60809d872b03290529c0a28c0547fdab19d5d6ad81c696e13` | TRACKED — source hash matches |
| `20261102160000_product_launch_campaign_atomic_queue.sql` | `0bb084c633f4c605f9925c4df6c02717051e15ee6da8073f83c8201922adff63` | TRACKED — source hash matches |
| `20261102170000_s040_atomic_promo_reservations_and_product_metadata.sql` | `38eee847a988123d0d4847d42b29791526b91cad2686190618bd637e66fe6c32` | TRACKED — source hash matches |
| `20261103030000_membership_tier_owner_boundary.sql` | `76f76cbd53bff339e0c5e0d22bacb8c7c619793d1e199ebc15297c26f9cf8a21` | TRACKED — applied and independently read back after compatible Publish |
| `20261103040000_league_create_review_status_compat.sql` | `db08d35e2d68309e59e6d564f2a4f43cb81f40be56490519c6517e5999aeccd7` | TRACKED — source hash matches |
| `20261103050000_public_payment_account_mask.sql` | `f1225d7aafede67616b492049ebe13a1c6d8a289ab4be6b1a799706d460334af` | TRACKED — source hash matches |

The membership migration was applied after compatible Publish as recorded above; do not replay it. Previous migration evidence is recorded in `HANDOFF.md` and the Phase C switch prompt.
