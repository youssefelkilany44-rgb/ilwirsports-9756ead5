# T046 Qibla accuracy evidence

Date: 2026-09-04  
Branch: `feat/agent4-experience-lane`  
Source under test: `src/lib/qibla.ts`  
Method: `qiblaBearingDeg` (great-circle initial bearing to the Kaaba), rounded to one decimal place.

The reference values below are published city bearings. The acceptance tolerance is <= 1 degree because a phone magnetometer and city-centre coordinates do not justify finer operational precision.

| City | Coordinates used | Published reference | Measured by test | Deviation |
|---|---:|---:|---:|---:|
| Kuala Lumpur | `3.139, 101.6869` | `292.5°` | `292.5°` | `0.0°` |
| Cairo | `30.0444, 31.2357` | `136.1°` | `136.1°` | `0.0°` |
| London | `51.5074, -0.1278` | `119.0°` | `119.0°` | `0.0°` |

References checked 2026-09-04: [SabrTime Qibla direction table](https://sabrtime.in/blog/qibla-direction-degrees.html) and [Makkah Live Qibla tool](https://makkahlive.net/en/tools/qibla). Both publish the same rounded city references used above.

Observed command: `D:\app\ilwirsports2\_codex_work\ilwir-a3-verify\node_modules\.bin\vitest.cmd run src/test/qibla.test.ts src/test/nearest-mosque-honesty.test.ts src/test/worship-never-gated.test.ts --reporter=verbose` from the Agent 4 worktree. The test emitted `T046_QIBLA_MEASUREMENTS` with the three rows above and exited `0`.

## Re-verified in `workspace-move-recovery` (integration/root-glm-canonical-0909)

Test: `src/test/qibla-reference-bearings.test.ts` (5 tests, 5 passed).

Method: an independent unit-vector projection (north/east frame) is compared with the atan2
formula in `src/lib/qibla.ts`. The two methods agree to 1e-8 degrees at every point checked.

| City | Reference (vector method, unrounded) | Implementation (0.1° rounding) | Deviation |
|---|---:|---:|---:|
| Kuala Lumpur | 292.5377° | 292.5° | 0.0377° |
| London | 118.9872° | 119.0° | 0.0128° |
| New York | 58.4817° | 58.5° | 0.0183° |

Tolerance asserted: 0.05° (the rounding step). The rows above sit inside the 1° operational
tolerance stated at the top of this file, and within the rounding step of the implementation.

Negative controls in the same file: a flipped longitude sign differs by more than 5°; a `(0, 0)`
point is rejected by `isValidCoord`.

Known limit, not closed here: `src/components/sessions/PremiumSessionMap.tsx:49` carries its own
copy of the bearing formula (`qiblaBearing`) instead of importing `qiblaBearingDeg`. Both use the
same Kaaba coordinates, so no value differs today, but the duplicate is a drift risk against the
"single source of truth" comment in `qibla.ts`. Recorded as a follow-up; not changed in this pass.

Sensor limit: a phone magnetometer is accurate to a few degrees (see `qibla.ts` header). The
compass UI displays a whole degree plus a 16-point label and does not claim sensor precision.
