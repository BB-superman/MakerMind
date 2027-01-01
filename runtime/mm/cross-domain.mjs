import { execFile } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import {
  mkdir,
  readFile,
  readdir,
  rename,
  rm,
  stat,
  writeFile,
} from "node:fs/promises";
import { homedir } from "node:os";
import { delimiter, join, resolve } from "node:path";
import { promisify } from "node:util";
import { normalizeProjectGraph } from "./review.mjs";

const execFileAsync = promisify(execFile);
const MIL_TO_MM = 0.0254;
const SAFE_REF = /^[A-Za-z][A-Za-z0-9_.-]{0,39}$/;
const SAFE_ID = /^[A-Za-z0-9_.:-]{1,80}$/;
const SAFE_NAME = /^[^\\/:*?"<>|\x00-\x1f]{1,100}$/;
const SAFE_NET = /^[A-Za-z+_][A-Za-z0-9+_.-]{0,79}$/;
const SAFE_ENV = /^[A-Za-z0-9_.-]{1,60}$/;
const SAFE_VERSION = /^\d+\.\d+\.\d+$/;
const SIGNALS = new Set(["unit-toggle", "i2c-sda", "i2c-scl"]);
const LOCK_FIELDS = new Set(["x", "y", "rotation", "footprint"]);
const MAX_VERSIONS = 60;

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function errorWithCode(code, message, detail) {
  const error = Error(message);
  error.code = code;
  if (detail !== undefined) error.detail = detail;
  return error;
}

function cleanText(value, max = 300) {
  return typeof value === "string"
    ? value.replace(/\s+/g, " ").trim().slice(0, max)
    : "";
}

function stable(value) {
  if (Array.isArray(value)) return value.map(stable);
  if (!value || typeof value !== "object") return value;
  return Object.fromEntries(
    Object.keys(value)
      .sort()
      .map((key) => [key, stable(value[key])]),
  );
}

function hashValue(value) {
  return createHash("sha256")
    .update(JSON.stringify(stable(value)))
    .digest("hex");
}

function sha256(buffer) {
  return createHash("sha256").update(buffer).digest("hex");
}

async function atomicWrite(path, value) {
  await mkdir(resolve(path, ".."), { recursive: true });
  await writeFile(path + ".tmp", value, "utf8");
  await rename(path + ".tmp", path);
}

function assertObject(value, message) {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw errorWithCode("INVALID_INPUT", message);
  }
  return value;
}

function assertAllowedKeys(value, allowed, label) {
  const unknown = Object.keys(value).filter((key) => !allowed.has(key));
  if (unknown.length) {
    throw errorWithCode(
      "INVALID_INPUT",
      `${label} 包含未允许字段：${unknown.join("、")}`,
    );
  }
}

function numberInRange(value, name, min, max) {
  const number = Number(value);
  if (!Number.isFinite(number) || number < min || number > max) {
    throw errorWithCode("INVALID_INPUT", `${name} 必须是 ${min} 到 ${max} 之间的数值`);
  }
  return number;
}

function sameNumber(left, right, tolerance = 1e-3) {
  return Math.abs(Number(left) - Number(right)) <= tolerance;
}

function semanticGraph(raw) {
  if (
    raw &&
    typeof raw === "object" &&
    raw.schemaVersion === 1 &&
    Array.isArray(raw.pcbBoards) &&
    Array.isArray(raw.components)
  ) {
    return clone(raw);
  }
  return normalizeProjectGraph(raw);
}

function graphFingerprint(graph, config, locks) {
  return hashValue({
    projectUuid: graph.project?.uuid || "",
    boards: graph.pcbBoards.map((board) => ({
      id: board.boardId,
      name: board.name,
      bounds: board.bounds,
      outline: board.outline,
      units: board.units || "mil",
      components: board.components
        .map((component) => ({
          ref: component.ref,
          name: component.name || "",
          footprint: component.footprint || "",
          x: component.x,
          y: component.y,
          rotation: component.rotation || 0,
          layer: component.layer || 0,
        }))
        .sort((left, right) => left.ref.localeCompare(right.ref)),
      nets: board.nets.map((net) => net.name).sort(),
    })),
    pins: graph.components
      .map((component) => ({
        ref: component.ref,
        footprint: component.footprint || "",
        pins: (component.pins || [])
          .map((pin) => ({
            number: pin.number,
            name: pin.name || "",
            net: pin.net || "",
          }))
          .sort((left, right) => left.number.localeCompare(right.number)),
      }))
      .sort((left, right) => left.ref.localeCompare(right.ref)),
    config,
    locks,
  });
}

export function discoverPlatformio({
  env = process.env,
  home = homedir(),
  exists = existsSync,
} = {}) {
  const bundled = resolve(import.meta.dirname, "../../engineering-tools/pio");
  const python = join(bundled, "python3", "python.exe");
  if (!env.MAKERMIND_PLATFORMIO && exists(python)) {
    return {
      available: true, path: python, source: "bundled",
      args: ["-m", "platformio"],
      env: { PLATFORMIO_CORE_DIR: bundled, PYTHONNOUSERSITE: "1" }
    };
  }
  const candidates = [];
  const add = (path, source) => {
    if (typeof path === "string" && path.trim()) {
      candidates.push({ path: resolve(path.trim()), source });
    }
  };
  add(env.MAKERMIND_PLATFORMIO, "env:MAKERMIND_PLATFORMIO");
  const pathValue = env.PATH || env.Path || "";
  for (const directory of pathValue.split(delimiter).filter(Boolean)) {
    add(join(directory, process.platform === "win32" ? "platformio.exe" : "platformio"), "PATH");
    add(join(directory, "platformio"), "PATH");
    add(join(directory, "pio.exe"), "PATH");
    add(join(directory, "pio"), "PATH");
  }
  add(
    join(home, ".platformio", "penv", "Scripts", "platformio.exe"),
    "user-home:.platformio",
  );
  add(join(home, ".platformio", "penv", "bin", "platformio"), "user-home:.platformio");
  const found = candidates.find((candidate) => exists(candidate.path));
  return found
    ? { available: true, ...found }
    : { available: false, path: "", source: "not-found" };
}

function resolveBounds(board) {
  if (board?.bounds) {
    const minX = Number(board.bounds.minX);
    const minY = Number(board.bounds.minY);
    const maxX = Number(board.bounds.maxX);
    const maxY = Number(board.bounds.maxY);
    if (
      [minX, minY, maxX, maxY].every(Number.isFinite) &&
      maxX > minX &&
      maxY > minY
    ) {
      return { minX, minY, maxX, maxY };
    }
  }
  const points = (Array.isArray(board?.outline) ? board.outline : []).flat();
  if (points.length >= 3) {
    const xs = points.map((point) => Number(point?.[0])).filter(Number.isFinite);
    const ys = points.map((point) => Number(point?.[1])).filter(Number.isFinite);
    if (xs.length >= 3 && ys.length >= 3) {
      const bounds = {
        minX: Math.min(...xs),
        minY: Math.min(...ys),
        maxX: Math.max(...xs),
        maxY: Math.max(...ys),
      };
      if (bounds.maxX > bounds.minX && bounds.maxY > bounds.minY) return bounds;
    }
  }
  return null;
}

export function extractBoardGeometry(graphInput) {
  const graph = semanticGraph(graphInput);
  const board =
    graph.pcbBoards.find((candidate) => resolveBounds(candidate)) || null;
  if (!board) {
    throw errorWithCode(
      "BOARD_OUTLINE_UNAVAILABLE",
      "当前工程没有可用的 PCB 板框，无法建立结构与固件约束",
    );
  }
  const bounds = resolveBounds(board);
  const scale = board.units === "mm" ? 1 : MIL_TO_MM;
  const widthMm = (bounds.maxX - bounds.minX) * scale;
  const depthMm = (bounds.maxY - bounds.minY) * scale;
  const byRef = new Map();
  const components = board.components.map((component) => {
    const ref = String(component.ref || "").toUpperCase();
    const x = Number(component.x);
    const y = Number(component.y);
    const record = {
      ...component,
      ref,
      x: Number.isFinite(x) ? x : 0,
      y: Number.isFinite(y) ? y : 0,
      rotation: Number(component.rotation) || 0,
      xMm: (Number.isFinite(x) ? x - bounds.minX : 0) * scale,
      yMm: (Number.isFinite(y) ? y - bounds.minY : 0) * scale,
    };
    const list = byRef.get(ref) || [];
    list.push(record);
    byRef.set(ref, list);
    return record;
  });
  return {
    graph,
    board,
    bounds,
    scale,
    widthMm,
    depthMm,
    components,
    byRef,
    component(ref) {
      const matches = byRef.get(String(ref || "").toUpperCase()) || [];
      if (!matches.length) {
        throw errorWithCode("COMPONENT_NOT_FOUND", `PCB 中找不到器件 ${ref}`);
      }
      if (matches.length > 1) {
        throw errorWithCode("DUPLICATE_COMPONENT", `PCB 中位号 ${ref} 不唯一`);
      }
      return matches[0];
    },
  };
}

