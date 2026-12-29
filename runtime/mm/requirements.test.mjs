import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm, mkdir, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { RequirementsStore, requirementProjectId } from "./requirements.mjs";
import { manifestDirectory } from "./mutation.mjs";
import {execute} from "./tools.mjs";
test("agent cannot confirm, restore or select a different project", async () => {
  const deps={requirements:name=>name};
  for(const name of ["requirements_apply","requirements_restore"])
    await assert.rejects(execute({}, {name}, deps),/未授权/);
  await assert.rejects(execute({}, {name:"requirements_get",arguments:'{"projectId":"other"}'}, deps),/参数/);
  assert.equal(await execute({}, {name:"requirements_check"},deps),"requirements_check");
});
test("cloud divider prompt separates output style, parameters and explicit locks", async t => {
  const {key,open}=await fixture(t);
  const store=open();
  const record=store.initialize(key,"分压器","设计一个无主控分压器，5V 输入，两个10kΩ电阻，输出2.5V。请简短回答。锁定屏幕和 USB","v1");
  assert.deepEqual(record.items.map(i=>i.category),["type","power","component","power","lock","lock"]);
  store.apply(key,1,[{action:"add",text:"必须使用主控"}],"v1");
  assert.equal(store.check(key).conflicts[0].topic,"主控");
});
async function fixture(t) {
  const dir = await mkdtemp(join(tmpdir(), "mm-requirements-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const path = join(dir, "old.eprj3");
  await mkdir(path);
  await writeFile(join(path, "index.eprj3"), "original");
  const key = requirementProjectId({ path }, [{ localPath: path, id: "retained-id" }]);
  assert.equal(key, "retained-id");
  const open = () => new RequirementsStore(join(dir, "metadata"));
  return { path, key, open };
}
test("legacy project opens without mutation and generated requirements survive restart", async (t) => {
  const { path, key, open } = await fixture(t);
  const original = await manifestDirectory(path);
  const store = open();
  assert.equal(store.get(key).version, 0);
  assert.ok(!existsSync(store.file(key)));
  const first = store.initialize(
    key,
    "温湿度计",
    "USB 供电，OLED 显示，建议 ESP32，待确认外壳",
    "v1",
  );
  assert.deepEqual(
    first.items.map((i) => [i.source, i.confirmed]),
    [
      ["user", true],
      ["user", true],
      ["recommendation", false],
      ["missing", false],
    ],
  );
  assert.deepEqual(open().get(key), first);
  assert.equal(open().initialize(key, "另一个名称", "不可覆盖", "v2").version, 1);
  const ops = [
    { action: "accept", id: first.items[2].id },
    { action: "add", text: "已读取 SHT30", source: "engineering" },
  ];
  const p = store.propose(key, ops);
  assert.equal(open().get(key).items[2].confirmed, false);
  const next = store.apply(key, p.baseVersion, ops, "v1");
  assert.equal(next.items[2].confirmed, true);
  assert.equal(next.items[2].source, "recommendation");
  assert.equal(next.items[4].confirmed, false);
  assert.equal(open().get("other").version, 0);
  assert.deepEqual(await manifestDirectory(path), original);
});
test("change affects linked evidence only, restore appends and rejects stale writers", async (t) => {
  const { key, open } = await fixture(t);
  const store = open();
  const first = store.initialize(key, "温湿度计", "0.96寸 OLED，SHT30 传感器", "v1");
  for (const i of first.items)
    store.recordCheck(key, 1, {
      id: i.id,
      domain: "selection",
      itemIds: [i.id],
      projectVersion: "v1",
      result: "passed",
      evidence: "test-fixture",
    });
  const ops = [{ action: "edit", id: first.items[0].id, text: "1.3寸 OLED" }];
  const next = store.apply(key, 1, ops, "v1");
  assert.deepEqual(
    next.checks.map((c) => c.stale),
    [true, false],
  );
  assert.deepEqual(
    next.items.map((i) => i.verification),
    ["stale", "passed"],
  );
  assert.equal(next.items[1].text, "SHT30 传感器");
  assert.throws(() => open().apply(key, 1, ops, "v1"), /已变化/);
  assert.equal(store.restore(key, 2, 1, "v1").version, 3);
  assert.equal(open().get(key).items[0].verification, "stale");
  assert.equal(open().get(key, 1).items[0].verification, "passed");
  assert.equal(open().history(key).length, 3);
  assert.throws(() => store.recordCheck(key, 2, {}), /版本/);
});

test("chat and panel share one-use confirmations scoped to the active project", async (t) => {
  const { RequirementWorkflow, requirementOperations } = await import("./requirement-workflow.mjs");
  const { key, open } = await fixture(t);
  const store = open(),
    trace = [];
  const p = { path: "A", kind: "existing", uuid: key };
  const session = { kind: "existing", mode: "auto" };
  const flow = new RequirementWorkflow({
    store,
    current: () => p,
    key: (p) => p.uuid,
    session: () => session,
    notify: () => {},
    audit: { append: (e) => trace.push(e) },
  });
  const first = store.initialize(key, "仪表", "0.96寸 OLED，USB 供电，SHT30 传感器", "v1");
  const ops = requirementOperations("把显示屏改成 1.3 寸，其他要求不变。", first);
  assert.equal(ops.length, 1);
  const request = { scope: "chat", projectId: key, baseVersion: 1, operations: ops };
  const draft = flow.propose(request);
  assert.equal(draft.after.items[0].text, "1.3 寸 OLED");
  assert.deepEqual(store.get(key), first);
  const confirm = { id: draft.id, confirmed: true };
  await assert.rejects(flow.confirm({ id: draft.id }, false), /确认/);
  p.path = "B";
  await assert.rejects(flow.confirm(confirm, false), /切换/);
  p.path = "A";
  session.mode = "discussion";
  await assert.rejects(flow.confirm(confirm, false), /不能修改/);
  session.mode = "auto";
  draft.after.items[0].text = "未授权替换";
  const next = await flow.confirm(confirm, false);
  assert.equal(next.items[0].text, "1.3 寸 OLED");
  assert.deepEqual(next.items.slice(1), first.items.slice(1));
  await assert.rejects(flow.confirm(confirm, false), /确认/);
  const restore = flow.propose({ projectId: key, baseVersion: 2, restoreVersion: 1 });
  const restored = await flow.confirm({ id: restore.id, confirmed: true }, true);
  assert.equal(restored.version, 3);
  assert.equal(restored.items[0].text, "0.96寸 OLED");
  assert.deepEqual(
    trace.map((e) => e.type),
    ["requirements.applied", "requirements.restored"],
  );
  const button = requirementOperations(
    "锁定屏幕和 USB，在右侧增加一个按键，用于切换摄氏度和华氏度。",
    restored,
  );
  assert.deepEqual(
    button.slice(0, 2).map((x) => x.lock.target),
    ["屏幕", "USB"],
  );
  assert.match(button[2].text, /右侧.*切换/);
  assert.deepEqual(requirementOperations("为什么使用 SHT30？", restored), []);
});
