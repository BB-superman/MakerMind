import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm, mkdir, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { RequirementsStore, requirementProjectId } from "./requirements.mjs";
import { manifestDirectory } from "./mutation.mjs";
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
