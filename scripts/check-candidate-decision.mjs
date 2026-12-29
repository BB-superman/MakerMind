import { EasyEdaCliAdapter } from "../runtime/mm/eda.mjs";
import { EasyEdaMutationAdapter } from "../runtime/mm/eda-write.mjs";
import { MutationService, manifestDirectory } from "../runtime/mm/mutation.mjs";
import { cp, mkdtemp, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import assert from "node:assert/strict";
const [exe, original] = process.argv.slice(2);
assert(exe && original, "Provide executable and M1 fixture");
const root = await mkdtemp(resolve("local-data/decide-"));
const source = join(root, "fixture.eprj3");
const hash = async (p) => (await manifestDirectory(p)).fingerprint;
const before = await hash(original);
await cp(original, source, { recursive: true });
const eda = new EasyEdaCliAdapter(exe);
const adapter = new EasyEdaMutationAdapter(() => exe, undefined, eda);
const create = () => new MutationService({ root: join(root, "transactions"), adapter });
const service = create();
const ids = new Set();
const open = async (p) => {
  const result = await eda.openProjectPath(p);
  ids.add(eda.selected);
  return result;
};
const current = () => eda.status().path;
const evidence = [];
console.log(root, before);
try {
  await open(source);
  for (const decision of ["discard", "accept"]) {
    const plan = await service.propose({
      sourcePath: source,
      operation: { kind: "schematic.setComponentName", ref: "R1", expected: "10k", value: "20k" },
    });
    console.log(decision, "proposed", plan.id);
    const verified = await service.apply(plan.id);
    assert.equal(verified.state, "verified");
    const fingerprint = await hash(verified.candidatePath);
    assert.notEqual(fingerprint, before);
    const result = await service.decide(plan.id, decision, current, open);
    assert.equal((await create().get(plan.id)).decision, decision);
    assert.equal(resolve(current()), resolve(result.path));
    assert.equal(await hash(result.path), decision === "accept" ? fingerprint : before);
    assert.equal(await hash(source), before);
    assert.equal(await hash(original), before);
    evidence.push({ id: plan.id, decision, path: result.path, fingerprint, original: before });
    await writeFile(join(root, "decisions.json"), JSON.stringify(evidence, null, 2));
    console.log("verified", decision, result.path);
  }
} finally {
  for (const id of ids) await eda.closeOwnedSession(id).catch(() => {});
  eda.close();
  assert.equal(await hash(original), before);
  console.log("original intact", before);
}