function pinCandidates(graph, ref, pinNumber) {
  const normalizedRef = String(ref || "").toUpperCase();
  const normalizedPin = String(pinNumber ?? "").trim();
  const out = [];
  for (const component of graph.components || []) {
    if (String(component.ref || "").toUpperCase() !== normalizedRef) continue;
    for (const pin of component.pins || []) {
      if (String(pin.number ?? "").trim() === normalizedPin) {
        out.push({
          ref: normalizedRef,
          pin: normalizedPin,
          name: String(pin.name || ""),
          net: String(pin.net || ""),
          pageName: String(component.pageName || ""),
        });
      }
    }
  }
  return out;
}

function findPinOnNet(graph, ref, pinNumber, net) {
  const candidates = pinCandidates(graph, ref, pinNumber);
  const match = candidates.find((pin) => pin.net === net) || null;
  return {
    match,
    candidates,
    actualNets: [...new Set(candidates.map((pin) => pin.net).filter(Boolean))],
  };
}

function findAnyPinOnNet(graph, ref, net) {
  const normalizedRef = String(ref || "").toUpperCase();
  const matches = [];
  for (const component of graph.components || []) {
    if (String(component.ref || "").toUpperCase() !== normalizedRef) continue;
    for (const pin of component.pins || []) {
      if (String(pin.net || "") === net) {
        matches.push({
          ref: normalizedRef,
          pin: String(pin.number ?? ""),
          name: String(pin.name || ""),
          net,
          pageName: String(component.pageName || ""),
        });
      }
    }
  }
  return matches;
}

function defaultEnclosure() {
  return {
    marginMm: 4,
    wallMm: 2.4,
    baseThicknessMm: 2,
    lidThicknessMm: 2.4,
    pcbThicknessMm: 1.6,
    standoffHeightMm: 3,
    topClearanceMm: 6,
    standoffOuterDiameterMm: 6,
    standoffHoleDiameterMm: 3.2,
    cutoutEdgeClearanceMm: 0.8,
    standoffRefs: [],
    cutouts: [],
    componentHeights: [],
  };
}

function normalizeEnclosure(raw, geometry, findings) {
  const input = raw === undefined || raw === null ? {} : assertObject(raw, "外壳约束格式无效");
  assertAllowedKeys(
    input,
    new Set([
      "marginMm",
      "wallMm",
      "baseThicknessMm",
      "lidThicknessMm",
      "pcbThicknessMm",
      "standoffHeightMm",
      "topClearanceMm",
      "standoffOuterDiameterMm",
      "standoffHoleDiameterMm",
      "cutoutEdgeClearanceMm",
      "standoffRefs",
      "cutouts",
      "componentHeights",
    ]),
    "外壳约束",
  );
  const defaults = defaultEnclosure();
  const enclosure = {
    marginMm: numberInRange(input.marginMm ?? defaults.marginMm, "marginMm", 2, 20),
    wallMm: numberInRange(input.wallMm ?? defaults.wallMm, "wallMm", 0.8, 6),
    baseThicknessMm: numberInRange(
      input.baseThicknessMm ?? defaults.baseThicknessMm,
      "baseThicknessMm",
      0.8,
      10,
    ),
    lidThicknessMm: numberInRange(
      input.lidThicknessMm ?? defaults.lidThicknessMm,
      "lidThicknessMm",
      0.8,
      10,
    ),
    pcbThicknessMm: numberInRange(
      input.pcbThicknessMm ?? defaults.pcbThicknessMm,
      "pcbThicknessMm",
      0.4,
      6,
    ),
    standoffHeightMm: numberInRange(
      input.standoffHeightMm ?? defaults.standoffHeightMm,
      "standoffHeightMm",
      0,
      20,
    ),
    topClearanceMm: numberInRange(
      input.topClearanceMm ?? defaults.topClearanceMm,
      "topClearanceMm",
      1,
      40,
    ),
    standoffOuterDiameterMm: numberInRange(
      input.standoffOuterDiameterMm ?? defaults.standoffOuterDiameterMm,
      "standoffOuterDiameterMm",
      2,
      20,
    ),
    standoffHoleDiameterMm: numberInRange(
      input.standoffHoleDiameterMm ?? defaults.standoffHoleDiameterMm,
      "standoffHoleDiameterMm",
      0.8,
      16,
    ),
    cutoutEdgeClearanceMm: numberInRange(
      input.cutoutEdgeClearanceMm ?? defaults.cutoutEdgeClearanceMm,
      "cutoutEdgeClearanceMm",
      0,
      10,
    ),
    standoffRefs: [],
    cutouts: [],
    componentHeights: [],
  };
  if (enclosure.standoffHoleDiameterMm >= enclosure.standoffOuterDiameterMm) {
    throw errorWithCode("INVALID_INPUT", "固定柱孔径必须小于外径");
  }

  const rawRefs = Array.isArray(input.standoffRefs)
    ? input.standoffRefs
    : null;
  if (rawRefs) {
    if (rawRefs.length > 24 || rawRefs.some((ref) => !SAFE_REF.test(String(ref)))) {
      throw errorWithCode("INVALID_INPUT", "固定柱位号列表无效");
    }
    enclosure.standoffRefs = [...new Set(rawRefs.map((ref) => String(ref).toUpperCase()))];
  } else {
    enclosure.standoffRefs = geometry.components
      .filter(
        (component) =>
          /^MH\d+$/i.test(component.ref) ||
          /^MH_/i.test(String(component.footprint || "")) ||
          /MOUNTING/i.test(String(component.name || "")),
      )
      .map((component) => component.ref);
  }
  for (const ref of enclosure.standoffRefs) geometry.component(ref);

  const rawCutouts = input.cutouts ?? [];
  if (!Array.isArray(rawCutouts) || rawCutouts.length > 12) {
    throw errorWithCode("INVALID_INPUT", "开孔约束最多 12 项");
  }
  const cutoutIds = new Set();
  enclosure.cutouts = rawCutouts.map((item, index) => {
    const cutout = assertObject(item, `cutouts[${index}] 格式无效`);
    assertAllowedKeys(
      cutout,
      new Set(["id", "targetRef", "diameterMm"]),
      `cutouts[${index}]`,
    );
    const id = cleanText(cutout.id, 40);
    const targetRef = cleanText(cutout.targetRef, 40).toUpperCase();
    if (!SAFE_ID.test(id) || cutoutIds.has(id)) {
      throw errorWithCode("INVALID_INPUT", `cutout ${index + 1} 标识无效或重复`);
    }
    cutoutIds.add(id);
    if (!SAFE_REF.test(targetRef)) {
      throw errorWithCode("INVALID_INPUT", `cutout ${id} 的目标位号无效`);
    }
    geometry.component(targetRef);
    return {
      id,
      targetRef,
      diameterMm: numberInRange(
        cutout.diameterMm,
        `cutouts[${index}].diameterMm`,
        1,
        30,
      ),
    };
  });

  const rawHeights = input.componentHeights ?? [];
  if (!Array.isArray(rawHeights) || rawHeights.length > 60) {
    throw errorWithCode("INVALID_INPUT", "器件高度约束格式无效");
  }
  enclosure.componentHeights = rawHeights.map((item, index) => {
    const height = assertObject(item, `componentHeights[${index}] 格式无效`);
    assertAllowedKeys(
      height,
      new Set(["ref", "heightMm"]),
      `componentHeights[${index}]`,
    );
    const ref = cleanText(height.ref, 40).toUpperCase();
    if (!SAFE_REF.test(ref)) throw errorWithCode("INVALID_INPUT", "器件高度位号无效");
    geometry.component(ref);
    const heightMm = numberInRange(
      height.heightMm,
      `componentHeights[${index}].heightMm`,
      0.1,
      60,
    );
    if (heightMm > enclosure.topClearanceMm) {
      findings.push({
        id: `ENCLOSURE_HEIGHT_INSUFFICIENT:${ref}`,
        code: "ENCLOSURE_HEIGHT_INSUFFICIENT",
        severity: "error",
        message: `器件 ${ref} 高度 ${heightMm}mm 超过外壳顶部净空 ${enclosure.topClearanceMm}mm`,
        objects: [{ kind: "component", ref }],
        evidence: { heightMm, topClearanceMm: enclosure.topClearanceMm },
        suggestion: "增大 topClearanceMm 或调整器件高度",
      });
    }
    return { ref, heightMm };
  });

  const outerWidthMm = geometry.widthMm + enclosure.marginMm * 2;
  const outerDepthMm = geometry.depthMm + enclosure.marginMm * 2;
  const innerHeightMm =
    enclosure.standoffHeightMm +
    enclosure.pcbThicknessMm +
    enclosure.topClearanceMm;
  const standoffs = enclosure.standoffRefs.map((ref) => {
    const component = geometry.component(ref);
    return {
      ref,
      xMm: component.xMm - geometry.widthMm / 2,
      yMm: component.yMm - geometry.depthMm / 2,
      outerDiameterMm: enclosure.standoffOuterDiameterMm,
      holeDiameterMm: enclosure.standoffHoleDiameterMm,
    };
  });
  const cutouts = enclosure.cutouts.map((cutout) => {
    const component = geometry.component(cutout.targetRef);
    const xMm = component.xMm - geometry.widthMm / 2;
    const yMm = component.yMm - geometry.depthMm / 2;
    const radius = cutout.diameterMm / 2;
    if (
      Math.abs(xMm) + radius > outerWidthMm / 2 - enclosure.wallMm ||
      Math.abs(yMm) + radius > outerDepthMm / 2 - enclosure.wallMm
    ) {
      findings.push({
        id: `ENCLOSURE_CUTOUT_OUT_OF_BOUNDS:${cutout.id}`,
        code: "ENCLOSURE_CUTOUT_OUT_OF_BOUNDS",
        severity: "error",
        message: `开孔 ${cutout.id}（${cutout.targetRef}）超出外壳侧壁安全范围`,
        objects: [
          { kind: "cutout", id: cutout.id },
          { kind: "component", ref: cutout.targetRef },
        ],
        evidence: { xMm, yMm, diameterMm: cutout.diameterMm },
        suggestion: "移动目标器件或增大外壳边距",
      });
    }
    for (const standoff of standoffs) {
      const distanceMm = Math.hypot(
        xMm - standoff.xMm,
        yMm - standoff.yMm,
      );
      const requiredDistanceMm =
        radius +
        standoff.outerDiameterMm / 2 +
        enclosure.cutoutEdgeClearanceMm;
      if (distanceMm + 1e-6 < requiredDistanceMm) {
        const interferenceMm = requiredDistanceMm - distanceMm;
        findings.push({
          id: `CUTOUT_STANDOFF_INTERFERENCE:${cutout.id}:${standoff.ref}`,
          code: "CUTOUT_STANDOFF_INTERFERENCE",
          severity: "error",
          message: `开孔 ${cutout.id}（${cutout.targetRef}）与固定柱 ${standoff.ref} 干涉 ${interferenceMm.toFixed(3)}mm`,
          objects: [
            { kind: "cutout", id: cutout.id, targetRef: cutout.targetRef },
            { kind: "component", ref: standoff.ref },
          ],
          evidence: {
            cutoutId: cutout.id,
            targetRef: cutout.targetRef,
            standoffRef: standoff.ref,
            distanceMm,
            requiredDistanceMm,
            interferenceMm,
            center: { xMm, yMm },
            standoffCenter: { xMm: standoff.xMm, yMm: standoff.yMm },
          },
          suggestion: `将 ${cutout.targetRef} 移离 ${standoff.ref}，使中心距至少达到 ${requiredDistanceMm.toFixed(3)}mm`,
        });
      }
    }
    return {
      id: cutout.id,
      targetRef: cutout.targetRef,
      xMm,
      yMm,
      diameterMm: cutout.diameterMm,
    };
  });

  return {
    config: enclosure,
    plan: {
      outerWidthMm,
      outerDepthMm,
      innerHeightMm,
      wallMm: enclosure.wallMm,
      baseThicknessMm: enclosure.baseThicknessMm,
      lidThicknessMm: enclosure.lidThicknessMm,
      standoffHeightMm: enclosure.standoffHeightMm,
      standoffs,
      cutouts,
    },
  };
}

