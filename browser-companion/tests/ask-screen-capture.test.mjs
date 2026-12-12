import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";

// Render Ask with its real composer, image pipeline, auth checks and API client.
// Supply fake session/history data and a canvas stream. No OS capture or real API.
const fixture = `
  export const createFileRoute = () => config => ({...config, useSearch:()=>({}), useNavigate:()=>noop});
  const noop=()=>{};
  export const Link = ({children}) => children;
  export const ProtectedRoute = Link;
  export const AssignmentWorkspace = ()=>null, StudyResourceSave = ()=>null;
  export const useBillingStatus = ()=>({data:{isPro:true}});
  export const useAuth = ()=>({user:{id:"student"}});
  export const supabase = {auth:{getSession: async()=>({data:{session:{user:{id:"student"},access_token:"synthetic"}}})}};
  export const useCourses = ()=>({data:[]}), useAssignments = useCourses;
  export const listStudyWorkspace = noop;
  export const loadConversationDashboard = async()=>({conversations:[{id:"a",title:"Biology"},{id:"b",title:"Math"}],activeBrowserConversationId:"a"});
  export const loadCompanionChats = async()=>[], saveCompanionExchange=async()=>[];
  export const createCompanionConversation=noop, deleteCompanionConversation=noop, setBrowserConversation=noop;
`;
const bundle = await build({
  stdin: {
    contents: `import {createRoot} from "react-dom/client"; import {Route} from "./src/routes/ask.tsx"; createRoot(document.getElementById("root")).render(<Route.component/>);`,
    loader: "tsx",
    resolveDir: process.cwd(),
  },
  plugins: [
    {
      name: "synthetic-student",
      setup(b) {
        b.onResolve(
          {
            filter:
              /^(?:@tanstack\/react-router|\.\.\/components\/(?:assignment-workspace|study-resources|protected-route)|\.\.\/lib\/(?:auth-context|profile|courses|companion-chats|study-workspace)|\.\/supabase)$/,
          },
          () => ({ path: "fixture", namespace: "fixture" }),
        );
        b.onLoad({ filter: /.*/, namespace: "fixture" }, () => ({ contents: fixture }));
      },
    },
  ],
  bundle: true,
  write: false,
  jsx: "automatic",
  define: { "process.env.NODE_ENV": '"production"' },
});
const modulePath = process.env.PLAYWRIGHT_MODULE_PATH;
const { chromium } = await import(modulePath ? pathToFileURL(modulePath).href : "playwright");
const browser = await chromium.launch({
  headless: true,
  executablePath: process.env.UNIMATE_LAYOUT_BROWSER,
});
try {
  const page = await browser.newPage();
  page.setDefaultTimeout(5000);
  const requests = [];
  page.on("pageerror", (e) => console.error(e.message));
  await page.route("**/*", async (route) => {
    const req = route.request();
    if (req.isNavigationRequest())
      return route.fulfill({ contentType: "text/html", body: '<div id="root"></div>' });
    if (req.method() !== "POST") return route.abort();
    requests.push({ path: new URL(req.url()).pathname, body: req.postDataJSON() });
    return route.fulfill({ json: { answer: "Synthetic explanation", webResults: [] } });
  });
  await page.goto("https://student.example.test/ask");
  await page.evaluate(() => {
    window.picks = [];
    window.tracks = [];
    Object.defineProperty(navigator.mediaDevices, "getDisplayMedia", {
      configurable: true,
      value: async (options) => {
        window.picks.push(options);
        if (window.mode === "cancel") throw new DOMException("Canceled", "NotAllowedError");
        if (window.mode === "delayed") await new Promise((resolve) => (window.release = resolve));
        const canvas = document.createElement("canvas");
        canvas.width = 2400;
        canvas.height = 1200;
        const context = canvas.getContext("2d");
        context.fillStyle = "#00aa00";
        context.fillRect(0, 0, canvas.width, canvas.height);
        const stream = canvas.captureStream(5);
        window.tracks.push(...stream.getTracks());
        if (window.mode === "ended") stream.getTracks().forEach((t) => t.stop());
        return stream;
      },
    });
  });
  await page.addScriptTag({ content: bundle.outputFiles[0].text });
  const pick = page.getByRole("button", { name: "Capture screen" }).first();
  const question = page.locator("#ask-question");
  const preview = page.getByAltText("Screenshot attached to your draft");
  await question.fill("Explain this assignment");
  await pick.click();
  await preview.waitFor();
  await preview.evaluate((img) => img.decode());
  assert.deepEqual(
    await preview.evaluate((img) => [img.naturalWidth, img.naturalHeight]),
    [1920, 960],
  );
  assert.deepEqual(await page.evaluate(() => window.picks), [{ video: true, audio: false }]);
  assert(await page.evaluate(() => window.tracks.every((t) => t.readyState === "ended")));
  const original = await preview.getAttribute("src");
  await page.evaluate(() => (window.mode = "cancel"));
  await page.getByRole("button", { name: "Retake screenshot" }).last().click();
  await page.getByText(/No capture added/).waitFor();
  assert.equal(await preview.getAttribute("src"), original);
  assert.equal(await question.inputValue(), "Explain this assignment");
  await question.press("Enter");
  assert.equal(requests.length, 0);
  await page.getByRole("button", { name: "Send screenshot and question" }).click();
  await preview.waitFor({ state: "detached" });
  assert.equal(requests.length, 1);
  assert.equal(requests[0].path, "/api/analyze-screenshot");
  assert.equal(requests[0].body.imageBase64, original);
  assert.equal(requests[0].body.conversationId, "a");
  await question.fill("What is the first step?");
  await page.getByRole("button", { name: "Send question", exact: true }).click();
  await page.getByText("Synthetic explanation", { exact: true }).nth(1).waitFor();
  assert.equal(requests[1].path, "/api/ask-unimate");
  assert(!("imageBase64" in requests[1].body));
  await page.evaluate(() => (window.mode = "ended"));
  await pick.click();
  await page.getByText(/Screen sharing stopped/).waitFor();
  await page.evaluate(() => (window.mode = "delayed"));
  await pick.click();
  await page.waitForFunction(() => !!window.release);
  await page.getByLabel("Choose conversation").selectOption("b");
  await page.waitForFunction(() => document.querySelector("#ask-question").disabled === false);
  await page.evaluate(() => window.release());
  await page.waitForFunction(
    () => window.tracks.length === 3 && window.tracks.every((t) => t.readyState === "ended"),
  );
  assert.equal(await preview.count(), 0);
  await page.evaluate(() =>
    Object.defineProperty(navigator.mediaDevices, "getDisplayMedia", { value: undefined }),
  );
  await pick.click();
  await page.getByText(/This browser can’t capture/).waitFor();
  assert.equal(requests.length, 2);
  console.log(
    "PASS Ask capture, preview, track release, cancel, explicit Send, text follow-up, ended stream, chat switch and unsupported browser",
  );
} finally {
  await browser.close();
}
