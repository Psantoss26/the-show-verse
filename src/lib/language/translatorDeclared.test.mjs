import assert from "node:assert/strict";
import test from "node:test";
import { ESLint } from "eslint";

// Una `t` o `tr` sin declarar pasa el build y rompe la página al pintarse.
test("todo componente que traduce tiene declarada su función de traducir", async () => {
  const eslint = new ESLint({ overrideConfig: { rules: { "no-undef": "error" } }, ruleFilter: ({ ruleId }) => ruleId === "no-undef" });
  const results = await eslint.lintFiles(["src/**/*.{js,jsx}"]);
  assert.ok(results.length > 100);
  const missing = results.flatMap(({ filePath, messages }) => messages
    .filter(({ message }) => /^'(t|tr)' is not defined/.test(message))
    .map(({ line }) => `${filePath}:${line}`));
  assert.deepEqual(missing, []);
});