function normalizeFirmware(raw, geometry, findings) {
  if (raw === undefined || raw === null) return { config: null, bindings: [] };
  const input = assertObject(raw, "固件约束格式无效");
  assertAllowedKeys(
    input,
    new Set([
      "board",
      "framework",
      "environment",
      "platform",
      "platformVersion",
      "pinMap",
      "pins",
    ]),
    "固件约束",
  );
  const board = cleanText(input.board, 60);
  if (!SAFE_ENV.test(board)) throw errorWithCode("INVALID_INPUT", "固件目标板名称无效");
  const framework = cleanText(input.framework || "arduino", 30);
  if (framework !== "arduino") {
    throw errorWithCode("INVALID_INPUT", "当前固件生成器只支持 Arduino 框架");
  }
  const environment = cleanText(input.environment || board, 60);
  if (!SAFE_ENV.test(environment)) {
    throw errorWithCode("INVALID_INPUT", "PlatformIO environment 名称无效");
  }
  const platform = cleanText(input.platform || "espressif32", 60);
  if (!SAFE_ENV.test(platform)) throw errorWithCode("INVALID_INPUT", "PlatformIO platform 无效");
  let platformVersion = "";
  if (input.platformVersion !== undefined) {
    platformVersion = cleanText(input.platformVersion, 20);
    if (!SAFE_VERSION.test(platformVersion)) {
      throw errorWithCode("INVALID_INPUT", "PlatformIO platformVersion 无效");
    }
  }
  const rawPinMap = input.pinMap;
  if (!Array.isArray(rawPinMap) || rawPinMap.length < 1 || rawPinMap.length > 64) {
    throw errorWithCode("INVALID_INPUT", "固件 pinMap 必须包含 1 到 64 项显式映射");
  }
  const pinMap = rawPinMap.map((item, index) => {
    const entry = assertObject(item, `pinMap[${index}] 格式无效`);
    assertAllowedKeys(entry, new Set(["mcuRef", "pin", "gpio"]), `pinMap[${index}]`);
    const mcuRef = cleanText(entry.mcuRef, 40).toUpperCase();
    const pin = cleanText(String(entry.pin ?? ""), 20);
    const gpio = Number(entry.gpio);
    if (!SAFE_REF.test(mcuRef) || !pin || !Number.isInteger(gpio) || gpio < 0 || gpio > 127) {
      throw errorWithCode("INVALID_INPUT", `pinMap[${index}] 无效`);
    }
    return { mcuRef, pin, gpio };
  });
  const mapByPin = new Map();
  const gpioOwners = new Map();
  for (const item of pinMap) {
    const key = `${item.mcuRef}:${item.pin}`;
    if (mapByPin.has(key)) {
      throw errorWithCode("INVALID_INPUT", `pinMap 重复映射 ${key}`);
    }
    const gpioKey = `${item.mcuRef}:${item.gpio}`;
    if (gpioOwners.has(gpioKey)) {
      throw errorWithCode("INVALID_INPUT", `pinMap 重复占用 GPIO ${item.mcuRef}:${item.gpio}`);
    }
    mapByPin.set(key, item.gpio);
    gpioOwners.set(gpioKey, key);
  }
  const rawPins = input.pins;
  if (!Array.isArray(rawPins) || rawPins.length < 1 || rawPins.length > 8) {
    throw errorWithCode("INVALID_INPUT", "固件 pins 必须包含 1 到 8 项绑定");
  }
  const seenSignals = new Set();
  const bindings = rawPins.map((item, index) => {
    const entry = assertObject(item, `firmware.pins[${index}] 格式无效`);
    assertAllowedKeys(
      entry,
      new Set([
        "id",
        "signal",
        "mcuRef",
        "mcuPin",
        "gpio",
        "net",
        "targetRef",
        "targetPin",
      ]),
      `firmware.pins[${index}]`,
    );
    const id = cleanText(entry.id, 60);
    const signal = cleanText(entry.signal, 30);
    const mcuRef = cleanText(entry.mcuRef, 40).toUpperCase();
    const mcuPin = cleanText(String(entry.mcuPin ?? ""), 20);
    const gpio = Number(entry.gpio);
    const net = cleanText(entry.net, 80);
    const targetRef = cleanText(entry.targetRef, 40).toUpperCase();
    const targetPin = cleanText(String(entry.targetPin ?? ""), 20);
    if (
      !SAFE_ID.test(id) ||
      !SIGNALS.has(signal) ||
      !SAFE_REF.test(mcuRef) ||
      !mcuPin ||
      !Number.isInteger(gpio) ||
      !SAFE_NET.test(net) ||
      !SAFE_REF.test(targetRef) ||
      !targetPin
    ) {
      throw errorWithCode("INVALID_INPUT", `firmware.pins[${index}] 字段无效`);
    }
    if (seenSignals.has(signal)) {
      findings.push({
        id: `FIRMWARE_SIGNAL_DUPLICATE:${signal}`,
        code: "FIRMWARE_SIGNAL_DUPLICATE",
        severity: "error",
        message: `固件信号 ${signal} 被重复绑定`,
        objects: [{ kind: "firmware-signal", id: signal }],
        evidence: { signal },
        suggestion: "每种固件信号只保留一个引脚绑定",
      });
    }
    seenSignals.add(signal);
    const declared = mapByPin.get(`${mcuRef}:${mcuPin}`);
    if (declared === undefined || declared !== gpio) {
      findings.push({
        id: `FIRMWARE_PIN_MAP_MISMATCH:${id}`,
        code: "FIRMWARE_PIN_MAP_MISMATCH",
        severity: "error",
        message: `固件绑定 ${id} 声明 ${mcuRef}.${mcuPin} 为 GPIO${gpio}，但显式 pinMap 不一致`,
        objects: [
          { kind: "component", ref: mcuRef },
          { kind: "firmware-signal", id },
        ],
        evidence: { declared: declared ?? null, requested: gpio },
        suggestion: "更新结构化 pinMap，或修正固件绑定",
      });
    }
    const mcu = findPinOnNet(geometry.graph, mcuRef, mcuPin, net);
    if (!mcu.match) {
      findings.push({
        id: `FIRMWARE_MCU_PIN_MISMATCH:${id}`,
        code: "FIRMWARE_MCU_PIN_MISMATCH",
        severity: "error",
        message: `固件绑定 ${id} 要求 ${mcuRef}.${mcuPin} 连接网络 ${net}，实际为 ${mcu.actualNets.join("、") || "未连接"}`,
        objects: [
          { kind: "component", ref: mcuRef },
          { kind: "pin", ref: mcuRef, pin: mcuPin },
        ],
        evidence: { requestedNet: net, actualNets: mcu.actualNets },
        suggestion: "同步电子网络与固件引脚绑定",
      });
    }
    const target = findPinOnNet(geometry.graph, targetRef, targetPin, net);
    if (!target.match) {
      findings.push({
        id: `FIRMWARE_TARGET_PIN_MISMATCH:${id}`,
        code: "FIRMWARE_TARGET_PIN_MISMATCH",
        severity: "error",
        message: `固件绑定 ${id} 要求 ${targetRef}.${targetPin} 连接网络 ${net}，实际为 ${target.actualNets.join("、") || "未连接"}`,
        objects: [
          { kind: "component", ref: targetRef },
          { kind: "pin", ref: targetRef, pin: targetPin },
        ],
        evidence: { requestedNet: net, actualNets: target.actualNets },
        suggestion: "同步电子网络与跨专业对象映射",
      });
    }
    try {
      geometry.component(targetRef);
    } catch (error) {
      findings.push({
        id: `FIRMWARE_TARGET_NOT_ON_PCB:${id}`,
        code: "FIRMWARE_TARGET_NOT_ON_PCB",
        severity: "error",
        message: `固件绑定的目标 ${targetRef} 不在 PCB 中`,
        objects: [{ kind: "component", ref: targetRef }],
        evidence: { targetRef },
        suggestion: "将目标器件转换到 PCB 或修正绑定",
      });
    }
    return { id, signal, mcuRef, mcuPin, gpio, net, targetRef, targetPin };
  });
  if (!seenSignals.has("unit-toggle")) {
    findings.push({
      id: "FIRMWARE_UNIT_TOGGLE_MISSING",
      code: "FIRMWARE_UNIT_TOGGLE_MISSING",
      severity: "error",
      message: "固件约束缺少 unit-toggle 信号绑定",
      objects: [{ kind: "firmware-signal", id: "unit-toggle" }],
      evidence: { signals: [...seenSignals] },
      suggestion: "为按键补充 unit-toggle 的电子网络与 MCU 引脚映射",
    });
  }
  return {
    config: {
      board,
      framework,
      environment,
      platform,
      platformVersion,
      pinMap,
      pins: bindings,
    },
    bindings,
  };
}

