import { Conversations } from "./conversations.mjs";
import { AuditLog } from "./audit.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";

async function setup(t) {
  const root = await mkdtemp(join(tmpdir(), "mm-chat-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  let project = { kind: "existing", path: "A.eprj3", uuid: "a" };
  const events = [];
  const audit = new AuditLog({ directory: root });
  const wish = {};
  const cfg = { id: "model" };
  const open = () =>
    new Conversations({
      file: join(root, "chat.json"),
      wish,
      models: () => [cfg],
      audit,
      current: () => project,
      notify: (e) => events.push(e),
      ready: async () => {},
    });
  const switchTo = (p) => {
    project = p;
  };
  return { open, switchTo, wish, audit, cfg, events };
}
const scope = "agent-session:1";
const confirm = {
  scope,
  action: "confirm",
  name: "开发板",
  text: "设计一个分压器",
  modelId: "model",
};
test("home discussion cannot invoke a write, project binding survives restart", async (t) => {
  const { open, wish, switchTo, audit } = await setup(t);
  const chat = open();
  await chat.action({ scope, action: "home" });
  chat.prepare(scope, "什么是电阻？");
  assert.equal(chat.state(scope).stage, "idle");
  chat.prepare(scope, "设计一个分压器");
  assert.equal(chat.state(scope).stage, "proposal");
  await chat.action({ scope, action: "mode", mode: "discussion" });
  await assert.rejects(chat.action(confirm), /不允许/);
  await chat.action({ scope, action: "mode", mode: "auto" });
  wish.createDraft = async () => {
    const draft = { kind: "draft", path: "draft.eprj3", uuid: "d" };
    switchTo(draft);
    return draft;
  };
  wish.generate = async (cfg, text, { onProgress }) => {
    assert.equal(text, confirm.text);
    onProgress({ stage: "building", message: "正在构建" });
    switchTo({ kind: "existing", path: "B.eprj3", uuid: "b" });
    return { path: "new.eprj3", uuid: "n", projectName: "开发板" };
  };
  await chat.action(confirm);
  const after = open();
  assert.equal(after.state(scope).path, "new.eprj3");
  assert.equal(after.state(scope).text, confirm.text);
  assert.throws(() => after.prepare(scope, "修改 R1"), /切回/);
  assert.deepEqual(
    (await audit.list()).map((x) => x.type),
    ["wish.started", "wish.bound", "wish.bound", "wish.generated"],
  );
});
test("turn permissions expire after use and reject a changed project", async (t) => {
  const { open, switchTo, cfg } = await setup(t);
  const chat = open();
  chat.prepare(scope, "修改 R1");
  await chat.action({ scope, action: "mode", mode: "discussion" });
  assert.equal(chat.take("修改 R1", cfg).mode, "discussion");
  assert.equal(chat.take("修改 R1", cfg).kind, "none");
  chat.prepare(scope, "查看引脚");
  switchTo({ kind: "existing", path: "B.eprj3", uuid: "b" });
  assert.throws(() => chat.take("查看引脚", cfg), /切回/);
  await assert.rejects(chat.action(confirm), /不允许/);
});
test("cancellation is scoped and retry reuses the same draft", async (t) => {
  const { open, wish, switchTo } = await setup(t);
  switchTo({ kind: "draft", path: "local.eprj3", uuid: "d" });
  const c = open();
  c.prepare(scope, confirm.text);
  const ready = Promise.withResolvers();
  wish.generate = async (_cfg, _text, { signal }) => {
    ready.resolve();
    return new Promise((_, reject) =>
      signal.addEventListener("abort", () => reject(signal.reason)),
    );
  };
  const pending = c.action(confirm);
  await ready.promise;
  assert.equal(open().state(scope).stage, "interrupted");
  await assert.rejects(c.action({ scope, action: "cancel", taskId: "wrong" }));
  await c.action({ scope, action: "cancel", taskId: c.state(scope).taskId });
  assert.equal((await pending).stage, "cancelled");
  wish.generate = async () => {
    throw Error("模型离线");
  };
  assert.equal((await c.action(confirm)).stage, "failed");
  assert.equal(c.state(scope).path, "local.eprj3");
  assert.equal(c.state(scope).text, confirm.text);
});
