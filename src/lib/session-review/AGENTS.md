# Session-review read boundaries
- Issue private-storage signed capabilities only after public session and active public album checks; stored public object URLs are not public-read authority.
- Project public profile presentation separately from internal actor identifiers; never return actor IDs or private profile fields in public review or player XP projections.
- Realtime is an invalidation doorbell, not a review payload source; owner review reads remain authenticated and explicitly reviewer-scoped.
