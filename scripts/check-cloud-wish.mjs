import { readCcSwitchDatabase } from "../runtime/mm/cc-switch.mjs";
import { EasyEdaCliAdapter } from "../runtime/mm/eda.mjs";
import { EasyEdaMutationAdapter } from "../runtime/mm/eda-write.mjs";
import { WishService } from "../runtime/mm/wish.mjs";
import { Conversations } from "../runtime/mm/conversations.mjs";
import { AuditLog } from "../runtime/mm/audit.mjs";
import { manifestDirectory } from "../runtime/mm/mutation.mjs";
import { resolve, join } from "node:path";
import { homedir } from "node:os";
import { mkdtempSync, existsSync, writeFileSync } from "node:fs";
import assert from "node:assert/strict";
const [exe, model, example = "divider"] = process.argv.slice(2);
assert(
  exe && existsSync(exe) && model && ["divider", "rc"].includes(example),
  "supply EDA executable, cloud model and divider or rc",
);
const cfg = readCcSwitchDatabase(join(homedir(), ".cc-switch", "cc-switch.db"), []).entries.find(
  (x) => x.model === model && x.enabled !== false && x.base.startsWith("https://"),
);
assert(cfg, "no matching cloud model");
const root = mkdtempSync(resolve("local-data/cloud-wish-"));
console.log(root, model, example);
const eda = new EasyEdaCliAdapter(exe);
const adapter = new EasyEdaMutationAdapter(() => exe, undefined, eda);
const sessions = new Map();
const wish = new WishService({
  root,
  editor: {
    executable: () => exe,
    currentPath: () => eda.status().path || "",
    openProject: async (path) => {
      const result = await eda.openProjectPath(path);
      sessions.set(eda.selected, path);
      return result;
    },
    sessionIdsForPath: async (path) =>
      [...sessions].filter(([, p]) => p === path).map(([id]) => id),
    closeSession: async (id) => {
      await eda.closeOwnedSession(id);
      sessions.delete(id);
    },
    standardizeValues: (path, spec) => adapter.standardizeSchematicValues(path, spec),
  },
});
const scope = "agent-session:cloud-" + example;
const audit = new AuditLog({ directory: root });
const open = () =>
  new Conversations({
    file: join(root, "chat.json"),
    models: () => [cfg],
    audit,
    wish,
    ready: async () => {},
    current: () => {
      const { path = "", uuid = "" } = eda.status();
      return {
        path,
        uuid,
        kind: !path
          ? "none"
          : existsSync(join(path, ".makermind-wish.json"))
            ? "draft"
            : "existing",
      };
    },
    notify: ({ stage, message }) => console.log(new Date().toISOString(), stage, message),
  });
try {
  const chat = open();
  await chat.action({ scope, action: "home" });
  const text =
    example === "divider"
      ? "设计一个无主控的双电阻分压器，5V输入，两个10kΩ电阻，输出2.5V，使用官方标准模块。"
      : "设计一个无主控RC低通滤波器，R为10kΩ，C为100nF，使用官方标准模块。";
  chat.prepare(scope, text);
  const s = await chat.action({
    scope,
    action: "confirm",
    modelId: cfg.id,
    text,
    name: "Cloud-" + example,
  });
  assert.equal(s.stage, "generated");
  assert.equal(open().state(scope).path, s.path);
  assert.equal(open().state(scope).text, text);
  assert.equal(resolve(eda.status().path), resolve(s.path));
  const graph = await eda.projectGraph();
  const pcb = graph.boards[0].pcb;
  const evidence = {
    model,
    example,
    text,
    path: s.path,
    components: pcb.components.map((c) => [c.ref, c.value]),
    nets: pcb.nets.length,
    events: (await audit.list()).map((e) => e.type),
    fingerprint: (await manifestDirectory(s.path)).fingerprint,
  };
  writeFileSync(join(root, "evidence.json"), JSON.stringify(evidence, null, 2));
  console.log(evidence);
  assert.ok(pcb.components.length >= 2 && pcb.nets.length >= 3);
  assert.equal(evidence.events.at(-1), "wish.generated");
} finally {
  for (const id of sessions.keys()) await eda.closeOwnedSession(id).catch(() => {});
  eda.close();
}