function normalizeLocksSpec(raw) {
  if (raw === undefined || raw === null) return [];
  if (!Array.isArray(raw) || raw.length > 24) {
    throw errorWithCode("INVALID_INPUT", "锁定对象最多 24 项");
  }
  const seen = new Set();
  return raw.map((item, index) => {
    const lock = assertObject(item, `locks[${index}] 格式无效`);
    assertAllowedKeys(lock, new Set(["kind", "ref", "fields"]), `locks[${index}]`);
    if (lock.kind !== "pcb-component") {
      throw errorWithCode("INVALID_INPUT", `locks[${index}] 只支持 pcb-component`);
    }
    const ref = cleanText(lock.ref, 40).toUpperCase();
    if (!SAFE_REF.test(ref)) throw errorWithCode("INVALID_INPUT", `locks[${index}].ref 无效`);
    const fields = lock.fields;
    if (
      !Array.isArray(fields) ||
      fields.length < 1 ||
      fields.length > 4 ||
      fields.some((field) => !LOCK_FIELDS.has(field))
    ) {
      throw errorWithCode("INVALID_INPUT", `locks[${index}].fields 无效`);
    }
    const uniqueFields = [...new Set(fields)];
    const key = `${ref}:${uniqueFields.slice().sort().join(",")}`;
    if (seen.has(key)) throw errorWithCode("INVALID_INPUT", `重复锁定 ${ref}`);
    seen.add(key);
    return { kind: "pcb-component", ref, fields: uniqueFields };
  });
}

function resolveLockValues(spec, geometry) {
  const component = geometry.component(spec.ref);
  const expected = {};
  for (const field of spec.fields) {
    expected[field] =
      field === "footprint" ? String(component.footprint || "") : Number(component[field] || 0);
  }
  return { ...spec, expected };
}

function resolveLocks(rawSpecs, geometry, parentVersion) {
  const specs = rawSpecs?.length
    ? normalizeLocksSpec(rawSpecs)
    : parentVersion?.locks?.length
      ? parentVersion.locks.map(({ kind, ref, fields }) => ({ kind, ref, fields }))
      : [];
  return specs.map((spec) => {
    geometry.component(spec.ref);
    const inherited = parentVersion?.locks?.find(
      (lock) =>
        lock.ref === spec.ref &&
        lock.fields.slice().sort().join(",") === spec.fields.slice().sort().join(","),
    );
    return inherited ? clone(inherited) : resolveLockValues(spec, geometry);
  });
}

