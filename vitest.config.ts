import { defineConfig } from "vitest/config";
import path from "node:path";
import { fileURLToPath } from "node:url";

const dirname = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  test: {
    // Legacy refund-engine tests exercise the dormant HitPay API rail. Production
    // leaves this unset (dashboard-only); dashboard-refund-only.test.ts clears it.
    env: { HITPAY_API_REFUNDS_ENABLED: "true" },
  },
  resolve: {
    alias: {
      "@": path.resolve(dirname, "src"),
    },
  },
});
