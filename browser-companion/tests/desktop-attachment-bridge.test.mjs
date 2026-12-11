import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  decodeDesktopScreenshot,
  installDesktopAttachmentReceiver,
} from "../../src/lib/desktop-companion-bridge.ts";

const png =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=";
assert.equal(decodeDesktopScreenshot(png).type, "image/png");
for (const invalid of [null, "", "not a png", btoa("wrong type"), "A".repeat(28_000_000)]) {
  assert.throws(() => decodeDesktopScreenshot(invalid));
}
const target = {};
let attachments = 0;
const cleanup = installDesktopAttachmentReceiver(target, async (file) => {
  assert.equal(file.name, "capture.png");
  attachments++;
  return true;
});
const oldReceiver = target.unimateDesktopAttach;
assert.equal(await oldReceiver(png), true);
assert.equal(await oldReceiver("bad input"), false);
assert.equal(attachments, 1);
cleanup();
assert.equal(target.unimateDesktopAttach, undefined);
assert.equal(await oldReceiver(png), false);
assert.equal(attachments, 1);
const oldCleanup = installDesktopAttachmentReceiver(target, async () => true);
const newCleanup = installDesktopAttachmentReceiver(target, async () => false);
oldCleanup();
assert.equal(await target.unimateDesktopAttach(png), false);
newCleanup();
assert.equal(target.unimateDesktopAttach, undefined);
const native = readFileSync(
  new URL("../../desktop-companion/macos/CompanionChat.swift", import.meta.url),
  "utf8",
);
const delivery = native.match(/callAsyncJavaScript\("""([\s\S]*?)"""/)?.[1];
assert(delivery, "Exercise the actual native delivery function");
const deliver = new Function(
  "location",
  "window",
  "origin",
  "png",
  `return (async () => { ${delivery} })()`,
);
let received = 0;
const page = {
  unimateDesktopAttach: async () => {
    received++;
    return true;
  },
};
const origin = "https://private.unimate.example";
for (const location of [
  { origin: "https://login.example", pathname: "/ask" },
  { origin, pathname: "/signin" },
  { origin: origin + ".attacker.example", pathname: "/ask" },
]) {
  assert.equal(await deliver(location, page, origin, png), false);
}
assert.equal(received, 0);
assert.equal(await deliver({ origin, pathname: "/ask" }, {}, origin, png), false);
assert.equal(await deliver({ origin, pathname: "/ask" }, page, origin, png), true);
assert.equal(received, 1);
console.log(
  "PASS: image validation, explicit attachment, stale receiver rejection, and receiver cleanup",
);