function validateLocks(locks, geometry, findings) {
  for (const lock of locks) {
    const component = geometry.component(lock.ref);
    for (const field of lock.fields) {
      const actual =
        field === "footprint" ? String(component.footprint || "") : Number(component[field] || 0);
      const expected = lock.expected[field];
      const matches =
        typeof expected === "string"
          ? actual === expected
          : sameNumber(actual, expected, 0.01);
      if (!matches) {
        findings.push({
          id: `LOCK_VIOLATION:${lock.ref}:${field}`,
          code: "LOCK_VIOLATION",
          severity: "error",
          message: `锁定对象 ${lock.ref}.${field} 被修改：期望 ${expected}，实际 ${actual}`,
          objects: [{ kind: "component", ref: lock.ref }],
          evidence: { ref: lock.ref, field, expected, actual },
          suggestion: "恢复锁定对象的基线值，或由用户显式解除锁定",
        });
      }
    }
  }
}

function normalizeConfig(input, geometry, parentVersion, findings) {
  const raw = input === undefined || input === null ? {} : assertObject(input, "协同约束格式无效");
  const source =
    raw.constraints && typeof raw.constraints === "object" && !Array.isArray(raw.constraints)
      ? raw.constraints
      : raw;
  assertAllowedKeys(
    source,
    new Set(["enclosure", "firmware", "locks"]),
    "协同约束",
  );
  const enclosureInput =
    source.enclosure !== undefined
      ? source.enclosure
      : parentVersion?.config?.enclosure;
  const enclosure = normalizeEnclosure(enclosureInput, geometry, findings);
  const firmwareInput =
    source.firmware !== undefined
      ? source.firmware
      : parentVersion?.config?.firmware ?? null;
  const firmware = normalizeFirmware(firmwareInput, geometry, findings);
  const locksRaw =
    source.locks !== undefined
      ? source.locks
      : parentVersion?.locks?.map(({ kind, ref, fields }) => ({ kind, ref, fields })) || [];
  const locks = resolveLocks(locksRaw, geometry, parentVersion);
  return {
    config: {
      enclosure: enclosure.config,
      firmware: firmware.config,
      locks: locksRaw,
    },
    enclosurePlan: enclosure.plan,
    bindings: firmware.bindings,
    locks,
  };
}

export async function runCadWorker({
  workerScript,
  nodeExecutable,
  jobPath,
  outDir,
}) {
  await mkdir(outDir, { recursive: true });
  let stdout = "";
  let stderr = "";
  let exitCode = 0;
  try {
    const result = await execFileAsync(nodeExecutable, [workerScript, jobPath], {
      windowsHide: true,
      timeout: 90000,
      maxBuffer: 4 * 1024 * 1024,
    });
    stdout = String(result.stdout || "");
    stderr = String(result.stderr || "");
  } catch (error) {
    exitCode = Number(error?.code) || 1;
    stdout = String(error?.stdout || "");
    stderr = String(error?.stderr || error?.message || error);
  }
  let parsed = null;
  try {
    parsed = JSON.parse(await readFile(join(outDir, "result.json"), "utf8"));
  } catch {}
  return {
    exitCode,
    stdoutTail: stdout.split(/\r?\n/).slice(-12),
    stderrTail: stderr.split(/\r?\n/).slice(-12),
    result: parsed,
  };
}

export function firmwareHeaders(bindings) {
  const bySignal = new Map(bindings.map((binding) => [binding.signal, binding]));
  const lines = [
    "#pragma once",
    "// Generated by MakerMind CrossDomainService. Do not edit.",
  ];
  const defs = [
    ["unit-toggle", "MM_PIN_UNIT_TOGGLE", "MM_NET_UNIT_TOGGLE"],
    ["i2c-sda", "MM_PIN_I2C_SDA", "MM_NET_I2C_SDA"],
    ["i2c-scl", "MM_PIN_I2C_SCL", "MM_NET_I2C_SCL"],
  ];
  for (const [signal, pinMacro, netMacro] of defs) {
    const binding = bySignal.get(signal);
    if (!binding) continue;
    lines.push(`#define ${pinMacro} ${binding.gpio}`);
    lines.push(`#define ${netMacro} "${binding.net}"`);
  }
  return lines.join("\n") + "\n";
}

export const UNIT_SWITCH_HEADER = `#pragma once

namespace mm {
enum class TemperatureUnit { Celsius, Fahrenheit };

inline constexpr TemperatureUnit nextUnit(
    TemperatureUnit current,
    bool pressedEdge) {
  return pressedEdge
      ? (current == TemperatureUnit::Celsius
             ? TemperatureUnit::Fahrenheit
             : TemperatureUnit::Celsius)
      : current;
}

inline constexpr float displayTemperature(
    float celsius,
    TemperatureUnit unit) {
  return unit == TemperatureUnit::Celsius
      ? celsius
      : celsius * 9.0f / 5.0f + 32.0f;
}
}  // namespace mm
`;

function mainSource(config) {
  const hasI2c = config.pins.some((pin) => pin.signal.startsWith("i2c-"));
  return `#include <Arduino.h>
${hasI2c ? "#include <Wire.h>\n" : ""}#include "climate_mapping.h"
#include "unit_switch.h"

static mm::TemperatureUnit g_unit = mm::TemperatureUnit::Celsius;
static bool g_lastPressed = false;

void setup() {
  Serial.begin(115200);
  pinMode(MM_PIN_UNIT_TOGGLE, INPUT_PULLUP);
${hasI2c ? "#if defined(MM_PIN_I2C_SDA) && defined(MM_PIN_I2C_SCL)\n  Wire.begin(MM_PIN_I2C_SDA, MM_PIN_I2C_SCL);\n#endif\n" : ""}}

void loop() {
  const bool pressed = digitalRead(MM_PIN_UNIT_TOGGLE) == LOW;
  if (pressed && !g_lastPressed) {
    g_unit = mm::nextUnit(g_unit, true);
  }
  g_lastPressed = pressed;
  const float sampleCelsius = 25.0f;
  const float shown = mm::displayTemperature(sampleCelsius, g_unit);
  Serial.printf("temperature=%.1f unit=%s\\n", shown,
                g_unit == mm::TemperatureUnit::Celsius ? "C" : "F");
  delay(20);
}
`;
}

async function generateFirmware({ config, directory }) {
  const sourceDir = join(directory, "src");
  const includeDir = join(directory, "include");
  await mkdir(sourceDir, { recursive: true });
  await mkdir(includeDir, { recursive: true });
  const platformSpec = config.platformVersion
    ? `${config.platform}@${config.platformVersion}`
    : config.platform;
  const platformio = `[platformio]
default_envs = ${config.environment}

[env:${config.environment}]
platform = ${platformSpec}
board = ${config.board}
framework = arduino
monitor_speed = 115200
`;
  const mapping = firmwareHeaders(config.pins);
  const main = mainSource(config);
  await atomicWrite(join(directory, "platformio.ini"), platformio);
  await atomicWrite(join(includeDir, "climate_mapping.h"), mapping);
  await atomicWrite(join(includeDir, "unit_switch.h"), UNIT_SWITCH_HEADER);
  await atomicWrite(join(sourceDir, "main.cpp"), main);
  const files = [
    join(directory, "platformio.ini"),
    join(includeDir, "climate_mapping.h"),
    join(includeDir, "unit_switch.h"),
    join(sourceDir, "main.cpp"),
  ];
  return {
    directory,
    environment: config.environment,
    board: config.board,
    framework: config.framework,
    platform: platformSpec,
    files: files.map((file) => file.replaceAll("\\", "/")),
    manifestSha256: sha256(
      (
        await Promise.all(files.map(async (file) => `${file}\0${await readFile(file, "utf8")}`))
      ).join("\0"),
    ),
    runtimeValidation: "not-run",
  };
}

function reportChecks(findings, counters) {
  return [
    {
      id: "electronic.pin-map",
      status: findings.some((item) =>
        ["FIRMWARE_MCU_PIN_MISMATCH", "FIRMWARE_TARGET_PIN_MISMATCH"].includes(item.code),
      )
        ? "failed"
        : "passed",
    },
    {
      id: "constraints.locks",
      status: findings.some((item) => item.code === "LOCK_VIOLATION") ? "failed" : "passed",
    },
    {
      id: "structure.clearance",
      status: findings.some((item) =>
        [
          "ENCLOSURE_HEIGHT_INSUFFICIENT",
          "ENCLOSURE_CUTOUT_OUT_OF_BOUNDS",
          "CUTOUT_STANDOFF_INTERFERENCE",
        ].includes(item.code),
      )
        ? "failed"
        : "passed",
    },
    {
      id: "structure.cad",
      status: counters.cadStatus,
    },
    {
      id: "firmware.mapping",
      status: counters.firmwareStatus,
    },
    {
      id: "firmware.project",
      status: counters.firmwareProjectStatus,
    },
    {
      id: "firmware.compile",
      status: counters.compileStatus,
    },
    {
      id: "firmware.on-device",
      status: "not-run",
    },
  ];
}

