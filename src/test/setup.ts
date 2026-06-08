// Vitest global setup: reset cross-test mutable state.
// Pin TZ so date-sensitive logic (discovery rails: "tonight"/"evening"/
// "after_work") behaves the same in CI (UTC default) as in production
// (browser using user-local tz). Kuala Lumpur is the canonical ILWIR tz.
process.env.TZ = "Asia/Kuala_Lumpur";

import { beforeEach } from "vitest";
import { __resetAuthLapseForTests } from "@/lib/auth-lapse";

beforeEach(() => {
  __resetAuthLapseForTests();
});
