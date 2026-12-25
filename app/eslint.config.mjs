import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    ".next-app/**",
    "android/**",
    "ios/**",
    "build/**",
    "next-env.d.ts",
    // copied third-party worker (pdf.js), not our code
    "public/**",
  ]),
]);

export default eslintConfig;
