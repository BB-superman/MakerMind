// Checks are cumulative. A signal routed before pouring is not proof of a ground return.
const placement = ["locks", "geometry", "process"];
const prePour = [...placement, "signalsConnected", "noShorts"];
const postPour = [...prePour, "groundConnected", "noIslands"];
const stages = {
  placement, prePour, postPour,
  final: [...postPour, "reopened", "netMatch", "drc", "independent"]
};
export const weights = Object.freeze({
  electrical: 18, placement: 15, routing: 15, power: 12, manufacturing: 10,
  signal: 8, space: 7, visual: 7, thermal: 5, maintenance: 3
});

// Supply only checks measured on this revision. notApplicable names metrics, never gates.
export function evaluateCandidate({id, stage, fingerprint, checks = {}, metrics = {}, notApplicable = [], pathReview}) {
  if (!Object.hasOwn(stages, stage)) throw new RangeError("Unknown evaluation stage");
  const excluded = new Set(notApplicable);
  for (const key of excluded) {
    if (!Object.hasOwn(weights, key)) throw new RangeError("Unknown metric: " + key);
  }
  const blockers = [], missing = [], values = {};
  for (const key of stages[stage]) {
    if (checks[key] === false) blockers.push(key);
    else if (checks[key] !== true) missing.push(key);
  }
  const gatesPassed = !blockers.length && !missing.length;
  let totalWeight = 0, weighted = 0, knownWeight = 0;
  for (const [key, weight] of Object.entries(weights)) {
    if (excluded.has(key)) continue;
    totalWeight += weight;
    const value = metrics[key];
    if (!Number.isFinite(value) || value < 0 || value > 100) {
      missing.push(key);
      values[key] = null;
      continue;
    }
    values[key] = value;
    weighted += weight * value;
    knownWeight += weight;
  }
  if (!totalWeight) throw new RangeError("At least one applicable metric required");
  // Geometry alone cannot establish routability. Keep it visible as a diagnostic.
  if (pathReview !== undefined) {
    if (!pathReview?.segments || !pathReview.viaCounts) missing.push("pathGeometry");
    if (checks.routability !== true) missing.push("routability");
    if (pathReview?.findings?.length && checks.pathsReviewed !== true) missing.push("pathsReviewed");
  }
  const reviewComplete = pathReview === undefined || !missing.length;
  const score = reviewComplete && knownWeight === totalWeight ? weighted / totalWeight : null;
  return {
    id, stage, fingerprint, gatesPassed, passed: gatesPassed && score !== null,
    blockers, missing, metrics: values, notApplicable: [...excluded].sort(),
    ...(pathReview !== undefined ? {pathReview, geometryOnly:checks.routability !== true} : {}),
    score, knownWeight, totalWeight, productionEligible: false
  };
}

// Sort evaluated candidates best first. Never pick a winner without checking passed.
export function compareCandidates(a, b) {
  if (!a.fingerprint || a.fingerprint !== b.fingerprint || a.stage !== b.stage ||
      a.notApplicable.join() !== b.notApplicable.join()) {
    throw new Error("Different evaluation stage, scope or applicable metrics");
  }
  // A high diagnostic score cannot outrank a measured pass. Failed entries stay
  // in input order when their evidence has the same number of gaps and failures.
  return Number(b.passed) - Number(a.passed) ||
    a.blockers.length - b.blockers.length ||
    Number(b.gatesPassed) - Number(a.gatesPassed) ||
    a.missing.length - b.missing.length ||
    (a.passed ? b.score - a.score : 0);
}
