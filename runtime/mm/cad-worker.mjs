import fs from "node:fs/promises";
import path from "node:path";
import init from "replicad-opencascadejs";
import {
  exportSTEP,
  importSTEP,
  makeBaseBox,
  makeCompound,
  makeCylinder,
  measureVolume,
  setOC,
} from "replicad";

function finiteNumber(value, name, min, max) {
  const number = Number(value);
  if (!Number.isFinite(number) || number < min || number > max) {
    throw Error(`${name} must be a finite number in ${min}..${max}`);
  }
  return number;
}

function normalizeJob(job) {
  if (!job || job.schemaVersion !== 1 || !job.outDir || !job.parameters) {
    throw Error("invalid CAD job");
  }
  const p = job.parameters;
  const data = {
    outDir: path.resolve(String(job.outDir)),
    outerWidthMm: finiteNumber(p.outerWidthMm, "outerWidthMm", 10, 1000),
    outerDepthMm: finiteNumber(p.outerDepthMm, "outerDepthMm", 10, 1000),
    wallMm: finiteNumber(p.wallMm, "wallMm", 0.8, 10),
    baseThicknessMm: finiteNumber(p.baseThicknessMm, "baseThicknessMm", 0.8, 12),
    lidThicknessMm: finiteNumber(p.lidThicknessMm, "lidThicknessMm", 0.8, 12),
    innerHeightMm: finiteNumber(p.innerHeightMm, "innerHeightMm", 2, 200),
    standoffHeightMm: finiteNumber(p.standoffHeightMm, "standoffHeightMm", 0, 30),
    standoffs: Array.isArray(p.standoffs) ? p.standoffs : [],
    cutouts: Array.isArray(p.cutouts) ? p.cutouts : [],
  };
  if(p.frontPort){
    const port=p.frontPort;
    data.frontPort={
      xMm:finiteNumber(port.xMm,"frontPort.xMm",-500,500),
      zMm:finiteNumber(port.zMm,"frontPort.zMm",0,200),
      widthMm:finiteNumber(port.widthMm,"frontPort.widthMm",1,100),
      heightMm:finiteNumber(port.heightMm,"frontPort.heightMm",1,100),
    };
    if(Math.abs(port.xMm)+port.widthMm/2>=data.outerWidthMm/2-data.wallMm||
      port.zMm-port.heightMm/2<=data.baseThicknessMm||
      port.zMm+port.heightMm/2>=data.baseThicknessMm+data.innerHeightMm)
      throw Error("front port exceeds usable wall");
  }
  if(p.board){
    data.board={
      widthMm:finiteNumber(p.board.widthMm,"board.widthMm",1,1000),
      depthMm:finiteNumber(p.board.depthMm,"board.depthMm",1,1000),
      thicknessMm:finiteNumber(p.board.thicknessMm,"board.thicknessMm",0.1,10)
    };
  }
  if (data.standoffs.length > 16) throw Error("too many standoffs");
  if (data.cutouts.length > 12) throw Error("too many cutouts");
  if (
    data.outerWidthMm <= data.wallMm * 2 + 1 ||
    data.outerDepthMm <= data.wallMm * 2 + 1
  ) {
    throw Error("outer dimensions leave no usable cavity");
  }
  data.standoffs = data.standoffs.map((item, index) => ({
    ref: String(item?.ref || `MH${index + 1}`).slice(0, 40),
    xMm: finiteNumber(item?.xMm, `standoffs[${index}].xMm`, -500, 500),
    yMm: finiteNumber(item?.yMm, `standoffs[${index}].yMm`, -500, 500),
    outerDiameterMm: finiteNumber(
      item?.outerDiameterMm,
      `standoffs[${index}].outerDiameterMm`,
      1.5,
      30,
    ),
    holeDiameterMm: item?.holeDiameterMm===0 ? 0 : finiteNumber(
      item?.holeDiameterMm,
      `standoffs[${index}].holeDiameterMm`,
      0.5,
      20,
    ),
  }));
  data.cutouts = data.cutouts.map((item, index) => ({
    id: String(item?.id || `cutout-${index + 1}`).slice(0, 40),
    targetRef: String(item?.targetRef || "").slice(0, 40),
    xMm: finiteNumber(item?.xMm, `cutouts[${index}].xMm`, -500, 500),
    yMm: finiteNumber(item?.yMm, `cutouts[${index}].yMm`, -500, 500),
    diameterMm: finiteNumber(
      item?.diameterMm,
      `cutouts[${index}].diameterMm`,
      0.8,
      40,
    ),
  }));
  for (const [index, item] of data.standoffs.entries()) {
    if (item.holeDiameterMm >= item.outerDiameterMm) {
      throw Error(`standoffs[${index}] hole must be smaller than boss`);
    }
  }
  return data;
}

