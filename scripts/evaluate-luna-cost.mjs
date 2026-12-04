// Synthetic paid evaluation, opt-in only. No app configuration or database writes.
import assert from "node:assert/strict";
import fs from "node:fs";
import { parseEnv } from "node:util";
import { pathToFileURL } from "node:url";
import { arithmeticImage, productionRequest } from "./companion-eval-fixtures.mjs";
import { AI_COMPLETIONS_URL } from "../src/lib/ai-provider.ts";
import { completionUsage } from "../src/lib/ai-usage-observation.ts";
import { detectHallucination } from "../src/lib/companion-grounding.ts";

export const MODEL = "gpt-6-luna";
export const RATES = { input: 0.1, cached: 0.01, write30m: 0.125, write12h: 0.25, output: 0.5 };
export const BUDGET_USD = 0.5;
// Requests are bounded synthetic prompts, <=4K output, and far below 272K input.
// Reserve $0.02 before each attempt, then replace it with metered usage.
export const REQUEST_RESERVE_USD = 0.02;
const MODEL_ENV = { OPENAI_TEXT_MODEL: MODEL, OPENAI_VISION_MODEL: MODEL };
const SOURCE =
  "Practice exercise: a square arrangement has 12 rows and 12 columns. Explain multiplication, area, and the distributive property. This is a synthetic practice lesson, not a graded assessment.";
const HISTORY = Array.from({ length: 10 }, (_, i) => ({
  role: i % 2 ? "assistant" : "user",
  content: (i % 2
    ? "We can break a product into smaller products, then add them. "
    : "I am reviewing multiplication and algebra; explain the connection. "
  )
    .repeat(100)
    .slice(0, 4000),
}));

export function usageCosts(input, output, cached = 0) {
  assert.ok(Number.isSafeInteger(input) && input >= 0 && input <= 922_000);
  assert.ok(Number.isSafeInteger(output) && output >= 0 && output <= 128_000);
  assert.ok(Number.isSafeInteger(cached) && cached >= 0 && cached <= input);
  const long = input > 272_000;
  const cost = (rate, cachedRate = rate) =>
    ((input - cached) * rate * (long ? 2 : 1) +
      cached * cachedRate * (long ? 2 : 1) +
      output * RATES.output * (long ? 1.5 : 1)) /
    1e6;
  return {
    standardWithReportedCacheUsd: cost(RATES.input, RATES.cached),
    // No savings credited: all input, including image/history/cached tokens,
    // is priced as a new cache write. These are forecasts, not an invoice.
    planningNoCacheSavingsUsd: cost(RATES.write30m),
    conservative12hWriteUsd: cost(RATES.write12h),
  };
}

export function cases() {
  const result = [];
  for (const group of ["compact", "current-long", "extended-2000", "extended-4000"]) {
    for (const kind of ["text", "screenshot"]) {
      const turns = group === "extended-4000" ? 1 : 2;
      for (let turn = 0; turn < turns; turn++) {
        result.push({
          id: `${group}-${kind}-${turn + 1}`,
          group,
          kind,
          turn,
          question:
            group === "compact"
              ? turn
                ? "Why does breaking it into 10 and 2 give the same answer?"
                : "Solve 12 times 12 and show the shortest useful working."
              : `Explain in detail, step-by-step, ${turn ? "with new examples connecting the previous explanation to algebra" : "how to solve the exercise, why the method works, and common misconceptions"}. ${group.startsWith("extended") ? "Give a thorough mini-lesson of at least 1800 words with many worked examples, an area model, practice problems, and explanations of every answer. Keep going through all sections." : "Give a thorough explanation with several worked examples and a short practice question."}`,
          text: SOURCE.repeat(group === "compact" ? 1 : 20).slice(0, 3500),
          image:
            kind === "screenshot"
              ? arithmeticImage(["12 × 12 = ?"], { width: 2560, height: 1440 })
              : undefined,
          // The heavy groups begin with saturated history; later turns append
          // actual generated answers, then the production normalizer bounds it.
          history: group === "compact" ? [] : HISTORY,
          outputOverride:
            group === "extended-2000" ? 2000 : group === "extended-4000" ? 4000 : undefined,
        });
      }
    }
  }
  for (const step of ["dates", "resources"])
    result.push({ id: `syllabus-${step}`, group: "syllabus", kind: "syllabus", step });
  return result;
}

