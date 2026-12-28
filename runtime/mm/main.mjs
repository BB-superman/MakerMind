import { app, ipcMain, dialog, safeStorage, shell } from "electron";
import { join, delimiter } from "node:path";
import { existsSync, readFileSync, writeFileSync, renameSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { gateway, chat, endpoint, planTools } from "./model.mjs";
import {reference} from './tools.mjs'
import { catalog } from "./catalog.mjs";
import { EasyEdaCliAdapter } from "./eda.mjs";

export async function startMakerMind() {
  const folder = app.getPath("userData"),
    file = join(folder, "mm-connections.bin"),
    home = join(folder, "mm-pi");
  const runtime = app.isPackaged
    ? join(process.resourcesPath, "mm-runtime")
    : join(app.getAppPath(), "..", "runtime");
  process.env.PI_CODING_AGENT_DIR = home;
  process.env.MAKERMIND_PI_HOME = home;
  process.env.MAKERMIND_PI_BIN = join(runtime, "node_modules", ".bin");
  process.env.PATH = process.env.MAKERMIND_PI_BIN + delimiter + process.env.PATH;
  const eda = new EasyEdaCliAdapter();
  let entries = [],
    poolEnabled = false,
    error = "";
  try {
    if (existsSync(file)) {
      const saved = JSON.parse(safeStorage.decryptString(readFileSync(file)));
      entries = Array.isArray(saved) ? saved : Array.isArray(saved.entries) ? saved.entries : [];
      poolEnabled = !Array.isArray(saved) && saved.poolEnabled === true;
    }
  } catch {
    error = "无法解密已有配置，请使用原 Windows 账户";
  }
  const proxy = await gateway(
    Object.assign(() => entries, { poolEnabled: () => poolEnabled }),
    eda,
    async (cfg, data) => {
      const r = await dialog.showMessageBox({
        type: "question",
        title: "MakerMind",
        message: "将本次工程数据发送至 " + cfg.base + " ？",
        detail: cfg.name + " · " + cfg.model + "\n" + data,
        buttons: ["取消", "仅本次允许"],
        defaultId: 0,
        cancelId: 0,
      });
      return r.response === 1;
    },
  );
  app.once("will-quit", () => {
    eda.close();
    proxy.server.close();
  });
  catalog(home, entries, proxy);
  let exe = [
    process.env.MAKERMIND_EDA_EXE,
    "D:/LeStoreDownload/lceda-pro/lceda-pro.exe",
    join(process.env.LOCALAPPDATA || "", "Programs", "lceda-pro", "lceda-pro.exe"),
    "C:/Program Files/lceda-pro/lceda-pro.exe",
  ].find((x) => x && existsSync(x));
  eda.exe=exe; let running = false;
  async function detect() {
    try {
      running = /lceda-pro\.exe/i.test(
        (
          await promisify(execFile)("tasklist.exe", ["/FI", "IMAGENAME eq lceda-pro.exe", "/NH"], {
            windowsHide: true,
          })
        ).stdout,
      );
    } catch {
      running = false;
    }
    await eda.connect(running)
  }
  void detect();
  const timer = setInterval(detect, 8000);
  timer.unref();
  ipcMain.handle("mm:settings", async (event, op, args = {}) => {
    const frame = event.senderFrame;
    if (
      !frame ||
      frame !== event.sender.mainFrame ||
      !/^file:.*\/renderer\/index\.html(?:[?#]|$)/.test(frame.url)
    )
      throw Error("非本地工作台");
    if(op==='reference')return reference(args.key)
    if(op==="refresh"){await detect();return eda.status()}
    if (op === "status")
      return {
        ...eda.status(),
        exe,
        running,
        error,
        models: entries.map(({ id, name, base, model,capability,enabled }) => ({ id, name, base, model,capability,enabled: enabled !== false })),
        poolEnabled,
      };
    if (op === "select") {eda.selectSession(args.id);await detect();return eda.status()}
    if (op === "open") {
      if (!exe) {
        const r = await dialog.showOpenDialog({
          properties: ["openFile"],
          filters: [{ name: "嘉立创EDA", extensions: ["exe"] }],
        });
        if (r.canceled) return;
        if (!/[\\/]lceda-pro\.exe$/i.test(r.filePaths[0])) throw Error("请选择 lceda-pro.exe");
        exe = eda.exe = r.filePaths[0]; eda.version=undefined;
      }
      await eda.launch(path=>shell.openPath(path));
      return;
    }
    if(op==="open-project"){
      if(!exe)throw Error("未检测到嘉立创 EDA 专业版")
      const r=await dialog.showOpenDialog({
        title:"打开嘉立创 EDA 工程",
        properties:["openFile","openDirectory"],
        filters:[{name:"嘉立创 EDA 工程",extensions:["eprj3","eprj2","eprj","elib"]}],
      })
      if(r.canceled||!r.filePaths[0])return
      const result=await eda.openProjectPath(r.filePaths[0])
      running=true
      return result
    }
    if(op==="create-project"){
      if(!exe)throw Error("未检测到嘉立创 EDA 专业版")
      const result=await eda.createCloudProject(args.name)
      running=true
      return result
    }
    if (op === "read") return eda.read(args.which);
    if (error) throw Error(error);
    if (op === "set-pool") {
      if (typeof args.enabled !== "boolean") throw Error("Invalid model pool setting");
      if (args.enabled && !entries.some((entry) => entry.enabled !== false)) throw Error("Enable a model endpoint before turning on automatic switching");
      if (!safeStorage.isEncryptionAvailable()) throw Error("System encryption is unavailable");
      writeFileSync(file + ".tmp", safeStorage.encryptString(JSON.stringify({ version: 2, entries, poolEnabled: args.enabled })));
      renameSync(file + ".tmp", file);
      poolEnabled = args.enabled;
      catalog(home, entries, proxy);
      return { poolEnabled };
    }
    if (op === "reorder") {
      if (!Array.isArray(args.ids) || args.ids.length !== entries.length || new Set(args.ids).size !== entries.length || args.ids.some((id) => !entries.some((entry) => entry.id === id))) throw Error("Invalid model pool order");
      if (!safeStorage.isEncryptionAvailable()) throw Error("System encryption is unavailable");
      const byId = new Map(entries.map((entry) => [entry.id, entry]));
      const reordered = args.ids.map((id) => byId.get(id));
      writeFileSync(file + ".tmp", safeStorage.encryptString(JSON.stringify({ version: 2, entries: reordered, poolEnabled })));
      renameSync(file + ".tmp", file);
      entries = reordered;
      catalog(home, entries, proxy);
      return { poolEnabled };
    }
    if (op === "set-model-enabled") {
      const target = entries.find((entry) => entry.id === args.id);
      if (!target || typeof args.enabled !== "boolean") throw Error("Invalid model pool member");
      const next = entries.map((entry) => entry.id === target.id ? { ...entry, enabled: args.enabled } : entry);
      if (poolEnabled && !next.some((entry) => entry.enabled !== false)) throw Error("Keep at least one model enabled while automatic switching is on");
      if (!safeStorage.isEncryptionAvailable()) throw Error("System encryption is unavailable");
      writeFileSync(file + ".tmp", safeStorage.encryptString(JSON.stringify({ version: 2, entries: next, poolEnabled })));
      renameSync(file + ".tmp", file);
      entries = next;
      catalog(home, entries, proxy);
      return { poolEnabled };
    }
    const old = entries.find((c) => c.id === args.id);
    let next = entries.filter((c) => c !== old);
    if (op === "save" || op === "test" || op === "test-tools") {
      const { name, model, base } = args;
      endpoint(base);
      const key = args.key || (old?.base === base ? old.key : "");
      if (!name || !model || !key)
        throw Error("请填写供应商、模型、地址和密钥，地址变更时需重新输入密钥");
      const cfg = { name, model, base, key, id: old?.id || "mm-" + randomUUID(), enabled: true };
      if (op === "test-tools") {
        const calls = await planTools(
          cfg,
          { messages: [{ role: "user", content: "Use the eda_get_project tool to inspect the current project." }] },
          AbortSignal.timeout(180000),
        );
        return calls.length ? "Tool calling verified" : "The endpoint answered but did not return a tool call";
      }
      if (op === "test") {
        const result = await chat(
          cfg,
          { messages: [{ role: "user", content: "Reply OK" }] },
          AbortSignal.timeout(180000),
        );
        if (!(await result.json()).choices?.[0]?.message?.content) throw Error("未收到有效回复");
        return "连接成功";
      }
      next.unshift(cfg);
    } else if (op !== "remove" || !old) throw Error("无效配置");
    if (!safeStorage.isEncryptionAvailable()) throw Error("系统加密不可用");
    writeFileSync(file + ".tmp", safeStorage.encryptString(JSON.stringify({ version: 2, entries: next, poolEnabled })));
    renameSync(file + ".tmp", file);
    entries = next;
    catalog(home, entries, proxy);
  });
}
