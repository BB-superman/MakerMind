import { app, ipcMain, dialog, safeStorage, shell } from "electron";
import { join, delimiter } from "node:path";
import { existsSync, readFileSync, writeFileSync, renameSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { gateway, chat, endpoint } from "./model.mjs";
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
    error = "";
  try {
    if (existsSync(file)) entries = JSON.parse(safeStorage.decryptString(readFileSync(file)));
  } catch {
    error = "无法解密已有配置，请使用原 Windows 账户";
  }
  const proxy = await gateway(
    () => entries,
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
        models: entries.map(({ id, name, base, model,capability }) => ({ id, name, base, model,capability })),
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
    if (op === "read") return eda.read(args.which);
    if (error) throw Error(error);
    const old = entries.find((c) => c.id === args.id);
    let next = entries.filter((c) => c !== old);
    if (op === "save" || op === "test") {
      const { name, model, base } = args;
      endpoint(base);
      const key = args.key || (old?.base === base ? old.key : "");
      if (!name || !model || !key)
        throw Error("请填写供应商、模型、地址和密钥，地址变更时需重新输入密钥");
      const cfg = { name, model, base, key, id: old?.id || "mm-" + randomUUID() };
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
    writeFileSync(file + ".tmp", safeStorage.encryptString(JSON.stringify(next)));
    renameSync(file + ".tmp", file);
    entries = next;
    catalog(home, entries, proxy);
  });
}
