import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { createServer } from "node:net";
import { cliErrorFromEnvelope } from "./eda.mjs";

function flagValue(args, flag) {
  const index = args.indexOf(flag);
  return index >= 0 && index + 1 < args.length ? args[index + 1] : undefined;
}

function parseBooleanFlag(args, positive, negative, fallback = true) {
  if (args.includes(negative)) return false;
  if (!args.includes(positive)) return fallback;
  const index = args.indexOf(positive);
  const value = args[index + 1];
  if (value === "true") return true;
  if (value === "false") return false;
  return true;
}

export function parseMcpCommand(args) {
  if (!Array.isArray(args) || args.length === 0 || args[0] === "--help") return null;
  const command = args[0];
  if (command === "session") {
    const subcommand = args[1];
    if (subcommand === "list") return { path: "session.list", input: {} };
    if (subcommand === "close") {
      const session = flagValue(args, "--session");
      return session
        ? {
            path: "session.close",
            input: { session, ...(args.includes("--destroy") ? { destroy: true } : {}) },
          }
        : null;
    }
    if (subcommand === "abort") {
      const session = flagValue(args, "--session");
      return session ? { path: "session.abort", input: { session } } : null;
    }
    return null;
  }
  if (command === "open") {
    const input = {
      headless: parseBooleanFlag(args, "--headless", "--no-headless", true),
    };
    const path = flagValue(args, "--path");
    const mode = flagValue(args, "--mode");
    if (path !== undefined) input.path = path;
    if (mode !== undefined) input.mode = mode;
    return { path: "open", input };
  }
  if (command === "invoke") {
    if (args.includes("--code-file")) return null;
    const session = flagValue(args, "--session");
    const code = flagValue(args, "--code");
    if (!session || code === undefined) return null;
    const input = { session, code };
    const timeout = Number(flagValue(args, "--timeout"));
    if (Number.isFinite(timeout) && timeout > 0) input.timeout = timeout;
    const fn = flagValue(args, "--fn");
    if (fn) input.fn = fn;
    const extUuid = flagValue(args, "--ext-uuid");
    if (extUuid) input.extUuid = extUuid;
    const rawArgs = flagValue(args, "--args");
    if (rawArgs !== undefined) {
      try {
        input.args = JSON.parse(rawArgs);
      } catch {
        return null;
      }
    }
    return { path: "invoke", input };
  }
  if (command === "activate") return { path: "activate", input: {} };
  if (command === "doctor") return { path: "doctor", input: {} };
  if (command === "mode") {
    const session = flagValue(args, "--session");
    if (args[1] === "query") return { path: "mode.query", input: session ? { session } : {} };
    if (args[1] === "switch" && session) {
      const mode = flagValue(args, "--mode");
      return mode ? { path: "mode.switch", input: { session, mode } } : null;
    }
  }
  return null;
}

export async function freeLoopbackPort() {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      const port = typeof address === "object" && address ? address.port : 0;
      server.close((error) => {
        if (error) reject(error);
        else if (!port) reject(Error("无法分配本地 MCP 端口"));
        else resolve(port);
      });
    });
  });
}

