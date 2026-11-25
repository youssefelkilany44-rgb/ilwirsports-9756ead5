# Validated lineup row type correction

Base: 35c845d21915349b4e65105844963881c0467399. Root bridge full guard failed TS2339 on strict profile, participant and payment projections (R10-A01-BRIDGE-GUARD-35c845d2.json). Object spread from a dynamic unknown record inferred only the explicitly normalized identity property. Consumers consequently lost the checked data-field type surface.

The three strict helpers now explicitly return arrays of unknown records, preserving their existing validation and all runtime statements. No any cast, permission relaxation, fallback or source/SDK/manifest/package update is added. The ordinary browser branch remains unchanged. Existing focused lineup and host-read suites pass; see R10-a01-typefix-focused.log. No new implementation-mirroring test was added for erased type annotations.

This isolated correction does not change Agent01's worktree or branch. Fresh independent corrected-delta review and exact full TypeScript/protected guard are required before promotion. The active Release D compiler lease was not used or overlapped. No production build, SQL, push or deployment occurred.
