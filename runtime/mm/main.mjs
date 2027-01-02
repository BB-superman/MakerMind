import {browseCase,copyCase,productCase} from './product-cases.mjs'
import {configureNewBoard,validateLayers} from './board-layers.mjs'
import { pathToFileURL } from 'node:url';
import {sliceSettings} from "./slice-settings.mjs";
import {settings as engineeringSettings} from './engineering-settings.mjs'
import {engineering} from './engineering.mjs'
import {projectVersions} from './project-versions.mjs'
import {projectFolders} from "./project-folder.mjs";
import {projectPreview} from "./project-preview.mjs";
import {marketService} from "./market.mjs";
import {climateActions} from "./c3-flow.mjs";
import {extensionSkills} from "./extension-skills.mjs";
import {decideRevision,revisionView} from "./carrier-revisions.mjs";
import {candidateManifest,onlineStageCode} from "./online-write.mjs";
import {definitionKey,saveDefinition,bindDefinition} from "./product-definition.mjs";
import {prepareChat} from './chat-prepare.mjs';
import { app, ipcMain, dialog, safeStorage, shell, webContents } from "electron";
import { basename, delimiter, dirname, extname, join, resolve } from "node:path";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync, renameSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { watch } from "node:fs";
import { createServer } from "node:net";
import { gateway, chat, endpoint, planTools } from "./model.mjs";
import {reference} from './tools.mjs'
import { catalog } from "./catalog.mjs";
import { EasyEdaCliAdapter, invoke } from "./eda.mjs";
import { OfficialMcpTransport } from "./eda-transport.mjs";
import { EasyEdaMutationAdapter } from "./eda-write.mjs";
import { MutationService } from "./mutation.mjs";
import { ReviewService } from "./review.mjs";
import { AuditLog } from "./audit.mjs";
import { TaskManager } from "./tasks.mjs";
import { BomService, PartEvidenceStore, BOM_IMPORT_EXTENSIONS } from "./bom.mjs";
import {
  PipelineService,
  ReleaseService,
  ReviewLedger,
  RuleProfileStore,
} from "./pipeline.mjs";
import { BlockRegistry, BlockService } from "./blocks.mjs";
import { localDependencies, dependencyUrl } from './environment.mjs';
import { SimulationService } from "./simulation.mjs";
import { CrossDomainService } from "./cross-domain.mjs";
import { resolveMakerMindReferences } from "./references.mjs";
import { discoverCcSwitch, discoverEasyEda, isExecutableRunning } from "./discovery.mjs";
import { readCcSwitchDatabase } from "./cc-switch.mjs";
import {serveDrawingQueue} from "./eda.mjs";
import { verifyProjectCopy, documentIdentity, runDrawing } from "./engine.mjs";
import { builtinEntry, startSkill, skillsDirectory, packages, inspectSkill, listSkills, loadSkillHistory } from "./skills.mjs";
import { Conversations } from "./conversations.mjs";
import { RequirementsStore, requirementProjectId, draftRequirements } from "./requirements.mjs";
import { develop } from "./development.mjs";
import { RequirementWorkflow } from "./requirement-workflow.mjs";
import { generateOnline, recoverOnline } from "./online-generation.mjs";
import { lookupOnlineParts } from "./online-parts.mjs";
import { WishService } from "./wish.mjs";
import { batchUpdateProjects, importLocalProjects, importWorkspaceProjects, normalizeProjectPath, rememberCurrentProject } from "./project-library.mjs";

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

function scanLocalProjectPaths(roots, maxDepth = 3) {
  const found = [];
  const seen = new Set();
  const visit = (target, depth) => {
    const absolute = resolve(target);
    const key = normalizeProjectPath(absolute);
    if (seen.has(key)) return;
    seen.add(key);
    const name = basename(absolute);
    if (name.toLowerCase().endsWith(".eprj3")) {
      found.push(absolute);
      return;
    }
    const extension = extname(name).toLowerCase();
    if (extension === ".eprj2" || extension === ".eprj") {
      found.push(absolute);
      return;
    }
    if (depth <= 0) return;
    let items = [];
    try {
      items = readdirSync(absolute, { withFileTypes: true });
    } catch {
      return;
    }
    for (const item of items) {
      const lower = item.name.toLowerCase();
      if (lower === "node_modules" || lower === ".git") continue;
      const child = join(absolute, item.name);
      if (item.isDirectory()) {
        if (lower.endsWith(".eprj3")) found.push(child);
        else visit(child, depth - 1);
      } else if (item.isFile() && (lower.endsWith(".eprj2") || lower.endsWith(".eprj"))) {
        found.push(child);
      }
    }
  };
  for (const root of Array.isArray(roots) ? roots : []) {
    if (typeof root === "string" && root.trim() && existsSync(root)) visit(root, maxDepth);
  }
  return [...new Set(found)];
}

function isDraftProjectPath(path) {
  if (!path) return false;
  try {
    return JSON.parse(readFileSync(join(path, ".makermind-wish.json"), "utf8")).state === "draft";
  } catch {
    return false;
  }
}

