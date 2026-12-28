const MAX_REFERENCES = 12;

function text(value) {
  return typeof value === "string" ? value.trim() : "";
}

function invalid(ref, reason) {
  return { ...ref, valid: false, invalidReason: reason };
}

function currentDocument(snapshot, documentId) {
  return snapshot?.currentDocument?.id === documentId ? snapshot.currentDocument : null
}

export function referenceKey(ref) {
  if (!ref || typeof ref !== "object") return "";
  if (ref.kind === "project") return `project:${ref.projectUuid}`;
  if (ref.kind === "board") return `board:${ref.projectUuid}:${ref.boardId}`;
  if (ref.kind === "document") {
    return `document:${ref.projectUuid}:${ref.boardId}:${ref.documentId}`;
  }
  if (ref.kind === "component") {
    return `component:${ref.projectUuid}:${ref.boardId}:${ref.documentId}:${ref.primitiveId}`;
  }
  if (ref.kind === "net") {
    return `net:${ref.projectUuid}:${ref.boardId}:${ref.documentId}:${ref.name}`;
  }
  return "";
}

export function resolveMakerMindReferences(rawReferences, snapshot) {
  if (!Array.isArray(rawReferences)) return { references: [], context: "", valid: true };
  if (rawReferences.length > MAX_REFERENCES) {
    return { references: [], context: "", valid: false, error: `最多引用 ${MAX_REFERENCES} 个工程对象` };
  }
  const projectUuid = text(snapshot?.project?.uuid);
  const boards = Array.isArray(snapshot?.boards) ? snapshot.boards : [];
  const components = Array.isArray(snapshot?.components) ? snapshot.components : [];
  const nets = Array.isArray(snapshot?.nets) ? snapshot.nets : [];
  const seen = new Set();
  const references = [];

  for (const raw of rawReferences) {
    const key = referenceKey(raw);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    if (!raw || raw.kind !== "project" && raw.kind !== "board" && raw.kind !== "document" && raw.kind !== "component" && raw.kind !== "net") {
      references.push(invalid(raw, "不支持的引用类型"));
      continue;
    }
    if (!projectUuid || text(raw.projectUuid) !== projectUuid) {
      references.push(invalid(raw, "工程已切换"));
      continue;
    }
    if (raw.kind === "project") {
      references.push({ ...raw, kind: "project", name: snapshot.project.name || raw.name, valid: true });
      continue;
    }
    const board = boards.find((item) => item.id === raw.boardId);
    if (!board) {
      references.push(invalid(raw, "板已不存在"));
      continue;
    }
    if (raw.kind === "board") {
      references.push({ ...raw, kind: "board", name: board.name, valid: true });
      continue;
    }
    const active = currentDocument(snapshot, raw.documentId);
    if (!active) {
      references.push(invalid(raw, "已切换到其他文档"));
      continue;
    }
    if (raw.kind === "document") {
      references.push({
        ...raw,
        name: active.name,
        documentType: active.type === 3 ? "pcb" : "schematic",
        valid: true,
      });
      continue;
    }
    if (raw.kind === "component") {
      const component = components.find(
        (item) => item.primitiveId === raw.primitiveId && item.ref === raw.ref,
      );
      if (!component) {
        references.push(invalid(raw, "器件已不存在或已被重新创建"));
        continue;
      }
      references.push({
        ...raw,
        kind: "component",
        documentType: active.type === 3 ? "pcb" : "schematic",
        name: component.name,
        footprint: component.footprint,
        manufacturerId: component.manufacturerId,
        ...(typeof component.x === "number" ? { x: component.x } : {}),
        ...(typeof component.y === "number" ? { y: component.y } : {}),
        valid: true,
      });
      continue;
    }
    if (active.type !== 3 || !nets.includes(raw.name)) {
      references.push(invalid(raw, "网络已不存在或当前不在 PCB 文档"));
      continue;
    }
    references.push({ ...raw, kind: "net", valid: true });
  }

  const valid = references.every((ref) => ref.valid);
  if (!valid || references.length === 0) {
    return {
      references,
      context: "",
      valid,
      ...(references.length === 0 ? {} : { error: "部分工程引用已失效，请移除或重新选择" }),
    };
  }
  const lines = references.map((ref) => {
    if (ref.kind === "project") return `- 工程：${ref.name}`;
    if (ref.kind === "board") return `- 板：${ref.name}`;
    if (ref.kind === "document") {
      return `- ${ref.documentType === "pcb" ? "PCB" : "原理图"}：${ref.name}`;
    }
    if (ref.kind === "component") {
      const fields = [
        ref.name ? `当前值=${ref.name}` : "",
        ref.manufacturerId ? `制造商料号=${ref.manufacturerId}` : "",
        ref.footprint ? `封装=${ref.footprint}` : "",
        typeof ref.x === "number" ? `X=${ref.x}` : "",
        typeof ref.y === "number" ? `Y=${ref.y}` : "",
      ].filter(Boolean);
      const prefix = ref.documentType === "pcb" ? "PCB" : "原理图";
      return `- ${prefix} / ${ref.ref}：${fields.join("，") || "当前对象"}`;
    }
    return `- PCB / 网络 ${ref.name}`;
  });
  return {
    references,
    context: `[MakerMind 引用上下文]\n${lines.join("\n")}\n[/MakerMind 引用上下文]`,
    valid: true,
  };
}

export function appendMakerMindReferenceContext(prompt, context) {
  const clean = text(context);
  if (!clean) return prompt;
  return `${prompt.trimEnd()}\n\n${clean}`;
}

export function extractMakerMindReferenceContext(prompt) {
  const match = String(prompt || "").match(
    /\[MakerMind 引用上下文\][\s\S]*?\[\/MakerMind 引用上下文\]/,
  );
  return match?.[0] || "";
}

export const MAKERMIND_REFERENCE_MAX = MAX_REFERENCES;
