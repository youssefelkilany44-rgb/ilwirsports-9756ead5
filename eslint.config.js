import js from "@eslint/js";
import eslintPluginPrettier from "eslint-plugin-prettier/recommended";
import globals from "globals";
import reactHooks from "eslint-plugin-react-hooks";
import reactRefresh from "eslint-plugin-react-refresh";
import tseslint from "typescript-eslint";

export default tseslint.config(
  { ignores: ["dist", ".output", ".vinxi"] },
  {
    extends: [js.configs.recommended, ...tseslint.configs.recommended],
    files: ["**/*.{ts,tsx}"],
    languageOptions: {
      ecmaVersion: 2020,
      globals: globals.browser,
    },
    plugins: {
      "react-hooks": reactHooks,
      "react-refresh": reactRefresh,
    },
    rules: {
      ...reactHooks.configs.recommended.rules,
      "no-restricted-imports": [
        "error",
        {
          paths: [
            {
              name: "server-only",
              message:
                "TanStack Start does not use the Next.js `server-only` package. Rename the module to `*.server.ts` or mark it with `@tanstack/react-start/server-only`.",
            },
          ],
        },
      ],
      "react-refresh/only-export-components": ["warn", { allowConstantExport: true }],
      "@typescript-eslint/no-unused-vars": "off",
      // Funnel all error logging through the centralized reporter.
      // Whitelisted files (the reporters themselves + test files) get an
      // override below that disables this rule.
      "no-restricted-syntax": [
        "warn",
        {
          selector:
            "CallExpression[callee.object.name='console'][callee.property.name='error']",
          message:
            "Use reportClientError() (src/lib/error-reporter.ts) or reportServerError() (src/lib/error-reporter.server.ts) instead of console.error.",
        },
        {
          selector:
            "CallExpression[callee.object.name='console'][callee.property.name='log']",
          message:
            "Bare console.log is banned in production code. Remove it, or move the script under scripts/ / *.dev.* where it is allowed.",
        },
      ],
    },
  },
  // Whitelist: the reporters and tests may use console.error/log freely.
  {
    files: [
      "src/lib/error-reporter.ts",
      "src/lib/error-reporter.server.ts",
      "src/test/**/*.test.ts",
      "src/test/**/*.test.tsx",
      "scripts/**/*.{ts,js,mjs}",
      "**/*.dev.{ts,tsx,js}",
    ],
    rules: {
      "no-restricted-syntax": "off",
    },
  },
  eslintPluginPrettier,
);
