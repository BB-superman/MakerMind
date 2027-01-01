import {compareBoardNetlist,comparisonText} from './netlist-comparison.mjs'
import {reviewPcb} from './pcb-review.mjs'
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { randomUUID } from "node:crypto";

export const REVIEW_RULE_IDS = Object.freeze([
  "MM-PCB-HARDWARE",
  "MM-NETLIST-UNAVAILABLE",
  "MM-MISSING-REF",
  "MM-DUPLICATE-REF",
  "MM-CROSS-PAGE-DUPLICATE-REF",
  "MM-NET-NAME-COLLISION",
  "MM-SINGLE-PIN-NET",
  "MM-MISSING-MPN",
  "MM-PCB-UNAVAILABLE",
  "MM-PCB-DUPLICATE-REF",
  "MM-SCHEMATIC-ONLY-COMPONENT",
  "MM-PCB-ONLY-COMPONENT",
  "MM-PAD-NET-MISMATCH",
  "OFFICIAL-SCH-DRC-ERROR",
  "OFFICIAL-SCH-DRC-UNAVAILABLE",
  "OFFICIAL-SCH-DRC",
  "OFFICIAL-NETLIST-ERROR",
  "OFFICIAL-PCB-DRC-ERROR",
  "OFFICIAL-PCB-DRC-UNAVAILABLE",
  "OFFICIAL-PCB-DRC",
  "OFFICIAL-NETLIST-MISMATCH",
]);

const REF_PATTERN = /^[A-Za-z][A-Za-z0-9_.-]{0,39}$/;

function normalizedRef(value) {
  return String(value || "").trim().toUpperCase();
}

function normalizedNet(value) {
  return String(value || "").trim();
}

function flattenItems(value) {
  if (value === undefined || value === null) return [];
  if (Array.isArray(value)) return value.flatMap(flattenItems);
  if (typeof value !== "object") return [value];
  for (const key of ["violations", "items", "errors", "children"]) {
    if (Array.isArray(value[key])) return value[key].flatMap(flattenItems);
  }
  return [value];
}

function severityFromOfficial(item, fallback = "error") {
  const text = `${item?.type || ""} ${item?.severity || ""} ${item?.errorType || ""} ${item?.level || ""}`;
  if (/warn/i.test(text)) return "warning";
  if (/info/i.test(text)) return "info";
  if (/error|fatal/i.test(text)) return "error";
  return fallback;
}

function rawOfficialMessage(item, fallback) {
  if (typeof item === "string") return item;
  return String(
    item?.explanation ||
      item?.message ||
      item?.description ||
      item?.ruleName ||
      item?.errorType ||
      fallback,
  )
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 600);
}