async function writeBlob(file, blob) {
  await fs.writeFile(file, Buffer.from(await blob.arrayBuffer()));
}

async function run(job) {
  const data = normalizeJob(job);
  await fs.mkdir(data.outDir, { recursive: true });
  const oc = await init();
  setOC(oc);

  const halfW = data.outerWidthMm / 2;
  const halfD = data.outerDepthMm / 2;
  const lowerHeightMm = data.baseThicknessMm + data.innerHeightMm;

  let lower = makeBaseBox(data.outerWidthMm, data.outerDepthMm, lowerHeightMm);
  let cavity = makeBaseBox(
    data.outerWidthMm - data.wallMm * 2,
    data.outerDepthMm - data.wallMm * 2,
    data.innerHeightMm + 1,
  );
  cavity = cavity.translate(0, 0, data.baseThicknessMm);
  lower = lower.cut(cavity);

  for (const standoff of data.standoffs) {
    if (data.standoffHeightMm > 0) {
      const boss = makeCylinder(
        standoff.outerDiameterMm / 2,
        data.standoffHeightMm,
        [standoff.xMm, standoff.yMm, data.baseThicknessMm],
        [0, 0, 1],
      );
      lower = lower.fuse(boss);
    }
    if (standoff.holeDiameterMm===0) continue;
    const drill = makeCylinder(
      standoff.holeDiameterMm / 2,
      lowerHeightMm + 2,
      [standoff.xMm, standoff.yMm, -1],
      [0, 0, 1],
    );
    lower = lower.cut(drill);
  }

  const port=data.frontPort;
  const portTool=()=>makeBaseBox(port.widthMm,data.wallMm+2,port.heightMm)
    .translate(port.xMm,-halfD+data.wallMm/2,port.zMm-port.heightMm/2);
  if(port)lower=lower.cut(portTool());
  const board=data.board?makeBaseBox(data.board.widthMm,data.board.depthMm,data.board.thicknessMm)
    .translate(0,0,data.baseThicknessMm+data.standoffHeightMm):null;
  let lid = makeBaseBox(data.outerWidthMm, data.outerDepthMm, data.lidThicknessMm);
  for (const cutout of data.cutouts) {
    const radius = cutout.diameterMm / 2;
    const xMin = cutout.xMm - radius;
    const xMax = cutout.xMm + radius;
    const yMin = cutout.yMm - radius;
    const yMax = cutout.yMm + radius;
    if (
      xMin <= -halfW + data.wallMm ||
      xMax >= halfW - data.wallMm ||
      yMin <= -halfD + data.wallMm ||
      yMax >= halfD - data.wallMm
    ) {
      throw Error(`cutout ${cutout.id} is outside the lid wall`);
    }
    const cutter = makeCylinder(
      radius,
      data.lidThicknessMm + 2,
      [cutout.xMm, cutout.yMm, -1],
      [0, 0, 1],
    );
    lid = lid.cut(cutter);
  }

  const keys=job.parameters.keycaps??[];
  const caps=[];
  let guideVolume=0;
  for(const k of keys){
    const hole=data.cutouts.find(c=>c.id===k.ref);
    const post=(diameter,z,height)=>makeCylinder(diameter/2,height,[k.xMm,k.yMm,z],[0,0,1]);
    const guide=post(k.outerMm,-k.guideMm,k.guideMm)
      .cut(post(hole.diameterMm,-k.guideMm-1,k.guideMm+2));
    guideVolume+=Math.PI/4*(k.outerMm**2-hole.diameterMm**2)*k.guideMm;
    lid=lid.fuse(guide);
    const flangeBase=-k.guideMm-k.flangeMm;
    const shape=post(k.barrelMm,-k.guideMm,k.topMm+k.guideMm)
      .fuse(post(k.flangeDiameterMm,flangeBase,k.flangeMm))
      .fuse(post(k.tipMm,-k.reachMm,k.reachMm+flangeBase));
    caps.push({shape,name:"keycap-"+k.ref});
  }
  const lowerStep = exportSTEP([{ shape: lower, name: "lower-shell" }]);
  const lidStep = exportSTEP([{ shape: lid, name: "lid" }]);
  const assembly = exportSTEP([
    { shape: lower, name: "lower-shell" },
    ...(board?[{shape:board,name:"PCB envelope"}]:[]),
    { shape: lid.clone().translate(0, 0, lowerHeightMm), name: "lid" },
    ...caps.map(({shape,name})=>({name,shape:shape.clone().translate(0,0,lowerHeightMm)})),
  ]);
  const lowerStl = lower.blobSTL({
    binary: true,
    tolerance: 0.05,
    angularTolerance: 0.1,
  });
  const lidStl = lid.blobSTL({
    binary: true,
    tolerance: 0.05,
    angularTolerance: 0.1,
  });

  const files = {
    lowerStep: path.join(data.outDir, "lower-shell.step"),
    lidStep: path.join(data.outDir, "lid.step"),
    assemblyStep: path.join(data.outDir, "enclosure.step"),
    lowerStl: path.join(data.outDir, "lower-shell.stl"),
    lidStl: path.join(data.outDir, "lid.stl"),
  };
  await Promise.all([
    writeBlob(files.lowerStep, lowerStep),
    writeBlob(files.lidStep, lidStep),
    writeBlob(files.assemblyStep, assembly),
    writeBlob(files.lowerStl, lowerStl),
    writeBlob(files.lidStl, lidStl),
  ]);

  let reopenedCaps;
  if(caps.length){
    files.keycapsStep=path.join(data.outDir,"keycaps.step");
    files.keycapsStl=path.join(data.outDir,"keycaps.stl");
    await writeBlob(files.keycapsStep,exportSTEP(caps));
    await writeBlob(files.keycapsStl,makeCompound(caps.map(c=>c.shape.clone())).blobSTL({binary:true,tolerance:.05,angularTolerance:.1}));
    reopenedCaps=await importSTEP(new Blob([await fs.readFile(files.keycapsStep)],{type:"model/step"}));
  }
  const reopenedLid = await importSTEP(
    new Blob([await fs.readFile(files.lidStep)], { type: "model/step" }),
  );
  const reopenedLower = await importSTEP(
    new Blob([await fs.readFile(files.lowerStep)], { type: "model/step" }),
  );
  const lidBounds = reopenedLid.boundingBox;
  const lowerBounds = reopenedLower.boundingBox;
  const measuredLidVolume = measureVolume(reopenedLid);
  const expectedLidVolume =
    guideVolume+data.outerWidthMm * data.outerDepthMm * data.lidThicknessMm -
    data.cutouts.reduce(
      (sum, cutout) =>
        sum +
        Math.PI *
          (cutout.diameterMm / 2) ** 2 *
          data.lidThicknessMm,
      0,
    );
  const cylindrical = [];
  for (const face of reopenedLid.faces) {
    if (face.geomType !== "CYLINDRE") continue;
    const center = face.center;
    if (!Number.isFinite(center.x) || !Number.isFinite(center.y)) continue;
    cylindrical.push({ xMm: center.x, yMm: center.y });
  }
  const dedupedCylindrical = [];
  for (const point of cylindrical) {
    if (
      !dedupedCylindrical.some(
        (existing) =>
          Math.hypot(existing.xMm - point.xMm, existing.yMm - point.yMm) <
          0.05,
      )
    ) {
      dedupedCylindrical.push(point);
    }
  }
  const openings = data.cutouts.map((cutout) => {
    let nearest = null;
    for (const point of dedupedCylindrical) {
      const distanceMm = Math.hypot(
        point.xMm - cutout.xMm,
        point.yMm - cutout.yMm,
      );
      if (!nearest || distanceMm < nearest.distanceMm) {
        nearest = {
          xMm: point.xMm,
          yMm: point.yMm,
          distanceMm,
        };
      }
    }
    return {
      id: cutout.id,
      targetRef: cutout.targetRef,
      expected: {
        xMm: cutout.xMm,
        yMm: cutout.yMm,
        diameterMm: cutout.diameterMm,
      },
      measured: nearest,
      matched: Boolean(nearest && nearest.distanceMm <= 0.05),
    };
  });
  const volumeErrorMm3 = Math.abs(measuredLidVolume - expectedLidVolume);
  const volumeToleranceMm3 = Math.max(0.5, expectedLidVolume * 0.002);
  const checks={};
  if(reopenedCaps){
    const overlap=(a,b)=>Math.abs(measureVolume(a.clone().intersect(b.clone())));
    const surface=data.innerHeightMm-data.standoffHeightMm-data.board.thicknessMm;
    const items=keys.map(k=>{
      const tool=(d,z,h)=>makeCylinder(d/2,h,[k.xMm,k.yMm,z],[0,0,1]);
      const hole=data.cutouts.find(c=>c.id===k.ref);
      const cap=reopenedCaps.clone().intersect(tool(k.outerMm,-k.reachMm-1,k.reachMm+k.topMm+2));
      const pressed=cap.clone().translate(0,0,-k.strokeMm);
      const [[,,bottom],[,,top]]=cap.boundingBox.bounds;
      const tipGapMm=surface+bottom-k.maxHeightMm;
      const protrusionMm=top-data.lidThicknessMm-k.strokeMm;
      const neededMm=surface+bottom-k.minHeightMm+k.travelMm[1];
      const cylinder=cap.clone().intersect(tool(k.outerMm,-k.guideMm/2,k.guideMm/2));
      const radialMm=(hole.diameterMm-cylinder.boundingBox.width)/2;
      const gaugeMm3=overlap(reopenedLid,tool(hole.diameterMm-.02,-k.guideMm,k.guideMm+data.lidThicknessMm));
      const guideMm3=Math.max(overlap(cap,reopenedLid),overlap(pressed,reopenedLid));
      const retentionMm3=overlap(cap.clone().translate(0,0,.1),reopenedLid);
      const wallMm3=overlap(pressed.clone().translate(0,0,lowerHeightMm),reopenedLower);
      let nearbyMm3=0,aligned=false;
      for(const e of job.parameters.envelopes){
        const offset=Math.hypot(k.xMm-e.xMm,k.yMm-e.yMm);
        if(offset>(k.outerMm+Math.hypot(e.widthMm,e.depthMm))/2)continue;
        const body=makeBaseBox(e.widthMm,e.depthMm,e.heightMm).rotate(e.angle,[0,0,0],[0,0,1]).translate(e.xMm,e.yMm,-surface);
        if(e.ref===k.ref)aligned=offset<.01;
        // The stem intentionally enters its own actuator envelope at full travel.
        nearbyMm3+=overlap(e.ref===k.ref?cap:pressed,body);
      }
      const passed=aligned&&tipGapMm>0&&protrusionMm>0&&k.strokeMm>=neededMm-.001&&radialMm>.1&&
        gaugeMm3<.001&&guideMm3<.001&&wallMm3<.001&&nearbyMm3<.001&&retentionMm3>.001;
      return {ref:k.ref,tipGapMm,protrusionMm,strokeMm:k.strokeMm,radialMm,gaugeMm3,guideMm3,retentionMm3,wallMm3,nearbyMm3,aligned,passed};
    });
    const lidMm3=overlap(reopenedLid.clone().translate(0,0,lowerHeightMm),reopenedLower);
    checks.keycaps={items,lidMm3,passed:items.every(k=>k.passed)&&lidMm3<.001};
  }
  if(port){
    const blockedMm3=Math.abs(measureVolume(reopenedLower.clone().intersect(portTool())));
    const expectedRemovalMm3=port.widthMm*port.heightMm*data.wallMm;
    const expectedLowerMm3=data.outerWidthMm*data.outerDepthMm*lowerHeightMm-
      (data.outerWidthMm-2*data.wallMm)*(data.outerDepthMm-2*data.wallMm)*data.innerHeightMm+
      data.standoffs.reduce((v,s)=>v+Math.PI/4*(s.outerDiameterMm**2*data.standoffHeightMm-
        s.holeDiameterMm**2*(data.standoffHeightMm+data.baseThicknessMm)),0)-expectedRemovalMm3;
    const volumeErrorMm3=Math.abs(measureVolume(reopenedLower)-expectedLowerMm3);
    checks.frontPort={...port,blockedMm3,expectedRemovalMm3,volumeErrorMm3,passed:blockedMm3<0.001&&volumeErrorMm3<0.05};
  }
  if(board){
    const usb=job.parameters.usbAccess;
    if(usb){
      const {xMm,zMm,widthMm,heightMm,faceYMm,faceToleranceMm,axisAllowanceMm}=usb;
      // Sweep the moulding from outside to flush with the deepest socket face.
      // Keep plug engagement and mating force outside this geometric check.
      const endY=faceYMm+faceToleranceMm,startY=-halfD-1;
      const depth=endY-startY;
      const gauge=makeBaseBox(widthMm+2*axisAllowanceMm,depth,heightMm+2*axisAllowanceMm)
        .translate(xMm,(startY+endY)/2,zMm-heightMm/2-axisAllowanceMm);
      const intersect=shape=>Math.abs(measureVolume(gauge.clone().intersect(shape.clone())));
      const wallMm3=intersect(reopenedLower),pcbMm3=intersect(board);
      const lidMm3=intersect(reopenedLid.clone().translate(0,0,lowerHeightMm));
      const boardGapMm=Number((-data.board.depthMm/2-endY).toFixed(4));
      const nominalFaceOverhangMm=Number((-data.board.depthMm/2-faceYMm).toFixed(4));
      checks.usbAccess={cable:usb.cable,wallMm3,pcbMm3,lidMm3,boardGapMm,nominalFaceOverhangMm,
        edgeDistanceMm:usb.edgeDistanceMm,edgeErrorMm:usb.edgeErrorMm,
        passed:wallMm3<.001&&pcbMm3<.001&&lidMm3<.001&&boardGapMm>0&&Math.abs(usb.edgeErrorMm)<=.1};
    }
    const lowerMm3=Math.abs(measureVolume(reopenedLower.clone().intersect(board.clone())));
    const lidMm3=Math.abs(measureVolume(reopenedLid.clone().translate(0,0,lowerHeightMm).intersect(board.clone())));
    checks.boardEnvelope={lowerMm3,lidMm3,passed:lowerMm3<0.001&&lidMm3<0.001};
    if(job.parameters.envelopes?.length){
      const lidInPlace=reopenedLid.clone().translate(0,0,lowerHeightMm);
      const surface=data.baseThicknessMm+data.standoffHeightMm+data.board.thicknessMm;
      const items=job.parameters.envelopes.map(({ref,widthMm,depthMm,heightMm,angle,xMm,yMm})=>{
        const body=makeBaseBox(widthMm,depthMm,heightMm).rotate(angle,[0,0,0],[0,0,1]).translate(xMm,yMm,surface);
        const lowerMm3=Math.abs(measureVolume(reopenedLower.clone().intersect(body.clone())));
        const lidMm3=Math.abs(measureVolume(lidInPlace.clone().intersect(body.clone())));
        return {ref,lowerMm3,lidMm3,passed:lowerMm3<0.001&&lidMm3<0.001};
      });
      checks.componentEnvelopes={items,passed:items.every(c=>c.passed)};
    }
    if(job.parameters.pinTails?.length){
      const items=job.parameters.pinTails.map(({ref,pin,sideMm,belowBoardMm,angle,xMm,yMm})=>{
        const clearanceMm=data.standoffHeightMm-belowBoardMm;
        const body=makeBaseBox(sideMm,sideMm,belowBoardMm).rotate(angle,[0,0,0],[0,0,1])
          .translate(xMm,yMm,data.baseThicknessMm+clearanceMm);
        const lowerMm3=Math.abs(measureVolume(reopenedLower.clone().intersect(body)));
        return {ref,pin,clearanceMm:Number(clearanceMm.toFixed(4)),lowerMm3,passed:clearanceMm>0&&lowerMm3<.001};
      });
      checks.pinTails={items,passed:items.every(c=>c.passed)};
    }
  }
  const passed =
    Object.values(checks).every(c=>c.passed)&&
    Math.abs(lidBounds.width - data.outerWidthMm) <= 0.05 &&
    Math.abs(lidBounds.height - data.outerDepthMm) <= 0.05 &&
    Math.abs(lidBounds.depth - data.lidThicknessMm - Math.max(0,...keys.map(k=>k.guideMm))) <= 0.05 &&
    Math.abs(lowerBounds.width - data.outerWidthMm) <= 0.05 &&
    Math.abs(lowerBounds.height - data.outerDepthMm) <= 0.05 &&
    Math.abs(lowerBounds.depth - lowerHeightMm) <= 0.05 &&
    openings.every((item) => item.matched) &&
    dedupedCylindrical.length === data.cutouts.length &&
    volumeErrorMm3 <= volumeToleranceMm3;

  return {
    ok: true,
    engine: {
      name: "replicad-opencascadejs",
      wrapper: "replicad",
      wrapperVersion: "1.2.2",
      kernelVersion: "1.2.1",
      process: "external-node-worker",
    },
    files,
    dimensions: {
      outerWidthMm: data.outerWidthMm,
      outerDepthMm: data.outerDepthMm,
      lowerHeightMm,
      lidThicknessMm: data.lidThicknessMm,
      innerHeightMm: data.innerHeightMm,
      wallMm: data.wallMm,
    },
    readback: {
      ...checks,
      lid: {
        bounds: {
          widthMm: lidBounds.width,
          depthMm: lidBounds.height,
          heightMm: lidBounds.depth,
        },
        measuredVolumeMm3: measuredLidVolume,
        expectedVolumeMm3: expectedLidVolume,
        volumeErrorMm3,
        cylindricalFaces: dedupedCylindrical,
      },
      lower: {
        bounds: {
          widthMm: lowerBounds.width,
          depthMm: lowerBounds.height,
          heightMm: lowerBounds.depth,
        },
      },
    },
    openings,
    passed,
  };
}

const jobPath = process.argv[2];
let result;
try {
  if (!jobPath) throw Error("missing CAD job path");
  const job = JSON.parse(await fs.readFile(jobPath, "utf8"));
  result = await run(job);
  await fs.writeFile(
    path.join(path.resolve(job.outDir), "result.json"),
    JSON.stringify(result, null, 2),
    "utf8",
  );
} catch (error) {
  result = {
    ok: false,
    error: {
      code: "CAD_WORKER_FAILED",
      message: String(error?.message || error).slice(0, 500),
    },
  };
  try {
    if (jobPath) {
      const job = JSON.parse(await fs.readFile(jobPath, "utf8"));
      if (job?.outDir) {
        await fs.mkdir(path.resolve(job.outDir), { recursive: true });
        await fs.writeFile(
          path.join(path.resolve(job.outDir), "result.json"),
          JSON.stringify(result, null, 2),
          "utf8",
        );
      }
    }
  } catch {}
  console.error(result.error.message);
  process.exitCode = 1;
}
