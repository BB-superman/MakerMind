import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, writeFile, rm, symlink } from "node:fs/promises";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { publishVerifiedProject } from "./wish.mjs";
import { manifestDirectory } from "./mutation.mjs";

async function fixture(t) {
  const root = await mkdtemp(join(tmpdir(), "mm-publish-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const source = join(root, "build.eprj3");
  const target = join(root, "result.eprj3");
  await mkdir(join(source, "PCB"), { recursive: true });
  await writeFile(join(source, "PCB", "board"), "verified");
  return { source, target, controller: new AbortController() };
}
function busy() {
  throw Object.assign(Error("busy"), { code: "EBUSY" });
}
test("an open EDA handle permits only a byte-identical fallback publication", async (t) => {
  const { source, target, controller } = await fixture(t);
  const before = await manifestDirectory(source);
  await publishVerifiedProject(source, target, controller.signal, busy);
  assert.deepEqual(await manifestDirectory(target), before);
  assert.deepEqual(await manifestDirectory(source), before);
  await assert.rejects(publishVerifiedProject(source, target, controller.signal), /已存在/);
  assert.deepEqual(await manifestDirectory(target), before);
});
test("aborted publication leaves no visible project", async (t) => {
  const { source, target, controller } = await fixture(t);
  await assert.rejects(
    publishVerifiedProject(source, target, controller.signal, () => {
      controller.abort();
      busy();
    }),
    { name: "AbortError" },
  );
  assert.equal(existsSync(target), false);
  assert.ok(existsSync(source));
});
test("a linked project is never copied to work around a locked directory", async (t) => {
  const { source, target, controller } = await fixture(t);
  await symlink(join(source, "PCB"), join(source, "linked"), "junction");
  await assert.rejects(publishVerifiedProject(source, target, controller.signal, busy), /符号链接/);
  assert.equal(existsSync(target), false);
});
