import assert from "node:assert/strict";
import fs from "node:fs";
import { evaluatePlan } from "../../scripts/evaluate-ai-plan-cost.mjs";
const assumptions = JSON.parse(
  fs.readFileSync(
    new URL("../../scripts/fixtures/ai-plan-cost-assumptions.json", import.meta.url),
    "utf8",
  ),
);
const report = evaluatePlan(assumptions);
assert.equal(report.results.length, 9);
assert.equal(report.plan.totalReplies, 2000);
const compact = report.results.find(
  (r) => r.scenario === "Compact" && r.strategy === "Current model for all calls",
);
assert.ok(Math.abs(compact.aiWithContingencyUsd - 6.606) < 1e-10);
assert.ok(Math.abs(compact.prices[0].remainingBeforeOtherExpensesUsd - 5.61636) < 1e-10);
// Test the business rule: image replies replace text replies, not add to them.
const zeroScreens = structuredClone(assumptions);
zeroScreens.plan.maximumScreenshotReplies = 0;
for (const row of evaluatePlan(zeroScreens).results)
  assert.equal(row.maximumScreensCostUsd, row.allTextCostUsd);
const cheapScreens = structuredClone(assumptions);
for (const row of cheapScreens.scenarios) row.screenshot = [1, 1];
for (const row of evaluatePlan(cheapScreens).results)
  assert.ok(
    Math.abs(row.aiWithContingencyUsd - row.allTextCostUsd * 1.2) < 1e-10,
    "All-text can be the expensive allowed mix",
  );
const invalid = structuredClone(assumptions);
invalid.plan.maximumScreenshotReplies = invalid.plan.totalReplies + 1;
assert.throws(() => evaluatePlan(invalid), /part of the total/);
const lessImports = structuredClone(assumptions);
lessImports.plan.syllabusImports = 0;
assert.ok(evaluatePlan(lessImports).results[0].aiWithContingencyUsd < compact.aiWithContingencyUsd);
console.log(
  "PASS shared allowance, expensive mix, separate imports, and independently checked pricing arithmetic (offline)",
);