async function hashArtifacts(files) {
  const entries = [];
  for (const [name, file] of Object.entries(files || {})) {
    try {
      const info = await stat(file);
      const bytes = await readFile(file);
      entries.push({
        name,
        path: String(file).replaceAll("\\", "/"),
        size: info.size,
        sha256: sha256(bytes),
      });
    } catch {}
  }
  return entries;
}

export class CrossDomainService {
  constructor({
    directory,
    cadWorker,
    nodeExecutable = process.execPath,
    platformioResolver = discoverPlatformio,
    audit = null,
    now = Date.now,
    createId = randomUUID,
  }) {
    this.directory = resolve(directory);
    this.cadWorker = resolve(cadWorker);
    this.nodeExecutable = nodeExecutable;
    this.platformioResolver = platformioResolver;
    this.audit = audit;
    this.now = now;
    this.createId = createId;
    this.state = { schemaVersion: 1, activeVersionId: "", versions: [] };
    this.records = new Map();
    this.loaded = false;
  }

  stateFile() {
    return join(this.directory, "state.json");
  }

  versionDir(id) {
    if (!/^[a-zA-Z0-9_-]{1,80}$/.test(String(id || ""))) {
      throw errorWithCode("INVALID_ID", "工程版本标识无效");
    }
    return join(this.directory, "versions", id);
  }

  async init() {
    if (this.loaded) return;
    await mkdir(join(this.directory, "versions"), { recursive: true });
    try {
      const raw = JSON.parse(await readFile(this.stateFile(), "utf8"));
      if (Array.isArray(raw?.versions)) {
        this.state = {
          schemaVersion: 1,
          activeVersionId: String(raw.activeVersionId || ""),
          versions: raw.versions,
        };
      }
      for (const summary of this.state.versions) {
        try {
          const record = JSON.parse(
            await readFile(join(this.versionDir(summary.id), "version.json"), "utf8"),
          );
          if (record?.id) this.records.set(record.id, record);
        } catch {}
      }
    } catch {}
    this.loaded = true;
  }

  async persist() {
    await atomicWrite(this.stateFile(), JSON.stringify(this.state, null, 2));
  }

  async persistVersion(record) {
    const directory = this.versionDir(record.id);
    await mkdir(directory, { recursive: true });
    await atomicWrite(
      join(directory, "version.json"),
      JSON.stringify(record, null, 2),
    );
    const summary = {
      id: record.id,
      label: record.label,
      parentId: record.parentId || "",
      projectUuid: record.project?.uuid || "",
      projectName: record.project?.name || "",
      fingerprint: record.fingerprint,
      status: record.status,
      createdAt: record.createdAt,
      updatedAt: record.updatedAt,
    };
    const index = this.state.versions.findIndex((item) => item.id === record.id);
    if (index >= 0) this.state.versions[index] = summary;
    else this.state.versions.unshift(summary);
    this.state.versions = this.state.versions.slice(0, MAX_VERSIONS);
    if (!this.state.activeVersionId) this.state.activeVersionId = record.id;
    await this.persist();
  }

  capabilities() {
    const platformio = this.platformioResolver();
    return {
      cad: {
        name: "replicad-opencascadejs",
        wrapper: "replicad",
        wrapperVersion: "1.2.2",
        kernelVersion: "1.2.1",
        license: "MIT wrapper + LGPL-2.1-only OCCT WASM",
        process: "external-node-worker",
        available: existsSync(this.cadWorker),
        worker: this.cadWorker.replaceAll("\\", "/"),
      },
      firmware: {
        generator: "fixed-arduino-climate-unit-switch",
        platformio,
      },
      compileExplicitOnly: true,
      onDeviceValidation: "not-run",
    };
  }

  async list({ limit = 30 } = {}) {
    await this.init();
    const size = Math.max(1, Math.min(60, Number(limit) || 30));
    return {
      activeVersionId: this.state.activeVersionId,
      versions: this.state.versions.slice(0, size),
    };
  }

  async get(id) {
    await this.init();
    const key = String(id || this.state.activeVersionId || "");
    if (!key) return null;
    let record = this.records.get(key);
    if (!record) {
      try {
        record = JSON.parse(
          await readFile(join(this.versionDir(key), "version.json"), "utf8"),
        );
        this.records.set(key, record);
      } catch {
        return null;
      }
    }
    return clone(record);
  }

  async getReport(versionId) {
    const record = await this.get(versionId);
    if (!record) return null;
    try {
      return JSON.parse(
        await readFile(join(this.versionDir(record.id), "report.json"), "utf8"),
      );
    } catch {
      return null;
    }
  }