export function normalizeProjectGraph(raw) {
  if (!raw || typeof raw !== "object") throw Error("工程图数据无效");
  const project = raw.project || {};
  const boardsRaw = Array.isArray(raw.boards) ? raw.boards : [];
  const canvasComponents = [];
  const pages = [];
  const pcbBoards = [];
  const officialSchematicDrc = [];
  const officialPcbDrc = [];

  for (const board of boardsRaw) {
    const boardId = String(board.id || board.name || "board");
    const boardName = String(board.name || "Board");
    for (const page of board.schematic?.pages || []) {
      const pageId = String(page.id || page.name || "page");
      const pageRecord = {
        boardId,
        boardName,
        pageId,
        pageName: String(page.name || "Page"),
        error: String(page.error || ""),
      };
      pages.push(pageRecord);
      for (const component of page.components || []) {
        canvasComponents.push({
          ...component,
          ref: normalizedRef(component.ref),
          boardId,
          boardName,
          pageId,
          pageName: pageRecord.pageName,
        });
      }
      const items = flattenItems(page.drc);
      if (page.drcError) {
        officialSchematicDrc.push({
          boardId,
          pageId,
          pageName: pageRecord.pageName,
          error: String(page.drcError),
          checked: false,
          state: "error",
          items: [],
        });
      } else if (items.length || page.drc !== undefined && page.drc !== null) {
        officialSchematicDrc.push({
          boardId,
          pageId,
          pageName: pageRecord.pageName,
          error: "",
          checked: true,
          state: items.length ? "failed" : "passed",
          items,
        });
      } else {
        officialSchematicDrc.push({
          boardId,
          pageId,
          pageName: pageRecord.pageName,
          error: "",
          checked: false,
          state: "unavailable",
          items: [],
        });
      }
    }
    if (board.pcb) {
      const pcb = board.pcb;
      const pcbId = String(pcb.id || boardId);
      const outline = Array.isArray(pcb.outline)
        ? pcb.outline
            .map((points) =>
              (Array.isArray(points) ? points : [])
                .map((point) =>
                  Array.isArray(point) && point.length >= 2
                    ? [Number(point[0]), Number(point[1])]
                    : null,
                )
                .filter((point) => point && point.every(Number.isFinite)),
            )
            .filter((points) => points.length >= 2)
        : [];
      const outlinePoints = outline.flat();
      const bounds = outlinePoints.length
        ? {
            minX: Math.min(...outlinePoints.map((point) => point[0])),
            minY: Math.min(...outlinePoints.map((point) => point[1])),
            maxX: Math.max(...outlinePoints.map((point) => point[0])),
            maxY: Math.max(...outlinePoints.map((point) => point[1])),
          }
        : null;
      const pcbComponents = (pcb.components || []).map((component) => ({
        ...component,
        ref: normalizedRef(component.ref),
        boardId,
        boardName,
        pcbId,
        pads: (component.pads || [])
          .map((pad) => ({
            ...pad,
            number: String(pad.number ?? "").trim(),
            net: normalizedNet(pad.net),
          }))
          .filter((pad) => pad.number || pad.net),
      }));
      const pcbNets = (pcb.nets || [])
        .map((net) => ({
          name: normalizedNet(net.name ?? net.net),
          length: Number(net.length) || 0,
          color: net.color || null,
        }))
        .filter((net) => net.name);
      pcbBoards.push({
        boardId,
        boardName,
        pcbId,
        name: String(pcb.name || "PCB"),
        components: pcbComponents,
        nets: pcbNets,
        outline,
        bounds,
        units: "mil",
          ...(pcb.hardwarePcb ? {hardwarePcb:pcb.hardwarePcb} : {}),
        error: String(pcb.error || ""),
      });
      const drc = pcb.drc && typeof pcb.drc === "object" ? pcb.drc : {};
      const items = flattenItems(drc.violations || drc.items || drc.errors);
      if (pcb.drcError || drc.error) {
        officialPcbDrc.push({
          boardId,
          pcbId,
          error: String(pcb.drcError || drc.error),
          checked: false,
          state: String(drc.state || "error"),
          totalCount: Number(drc.totalCount) || 0,
          items,
        });
      } else if (Object.keys(drc).length || items.length) {
        const rawState = String(drc.state || "").toLowerCase();
        const state = rawState ||
          (Array.isArray(drc.violations) ? (items.length ? "failed" : "passed") : "unknown");
        officialPcbDrc.push({
          boardId,
          pcbId,
          error: "",
          checked: state !== "unknown" && state !== "unavailable",
          state,
          totalCount: Number(drc.totalCount) || items.length,
          items,
        });
      } else {
        officialPcbDrc.push({
          boardId,
          pcbId,
          error: "",
          checked: false,
          state: "unavailable",
          totalCount: 0,
          items: [],
        });
      }
    }
  }

  const canvasByUnique = new Map(
    canvasComponents
      .filter((item) => item.uniqueId)
      .map((item) => [`${item.boardId}:${item.uniqueId}`, item]),
  );
  const canvasByRef = new Map();
  for (const component of canvasComponents) {
    if (!component.ref) continue;
    const key = `${component.boardId}:${component.ref}`;
    const list = canvasByRef.get(key) || [];
    list.push(component);
    canvasByRef.set(key, list);
  }

  const components = [];
  const referencedCanvasIds = new Set();
  const netlistSources = [];
  for (const board of boardsRaw) {
    const boardId = String(board.id || board.name || "board");
    const boardName = String(board.name || "Board");
    const candidates = [];
    if (board.schematic?.netlist && typeof board.schematic.netlist === "object") {
      candidates.push({ source: "sch_Netlist.getNetlist:json-v2", value: board.schematic.netlist });
    }
    if (
      !candidates.length &&
      boardsRaw.length === 1 &&
      raw.schematicNetlist &&
      typeof raw.schematicNetlist === "object"
    ) {
      candidates.push({ source: "sch_Netlist.getNetlist:json-v2", value: raw.schematicNetlist });
    }
    const boardError = String(
      board.schematic?.netlistError ||
        (boardsRaw.length === 1 ? raw.schematicNetlistError : "") ||
        "",
    );
    if (!candidates.length) {
      netlistSources.push({ boardId, source: "unavailable", error: boardError });
      continue;
    }
    for (const candidate of candidates) {
      const netlist = candidate.value;
      netlistSources.push({ boardId, source: candidate.source, error: "" });
      if (!netlist?.components || typeof netlist.components !== "object") continue;
      for (const [uniqueId, item] of Object.entries(netlist.components)) {
        const props = item?.props || {};
        const ref = normalizedRef(props.Designator);
        const canvas =
          canvasByUnique.get(`${boardId}:${uniqueId}`) ||
          (canvasByRef.get(`${boardId}:${ref}`) || [])[0] ||
          null;
        if (canvas) referencedCanvasIds.add(canvas);
        const pins = Object.values(item?.pinInfoMap || {}).map((pin) => {
          const number = String(pin?.number ?? pin?.props?.["Pin Number"] ?? "");
          const canvasPin = canvas?.pins?.find((value) => String(value.number) === number);
          return {
            number,
            name: String(pin?.name || ""),
            net: normalizedNet(pin?.net),
            type: String(pin?.pinType || canvasPin?.type || ""),
            noConnected: Boolean(canvasPin?.noConnected),
          };
        });
        components.push({
          id: `${canvas?.boardId || boardId}:${canvas?.pageId || "project"}:${uniqueId}`,
          uniqueId: String(props["Unique ID"] || uniqueId),
          ref,
          name: String(props.Name || canvas?.name || ""),
          manufacturer: String(canvas?.manufacturer || ""),
          manufacturerId: String(
            props.ManufacturerId || props.MPN || canvas?.manufacturerId || "",
          ),
          supplier: String(canvas?.supplier || ""),
          supplierId: String(props.SupplierId || canvas?.supplierId || ""),
          footprint: String(props.FootprintName || canvas?.footprint || ""),
          supplierPackage: String(props["Supplier Footprint"] || ""),
          datasheet: String(props.Datasheet || ""),
          deviceName: String(props.DeviceName || ""),
          addIntoBom: props["Add into BOM"] !== "no" && canvas?.addIntoBom !== false,
          addIntoPcb: props["Convert to PCB"] !== "no" && canvas?.addIntoPcb !== false,
          boardId: String(canvas?.boardId || boardId),
          boardName: String(canvas?.boardName || boardName),
          pageId: String(canvas?.pageId || ""),
          pageName: String(canvas?.pageName || ""),
          primitiveId: String(canvas?.primitiveId || ""),
          x: Number(canvas?.x) || 0,
          y: Number(canvas?.y) || 0,
          rotation: Number(canvas?.rotation) || 0,
          otherProperty:
            canvas?.otherProperty && typeof canvas.otherProperty === "object"
              ? { ...canvas.otherProperty }
              : {},
          pins,
          source: "sch-netlist+canvas",
        });
      }
    }
  }
  for (const canvas of canvasComponents) {
    if (referencedCanvasIds.has(canvas) || !canvas.ref) continue;
    components.push({
      id: `${canvas.boardId}:${canvas.pageId}:${canvas.uniqueId || canvas.primitiveId || canvas.ref}`,
      uniqueId: String(canvas.uniqueId || ""),
      ref: canvas.ref,
      name: String(canvas.name || ""),
      manufacturer: String(canvas.manufacturer || ""),
      manufacturerId: String(canvas.manufacturerId || ""),
      supplier: String(canvas.supplier || ""),
      supplierId: String(canvas.supplierId || ""),
      footprint: String(canvas.footprint || ""),
      deviceName: "",
      addIntoBom: canvas.addIntoBom !== false,
      addIntoPcb: canvas.addIntoPcb !== false,
      boardId: canvas.boardId,
      boardName: canvas.boardName,
      pageId: canvas.pageId,
      pageName: canvas.pageName,
      primitiveId: String(canvas.primitiveId || ""),
      x: Number(canvas.x) || 0,
      y: Number(canvas.y) || 0,
      rotation: Number(canvas.rotation) || 0,
      otherProperty:
        canvas.otherProperty && typeof canvas.otherProperty === "object"
          ? { ...canvas.otherProperty }
          : {},
      pins: (canvas.pins || []).map((pin) => ({
        number: String(pin.number || ""),
        name: String(pin.name || ""),
        net: "",
        type: String(pin.type || ""),
        noConnected: Boolean(pin.noConnected),
      })),
      source: "canvas-only",
    });
  }

  const netMap = new Map();
  for (const component of components) {
    for (const pin of component.pins) {
      if (!pin.net) continue;
      const key = `${component.boardId}\u0000${pin.net}`;
      const list = netMap.get(key) || [];
      list.push({
        ref: component.ref,
        pin: pin.number,
        pinName: pin.name,
        componentId: component.id,
        boardId: component.boardId,
        pageId: component.pageId,
        pageName: component.pageName,
      });
      netMap.set(key, list);
    }
  }
  const nets = [...netMap.entries()]
    .map(([key, pins]) => {
      const [boardId, name] = key.split("\u0000");
      return {
        boardId,
        name,
        pins,
        pinCount: pins.length,
        pages: [...new Set(pins.map((pin) => pin.pageId).filter(Boolean))],
      };
    })
    .sort((a, b) => a.boardId.localeCompare(b.boardId) || a.name.localeCompare(b.name));

  const boards = boardsRaw.map((board) => {
    const boardId = String(board.id || board.name || "board");
    return {
      id: boardId,
      name: String(board.name || "Board"),
      pages: pages
        .filter((page) => page.boardId === boardId)
        .map((page) => ({ id: page.pageId, name: page.pageName })),
      pcb: pcbBoards.find((pcb) => pcb.boardId === boardId) || null,
    };
  });

  const missingNetlists = netlistSources.filter((item) => item.source === "unavailable");
  const schematicNetlistState = !netlistSources.length || missingNetlists.length === netlistSources.length
    ? "unavailable"
    : missingNetlists.length
      ? "partial"
      : "sch_Netlist.getNetlist:json-v2";

  return {
    schemaVersion: 1,
    capturedAt: Number(raw.capturedAt) || Date.now(),
    project: {
      uuid: String(project.uuid || ""),
      name: String(project.name || project.friendlyName || ""),
      path: String(project.path || ""),
    },
    boards,
    pages,
    components,
    nets,
    pcbBoards,
    officialChecks: {
      schematicDrc: officialSchematicDrc,
      pcbDrc: officialPcbDrc,
    },
    sources: {
      schematicNetlist: schematicNetlistState,
      schematicNetlistBoards: netlistSources,
      schematicNetlistError: String(
        raw.schematicNetlistError ||
          netlistSources.map((item) => item.error).filter(Boolean).join("; ") ||
          "",
      ),
      schematicCanvas: "sch_PrimitiveComponent.getAll",
      pcbCanvas: "pcb_PrimitiveComponent.getAll+getAllPins+pcb_Net.getAllNets",
      pcbDrc: "pcb_Drc.checkDetailed",
    },
  };
}

