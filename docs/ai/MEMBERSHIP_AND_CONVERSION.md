# Membership And Conversion

Membership checkout is an authenticated server flow. The server reads the active tier catalog,
creates a pending intent, starts the configured HitPay recurring billing path, and activates only
after a verified callback matches the intent reference, exact amount, currency, and successful
database outcomes.

Every tier and perk needs a truth row: advertised copy, source enforcement, database entitlement,
current status, and proof. A locked or coming-soon feature must remain visibly locked or labeled as
coming soon. Monthly and yearly prices must come from the catalog; annual savings must be computed
from those values, not hardcoded in UI copy.

High-intent upsells may appear at honest gates such as a locked perk or checkout choice. Keep the
benefit, price, billing frequency, refund/cancellation behavior, and failure state visible. Do not
change payment, auth, entitlement, or state-transition logic as a copy-only task.