  async createVersion(input) {
    await this.init();
    const raw = assertObject(input, "版本创建参数无效");
    const label = cleanText(raw.label || `v${String(this.state.versions.length + 1).padStart(2, "0")}`, 80);
    if (!SAFE_NAME.test(label)) {
      throw errorWithCode("INVALID_INPUT", "版本名称无效");
    }
    const graph = semanticGraph(raw.graph);
    const geometry = extractBoardGeometry(graph);
    const parentVersion = raw.parentId ? await this.get(raw.parentId) : null;
    if (raw.parentId && !parentVersion) {
      throw errorWithCode("PARENT_NOT_FOUND", "父版本不存在");
    }
    if (
      parentVersion &&
      parentVersion.project?.uuid &&
      parentVersion.project.uuid !== geometry.graph.project.uuid
    ) {
      throw errorWithCode("PROJECT_MISMATCH", "候选版本必须属于同一嘉立创工程");
    }

    const findings = [];
    const normalized = normalizeConfig(
      raw.config ?? raw.constraints,
      geometry,
      parentVersion,
      findings,
    );
    validateLocks(normalized.locks, geometry, findings);
    const firmwareMappingError = findings.some((item) => item.code.startsWith("FIRMWARE_"));
    const enclosureClearanceError = findings.some((item) =>
      ["ENCLOSURE_HEIGHT_INSUFFICIENT", "ENCLOSURE_CUTOUT_OUT_OF_BOUNDS"].includes(item.code),
    );
    const lockError = findings.some((item) => item.code === "LOCK_VIOLATION");
    const id = this.createId();
    const directory = this.versionDir(id);
    const artifactsDir = join(directory, "artifacts");
    await mkdir(artifactsDir, { recursive: true });

    let cad = null;
    let cadStatus = "not-run";
    if (enclosureClearanceError) {
      cadStatus = "failed";
    } else {
      const job = {
        schemaVersion: 1,
        outDir: artifactsDir,
        parameters: normalized.enclosurePlan,
      };
      const jobPath = join(directory, "cad-job.json");
      await atomicWrite(jobPath, JSON.stringify(job, null, 2));
      const worker = await runCadWorker({
        workerScript: this.cadWorker,
        nodeExecutable: this.nodeExecutable,
        jobPath,
        outDir: artifactsDir,
      });
      if (worker.result?.ok && worker.exitCode === 0) {
        cad = worker.result;
        cadStatus = cad.passed ? "passed" : "failed";
        if (!cad.passed) {
          findings.push({
            id: "CAD_READBACK_MISMATCH",
            code: "CAD_READBACK_MISMATCH",
            severity: "error",
            message: "STEP 回读的尺寸、开孔位置或体积与预期不一致",
            objects: [{ kind: "artifact", id: "enclosure.step" }],
            evidence: {
              readback: cad.readback,
              openings: cad.openings,
            },
            suggestion: "检查参数化外壳生成与 STEP 导出结果",
          });
        }
      } else {
        cadStatus = "failed";
        findings.push({
          id: "CAD_WORKER_FAILED",
          code: "CAD_WORKER_FAILED",
          severity: "error",
          message: `OCCT 外壳生成失败：${worker.result?.error?.message || worker.stderrTail.join(" ") || "未知错误"}`,
          objects: [{ kind: "artifact", id: "enclosure.step" }],
          evidence: {
            exitCode: worker.exitCode,
            stderrTail: worker.stderrTail,
          },
          suggestion: "检查本机 Replicad/OCCT 运行时和外壳参数",
        });
      }
    }

    let firmware = null;
    let firmwareProjectStatus = "not-run";
    if (normalized.config.firmware) {
      if (firmwareMappingError) {
        firmwareProjectStatus = "failed";
      } else {
        firmware = await generateFirmware({
          config: normalized.config.firmware,
          directory: join(artifactsDir, "firmware"),
        });
        firmwareProjectStatus = "passed";
      }
    }

    const status = findings.some((item) => item.severity === "error")
      ? "failed"
      : "passed";
    const firmwareStatus = normalized.config.firmware
      ? firmwareMappingError
        ? "failed"
        : "passed"
      : "not-run";
    const reportId = this.createId();
    const timestamp = this.now();
    const checks = reportChecks(findings, {
      cadStatus,
      firmwareStatus,
      firmwareProjectStatus,
      compileStatus: "not-run",
    });
    const report = {
      schemaVersion: 1,
      id: reportId,
      generatedAt: timestamp,
      versionId: id,
      parentVersionId: parentVersion?.id || "",
      project: geometry.graph.project,
      version: { id, label, fingerprint: "" },
      status,
      verified: status === "passed" && cadStatus === "passed",
      checks,
      findings,
      summary: {
        errors: findings.filter((item) => item.severity === "error").length,
        warnings: findings.filter((item) => item.severity === "warning").length,
        passedChecks: checks.filter((item) => item.status === "passed").length,
        totalChecks: checks.length,
      },
      board: {
        bounds: geometry.board.bounds,
        outline: geometry.board.outline,
        units: geometry.board.units || "mil",
        widthMm: geometry.widthMm,
        depthMm: geometry.depthMm,
      },
      enclosure: {
        status: cadStatus,
        parameters: normalized.enclosurePlan,
        result: cad,
        artifacts: await hashArtifacts(cad?.files),
      },
      firmware: {
        status: firmwareStatus,
        projectStatus: firmwareProjectStatus,
        onDevice: "not-run",
        config: normalized.config.firmware,
        bindings: normalized.bindings,
        project: firmware,
        compile: null,
      },
      locks: normalized.locks,
      projectGraphFingerprint: graphFingerprint(
        geometry.graph,
        normalized.config,
        normalized.locks,
      ),
    };
    const fingerprint = report.projectGraphFingerprint;
    report.version.fingerprint = fingerprint;
    const record = {
      schemaVersion: 1,
      id,
      label,
      parentId: parentVersion?.id || "",
      project: geometry.graph.project,
      fingerprint,
      status,
      config: normalized.config,
      locks: normalized.locks,
      graph,
      reportId,
      createdAt: timestamp,
      updatedAt: timestamp,
      lastCompile: null,
    };
    await atomicWrite(join(directory, "report.json"), JSON.stringify(report, null, 2));
    this.records.set(id, record);
    await this.persistVersion(record);
    await this.audit?.append({
      type: "cross_domain.version.created",
      projectName: geometry.graph.project.name,
      state: status,
      message: `已创建跨专业版本 ${label}`,
      details: {
        total: findings.length,
        errorCode: findings[0]?.code,
      },
    });
    return { version: clone(record), report };
  }

  async recheck(versionId) {
    await this.init();
    const existing = await this.get(versionId || this.state.activeVersionId);
    if (!existing) throw errorWithCode("VERSION_NOT_FOUND", "工程版本不存在");
    const created = await this.createVersion({
      label: `${existing.label}-r${this.state.versions.length + 1}`,
      graph: existing.graph,
      config: existing.config,
      parentId: existing.parentId || "",
    });
    return created;
  }

  async rollback(versionId, toVersionId = "") {
    await this.init();
    const source = await this.get(versionId || this.state.activeVersionId);
    if (!source) throw errorWithCode("VERSION_NOT_FOUND", "当前版本不存在");
    const targetId = toVersionId || source.parentId || "";
    const target = targetId ? await this.get(targetId) : null;
    if (!target) throw errorWithCode("ROLLBACK_TARGET_NOT_FOUND", "没有可恢复的基线版本");
    if (target.project?.uuid !== source.project?.uuid) {
      throw errorWithCode("PROJECT_MISMATCH", "回滚目标不属于同一工程");
    }
    this.state.activeVersionId = target.id;
    await this.persist();
    await this.audit?.append({
      type: "cross_domain.version.rolled_back",
      projectName: target.project?.name || "",
      state: "rolledBack",
      message: `已恢复工程版本 ${target.label}`,
    });
    return {
      activeVersionId: target.id,
      version: clone(target),
      restoredFrom: clone(source),
      originalProjectChanged: false,
    };
  }

  async activate(versionId) {
    await this.init();
    const record = await this.get(versionId);
    if (!record) throw errorWithCode("VERSION_NOT_FOUND", "工程版本不存在");
    this.state.activeVersionId = record.id;
    await this.persist();
    await this.audit?.append({
      type: "cross_domain.version.activated",
      projectName: record.project?.name || "",
      state: record.status,
      message: `已切换到工程版本 ${record.label}`,
    });
    return clone(record);
  }

  async productionEligibility(versionId) {
    await this.init();
    const record = await this.get(versionId || this.state.activeVersionId);
    if (!record) throw errorWithCode("VERSION_NOT_FOUND", "工程版本不存在");
    const report = await this.getReport(record.id);
    const reasons = [];
    if (record.status !== "passed" || report?.status !== "passed") {
      reasons.push({
        code: "CROSS_DOMAIN_CHECK_FAILED",
        message: "跨专业版本尚未通过全部结构与固件映射检查",
      });
    }
    if (report?.firmware?.project && report?.firmware?.compile?.status !== "passed") {
      reasons.push({
        code: "FIRMWARE_COMPILE_NOT_PASSED",
        message: "固件工程尚未完成显式编译验证",
      });
    }
    if (report?.firmware?.project && report?.firmware?.onDevice !== "passed") {
      reasons.push({
        code: "FIRMWARE_ON_DEVICE_UNVERIFIED",
        message: "固件尚未烧录并在真实硬件上运行验证",
      });
    }
    reasons.push({
      code: "OFFICIAL_MANUFACTURING_EXPORT_UNVERIFIED",
      message: "嘉立创官方制造文件导出尚未完成实机验收，生产导出保持关闭",
    });
    return {
      schemaVersion: 1,
      versionId: record.id,
      project: record.project,
      eligible: reasons.length === 0,
      productionReady: reasons.length === 0,
      reasons,
      checkedAt: this.now(),
    };
  }

