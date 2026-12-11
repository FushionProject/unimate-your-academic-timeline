# UniMate AI Usage Limits

## Backend model switch — December 10, 2026

The server's default text and screenshot model is now `gpt-6-luna`. Provider
requests set `reasoning_effort: none` for Luna and preserve it for GPT-5.4 mini
if that model is explicitly selected. `OPENAI_TEXT_MODEL` and
`OPENAI_VISION_MODEL` overrides still take precedence; verify hosted Preview
values before treating a deployment as switched. This does not change the
$9.99 configured price or existing request allowances.

## 2,000-reply evaluation — December 3, 2026

**Decision: retain 2,000 replies as a candidate allowance, not a sellable promise.**
The proposed shared allowance includes at most 1,000 screenshot replies. It does
not add 2,000 text replies on top of 1,000 screenshots. This evaluation retains
10 syllabus imports from the proposed plan, rather than silently doubling those.
It changes no product limits, checkout prices, deployed model, or public access.

Run `node scripts/evaluate-ai-plan-cost.mjs` for the reproducible JSON report.
Its assumptions and source URLs live in `scripts/fixtures/ai-plan-cost-assumptions.json`.
Run `node browser-companion/tests/ai-plan-cost.test.mjs` for offline checks of the
shared-pool arithmetic, all-text maximum, imports and an independent expected total.
The evaluator has no network or credential access.

The original GPT-5.4 mini comparison, before the Luna switch, estimated these
full-use scenarios:

| Assumed request pattern | AI including 20% contingency | Left at $12.99 after AI/payment fees | Left at $19.99 after AI/payment fees |
| --- | ---: | ---: | ---: |
| Compact | $6.61 | $5.62 | $12.36 |
| Longer explanations | $15.51 | -$3.28 | $3.46 |
| Heavy context and long answers | $26.45 | -$14.22 | -$7.48 |

These are scenarios, not measured bills, average students, expected outcomes or
hard upper bounds. For each case the evaluator considers all 2,000 replies as
text and the 1,000-text/1,000-screenshot mix, and uses the more expensive allowed
mix. Input tokens include the whole prompt/history and image; output is total
billed output. No cache-read savings are assumed. Scenario input/output pairs:

| Scenario | Text | Screenshot | Syllabus |
| --- | --- | --- | --- |
| Compact | 1,200 / 250 | 2,500 / 320 | 10,000 / 2,000 |
| Longer explanations | 3,500 / 600 | 5,000 / 800 | 15,000 / 3,000 |
| Heavy context and long answers | 8,000 / 1,024 | 10,000 / 800 | 20,000 / 4,000 |

The 20% contingency is a planning assumption, not a measured failure rate or
protection against every failure pattern. Search, related concepts, larger
study-map requests, other operating costs and free-user costs are excluded.
The remainder is **not net profit**. The existing character limits permit costs
outside these cases. Payment assumptions are standard US domestic card charges
(2.9% + $0.30) and pay-as-you-go Billing (0.7%), not confirmed account terms.

### GPT-5.6 Luna historical comparison — December 3

The current official GPT-5.6 Luna page lists $0.20/million input tokens and
$1.20/million output tokens, compared with mini's $0.75/$4.50. Luna access and
tutoring quality have not been verified for UniMate. The older 5.4 nano model is
marked deprecated and is not the candidate used here.

Using Luna for both chat and screenshots, keeping mini for syllabus extraction,
and holding the same assumed billable token counts gives $2.13 / $4.86 / $8.42
for the three scenarios including contingency. The comparison conservatively
charges all Luna input at 1.25 times its uncached rate to allow for documented
cache-write pricing. It assumes inputs below the 272K threshold. Different image
sizing, reasoning behavior, retries or routing would change these results.
Routing only text to Luna still costs $4.90 / $11.03 / $17.59: screenshot costs
matter too. These savings are hypothetical, not implemented or measured.

