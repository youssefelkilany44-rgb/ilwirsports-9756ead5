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
