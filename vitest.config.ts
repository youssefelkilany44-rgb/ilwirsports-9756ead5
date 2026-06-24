import { defineConfig } from "vitest/config";
import path from "node:path";
import { fileURLToPath } from 'node:url';
import { storybookTest } from '@storybook/addon-vitest/vitest-plugin';
const dirname = typeof __dirname !== 'undefined' ? __dirname : path.dirname(fileURLToPath(import.meta.url));

// More info at: https://storybook.js.org/docs/next/writing-tests/integrations/vitest-addon
export default defineConfig({
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "src")
    }
  },
  test: {
    workspace: [{
      extends: "./vitest.config.ts",
      test: {
        environment: "happy-dom",
        include: ["src/test/**/*.test.ts", "src/test/**/*.test.tsx"],
        setupFiles: ["src/test/setup.ts"],
        globals: false,
        env: {
          TZ: "Asia/Kuala_Lumpur"
        }
      }
    }, {
      extends: "./vitest.config.ts",
      plugins: [
      // The plugin will run tests for the stories defined in your Storybook config
      // See options at: https://storybook.js.org/docs/next/writing-tests/integrations/vitest-addon#storybooktest
      storybookTest({
        configDir: path.join(dirname, '.storybook')
      })],
      test: {
        name: 'storybook',
        browser: {
          enabled: true,
          headless: true,
          provider: 'playwright',
          instances: [{
            browser: 'chromium'
          }]
        }
      }
    }]
  }
});