export async function prepare(item, history = item.history) {
  if (item.kind === "syllabus") {
    // Synthetic upper-size import proxy. Not the deployed extraction handler.
    const syllabus = Array.from(
      { length: 1400 },
      (_, i) =>
        `Week ${(i % 15) + 1}: Read the course chapter, practice problems, and review notes. Resources: https://course.example.test/lesson-${i}.\n`,
    )
      .join("")
      .slice(0, item.step === "dates" ? 40_000 : 80_000);
    return {
      body: {
        model: MODEL,
        store: false,
        reasoning_effort: "none",
        max_completion_tokens: item.step === "dates" ? 4000 : 2000,
        messages: [
          {
            role: "system",
            content:
              "Extract only supplied information as valid JSON. Never invent dates or links.",
          },
          {
            role: "user",
            content: `Extract ${item.step === "dates" ? "dated course events with dates or null where missing" : "resource links with titles"} from this synthetic syllabus:\n${syllabus}`,
          },
        ],
      },
      productionOutputLimit: null,
    };
  }
  const prepared = await productionRequest({ ...item, history }, MODEL_ENV);
  const productionOutputLimit = prepared.body.max_completion_tokens;
  prepared.body.reasoning_effort = "none"; // Explicit candidate setting; no deployed change.
  if (item.outputOverride) prepared.body.max_completion_tokens = item.outputOverride;
  return { ...prepared, productionOutputLimit };
}

export function project(rows) {
  const result = [];
  const imports = rows.filter((r) => r.kind === "syllabus");
  // The import calls are synthetic size proxies (characters treated as tokens),
  // not measured production syllabus requests. Keep this estimate separate.
  const importAllowance =
    10 *
    (usageCosts(40_000, 4000).planningNoCacheSavingsUsd +
      usageCosts(80_000, 2000).planningNoCacheSavingsUsd);
  for (const group of ["compact", "current-long", "extended-2000", "extended-4000"]) {
    const text = rows.filter((r) => r.group === group && r.kind === "text" && r.costs);
    const screen = rows.filter((r) => r.group === group && r.kind === "screenshot" && r.costs);
    if (!text.length || !screen.length) continue;
    const avg = (rs) => rs.reduce((s, r) => s + r.costs.planningNoCacheSavingsUsd, 0) / rs.length;
    const raw = 1000 * avg(text) + 1000 * avg(screen) + importAllowance;
    const conservativeFullOutput = (rs) =>
      Math.max(
        ...rs.map(
          (r) => usageCosts(r.usage.inputTokens, r.maxOutputTokens).planningNoCacheSavingsUsd,
        ),
      );
    const capStress =
      1000 * conservativeFullOutput(text) + 1000 * conservativeFullOutput(screen) + importAllowance;
    result.push({
      group,
      sampledTextCalls: text.length,
      sampledScreenshotCalls: screen.length,
      completedWithoutTruncation: [...text, ...screen].filter(
        (r) => r.usage.finishReason === "stop",
      ).length,
      replyAllowance: { total: 2000, screenshotWithinTotal: 1000 },
      projectedAiWith20PercentBufferUsd: raw * 1.2,
      fullOutputEveryReplyWith20PercentBufferUsd: capStress * 1.2,
      remainingAt1499AfterAssumedFeesAndProjectedAiUsd: 14.99 - (14.99 * 0.036 + 0.3) - raw * 1.2,
      importAllowanceUsd: importAllowance,
      caution:
        "Small synthetic sample extrapolation, not a guaranteed monthly ceiling or measured profit. Includes both successful and truncated paid attempts; retries beyond the 20% allowance are extra.",
    });
  }
  return { scenarios: result, measuredImportProxyCalls: imports.length };
}