function parseMcpText(text) {
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

function looksUnsupportedMCP(output, error) {
  const text = `${output || ""}\n${error?.message || ""}`;
  return /UNKNOWN_COMMAND|Unknown command|--mcp|not supported|not recognized/i.test(text);
}

export class OfficialMcpTransport {
  constructor(options = {}) {
    this.fallback = options.fallback || null;
    this.spawn = options.spawn || spawn;
    this.fetch = options.fetch || globalThis.fetch;
    this.choosePort = options.choosePort || freeLoopbackPort;
    this.startupTimeoutMs = options.startupTimeoutMs ?? 6000;
    this.exe = "";
    this.server = null;
    this.starting = null;
    this.unsupportedExe = "";
    this.mcpRetryAfter = 0;
    this.rpcId = 0;
    this.mode = "oneshot";
    this.lastLatencyMs = 0;
    this.lastError = "";
  }

  setExecutable(exe) {
    if (exe === this.exe) return;
    this.stop();
    this.exe = String(exe || "");
    this.unsupportedExe = "";
    this.mcpRetryAfter = 0;
    this.lastError = "";
    this.mode = "oneshot";
  }

  status() {
    return {
      mode: this.mode,
      ready: this.server?.ready === true,
      pid: this.server?.child?.pid || 0,
      lastLatencyMs: this.lastLatencyMs,
      lastError: this.lastError,
    };
  }

  stop() {
    const server = this.server;
    this.server = null;
    this.starting = null;
    if (server?.child && !server.child.killed) {
      try {
        server.child.kill();
      } catch {}
    }
  }

  async _fallback(exe, args, timeout, reason) {
    if (!this.fallback) throw Error("未配置官方 CLI 回退执行器");
    this.mode = "oneshot";
    this.lastError = String(reason || "");
    return this.fallback(exe, args, timeout);
  }

  async _startServer(exe) {
    const port = await this.choosePort();
    const token = randomBytes(24).toString("hex");
    const child = this.spawn(
      exe,
      ["--mcp", "http", "--port", String(port), "--token", token],
      { windowsHide: true, stdio: ["ignore", "pipe", "pipe"], shell: false }
    );
    const server = { child, exe, port, token, ready: false, output: "" };
    this.server = server;
    let output = "";
    const onData = (chunk) => {
      const text = String(chunk || "");
      output += text;
      server.output = output.slice(-8000);
    };
    child.stdout?.on("data", onData);
    child.stderr?.on("data", onData);
    child.once("exit", () => {
      if (this.server === server) this.server = null;
    });

    await new Promise((resolve, reject) => {
      let settled = false;
      const finish = (error) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        child.off("error", onError);
        child.off("exit", onExit);
        error ? reject(error) : resolve();
      };
      const onError = (error) => finish(error);
      const onExit = (code) =>
        finish(Error(`官方 MCP 服务启动失败（退出码 ${code ?? "unknown"}）：${output.slice(-500)}`));
      const timer = setTimeout(
        () => finish(Error(`官方 MCP 服务启动超时：${output.slice(-500)}`)),
        this.startupTimeoutMs
      );
      child.once("error", onError);
      child.once("exit", onExit);
      child.stdout?.on("data", (chunk) => {
        if (String(chunk || "").includes("[mcp] HTTP transport listening")) finish();
      });
    });
    server.ready = true;
    await this._rpc("initialize", {
      protocolVersion: "2025-06-18",
      capabilities: {},
      clientInfo: { name: "MakerMind", version: "0.2.0" },
    }, Math.min(3000, this.startupTimeoutMs));
    return server;
  }

  async _ensureServer(exe) {
    if (this.server?.ready && this.server.exe === exe) return this.server;
    if (this.starting?.exe === exe) return this.starting.promise;
    const promise = this._startServer(exe);
    this.starting = { exe, promise };
    try {
      return await promise;
    } finally {
      if (this.starting?.promise === promise) this.starting = null;
    }
  }

  async _rpc(method, params = {}, timeoutMs = 45000) {
    const server = this.server;
    if (!server?.ready) throw Error("官方 MCP 服务尚未就绪");
    const id = ++this.rpcId;
    const response = await this.fetch(`http://127.0.0.1:${server.port}/mcp`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        accept: "application/json, text/event-stream",
        authorization: `Bearer ${server.token}`,
      },
      body: JSON.stringify({ jsonrpc: "2.0", id, method, params }),
      signal: AbortSignal.timeout(Math.max(500, timeoutMs)),
    });
    if (!response.ok) throw Error(`官方 MCP HTTP ${response.status}`);
    const text = await response.text();
    let payload;
    try {
      payload = JSON.parse(text);
    } catch {
      const dataLine = text
        .split(/\r?\n/)
        .reverse()
        .find((line) => line.startsWith("data:"));
      if (!dataLine) throw Error("官方 MCP 返回格式异常");
      payload = JSON.parse(dataLine.slice(5).trim());
    }
    if (payload.error) throw Error(`官方 MCP ${payload.error.code || "ERROR"}：${payload.error.message || ""}`);
    return payload.result;
  }

  async _callTool(command, timeoutMs) {
    const result = await this._rpc(
      "tools/call",
      {
        name: "lceda-pro.call",
        arguments: { path: command.path, input: command.input || {} },
      },
      timeoutMs
    );
    const text = (result?.content || [])
      .filter((item) => item?.type === "text" && typeof item.text === "string")
      .map((item) => item.text)
      .join("\n");
    const payload = parseMcpText(text);
    if (result?.isError) {
      const envelopeError =
        payload && typeof payload === "object" && payload.ok === false
          ? cliErrorFromEnvelope(payload)
          : null;
      const error =
        envelopeError ||
        Error(
          String(
            typeof payload === "string"
              ? payload
              : payload?.error?.message || payload?.message || text || "官方 MCP 调用失败"
          ).slice(0, 500)
        );
      error.cliResult = true;
      throw error;
    }
    if (payload && typeof payload === "object" && payload.ok === false) {
      const error = cliErrorFromEnvelope(payload);
      error.cliResult = true;
      throw error;
    }
    if (payload && typeof payload === "object" && Object.hasOwn(payload, "data")) return payload.data;
    if (payload && typeof payload === "object" && Object.hasOwn(payload, "value")) return payload.value;
    return payload;
  }

  async run(exe, args, timeout = 45000, options = {}) {
    this.setExecutable(exe);
    if (!Array.isArray(args) || args[0] === "--help") {
      return this._fallback(exe, args, timeout, "help");
    }
    const command = parseMcpCommand(args);
    if (!command) return this._fallback(exe, args, timeout, "unmapped-command");
    if (this.unsupportedExe === exe) return this._fallback(exe, args, timeout, "mcp-unsupported");
    if (Date.now() < this.mcpRetryAfter) return this._fallback(exe, args, timeout, "mcp-retry-cooldown");

    const safeRead =
      options?.retry === "safe-read" ||
      ["session.list", "doctor", "mode.query"].includes(command.path);
    let lastError;
    for (let attempt = 0; attempt < (safeRead ? 2 : 1); attempt++) {
      let requestStarted = false;
      try {
        await this._ensureServer(exe);
        requestStarted = true;
        const started = performance.now();
        const value = await this._callTool(command, timeout);
        this.mode = "mcp-http";
        this.lastLatencyMs = Math.round(performance.now() - started);
        this.lastError = "";
        return value;
      } catch (error) {
        if (error?.cliResult === true) throw error;
        lastError = error;
        this.lastError = String(error?.message || error);
        const serverOutput = this.server?.output || "";
        if (!requestStarted) {
          this.stop();
          if (looksUnsupportedMCP(serverOutput, error)) this.unsupportedExe = exe;
          else this.mcpRetryAfter = Date.now() + 15000;
          return this._fallback(exe, args, timeout, this.lastError);
        }
        this.stop();
        if (!safeRead) break;
      }
    }

    if (safeRead) {
      this.mode = "oneshot";
      this.lastError = String(lastError?.message || lastError || "");
      return this.fallback(exe, args, timeout);
    }
    throw Error(`官方 MCP 传输异常：${String(lastError?.message || lastError)}`);
  }
}
