// Vitest global setup: reset cross-test mutable state.
import { beforeEach } from "vitest";
import { __resetAuthLapseForTests } from "@/lib/auth-lapse";

beforeEach(() => {
  __resetAuthLapseForTests();
});
