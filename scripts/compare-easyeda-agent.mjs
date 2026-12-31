import {readFileSync} from "node:fs";
import {resolve, join} from "node:path";
import {pathToFileURL} from "node:url";
import {createRequire} from "node:module";
import {createHash} from "node:crypto";
import assert from "node:assert/strict";

const [repo, baseline, candidate] = process.argv.slice(2);
assert(candidate, "Usage: node scripts/compare-easyeda-agent.mjs <upstream> <original C3 directory> <revised C3 directory>");
const E = createRequire(import.meta.url)("../resources/easyeda/skills/easyeda-eprj3-skill/scripts/lib/eprj3.js");
const hash = data => createHash("sha256").update(data).digest("hex");
const source = resolve(repo, "extension/src/schematic-wire-topology.ts");
const moduleHash = hash(readFileSync(source, "utf8").replaceAll("\r\n","\n"));
assert.equal(moduleHash, "fcb6db94bda0c945f8928c4b2f96c5c101d8df9051f4b9d575bf5aa796297ce4", "Use the reviewed upstream topology module at 568b5437");
const {physicalWireIslands, classifyWireContact, parseObservedWireLine, wirePointOnSegment, resolvePinNetFromWires} =
  await import(pathToFileURL(source));
const read = (dir, file) => JSON.parse(readFileSync(join(dir, file), "utf8"));
const geometry = read(baseline, "geometry.json").parts;

function inspect(dir, probe) {
  const file = join(dir, "C3Climate.eprj3/sch/Schematic1/P1.esch2");
  const data = E.readLines(file).map(E.parseRecord).filter(Boolean);
  const records = type => data.filter(r => r.type === type);
  const attrs = new Map(records("ATTR").map(({body:b}) => [b.parentId + "/" + b.key, b]));
  const value = (id,key) => attrs.get(id + "/" + key)?.value;
  const wires = records("WIRE");
  const lines = Object.groupBy(records("LINE"), r => r.body.lineGroup);
  const segments = wires.flatMap(({id}) => {
    const raw = lines[id].map(({body:b}) => [b.startX,b.startY,b.endX,b.endY]);
    return parseObservedWireLine(raw).segments.map(seg => ({seg,id}));
  });
  const markers = records("COMPONENT").filter(c => value(c.id, "Global Net Name"))
    .map(c => ({x:c.body.x,y:c.body.y,net:value(c.id,"Global Net Name")}));
  const parts = new Map(records("COMPONENT").map(c => [value(c.id, "Designator"), c.body]));
  const readback = read(dir,"readback.json");
  const pins = geometry.flatMap(({ref,place,pins}) => {
    const part = parts.get(ref);
    assert(part && !part.isMirror && part.rotation === place[2], "C3 replay requires unchanged symbol orientation: "+ref);
    const observed = readback.parts.find(p => p.ref === ref).pins;
    return pins.map(({num,sheetAt,net}) => {
      const expected = net === "NC" ? "" : net;
      assert.equal(observed[num],expected,ref+"."+num+" readback vs original");
      return {pin:ref+"."+num, x:sheetAt[0]+part.x-place[0], y:sheetAt[1]+part.y-place[1],expected};
    });
  });
  assert.equal(pins.length, readback.stats.pins);
  // Derive names solely from sheet labels and markers. Pin nets are reserved for comparison.
  const evaluate = anchors => {
    const groups = physicalWireIslands(segments, anchors);
    const named = segments.map(s => ({...s,net:""}));
    const conflicts = [];
    let duplicates = 0;
    for (const group of groups) {
      const ids = [...new Set(group.map(i => segments[i].id))];
      const symbols = markers.filter(p => group.some(i => wirePointOnSegment(p,segments[i].seg)));
      const names = [...symbols.map(m => m.net), ...ids.map(id => value(id,"NET")).filter(Boolean)];
      const nets = [...new Set(names)];
      if (nets.length !== 1) conflicts.push({ids,nets});
      if (nets.length === 1 && names.length > 1) duplicates++;
      for (const i of group) named[i].net = nets.length === 1 ? nets[0] : "";
    }
    return {groups:groups.length,conflicts,duplicates,named};
  };
  const anchors = [...pins,...markers];
  const {groups,conflicts,duplicates,named} = evaluate(anchors);
  const mismatches = [];
  for (const p of pins) {
    const result = resolvePinNetFromWires(p,named);
    if (p.expected ? result.net !== p.expected : result.unresolved !== "no-touching-wire")
      mismatches.push({pin:p.pin,expected:p.expected,result});
  }
  const crosses = [];
  for (const [i,a] of named.entries()) for (const b of named.slice(i+1)) {
    if (classifyWireContact(a.seg,b.seg) !== "proper-cross") continue;
    const [v,h] = a.seg[0] === a.seg[2] ? [a,b] : [b,a];
    crosses.push({x:v.seg[0],y:h.seg[1],nets:[v.net,h.net]});
  }
  let injected;
  if (probe) {
    const point = crosses.find(p => p.x === 140 && p.y === 720);
    assert(point && point.nets.includes("GND") && point.nets.includes("VBUS"));
    injected = evaluate([...anchors,{x:point.x,y:point.y}]).conflicts;
    assert(injected.some(c => c.nets.includes("GND") && c.nets.includes("VBUS")));
  }
  const labels = wires.filter(w => attrs.get(w.id+"/NET")?.valueVisible).map(w => value(w.id,"NET"));
  const power = n => ["GND","3V3","VBUS"].includes(n);
  return {sheetSha256:hash(readFileSync(file)),readbackSha256:hash(readFileSync(join(dir,"readback.json"))),
    wires:wires.length,segments:segments.length,physicalGroups:groups,
    groundSymbols:markers.filter(m=>m.net==="GND").length,signalMarkers:markers.filter(m=>!power(m.net)).length,
    visibleSignalLabels:labels.filter(n=>!power(n)).length,visibleGroundLabels:labels.filter(n=>n==="GND").length,
    visibleSupplyLabels:labels.filter(n=>power(n)&&n!=="GND").length,
    groupsWithRepeatedNames:duplicates,conflicts,crosses,pins:pins.length,connected:pins.filter(p=>p.expected).length,
    nets:new Set(named.map(s=>s.net).filter(Boolean)).size,mismatches,injectedAnchorConflicts:injected};
}
const results = {moduleHash,geometrySha256:hash(readFileSync(join(baseline,"geometry.json"))),
  original:inspect(baseline,false),revised:inspect(candidate,true)};
console.log(JSON.stringify(results,null,2));
for (const r of [results.original,results.revised]) {
  assert.deepEqual(r.conflicts,[]);
  assert.deepEqual(r.mismatches,[]);
}
