import { app, ipcMain, dialog, safeStorage, shell } from "electron";
import { join, delimiter } from "node:path";
import { existsSync, readFileSync, writeFileSync, renameSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { gateway, chat, endpoint, planTools } from "./model.mjs";
import {reference} from './tools.mjs'
import { catalog } from "./catalog.mjs";
import { EasyEdaCliAdapter } from "./eda.mjs";
import { discoverCcSwitch, discoverEasyEda, isExecutableRunning } from "./discovery.mjs";
import { readCcSwitchDatabase } from "./cc-switch.mjs";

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
    error = "",
    rememberedEda = "",
    rememberedCcSwitchDb = "";
  try {
    if (existsSync(file)) {
      const saved = JSON.parse(safeStorage.decryptString(readFileSync(file)));
      entries = Array.isArray(saved) ? saved : Array.isArray(saved.entries) ? saved.entries : [];
      poolEnabled = !Array.isArray(saved) && saved.poolEnabled === true;
      rememberedEda = !Array.isArray(saved) && typeof saved.edaExe === "string" ? saved.edaExe : "";
      rememberedCcSwitchDb =
        !Array.isArray(saved) && typeof saved.ccSwitchPath === "string" ? saved.ccSwitchPath : "";
    }
  } catch {
    error = "无法解密已有配置，请使用原 Windows 账户";
  }
  const persistState = () => {
    if (!safeStorage.isEncryptionAvailable()) throw Error("系统加密不可用");
    writeFileSync(
      file + ".tmp",
      safeStorage.encryptString(
        JSON.stringify({
          version: 3,
          entries,
          poolEnabled,
          edaExe: rememberedEda,
          ccSwitchPath: rememberedCcSwitchDb,
        }),
      ),
    );
    renameSync(file + ".tmp", file);
  };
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
  let running = false;
  let lastEdaDiscovery = 0;
  let edaDiscovery;
  if (rememberedEda && existsSync(rememberedEda)) eda.exe = rememberedEda;

  async function ensureEdaExecutable(force = false) {
    if (!force && eda.exe && existsSync(eda.exe)) return;
    if (Date.now() - lastEdaDiscovery < 60000 && !force) return;
    if (edaDiscovery) return edaDiscovery;
    edaDiscovery = discoverEasyEda({
      env: process.env,
      persisted: rememberedEda,
      shouldScanDisk: force || !rememberedEda,
    })
      .then((found) => {
        lastEdaDiscovery = Date.now();
        if (found.executable && found.executable !== eda.exe) {
          eda.exe = found.executable;
          eda.version = undefined;
          rememberedEda = found.executable;
          if (!error) {
            try {
              persistState();
            } catch {}
          }
        } else if (!found.executable && eda.exe && !existsSync(eda.exe)) {
          eda.exe = "";
          eda.version = undefined;
        }
        return found;
      })
      .finally(() => {
        edaDiscovery = undefined;
      });
    return edaDiscovery;
  }

  async function detect(force = false) {
    await ensureEdaExecutable(force);
    if (!eda.exe || !existsSync(eda.exe)) {
      running = false;
      await eda.connect(false);
      return;
    }
    running = await isExecutableRunning(eda.exe);
    await eda.connect(running);
  }
  void detect(true);
  const timer = setInterval(() => void detect(false), 8000);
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
    if(op==="refresh"){await detect(true);return {...eda.status(),exe:eda.exe||'',running}}
    if (op === "status")
      return {
        ...eda.status(),
        exe: eda.exe || "",
        running,
        error,
        models: entries.map(({ id, name, base, model,capability,enabled,source }) => ({ id, name, base, model,capability,enabled: enabled !== false,source })),
        poolEnabled,
      };
    if (op === "select") {eda.selectSession(args.id);await detect(false);return {...eda.status(),exe:eda.exe||'',running}}
    if (op === "open") {
      await ensureEdaExecutable(true)
      if (!eda.exe || !existsSync(eda.exe)) {
        const r = await dialog.showOpenDialog({
          title: "选择嘉立创 EDA 客户端",
          properties: ["openFile"],
          filters: [{ name: "嘉立创 EDA 客户端", extensions: ["exe"] }],
        });
        if (r.canceled) return;
        if (!/\.exe$/i.test(r.filePaths[0] || "")) throw Error("请选择嘉立创 EDA 客户端程序");
        eda.exe = r.filePaths[0];
        eda.version = undefined;
        try {
          await eda.detect();
        } catch (cause) {
          eda.exe = "";
          throw Error("所选程序不可用：" + cause.message);
        }
        rememberedEda = eda.exe;
        if (!error) {
          try {
            persistState();
          } catch {}
        }
      }
      await eda.launch(path=>shell.openPath(path));
      return;
    }
    if(op==="open-project"){
      await ensureEdaExecutable(true)
      if(!eda.exe)throw Error("未检测到嘉立创 EDA 专业版。请启动客户端，或在嘉立创 EDA 页面手动选择客户端程序")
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
      await ensureEdaExecutable(true)
      if(!eda.exe)throw Error("未检测到嘉立创 EDA 专业版。请启动客户端，或在嘉立创 EDA 页面手动选择客户端程序")
      const result=await eda.createCloudProject(args.name)
      running=true
      return result
    }
    if (op === "read") return eda.read(args.which);
    if (error) throw Error(error);
    if (op === "choose-cc-switch-db") {
      const picked = await dialog.showOpenDialog({
        title: "选择 CC Switch 数据库",
        properties: ["openFile"],
        filters: [{ name: "CC Switch 数据库", extensions: ["db", "sqlite", "sqlite3"] }],
      });
      if (picked.canceled || !picked.filePaths[0]) return;
      return { path: picked.filePaths[0] };
    }
    if (op === "import-cc-switch") {
      let dbPath = typeof args.path === "string" && args.path.trim() ? args.path : "";
      if (!dbPath) {
        const found = await discoverCcSwitch({
          env: process.env,
          persisted: rememberedCcSwitchDb,
        });
        dbPath = found.path;
      }
      if (!dbPath || !existsSync(dbPath)) {
        throw Error(
          "未自动找到 CC Switch 数据库。请确认 CC Switch 曾在本机运行，并已导入过至少一个供应商；也可以在提示后手动选择 cc-switch.db",
        );
      }
      const imported = readCcSwitchDatabase(dbPath, entries);
      entries = imported.entries;
      rememberedCcSwitchDb = dbPath;
      persistState();
      catalog(home, entries, proxy);
      return imported.summary;
    }
    if (op === "set-pool") {
      if (typeof args.enabled !== "boolean") throw Error("Invalid model pool setting");
      if (args.enabled && !entries.some((entry) => entry.enabled !== false)) throw Error("Enable a model endpoint before turning on automatic switching");
      poolEnabled = args.enabled;
      persistState();
      catalog(home, entries, proxy);
      return { poolEnabled };
    }
    if (op === "reorder") {
      if (!Array.isArray(args.ids) || args.ids.length !== entries.length || new Set(args.ids).size !== entries.length || args.ids.some((id) => !entries.some((entry) => entry.id === id))) throw Error("Invalid model pool order");
      if (!safeStorage.isEncryptionAvailable()) throw Error("System encryption is unavailable");
      const byId = new Map(entries.map((entry) => [entry.id, entry]));
      const reordered = args.ids.map((id) => byId.get(id));
      entries = reordered;
      persistState();
      catalog(home, entries, proxy);
      return { poolEnabled };
    }
    if (op === "set-model-enabled") {
      const target = entries.find((entry) => entry.id === args.id);
      if (!target || typeof args.enabled !== "boolean") throw Error("Invalid model pool member");
      const next = entries.map((entry) => entry.id === target.id ? { ...entry, enabled: args.enabled } : entry);
      if (poolEnabled && !next.some((entry) => entry.enabled !== false)) throw Error("Keep at least one model enabled while automatic switching is on");
      entries = next;
      persistState();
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
    entries = next;
    persistState();
    catalog(home, entries, proxy);
  });
}
