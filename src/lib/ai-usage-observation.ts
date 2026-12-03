/** Server-only cost-test observations. Never record coursework, images or credentials. */
export type AiUsageContext = {
  actionId?: string;
  feature: "text" | "screenshot" | "syllabus";
  step:
    | "ask"
    | "related_concepts"
    | "dashboard"
    | "companion"
    | "syllabus_dates"
    | "syllabus_resources"
    | "study_map";
};

type CompletionBody = { model: string; max_completion_tokens: number; messages: unknown[] };
type RecordValue = Record<string, unknown>;
const record = (value: unknown): RecordValue =>
  value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as RecordValue)
    : {};
const count = (value: unknown): number | null =>
  typeof value === "number" && Number.isSafeInteger(value) && value >= 0 ? value : null;
const identifier = (value: unknown): string | null =>
  typeof value === "string" && /^[a-zA-Z0-9._:-]{1,160}$/.test(value) ? value : null;

export function completionUsage(payload: unknown) {
  const data = record(payload);
  const usage = record(data.usage);
  const input = count(usage.prompt_tokens);
  const output = count(usage.completion_tokens);
  const cached = count(record(usage.prompt_tokens_details).cached_tokens);
  const reasoning = count(record(usage.completion_tokens_details).reasoning_tokens);
  const first = Array.isArray(data.choices) ? record(data.choices[0]) : {};
  return {
    actualModel: identifier(data.model),
    completionId: identifier(data.id),
    inputTokens: input,
    outputTokens: output,
    // Cached input and reasoning output are subsets, never additional tokens.
    cachedInputTokens: cached !== null && input !== null && cached <= input ? cached : null,
    reasoningOutputTokens:
      reasoning !== null && output !== null && reasoning <= output ? reasoning : null,
    finishReason: ["stop", "length", "content_filter", "tool_calls", "function_call"].includes(
      String(first.finish_reason),
    )
      ? (first.finish_reason as string)
      : null,
    usageAvailable: input !== null && output !== null,
  };
}

/** Observe one bounded transport attempt. Never retry or change its result. */
export async function observeAiAttempt(
  options: { body: CompletionBody; context?: AiUsageContext; enabled: boolean },
  operation: () => Promise<Response>,
  emit: (event: RecordValue) => void = (event) => console.info(JSON.stringify(event)),
): Promise<Response> {
  if (!options.enabled) return operation();
  const started = Date.now();
  const base = {
    event: "unimate_ai_attempt",
    schemaVersion: 1,
    attemptId: crypto.randomUUID(),
    actionId: identifier(options.context?.actionId),
    feature: options.context?.feature ?? null,
    step: options.context?.step ?? null,
    requestedModel: identifier(options.body.model),
    maxOutputTokens: options.body.max_completion_tokens,
    imageCount: options.body.messages.reduce<number>((total, message) => {
      const content = record(message).content;
      return (
        total +
        (Array.isArray(content)
          ? content.filter((part) => record(part).type === "image_url").length
          : 0)
      );
    }, 0),
    startedAt: new Date(started).toISOString(),
  };
  const safeEmit = (event: RecordValue) => {
    try {
      emit(event);
    } catch {
      /* A logging failure must never trigger another paid call. */
    }
  };
  let response: Response;
  try {
    response = await operation();
  } catch (error) {
    safeEmit({
      ...base,
      status: "transport_error",
      latencyMs: Date.now() - started,
      ...completionUsage(null),
      providerRequestId: null,
      httpStatus: null,
      // Timeouts/cancellations can still incur charges; unknown is not zero.
      billingStatus: "unknown",
    });
    throw error;
  }
  let payload: unknown = null;
  try {
    payload = await response.clone().json();
  } catch {
    /* Keep missing usage unknown. */
  }
  safeEmit({
    ...base,
    status: response.ok ? "http_success" : "http_error",
    latencyMs: Date.now() - started,
    httpStatus: response.status,
    providerRequestId: identifier(response.headers.get("x-request-id")),
    ...completionUsage(payload),
    billingStatus: "unreconciled",
  });
  return response;
}
