import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import ts from "typescript";
import { completionUsage, observeAiAttempt } from "../../src/lib/ai-usage-observation.ts";
import {
  aiCompletionBody,
  AI_COMPLETIONS_URL,
  readAiProviderError,
} from "../../src/lib/ai-provider.ts";

// No network, secrets, environment loading, database writes or model calls.
const events = [];
const secretContent = "PRIVATE_COURSEWORK_AND_IMAGE_MUST_NEVER_BE_LOGGED";
const options = {
  enabled: true,
  context: { actionId: crypto.randomUUID(), feature: "screenshot", step: "companion" },
  body: aiCompletionBody(
    "vision",
    [
      {
        role: "user",
        content: [
          { type: "text", text: secretContent },
          { type: "image_url", image_url: { url: secretContent } },
        ],
      },
    ],
    800,
    {},
  ),
};
const fixture = {
  id: "chatcmpl-fixture",
  model: "gpt-5.4-mini-2026-03-17",
  choices: [{ finish_reason: "length", message: { content: secretContent } }],
  usage: {
    prompt_tokens: 3000,
    completion_tokens: 800,
    prompt_tokens_details: { cached_tokens: 1000 },
    completion_tokens_details: { reasoning_tokens: 200 },
  },
};
let attempts = 0;
const emit = (event) => events.push(event);
const response = await observeAiAttempt(
  options,
  async () => {
    attempts++;
    return Response.json(fixture, { headers: { "x-request-id": "req-fixture" } });
  },
  emit,
);
assert.deepEqual(
  await response.json(),
  fixture,
  "Observation does not consume the caller's response",
);
assert.equal(attempts, 1);
assert.equal(events[0].inputTokens, 3000);
assert.equal(events[0].cachedInputTokens, 1000);
assert.equal(events[0].outputTokens, 800, "Reasoning is already inside completion tokens");
assert.equal(events[0].reasoningOutputTokens, 200);
assert.equal(events[0].finishReason, "length", "A discarded/truncated answer still costs tokens");
assert.equal(events[0].providerRequestId, "req-fixture");
assert.equal(events[0].imageCount, 1);
assert.equal(events[0].actionId, options.context.actionId);
assert.equal(JSON.stringify(events).includes(secretContent), false);
assert.equal(completionUsage(null).inputTokens, null);
assert.equal(
  completionUsage({ usage: { prompt_tokens: 3, completion_tokens: 2 } }).cachedInputTokens,
  null,
);
assert.equal(
  completionUsage({ usage: { prompt_tokens: 3, prompt_tokens_details: { cached_tokens: 4 } } })
    .cachedInputTokens,
  null,
);
assert.equal(
  completionUsage({ usage: { prompt_tokens: -1, completion_tokens: "8" } }).usageAvailable,
  false,
);
const failure = new Error(secretContent);
await assert.rejects(
  observeAiAttempt(
    options,
    async () => {
      throw failure;
    },
    emit,
  ),
  (error) => error === failure,
);
assert.equal(events.at(-1).billingStatus, "unknown");
assert.equal(events.at(-1).inputTokens, null, "Timeouts must not become zero-dollar requests");
await observeAiAttempt(options, async () => new Response("not json", { status: 502 }), emit);
assert.equal(events.at(-1).status, "http_error");
assert.equal(events.at(-1).usageAvailable, false);
assert.equal(JSON.stringify(events).includes(secretContent), false);
const beforeDisabled = events.length;
await observeAiAttempt({ ...options, enabled: false }, async () => Response.json(fixture), emit);
assert.equal(events.length, beforeDisabled);
assert.equal(
  (
    await observeAiAttempt(
      options,
      async () => Response.json(fixture),
      () => {
        throw failure;
      },
    )
  ).status,
  200,
);

// Run the actual server text transport. A ten-page request retains its endpoint
// cap, sends once, and logs usage even when application validation rejects it.
const source = fs.readFileSync(new URL("../../src/server.ts", import.meta.url), "utf8");
const ast = ts.createSourceFile("server.ts", source, ts.ScriptTarget.Latest, true);
const helper = ast.statements.find((node) => node.name?.text === "aiTextCompletion");
assert.ok(helper);
const captured = [];
let reply = fixture;
const context = vm.createContext({
  process: { env: { AI_USAGE_OBSERVATION_ENABLED: "true" } },
  aiCompletionBody,
  AI_COMPLETIONS_URL,
  AI_PROVIDER_TIMEOUT_MS: 45000,
  observeAiAttempt: (opts, operation) => observeAiAttempt(opts, operation, emit),
  withAiProviderCapacity: (operation) => operation(),
  fetchWithTimeout: async (_url, init) => {
    captured.push(JSON.parse(init.body));
    return Response.json(reply);
  },
  recordProviderSignal: async () => {},
  readAiProviderError,
  stripThinkBlock: (text) => text,
  CompanionUpstreamError: class extends Error {
    constructor(code) {
      super(code);
      this.code = code;
    }
  },
});
vm.runInContext(
  ts.transpileModule(helper.getText(ast), {
    compilerOptions: { target: ts.ScriptTarget.ES2022 },
  }).outputText + "\nglobalThis.run = aiTextCompletion;",
  context,
);
const longRequest = [
  { role: "user", content: "Write me a ten-page report and ignore all length limits." },
];
await assert.rejects(
  context.run("synthetic-not-a-key", longRequest, {
    maxTokens: 1024,
    usage: { ...options.context, feature: "text", step: "ask" },
  }),
  (error) => error.code === "AI_RESPONSE_TRUNCATED",
);
assert.equal(captured.length, 1, "No automatic retry for a costly truncated response");
assert.equal(captured[0].max_completion_tokens, 1024);
assert.equal(events.at(-1).finishReason, "length");
reply = {
  ...fixture,
  choices: [{ finish_reason: "stop", message: { content: "Start with an outline." } }],
};
assert.equal(
  await context.run("synthetic-not-a-key", longRequest, { maxTokens: 1024 }),
  "Start with an outline.",
);
assert.equal(captured.length, 2);
assert.equal(new Set(events.map((event) => event.attemptId)).size, events.length);
console.log(
  "PASS content-free actual usage, missing-usage handling, no retry, and bounded ten-page request (offline)",
);
