import { defineWorkspace } from "vitest/config";

// Unit project only. The repository workspace also starts Storybook's browser project.
export default defineWorkspace([{
  extends: "../../../../vitest.config.ts",
  test: {
    name: "unit",
    environment: "happy-dom",
    include: ["src/test/**/*.test.ts", "src/test/**/*.test.tsx"],
    setupFiles: ["src/test/setup.ts"],
    globals: false,
    testTimeout: 30000,
    env: { TZ: "Asia/Kuala_Lumpur" },
  },
}]);
