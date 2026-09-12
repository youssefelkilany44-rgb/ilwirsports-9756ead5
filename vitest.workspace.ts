import { defineWorkspace } from "vitest/config";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { storybookTest } from "@storybook/addon-vitest/vitest-plugin";

const dirname =
  typeof __dirname !== "undefined" ? __dirname : path.dirname(fileURLToPath(import.meta.url));

export default defineWorkspace([
  {
    extends: "./vitest.config.ts",
    test: {
      name: "unit",
      environment: "happy-dom",
      include: ["src/test/**/*.test.ts", "src/test/**/*.test.tsx"],
      setupFiles: ["src/test/setup.ts"],
      globals: false,
      testTimeout: 30000,
      env: {
        TZ: "Asia/Kuala_Lumpur",
      },
    },
  },
  {
    extends: "./vitest.config.ts",
    plugins: [
      storybookTest({
        configDir: path.join(dirname, ".storybook"),
      }),
    ],
    test: {
      name: "storybook",
      browser: {
        enabled: true,
        headless: true,
        provider: "playwright",
        instances: [{ browser: "chromium" }],
      },
    },
  },
]);
