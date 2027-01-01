import { createHash, randomUUID } from "node:crypto";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import {
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  renameSync,
  writeFileSync,
} from "node:fs";
import { delimiter, join, resolve } from "node:path";

const execFileAsync = promisify(execFile);

const ANALYSIS_KEYS = {
  "divider-dc": new Set(["analysis", "rs", "rl", "vin", "r1", "r2"]),
  "rc-lowpass-ac": new Set(["analysis", "rs", "rl", "r", "c", "frequency"]),
  "rc-lowpass-tran": new Set(["analysis", "rs", "rl", "r", "c", "vin", "time", "measureRise"]),
};

function clean(value) {
  return typeof value === "string" ? value.trim() : String(value ?? "").trim();
}

function parseEngineering(value, kind, defaultValue) {
  const text = clean(value ?? defaultValue).replace(/\s+/g, "");
  const match = /^([+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?)([a-zA-Zµ]*)$/i.exec(text);
  if (!match) throw Error(`仿真参数无效：${text || "(空)"}`);
  const number = Number(match[1]);
  let suffix = match[2];
  const scales = {
    resistance: { "": 1, r: 1, k: 1e3, m: 1e6, g: 1e9 },
    capacitance: { "": 1, f: 1e-15, p: 1e-12, n: 1e-9, u: 1e-6, "µ": 1e-6, m: 1e-3 },
    frequency: { "": 1, hz: 1, khz: 1e3, mhz: 1e6, ghz: 1e9 },
    time: { "": 1, s: 1, ms: 1e-3, us: 1e-6, "µs": 1e-6, ns: 1e-9, ps: 1e-12 },
    voltage: { "": 1, v: 1 },
  };
  let normalized = suffix;
  if (kind === "frequency") {
    normalized = suffix.toLowerCase();
    if (normalized === "m" || normalized === "meg") normalized = "mhz";
  }
  if (kind === "resistance") normalized = suffix.toLowerCase();
  const scale = scales[kind]?.[normalized];
  if (!Number.isFinite(number) || scale === undefined) {
    throw Error(`仿真参数单位无效：${text}`);
  }
  return number * scale;
}

function inRange(value, min, max, label) {
  if (!Number.isFinite(value) || value < min || value > max) {
    throw Error(`${label}超出允许范围`);
  }
  return value;
}

export function parseRequest(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw Error("仿真请求格式无效");
  const analysis = clean(raw.analysis);
  const allowed = ANALYSIS_KEYS[analysis];
  if (!allowed) throw Error("不支持的仿真测试台");
  if (Object.keys(raw).some((key) => !allowed.has(key))) throw Error("仿真请求包含未允许参数");
  const ports = {};
  if (raw.rs !== undefined) ports.rs = inRange(parseEngineering(raw.rs,"resistance"),0,1e9,"源内阻");
  if (raw.rl !== undefined) ports.rl = inRange(parseEngineering(raw.rl,"resistance"),1e-3,1e12,"负载电阻");
  if (analysis === "divider-dc") {
    return {
      analysis, ...ports,
      vin: inRange(parseEngineering(raw.vin, "voltage", "10"), -1e6, 1e6, "输入电压"),
      r1: inRange(parseEngineering(raw.r1, "resistance", "10k"), 1e-3, 1e9, "R1"),
      r2: inRange(parseEngineering(raw.r2, "resistance", "10k"), 1e-3, 1e9, "R2"),
    };
  }
  if (analysis === "rc-lowpass-ac") {
    return {
      analysis, ...ports,
      r: inRange(parseEngineering(raw.r, "resistance", "1k"), 1e-3, 1e9, "R"),
      c: inRange(parseEngineering(raw.c, "capacitance", "100n"), 1e-15, 1, "C"),
      frequency: inRange(
        parseEngineering(raw.frequency, "frequency", "100Hz"),
        0.001,
        1e9,
        "频率",
      ),
    };
  }
  return {
    analysis, ...ports,
    r: inRange(parseEngineering(raw.r, "resistance", "1k"), 1e-3, 1e9, "R"),
    c: inRange(parseEngineering(raw.c, "capacitance", "100n"), 1e-15, 1, "C"),
    vin: inRange(parseEngineering(raw.vin, "voltage", "5"), -1e6, 1e6, "输入电压"),
    ...(raw.measureRise===true?{measureRise:true}:{}),
    time: inRange(parseEngineering(raw.time, "time", "100us"), 1e-12, 1e6, "仿真时间"),
  };
}

function spiceNumber(value) {
  return Number(value).toPrecision(12);
}

export function passiveResponse({r, r1, r2, c, rs=0, rl=Infinity}) {
  const series = (r1 ?? r) + rs;
  const shunt = r2 === undefined ? rl : 1/(1/r2 + 1/rl);
  const gain = 1/(1 + series/shunt);
  const tau = series * gain * c;
  return c === undefined ? {gain} : {gain, tau, cutoff:1/(2*Math.PI*tau)};
}

function buildNetlist(request) {
  const ports = [
    ...(request.rs ? [`RS in drive ${spiceNumber(request.rs)}`] : []),
    ...(request.rl ? [`RL out 0 ${spiceNumber(request.rl)}`] : []),
  ];
  const drive = request.rs ? "drive" : "in";
  if (request.analysis === "divider-dc") {
    return [
      "* MakerMind fixed divider DC bench",
      `V1 in 0 DC ${spiceNumber(request.vin)}`,
      ...ports, `R1 ${drive} out ${spiceNumber(request.r1)}`,
      `R2 out 0 ${spiceNumber(request.r2)}`,
      ".op",
      ".control",
      "run",
      "print v(out)",
      "quit",
      ".endc",
      ".end",
      "",
    ].join("\n");
  }
  if (request.analysis === "rc-lowpass-ac") {
    const f = spiceNumber(request.frequency);
    return [
      "* MakerMind fixed RC low-pass AC bench",
      "V1 in 0 DC 0 AC 1",
      ...ports, `R1 ${drive} out ${spiceNumber(request.r)}`,
      `C1 out 0 ${spiceNumber(request.c)}`,
      `.ac lin 1 ${f} ${f}`,
      ".control",
      "run",
      "let gain = mag(v(out))",
      "let phase = 180/pi*cph(v(out))",
      "print gain[0] phase[0]",
      "quit",
      ".endc",
      ".end",
      "",
    ].join("\n");
  }
  return [
    "* MakerMind fixed RC low-pass transient bench",
    `V1 in 0 PULSE(0 ${spiceNumber(request.vin)} 0 1n 1n ${spiceNumber(Math.max(request.time * 2, 1e-6))} ${spiceNumber(Math.max(request.time * 4, 2e-6))})`,
    ...ports, `R1 ${drive} out ${spiceNumber(request.r)}`,
    `C1 out 0 ${spiceNumber(request.c)}`,
    `.tran ${spiceNumber(request.time / 100)} ${spiceNumber(request.time)}`,
    ".control",
    "run",
    ...(request.measureRise ? [
      `meas tran rise3070 trig v(out) val=${spiceNumber(request.vin*passiveResponse(request).gain*0.3)} rise=1 targ v(out) val=${spiceNumber(request.vin*passiveResponse(request).gain*0.7)} rise=1`
    ] : []),
    "let n = length(v(out))",
    "print v(out)[n-1]",
    "quit",
    ".endc",
    ".end",
    "",
  ].join("\n");
}

function handCalculation(request) {
  const {gain,tau} = passiveResponse(request);
  if (request.analysis === "divider-dc") {
    return { vout: request.vin * gain };
  }
  if (request.analysis === "rc-lowpass-ac") {
    const omegaRc = 2 * Math.PI * request.frequency * tau;
    return {
      magnitude: gain / Math.sqrt(1 + omegaRc * omegaRc),
      phaseDegrees: -Math.atan(omegaRc) * 180 / Math.PI,
    };
  }
  return {
    ...(request.measureRise?{rise3070:tau*Math.log(7/3)}:{}),
    vout: request.vin * gain * (1 - Math.exp(-request.time / tau)),
  };
}

function parseMeasured(request, stdout) {
  if (request.analysis === "divider-dc") {
    const match = /v\(out\)\s*=\s*([+-]?\d+(?:\.\d+)?(?:e[+-]?\d+)?)/i.exec(stdout);
    if (!match) throw Error("ngspice 未返回分压输出");
    return { vout: Number(match[1]) };
  }
  if (request.analysis === "rc-lowpass-ac") {
    const gain = /gain\[0\]\s*=\s*([+-]?\d+(?:\.\d+)?(?:e[+-]?\d+)?)/i.exec(stdout);
    const phase = /phase\[0\]\s*=\s*([+-]?\d+(?:\.\d+)?(?:e[+-]?\d+)?)/i.exec(stdout);
    if (!gain || !phase) throw Error("ngspice 未返回 RC 交流输出");
    return { magnitude: Number(gain[1]), phaseDegrees: Number(phase[1]) };
  }
  const match = /v\(out\)\[n-1\]\s*=\s*([+-]?\d+(?:\.\d+)?(?:e[+-]?\d+)?)/i.exec(stdout);
  if (!match) throw Error("ngspice 未返回 RC 瞬态输出");
  if(request.measureRise){
    const rise=/rise3070\s*=\s*([\d.]+(?:e[+-]?\d+)?)/i.exec(stdout);
    if(!rise)throw Error("ngspice 未测到 30% 到 70% 上升时间");
    return {vout:Number(match[1]),rise3070:Number(rise[1])};
  }
  return { vout: Number(match[1]) };
}

function compare(request, measured, hand) {
  if (request.analysis === "divider-dc") {
    const error = Math.abs(measured.vout - hand.vout);
    return { status: error <= 1e-4 * (1 + Math.abs(hand.vout)) ? "passed" : "failed", absoluteError: error };
  }
  if (request.analysis === "rc-lowpass-ac") {
    const magnitudeError = Math.abs(measured.magnitude - hand.magnitude);
    const phaseError = Math.abs(measured.phaseDegrees - hand.phaseDegrees);
    return {
      status: magnitudeError <= 1e-4 && phaseError <= 0.2 ? "passed" : "failed",
      magnitudeError,
      phaseErrorDegrees: phaseError,
    };
  }
  const error = Math.abs(measured.vout - hand.vout);
  return {
    ...(request.measureRise?{riseError:Math.abs(measured.rise3070-hand.rise3070)}:{}),
    status: (!request.measureRise||Math.abs(measured.rise3070-hand.rise3070)<=hand.rise3070*0.003) &&
      error <= Math.max(0.01, Math.abs(hand.vout) * 0.003) ? "passed" : "failed",
    absoluteError: error,
  };
}

export function discoverNgspice() {
  const executable = process.platform === "win32" ? "ngspice_con.exe" : "ngspice";
  const candidates = [
    process.env.MAKERMIND_NGSPICE || "",
    join(import.meta.dirname, "../../ngspice/bin", executable),
    ...(process.env.PATH || "").split(delimiter).filter(Boolean).map(dir => join(dir, executable)),
    process.resourcesPath ? join(process.resourcesPath, "ngspice", "bin", executable) : "",
    join(process.cwd(), "local-data", "Tools", "ngspice-47", "Spice64", "bin", executable),
    join(process.cwd(), "..", "local-data", "Tools", "ngspice-47", "Spice64", "bin", executable),
    join(process.cwd(), "MakerMind", "local-data", "Tools", "ngspice-47", "Spice64", "bin", executable),
  ].filter(Boolean);
  for (const candidate of candidates) {
    const absolute = resolve(candidate);
    if (existsSync(absolute)) return { available: true, path: absolute, source: candidate === process.env.MAKERMIND_NGSPICE ? "env" : "bundled-or-local" };
  }
  return { available: false, path: "", source: "missing" };
}

// Only numeric values derived from the selected sheet enter the SPICE decks.
export async function runSheetSimulation(binding, plan, verify=false) {
  const {backgroundSheet} = await import('./eda.mjs')
  const {pathToFileURL} = await import('node:url')
  const {mkdtempSync} = await import('node:fs')
  const {host,page,folder,token,engine} = binding
  const {canonicalId}=await import('./skill-catalog.mjs')
  const {basename,dirname}=await import('node:path')
  const skill=join(dirname(binding.skill),canonicalId(basename(binding.skill)))
  const {benches} = await import(pathToFileURL(join(skill,'scripts','benches.mjs')).href)
  const root=join(folder,'设计','原理图仿真')
  mkdirSync(root,{recursive:true})
  const receipt=join(root,token+'.json')
  const prior=verify ? JSON.parse(readFileSync(receipt,'utf8')) : null
  if(verify) plan=prior.plan
  const {result}=await backgroundSheet(host,`
    const raw=await eda.sch_Netlist.getNetlist()
    return typeof raw==='string'?JSON.parse(raw):raw
  `,page)
  if (!page || result.projectId!==host.uuid) throw Error('原理图身份不一致')
  const rows=Object.values(result.components)
  const identity=rows.map(({props,pinInfoMap})=>[
    props.Designator,props.Device,props.Value,props['Supplier Part'],
    Object.values(pinInfoMap).map(pin=>[pin.number,pin.net]).sort()
  ]).sort()
  const hash=createHash('sha256').update(JSON.stringify(identity)).digest('hex')
  if (prior && prior.hash!==hash) throw Error('仿真后网表已变化，请重新运行')
  if (!engine) throw Error('未找到 ngspice')
  const {selectPlan}=await import(pathToFileURL(join(skill,'scripts','planner.mjs')).href)
  plan=selectPlan(rows,plan)
  const jobs=benches(rows,plan,parseEngineering)
  const {extend,documentReport}=await import(pathToFileURL(join(skill,'scripts','extended.mjs')).href)
  const models=await extend(rows,plan,jobs)
  const directory=mkdtempSync(join(root,verify?'复核-':'运行-'))
  writeFileSync(join(directory,'netlist.json'),JSON.stringify(result,null,2))
  const traces=[]
  for(const [index,job] of jobs.entries()){
    const {stop,circuit,expected,...meta}=job
    const stem='tran-'+(index+1)
    const deck=['MakerMind transient analysis',...circuit,
      '.tran '+stop/250+' '+stop+' uic','.control','run','set numdgt=12',
      'wrdata '+stem+'.dat v(out)','quit','.endc','.end',''].join('\n')
    writeFileSync(join(directory,stem+'.cir'),deck)
    const {stdout,stderr}=await execFileAsync(engine,['-n','-b',stem+'.cir'],{
      cwd:directory,windowsHide:true,timeout:15000})
    writeFileSync(join(directory,stem+'.log'),stdout+'\n'+stderr)
    const samples=readFileSync(join(directory,stem+'.dat'),'utf8').trim().split(/\r?\n/)
      .map(line=>line.trim().split(/\s+/).map(Number))
    if(samples.length<100 || samples.some(row=>row.length!==2 || !row.every(Number.isFinite)) ||
        Math.abs(samples.at(-1)[0]/stop-1)>1e-5) throw Error('波形不完整 '+job.net)
    const cross=fraction=>{
      const at=plan.volts*fraction
      const i=samples.findIndex(([,v])=>v>=at)
      if(i<1) throw Error('未达到目标电压 '+job.net)
      const [t0,v0]=samples[i-1], [t1,v1]=samples[i]
      return t0+(at-v0)*(t1-t0)/(v1-v0)
    }
    if(job.kind==='supply'){
      const startup=job.label==='上电'
      const minimum=samples.filter(([t])=>t>=.001).reduce((a,b)=>a[1]<b[1]?a:b)
      const measured=startup?samples.at(-1)[1]:minimum[1]
      const target=job.steady
      if(Math.abs(samples.at(-1)[1]-job.finalVolts)>.005 ||
          Math.abs(measured-target)>.005)
        throw Error(job.label+' 的稳态电压与等效电路不符')
      const metric=(startup?'终值 ':'最低 ')+measured.toFixed(4)+' V'
      const points=samples.filter((p,i)=>i%4===0||p===minimum||i===samples.length-1)
      traces.push({...meta,stop,measured,metric,points})
      continue
    }
    const measured=job.kind==='rail'?plan.volts-samples.at(-1)[1]:cross(.7)-cross(.3)
    const error=Math.abs(measured/expected-1)
    if(!Number.isFinite(error)||error>.005) throw Error(job.net+' 仿真与解析值偏差超过 0.5%')
    const points=samples.filter((_,i)=>i%4===0||i===samples.length-1)
    traces.push({...meta,stop,expected,measured,error,points})
  }
  const report={project:host.uuid,page,hash,plan,directory,traces,models,checkedAt:Date.now()}
  report.detail=documentReport(report)
  writeFileSync(join(directory,'report.json'),JSON.stringify(report,null,2))
  const summary=traces.map(({points,...m})=>m)
  if(verify){
    if(JSON.stringify(prior.summary)!==JSON.stringify(summary))throw Error('复算结果发生变化')
  }else{
    const temp=join(root,randomUUID()+'.tmp')
    writeFileSync(temp,JSON.stringify({hash,plan,summary}))
    renameSync(temp,receipt)
  }
  return report
}

export class SimulationService {
  constructor({ directory, audit = null, now = Date.now, createId = randomUUID, engineResolver = discoverNgspice }) {
    this.directory = resolve(directory);
    this.audit = audit;
    this.now = now;
    this.createId = createId;
    this.engineResolver = engineResolver;
    this.reports = new Map();
    this.loaded = false;
  }

  async init() {
    if (this.loaded) return;
    mkdirSync(this.directory, { recursive: true });
    for (const name of readdirSync(this.directory).filter((item) => item.endsWith(".json"))) {
      try {
        const report = JSON.parse(readFileSync(join(this.directory, name), "utf8"));
        if (report?.id) this.reports.set(report.id, report);
      } catch {}
    }
    this.loaded = true;
  }

  async capabilities({ official = null } = {}) {
    const engine = this.engineResolver();
    let version = "";
    if (engine.available) {
      try {
        const { stdout, stderr } = await execFileAsync(engine.path, ["--version"], {
          windowsHide: true,
          timeout: 10000,
          maxBuffer: 1024 * 1024,
        });
        version = /ngspice-(\d+(?:\.\d+)?)/i.exec(`${stdout}\n${stderr}`)?.[1] || "";
      } catch {}
    }
    return {
      local: {
        available: engine.available,
        name: "ngspice",
        version,
        process: "external",
        status: engine.available ? "available" : "engine-unavailable",
      },
      official: official || {
        available: false,
        status: "not-checked",
        reason: "官方仿真网表接口为 Beta，需要显式检测",
      },
      tests: ["divider-dc", "rc-lowpass-ac", "rc-lowpass-tran"],
    };
  }

  async run(rawRequest) {
    await this.init();
    const request = parseRequest(rawRequest);
    const engine = this.engineResolver();
    const timestamp = this.now();
    const id = `sim-${this.createId()}`;
    const hand = handCalculation(request);
    const capabilities = await this.capabilities();
    if (!engine.available) {
      const report = {
        schemaVersion: 1,
        id,
        generatedAt: timestamp,
        status: "engine-unavailable",
        request,
        engine: capabilities.local,
        handCalculation: hand,
        error: { code: "NGSPICE_UNAVAILABLE", message: "未发现独立 ngspice 可执行文件" },
        verified: false,
      };
      this.reports.set(id, report);
      this.persist(report);
      return report;
    }
    const netlist = buildNetlist(request);
    const work = join(this.directory, id);
    mkdirSync(work, { recursive: true });
    const netlistPath = join(work, "bench.cir");
    writeFileSync(netlistPath, netlist, "utf8");
    let stdout = "";
    let stderr = "";
    try {
      const result = await execFileAsync(engine.path, ["-b", netlistPath], {
        cwd: work,
        windowsHide: true,
        timeout: 20000,
        maxBuffer: 2 * 1024 * 1024,
      });
      stdout = String(result.stdout || "");
      stderr = String(result.stderr || "");
    } catch (error) {
      stdout = String(error?.stdout || "");
      stderr = String(error?.stderr || error?.message || "");
    }
    const missingModel =
      /unknown subckt|subcircuit .* not defined|could not find (?:include|model)|unable to find definition of model/i.test(
        `${stdout}\n${stderr}`,
      );
    let measured = null;
    let comparison = null;
    let status = "failed";
    let error = null;
    if (missingModel) {
      status = "unverified";
      error = { code: "MISSING_MODEL", message: "仿真缺少器件模型，结果未验证" };
    } else {
      try {
        measured = parseMeasured(request, stdout);
        comparison = compare(request, measured, hand);
        status = comparison.status;
      } catch (cause) {
        error = { code: "SIMULATION_PARSE_FAILED", message: String(cause?.message || cause) };
      }
    }
    const report = {
      schemaVersion: 1,
      id,
      generatedAt: timestamp,
      status,
      request,
      engine: {
        ...capabilities.local,
        engineVersion: capabilities.local.version,
      },
      netlistSha256: createHash("sha256").update(netlist).digest("hex"),
      measured,
      handCalculation: hand,
      comparison,
      verified: status === "passed",
      output: {
        stdoutTail: stdout.split(/\r?\n/).filter(Boolean).slice(-12),
        stderrTail: stderr.split(/\r?\n/).filter(Boolean).slice(-8),
      },
      ...(error ? { error } : {}),
    };
    this.reports.set(id, report);
    this.persist(report);
    await this.audit?.append?.({
      type: "simulation.completed",
      state: status,
      stage: request.analysis,
      message: `电路仿真 ${request.analysis}: ${status}`,
    });
    return report;
  }

  persist(report) {
    const path = join(this.directory, `${report.id}.json`);
    writeFileSync(path + ".tmp", JSON.stringify(report, null, 2));
    renameSync(path + ".tmp", path);
  }

  async get(id) {
    await this.init();
    return this.reports.get(String(id || "")) || null;
  }

  async list({ limit = 30 } = {}) {
    await this.init();
    return [...this.reports.values()]
      .sort((left, right) => right.generatedAt - left.generatedAt)
      .slice(0, Math.max(1, Math.min(100, Number(limit) || 30)));
  }
}
