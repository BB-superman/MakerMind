// Read-only acceptance check for the checked-in MakerDeck Mini revision.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (path) =>
  readFileSync(new URL("../resources/product-cases/deck/" + path, import.meta.url), "utf8");
const pcb = read("设计/键盘.eprj3/pcb/PCB1.epcb2");
const bom = read("设计/物料清单.csv");
const firmware = read("固件/src/main.cpp");

function check(source) {
  const refs = new Map(),
    pads = [],
    pins = new Map();
  let board = false,
    boards = 0;
  for (const line of pcb.split(/\r?\n/)) {
    if (!/^\{"type":"(DOCHEAD|ATTR|PAD_NET)"/.test(line)) continue;
    const i = line.indexOf("||");
    if (i < 0 || line[i + 2] !== "{") continue;
    const h = JSON.parse(line.slice(0, i)),
      b = JSON.parse(line.slice(i + 2, -1));
    if (h.type === "DOCHEAD") {
      board = b.docType === "PCB";
      if (board) boards++;
    } else if (board && h.type === "PAD_NET") {
      const [, id, pad] = JSON.parse(h.id);
      pads.push({ id, pad, net: b.padNet });
    } else if (board && b.key === "Designator") {
      refs.set(b.parentId, b.value);
    } else if (b.partId === "ESP32-S3-WROOM-1-N8.1" && ["Pin Name", "Pin Number"].includes(b.key)) {
      const pin = pins.get(b.parentId) ?? {};
      pin[b.key] = b.value;
      pins.set(b.parentId, pin);
    }
  }
  assert.equal(boards, 1, "预期单 PCB 工程");
  const rows = bom
    .trim()
    .split(/\r?\n/)
    .slice(1)
    .map((row) => row.split(","));
  assert.equal(rows.length, 74, "基准版本 BOM 应有 74 个位号");
  assert.equal(new Set(refs.values()).size, 74, "PCB 位号缺失或重复");
  assert.deepEqual(
    rows.map((r) => r[0]).sort(),
    [...refs.values()].sort(),
    "BOM 与 PCB 位号不一致",
  );
  assert.equal(rows.find((r) => r[0] === "U1")?.[1], "ESP32-S3-WROOM-1-N8");
  const nets = new Map();
  for (const { id, pad, net } of pads) {
    const key = refs.get(id) + "." + pad;
    if (nets.has(key)) assert.equal(nets.get(key), net, key + " 焊盘网络冲突");
    nets.set(key, net);
  }
  const signals = [];
  for (const [name, list] of [
    ["pins", ["SW1.1", "SW2.1", "SW3.1", "SW4.1", "SW5.1", "SW6.1", "ENC1.D", "ENC2.D"]],
    ["enc", ["ENC1.A", "ENC1.B", "ENC2.A", "ENC2.B"]],
  ]) {
    const body = source.match(
      new RegExp("constexpr\\s+uint8_t\\s+" + name + "\\[\\]\\s*=\\s*\\{([0-9,\\s]+)\\}"),
    );
    assert.ok(body, "无法识别固件数组 " + name);
    const values = body[1].split(",").map(Number);
    assert.equal(values.length, list.length, name + " 数组长度发生变化");
    list.forEach((key, index) => {
      const [ref, pad] = key.split(".");
      const net = ref.startsWith("SW") ? "KEY" + ref.slice(2) : ref + (pad === "D" ? "P" : pad);
      assert.equal(nets.get(key), net, key + " 网络不符");
      const matches = [...nets].filter(([k, n]) => k.startsWith("U1.") && n === net);
      assert.equal(matches.length, 1, net + " 必须对应一个 U1 焊盘");
      const target = matches[0][0];
      const pin = [...pins.values()].find((p) => p["Pin Number"] === target.slice(3));
      assert.equal(
        pin?.["Pin Name"],
        "IO" + values[index],
        net + " 与固件 " + name + "[" + index + "] 不符",
      );
      signals.push({ key, net, target, gpio: values[index], source: name + "[" + index + "]" });
    });
  }
  assert.equal(new Set(signals.map((s) => s.gpio)).size, 12, "输入 GPIO 重复");
  return { case: "MakerDeck Mini", references: rows.length, signals };
}

const result = check(firmware);
if (process.argv.includes("--self-test")) {
  const changed = firmware.replace(/(pins\[\]\s*=\s*\{)1,2,/, (_, start) => start + "2,1,");
  assert.throws(() => check(changed), /KEY1 与固件/);
  console.log("已拦截模拟故障：KEY1 与 KEY2 的固件引脚互换。原文件未修改。");
} else if (process.argv.includes("--json")) {
  console.log(JSON.stringify(result, null, 2));
} else {
  console.table(result.signals);
  console.log("通过：74 个 PCB / BOM 位号一致，12 路输入与固件一致。未检查铜线连通、DRC 或实物。");
}
