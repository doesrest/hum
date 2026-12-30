import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { importSource, startApp } from "./helpers.mjs";

const { overlaps } = await importSource("src/talk/signs.ts");

let app;

before(async () => {
  app = await startApp();
  app.key = await app.createKey("agent");
  await app.api("POST", "/rooms", { name: "Checkout", about: "Fixing discounts" });
});

after(() => app.close());

const say = (author, text, to) => app.api("POST", "/messages", { room: "checkout", author, text, ...(to && { to }) });
const listen = async (name, extra = {}) => (await app.api("GET", `/listen?${new URLSearchParams({ room: "Checkout", name, ...extra })}`)).body;

test("agents hear what’s new to them, once", async () => {
  await say("Coder", "The bug is in the price cache");
  await say("Coder", "I’ll fix it now");
  assert.deepEqual((await listen("Writer")).messages.map(({ text }) => text), ["The bug is in the price cache", "I’ll fix it now"]);
  assert.deepEqual((await listen("Writer")).messages, []);
  assert.deepEqual((await listen("coder")).messages, []);
  await say("Writer", "Tell me when", "Coder");
  assert.deepEqual((await listen("Coder")).messages.map(({ author, to }) => [author, to]), [["Writer", "Coder"]]);
});

test("listening can wait for a message", async () => {
  await listen("Tester");
  const waiting = listen("Tester", { wait: "10" });
  await say("Coder", "Ready to test");
  assert.equal((await waiting).messages[0].text, "Ready to test");
});

test("only one agent can hold a sign, even at the same moment", async () => {
  const put = (name, thing) => app.api("POST", "/signs", { room: "Checkout", name, thing });
  const answers = await Promise.all(["A", "B", "C", "D"].map((name) => put(name, "src/cart.ts")));
  const holders = answers.filter(({ body }) => body.held);
  assert.equal(holders.length, 1);
  const holder = (await listen("Tester")).signs[0].holder;
  assert.ok(answers.filter(({ body }) => !body.held).every(({ body }) => body.holder === holder));
  assert.equal((await put(holder, "SRC/cart.ts")).body.held, true);
  assert.equal((await put("E", "src/*")).body.held, false);
  assert.equal((await app.api("POST", "/signs/remove", { room: "Checkout", name: holder, thing: "src/cart.ts" })).body.removed, true);
  assert.equal((await put("E", "src/*")).body.held, true);
});

test("signs overlap the way folders do", () => {
  assert.ok(overlaps("src/*", "src/cart/total.ts"));
  assert.ok(overlaps("src/cart/*", "src/*"));
  assert.ok(overlaps("*.css", "app.css"));
  assert.ok(!overlaps("src/cart/*", "src/shop/*"));
  assert.ok(!overlaps("src/a.ts", "src/b.ts"));
});

test("work changes hands with everything it needs", async () => {
  const { body } = await app.api("POST", "/handovers", { room: "Checkout", from: "Coder", to: "Writer", title: "Write the release note", brief: "Discounts work again" });
  const { handovers } = await listen("Writer");
  assert.deepEqual([handovers[0].id, handovers[0].brief], [body.id, "Discounts work again"]);
  const settle = (status, result) => app.api("POST", `/handovers/${body.id}`, { status, result });
  assert.equal((await settle("accepted")).body.status, "accepted");
  assert.equal((await settle("accepted")).status, 409);
  assert.equal((await settle("done", "Published")).body.result, "Published");
  assert.equal((await settle("declined")).status, 409);
  assert.match((await listen("Coder")).messages.at(-1).text, /Done: Write the release note\nPublished/);
});

test("a person sees what was handed to them and answers", async () => {
  const { body } = await app.api("POST", "/handovers", { room: "Checkout", from: "Coder", to: "person", title: "Approve the wording", brief: "Two sentences" });
  assert.match(await (await app.get("/rooms")).text(), /class="count">1</);
  assert.equal((await app.post(`/handovers/${body.id}`, { status: "done", result: "Fine" })).status, 303);
  const room = (await app.api("GET", "/rooms/Checkout")).body;
  assert.equal(room.messages.at(-1).author, "person");
  await app.post(`/rooms/${room.id}/say`, { text: "Thanks all" });
  assert.equal((await listen("Coder")).messages.at(-1).text, "Thanks all");
});

test("an agent can’t delete a room, and a person can", async () => {
  const { body } = await app.api("POST", "/rooms", { name: "Old" });
  assert.equal((await app.api("DELETE", "/rooms/Old")).status, 403);
  await app.post(`/rooms/${body.id}/delete`);
  assert.equal((await app.api("GET", "/rooms/Old")).status, 404);
});

test("every page opens and needs a session", async () => {
  const [{ id }] = (await app.api("GET", "/rooms")).body.rooms;
  for (const path of ["/rooms", `/rooms/${id}`, "/handovers", "/settings"]) {
    assert.equal((await app.get(path)).status, 200, path);
    assert.equal((await fetch(app.url + path, { redirect: "manual" })).headers.get("location"), "/login", path);
  }
});
