import { readCcSwitchDatabase } from "../runtime/mm/cc-switch.mjs";
import { gateway } from "../runtime/mm/model.mjs";
import { Conversations } from "../runtime/mm/conversations.mjs";
import { join } from "node:path";
import { mkdtempSync } from "node:fs";
import { tmpdir, homedir } from "node:os";
import assert from "node:assert/strict";
const selected = process.argv.slice(2);
if (!selected.length)
  throw Error("请指定用于云端验收的模型名称。仅发送内置公开案例及该模型在本次测试中的回复。");
let failures = 0;
const entries = readCcSwitchDatabase(join(homedir(), ".cc-switch", "cc-switch.db"), []).entries;
const root = mkdtempSync(join(tmpdir(), "mm-cloud-"));
const prompts = [
  "我想做一个桌面温湿度计。每轮请在100字内汇总需求。",
  "使用 USB 供电，OLED 显示，不需要联网。",
  "传感器换成 SHT30。请用一句话复述所有要求。",
];
for (const model of selected) {
  const cfg = entries.find(
    (x) => x.model === model && x.enabled !== false && x.base.startsWith("https://"),
  );
  if (!cfg) {
    console.error(model, "无启用的 HTTPS 配置");
    failures++;
    continue;
  }
  const scope = "agent-session:" + model;
  const conversations = new Conversations({
    file: join(root, model + ".json"),
    current: () => ({ kind: "none", path: "", uuid: "" }),
    notify() {},
  });
  const g = await gateway(
    () => [cfg],
    {},
    async (_, text) => text.startsWith("包含历史回复"),
    { conversations },
  );
  const messages = [];
  try {
    for (const text of prompts) {
      const id = conversations.prepare(scope, text);
      const tag = String.fromCodePoint(
        0xe0001,
        ...Array.from(id, (c) => 0xe0000 + c.charCodeAt(0)),
        0xe007f,
      );
      messages.push({ role: "user", content: text + tag });
      const started = Date.now();
      const r = await fetch(g.url + "/" + cfg.id + "/v1/chat/completions", {
        method: "POST",
        headers: { Authorization: "Bearer " + g.token, "Content-Type": "application/json" },
        body: JSON.stringify({ model, messages, stream: false }),
        signal: AbortSignal.timeout(90000),
      });
      const data = await r.json();
      const content = data.choices?.[0]?.message?.content;
      console.log(
        model,
        text,
        r.status,
        Date.now() - started,
        content?.length,
        content?.slice(0, 170),
      );
      assert.ok(content);
      assert.equal(conversations.requests.size, 0);
      messages.push({ role: "assistant", content });
    }
    const reply = messages.at(-1).content;
    const last = reply.split(/\n\s*(?:\*\*|#+\s*)?待确认[：:]/u)[0];
    assert.doesNotMatch(reply, /回复.{0,8}确认/);
    assert.ok(
      /USB/i.test(last) &&
        /OLED/i.test(last) &&
        /SHT30/i.test(last) &&
        /不.*联网|无需.*网|离线|无联网/.test(last),
    );
    assert.doesNotMatch(last, /Arduino|ESP32|每\s*2\s*秒|无外壳|无按键|回复.{0,8}确认/i);
    assert.equal(conversations.state(scope).text, prompts.join("\n"));
    await conversations.action({ scope, action: "mode", mode: "discussion" });
    await assert.rejects(
      conversations.action({
        scope,
        action: "confirm",
        name: "test",
        text: prompts[0],
        modelId: cfg.id,
      }),
      /不允许/,
    );
    console.log(model, "PASS");
  } catch (e) {
    failures++;
    console.log(model, "FAIL", e.name, e.code || "");
  } finally {
    g.server.close();
  }
}
if (failures) process.exitCode = 1;