  async autoFix(versionId, findingId = "") {
    await this.init();
    const source = await this.get(versionId || this.state.activeVersionId);
    if (!source) throw errorWithCode("VERSION_NOT_FOUND", "工程版本不存在");
    const report = await this.getReport(source.id);
    if (!report) throw errorWithCode("REPORT_NOT_FOUND", "版本检查报告不存在");
    const finding =
      (findingId
        ? report.findings?.find((item) => item.id === findingId)
        : report.findings?.find(
            (item) => item.code === "CUTOUT_STANDOFF_INTERFERENCE",
          )) || null;
    if (!finding) {
      return {
        applied: false,
        code: "NO_FIXABLE_FINDING",
        message: "当前报告没有可自动修复的开孔与固定柱干涉",
        report,
      };
    }
    if (finding.code !== "CUTOUT_STANDOFF_INTERFERENCE") {
      return {
        applied: false,
        code: "FINDING_NOT_AUTOFIXABLE",
        message: `规则 ${finding.code} 需要人工处理`,
        finding,
        report,
      };
    }
    const evidence = finding.evidence || {};
    const targetRef = String(evidence.targetRef || "").toUpperCase();
    const standoffRef = String(evidence.standoffRef || "").toUpperCase();
    if (!SAFE_REF.test(targetRef) || !SAFE_REF.test(standoffRef)) {
      throw errorWithCode("INVALID_FINDING", "干涉对象信息不完整");
    }
    const locked = source.locks?.find(
      (lock) =>
        lock.ref === targetRef &&
        (lock.fields.includes("x") || lock.fields.includes("y")),
    );
    if (locked) {
      return {
        applied: false,
        code: "LOCKED_TARGET_REQUIRES_MANUAL_FIX",
        message: `目标 ${targetRef} 的位置已锁定，不能自动移动，请人工处理`,
        finding,
        report,
      };
    }
    const graph = clone(source.graph);
    const board = graph.pcbBoards.find((candidate) => resolveBounds(candidate));
    const bounds = resolveBounds(board);
    const scale = board.units === "mm" ? 1 : MIL_TO_MM;
    const target = board.components.find(
      (component) => String(component.ref || "").toUpperCase() === targetRef,
    );
    const standoff = board.components.find(
      (component) => String(component.ref || "").toUpperCase() === standoffRef,
    );
    if (!target || !standoff) {
      return {
        applied: false,
        code: "FIX_TARGET_NOT_FOUND",
        message: "候选图中找不到开孔目标或固定柱",
        finding,
        report,
      };
    }
    const dxMm = (Number(target.x) - Number(standoff.x)) * scale;
    const dyMm = (Number(target.y) - Number(standoff.y)) * scale;
    const originalX = Number(target.x);
    const originalY = Number(target.y);
    const distanceMm = Math.hypot(dxMm, dyMm) || 1e-6;
    const requiredDistanceMm = Number(evidence.requiredDistanceMm) || 0;
    const shiftMm = Math.max(0.2, requiredDistanceMm - distanceMm + 1);
    const directions = [
      [dxMm / distanceMm, dyMm / distanceMm],
      [-dyMm / distanceMm, dxMm / distanceMm],
      [dyMm / distanceMm, -dxMm / distanceMm],
      [-dxMm / distanceMm, -dyMm / distanceMm],
    ];
    const edgeMarginUnits = 1 / scale;
    const standoffs = board.components.filter(
      (component) => /^MH\d+$/i.test(component.ref) || /^MH_/i.test(component.footprint || ""),
    );
    const chosen = directions
      .map(([vx, vy]) => ({
        x: Number(target.x) + (vx * shiftMm) / scale,
        y: Number(target.y) + (vy * shiftMm) / scale,
      }))
      .find((candidate) => {
        if (
          candidate.x < bounds.minX + edgeMarginUnits ||
          candidate.x > bounds.maxX - edgeMarginUnits ||
          candidate.y < bounds.minY + edgeMarginUnits ||
          candidate.y > bounds.maxY - edgeMarginUnits
        ) {
          return false;
        }
        return standoffs.every((other) => {
          const otherDistanceMm =
            Math.hypot(candidate.x - Number(other.x), candidate.y - Number(other.y)) *
            scale;
          return otherDistanceMm + 1e-3 >= requiredDistanceMm;
        });
      });
    if (!chosen) {
      return {
        applied: false,
        code: "AUTO_FIX_OUT_OF_BOUNDS",
        message: "在板框内未找到满足间距的自动修复位置",
        finding,
        report,
      };
    }
    target.x = Number(chosen.x.toFixed(3));
    target.y = Number(chosen.y.toFixed(3));
    const fixed = await this.createVersion({
      label: `${source.label}-fix`,
      graph,
      config: source.config,
      parentId: source.parentId || source.id,
    });
    return {
      applied: true,
      finding,
      adjustment: {
        ref: targetRef,
        from: { x: originalX, y: originalY },
        to: { x: target.x, y: target.y },
      },
      fixedVersion: fixed.version,
      report: fixed.report,
      originalProjectChanged: false,
    };
  }

  async compileFirmware(versionId) {
    await this.init();
    const record = await this.get(versionId || this.state.activeVersionId);
    if (!record) throw errorWithCode("VERSION_NOT_FOUND", "工程版本不存在");
    const report = await this.getReport(record.id);
    if (!report) throw errorWithCode("REPORT_NOT_FOUND", "版本检查报告不存在");
    const project = report.firmware?.project;
    if (!project?.directory) {
      const compile = {
        status: "not-run",
        reason: "当前版本没有可编译的固件工程",
        startedAt: this.now(),
        elapsedMs: 0,
        onDevice: "not-run",
      };
      record.lastCompile = compile;
      await this.persistVersion(record);
      return compile;
    }
    const platformio = this.platformioResolver();
    if (!platformio.available) {
      const compile = {
        status: "tool-unavailable",
        engine: "platformio",
        reason: "未发现本机 PlatformIO",
        startedAt: this.now(),
        elapsedMs: 0,
        onDevice: "not-run",
      };
      record.lastCompile = compile;
      report.firmware.compile = compile;
      const check = report.checks.find((item) => item.id === "firmware.compile");
      if (check) check.status = "tool-unavailable";
      await atomicWrite(
        join(this.versionDir(record.id), "report.json"),
        JSON.stringify(report, null, 2),
      );
      await this.persistVersion(record);
      return compile;
    }
    const startedAt = this.now();
    let stdout = "";
    let stderr = "";
    let exitCode = 0;
    try {
      const result = await execFileAsync(
        platformio.path,
        [...(platformio.args ?? []), "run", "-d", project.directory, "-e", project.environment],
        {
          windowsHide: true,
          timeout: 360000,
          maxBuffer: 12 * 1024 * 1024,
          env: {
            ...process.env,
            ...platformio.env,
            PLATFORMIO_SETTING_ENABLE_TELEMETRY: "false",
            PLATFORMIO_DISABLE_PROGRESSBAR: "true",
            PYTHONIOENCODING: "utf-8",
          },
        },
      );
      stdout = String(result.stdout || "");
      stderr = String(result.stderr || "");
    } catch (error) {
      exitCode = Number(error?.code) || 1;
      stdout = String(error?.stdout || "");
      stderr = String(error?.stderr || error?.message || error);
    }
    const outputDir = join(project.directory, ".pio", "build", project.environment);
    let outputs = [];
    try {
      outputs = (await readdir(outputDir)).filter((name) =>
        /^firmware\.(?:bin|elf)$/i.test(name),
      );
    } catch {}
    const artifactHashes = [];
    for (const name of outputs) {
      const bytes = await readFile(join(outputDir, name));
      artifactHashes.push({
        name,
        size: bytes.length,
        sha256: sha256(bytes),
      });
    }
    const compile = {
      status: exitCode === 0 && outputs.length > 0 ? "passed" : "failed",
      engine: "platformio",
      executable: platformio.path.replaceAll("\\", "/"),
      environment: project.environment,
      exitCode,
      startedAt,
      elapsedAt: this.now(),
      elapsedMs: Math.max(0, this.now() - startedAt),
      artifacts: artifactHashes,
      stdoutTail: stdout.split(/\r?\n/).slice(-40),
      stderrTail: stderr.split(/\r?\n/).slice(-40),
      error: exitCode === 0 ? undefined : cleanText(stderr || stdout, 500),
      onDevice: "not-run",
    };
    record.lastCompile = compile;
    record.status = compile.status === "failed" ? "failed" : record.status;
    report.firmware.compile = compile;
    const check = report.checks.find((item) => item.id === "firmware.compile");
    if (check) check.status = compile.status;
    if (compile.status === "failed") {
      report.status = "failed";
      report.verified = false;
      record.status = "failed";
    }
    await atomicWrite(join(project.directory, "compile-report.json"), JSON.stringify(compile, null, 2));
    await atomicWrite(
      join(this.versionDir(record.id), "report.json"),
      JSON.stringify(report, null, 2),
    );
    await this.persistVersion(record);
    await this.audit?.append({
      type: "cross_domain.firmware.compiled",
      projectName: record.project?.name || "",
      state: compile.status,
      message: `固件编译${compile.status === "passed" ? "通过" : "失败"}`,
      details: {
        errorCode: compile.status === "failed" ? "PLATFORMIO_BUILD_FAILED" : "",
        total: outputs.length,
        completed: compile.status === "passed",
      },
    });
    return compile;
  }
}

export const CROSS_DOMAIN_CONSTANTS = Object.freeze({
  MIL_TO_MM,
  MAX_VERSIONS,
});