function findingCategory(ruleId) {
  if (ruleId.startsWith("OFFICIAL")) return "official-check";
  if (ruleId.includes("NET") || ruleId.includes("PAD")) return "connectivity";
  if (ruleId.includes("MPN") || ruleId.includes("REF")) return "annotation-and-bom";
  if (ruleId.includes("COMPONENT")) return "document-consistency";
  return "structure";
}

function makeFinding(ruleId, severity, title, message, objects = [], evidence = {}, suggestion = "", source = "makermind-rule") {
  // Finding shape and stable rule anchors follow the MIT-licensed kicad-happy
  // finding schema (commit 84dd153ff6bb4f9489d8d2d1876bdc94b338bda1). The
  // EasyEDA data extraction and rule predicates are MakerMind's own.
  const key = objects
    .map((item) => {
      const identity = item.id || [item.ref, item.pin].filter(Boolean).join(".") || item.net || "";
      return `${item.kind}:${identity}`;
    })
    .sort()
    .join("|") || "project";
  return {
    id: `${ruleId}:${key}`.slice(0, 240),
    ruleId,
    category: findingCategory(ruleId),
    severity,
    title,
    summary: title,
    message,
    description: message,
    objects,
    evidence,
    suggestion,
    recommendation: suggestion,
    source,
    evidenceSource: source.startsWith("official-") ? "official-api" : "topology",
    confidence: ruleId === "MM-NET-NAME-COLLISION" ? "heuristic" : "deterministic",
    verified: true,
  };
}

