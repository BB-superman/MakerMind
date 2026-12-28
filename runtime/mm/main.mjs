import { app, ipcMain, dialog, safeStorage, shell } from "electron";
import { join, delimiter } from "node:path";
import { existsSync, mkdirSync, readFileSync, writeFileSync, renameSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { gateway, chat, endpoint, planTools } from "./model.mjs";
import {reference} from './tools.mjs'
import { catalog } from "./catalog.mjs";
import { EasyEdaCliAdapter } from "./eda.mjs";
import { discoverCcSwitch, discoverEasyEda, isExecutableRunning } from "./discovery.mjs";
import { readCcSwitchDatabase } from "./cc-switch.mjs";

function normalizeEdaAvatar(value) {
  if (typeof value !== "string" || !value.trim()) return "";
  try {
    const url = new URL(value.startsWith("//") ? "https:" + value : value, "https://pro.lceda.cn");
    if (url.protocol !== "https:" || !(url.hostname === "lceda.cn" || url.hostname.endsWith(".lceda.cn"))) {
      return "";
    }
    return url.href;
  } catch {
    return "";
  }
}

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
  let edaDiscoverySources = [];
  let edaCandidateCount = 0;
  let edaAccount = null;
  if (rememberedEda && existsSync(rememberedEda)) eda.exe = rememberedEda;
  const edaStatus = () => ({
    ...eda.status(),
    exe: eda.exe || "",
    running,
    discoverySources: edaDiscoverySources,
    candidateCount: edaCandidateCount,
    account: edaAccount,
  });

  async function chooseEdaExecutable(executable) {
    if (!/\.exe$/i.test(executable || "")) throw Error("请选择嘉立创 EDA 客户端程序");
    const previousExe = eda.exe;
    const previousVersion = eda.version;
    eda.exe = executable;
    eda.version = undefined;
    try {
      await eda.detect();
    } catch (cause) {
      eda.exe = previousExe;
      eda.version = previousVersion;
      throw Error("所选程序不可用：" + cause.message);
    }
    eda.disconnect();
    rememberedEda = executable;
    edaDiscoverySources = ["manual"];
    edaCandidateCount = 1;
    if (!error) {
      try {
        persistState();
      } catch {}
    }
    running = await isExecutableRunning(executable);
    await eda.connect(running);
    return edaStatus();
  }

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
        edaDiscoverySources = [...(found.sources || [])];
        edaCandidateCount = found.candidates?.length || 0;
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
    if(op==="refresh"){await detect(true);return edaStatus()}
    if (op === "status")
      return {
        ...edaStatus(),
        error,
        models: entries.map(({ id, name, base, model,capability,enabled,source }) => ({ id, name, base, model,capability,enabled: enabled !== false,source })),
        poolEnabled,
      };
    if (op === "select") {eda.selectSession(args.id);await detect(false);return edaStatus()}
    if (op === "eda-account") {
      await ensureEdaExecutable(false);
      if (!eda.exe || !(await isExecutableRunning(eda.exe))) {
        running = false;
        return { available: false, loggedIn: false, displayName: "" };
      }
      try {
        const account = await eda.getAccountInfo();
        edaAccount = {
          loggedIn: account.loggedIn === true,
          displayName: account.displayName || "",
          avatar: normalizeEdaAvatar(account.avatar),
        };
        return { available: true, ...edaAccount };
      } catch (cause) {
        return {
          available: false,
          ...(edaAccount || { loggedIn: false, displayName: "", avatar: "" }),
          error: cause.message,
        };
      }
    }
    if (op === "login-eda") {
      await ensureEdaExecutable(true);
      if (!eda.exe) throw Error("未检测到嘉立创 EDA 专业版，无法静默启动后台服务");
      const login = await eda.openDesktopLogin();
      running = true;
      await detect(false);
      if (login.alreadyLoggedIn) {
        edaAccount = {
          loggedIn: true,
          displayName: login.displayName || "",
          avatar: normalizeEdaAvatar(login.avatar) || edaAccount?.avatar || "",
        };
      }
      return login;
    }
    if (op === "open") {
      await ensureEdaExecutable(true)
      if (!eda.exe || !existsSync(eda.exe)) {
        const r = await dialog.showOpenDialog({
          title: "选择嘉立创 EDA 客户端",
          properties: ["openFile"],
          filters: [{ name: "嘉立创 EDA 客户端", extensions: ["exe"] }],
        });
        if (r.canceled) return;
        await chooseEdaExecutable(r.filePaths[0]);
      }
      await eda.launch(path=>shell.openPath(path));
      return;
    }
    if(op==="open-project"){
      await ensureEdaExecutable(true)
      if(!eda.exe)throw Error("未检测到嘉立创 EDA 专业版。请启动客户端，或在嘉立创 EDA 页面手动选择客户端程序")
      let projectPath = typeof args.path === "string" && args.path.trim() ? args.path : ""
      if (projectPath) {
        if (!existsSync(projectPath)) throw Error("所选工程路径不存在")
        if (!/\.(?:eprj3|eprj2|eprj|elib)$/i.test(projectPath)) throw Error("请选择嘉立创 EDA 工程或工程目录")
      } else {
        const r=await dialog.showOpenDialog({
          title:"打开嘉立创 EDA 工程",
          properties:["openFile","openDirectory"],
          filters:[{name:"嘉立创 EDA 工程",extensions:["eprj3","eprj2","eprj","elib"]}],
        })
        if(r.canceled||!r.filePaths[0])return
        projectPath=r.filePaths[0]
      }
      const result=await eda.openProjectPath(projectPath)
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
    if (op === "list-eda-projects") {
      await ensureEdaExecutable(true)
      if (!eda.exe) throw Error("未检测到嘉立创 EDA 专业版。请启动客户端并登录嘉立创账号")
      if (!(await isExecutableRunning(eda.exe))) {
        running = false
        throw Error("嘉立创 EDA 未运行。请先启动并登录客户端，再刷新工程列表")
      }
      const listed = await eda.listWorkspaceProjects()
      if (listed.account) {
        edaAccount = {
          loggedIn: listed.account.loggedIn === true,
          displayName: listed.account.displayName || "",
          avatar: normalizeEdaAvatar(listed.account.avatar) || edaAccount?.avatar || "",
        };
      } else edaAccount = null;
      return listed
    }
    if (op === "open-eda-project") {
      await ensureEdaExecutable(true)
      if (!eda.exe) throw Error("未检测到嘉立创 EDA 专业版")
      const opened = await eda.openWorkspaceProject(args.uuid)
      running = true
      const workspacePath = join(folder, "eda-workspaces", opened.uuid)
      mkdirSync(workspacePath, { recursive: true })
      return { ...opened, path: "", workspacePath }
    }
    if (error) throw Error(error);
    if (op === "choose-eda-exe") {
      const picked = await dialog.showOpenDialog({
        title: "选择嘉立创 EDA 客户端",
        properties: ["openFile"],
        filters: [{ name: "嘉立创 EDA 客户端", extensions: ["exe"] }],
      });
      if (picked.canceled || !picked.filePaths[0]) return;
      return chooseEdaExecutable(picked.filePaths[0]);
    }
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
        const capability = calls.length ? "tools" : cfg.capability || "chat";
        if (old && old.base === cfg.base && old.model === cfg.model) {
          old.capability = capability;
          persistState();
          catalog(home, entries, proxy);
        }
        return calls.length
          ? "工具调用已验证，模型返回了受限 EDA 工具调用。"
          : capability === "chat" && localEndpoint(base)
            ? "该本机模型仅支持普通聊天，未声明工具调用能力。"
            : "接口已响应，但模型没有返回工具调用；当前按仅聊天处理。";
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

function localEndpoint(base) {
  try {
    return ["127.0.0.1", "localhost", "[::1]"].includes(new URL(base).hostname);
  } catch {
    return false;
  }
}
