import { createServer } from "node:http";
import { randomUUID } from "node:crypto";
import { WebSocketServer } from "ws";

const base = `
const doc = await eda.dmt_SelectControl.getCurrentDocumentInfo()
const p = await eda.dmt_Project.getCurrentProjectInfo()
if(!p) throw Error("请打开工程")
const data = {project:p.name,uuid:p.uuid||doc?.parentProjectUuid,document:doc?.uuid,type:doc?.documentType}
`;
const reads = {
  project: base + "return data",
  components:
    base +
    `
 if(![1,3].includes(data.type)) throw Error("请打开原理图或 PCB")
 const items=await (data.type===1?eda.sch_PrimitiveComponent:eda.pcb_PrimitiveComponent).getAll()
 data.components=items.map(x=>({ref:x.getState_Designator(),name:x.getState_Name(),model:x.getState_ManufacturerId()})).filter(x=>x.ref)
 if((await eda.dmt_SelectControl.getCurrentDocumentInfo())?.uuid!==data.document) throw Error("文档已切换")
 return data`,
  nets:
    base +
    `
 if(data.type!==3) throw Error("请打开 PCB")
 data.nets=await eda.pcb_Net.getAllNetName()
 if((await eda.dmt_SelectControl.getCurrentDocumentInfo())?.uuid!==data.document) throw Error("文档已切换")
 return data`,
};
export function bridge() {
  const windows = new Map(),
    pending = new Map();
  let port = 49620,
    fault = "",
    selected = "";
  const service = "easyeda-bridge";
  const server = createServer((req, res) => {
    if (req.url != "/health" || req.method != "GET") {
      res.writeHead(404);
      res.end();
      return;
    }
    res.setHeader("Content-Type", "application/json");
    res.end(
      JSON.stringify({
        service,
        status: "ok",
        edaConnected: !!windows.size,
        edaWindowCount: windows.size,
      }),
    );
  });
  const ws = new WebSocketServer({ server, path: "/eda", maxPayload: 4 * 1024 * 1024 });
  ws.on("connection", (socket) => {
    socket.on("error", () => socket.terminate());
    socket.send(
      JSON.stringify({ type: "handshake", service, clientType: "eda", timestamp: Date.now() }),
    );
    let key = "";
    socket.on("message", (raw) => {
      let m;
      try {
        m = JSON.parse(raw.toString());
      } catch {
        return;
      }
      if (!m) return;
      if (m.type === "register" && !key && typeof m.windowId === "string" && m.windowId) {
        key = m.windowId;
        windows.get(key)?.terminate();
        windows.set(key, socket);
      }
      if (m.type === "ping")
        socket.send(JSON.stringify({ type: "pong", id: m.id, timestamp: Date.now() }));
      const task = pending.get(m.id);
      if (task?.socket === socket) {
        if (m.type === "result") task.done(null, m.result);
        if (m.type === "error") task.done(Error("EDA 读取失败，请核对当前工程与文档类型"));
      }
    });
    socket.on("close", () => {
      if (windows.get(key) === socket) {
        windows.delete(key);
        if (selected === key) selected = "";
      }
      for (const task of pending.values())
        if (task.socket === socket) task.done(Error("EDA 已断开"));
    });
  });
  ws.on("error", () => {});
  const listen = () => server.listen(port, "127.0.0.1");
  server.on("error", (e) => {
    if (e.code === "EADDRINUSE" && port < 49629) {
      port++;
      listen();
    } else fault = "EDA 端口不可用";
  });
  listen();
  return {
    status: () => ({
      port,
      fault,
      windows: [...windows.keys()],
      selected: selected || (windows.size === 1 ? [...windows.keys()][0] : ""),
    }),
    select(id) {
      if (!windows.has(id)) throw Error("窗口已断开");
      selected = id;
    },
    read(which) {
      return new Promise((resolve, reject) => {
        if (!Object.hasOwn(reads, which)) throw Error("禁止此操作");
        const windowId = this.status().selected,
          socket = windows.get(windowId);
        if (!socket) throw Error("请连接嘉立创EDA并选择窗口");
        const id = randomUUID();
        const done = (err, result) => {
          clearTimeout(timer);
          pending.delete(id);
          err ? reject(err) : resolve(result);
        };
        const timer = setTimeout(() => done(Error("EDA 读取超时")), 15000);
        pending.set(id, { socket, done });
        socket.send(
          JSON.stringify({
            type: "execute",
            windowId,
            id,
            code: reads[which],
            timestamp: Date.now(),
          }),
        );
      });
    },
    close() {
      for (const s of ws.clients) s.terminate();
      ws.close();
      server.close();
    },
  };
}
export function query(text) {
  if (/电源网络|网络名|PCB.*网络|netlist/i.test(text)) return "nets";
  if (/统计.*(电阻|电容|芯片|器件)|位号|元器件|器件列表|原理图.*(多少|哪些)/.test(text))
    return "components";
  if (/嘉立创|\bEDA\b|当前.*(工程|原理图|PCB)|打开.*工程/i.test(text)) return "project";
}
export function summarize(data, text) {
  if (!Array.isArray(data?.components)) return data;
  const counts = { R: 0, C: 0, U: 0, other: 0 };
  for (const ref of new Set(data.components.map((c) => c.ref))) {
    counts[/^[RCU]\d/i.test(ref) ? ref[0].toUpperCase() : "other"]++;
  }
  const { components, ...info } = data;
  return /统计|多少/.test(text)
    ? { ...info, counts, method: "当前页或板按位号去重，R 电阻 C 电容 U 芯片，仅按前缀估算" }
    : { ...data, counts };
}
