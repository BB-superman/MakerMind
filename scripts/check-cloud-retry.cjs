const { _electron } = require("../desktop/node_modules/playwright");
const fs = require("node:fs"),
  path = require("node:path"),
  assert = require("node:assert/strict");
const [exe, original, model] = process.argv.slice(2);
assert(
  exe && original && model,
  "Supply test executable, second engineering project and cloud model",
);
const root = fs.mkdtempSync(path.resolve("local-data/cloud-retry-")),
  profile = path.join(root, "profile");
console.log(root);
(async () => {
  const { manifestDirectory } = await import("../runtime/mm/mutation.mjs");
  const hash = async (p) => (await manifestDirectory(p)).fingerprint;
  const before = await hash(original);
  const other = path.join(root, "B.eprj3");
  fs.cpSync(original, other, { recursive: true });
  const app = await _electron.launch({
    executablePath: path.resolve(exe),
    args: ["--user-data-dir=" + profile],
    env: { ...process.env, ORCA_BACKGROUND_LAUNCH: "1" },
    timeout: 60000,
  });
  try {
    assert.equal(await app.evaluate(({ app }) => app.getPath("userData")), profile);
    const page = await app.firstWindow();
    await page.waitForFunction(() => typeof window.makerMind === "function");
    const call = (op, args = {}) =>
      page.evaluate(([op, args]) => window.makerMind(op, args), [op, args]);
    await page.getByText("稍后设置", { exact: true }).first().click({ timeout: 90000 });
    await page.getByText("分压器", { exact: true }).first().waitFor({ timeout: 150000 });
    await call("import-cc-switch", {
      path: path.join(require("os").homedir(), ".cc-switch", "cc-switch.db"),
    });
    const cfg = (await call("status")).models.find(
      (m) => m.enabled && m.model === model && m.base.startsWith("https://"),
    );
    assert.ok(cfg);
    const scope = "agent-session:cloud-rc",
      text = "设计一个无主控 RC 低通滤波器，10kΩ 电阻和 100nF 电容，使用官方模块。";
    const action = (action, args = {}) => call("chat-session", { scope, action, ...args });
    await action("home");
    await call("chat-prepare", { scope, text });
    const begin = () => action("confirm", { text, modelId: cfg.id, name: "RC-Lowpass" });
    const waitForAuthoring = async () => {
      for (let i = 0; i < 420; i++) {
        const s = await action("get");
        if (s.stage === "authoring") return s;
        if (s.stage === "failed") throw Error(s.message);
        await page.waitForTimeout(500);
      }
      throw Error("authoring timeout");
    };
    const launch = begin();
    const first = await waitForAuthoring();
    await action("cancel", { taskId: first.taskId });
    const stopped = await launch;
    assert.equal(stopped.stage, "cancelled");
    assert.equal(stopped.text, text);
    const draft = await hash(first.path);
    console.log("cancelled", first.taskId, draft);
    const retry = begin();
    const next = await waitForAuthoring();
    assert.equal(next.path, first.path);
    assert.notEqual(next.taskId, first.taskId);
    console.log("retry", next.taskId);
    await call("open-project", { path: other });
    const mid = await action("get");
    console.log("switch", mid.stage, mid.running);
    assert.equal(mid.running, true);
    assert.equal(mid.path, first.path);
    assert.equal((await call("status")).path, other);
    const end = await retry;
    console.log("result", end.stage, end.message, end.path);
    assert.equal((await call("status")).path, other);
    assert.equal(await hash(other), before);
    assert.equal(end.stage, "generated");
    assert.equal(end.taskId, next.taskId);
    assert.equal(end.text, text);
    assert.notEqual(end.path, other);
    assert.notEqual(end.path, first.path);
    console.log("PASS", await hash(end.path));
  } finally {
    await app.evaluate(({ app }) => app.exit(0)).catch(() => {});
    assert.equal(await hash(original), before);
    console.log("original unchanged", before);
  }
})().catch((e) => {
  console.error(e.message.slice(0, 300));
  process.exitCode = 1;
});
