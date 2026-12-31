import {join} from "node:path";
import {writeFileSync} from "node:fs";

function sheetLayout(groups) {
  const place = {};
  const boxes = groups.map(group => {
    const columns = Math.min(3, Math.ceil(Math.sqrt(group.length)));
    const rows = [];
    for (let i = 0; i < group.length; i += columns) {
      const parts = group.slice(i, i + columns);
      const width = parts.reduce((sum, p) => sum + p.width, 0);
      const height = Math.max(...parts.map(p => p.height));
      rows.push({parts, width, height});
    }
    return {rows, width: Math.max(...rows.map(row => row.width)) + 50,
      height: rows.reduce((sum, row) => sum + row.height, 0) + 50};
  });
  const target = Math.sqrt(boxes.reduce((sum,b) => sum + b.width*b.height, 0)*1.45);
  let left = 50, bottom = 60, rowHeight = 0;
  for (const box of boxes.sort((a,b) => b.height-a.height)) {
    if (left > 50 && left + box.width > target + 100) {
      bottom += rowHeight;
      left = 50;
      rowHeight = 0;
    }
    let y = bottom + 25;
    for (const row of box.rows) {
      let x = left + 25;
      for (const part of row.parts) {
        place[part.id] = [x + part.width/2, y + row.height/2, 0];
        x += part.width;
      }
      y += row.height;
    }
    left += box.width;
    rowHeight = Math.max(rowHeight, box.height);
  }
  return place;
}

export function resolveCircuit(proposal, devices) {
  const parts = [], blocks = [], groups = [], powers = {};
  const ids = new Set();
  if (!Array.isArray(proposal?.blocks) || !proposal.blocks.length || proposal.blocks.length > 20)
    throw Error("需要明确的电路模块");
  for (const group of proposal.blocks) {
    if (!Array.isArray(group.parts) || !group.parts.length || !/^[\w +./-]{1,48}$/.test(group.title))
      throw Error("无效的模块描述");
    const boxes = [];
    for (const {id, key, value, pins} of group.parts) {
      if (!/^[A-Z]{1,6}\d{1,4}$/.test(id) || ids.has(id) || ids.size >= 80)
        throw Error("无效或重复的器件位号 "+id);
      ids.add(id);
      const device = devices.find(p => p.key === key && p.supplierId);
      const numbers = device ? device.symbol.pins.map(p => p.pinNumber) : ["1","2"];
      if (!pins || Object.keys(pins).length !== numbers.length || !numbers.every(n => Object.hasOwn(pins,n)))
        throw Error(id+" 引脚与系统库不符");
      for (const net of Object.values(pins)) {
        if (typeof net !== "string" || !/^[A-Za-z0-9+][A-Za-z0-9+_-]{0,31}$/.test(net))
          throw Error(id+" 网络名称无效");
        if (/^(GND|VSS|AGND|DGND)$/.test(net)) powers[net]="down";
        if (/^(VCC|VBUS|VIN|VDD|\d+V\d*)$/.test(net)) powers[net]="up";
      }
      if (device) {
        parts.push({id, ic:device.name, lcsc:device.supplierId, pins});
      } else {
        if (key !== undefined || !/^[RC]\d+$/.test(id) || !/^\d+(\.\d+)?([RkM]|[pnu]F)?$/.test(value))
          throw Error(id+" 缺少可用的库器件或阻容值");
        parts.push({id, value, symbol:id[0]==="R"?"RES":"CAP", footprint:id[0]+"0603", pins});
      }
      const box = device?.symbol.fullBBox;
      const span = (min,max) => 2*Math.max(Math.abs(min), Math.abs(max));
      const width = box ? span(box.minX, box.maxX) : 60;
      const height = box ? span(box.minY, box.maxY) : 60;
      boxes.push({id, width:Math.ceil((width+220)/20)*20, height:Math.ceil((height+150)/20)*20});
    }
    groups.push(boxes);
    blocks.push({title:group.title,parts:boxes.map(p => p.id)});
  }
  return {parts, blocks, powers, place:sheetLayout(groups)};
}

export async function buildBlankSchematic(service, work, proposal, devices, signal) {
  const {parts,blocks,powers,place} = resolveCircuit(proposal,devices);
  const name = "Design";
  const design = {name, parts, blocks, powers, board:{width:2000,height:2000,layers:2}};
  return service.buildSchematic(design,name,work,work,signal,undefined,geometry => {
    writeFileSync(join(work,"geometry.json"),JSON.stringify(geometry,null,2));
  },place);
}