Before choosing this model, evaluate real answer usefulness, arithmetic, source
grounding, legibility of dense screenshots, explicit image-detail behavior and
explicit reasoning/output limits. At the time of this comparison, the provider
helper selected `reasoning_effort: none` only for mini. The December 10 switch
sets it for Luna as well. Do not discard useful context just to hit a financial
target. The per-request token budget and large-tool treatment must be defined
before promising a complete monthly allowance.

### Pricing gate

For an illustrative 50% remainder after AI and payment fees, the maximum AI cost
is $5.73 at $12.99 or $8.98 at $19.99. Other variable expenses lower those budgets;
these are not required profit margins. A modest $1 per-member operating reserve
would lower them to $4.73 and $7.98. It is a placeholder, not measured overhead.

Next evidence needed: a bounded comparison on fictional assignments with the
existing tutor and the cheaper candidate, actual input/output/cache/reasoning
usage, quality review, all extra calls counted, and provider-bill reconciliation.
Obtain a specific paid-test budget before running it. A short test is a first
measurement, not proof of a month of renewals or a hard worst-case cost bound.
Both proposed prices and allowances remain provisional; no paid AI calls were
made during this offline evaluation.

## Affordability audit — December 2, 2026

The configured price and allowances below have **not** been proven profitable.
The current review keeps both $9.99 and the proposed $12.99 price open; no price,
allowance, public access, payment-mode or hosted configuration changed in this audit.

Server-enforced generation limits in the reviewed code:

| Request | Maximum output tokens per provider call |
| --- | ---: |
| Ask UniMate | 1,024 |
| Companion, screenshot or text | 320 normally; 800 for detail requests |
| Dashboard chat / other dashboard assistance | 512 / 300 |
| Syllabus dates | 4,000 |
| Syllabus resources / study map | 2,000 |
| Optional Ask related concepts | 120 additional |

All calls use the shared 4,000-token hard upper bound. A request for a ten-page
report does not raise these limits. History is at most ten messages, 4,000
characters each and 12,000 characters combined. Questions are limited to 4,000
characters; dashboard context to 30,000; syllabus input to 80,000 (date extraction
uses a 40,000-character context); study-map items to 60,000 serialized characters.
These character limits are **not** exact input-token or dollar bounds. Screenshot
byte size likewise does not determine image-token cost.

Cost findings:

- The existing durable ledger estimates tokens from character counts; it does not
  establish provider-billed usage or enforce a per-account dollar ceiling.
- In the December 2 audit, both text and vision defaulted to `gpt-5.4-mini`; the
  December 10 backend change makes Luna the local default. Deployment overrides
  must still be checked before calling a hosted preview switched.
- Ask may call SerpAPI for search and may make a second AI call for related
  concepts when enabled. Include both in economics; search fees are not OpenAI tokens.
- The shared text allowance includes study-map generation, which has a larger
  input/output budget than ordinary chat. Do not price all 750 responses as short chats.
- Date and resource extraction each reserve the syllabus bucket. A workflow
  invoking both needs both costs and both reservations counted; one import must
  not silently be assumed to mean one provider call.
- Truncation, grounding rejection, transport failure and cancellation can cost
  money even when no useful answer arrives. There are no blind server retries in
  these generation helpers; subsequent client attempts still need counting.
- The 25/day screenshot limit prevents a 39-screenshot sitting on an ordinary
  Pro account. This audit does not change it or bypass access controls.

### Preparing an actual cost test

`AI_USAGE_OBSERVATION_ENABLED=true` enables server-only JSON log events named
`unimate_ai_attempt`. It defaults to false and is not enabled on a deployment by
this change. Each bounded OpenAI transport attempt records its unique attempt ID,
server-generated reservation/action ID, feature and step, requested/returned
model, provider request/completion IDs, input/output/cache/reasoning token counts,
image count, output cap, elapsed time, HTTP status and finish reason. Main Ask and
optional concept calls share an action ID. Separate client resubmissions receive
new reservation IDs; the test runner must group those under its own action label.