export async function run({ live = false, outputPath } = {}) {
  const items = cases();
  assert.equal(items.length, 16);
  const initial = await Promise.all(items.map((item) => prepare(item)));
  for (const p of initial) {
    assert.equal(p.body.model, MODEL);
    assert.equal(p.body.reasoning_effort, "none");
    assert.ok(p.body.max_completion_tokens <= 4000);
    assert.ok(JSON.stringify(p.body).length < 250_000);
  }
  if (!live)
    return {
      offlineChecksPassed: true,
      plannedCalls: items.length,
      credentialsRead: false,
      networkRequests: 0,
      budgetUsd: BUDGET_USD,
      reservationPerRequestUsd: REQUEST_RESERVE_USD,
    };
  assert.equal(process.env.UNIMATE_LIVE_AI_EVAL, "approved", "Live calls require explicit opt-in.");
  assert.ok(outputPath, "Save the private evaluation record before starting.");
  const env = {
    ...parseEnv(fs.readFileSync(new URL("../.env.local", import.meta.url), "utf8")),
    ...process.env,
  };
  assert.ok(env.OPENAI_API_KEY?.trim(), "Missing configured OpenAI key.");
  const output = fs.openSync(outputPath, "wx", 0o600); // Never overwrite a previous run.
  const result = {
    model: MODEL,
    createdAt: new Date().toISOString(),
    pricingSource: "https://developers.openai.com/api/docs/models/gpt-6-luna",
    rates: RATES,
    budgetUsd: BUDGET_USD,
    rows: [],
    stopped: false,
    billedUsageUpperEstimateUsd: 0,
  };
  const persist = () => {
    fs.ftruncateSync(output, 0);
    fs.writeSync(output, JSON.stringify(result, null, 2), 0, "utf8");
    fs.fsyncSync(output);
  };
  const sessions = new Map();
  try {
    for (const item of items) {
      if (result.billedUsageUpperEstimateUsd + REQUEST_RESERVE_USD > BUDGET_USD) {
        result.stopped = true;
        result.stopReason = "conservative_budget_reservation";
        break;
      }
      const key = `${item.group}-${item.kind}`;
      const history = sessions.get(key) ?? item.history;
      const { body, productionOutputLimit, provenance } = await prepare(item, history);
      const row = {
        id: item.id,
        group: item.group,
        kind: item.kind,
        maxOutputTokens: body.max_completion_tokens,
        productionOutputLimit,
        historyCharacters: history?.reduce((s, m) => s + m.content.length, 0) ?? 0,
        status: "attempt_started_billing_unknown",
      };
      result.rows.push(row);
      // Persist an unknown-charge reservation before transmission; a killed run
      // must never masquerade as a free retry. A new run requires deliberate opt-in.
      result.outstandingReservationUsd = REQUEST_RESERVE_USD;
      persist();
      const started = Date.now();
      try {
        const response = await fetch(AI_COMPLETIONS_URL, {
          method: "POST",
          redirect: "error",
          signal: AbortSignal.timeout(120_000),
          headers: {
            Authorization: `Bearer ${env.OPENAI_API_KEY}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify(body),
        });
        row.httpStatus = response.status;
        row.requestId = response.headers.get("x-request-id");
        if (!response.ok) {
          row.status = "provider_rejected";
          result.stopped = true;
          break;
        }
        const payload = await response.json();
        row.elapsedMs = Date.now() - started;
        row.usage = completionUsage(payload);
        assert.ok(
          row.usage.usageAvailable && row.usage.actualModel?.startsWith(MODEL),
          "Missing usage or unexpected model.",
        );
        row.costs = usageCosts(
          row.usage.inputTokens,
          row.usage.outputTokens,
          row.usage.cachedInputTokens ?? 0,
        );
        result.billedUsageUpperEstimateUsd += row.costs.conservative12hWriteUsd;
        result.outstandingReservationUsd = 0;
        row.answer = payload.choices?.[0]?.message?.content ?? ""; // Synthetic coursework only; never stdout.
        row.status =
          row.usage.finishReason === "stop" && row.answer ? "complete" : "incomplete_paid_attempt";
        if (provenance)
          row.groundingGuard = detectHallucination(row.answer, provenance, item.question);
        if (history)
          sessions.set(key, [
            ...history,
            { role: "user", content: item.question },
            { role: "assistant", content: row.answer },
          ]);
        console.log(
          JSON.stringify({
            id: row.id,
            inputTokens: row.usage.inputTokens,
            outputTokens: row.usage.outputTokens,
            finishReason: row.usage.finishReason,
            planningUsd: row.costs.planningNoCacheSavingsUsd,
            elapsedMs: row.elapsedMs,
          }),
        );
      } catch {
        row.status = "transport_or_response_error_billing_unknown";
        result.stopped = true;
        break;
      } finally {
        persist();
      }
    }
    result.projection = project(result.rows);
    result.exclusions = [
      "Paid search/tools",
      "free users",
      "hosting/storage",
      "support/taxes/refunds/acquisition",
      "real-user quality and retention",
      "retry overhead beyond 20%",
    ];
    result.syntheticOnly = true;
    result.noDatabaseOrDeploymentChanges = true;
    persist();
    return {
      ...result,
      rows: result.rows.map(({ answer, groundingGuard, ...safe }) => ({
        ...safe,
        guardFlagged: groundingGuard?.flagged,
      })),
    };
  } finally {
    fs.closeSync(output);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2);
  assert.ok(
    args.length === 0 || (args.length === 2 && args[0] === "--live"),
    "Use no arguments for offline checks, or --live <new-private-output.json>.",
  );
  console.log(
    JSON.stringify(await run({ live: args[0] === "--live", outputPath: args[1] }), null, 2),
  );
}
