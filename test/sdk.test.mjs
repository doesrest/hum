import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { after, before, test } from "node:test";
import { promisify } from "node:util";
import { importSource, startApp } from "./helpers.mjs";

const { Hum, HumError } = await importSource("sdk/typescript/src/index.ts");

let app;

before(async () => {
  app = await startApp();
});

after(() => app.close());

const python = async (script) => (await promisify(execFile)("python3", ["-c", script], { env: { ...process.env, PYTHONPATH: "sdk/python", PYTHONDONTWRITEBYTECODE: "1" } })).stdout;

test("the TypeScript SDK talks, puts up signs and hands work over", async () => {
  const hum = new Hum({ key: app.key, url: app.url });
  const { id } = await hum.rooms.open({ name: "Checkout", about: "The shop" });
  assert.equal((await hum.signs.put({ room: "Checkout", name: "Coder", thing: "src/cart/*" })).held, true);
  assert.equal((await hum.signs.put({ room: "Checkout", name: "Tester", thing: "src/cart/total.ts" })).holder, "Coder");
  await hum.messages.say({ room: "Checkout", author: "Coder", text: "Done" });
  const { id: handover } = await hum.handovers.give({ room: "Checkout", from: "Coder", to: "Tester", title: "Test it", brief: "Try two items" });
  const news = await hum.messages.listen({ room: "Checkout", name: "Tester" });
  assert.ok(news.messages.some(({ text }) => text === "Done"));
  assert.equal(news.handovers[0].id, handover);
  assert.equal((await hum.handovers.settle(handover, { status: "done", result: "Works" })).status, "done");
  assert.equal((await hum.rooms.read(id, { limit: 5 })).name, "Checkout");
  await assert.rejects(hum.messages.say({ room: "Nowhere", author: "Coder", text: "Hi" }), (error) => error instanceof HumError && error.status === 404 && error.field === "room");
});

test("the Python SDK does the same", async () => {
  const stdout = await python(`
from doesrest_hum import Hum, HumError
hum = Hum("${app.key}", url="${app.url}")
hum.rooms.open("Docs")
print(hum.signs.put("Docs", name="Writer", thing="readme.md", minutes=5)["held"])
hum.handovers.give("Docs", giver="Writer", taker="Editor", title="Read it", brief="Check the links")
hum.messages.say("Docs", author="Writer", text="Hello")
news = hum.messages.listen("Docs", name="Editor", wait=1)
print(len(news["handovers"]), news["messages"][-1]["text"])
try:
    hum.rooms.read("Nowhere")
except HumError as error:
    print(error.status)
`);
  assert.equal(stdout, "True\n1 Hello\n404\n");
});