export async function startMakerMind() {
  const folder = app.getPath("userData"),
    file = join(folder, "mm-connections.bin"),
    home = join(folder, "mm-pi"),
    projectLibraryFile = join(folder, "project-library.json"),
    runtimeStateFile = join(folder, "mm-runtime-state.json");
  let runtimeState = { version: 1, onlineSessionId: "", ownedSessions: [] };
  try {
    if (existsSync(runtimeStateFile)) {
      const loaded = JSON.parse(readFileSync(runtimeStateFile, "utf8"));
      runtimeState = {
        version: 1,
        onlineSessionId: typeof loaded?.onlineSessionId === "string" ? loaded.onlineSessionId : "",
        ownedSessions: Array.isArray(loaded?.ownedSessions)
          ? loaded.ownedSessions
              .filter((item) => item && typeof item.sessionId === "string")
              .map((item) => ({
                sessionId: item.sessionId,
                path: typeof item.path === "string" ? item.path : "",
                mode: typeof item.mode === "string" ? item.mode : "",
                kind: item.kind === "online" ? "online" : "local",
                lastUsedAt: Number(item.lastUsedAt) || 0,
              }))
          : [],
      };
    }
  } catch {}
  const runtime = app.isPackaged
    ? join(process.resourcesPath, "mm-runtime")
    : join(app.getAppPath(), "..", "runtime");
  process.env.PI_CODING_AGENT_DIR = home;
  process.env.MAKERMIND_PI_HOME = home;
  process.env.MAKERMIND_PI_BIN = join(runtime, "node_modules", ".bin");
  process.env.PATH = process.env.MAKERMIND_PI_BIN + delimiter + process.env.PATH;
  const edaTransport = new OfficialMcpTransport({ fallback: invoke });
  let eda;
  const persistRuntimeState = (nextState) => {
    try {
      const state = nextState || eda?.exportSessionState();
      if (!state) return;
      mkdirSync(folder, { recursive: true });
      writeFileSync(runtimeStateFile + ".tmp", JSON.stringify(state, null, 2));
      renameSync(runtimeStateFile + ".tmp", runtimeStateFile);
    } catch {}
  };
  eda = new EasyEdaCliAdapter(undefined, undefined, {
    sessionState: runtimeState,
    onSessionStateChange: persistRuntimeState,
  });
  eda.run = edaTransport.run.bind(edaTransport);
  const mutationAdapter = new EasyEdaMutationAdapter(
    () => eda.exe,
    invoke,
    eda,
  );
  const mutations = new MutationService({
    root: join(folder, "workcopies"),
    adapter: mutationAdapter,
  });
  await mutations.init();
  const reviews = new ReviewService({ directory: join(folder, "reviews") });
  await reviews.init();
  const audit = new AuditLog({ directory: join(folder, "audit") });
  await audit.init();
  const tasks = new TaskManager({
    root: join(folder, "tasks"),
    mutations,
    audit,
  });
  await tasks.init();
  const partEvidence = new PartEvidenceStore({
    directory: join(folder, "part-evidence"),
  });
  await partEvidence.init();
  const boms = new BomService({ evidence: partEvidence, adapter: eda });
  const workflowDirectory = join(folder, "review-workflow");
  const ruleProfiles = new RuleProfileStore({ directory: workflowDirectory });
  await ruleProfiles.init();
  const reviewLedger = new ReviewLedger({ directory: workflowDirectory, audit });
  await reviewLedger.init();
  const pipeline = new PipelineService({
    profiles: ruleProfiles,
    ledger: reviewLedger,
    boms,
    audit,
    directory: join(workflowDirectory, "pipeline"),
  });
  await pipeline.init();
  const releases = new ReleaseService({
    root: join(folder, "releases"),
    ledger: reviewLedger,
    audit,
  });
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
  let projectLibrary = [];
  const folders=projectFolders(join(app.getPath("documents"),"MakerMind工程"),()=>projectLibrary);
  function managedProject(uuid,path){
    const entry=projectLibrary.find(p=>path ? normalizeProjectPath(p.localPath)===normalizeProjectPath(path) : uuid && p.edaProjectUuid===uuid);
    if(!entry)throw Error("未找到工程记录，请刷新工程库");
    const workspacePath=folders.ensure(entry);
    persistProjectLibrary();
    return workspacePath;
  }
  try {
    if (existsSync(projectLibraryFile)) {
      const loaded = JSON.parse(readFileSync(projectLibraryFile, "utf8"));
      projectLibrary = Array.isArray(loaded) ? loaded : Array.isArray(loaded.projects) ? loaded.projects : [];
    }
  } catch {
    projectLibrary = [];
  }
  eda.setKnownProjectPaths(
    projectLibrary
      .filter((entry) => entry?.source === "local" && typeof entry.localPath === "string")
      .map((entry) => entry.localPath),
  );
  const persistProjectLibrary = () => {
    mkdirSync(folder, { recursive: true });
    writeFileSync(projectLibraryFile + ".tmp", JSON.stringify({ version: 1, projects: projectLibrary }, null, 2));
    renameSync(projectLibraryFile + ".tmp", projectLibraryFile);
  };
  const syncCurrentProjectToLibrary = (previousPath = "", draft) => {
    const status = eda.status();
    if (!status.project || !status.uuid) return;
    const remembered = rememberCurrentProject(projectLibrary, {
      uuid: status.uuid,
      name: status.project,
      path: status.path || "",
      previousPath,
      draft: draft === undefined ? isDraftProjectPath(status.path) : draft,
    });
    if (remembered.changed) {
      projectLibrary = remembered.projects;
      persistProjectLibrary();
    }
  };
  const bundledNode = join(runtime, "node_modules", ".bin", "node.exe");
  const nodeExecutable = process.versions.electron && existsSync(bundledNode) ? bundledNode : process.execPath;
  const blockRegistry = new BlockRegistry({
    directory: join(folder, "block-library"),
  });
  await blockRegistry.init();
  const blockService = new BlockService({
    registry: blockRegistry,
    root: join(folder, "block-workcopies"),
    nodeExecutable,
    inspector: async (candidatePath) => {
      if (!eda.exe || !existsSync(eda.exe)) {
        throw Error("未检测到嘉立创 EDA 专业版，无法回读标准模块候选");
      }
      const temporary = new EasyEdaCliAdapter(
        eda.exe,
        edaTransport.run.bind(edaTransport),
        { maxLocalSessions: 1 },
      );
      try {
        await temporary.openProjectPath(candidatePath);
        return await temporary.projectGraph();
      } finally {
        if (temporary.selected) {
          await temporary.closeOwnedSession(temporary.selected).catch(() => {});
        }
        temporary.close();
      }
    },
  });
  const simulations = new SimulationService({
    directory: join(folder, "simulation", "reports"),
    audit,
  });
  await simulations.init();
  const cadWorker = existsSync(join(runtime, "mm", "cad-worker.mjs"))
    ? join(runtime, "mm", "cad-worker.mjs")
    : join(runtime, "cad-worker.mjs");
  const crossDomain = new CrossDomainService({
    directory: join(folder, "cross-domain"),
    cadWorker,
    nodeExecutable,
    audit,
  });
  await crossDomain.init();
  const wish = new WishService({
    root: join(folder, "wish-projects"),
    nodeExecutable,
    editor: {
      executable: () => eda.exe || "",
      openProject: (path) => eda.openProjectPath(path),
      closeSession: (id) => mutationAdapter.closeSession(id),
      standardizeValues: (path, spec) => mutationAdapter.standardizeSchematicValues(path, spec),
      currentPath: () => eda.status().path || "",
      sessionId: () => eda.selected || "",
      sessionIdsForPath: async (path) => {
        try {
          const expected = normalizeProjectPath(path);
          return (await eda.listSessions())
            .filter((row) => row.path && normalizeProjectPath(row.path) === expected)
            .map((row) => row.sessionId);
        } catch {
          return [];
        }
      },
    },
    onProjectOpened: (openedProject = {}) => {
      running = true;
      syncCurrentProjectToLibrary(openedProject.previousPath || "", openedProject.draft === true);
    },
    notify: (payload) => {
      for (const contents of webContents.getAllWebContents()) {
        if (!contents.isDestroyed()) contents.send("mm:wish-progress", payload);
      }
    },
  });
  const libraryPayload = () => ({
    // Legacy account scans added unopened rows without a managed folder.
    projects: projectLibrary.filter(entry => entry.source !== 'workspace' ||
      entry.workspacePath || entry.lastOpenedAt || entry.pinned || entry.alias || entry.chatWorkspaceId
    ).map((entry) => ({
      ...entry,
      draft: (entry.draft === true || isDraftProjectPath(entry.localPath)) && !hasSchematic(entry),
    })),
    currentUuid: eda.status().uuid || "",
    currentPath: eda.status().path || "",
  });
  async function openLibraryEntry(id) {
    const entry = projectLibrary.find((item) => item.id === id);
    if (!entry) throw Error("工程库中找不到该工程");
    const report = (state, progress, message) =>
      broadcast("mm:project-progress", {
        state,
        progress,
        message,
        projectId: entry.id,
        projectName: entry.name,
      });
    report("opening", 8, `正在打开“${entry.name}”…`);
    let result;
    let workspacePath;
    let previousPath;
    try {
      if(entry.source==="local" && entry.localPath && !existsSync(entry.localPath)){
        const picked=await dialog.showOpenDialog({title:"工程文件已丢失，请重新定位同一工程（取消将保留对话）",properties:["openDirectory"]});
        const path=picked.filePaths[0];
        if(picked.canceled||!path)throw Error("未重新定位，已保留原对话");
        if(!entry.edaProjectUuid||!path.toLowerCase().endsWith(".eprj3")||projectLibrary.some(p=>p.id!==id&&normalizeProjectPath(p.localPath)===normalizeProjectPath(path)))
          throw Error("请选择未绑定且能够核对工程标识的 .eprj3 目录");
        const old=entry.localPath;
        const bound=[...conversations.sessions.values()].filter(s=>normalizeProjectPath(s.path)===normalizeProjectPath(old));
        if(bound.some(s=>s.running)||plans.running.has(metadataKey({path:old})))throw Error("请先停止工程任务");
        result=await eda.openProjectPath(path);
        if(eda.status().uuid!==entry.edaProjectUuid)throw Error("工程标识不同，已保留原对话，未重新绑定");
        previousPath=old;
        entry.localPath=path;
        for(const s of bound){
          s.path=path;
          delete s.requirementDraft;
          conversations.save(s);
        }
        await audit.append({type:"project.relocated",details:{projectId:entry.id}});
      } else if (entry.localPath && existsSync(entry.localPath)) {
        result = await eda.openProjectPath(entry.localPath, {
          onProgress: (progress, message) => report("opening", progress, message),
        });
      } else if (entry.edaProjectUuid) {
        result = await eda.openWorkspaceProject(entry.edaProjectUuid, {
          onProgress: (progress, message) => report("opening", progress, message),
        });
      } else {
        throw Error("本地工程不存在，请重新导入或移除该条目");
      }
      running = true;
      entry.lastOpenedAt = Date.now();
      if (result?.name) entry.name = result.name;
      persistProjectLibrary();
      syncCurrentProjectToLibrary();
      workspacePath=managedProject(entry.edaProjectUuid,entry.localPath);
      report("done", 100, "工程已就绪");
      return {
        ...result,
        path: result?.path || "",
        workspacePath,
        previousPath,
        entry,
        library: libraryPayload(),
      };
    } catch (cause) {
      report("failed", 100, String(cause?.message || cause));
      throw cause;
    }
  }
  const market=marketService({eda,audit});
  loadSkillHistory(folder);
  engineeringSettings({},folder);
  const skills = extensionSkills(join(folder,"github-skills"),{ list: listSkills, inspect: inspectSkill });
  const requirements = new RequirementsStore(join(folder, "project-metadata"));
  function metadataKey(project) {
    const path = normalizeProjectPath(project.path);
    if (path) {
      const accepted = [...mutations.cache.values()].find(t =>
        t.acceptedPath && normalizeProjectPath(t.acceptedPath) === path);
      if (accepted) return accepted.requirementsId || requirementProjectId({path:accepted.sourcePath},projectLibrary);
      const known = [...conversations.sessions.values()].find(s =>
        s.requirementsId && normalizeProjectPath(s.path) === path);
      if (known) return known.requirementsId;
    }
    return requirementProjectId(project,projectLibrary);
  }
  function hasSchematic(entry) {
    if (entry.localPath && eda.currentPath && normalizeProjectPath(entry.localPath) === normalizeProjectPath(eda.currentPath)
        && eda.lastLive?.currentDocument?.type === 1 && eda.lastLive.components?.length) return true;
    for (const session of conversations.sessions.values()) {
      if (!session.path || !entry.localPath || normalizeProjectPath(session.path) !== normalizeProjectPath(entry.localPath)) continue;
      const flow = session.product;
      if (flow?.accepted?.[1]?.evidence?.components || (flow?.current.index === 1 && flow.current.evidence?.components)) return true;
    }
    return false;
  }
  const changePipe = String.raw`\\.\pipe\makermind-sheet-${randomUUID()}`;
  async function checkSchematic(uuid) {
    const evidence=await eda.verifySchematic(uuid)
    return eda.exclusive(async()=>{
      const host=eda.schematicHost()
      if(host.uuid!==uuid)throw Error('工程已切换')
      const script=join(builtinEntry('schematic'),'scripts','design.mjs')
      const {capture,checkSheet}=await import(pathToFileURL(script).href)
      const snapshot=await capture((code,page)=>runDrawing(host,code,page),evidence.page)
      const report=await checkSheet(snapshot,join(folder,'schematic-reviews'),nodeExecutable)
      if(host.session!==eda.selected || host.uuid!==eda.current?.uuid)throw Error('原理图会话变化')
      const geometry=report.checks['geometry-check']
      if(geometry.verticalLabels.length)throw Error('请先将竖排网络标注调整为横排')
      return {...evidence,nc:report.nc,segments:geometry.segments,shortSegments:geometry.short.length,
        measured:geometry.measured,report:report.file}
    })
  }
  const conversations = new Conversations({
    schematicHost: () => ({...eda.schematicHost(),changePipe,queuePipe:changePipe+'-queue',queueRecovery:true}),
    reviewBoard: async () => reviewWithEvidence(await eda.projectGraph()),
    verifySchematic: async uuid => {
      const evidence = await checkSchematic(uuid);
      notifySchematic(uuid);
      return evidence;
    },
    simulate: request => simulations.run(request),
    file: join(folder, "mm-conversations.json"),
    wish, audit,
    onlineRecover: (write,signal) => recoverOnline(eda,write,signal),
    onlineGenerate: (list,options) => generateOnline(eda.exe,list,options),
    verifyParts: list => lookupOnlineParts(eda,onlineStageCode,{stage:"pins",items:candidateManifest(list)}),
    onlineLookup: (code,args) => lookupOnlineParts(eda,code,args),
    onGenerated: (s, list) => {
      s.requirementsId = metadataKey(s);
      bindDefinition(s,list,requirements,plans);
    },
    models: () => entries,
    current: () => {
      const { path = "", uuid = "", project = "" } = eda.status();
      const candidate = path && [...mutations.cache.values()].find(item =>
        item.candidatePath && normalizeProjectPath(item.candidatePath) === normalizeProjectPath(path)
      );
      const kind = isDraftProjectPath(path) ? "draft" : candidate ? "candidate" :
        path || uuid ? "existing" : "none";
      const accepted = path && [...mutations.cache.values()].find(item =>
        item.acceptedPath && normalizeProjectPath(item.acceptedPath) === normalizeProjectPath(path)
      );
      const generated=path && [...conversations.sessions.values()].find(s=>s.stage==="generated"&&s.path&&normalizeProjectPath(s.path)===normalizeProjectPath(path));
      return { path, uuid, project, kind, versionId: candidate?.id || accepted?.id || generated?.versionId || "" };
    },
    ready: async () => {
      await ensureEdaExecutable(true);
      if (!eda.exe) throw Error("未检测到嘉立创 EDA，请检查客户端设置");
    },
    notify: payload => broadcast("mm:wish-progress", payload),
  });
  conversations.beforeRevision = s => {
    const entry=projectLibrary.find(p=>p.workspacePath===s.projectFolder)
    if(entry)projectVersions(folder,entry,s,null,{action:'save',projectId:entry.id,token:s.product.token,
      label:s.product.current.title+' · 修改前'})
  }
  conversations.onProductSaved = s => {
    folders.chat({action:'stages',path:s.projectFolder,sessionId:s.scope.slice('agent-session:'.length),product:s.product})
    const entry=projectLibrary.find(p=>p.workspacePath===s.projectFolder)
    const transition=s.product.history?.at(-1)
    const last=transition?.approvalIndex===undefined ? transition :
      s.product.history.findLast(row=>row.before.index===transition.approvalIndex && row.command==='approve')
    if(entry && last?.command==='approve' && last.before.status==='review' && engineeringSettings().snapshot==='approval'){
      projectVersions(folder,entry,s,null,{action:'save',projectId:entry.id,token:s.product.token,
        label:last.before.title+' v'+last.before.revision+' 已通过'})
    }
  };
  mutations.requirements = path => requirements.get(metadataKey({path}));
  mutations.audit = audit;
  const requirementFlow = new RequirementWorkflow({
    store: requirements, current: conversations.current, key: metadataKey, audit,
    session: scope => {
      const session = conversations.state(scope);
      conversations.check(session);
      return session;
    },
    notify: (draft, record) => {
      plans.make(record,draft.projectVersion);
      for (const s of conversations.sessions.values()) {
        if (s.kind !== "existing" || (!s.path && !s.uuid) || metadataKey(s)!==draft.projectId) continue;
        delete s.requirementDraft;
        s.requirementVersion = record.version;
        conversations.save(s);
      }
      notifyRail();
    },
  });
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
    { mutation: mutations, review: {get:()=>reviews.get(),run:graph=>reviewWithEvidence(graph,"assistant")}, bom: boms, evidence: partEvidence, blocks: blockRegistry, simulation: simulations, crossDomain, skills, conversations,
      requirements(turn,name,args) {
        const s = conversations.validate(turn);
        if (s.kind !== "existing") throw Error("请先打开正式工程");
        const projectId = metadataKey(s);
        const current = requirements.get(projectId);
        if (current.version !== turn.requirementsVersion) throw Error("需求已变化，请重新发送");
        if (name === "requirements_check") return requirements.check(projectId);
        if (name === "requirements_history") return requirements.history(projectId).map(({version,createdAt,changed})=>({version,createdAt,changed}));
        if (name === "requirements_get") return current;
        if (name !== "requirements_propose" || turn.mode !== "auto" || s.requirementDraft)
          throw Error("请先处理当前需求预览或切换至自动模式");
        s.requirementDraft = requirementFlow.propose({scope:s.scope,projectId,baseVersion:current.version,
          operations:[{action:"add",source:"recommendation",text:args.text}]});
        conversations.save(s);
        return {preview:args.text,confirmed:false};
      } },
  );
  app.once("will-quit", () => {
    persistRuntimeState(eda.exportSessionState());
    edaTransport.stop();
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
  let edaAccountAt = 0;
  let accountWaitInFlight = false;
  const broadcast = (channel, payload) => {
    for (const contents of webContents.getAllWebContents()) {
      if (!contents.isDestroyed()) contents.send(channel, payload);
    }
  };
  const notifyRail = () => broadcast("mm:rail-status-changed", {});
  let sheetWatcher, sheetTimer, watchedPath;
  function stopWatchingSheet() {
    clearTimeout(sheetTimer);
    sheetWatcher?.close();
    sheetWatcher = watchedPath = undefined;
  }
  function notifySchematic(uuid) {
    if (!uuid || uuid !== eda.current?.uuid) return;
    clearTimeout(sheetTimer);
    sheetTimer = setTimeout(() => {
      if (uuid !== eda.current?.uuid) return;
      eda.resetReadCache();
      for (const key of eda.previewCache.keys()) {
        if (key.startsWith(uuid + '|')) eda.previewCache.delete(key);
      }
      broadcast('mm:schematic-changed', {uuid});
    }, 300);
  }
  function watchSheet() {
    const path = eda.currentPath;
    if (watchedPath === path) return;
    stopWatchingSheet();
    if (!path || !existsSync(path)) return;
    try {
      const watcher = watch(path, {recursive:true, persistent:false}, (_, file) => {
        if (eda.currentPath === path && /\.e(?:sch|pcb)2?$/i.test(file || '')) notifySchematic(eda.current?.uuid);
      });
      watcher.on('error', () => {
        if (sheetWatcher === watcher) stopWatchingSheet();
      });
      watchedPath = path;
      sheetWatcher = watcher;
    } catch (error) {
      console.warn('原理图文件监听失败', error.message);
    }
  }
  app.on('before-quit', stopWatchingSheet);
  const changes = createServer(socket => {
    let message = '';
    socket.setTimeout(2000, () => socket.destroy());
    socket.on('error', () => socket.destroy());
    socket.on('data', chunk => {
      message += chunk;
      if (message.length > 512) socket.destroy();
    });
    socket.on('end', () => {
      let event;
      try { event = JSON.parse(message); } catch { return; }
      if (event?.session === eda.selected) notifySchematic(event.uuid);
    });
  });
  changes.on('error', error => console.warn('后台原理图通知失败', error.message));
  changes.listen(changePipe);
  const drawingQueue=serveDrawingQueue(changePipe+'-queue',eda);
  app.once('before-quit',()=>drawingQueue.close());
  app.once('before-quit', () => changes.close());
  tasks.onPersist = notifyRail;
  function reviewWithEvidence(graph,trigger="user"){
    const project=conversations.current();
    const key=metadataKey(project);
    const version=requirements.get(key).version;
    const report=reviews.run(graph,{trigger});
    if(version && !report.persistenceError){
      writeFileSync(join(folder,"reviews",report.id+".json"),JSON.stringify(report),{flag:"wx"});
      requirements.recordCheck(key,version,{
        id:report.id,domain:"verification",projectVersion:project.versionId||project.uuid||key,
        result:report.summary.status==="passed_with_warnings"?"unverified":report.summary.status,
        evidence:"reviews/"+report.id+".json"
      });
    }
    return report;
  }
  const plans=tasks.attachPlans({
    current:()=>requirementFlow.context(),requirements,notify:notifyRail,
    simulate:request=>simulations.run(request),graph:()=>eda.projectGraph(),
    review:reviewWithEvidence,inspect:path=>mutationAdapter.inspectProject(path)
  });
  const rememberEdaAccount = (account, options = {}) => {
    if (!account) return null;
    const loggedIn = account.loggedIn === true || account.alreadyLoggedIn === true;
    edaAccount = {
      loggedIn,
      displayName: loggedIn ? account.displayName || account.nickname || "" : "",
      avatar:
        normalizeEdaAvatar(account.avatar) ||
        (loggedIn ? edaAccount?.avatar || "" : ""),
    };
    edaAccountAt = Date.now();
    if (options.broadcast === true) {
      broadcast("mm:account-updated", { ...edaAccount, ...(options.extra || {}) });
    }
    return edaAccount;
  };
  if (rememberedEda && existsSync(rememberedEda)) eda.exe = rememberedEda;
  const edaStatus = () => ({
    ...eda.status(),
    exe: eda.exe || "",
    running,
    discoverySources: edaDiscoverySources,
    candidateCount: edaCandidateCount,
    account: edaAccount,
    transport: edaTransport.status(),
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
  let startupState = {stage:"checking",progress:5,message:"正在检查嘉立创 EDA 环境",loggedIn:false,canRetry:false,canSkip:false};
  const updateStartup = patch => { startupState={...startupState,...patch}; };
  async function autoStartEasyEda() {
    updateStartup({stage:"checking",progress:10,message:"正在检查嘉立创 EDA 环境",error:undefined,canRetry:false,canSkip:false});
    try {
      await ensureEdaExecutable(true);
      if (!eda.exe && process.platform === "win32") { updateStartup({stage:"environment",message:"未检测到嘉立创 EDA 专业版"}); return; }
      if (!eda.exe) throw Error("未检测到嘉立创 EDA 专业版");
      updateStartup({stage:"launching",progress:25,message:"正在恢复嘉立创 EDA 后台会话"});
      await eda.initializeSessionState();
      await eda.startHeadless();
      running = true;
      updateStartup({stage:"connecting",progress:45,message:"正在连接嘉立创编辑器"});
      updateStartup({stage:"account",progress:65,message:"正在恢复嘉立创账号",loggedIn:false});
      const account=rememberEdaAccount(await eda.getAccountInfo({fresh:true}));
      if(!account?.loggedIn){
        updateStartup({stage:"needs-login",progress:65,message:"请登录嘉立创账号后继续",loggedIn:false,canSkip:true});
        return;
      }
      updateStartup({stage:"ready",progress:100,message:"MakerMind 已就绪",loggedIn:true,canRetry:false,canSkip:false});
    } catch(cause) {
      updateStartup({stage:"failed",message:String(cause?.message||cause),error:String(cause?.message||cause),canRetry:true,canSkip:true});
    }
  }
  const setupMarker = join(folder, "environment-v1.done");
  async function inspectEnvironment() {
    if(!eda.exe || !existsSync(eda.exe))await ensureEdaExecutable(true);
    return localDependencies(eda.exe);
  }
  function rememberSetup() {
    try { writeFileSync(setupMarker, "1"); } catch { /* Retry on the next launch. */ }
  }
  if (process.platform === "win32" && !existsSync(setupMarker)) {
    updateStartup({stage:"environment", message:"检查本地环境"});
  } else {
    void autoStartEasyEda();
  }
  const slicer=sliceSettings(folder,dialog);
  const climate=climateActions({lookup:(code,args)=>lookupOnlineParts(eda,code,args),sliceConfig:slicer.get,openPage:path=>shell.openPath(path),conversations,audit,service:blockService,
    key:definitionKey,show:path=>shell.showItemInFolder(path)});
  ipcMain.handle("mm:settings", async (event, op, args = {}) => {
    const frame = event.senderFrame;
    if (
      !frame ||
      frame !== event.sender.mainFrame ||
      !/^file:.*\/renderer\/index\.html(?:[?#]|$)/.test(frame.url)
    )
      throw Error("非本地工作台");
    if(op==='engineering-settings')return engineeringSettings(args)
    if(op==='engineering-run'){
      const {path,uuid}=edaStatus()
      const entry=projectLibrary.find(item=>item.id===args.id)
      if(!entry?.workspacePath || !(path?normalizeProjectPath(path)===normalizeProjectPath(entry.localPath):
          uuid&&entry.edaProjectUuid===uuid))throw Error('请先打开目标工程')
      return engineering(entry.workspacePath,args.action,args.options)
    }
    if(op==='project-versions'){
      return eda.exclusive(async()=>{
        const {path,uuid}=edaStatus()
        if((path||'')!==(args.path||'') || (uuid||'')!==(args.uuid||''))throw Error('当前工程已切换')
        const entry=projectLibrary.find(p=>path?normalizeProjectPath(p.localPath)===normalizeProjectPath(path):uuid&&p.edaProjectUuid===uuid)
        if(!entry?.workspacePath)throw Error('请先打开已加入侧栏的工程')
        const main=folders.chat({action:'get',path:entry.workspacePath})?.main
        const session=main?.sessionId?conversations.sessions.get('agent-session:'+main.sessionId):null
        if(main?.sessionId&&!session)throw Error('请先打开工程主对话')
        const result=projectVersions(folder,entry,session,product=>conversations.saveProduct(session,product),args)
        if(args.action==='restore'){
          if(result.design && path){
            eda.pathSessions.delete(path.replaceAll('\\','/').replace(/\/+$/,'').toLowerCase())
            eda.warmSnapshots.clear()
            await eda.openProjectPath(path,{__insideExclusive:true})
          }
          notifyRail()
          notifySchematic(uuid)
        }
        return result
      })
    }
    if(op==="project-chat"){
      const saved=folders.chat(args);
      if(saved && (args.action==="save" || args.action==="restore")){
        const entry=projectLibrary.find(item=>item.workspacePath===args.path);
        if(entry){
          const session=conversations.state('agent-session:'+args.sessionId);
          if(session.projectFolder && normalizeProjectPath(session.projectFolder)!==normalizeProjectPath(args.path))
            throw Error("主对话属于其他工程");
          const product=args.action==="restore" ? saved.product : folders.chat({...args,action:"restore"})?.product;
          Object.assign(session,{projectFolder:args.path,path:entry.localPath||"",uuid:entry.edaProjectUuid,
            kind:entry.draft?"draft":"existing",project:entry.name});
          if((!session.product || product?.history?.some(row=>row.token===session.product.token)) && product?.current && typeof product.idea==="string" &&
             Array.isArray(product.accepted) && Array.isArray(product.history)){
            conversations.saveProduct(session,product);
          }else if(args.action==="save")conversations.save(session);
        }
      }
      return saved;
    }
    if(op==="project-chat-folder"){
      const entry=folders.chatOwner(args.sessionId);
      return entry ? folders.deletionTarget(entry) : null;
    }
    if(op==="project-chat-deleted"){
      const entry=folders.chatOwner(args.sessionId);
      if(!entry && args.folder)throw Error("主对话绑定已改变，已保留文件夹");
      if(!entry)return;
      const path=entry.workspacePath;
      folders.chat({path,action:'delete',sessionId:args.sessionId});
      if(!args.folder)return;
      const target=folders.deletionTarget(entry);
      if(target.id!==args.folder.id || target.path!==args.folder.path || target.identity!==args.folder.identity)
        throw Error("工程目录已改变，已保留文件夹");
      const status=eda.status();
      if((entry.localPath && normalizeProjectPath(entry.localPath)===normalizeProjectPath(status.path)) ||
         (entry.edaProjectUuid && entry.edaProjectUuid===status.uuid))eda.leaveProject();
      const previous=projectLibrary;
      projectLibrary=projectLibrary.filter(item=>item!==entry);
      try {
        persistProjectLibrary();
      } catch(error) {
        projectLibrary=previous;
        throw error;
      }
      try {
        await shell.trashItem(path);
      } catch(error) {
        if(existsSync(path) && !projectLibrary.some(item=>item.id===entry.id)){
          projectLibrary.push(entry);
          persistProjectLibrary();
        }
        throw error;
      } finally {
        notifyRail();
      }
      return;
    }
    if(op==="exit-project"){
      stopWatchingSheet();
      eda.leaveProject();
      notifyRail();
      return true;
    }
    if(op==="project-folder"){
      const entry=projectLibrary.find(p=>p.id===args.id);
      if(!entry)throw Error("工程不存在");
      const path=folders.ensure(entry);
      persistProjectLibrary();
      if(args.action==='list'||args.action==='view')return projectPreview(path,args.segments,args.action,shell)
      const target = ['文档','设计','机械','固件'].includes(args.section) ? join(path,args.section) : path;
      const error=await shell.openPath(target);
      if(error)throw Error(error);
      return path;
    }
    if(op==="slice-settings")return slicer.settings(args.id);
    if (["c3-show","c3-version"].includes(op))return climate.handle(op,args);
    if (op === "carrier-version") {
      const s=conversations.state(args.scope);
      const h=s.carrierHistory;
      if(!h || s.kind!=="none")throw Error("未找到本地转接板版本");
      if(args.action==="show"||args.action==="report"){
        const v=h.versions.find(v=>v.id===args.id);
        if(!v)throw Error("版本不存在");
        if(args.action==="report"){
          const error=await shell.openPath(join(dirname(v.candidatePath),"index.html"));
          if(error)throw Error(error);
        }else shell.showItemInFolder(v.candidatePath);
      }else{
        if(s.mode!=="auto")throw Error("只讨论模式下不能切换版本");
        decideRevision(h,args.id,args.action);
        conversations.save(s);
        await audit.append({type:"carrier."+args.action,transactionId:args.id});
      }
      return revisionView(h);
    }
    if (op === "plan-preview") {
      const s=conversations.state(args.scope);
      if(!["none","draft"].includes(s.kind)||!s.text)throw Error("请先描述产品需求");
      if(s.definition?.key===definitionKey(s)){
        const saved=plans.get("definition:"+s.scope);
        if(saved?.planId===s.definition.planId)return {...saved,climate:climate.preview(s),history:revisionView(s.carrierHistory),editable:s.mode==="auto"};
      }
      return develop({projectId:s.scope,name:"需求草稿",version:0,items:draftRequirements(s)},"draft");
    }
    if (op === "plan-get" || op === "plan-create" || op === "plan-command") {
      const ctx=requirementFlow.context();
      if(args.scope){
        const s=conversations.state(args.scope);
        conversations.check(s);
        if(s.kind!=="existing"||metadataKey(s)!==ctx.projectId|| (op!=="plan-get"&&s.mode!=="auto"))throw Error("当前会话不可操作计划");
      }
      if(op==="plan-get")return plans.get(ctx.projectId);
      if(op==="plan-create")return plans.make(requirements.get(ctx.projectId),ctx.projectVersion);
      return plans.command(ctx.projectId,args);
    }
    if (op === "requirements_get" || op === "requirements_history" || op === "requirements_check") {
      const key = metadataKey(conversations.current());
      if (op === "requirements_history") return requirements.history(key);
      if (op === "requirements_check") return requirements.check(key);
      return requirements.get(key, args?.version);
    }
    if (op === "requirements_propose") return requirementFlow.propose(args);
    if (op === "requirements_apply" || op === "requirements_restore") {
      const key=requirementFlow.context().projectId;
      if(plans.running.has(key)){
        plans.command(key,{planId:plans.get(key).planId,action:"pause"});
        throw Error("正在等待工具安全结束，暂停后请再次确认");
      }
      return requirementFlow.confirm(args, op === "requirements_restore");
    }
    if (op === "requirements_dismiss") {
      const s = conversations.state(args.scope);
      if (s.requirementDraft?.id === args.id) {
        requirementFlow.pending.delete(args.id);
        delete s.requirementDraft;
        conversations.save(s);
      }
      return;
    }
    if(op==='chat-session'){
      if(args.action==="define"){
        const s=conversations.state(args.scope);
        if(s.product)throw Error("请先完成市场调研和需求审查");
        if(args.text!==s.text)throw Error("请先保存最新需求");
        s.definition=saveDefinition(s,args.name,requirements,plans);
        s.message="产品定义与开发计划已保存，尚未创建 EDA 工程";
        conversations.save(s);
        return {...s,definitionCurrent:true};
      }
      const session=await conversations.action(args);
      const s=session && {...session};
      if(s?.definition)s.definitionCurrent=s.definition.key===definitionKey(s);
      if(s?.kind==="existing" && (s.path||s.uuid)){
        let bound=true;
        try { conversations.check(s) } catch { bound=false }
        s.requirementVersion=requirements.get(metadataKey(s)).version;
        s.projectActive=bound;
        if (!s.path && s.uuid && s.stage==="generated") s.workspacePath=join(folder,"eda-workspaces",s.uuid);
      }
      if (s?.requirementDraft && !requirementFlow.pending.has(s.requirementDraft.id))
        delete s.requirementDraft;
      return s;
    }
    if(op==='chat-prepare')return prepareChat(args,{conversations,metadataKey,requirements,requirementFlow,plans});
    if (op === "rail-status") {
      const { project, uuid, path, selected, running } = edaStatus();
      const changes = await mutations.railTransactions(path);
      const {queue, productTasks} = await tasks.railQueues(changes);
      const report = reviews.get();
      const key = uuid || path ? metadataKey({uuid,path}) : null;
      const active = key && [...conversations.sessions.values()].find(item =>
        item.running && item.taskId && (item.uuid ? item.uuid === uuid :
          item.path && path && normalizeProjectPath(item.path) === normalizeProjectPath(path)));
      const design = key ? {
        active: active ? {scope:active.scope, taskId:active.taskId, stage:active.stage, running:true, uuid, path} : undefined,
        requirementVersion: requirements.get(key)?.version,
        hasPlan: Boolean(plans.get(key)?.planId),
        review: uuid && report?.project?.uuid === uuid ? report.summary?.status : undefined,
      } : undefined;
      return {project, uuid, path, selected, running, design, modelCount:entries.length,
        changes, queue, productTasks, findings:uuid && report?.project?.uuid === uuid ? report.findings?.length : undefined};
    }
    try {
    if(op==="market-list")return market.list(args.refresh===true)
    if(op==="market-detail")return market.detail(args)
    if(op==="market-install")return market.install(args)
    if(op==='reference')return reference(args.key)
    if(op==="environment-check")return await inspectEnvironment()
    if(op==="environment-download")return await shell.openExternal(dependencyUrl(args.id))
    if(op==="environment-continue" && startupState.stage==="environment"){
      if(!localDependencies(eda.exe).eda)throw Error("未检测到嘉立创 EDA 专业版")
      rememberSetup()
      void autoStartEasyEda()
      return startupState
    }
    if(op==="startup-skip" && startupState.stage==="environment")rememberSetup()
    if(op==="startup-state")return startupState
    if (op === 'schematic-check') {
      const finish=startSkill('schematic','原理图现场复核')
      try {
        const result=await checkSchematic(args.uuid)
        finish('已检查 '+result.components+' 个器件','图面与原生 DRC 通过','verified')
        return result
      } catch(error) {
        finish('检查失败','待复核')
        throw error
      }
    }
    if (op === 'engine-verify-copy' || op === 'engine-read') {
      return eda.exclusive(async () => {
        const host = {...eda.schematicHost(),changePipe};
        if (!host.uuid || host.uuid !== args.uuid || !host.session) throw Error('请先选择目标工程');
        const finish=startSkill('engine',op === 'engine-read' ? '读取图纸' : '核对工程副本');
        try {
          const result = op === 'engine-read'
            ? await documentIdentity(host,args.kind,args.page)
            : await verifyProjectCopy({...host,page:args.page},join(folder,'engine-revisions'),nodeExecutable,
                join(skillsDirectory(),packages.format,'skill_zh-cn','validate-source.js'));
          if (host.session !== eda.selected || host.uuid !== eda.current?.uuid) throw Error('工程已切换');
          if(op==='engine-read' && eda.current.document!==result.page){
            eda.current.document=result.page;
            notifySchematic(host.uuid);
          }
          if(op==='engine-read') finish('已读取图纸','仅读取图纸','partial')
          else finish('已保存并重开副本','副本连接一致','verified')
          return result;
        } catch (error) {
          finish('操作失败','待重新核对')
          throw error;
        }
      });
    }
    if(op==="skills-list")return skills.list({ refresh: args?.refresh === true },true)
    if(op==="skill-inspect")return skills.inspect(args?.id, args?.file,true)
    if(op==="skill-import")return await skills.install(args.id)
    if(op==="skill-toggle")return skills.toggle(args.id)
    if(op==="wish-state")return args.scope ? conversations.state(args.scope) : wish.lastState
    if(op==="startup-retry"){void autoStartEasyEda();return startupState}
    if(op==="startup-skip"){updateStartup({stage:"ready",progress:100,message:"已进入未连接模式",canRetry:false,canSkip:false});return startupState}
    if(op==="startup-login"){
      updateStartup({stage:"account",progress:65,message:"等待嘉立创账号登录",canRetry:false,canSkip:true})
      eda.openDesktopLogin({waitMs:60000}).then(async(login)=>{
        const account=rememberEdaAccount(login?.loggedIn||login?.alreadyLoggedIn?login:null)
        if(!account?.loggedIn){
          updateStartup({stage:"needs-login",progress:65,message:"登录尚未完成，请重试",canRetry:true,canSkip:true})
          return
        }
        updateStartup({stage:"ready",progress:100,message:"MakerMind 已就绪",canRetry:false,canSkip:false})
      }).catch(cause=>updateStartup({stage:"failed",message:String(cause.message||cause),error:String(cause.message||cause),canRetry:true,canSkip:true}))
      return startupState
    }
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
      if (!eda.exe) {
        return { available: false, loggedIn: false, displayName: "" };
      }
      if (args?.force === true && !eda.pending && edaAccountAt < Date.now() - 15000) {
        try {
          const account = await eda.getAccountInfo({ fresh: true });
          rememberEdaAccount(account, { broadcast: true });
        } catch (cause) {
          return {
            available: Boolean(running),
            ...(edaAccount || { loggedIn: false, displayName: "", avatar: "" }),
            error: cause.message,
          };
        }
      }
      return { available: Boolean(running), ...(edaAccount || { loggedIn: false, displayName: "", avatar: "" }) };
    }
    if (op === "login-eda") {
      await ensureEdaExecutable(true);
      if (!eda.exe) throw Error("未检测到嘉立创 EDA 专业版，无法静默启动后台服务");
      const login = await eda.openDesktopLogin({ waitMs: 0 });
      running = true;
      if (login.alreadyLoggedIn || login.loggedIn) {
        rememberEdaAccount(login, { broadcast: true });
      } else if (!accountWaitInFlight) {
        accountWaitInFlight = true;
        void eda.waitForLogin(30000).then(async(account)=>{
          if(!account?.loggedIn)return;
          rememberEdaAccount(account,{broadcast:true});
        }).catch(()=>{}).finally(()=>{accountWaitInFlight=false});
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
      const report=(state,progress,message)=>broadcast("mm:project-progress",{state,progress,message,projectName:basename(projectPath)})
      report("opening",8,"正在准备打开本地工程…")
      try{
        const result=await eda.openProjectPath(projectPath,{onProgress:(progress,message)=>report("opening",progress,message)})
        running=true
        syncCurrentProjectToLibrary()
        const workspacePath=managedProject(result.uuid,projectPath)
        report("done",100,"工程已就绪")
        return {...result,workspacePath,library:libraryPayload()}
      }catch(cause){report("failed",100,String(cause?.message||cause));throw cause}
    }
    if(op==='browse-case')return browseCase(args.id)
    if(op==="create-project"){
      const example=args.example ? productCase(args.example) : null
      if(example && (args.mode!=='local' || !['copy','guide'].includes(args.action)))throw Error('请选择案例操作')
      const layers=validateLayers(example?.layers ?? args.layers)
      await ensureEdaExecutable(true)
      if(!eda.exe)throw Error("未检测到嘉立创 EDA 专业版。请启动客户端，或在嘉立创 EDA 页面手动选择客户端程序")
      if(args.mode==="online"){
        const created=await eda.exclusive(()=>eda.createCloudProject(args.name));
        running=true;
        syncCurrentProjectToLibrary();
        const workspacePath=managedProject(created.uuid);
        return configureNewBoard(eda,{...created,project:created.name,path:"",workspacePath,mode:"online",library:libraryPayload()},layers)
      }
      if(args.mode!==undefined && args.mode!=="local")throw Error("未知工程模式");
      const location={id:'draft:'+randomUUID(),name:String(args.name||'').trim()};
      if(!location.name || location.name.length>100)throw Error('请输入有效的工程名称');
      const workspacePath=folders.ensure(location);
      const localWish=new WishService({
        root:join(workspacePath,'设计'),nodeExecutable,editor:wish.editor,onProjectOpened:wish.onProjectOpened
      });
      const copying=example && args.action==='copy'
      let result
      if(copying){
        const path=await copyCase(args.example,workspacePath)
        result={...await eda.openProjectPath(path),path,name:location.name,draft:false}
        syncCurrentProjectToLibrary()
      }else{
        result=await localWish.createDraft(location.name)
        if(example)writeFileSync(join(workspacePath,'文档','复刻指南.md'),
          '# '+example.name+'\n'+example.idea+'\n在主对话发送上面的想法，从需求分析开始。每一步查看成果后再确认。')
      }
      running=true
      const draft=projectLibrary.find(p=>normalizeProjectPath(p.localPath)===normalizeProjectPath(result.path))
      if(draft){
        draft.id=location.id
        draft.directoryName=location.directoryName
        draft.workspacePath=workspacePath
        draft.name=result.name
        draft.draft=!copying
      }
      if(copying)return {...result,project:result.name,workspacePath:managedProject(result.uuid,result.path),mode:'local',library:libraryPayload()}
      return configureNewBoard(eda,{...result,project:result.name,workspacePath:managedProject(result.uuid,result.path),mode:"local",library:libraryPayload()},layers)
    }
    if (op === "read") return eda.read(args.which);
    if (op === "design-structure") {
      const result = await eda.projectStructure({ fresh: args?.fresh === true });
      if (result?.project) result.project.draft = isDraftProjectPath(result.project.path || "") && !hasSchematic({localPath:result.project.path});
      return result;
    }
    if (op === "design-live") {
      watchSheet();
      const result = await eda.liveDesign({
        fresh: args?.fresh === true,
        quality: args?.quality === "high" ? "high" : "fast",
      });
      if (result?.project) result.project.draft = !result.components?.length && isDraftProjectPath(result.project.path || "");
      return result;
    }
    if (op === "design-preview") {
      return eda.highQualityPreview(args?.mode, {
        fresh: args?.fresh === true,
        quality: args?.quality === "fast" ? "fast" : "high",
        background: args?.background === true,
      });
    }
    if (op === "design-layer-view") return eda.layerView(args?.layers);
    if (op === "design-net-highlight") return eda.highlightNet(args?.name);
    if (op === "open-eda-document") return eda.openDocument(args.uuid);
    if (op === "reference-resolve") {
      const snapshot = await eda.liveDesign();
      return resolveMakerMindReferences(args.references, snapshot);
    }
    if (op === "eda-focus-object") return eda.focusObject(args.target);
    if (op === "review-run") {
      const project = conversations.current();
      const key = metadataKey(project);
      const version = requirements.get(key).version;
      const graph = await eda.projectGraph();
      if (metadataKey(conversations.current())!==key||requirements.get(key).version!==version||
          conversations.current().versionId!==project.versionId)throw Error("工程或需求已变化，请重新检查");
      return reviewWithEvidence(graph);
    }
    if (op === "review-get") return reviews.get();
    if (op === "list-eda-projects") {
      await ensureEdaExecutable(true)
      if (!eda.exe) throw Error("未检测到嘉立创 EDA 专业版。请启动客户端并登录嘉立创账号")
      if (!(await isExecutableRunning(eda.exe))) {
        running = false
        throw Error("嘉立创 EDA 未运行。请先启动并登录客户端，再刷新工程列表")
      }
      const listed = await eda.listWorkspaceProjects()
      if (listed.account) {
        rememberEdaAccount(listed.account, { broadcast: true });
      }
      return listed
    }
    if (op === "open-eda-project") {
      await ensureEdaExecutable(true)
      if (!eda.exe) throw Error("未检测到嘉立创 EDA 专业版")
      const report=(state,progress,message)=>broadcast("mm:project-progress",{state,progress,message,projectName:""})
      report("opening",10,"正在准备打开在线工程…")
      try{
        const opened = await eda.openWorkspaceProject(args.uuid,{onProgress:(progress,message)=>report("opening",progress,message)})
        running = true
        syncCurrentProjectToLibrary()
        const workspacePath = managedProject(opened.uuid)
        report("done",100,"工程已就绪")
        return { ...opened, path: "", workspacePath, library:libraryPayload() }
      }catch(cause){report("failed",100,String(cause?.message||cause));throw cause}
    }
    if (op === "project-library") {
      return libraryPayload();
    }
    if (op === "mutation:get") {
      return mutations.get(args.id);
    }
    if (op === "mutation:propose") {
      return mutations.propose({
        sourcePath: eda.status().path || "",
        ...(Array.isArray(args.operations)
          ? { operations: args.operations }
          : { operation: args.operation || args }),
        ...(typeof args.name === "string" ? { checkpointName: args.name } : {}),
      });
    }
    if (op === "mutation:apply") {
      const started = await tasks.startChangeSetApply(args.id);
      const finished = await tasks.waitForCompletion(started.id);
      if (finished.state !== "completed") {
        const failure = Error(
          finished.error?.message ||
            (finished.state === "cancelled" ? "任务已取消" : "工程变更任务失败"),
        );
        failure.code = finished.error?.code || "TASK_FAILED";
        throw failure;
      }
      return mutations.get(args.id);
    }
    if (op === "mutation:decide") {
      const transaction = await mutations.get(args.id);
      if (!transaction?.sourcePath) throw Error("找不到候选版本");
      const requirementsId = metadataKey({path:transaction.sourcePath});
      const result = await mutations.decide(args.id, args.decision,
        () => eda.status().path, path => eda.openProjectPath(path), requirementsId);
      running = true;
      syncCurrentProjectToLibrary();
      const project = conversations.current();
      for (const s of conversations.sessions.values()) {
        if (s.change?.id !== args.id || s.running) continue;
        if (args.decision === "accept") Object.assign(s, project);
        s.change.state = args.decision;
        conversations.save(s);
      }
      await audit.append({
        type: "mutation." + args.decision, transactionId: args.id,
        details: {projectId: project.uuid, versionId: project.versionId}
      });
      notifyRail();
      return result;
    }
    if (op === "mutation:rollback") {
      return mutations.rollback(args.id);
    }
    if (op === "checkpoint-list") {
      return mutations.listCheckpoints({
        limit: args?.limit,
        offset: args?.offset,
      });
    }
    if (op === "checkpoint-get") {
      return mutations.getCheckpoint(args?.id);
    }
    if (op === "checkpoint-restore") {
      return mutations.restoreCheckpoint(args?.id);
    }
    if (op === "diff-compare") {
      return mutations.diff(args?.id);
    }
    if (op === "task-list") {
      return tasks.list({ limit: args?.limit, offset: args?.offset });
    }
    if (op === "task-get") {
      return tasks.get(args?.id);
    }
    if (op === "task-cancel") {
      return tasks.cancel(args?.id);
    }
    if (op === "task-resume") {
      return tasks.resume(args?.id);
    }
    if (op === "task-retry") {
      return tasks.retry(args?.id);
    }
    if (op === "task-reapply") {
      return tasks.reapply(args?.id);
    }
    if (op === "task-wait") {
      return tasks.wait(args?.id, args?.waitMs);
    }
    if (op === "audit-list") {
      return audit.list({
        limit: args?.limit,
        offset: args?.offset,
        type: args?.type,
        taskId: args?.taskId,
        transactionId: args?.transactionId,
      });
    }
    if (op === "bom-quote") {
      const uuid=eda.current?.uuid;
      if (!uuid || uuid!==args.uuid) throw Error('请先选择工程');
      const {quoteBom}=await import(pathToFileURL(join(builtinEntry('components'),'scripts','quote.mjs')).href);
      const finish=startSkill('components','工程 BOM 核价');
      try {
        const bom=await boms.buildFromGraph(await eda.projectGraph());
        if (bom.project?.uuid!==uuid || eda.current?.uuid!==uuid) throw Error('工程已切换');
        const expected=new Map();
        const items=[];
        for (const row of bom.rows) {
          if (!row.fittedQuantity) continue;
          const code=row.supplierId.toUpperCase();
          if (!/^C\d+$/.test(code) || row.identityConflict || expected.has(code)) {
            row.quote={missing:'请核对料号和封装'};
            continue;
          }
          expected.set(code,{mpn:row.mpn,package:row.supplierPackage});
          items.push(code+':'+row.fittedQuantity);
        }
        if (!items.length) throw Error('当前清单缺少可核价的立创料号');
        const quote=await quoteBom(args.units??engineeringSettings().units,items,expected);
        if (eda.current?.uuid!==uuid) throw Error('工程已切换，请重新核价');
        for (const row of bom.rows) {
          if (row.fittedQuantity && !row.quote) row.quote=quote.parts.find(item=>item.code===row.supplierId.toUpperCase());
        }
        const priced=quote.parts.filter(item=>item.price).length;
        const count=bom.rows.filter(row=>row.fittedQuantity).length;
        quote.coverage=priced+'/'+count;
        const complete=count>0 && priced===count
        finish(quote.coverage+' 项已核价',complete?'型号与封装匹配':quote.blocked || '部分待核',
          complete?'verified':priced?'partial':'pending')
        return {...bom,quote};
      } catch(error) {
        finish('执行中断','待重新核对')
        throw error
      }
    }
    if (op === "bom-get") {
      const current = boms.current();
      if (
        args?.fresh !== true &&
        current?.project?.uuid &&
        current.project.uuid === eda.current?.uuid
      ) {
        return current;
      }
      const graph = await eda.projectGraph();
      return boms.buildFromGraph(graph);
    }
    if (op === "part-evidence") {
      return partEvidence.get(args?.mpn);
    }
    if (op === "part-evidence-list") {
      return partEvidence.list();
    }
    if (op === "bom-import-evidence") {
      const picked = await dialog.showOpenDialog({
        title: "导入数据手册结构化证据",
        properties: ["openFile", "multiSelections"],
        filters: [{ name: "器件证据 JSON", extensions: BOM_IMPORT_EXTENSIONS }],
      });
      if (picked.canceled || !picked.filePaths.length) {
        return { cancelled: true, imported: 0, imports: [], bom: boms.current() };
      }
      const imports = [];
      for (const path of picked.filePaths) {
        imports.push(await partEvidence.importFile(path));
      }
      const rebuilt = await boms.rebuildEvidence();
      return {
        cancelled: false,
        imported: imports.reduce((total, item) => total + item.imported, 0),
        imports,
        bom: rebuilt || boms.current(),
      };
    }
    if (op === "bom-highlight") {
      return boms.highlight(args?.refs);
    }
    if (op === "block-list") {
      return blockRegistry.list();
    }
    if (op === "block-get") {
      return blockRegistry.get(args?.id);
    }
    if (op === "block-instantiate") {
      return blockService.instantiate({
        projectName: args?.projectName,
        modules: args?.modules,
      });
    }
    if (op === "simulation-capabilities") {
      let official;
      try {
        official = await eda.simulationNetlist();
      } catch (cause) {
        official = {
          supported: false,
          available: false,
          status: "api-limited",
          error: String(cause?.message || cause),
        };
      }
      return simulations.capabilities({ official });
    }
    if (op === "simulation-run") {
      return simulations.run(args || {});
    }
    if (op === "simulation-list") {
      return simulations.list({ limit: args?.limit });
    }
    if (op === "simulation-get") {
      return simulations.get(args?.id);
    }
    if (op === "cross-domain-capabilities") {
      return crossDomain.capabilities();
    }
    if (op === "cross-domain-list") {
      return crossDomain.list({ limit: args?.limit });
    }
    if (op === "cross-domain-get") {
      return crossDomain.get(args?.id);
    }
    if (op === "cross-domain-report") {
      return crossDomain.getReport(args?.id);
    }
    if (op === "cross-domain-create") {
      if (!eda.current?.uuid) throw Error("请先打开嘉立创工程");
      const graph = await eda.projectGraph();
      return crossDomain.createVersion({
        label: args?.label,
        graph,
        config: args?.config,
        parentId: args?.parentId,
      });
    }
    if (op === "cross-domain-recheck") {
      return crossDomain.recheck(args?.id);
    }
    if (op === "cross-domain-autofix") {
      return crossDomain.autoFix(args?.id, args?.findingId);
    }
    if (op === "cross-domain-rollback") {
      return crossDomain.rollback(args?.id, args?.toVersionId);
    }
    if (op === "cross-domain-activate") {
      return crossDomain.activate(args?.id);
    }
    if (op === "cross-domain-compile-firmware") {
      const finish=startSkill('firmware','PlatformIO 编译')
      try {
        const result=await crossDomain.compileFirmware(args?.id)
        const built=result.status==='passed' && result.artifacts?.some(file=>file.size>0)
        if(built) finish('编译成功','已回读 '+result.artifacts.map(file=>file.name).join('、'),'partial')
        else finish(result.reason || '编译未通过','待验证')
        return result
      } catch(error) {
        finish('编译异常','待验证')
        throw error
      }
    }
    if (op === "cross-domain-production-gate") {
      return crossDomain.productionEligibility(args?.id);
    }
    if (op === "rule-profile-list") {
      return ruleProfiles.list();
    }
    if (op === "rule-profile-get") {
      return ruleProfiles.get(args?.id || "default");
    }
    if (op === "rule-profile-save") {
      return ruleProfiles.save(args);
    }
    if (op === "rule-profile-delete") {
      return ruleProfiles.delete(args?.id);
    }
    if (op === "pipeline-run") {
      const graph = await eda.projectGraph();
      let candidate = null;
      if (args?.transactionId) {
        const transaction = await mutations.get(args.transactionId);
        if (transaction) {
          candidate = {
            transactionId: transaction.id,
            state: transaction.state,
            semanticDiff: transaction.semanticDiff || null,
            completedOperations: transaction.completedOperations || 0,
            checkpointId: transaction.checkpoint?.id || "",
          };
        }
      }
      return pipeline.run(graph, {
        profileId: args?.profileId || "default",
        trigger: args?.trigger === "candidate" ? "candidate" : "manual",
        candidate,
      });
    }
    if (op === "pipeline-get") {
      return pipeline.get();
    }
    if (op === "review-item-list") {
      const projectUuid =
        args?.projectUuid || pipeline.get()?.project?.uuid || eda.current?.uuid || "";
      return reviewLedger.listItems(projectUuid);
    }
    if (op === "review-item-update") {
      return reviewLedger.updateItem(args || {});
    }
    if (op === "review-signoff-get") {
      const report = pipeline.get();
      return reviewLedger.getSignoff(
        args?.projectUuid || report?.project?.uuid || "",
        args?.pipelineId || report?.id || "",
      );
    }
    if (op === "review-signoff-update") {
      return reviewLedger.updateSignoff(args || {});
    }
    if (op === "release-build") {
      const key = metadataKey(conversations.current());
      const snapshot = requirements.get(key);
      const graph = await eda.projectGraph();
      const report = await pipeline.run(graph, {
        profileId: args?.profileId || "default",
        trigger: "release",
      });
      const items = await reviewLedger.listItems(report.project.uuid);
      const signoff = await reviewLedger.getSignoff(report.project.uuid, report.id);
      const auditEvents = await audit.list({ limit: 512 });
      if (metadataKey(conversations.current()) !== key || requirements.get(key).version !== snapshot.version)
        throw Error("工程或需求已变更，请重新生成交付包");
      return releases.build({
        requirements: snapshot,
        graph: pipeline.lastGraph,
        report,
        signoff,
        items,
        auditEvents,
        capturePreview: async () => {
          const captured = await eda.highQualityPreview("2d", {
            fresh: true,
            quality: "high",
            background: false,
          });
          return captured?.preview || null;
        },
      });
    }
    if (op === "release-list") {
      return releases.list();
    }
    if (op === "release-get") {
      return releases.get(args?.id);
    }
    if (op === "import-workspace-projects") {
      const result = importWorkspaceProjects(projectLibrary, args.projects || []);
      for(const entry of result.projects)if(args.projects?.some(p=>p.uuid===entry.edaProjectUuid))folders.ensure(entry);
      projectLibrary = result.projects;
      persistProjectLibrary();
      return { ...result.summary, library: libraryPayload() };
    }
    if (op === "import-local-projects") {
      let paths = [];
      if (args.mode === "folder") {
        const picked = await dialog.showOpenDialog({
          title: "选择包含嘉立创工程的文件夹",
          properties: ["openDirectory", "multiSelections"],
        });
        if (picked.canceled || !picked.filePaths.length) {
          return { cancelled: true, imported: 0, updated: 0, skipped: 0, library: libraryPayload() };
        }
        paths = scanLocalProjectPaths(picked.filePaths, 3);
      } else {
        const picked = await dialog.showOpenDialog({
          title: "导入本地嘉立创工程",
          properties: ["openFile", "multiSelections"],
          filters: [{ name: "嘉立创 EDA 工程", extensions: ["eprj2", "eprj"] }],
        });
        if (picked.canceled || !picked.filePaths.length) {
          return { cancelled: true, imported: 0, updated: 0, skipped: 0, library: libraryPayload() };
        }
        paths = picked.filePaths;
      }
      const sources=paths.map(path=>projectLibrary.find(p=>p.originalPath && normalizeProjectPath(p.originalPath)===normalizeProjectPath(path))?.localPath || path);
      const result = importLocalProjects(projectLibrary, sources);
      for(const entry of result.projects){
        if(sources.some(path=>normalizeProjectPath(path)===normalizeProjectPath(entry.localPath)))folders.ensure(entry,true);
      }
      projectLibrary = result.projects;
      persistProjectLibrary();
      return { ...result.summary, library: libraryPayload() };
    }
    if (op === "open-library-project") {
      return openLibraryEntry(args.id);
    }
    if (op === "batch-project-action") {
      const action = args.action;
      if (!["pin", "unpin", "remove"].includes(action)) throw Error("不支持的工程批量操作");
      const result = batchUpdateProjects(projectLibrary, { ids: args.ids, action });
      projectLibrary = result.projects;
      persistProjectLibrary();
      return { changed: result.changed, library: libraryPayload() };
    }
    if (op === "refresh-project-library") {
      await detect(false);
      return libraryPayload();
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
    if (op === "add-discovered-local-model") {
      const { scanLocalModels } = await import("./local-models.mjs");
      const found = (await scanLocalModels(entries)).find(row => row.base === args.base && row.model === args.model);
      if (!found) throw Error("未找到该本地模型，请重新扫描");
      const previous = entries.find(row => row.base.replace(/\/+$/, "") === found.base && row.model === found.model);
      if (previous?.enabled === false) throw Error("该模型已停用，请先在模型配置中启用");
      if (previous) return previous.id;
      const id = "mm-" + randomUUID();
      entries = [...entries, { ...found, key: "local", id, enabled: true }];
      persistState();
      catalog(home, entries, proxy);
      notifyRail();
      return id;
    }
    if (op === "scan-local-models") {
      const { scanLocalModels } = await import("./local-models.mjs");
      return scanLocalModels(entries);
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
    } finally {
      if (/^(?:open-library-project|open-eda-project|create-eda-project|open-project|create-project|select|refresh|review-run|pipeline-run|checkpoint-restore|mutation:apply|mutation:rollback|cross-domain-.*|save|remove|block-instantiate)$/.test(op)) notifyRail();
    }
  });
}

function localEndpoint(base) {
  try {
    return ["127.0.0.1", "localhost", "[::1]"].includes(new URL(base).hostname);
  } catch {
    return false;
  }
}