The observer runs before application response validation, so a truncated answer
is included. No prompts, image data, answers, account identifiers or credentials
are logged. Missing/invalid usage stays `null`, never zero. Reasoning tokens are
already part of output usage; cached tokens are part of input usage. Logging
failure never retries generation. Timeout billing remains unknown until reconciled.

This is test instrumentation, **not** a durable dollar ledger, a guaranteed log
delivery mechanism, or a spending cutoff. Archive the private test logs promptly
under the host's retention policy and reconcile with provider usage. A terminated
server may lose a log event. Use verified rates for the actual returned model;
if cached usage is missing, don't invent a cache discount. Do not publish a
complete cost total while attempts are missing or their usage is unresolved.

Offline checks: `npm run capacity:test` includes real server request assembly for
a ten-page request with mocked provider responses, capped output, no automatic
retry, usage retained for truncation, and privacy/missing-usage checks. These
checks make no paid calls and do not establish answer quality or profitability.
The existing `npm run companion:eval:check` also assembles production requests
offline without reading credentials. Real measured testing still needs an
approved dollar budget and a verified model, bounded workload and stop rule.

Provider usage field reference:
[Chat completions](https://developers.openai.com/api/reference/resources/chat/subresources/completions/methods/create).

## Launch defaults

The product allowance is stricter than the infrastructure limits below: Free has two lifetime AI syllabus parses and no Ask or Companion; Pro has 750 text requests/month shared across AI text features, 30 syllabus parses/month, and 300 screenshots/month with a 25/day cap. Calendar resets use UTC. These are reserved attempts: a request that reaches the provider can consume allowance even if that provider fails. A capacity/circuit denial happens before product allowance is consumed.

These are safety defaults, not promises to customers. Do not describe any tier as unlimited.

| Surface                                       | Tier | Daily | Monthly |
| --------------------------------------------- | ---: | ----: | ------: |
| Ask UniMate (including syllabus/study-map AI) | Free |    20 |     300 |
| Ask UniMate (including syllabus/study-map AI) |  Pro |   100 |   2,000 |
| Browser Companion                             | Free |     0 |       0 |
| Browser Companion                             |  Pro |   100 |   2,000 |

The existing Companion entitlement gate still requires Pro. Free Companion settings are deliberately present so a future policy change does not require an accounting redesign; they do not grant access.

`-1` means an enforcement dimension is disabled. `0` means no requests are allowed. Positive values are enforced atomically. Admin overrides set only the per-account daily/monthly values to `-1`; they still count toward the global ceiling and remain in usage reporting.

## Configuration

- `AI_DURABLE_QUOTAS_ENABLED`: must remain `false` until the migration and grants are verified; set `true` to fail closed through durable accounting.
- `AI_SYSTEM_MODE`: `normal`, `degraded`, or `off`. Degraded mode disables screen analysis, web search, and optional related-concept generation. Off mode disables only AI API routes.
- `AI_GLOBAL_DAILY_REQUEST_LIMIT`: default `1000` AI request admissions across all accounts for the initial cohort. Increase only after measured cost and capacity review; this is a request ceiling, not a dollar budget.
- `AI_FREE_ASK_DAILY_LIMIT`, `AI_FREE_ASK_MONTHLY_LIMIT`
- `AI_PRO_ASK_DAILY_LIMIT`, `AI_PRO_ASK_MONTHLY_LIMIT`
- `AI_FREE_COMPANION_DAILY_LIMIT`, `AI_FREE_COMPANION_MONTHLY_LIMIT`
- `AI_PRO_COMPANION_DAILY_LIMIT`, `AI_PRO_COMPANION_MONTHLY_LIMIT`
- `AI_WEB_SEARCH_ENABLED`, `AI_SCREENSHOT_ENABLED`, `AI_RELATED_CONCEPTS_ENABLED`
- `AI_PROVIDER_CIRCUIT_BREAKER_ENABLED`: automatic shared breaker, default on.
- `AI_PROVIDER_ERROR_THRESHOLD`: consecutive failures before opening, default `5`.
- `AI_PROVIDER_COOLDOWN_SECONDS`: open interval, default `60`.
- `OPENAI_TEXT_MODEL`, `OPENAI_VISION_MODEL`: evaluated model switches, default `gpt-6-luna`.
- `AI_QUOTA_OVERRIDE_USER_IDS`: comma-separated Supabase Auth UUIDs. Never emails.
- `AI_USAGE_ADMIN_USER_IDS`: UUID allowlist for `/api/admin/ai-usage`.
- `AI_USAGE_HASH_SECRET`: long server-only random value used to HMAC account identifiers in the admin response.

## Enforcement order

1. Authentication and Pro entitlement where required.
2. In-process one-minute burst limit.
3. Feature emergency switch and system mode.
4. Durable duplicate check keyed by authenticated user plus request UUID.
5. Provider circuit state.
6. Global daily ceiling.
7. Per-user daily limit.
8. Per-user monthly limit.
9. Product-level allowance (shared monthly text, syllabus, and screenshot buckets).
10. Provider request.

Quota reservations are atomic in Postgres. Refreshing, changing devices, parallel tabs, direct endpoint calls, or reinstalling the extension cannot reset them. An accepted reservation remains charged if completion accounting fails, preventing an accounting outage from producing unlimited free retries.

## User-facing failures

Capacity errors are typed and provider-neutral. `429` responses include `Retry-After` and `retryAfterSeconds`. Provider/system outages return `503`. Duplicate in-flight requests return `409`. No response exposes a provider name, raw limit configuration, stack trace, prompt, screenshot, page text, or token.

## Search policy

Search runs only for an explicit browse/source request or a clearly time-sensitive question (for example latest news, current law, weather, schedules, or prices). Ordinary math, stable knowledge, screenshot questions, selected text, course context, syllabus data, and saved assignments do not invoke SerpAPI.

## Retention

The request ledger contains metadata only. It stores no student content. Establish a scheduled, reviewed retention job before launch (recommended: delete ledger rows older than 90 days while retaining aggregate daily/monthly rows according to the privacy policy). No retention automation is deployed by this branch.

## Pricing decision — approved October 18, 2026; not live billing

The owner confirmed **$9.99 USD/month** as the Pro launch price. The shared UI catalog, server expectation, preflight and new sandbox Price are aligned to 999 cents; historical $5.99 invoices/test journals are preserved, not repriced. Live payments remain off. Existing usage limits and paid-only Companion access are unchanged.

Earlier $12.99 Pro/founder-offer and $24.99 Max ideas were proposals, not approved plans. There is no Max tier or unlimited usage promise. Revisit tiers only after evidence of demand and measured cost distribution. Free demonstrates the planner first. A small lifetime Ask sample remains a possible later conversion experiment, not enabled in this branch. Browser Companion remains paid-only.

Illustrative unit economics, not a margin forecast: GPT-5.4 mini is listed at $0.75 per million input tokens and $4.50 per million output tokens ([official model pricing](https://developers.openai.com/api/docs/models/gpt-5.4-mini), checked October 12, 2026). At 3,000 input + 600 output tokens, one text answer costs about $0.00495; 200 answers cost $0.99, and 750 cost $3.71. That excludes screenshots, web search, syllabus extraction, payment fees, storage/hosting, support, tax, refunds, and acquisition. Long conversations or source-heavy answers cost more. Request-count caps and estimated token accounting are not a hard dollar ceiling: use provider project budgets/alerts and observe actual usage before promising sustainable margins.

For 500 one-time Free signups, two full 80,000-character syllabus parses each could be roughly $33 at an assumed 20,000 input + 4,000 output tokens per parse, before infrastructure. Actual tokenization and completion length vary; manual/local-fallback use has no model cost. A global daily ceiling, signup control, and verified durable lifetime quotas remain necessary. Do not claim Free users cost nothing.

## GPT-6 Luna synthetic cost test — December 3, 2026

The owner requested an edge-case comparison using GPT-6 Luna for all responses. The existing OpenAI project could access `gpt-6-luna`; reasoning was set to `none` for this evaluation only. No deployment, Stripe, customer data, or product allowances changed. The 16 synthetic calls included text and 2560×1440 screenshots, short prompts, repeated long-context conversations, four deliberately enlarged 2,000-token output-cap requests, two 4,000-token cap requests, and two large syllabus-extraction proxies. These higher output caps were evaluation-only overrides; they are not enabled in UniMate. Two of the four 2,000-token requests reached the cap and were truncated. The 4,000-token requests returned shorter answers, so their full-cap monthly number is a mathematical stress case rather than observed long generation.

The provider reported 108,521 input and 6,014 output tokens across the 16 calls. Applying GPT-6 Luna's published short-context rates and reported cached-token counts gives about **$0.0115**. A cautious planning calculation that treats all input as 30-minute cache writes is **$0.0166**; treating every input as a 12-hour cache write is **$0.0302**. These are estimates from usage records, not an invoice. The test stopped below its $0.50 evaluation budget. Published standard rates are $0.10/M input, $0.01/M cached input, $0.125/M 30-minute cache writes, $0.25/M 12-hour cache writes, and $0.50/M output; input above 272,000 tokens has higher rates ([GPT-6 Luna pricing](https://developers.openai.com/api/docs/models/gpt-6-luna), [full API pricing table](https://developers.openai.com/api/docs/pricing)).

For the proposed **2,000 replies total, with up to 1,000 screenshot replies inside that total**, the monthly extrapolation uses measured prompt sizes and includes a 20% buffer. It assumes 1,000 text plus 1,000 screenshot replies, and adds $0.18 for ten syllabus imports as a conservative proxy: the 40,000-character date input and 80,000-character resource input are each treated as the same number of tokens, which is intentionally high for ordinary prose and is not a measured import bill.

| Synthetic workload | AI estimate for 2,000 replies | If every reply reaches its modeled output cap |
| --- | ---: | ---: |
| Short answers | $1.37/month | $1.68 at the current 320-token cap |
| Longer explanations and history | $2.46/month | $3.17 at the current 800-token detailed-answer cap |
| Repeated long answers reaching 2,000 tokens | $3.52/month | $4.62 at a 2,000-token cap |
| 4,000-token stress cap | $2.51 at the generated lengths observed | $7.00 if all 2,000 answers use 4,000 output tokens |

The 4,000-token case is harsher than the current Companion limits of 320 tokens normally and 800 tokens for detailed answers. It shows exposure if longer outputs are enabled elsewhere or later. At the tested screenshot size, an answer reaching 2,000 output tokens cost about $0.0021 before the buffer. A 39-screenshot session at similar sizes would be about $0.10 if each answer reached 2,000 tokens or $0.15 at 4,000 tokens, including the same 20% buffer; additional text-only replies add their own cost.

**What this says about pricing:** $2,000 replies with 1,000 screenshots look affordable on GPT-6 Luna at the proposed $14.99 price based on AI cost alone, even under unusually long answers. The full 4,000-token cap stress leaves $7.99 at $14.99 or $2.99 at the previously confirmed $9.99 price before payment fees and every other cost. $14.99 remains a candidate; it is not the configured subscription price. This test does not prove profitability: prompt sizes vary, the syllabus amount is a proxy, and free usage, search, hosting, support, tax, payment fees, refunds, and acquisition are outside these figures. A reply-count allowance also is not a hard dollar ceiling. Measure actual beta usage and enforce a server-side spending ceiling before making a public promise. Repeat the offline check with `npm run luna:cost:check`. The opt-in live runner writes synthetic answers to a private output file and has a $0.50 limit per run; that is not a cumulative limit across repeated runs.
