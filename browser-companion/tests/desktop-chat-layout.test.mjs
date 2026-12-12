import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { pathToFileURL } from "node:url";
import ts from "typescript";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import * as jsx from "react/jsx-runtime";
import * as icons from "lucide-react";

// Render the real Ask JSX with synthetic state, then measure the compiled CSS
// in a headless browser. No native app, OS capture, credentials or API calls.
const root = path.resolve(import.meta.dirname, "../..");
const source = fs.readFileSync(path.join(root, "src/routes/ask.tsx"), "utf8");
const ast = ts.createSourceFile("ask.tsx", source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
const ask = ast.statements.find(
  (node) => ts.isFunctionDeclaration(node) && node.name?.text === "Ask",
);
const returned = ask.body.statements.find((node) => ts.isReturnStatement(node));
const compiled = ts.transpileModule(`exports.render = () => ${returned.expression.getText(ast)};`, {
  compilerOptions: {
    jsx: ts.JsxEmit.ReactJSX,
    module: ts.ModuleKind.CommonJS,
    target: ts.ScriptTarget.ES2022,
  },
}).outputText;
const noop = () => {};
const blank = () => null;
function markup(overrides = {}) {
  const state = {
    ...icons,
    exports: {},
    require: () => jsx,
    inDesktop: true,
    screenButton: null,
    search: {},
    usage: { limit: 750, used: 3 },
    PRO_PLAN: { textMonthly: 750 },
    loading: false,
    conversationBusy: false,
    assignmentSeed: null,
    conversations: [{ id: "chat", title: "Synthetic schoolwork" }],
    selectedConversationId: "chat",
    activeBrowserConversationId: null,
    conversationNotice: "",
    selectedCourseId: "",
    selectedCourse: null,
    coursesLoading: false,
    coursesError: "",
    courses: [],
    upcomingCount: 0,
    resourceLoading: false,
    resourceError: "",
    savedResource: null,
    userId: "synthetic",
    assignmentDirty: false,
    assignmentContext: null,
    historyLoading: false,
    messages: [],
    historyNotice: "",
    sendError: null,
    screenshot: null,
    preparingScreenshot: false,
    screenshotNotice: "",
    question: "Help me get started",
    starterPrompts: [],
    questionInputRef: { current: null },
    screenshotInputRef: { current: null },
    messagesEndRef: { current: null },
    Link: ({ to, children, ...props }) =>
      React.createElement("a", { href: to, ...props }, children),
    ReactMarkdown: ({ children }) => React.createElement("p", null, children),
    AssignmentWorkspace: () =>
      React.createElement(
        "div",
        { style: { height: 600 } },
        "Synthetic expanded assignment controls",
      ),
    StudyResourceSave: blank,
    LogoMark: blank,
    getQuestionForAnswer: () => "Synthetic question",
    ...overrides,
  };
  // Unused event handlers stay inert; render all actual production markup.
  function visit(node) {
    if (ts.isIdentifier(node) && /^(handle|set|select|refresh|on)[A-Z]/.test(node.text))
      state[node.text] ??= noop;
    ts.forEachChild(node, visit);
  }
  visit(returned);
  const context = vm.createContext(state);
  vm.runInContext(compiled, context);
  return renderToStaticMarkup(context.exports.render());
}
const assets = path.join(root, ".vercel/output/static/assets");
const css = fs
  .readdirSync(assets)
  .filter((name) => name.endsWith(".css"))
  .map((name) => fs.readFileSync(path.join(assets, name), "utf8"))
  .join("\n");
const modulePath = process.env.PLAYWRIGHT_MODULE_PATH;
const { chromium } = await import(modulePath ? pathToFileURL(modulePath).href : "playwright");
const browser = await chromium.launch({
  headless: true,
  executablePath: process.env.UNIMATE_LAYOUT_BROWSER,
});
try {
  const page = await browser.newPage({ viewport: { width: 332, height: 440 } });
  await page.route("**/*", (route) => route.abort());
  async function load(state = {}, desktop = true) {
    await page.setContent(
      `<style>${css}</style><div class="${desktop ? "desktop-companion-shell" : ""}">${markup(state)}</div>`,
    );
  }
  async function check(label) {
    const metrics = await page.evaluate(() => {
      const rect = (selector) => {
        const r = document.querySelector(selector).getBoundingClientRect();
        return { top: r.top, bottom: r.bottom, width: r.width, height: r.height };
      };
      return {
        height: innerHeight,
        width: innerWidth,
        bodyWidth: document.documentElement.scrollWidth,
        layout: rect(".ask-layout"),
        composer: rect(".ask-composer"),
        messages: rect(".ask-messages"),
      };
    });
    assert(
      metrics.composer.bottom <= metrics.height + 1,
      `${label}: composer must fit ${JSON.stringify(metrics)}`,
    );
    assert(metrics.composer.height >= 129, `${label}: usable composer height`);
    assert(metrics.messages.height >= 39, `${label}: messages retain space`);
    assert(metrics.bodyWidth <= metrics.width, `${label}: no horizontal page overflow`);
    await page.locator("#ask-question").fill("A draft stays reachable");
    const send = page.getByRole("button", { name: "Send question", exact: true });
    await send.scrollIntoViewIfNeeded();
    const box = await send.boundingBox();
    assert(
      box && box.y >= 0 && box.y + box.height <= metrics.height + 1,
      `${label}: Send reachable`,
    );
  }
  await load();
  await check("empty chat");
  assert.equal(await page.locator(".ask-context").getAttribute("open"), null);
  await page.locator(".ask-context > summary").click();
  await check("expanded assignment controls");
  await load({
    messages: Array.from({ length: 25 }, (_, index) => ({
      id: String(index),
      type: "user",
      content: "Long schoolwork question. ".repeat(30),
    })),
  });
  await check("long history");
  assert(await page.locator(".ask-messages").evaluate((el) => el.scrollHeight > el.clientHeight));
  await load({
    screenshot:
      "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=",
  });
  await page.locator(".ask-context > summary").click();
  const attachedSend = page.getByRole("button", { name: "Send screenshot and question" });
  await attachedSend.scrollIntoViewIfNeeded();
  const attachedBox = await attachedSend.boundingBox();
  assert(
    attachedBox && attachedBox.y + attachedBox.height <= 440,
    "Screenshot Send remains reachable",
  );
  await load({ inDesktop: false }, false);
  assert.notEqual(
    await page.locator(".ask-context").getAttribute("open"),
    null,
    "Website context stays expanded",
  );
  assert.equal(
    await page.locator(".ask-context > summary").isVisible(),
    false,
    "Website has no extra disclosure",
  );
  console.log(
    "PASS: actual Ask markup keeps messages and composer usable in a 332×440 dock; website context preserved.",
  );
} finally {
  await browser.close();
}
