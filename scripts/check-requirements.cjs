const { _electron } = require("../desktop/node_modules/playwright");
const fs = require("node:fs"),
  path = require("node:path"),
  assert = require("node:assert/strict");
const [exe, original] = process.argv.slice(2);
assert(exe && original, "Supply executable and M1 fixture");
const root = fs.mkdtempSync(path.resolve("local-data/m12-test-")),
  profile = path.join(root, "profile");
console.log(root);
(async () => {
  const { manifestDirectory } = await import("../runtime/mm/mutation.mjs");
  const hash = async (p) => (await manifestDirectory(p)).fingerprint;
  const before = await hash(original);
  const copy = path.join(root, "A.eprj3");
  fs.cpSync(original, copy, { recursive: true });
  const app = await _electron.launch({
    executablePath: path.resolve(exe),
    args: ["--user-data-dir=" + profile],
    env: { ...process.env, ORCA_BACKGROUND_LAUNCH: "1" },
    timeout: 60000,
  });
  const pid = app.process().pid;
  try {
    assert.equal(await app.evaluate(({ app }) => app.getPath("userData")), profile);
    const page = await app.firstWindow();
    page.setDefaultTimeout(18000);
    await page.waitForFunction(() => typeof window.makerMind === "function");
    const call = (op, args = {}) =>
      page.evaluate(([op, args]) => window.makerMind(op, args), [op, args]);
    const snap = async (label) => page.screenshot({ path: path.join(root, label + ".png") });
    const button = (name) => page.getByRole("button", { name, exact: true }).first();
    await page.getByText("稍后设置", { exact: true }).first().click({ timeout: 90000 });
    await page.getByText("分压器", { exact: true }).first().waitFor({ timeout: 150000 });
    await call("open-project", { path: copy });
    const get = () => call("requirements_get");
    assert.equal((await get()).version, 0);
    await page.locator("[data-app-rail-item=mmRequirements]").click();
    const input = page.getByLabel("需求内容", { exact: true });
    await input.fill("0.96寸 OLED");
    await button("预览新增").click();
    await button("确认需求变更").waitFor();
    assert.equal((await get()).version, 0);
    await snap("preview");
    await button("确认需求变更").click();
    await page.getByText("0.96寸 OLED", { exact: true }).first().waitFor();
    assert.equal((await get()).version, 1);
    const scope = "agent-session:acceptance12";
    await call("chat-session", { scope, action: "get" });
    await call("chat-prepare", { scope, text: "把显示屏改成 1.3 寸，其他要求不变。" });
    const { requirementDraft } = await call("chat-session", { scope, action: "get" });
    assert.ok(requirementDraft);
    await call("requirements_apply", { id: requirementDraft.id, confirmed: true });
    assert.equal((await get()).items[0].text, "1.3 寸 OLED");
    await button("版本历史").click();
    await page.locator("summary").filter({ hasText: "V1" }).first().click();
    await button("对比并恢复").click();
    await button("确认恢复").click();
    await page.getByText("0.96寸 OLED", { exact: true }).first().waitFor();
    assert.equal((await get()).version, 3);
    console.log("preview, confirm, chat edit and restore passed");
    await page.getByLabel("需求类别").selectOption("lock");
    await page.getByLabel("锁定类型").selectOption("position");
    await page.getByLabel("锁定对象").fill("R1");
    await input.fill("R1 位置固定");
    await button("预览新增").click();
    await button("确认需求变更").click();
    await page.getByText("R1 位置固定", { exact: true }).first().waitFor();
    assert.equal((await get()).version, 4);
    await snap("locked");
    await assert.rejects(
      call("mutation:propose", {
        operation: { kind: "pcb.moveComponentBy", ref: "R1", dx: 10, dy: 5 },
      }),
      /锁定对象 R1/,
    );
    assert.equal(await hash(copy), before);
    console.log("PASS real EDA lock", before);
  } finally {
    await app.evaluate(({ app }) => app.exit(0)).catch(() => {});
    if (app.process().exitCode === null) app.process().kill();
    assert.equal(await hash(original), before);
    console.log("original unchanged", pid, before);
  }
})().catch((e) => {
  console.error(e.message.slice(0, 600));
  process.exitCode = 1;
});
