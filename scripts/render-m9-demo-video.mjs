import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { chromium } from "../desktop/node_modules/playwright/index.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "..");
const outputFlag = process.argv.indexOf("--output");
const outputVideo =
  outputFlag >= 0 && process.argv[outputFlag + 1]
    ? path.resolve(process.argv[outputFlag + 1])
    : path.join(root, "docs", "media", "makermind-m9-demo.webm");
const outputPoster = outputVideo.replace(/\.webm$/i, "-poster.png");
const work = fs.mkdtempSync(path.join(os.tmpdir(), "makermind-m9-video-"));
const htmlPath = path.join(work, "demo.html");
const videoDir = path.join(work, "video");
fs.mkdirSync(videoDir, { recursive: true });
fs.mkdirSync(path.dirname(outputVideo), { recursive: true });

const logo = pathToFileURL(path.join(root, "docs", "assets", "MakerMind-logo.png")).href;
const workspace = pathToFileURL(path.join(root, "docs", "assets", "workspace.png")).href;

const html = `<!doctype html>
<html lang="zh-CN">
<meta charset="utf-8" />
<style>
  * { box-sizing: border-box; }
  html, body { margin: 0; width: 1280px; height: 720px; overflow: hidden; }
  body {
    font-family: "Microsoft YaHei UI", "Segoe UI", sans-serif;
    color: #e9edf2;
    background: radial-gradient(circle at 82% 16%, #183147 0, #0c141d 34%, #080b0f 72%);
  }
  .frame { position: absolute; inset: 0; padding: 54px 64px 48px; }
  .top { display: flex; align-items: center; gap: 18px; }
  .top img { width: 58px; height: 58px; border-radius: 14px; box-shadow: 0 8px 28px #0008; }
  .brand { font-size: 24px; font-weight: 700; letter-spacing: .3px; }
  .sub { color: #8fa3b8; font-size: 14px; margin-top: 3px; }
  .scene {
    position: absolute; inset: 130px 64px 78px;
    opacity: 0; transform: translateY(16px) scale(.992);
    transition: opacity .65s ease, transform .65s ease;
  }
  .scene.active { opacity: 1; transform: none; }
  h1 { font-size: 54px; line-height: 1.16; margin: 26px 0 18px; font-weight: 760; }
  h2 { font-size: 38px; margin: 0 0 24px; font-weight: 720; }
  .muted { color: #90a4b8; }
  .accent { color: #5dd4ff; }
  .good { color: #71d7a1; }
  .warn { color: #f0ba68; }
  .grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 18px; margin-top: 28px; }
  .card {
    background: linear-gradient(145deg, #111c27ee, #0c131bee);
    border: 1px solid #243647; border-radius: 18px; padding: 22px;
    box-shadow: 0 16px 38px #0005;
  }
  .card h3 { margin: 0 0 10px; font-size: 21px; }
  .big { font-size: 42px; font-weight: 760; margin: 10px 0 4px; }
  .row { display: flex; gap: 20px; align-items: stretch; margin-top: 20px; }
  .row .card { flex: 1; }
  .wide { flex: 1.45 !important; }
  .shot {
    width: 100%; height: 338px; object-fit: cover; border-radius: 16px;
    border: 1px solid #2a3b4d; box-shadow: 0 18px 42px #0008;
  }
  .stats { display: grid; grid-template-columns: repeat(4, 1fr); gap: 14px; margin-top: 22px; }
  .stat { background: #101b25dd; border: 1px solid #26394a; border-radius: 14px; padding: 16px; }
  .stat .n { font-size: 29px; font-weight: 760; }
  .stat .l { font-size: 13px; color: #90a4b8; margin-top: 4px; }
  .pill { display: inline-block; padding: 6px 12px; border-radius: 999px; font-size: 14px; margin: 4px 6px 0 0; background: #162534; border: 1px solid #2b4257; }
  .steps { display: flex; gap: 12px; margin-top: 26px; }
  .step { flex: 1; background: #101a24; border: 1px solid #243647; border-radius: 15px; padding: 18px; }
  .step b { display: block; font-size: 18px; margin-bottom: 8px; color: #dce8f4; }
  .step span { color: #91a5b8; font-size: 14px; line-height: 1.55; }
  .foot { position: absolute; left: 64px; right: 64px; bottom: 24px; display: flex; justify-content: space-between; color: #71869a; font-size: 12px; }
  .timeline { position: absolute; left: 64px; right: 64px; bottom: 48px; height: 3px; background: #182633; border-radius: 4px; overflow: hidden; }
  .timeline i { display: block; height: 100%; width: 0; background: linear-gradient(90deg, #4fb4de, #77e1c0); animation: grow 24s linear forwards; }
  @keyframes grow { to { width: 100%; } }
</style>
<div class="frame">
  <div class="top">
    <img src="${logo}" />
    <div><div class="brand">MakerMind</div><div class="sub">V0.3-M9 · 开源复用优先的电子 / 结构 / 固件协同闭环</div></div>
  </div>

  <section class="scene active" id="s1">
    <h1>从真实工程出发，<br/><span class="accent">让每个结论都能回读。</span></h1>
    <div class="muted">三套可复现案例 · 官方嘉立创 EDA 4.1.140 实机读回 · 原工程 SHA-256 保持不变</div>
    <div class="grid">
      <div class="card"><h3>无主控分压器</h3><div class="big">4 器件</div><div class="muted">J1 / R1 / R2 / J2<br/>10k + 20k · V_SENSE</div></div>
      <div class="card"><h3>官方 rc-lowpass</h3><div class="big">MIT recipe</div><div class="muted">easyeda-eprj3-skill 2.2.13<br/>r=1k · c=100nF</div></div>
      <div class="card"><h3>温湿度计跨专业</h3><div class="big">8 器件</div><div class="muted">ESP32 / SHT30 / SW1<br/>2 × M3 固定柱</div></div>
    </div>
  </section>

  <section class="scene" id="s2">
    <h2>真实嘉立创 EDA 读回</h2>
    <div class="row">
      <div class="card wide"><img class="shot" src="${workspace}" /></div>
      <div class="card">
        <div class="pill">JLCEDA Pro 4.1.140</div>
        <div class="pill good">原工程未修改</div>
        <div class="big">3 / 3</div>
        <div class="muted">案例真实打开并读回 PCB 板框、器件坐标与网络</div>
        <div style="margin-top:28px" class="muted">分压器板框 2400×1600 mil<br/>RC 滤波板框 2400×1600 mil<br/>温湿度计板框 3200×2400 mil</div>
      </div>
    </div>
  </section>

  <section class="scene" id="s3">
    <h2>电路与跨专业验证</h2>
    <div class="grid">
      <div class="card"><h3>分压器 DC</h3><div class="big good">6.666667 V</div><div class="muted">手算 6.666666666 V<br/>ngspice-47 · passed</div></div>
      <div class="card"><h3>RC 低通 AC</h3><div class="big good">0.7071068</div><div class="muted">相位 −45° · 手算一致<br/>1 / √(1 + (2πfRC)²)</div></div>
      <div class="card"><h3>外壳 STEP 回读</h3><div class="big good">89.28×68.96</div><div class="muted">mm · 开孔中心误差 7.1e−15 mm<br/>盖板 2.4mm · 下壳 12.6mm</div></div>
    </div>
    <div class="stats">
      <div class="stat"><div class="n">5</div><div class="l">STEP / STL 产物</div></div>
      <div class="stat"><div class="n">11.965 s</div><div class="l">PlatformIO 真实编译</div></div>
      <div class="stat"><div class="n">281232 B</div><div class="l">firmware.bin</div></div>
      <div class="stat"><div class="n">not-run</div><div class="l">烧录与上板运行</div></div>
    </div>
  </section>

  <section class="scene" id="s4">
    <h2>冲突可定位，修复可重验，失败可回滚</h2>
    <div class="steps">
      <div class="step"><b>1 · 干涉定位</b><span>SW1 开孔与 MH2 固定柱干涉<br/><strong class="warn">3.950 mm</strong>，报告 failed</span></div>
      <div class="step"><b>2 · 修复候选</b><span>SW1 移至 (2788.253, 489.638) mil<br/>新候选重新生成 STEP 并回读<br/><strong class="good">passed</strong></span></div>
      <div class="step"><b>3 · 锁定拒绝</b><span>修改锁定 U1.x<br/><strong>LOCK_VIOLATION</strong>，不修改锁定项</span></div>
      <div class="step"><b>4 · 回滚</b><span>恢复 v01-climate-baseline<br/>原工程指纹前后一致</span></div>
    </div>
    <div class="card" style="margin-top:24px"><span class="muted">原工程聚合 SHA-256：</span><span class="accent">775539d7…500f49</span></div>
  </section>

  <section class="scene" id="s5">
    <h2>交付可复现，边界不说谎</h2>
    <div class="stats">
      <div class="stat"><div class="n">76 / 76</div><div class="l">运行时测试</div></div>
      <div class="stat"><div class="n">13 / 13</div><div class="l">桌面定向测试</div></div>
      <div class="stat"><div class="n">20,784</div><div class="l">文件类型检查无错误</div></div>
      <div class="stat"><div class="n">385 MB</div><div class="l">最新 Windows ZIP</div></div>
    </div>
    <div class="row">
      <div class="card good"><h3>已形成闭环</h3><div class="muted">真实工程读回 · 三案例复现 · 受控变更与回滚<br/>电路仿真 · STEP/STL 回读 · 固件编译</div></div>
      <div class="card warn"><h3>明确未验证</h3><div class="muted">固件未烧录 / 未上板运行 · SHT30 未实采样<br/>官方制造文件导出未实机验收 · 生产导出保持关闭</div></div>
    </div>
    <div class="muted" style="margin-top:20px;font-size:13px">本视频由真实验收数据与产品界面参考图自动渲染，属于证据演示，不是实机交互录屏。</div>
  </section>

  <div class="timeline"><i></i></div>
  <div class="foot"><span>MakerMind · 开源复用优先</span><span id="case">01 / 05</span></div>
</div>
<script>
  const scenes = [...document.querySelectorAll('.scene')];
  let index = 0;
  const setScene = (next) => {
    scenes[index].classList.remove('active');
    index = next;
    scenes[index].classList.add('active');
    document.getElementById('case').textContent = String(index + 1).padStart(2, '0') + ' / 05';
  };
  for (let i = 1; i < scenes.length; i += 1) setTimeout(() => setScene(i), i * 4800);
</script>
</html>`;
fs.writeFileSync(htmlPath, html, "utf8");

const browser = await chromium.launch({
  channel: "chrome",
  headless: true,
  args: ["--force-color-profile=srgb", "--hide-scrollbars"],
});
try {
  const context = await browser.newContext({
    viewport: { width: 1280, height: 720 },
    recordVideo: { dir: videoDir, size: { width: 1280, height: 720 } },
  });
  const page = await context.newPage();
  await page.goto(pathToFileURL(htmlPath).href, { waitUntil: "load" });
  await page.waitForTimeout(24700);
  await page.screenshot({ path: outputPoster, type: "png" });
  const video = page.video();
  await context.close();
  const recorded = await video.path();
  fs.copyFileSync(recorded, outputVideo);
  console.log(
    JSON.stringify({
      video: outputVideo,
      videoBytes: fs.statSync(outputVideo).size,
      poster: outputPoster,
      posterBytes: fs.statSync(outputPoster).size,
    }),
  );
} finally {
  await browser.close();
  fs.rmSync(work, { recursive: true, force: true });
}
