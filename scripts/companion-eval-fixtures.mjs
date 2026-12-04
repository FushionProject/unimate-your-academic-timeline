// Test-only production request adapter. Never contacts a provider or reads credentials.
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import { deflateSync, inflateSync } from "node:zlib";
import ts from "typescript";
import { observeAiAttempt } from "../src/lib/ai-usage-observation.ts";
import { AI_COMPLETIONS_URL, aiCompletionBody, AiProviderError } from "../src/lib/ai-provider.ts";
import * as grounding from "../src/lib/companion-grounding.ts";
import {
  COMPANION_GROUNDING_SYSTEM_PROMPT,
  companionMaxTokens,
} from "../src/lib/companion-grounding.ts";

// Deterministic original PNGs: large black pixel lettering on white. The default
// expression and its encoded image remain identical to the original 11-case run.
// No image downloads, personal pages, fonts, browser, or new dependencies.
export function arithmeticImage(lines = ["12 × 12 = ?"], dimensions = null) {
  const glyphs = {
    1: ["010", "110", "010", "010", "111"],
    2: ["111", "001", "111", "100", "111"],
    5: ["111", "100", "111", "001", "111"],
    T: ["111", "010", "010", "010", "010"],
    R: ["110", "101", "110", "101", "101"],
    "-": ["000", "000", "111", "000", "000"],
    ".": ["000", "000", "000", "000", "010"],
    "%": ["101", "001", "010", "100", "101"],
    "×": ["000", "101", "010", "101", "000"],
    "=": ["000", "111", "000", "111", "000"],
    "?": ["111", "001", "011", "000", "010"],
    " ": ["000", "000", "000", "000", "000"],
  };
  assert.ok(lines.length >= 1 && lines.length <= 2);
  assert.ok(lines.every((line) => line.length <= 11 && [...line].every((glyph) => glyphs[glyph])));
  const width = dimensions?.width ?? 640,
    height = dimensions?.height ?? 128 + (lines.length - 1) * 96,
    scale = 12;
  assert.ok(Number.isInteger(width) && width >= 640 && width <= 5120);
  assert.ok((Number.isInteger(height) && height >= 224 && height <= 2880) || !dimensions);
  const pixels = Buffer.alloc(height * (width + 1), 255);
  for (let y = 0; y < height; y++) pixels[y * (width + 1)] = 0;
  for (const [lineIndex, line] of lines.entries()) {
    for (const [index, glyph] of [...line].entries()) {
      for (let row = 0; row < 5; row++)
        for (let col = 0; col < 3; col++) {
          if (glyphs[glyph][row][col] !== "1") continue;
          for (let y = 0; y < scale; y++)
            for (let x = 0; x < scale; x++) {
              pixels[
                (32 + lineIndex * 96 + row * scale + y) * (width + 1) +
                  1 +
                  40 +
                  index * 48 +
                  col * scale +
                  x
              ] = 0;
            }
        }
    }
  }
  const chunk = (type, data) => {
    const content = Buffer.concat([Buffer.from(type), data]);
    let crc = 0xffffffff;
    for (const byte of content) {
      crc ^= byte;
      for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
    }
    const result = Buffer.alloc(data.length + 12);
    result.writeUInt32BE(data.length);
    content.copy(result, 4);
    result.writeUInt32BE((crc ^ 0xffffffff) >>> 0, result.length - 4);
    return result;
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width);
  header.writeUInt32BE(height, 4);
  header[8] = 8;
  const compressed = deflateSync(pixels);
  assert.deepEqual(inflateSync(compressed), pixels);
  const png = Buffer.concat([
    Buffer.from("89504e470d0a1a0a", "hex"),
    chunk("IHDR", header),
    chunk("IDAT", compressed),
    chunk("IEND", Buffer.alloc(0)),
  ]);
  return `data:image/png;base64,${png.toString("base64")}`;
}
// Execute the actual request assembly, not a parallel prompt implementation.
// AST extraction is intentionally test-only and fails explicitly on drift.
const server = fs.readFileSync(new URL("../src/server.ts", import.meta.url), "utf8");
const tree = ts.createSourceFile("server.ts", server, ts.ScriptTarget.Latest, true);
const expectedConstants = {
  MAX_CHAT_HISTORY: 10,
  MAX_IMAGE_DATA_URL_CHARS: 2_500_000,
  MAX_SCREENSHOT_BODY_BYTES: 3_000_000,
  AI_PROVIDER_TIMEOUT_MS: 45_000,
};
for (const [name, expected] of Object.entries(expectedConstants)) {
  const declaration = tree.statements
    .filter(ts.isVariableStatement)
    .flatMap((node) => [...node.declarationList.declarations])
    .find((node) => node.name.getText(tree) === name);
  const literal = declaration?.initializer?.getText(tree) || "";
  assert.match(
    literal,
    /^[\d_]+$/,
    `Production extraction mismatch: ${name} is no longer a numeric constant`,
  );
  assert.equal(
    Number(literal.replaceAll("_", "")),
    expected,
    `Production extraction mismatch: review changed ${name}`,
  );
}
const names = [
  "CompanionUpstreamError",
  "normalizeCompanionHistory",
  "resolveCurrentCompanionTask",
  "companionRequestDiagnostics",
  "handleDashboardAI",
  "handleAnalyzeScreenshot",
  "aiTextCompletion",
];
const declarations = names
  .map((name) => {
    const node = tree.statements.find((item) => item.name?.text === name);
    assert.ok(node, `Production extraction mismatch: missing ${name}`);
    return node.getText(tree);
  })
  .join("\n");