export function analyzeProjectGraph(graph) {
  const findings = [];
  const components = Array.isArray(graph.components) ? graph.components : [];
  const nets = Array.isArray(graph.nets) ? graph.nets : [];
  const pcbBoards = Array.isArray(graph.pcbBoards) ? graph.pcbBoards : [];

  if (graph.sources?.schematicNetlist !== "sch_Netlist.getNetlist:json-v2") {
    const partial = graph.sources?.schematicNetlist === "partial";
    findings.push(
      makeFinding(
        "MM-NETLIST-UNAVAILABLE",
        "warning",
        partial ? "部分原理图网表未读取成功" : "原理图网表未读取成功",
        partial
          ? "至少一块板缺少官方网表；缺失板只能检查画布器件，无法确认引脚与网络连接完整性。"
          : "当前只能检查画布器件，无法确认引脚与网络连接完整性。",
        [{ kind: "project", id: graph.project?.uuid || "" }],
        { error: graph.sources?.schematicNetlistError || "sch_Netlist.getNetlist 不可用" },
        "在嘉立创 EDA 中确认工程已完全加载后重新运行体检。",
      ),
    );
  }

  const refs = new Map();
  const missingRefs = [];
  for (const component of components) {
    if (!component.ref) {
      missingRefs.push(component);
      continue;
    }
    const list = refs.get(component.ref) || [];
    list.push(component);
    refs.set(component.ref, list);
  }
  for (const component of missingRefs) {
    findings.push(
      makeFinding(
        "MM-MISSING-REF",
        "warning",
        "器件缺少位号",
        `器件“${component.name || component.uniqueId || "未命名"}”没有位号，无法稳定绑定和核对。`,
        [{ kind: "component", id: component.id, pageId: component.pageId }],
        { component },
        "在嘉立创 EDA 中为该器件分配唯一位号后重新体检。",
      ),
    );
  }
  for (const [ref, list] of refs) {
    if (!REF_PATTERN.test(ref) || list.length <= 1) continue;
    // A multi-unit symbol can legitimately repeat its designator on several
    // units. It is a duplicate only when distinct symbol instances share the
    // same designator, matching kicad-happy's annotation-audit distinction.
    const instances = new Set(list.map((component) => component.uniqueId || component.id));
    if (instances.size <= 1) continue;
    const pagesWithRef = [...new Set(list.map((component) => component.pageName).filter(Boolean))];
    const crossPage = pagesWithRef.length > 1;
    findings.push(
      makeFinding(
        crossPage ? "MM-CROSS-PAGE-DUPLICATE-REF" : "MM-DUPLICATE-REF",
        "error",
        `位号 ${ref} 重复`,
        crossPage
          ? `位号 ${ref} 分布在 ${pagesWithRef.join("、")}，且对应不同器件实例；跨页网络和 BOM 可能无法确定对应对象。`
          : `工程中发现 ${list.length} 个位号均为 ${ref} 的器件，网络和 BOM 可能无法确定对应对象。`,
        list.map((component) => ({
          kind: "component",
          ref,
          id: component.id,
          pageId: component.pageId,
          pageName: component.pageName,
        })),
        {
          ref,
          crossPage,
          pages: pagesWithRef,
          occurrences: list.map((component) => ({
            uniqueId: component.uniqueId,
            pageName: component.pageName,
            name: component.name,
          })),
        },
        "在嘉立创 EDA 中修改重复位号，确保每个器件唯一。",
      ),
    );
  }

  const normalizedNets = new Map();
  for (const net of nets) {
    const key = `${net.boardId || ""}\u0000${net.name.trim().toLowerCase()}`;
    const list = normalizedNets.get(key) || [];
    list.push(net.name);
    normalizedNets.set(key, list);
  }
  for (const [, names] of normalizedNets) {
    const unique = [...new Set(names)];
    if (unique.length <= 1) continue;
    findings.push(
      makeFinding(
        "MM-NET-NAME-COLLISION",
        "warning",
        "网络名称仅大小写或空格不同",
        `发现容易混淆的网络名称：${unique.join("、")}。`,
        unique.map((name) => ({ kind: "net", net: name })),
        { names: unique },
        "确认这些网络是否需要合并，或改成可明显区分的名称。",
      ),
    );
  }
  for (const net of nets) {
    if (net.pinCount !== 1) continue;
    if (/^(NC|NO_CONNECT|UNCONNECTED|NET-?)$/i.test(net.name.trim())) continue;
    const pin = net.pins[0];
    findings.push(
      makeFinding(
        "MM-SINGLE-PIN-NET",
        "warning",
        `网络 ${net.name} 只有一个引脚`,
        `网络 ${net.name} 仅连接到 ${pin.ref}.${pin.pin}${pin.pageName ? `（${pin.pageName}）` : ""}，可能是未完成连接或保留测试点。`,
        [{ kind: "net", net: net.name }, { kind: "component", ref: pin.ref, pageId: pin.pageId }, { kind: "pin", ref: pin.ref, pin: pin.pin }],
        { pin },
        "确认该网络是否应连接其他器件；若是刻意保留的测试点，请在备注中说明。",
      ),
    );
  }

  for (const component of components) {
    if (!component.addIntoBom) continue;
    if (!/^(U|Q|IC|Y)\d/i.test(component.ref) && !/^IC$/i.test(component.deviceName || "")) continue;
    if (component.manufacturerId || component.supplierId) continue;
    findings.push(
      makeFinding(
        "MM-MISSING-MPN",
        "warning",
        `${component.ref} 缺少制造商料号`,
        `有源或关键器件 ${component.ref}（${component.name || "未命名"}）未绑定制造商料号，BOM 和替代料核对不可靠。`,
        [{ kind: "component", ref: component.ref, id: component.id, pageId: component.pageId, pageName: component.pageName }],
        { component: { ref: component.ref, name: component.name, footprint: component.footprint, manufacturerId: component.manufacturerId, supplierId: component.supplierId } },
        "在嘉立创 EDA 中为该器件绑定制造商料号或立创商城料号。",
      ),
    );
  }

  for (const pcb of pcbBoards) {
    if (pcb.error) {
      findings.push(
        makeFinding("MM-PCB-UNAVAILABLE", "warning", `${pcb.name} 未能读取`, pcb.error, [{ kind: "document", id: pcb.pcbId, name: pcb.name }], { boardId: pcb.boardId }, "在嘉立创 EDA 中确认 PCB 可正常打开后重新体检。"),
      );
      continue;
    }
    const pcbRefs = new Map();
    for (const component of pcb.components) {
      if (!component.ref) continue;
      const list = pcbRefs.get(component.ref) || [];
      list.push(component);
      pcbRefs.set(component.ref, list);
    }
    for (const [ref, list] of pcbRefs) {
      if (list.length <= 1) continue;
      findings.push(
        makeFinding("MM-PCB-DUPLICATE-REF", "error", `${pcb.name} 中位号 ${ref} 重复`, `PCB 中发现 ${list.length} 个位号 ${ref} 的器件。`, list.map((component) => ({ kind: "component", ref, id: component.primitiveId, boardId: pcb.boardId })), { ref, count: list.length }, "在嘉立创 EDA 中修正 PCB 位号。"),
      );
    }
    for (const component of components) {
      if (component.boardId && pcb.boardId && component.boardId !== pcb.boardId) continue;
      if (!component.ref || !component.addIntoPcb) continue;
      if (!pcbRefs.has(component.ref)) {
        findings.push(
          makeFinding("MM-SCHEMATIC-ONLY-COMPONENT", "warning", `${component.ref} 未出现在 ${pcb.name}`, `原理图器件 ${component.ref} 标记为转换到 PCB，但 PCB 中没有相同位号。`, [{ kind: "component", ref: component.ref, pageId: component.pageId }, { kind: "document", id: pcb.pcbId, name: pcb.name }], { component: { ref: component.ref, footprint: component.footprint }, pcbId: pcb.pcbId }, "在嘉立创 EDA 中执行“更新/转换到 PCB”并核对封装。"),
        );
      }
    }
    for (const pcbComponent of pcb.components) {
      if (!pcbComponent.ref) continue;
      if (!refs.has(pcbComponent.ref)) {
        findings.push(
          makeFinding("MM-PCB-ONLY-COMPONENT", "warning", `${pcbComponent.ref} 未出现在原理图`, `PCB 器件 ${pcbComponent.ref} 没有对应的原理图位号。`, [{ kind: "component", ref: pcbComponent.ref, boardId: pcb.boardId }, { kind: "document", id: pcb.pcbId, name: pcb.name }], { pcbComponent: { ref: pcbComponent.ref, footprint: pcbComponent.footprint } }, "确认是否应在原理图中补充器件，或从 PCB 中删除多余对象。"),
        );
        continue;
      }
      const schematic = refs.get(pcbComponent.ref)[0];
      const schPins = new Map((schematic.pins || []).map((pin) => [String(pin.number), pin]));
      for (const pad of pcbComponent.pads || []) {
        const pin = schPins.get(String(pad.number));
        if (!pin || pin.noConnected) continue;
        const schNet = normalizedNet(pin.net);
        const pcbNet = normalizedNet(pad.net);
        if (schNet === pcbNet) continue;
        findings.push(
          makeFinding(
            "MM-PAD-NET-MISMATCH",
            "error",
            `${pcbComponent.ref}.${pad.number} 网络不一致`,
            `原理图引脚网络为“${schNet || "未连接"}”，${pcb.name} 焊盘网络为“${pcbNet || "未连接"}”。`,
            [{ kind: "component", ref: pcbComponent.ref, boardId: pcb.boardId }, { kind: "pin", ref: pcbComponent.ref, pin: pad.number }, { kind: "net", net: schNet || pcbNet }],
            { schematicNet: schNet, pcbNet, padId: pad.padId, pageName: schematic.pageName, pcbId: pcb.pcbId },
            "在嘉立创 EDA 中同步原理图与 PCB 网络表，并复核该焊盘连接。",
          ),
        );
      }
    }
  }

  for (const entry of graph.officialChecks?.schematicDrc || []) {
    if (entry.error) {
      findings.push(
        makeFinding("OFFICIAL-SCH-DRC-ERROR", "warning", "原理图 DRC 未完成", entry.error, [{ kind: "document", id: entry.pageId, name: entry.pageName }], { boardId: entry.boardId }, "在嘉立创 EDA 中打开该图页后重新运行官方 DRC。", "official-erc"),
      );
    } else if (entry.checked === false || /unknown|unavailable/i.test(entry.state || "")) {
      findings.push(
        makeFinding(
          "OFFICIAL-SCH-DRC-UNAVAILABLE",
          "warning",
          "原理图官方 DRC 未验证",
          "当前客户端没有返回该图页的官方 DRC 结果，不能据此判定为通过。",
          [{ kind: "document", id: entry.pageId, name: entry.pageName }],
          { boardId: entry.boardId, state: entry.state || "unavailable" },
          "确认当前客户端支持该官方 DRC 接口后重新运行体检。",
          "official-erc",
        ),
      );
    }
    for (const item of entry.items || []) {
      const severity = severityFromOfficial(item, "error");
      findings.push(
        makeFinding(
          /NETLIST|IMPORT/i.test(`${item?.ruleName || ""} ${item?.errorType || ""}`)
            ? "OFFICIAL-NETLIST-ERROR"
            : "OFFICIAL-SCH-DRC",
          severity,
          String(item?.ruleName || item?.type || "原理图官方 DRC"),
          rawOfficialMessage(item, "官方原理图 DRC 检出违规"),
          [{ kind: "document", id: entry.pageId, name: entry.pageName }],
          { boardId: entry.boardId, pageId: entry.pageId, raw: item },
          "在嘉立创 EDA 中查看该 DRC 项并按官方提示修正。",
          "official-erc",
        ),
      );
    }
  }
  for (const entry of graph.officialChecks?.pcbDrc || []) {
    const board=pcbBoards.find(b=>b.boardId===entry.boardId&&b.pcbId===entry.pcbId)
    const padById=new Map()
    for(const c of board?.components||[])for(const pad of c.pads||[])if(pad.padId)padById.set(pad.padId,{ref:c.ref,pin:pad.number,net:pad.net})
    let comparison
    if (entry.error) {
      findings.push(
        makeFinding("OFFICIAL-PCB-DRC-ERROR", "warning", "PCB 官方 DRC 未完成或结果不完整", entry.error, [{ kind: "document", id: entry.pcbId, name: "PCB" }], { boardId: entry.boardId }, "在嘉立创 EDA 中打开 PCB 后重新运行官方 DRC。", "official-drc"),
      );
    } else if (entry.checked === false || /unknown|unavailable/i.test(entry.state || "")) {
      findings.push(
        makeFinding(
          "OFFICIAL-PCB-DRC-UNAVAILABLE",
          "warning",
          "PCB 官方 DRC 未验证",
          "当前客户端没有返回可用的 PCB 官方 DRC 结果，不能据此判定为通过。",
          [{ kind: "document", id: entry.pcbId, name: "PCB" }],
          { boardId: entry.boardId, state: entry.state || "unavailable" },
          "确认当前客户端支持该官方 DRC 接口后重新运行体检。",
          "official-drc",
        ),
      );
    }
    for (const item of entry.items || []) {
      const isNetlist = /Netlist|Import Changes/i.test(`${item?.ruleName || ""} ${item?.errorType || ""} ${item?.explanation || ""}`);
      const pad=padById.get(item?.obj1)
      const disconnected=item?.errorType==="No Connection"&&pad
      const location=disconnected?pad.ref+"."+pad.pin+" · "+(pad.net||"无网络"):""
      const objects=[{kind:"document",id:entry.pcbId,name:"PCB"}]
      if(pad)objects.push({kind:"pin",id:item.obj1,...pad,boardId:entry.boardId})
      if(isNetlist&&board)comparison??=compareBoardNetlist(components,board)
      const severity = severityFromOfficial(item, "error");
      findings.push(
        makeFinding(
          isNetlist ? "OFFICIAL-NETLIST-MISMATCH" : "OFFICIAL-PCB-DRC",
          severity,
          disconnected?location+" 未连接":String(item?.ruleName || item?.errorType || "PCB 官方 DRC"),
          disconnected?location+" 焊盘未连接，请检查实际走线。":rawOfficialMessage(item, "官方 PCB DRC 检出违规")+(isNetlist&&comparison?comparisonText(comparison):""),
          objects,
          { boardId: entry.boardId, pcbId: entry.pcbId, raw: item, ...(isNetlist&&comparison?{comparison}:{}) },
          isNetlist ? "在嘉立创 EDA 中执行“更新 PCB”并逐项核对原理图与 PCB 网络差异。" : "在嘉立创 EDA 中查看该 DRC 项并按官方提示修正。",
          "official-drc",
        ),
      );
    }
  }

  const hardwarePcb=pcbBoards.map(reviewPcb);
  for(const result of hardwarePcb){
    if(result.status==="passed"||!pcbBoards.some(p=>p.pcbId===result.id&&p.hardwarePcb))continue;
    const missing=result.status==="unknown";
    const item=makeFinding("MM-PCB-HARDWARE",missing?"info":"error",
      missing?"PCB 几何评价待复核":"PCB 几何评价失败",
      result.issues.map(i=>i.reason||i.code).join("，")||"缺少评价依据",
      [{kind:"pcb",id:result.id}],result.observed,"核对同版几何、工艺及检查证据");
    item.verified=!missing;
    findings.push(item);
  }
  const uniqueFindings = [...new Map(findings.map((item) => [item.id, item])).values()];
  const counts = { error: 0, warning: 0, info: 0 };
  for (const finding of uniqueFindings) counts[finding.severity] = (counts[finding.severity] || 0) + 1;
  return {
    schemaVersion: 1,
    generatedAt: Date.now(),
    project: graph.project,
    hardwarePcb,
    summary: {
      status: counts.error > 0 ? "failed" : counts.warning > 0 ? "passed_with_warnings" : "passed",
      passed: counts.error === 0 && counts.warning === 0,
      errors: counts.error,
      warnings: counts.warning,
      info: counts.info,
      total: uniqueFindings.length,
    },
    stats: {
      boards: graph.boards?.length || 0,
      pages: graph.pages?.length || 0,
      components: components.length,
      nets: nets.length,
      pcbComponents: pcbBoards.reduce((total, pcb) => total + pcb.components.length, 0),
      pcbNets: pcbBoards.reduce((total, pcb) => total + pcb.nets.length, 0),
    },
    findings: uniqueFindings.sort((left, right) => {
      const order = { error: 0, warning: 1, info: 2 };
      return order[left.severity] - order[right.severity] || left.ruleId.localeCompare(right.ruleId);
    }),
    sources: graph.sources,
    officialChecks: {
      schematicDrcRuns: graph.officialChecks?.schematicDrc?.length || 0,
      pcbDrcRuns: graph.officialChecks?.pcbDrc?.length || 0,
    },
  };
}

export class ReviewService {
  constructor({ directory }) {
    this.directory = directory;
    this.lastReport = null;
  }

  async init() {
    const file = join(this.directory, "latest.json");
    try {
      if (existsSync(file)) this.lastReport = JSON.parse(readFileSync(file, "utf8"));
    } catch {
      this.lastReport = null;
    }
  }

  run(graph, options = {}) {
    const normalized = normalizeProjectGraph(graph);
    const report = analyzeProjectGraph(normalized);
    report.id = randomUUID();
    report.trigger = String(options.trigger || "user");
    this.lastReport = report;
    try {
      mkdirSync(this.directory, { recursive: true });
      const file = join(this.directory, "latest.json");
      writeFileSync(file + ".tmp", JSON.stringify(report, null, 2));
      renameSync(file + ".tmp", file);
    } catch (error) {
      report.persistenceError = String(error?.message || error);
    }
    return report;
  }

  get() {
    return this.lastReport;
  }
}

