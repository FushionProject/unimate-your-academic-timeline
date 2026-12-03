import fs from "node:fs";
import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";

// Offline arithmetic only. No provider, database, billing or application changes.
export function evaluatePlan(input) {
  const { totalReplies, maximumScreenshotReplies, syllabusImports } = input.plan;
  for (const value of [totalReplies, maximumScreenshotReplies, syllabusImports])
    assert.ok(Number.isSafeInteger(value) && value >= 0, "Allowances must be nonnegative integers");
  assert.ok(
    maximumScreenshotReplies <= totalReplies,
    "Screenshots are part of the total allowance",
  );
  for (const value of [
    input.paymentPercent,
    input.billingPercent,
    input.paymentFixedUsd,
    input.contingencyFraction,
    ...input.pricesUsd,
  ])
    assert.ok(Number.isFinite(value) && value >= 0, "Invalid price or fee assumption");
  const strategies = [
    {
      name: "Current model for all calls",
      text: "gpt-5.4-mini",
      screenshot: "gpt-5.4-mini",
      syllabus: "gpt-5.4-mini",
    },
    {
      name: "Candidate: cheaper text only",
      text: "gpt-5.6-luna",
      screenshot: "gpt-5.4-mini",
      syllabus: "gpt-5.4-mini",
    },
    {
      name: "Candidate: cheaper chat and screenshots",
      text: "gpt-5.6-luna",
      screenshot: "gpt-5.6-luna",
      syllabus: "gpt-5.4-mini",
    },
  ];
  const rows = [];
  for (const scenario of input.scenarios) {
    for (const strategy of strategies) {
      const units = {};
      for (const feature of ["text", "screenshot", "syllabus"]) {
        const [prompt, completion] = scenario[feature];
        assert.ok([prompt, completion].every((n) => Number.isSafeInteger(n) && n >= 0));
        const rate = input.models[strategy[feature]];
        assert.ok(Object.values(rate).every((n) => Number.isFinite(n) && n >= 0));
        assert.ok(prompt <= 272000, "Recheck long-context pricing before using larger assumptions");
        units[feature] =
          (prompt * rate.inputPerMillionUsd * rate.inputChargeMultiplier +
            completion * rate.outputPerMillionUsd) /
          1e6;
      }
      const importCost = syllabusImports * units.syllabus;
      const allTextCost = totalReplies * units.text + importCost;
      const maximumScreensCost =
        maximumScreenshotReplies * units.screenshot +
        (totalReplies - maximumScreenshotReplies) * units.text +
        importCost;
      // For linear unit assumptions the maximum lies at one of these endpoints.
      // Do not assume screenshots always cost more than text.
      const rawAiCost = Math.max(allTextCost, maximumScreensCost);
      const aiWithContingency = rawAiCost * (1 + input.contingencyFraction);
      rows.push({
        scenario: scenario.name,
        strategy: strategy.name,
        unitCostsUsd: units,
        allTextCostUsd: allTextCost,
        maximumScreensCostUsd: maximumScreensCost,
        aiWithContingencyUsd: aiWithContingency,
        prices: input.pricesUsd.map((price) => {
          const fees =
            price * (input.paymentPercent + input.billingPercent) + input.paymentFixedUsd;
          return {
            priceUsd: price,
            feesUsd: fees,
            remainingBeforeOtherExpensesUsd: price - fees - aiWithContingency,
            maximumAiFor50PercentBeforeOtherExpensesUsd: price * 0.5 - fees,
          };
        }),
      });
    }
  }
  return {
    asOf: input.asOf,
    evidence: input.evidence,
    plan: input.plan,
    sources: input.sources,
    assumptions: input,
    results: rows,
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  assert.equal(process.argv.length, 2, "No arguments: this evaluator cannot run live AI");
  const assumptions = JSON.parse(
    fs.readFileSync(new URL("./fixtures/ai-plan-cost-assumptions.json", import.meta.url), "utf8"),
  );
  console.log(JSON.stringify(evaluatePlan(assumptions), null, 2));
}
