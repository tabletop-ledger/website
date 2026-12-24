import js from "@eslint/js";
import { defineConfig, globalIgnores } from "eslint/config";
import globals from "globals";
import tseslint from "typescript-eslint";

export default defineConfig(
  globalIgnores([
    "**/dist/",
    "**/.catalog-test-dist/",
    "**/node_modules/",
    "**/vendor/",
    "**/.vercel/",
    "**/.spectral/",
    "**/coverage/",
    "**/playwright-report/",
    "**/test-results/",
    "**/generated/",
    "**/*.generated.*",
    "**/*.min.js",
  ]),
  {
    files: ["**/*.{js,mjs,ts}"],
    extends: [js.configs.recommended],
  },
  {
    files: ["**/*.mjs"],
    languageOptions: { globals: globals.nodeBuiltin },
  },
  {
    files: ["src/**/*.{js,mjs}", "tests/browser.mjs"],
    languageOptions: { globals: globals.browser },
  },
  {
    files: ["**/*.ts"],
    extends: [tseslint.configs.recommended],
  },
);
