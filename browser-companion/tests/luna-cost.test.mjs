import assert from "node:assert/strict";
import {
  cases,
  prepare,
  usageCosts,
  project,
  run,
  REQUEST_RESERVE_USD,
  BUDGET_USD,
} from "../../scripts/evaluate-luna-cost.mjs";

assert.equal(usageCosts(1000, 1000).planningNoCacheSavingsUsd, 0.000625);
assert.equal(usageCosts(1000, 1000, 1000).planningNoCacheSavingsUsd, 0.000625);
assert.equal(usageCosts(1000, 1000, 1000).standardWithReportedCacheUsd, 0.00051);
assert.equal(usageCosts(272000, 1000).planningNoCacheSavingsUsd, 0.0345);
assert.equal(usageCosts(272001, 1000).planningNoCacheSavingsUsd, 0.06875025);
for (const invalid of [
  [-1, 1],
  [1000, NaN],
  [1000, 1, 1001],
  [922001, 1],
])
  assert.throws(() => usageCosts(...invalid));
assert.ok(REQUEST_RESERVE_USD < BUDGET_USD);
assert.ok(24 * REQUEST_RESERVE_USD <= BUDGET_USD);
assert.ok(26 * REQUEST_RESERVE_USD > BUDGET_USD);
const items = cases();
const long = items.find((c) => c.id === "extended-4000-screenshot-1");
const p = await prepare(long);
assert.equal(p.productionOutputLimit, 800);
assert.equal(p.body.max_completion_tokens, 4000);
assert.equal(p.body.reasoning_effort, "none");
const imageParts = p.body.messages
  .flatMap((m) => (Array.isArray(m.content) ? m.content : []))
  .filter((c) => c.type === "image_url");
assert.equal(imageParts.length, 1);
assert.equal(imageParts[0].image_url.detail, undefined, "Preserve production image detail default");
assert.ok(p.body.messages.slice(1, -1).reduce((sum, m) => sum + m.content.length, 0) <= 12000);
const row = (kind) => ({
  group: "compact",
  kind,
  maxOutputTokens: 320,
  usage: { inputTokens: 1000, outputTokens: 100, finishReason: "stop" },
  costs: usageCosts(1000, 100),
});
const forecast = project([row("text"), row("screenshot")]).scenarios[0];
assert.equal(forecast.replyAllowance.total, 2000);
assert.equal(forecast.replyAllowance.screenshotWithinTotal, 1000);
assert.equal(forecast.importAllowanceUsd, 0.18);
assert.ok(Math.abs(forecast.projectedAiWith20PercentBufferUsd - 0.636) < 1e-9);
assert.equal((await run()).credentialsRead, false);
console.log(
  "Luna cost checks passed: shared allowance, long output, production history bounds, cache accounting, long-context tier, and offline preflight.",
);