const compiled = ts.transpileModule(declarations, {
  compilerOptions: { target: ts.ScriptTarget.ES2022 },
}).outputText;

export async function productionRequest(item, modelEnv = {}) {
  const requests = [];
  let provenance;
  const context = vm.createContext({
    observeAiAttempt,
    ...grounding,
    Request,
    Response,
    AiProviderError,
    AI_COMPLETIONS_URL,
    aiCompletionBody,
    process: { env: { OPENAI_API_KEY: "synthetic-assembly-only", ...modelEnv } },
    ...expectedConstants,
    rejectLargeRequest: () => null,
    parseJsonBody: (request) => request.json(),
    requireCompanionEntitlement: async () => ({ user: { id: "synthetic-owner" } }),
    enforceUserRateLimit: () => null,
    reserveProductEntitlementOrResponse: async () => ({}),
    aiFeatureEnabled: () => true,
    isNonEmptyString: (value) => typeof value === "string" && Boolean(value.trim()),
    withAiProviderCapacity: (operation) => operation(),
    completeCapacitySafely: async () => {},
    recordProviderSignal: async () => {},
    jsonResponse: (value) => Response.json(value),
    aiErrorResponse: () => {
      throw new Error(
        "Production request extraction mismatch; update the offline adapter before any live evaluation.",
      );
    },
    generateGroundedCompanionAnswer: async (options) => {
      provenance = options.provenance;
      return { answer: await options.callModel(COMPANION_GROUNDING_SYSTEM_PROMPT) };
    },
    fetchWithTimeout: async (url, init, timeout) => {
      assert.equal(url, AI_COMPLETIONS_URL);
      assert.equal(timeout, 45_000);
      requests.push(JSON.parse(init.body));
      return Response.json({ choices: [{ message: { content: "Synthetic assembly check" } }] });
    },
    console: { error() {}, warn() {} },
  });
  vm.runInContext(
    `${compiled}\nglobalThis.handlers = { handleDashboardAI, handleAnalyzeScreenshot };`,
    context,
  );
  const body = {
    pageContext: {
      visiblePageText: item.text,
      pageTitle: "Synthetic study exercise",
      pageUrl: "https://course.example.test/study",
    },
    chatHistory: item.history || [],
    ...(item.image
      ? { imageBase64: item.image, question: item.question }
      : { type: "companion-chat", message: item.question }),
  };
  const response = await context.handlers[
    item.image ? "handleAnalyzeScreenshot" : "handleDashboardAI"
  ](new Request("https://synthetic.test/api", { method: "POST", body: JSON.stringify(body) }));
  assert.equal(response.status, 200, "Production request extraction mismatch: handler failed");
  assert.equal(
    requests.length,
    1,
    "Production request extraction mismatch: expected exactly one provider request",
  );
  assert.equal(requests[0].max_completion_tokens, companionMaxTokens(item.question));
  assert.equal(requests[0].messages[0].content, COMPANION_GROUNDING_SYSTEM_PROMPT);
  assert.ok(provenance, "Production request extraction mismatch: missing grounding provenance");
  return { body: requests[0], provenance };
}
