function conflict(lock, reason) {
  const error = Error(
    "锁定对象 " +
      lock.target +
      "（" +
      lock.kind +
      "）" +
      reason +
      "。请更换目标，或在需求面板确认调整锁定。",
  );
  error.code = "LOCK_CONFLICT";
  throw error;
}
function read(snapshot, lock) {
  const { target, kind } = lock;
  if (kind === "board") {
    const boards = snapshot.pcbs.filter(
      (b) => b.uuid === target || b.name === target || target === "板框",
    );
    if (boards.length !== 1 || !boards[0].outline?.length) conflict(lock, "无法唯一读取板框");
    return { ref: target, value: boards[0].outline };
  }
  const alias = /^(屏幕|显示屏|OLED)$/i.test(target)
    ? /OLED|SSD1306|显示屏/i
    : /^(USB|USB接口)$/i.test(target)
      ? /USB|TYPE-C/i
      : null;
  const all = [...snapshot.schematics, ...snapshot.pcbs].flatMap((d) => d.components);
  const refs = new Set(
    all
      .filter((c) => c.ref === target.toUpperCase() || alias?.test(c.name + " " + c.manufacturerId))
      .map((c) => c.ref),
  );
  if (refs.size !== 1) conflict(lock, "无法唯一识别，请指定器件位号");
  const [ref] = refs;
  const find = (docs) => docs.flatMap((d) => d.components.filter((c) => c.ref === ref));
  const pcb = find(snapshot.pcbs),
    sch = find(snapshot.schematics);
  if (pcb.length > 1 || sch.length > 1) conflict(lock, "位号不唯一");
  const c = pcb[0],
    s = sch[0];
  let value;
  switch (kind) {
    case "model":
      if (s?.name || s?.manufacturerId) value = [s.name, s.manufacturerId];
      break;
    case "footprint":
      if (c?.footprint || s?.footprint) value = [c?.footprint, s?.footprint];
      break;
    case "position":
    case "interface":
      if (Number.isFinite(c?.x) && Number.isFinite(c?.y)) value = [c.x, c.y];
      break;
    case "rotation":
      if (c && Number.isFinite(c.rotation) && c.rotationKnown !== false) value = c.rotation;
      break;
    case "pin":
      if (c?.pins?.length && c.pins.every((p) => p[0])) value = c.pins;
      break;
    case "preserve":
      value = [
        s?.name,
        s?.manufacturerId,
        s?.footprint,
        c?.manufacturerId,
        c?.footprint,
        s?.primitiveId,
        c?.primitiveId,
      ];
      break;
  }
  if (value === undefined) conflict(lock, "缺少可校验的工程数据");
  return { ref, value };
}
export function enforceLocks(items, operations, before, after) {
  for (const { lock, confirmed } of items) {
    if (!lock || !confirmed) continue;
    const initial = read(before, lock);
    for (const op of operations) {
      if (op.ref.toUpperCase() !== initial.ref) continue;
      if (
        (op.kind === "pcb.moveComponentBy" && ["position", "interface"].includes(lock.kind)) ||
        (op.kind === "schematic.setComponentName" && ["model", "preserve"].includes(lock.kind))
      )
        conflict(lock, "与变更计划冲突");
    }
    if (after && JSON.stringify(initial) !== JSON.stringify(read(after, lock)))
      conflict(lock, "回读与基线不一致");
  }
}

export function verifyPlanLocks(items, snapshot, baselines = []) {
  return items.filter(item => item.confirmed && item.lock).map(({ id, lock }) => {
    const { ref, value } = read(snapshot, lock);
    const prior = baselines.find(b => b.id === id && b.kind === lock.kind && b.target === lock.target);
    if (prior && (prior.ref !== ref || JSON.stringify(prior.value) !== JSON.stringify(value)))
      conflict(lock, "与上次核对的工程基线不一致，请恢复原值");
    return { id, kind: lock.kind, target: lock.target, ref, value };
  });
}
