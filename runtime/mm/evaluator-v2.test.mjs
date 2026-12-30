import test from "node:test";
import assert from "node:assert/strict";
import {weights, evaluateCandidate, compareCandidates} from "../../resources/easyeda/skills/makermind-hardware/scripts/evaluator-v2.mjs";

const gates = ["locks", "geometry", "process", "signalsConnected", "noShorts",
  "groundConnected", "noIslands", "reopened", "netMatch", "drc", "independent"];
const checks = Object.fromEntries(gates.map(key => [key, true]));
const metrics = Object.fromEntries(Object.keys(weights).map(key => [key, 100]));
const run = options => evaluateCandidate({stage: "final", fingerprint: "board-a", checks, metrics, ...options});

for (const [stage, count] of Object.entries({placement: 3, prePour: 5, postPour: 7, final: 11})) {
  test(stage + " requires exactly the cumulative gates", () => {
    const measured = Object.fromEntries(gates.slice(0, count).map(key => [key, true]));
    const result = run({stage, checks: measured});
    assert.equal(result.passed, true);
    assert.equal(result.productionEligible, false);
    for (const key of Object.keys(measured)) {
      const fail = run({stage, checks: {...measured, [key]: false}});
      assert.deepEqual(fail.blockers, [key]);
      assert.equal(fail.passed, false);
      const unknown = run({stage, checks: {...measured, [key]: undefined}});
      assert.deepEqual(unknown.missing, [key]);
      assert.equal(unknown.passed, false);
    }
  });
}

test("unknown measurements keep their weight, only explicit exclusions redistribute it", () => {
  assert.equal(run({}).totalWeight, 100);
  assert.equal(run({metrics: {...metrics, electrical: 0}}).score, 82);
  for (const thermal of [undefined, null, -1, 101, NaN, Infinity, "100"]) {
    const result = run({metrics: {...metrics, thermal}});
    assert.equal(result.knownWeight, 95);
    assert.equal(result.totalWeight, 100);
    assert.equal(result.score, null);
    assert.equal(result.passed, false);
    assert.deepEqual(result.missing, ["thermal"]);
  }
  const reduced = run({metrics: {...metrics, thermal: null, power: 0}, notApplicable: ["thermal"]});
  assert.equal(reduced.score, 8300 / 95);
  assert.equal(reduced.passed, true);
  assert.throws(() => run({notApplicable: ["drc"]}), RangeError);
  assert.throws(() => run({notApplicable: Object.keys(weights)}), RangeError);
  assert.throws(() => run({stage: "prototype"}), RangeError);
});

test("score ranks eligible peers only, failed DRC cannot win with perfect metrics", () => {
  const a = run({id: "a", checks: {...checks, drc: false}});
  const b = run({id: "b", metrics: {...metrics, placement: 0}});
  const c = run({id: "c", metrics: {...metrics, power: 0}});
  const d = run({id: "d", metrics: {}});
  assert.deepEqual([a,b,c,d].sort(compareCandidates).map(x => x.id), ["c","b","d","a"]);
  assert.equal(compareCandidates(c, c), 0);
  for (const opts of [{fingerprint: "board-b"}, {stage: "prePour"}, {notApplicable: ["signal"]}]) {
    assert.throws(() => compareCandidates(a, run(opts)), /Different/);
  }
  const unbound = run({fingerprint: undefined});
  assert.throws(() => compareCandidates(unbound, unbound), /Different/);
});
