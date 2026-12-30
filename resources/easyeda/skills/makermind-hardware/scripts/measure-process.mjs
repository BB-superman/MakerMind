import {edgeGap} from './copper-review.mjs';

// Offline screen only. Distances in mm, rectangular board from (0,0), layers 1..rules.layers.
// Parts and pads are centred rectangles (angle in degrees CCW, default 0). A pad may
// specify shape:'circle' with equal dimensions. Vias are through, tracks round-ended.
// minAssembly is body-to-body spacing on a side; minEdge is copper-to-outline.
// Supplies are declared by the caller, never guessed by net names. Each entry
// {net,returnNet,currentA,maxDropV,maxLoopMm,maxLossW} represents a dedicated pair.
// Summing ALL branches at full current estimates length, DC drop and Joule loss;
// this is not a path solve, thermal simulation, field measurement or manufacturing release.
// Copper at 20 C, no contact resistance. No polygons, cutouts or blind vias.
const eps = 1e-9;
const positive = n => Number.isFinite(n) && n > 0;
const length = t => Math.hypot(t.x2-t.x1,t.y2-t.y1);
const validName = v => typeof v === 'string' && v.trim().length > 0;

function shape(item, kind) {
  let {x,y,width,height,angle=0} = item;
  let radius = 0, points;
  if (kind === 'tracks') {
    points = [[item.x1,item.y1],[item.x2,item.y2]];
    radius = width/2;
  } else if (kind === 'vias' || item.shape === 'circle') {
    points = [[x,y]];
    radius = (kind === 'vias' ? item.diameter : width)/2;
  } else {
    const radians = angle*Math.PI/180, c = Math.cos(radians), s = Math.sin(radians);
    points = [[-1,-1],[1,-1],[1,1],[-1,1]].map(([u,v]) =>
      [x+(u*width*c-v*height*s)/2, y+(u*width*s+v*height*c)/2]);
  }
  const edges = points.slice(0,points.length === 4 ? 4 : 1).map((a,i) =>
    ({a,b:points[(i+1)%points.length],width:radius*2}));
  const xs = points.map(p=>p[0]), ys = points.map(p=>p[1]);
  return {item,kind,edges,left:Math.min(...xs)-radius,right:Math.max(...xs)+radius,
    bottom:Math.min(...ys)-radius,top:Math.max(...ys)+radius};
}

// edgeGap is unit-independent when all input dimensions use the same units.
// A fully enclosed object has no edge crossings, so test containment separately.
function contains(rect,[x,y]) {
  return rect.edges.length === 4 && rect.edges.every(({a,b}) =>
    (b[0]-a[0])*(y-a[1]) >= (b[1]-a[1])*(x-a[0]));
}
function gap(a,b) {
  if (contains(a,b.edges[0].a) || contains(b,a.edges[0].a)) return 0;
  let distance = Infinity;
  for (const e of a.edges) for (const f of b.edges) distance = Math.min(distance,edgeGap(e,f));
  return Math.max(0,distance);
}

export function measureProcess(board={}, rules={}, stage) {
  const issues = [], measurements = {stage,minimum:{},nearPairMinimum:{},supplies:[],productionEligible:false};
  const metrics = {manufacturing:null,power:null};
  function report(source,code,severity,item,actual,required,reason,repair) {
    const {ref,net,layer,x,y,x1,y1} = item ?? {};
    issues.push({code,source,severity,ref:ref??null,net:net??null,layer:layer??null,
      at:[x??x1,y??y1].every(Number.isFinite) ? [x??x1,y??y1] : null,
      actual:actual??null,required:required??null,reason,repair});
  }
  const missing = (source,code,item,reason) =>
    report(source,code,'unknown',item,null,null,reason,'补充同版本输入后复核');
  const manufacturing = 'manufacturing', power = 'power';
  function minimum(key,value,item,reason) {
    // Pair distances are only sampled within the clearance search window.
    const bucket = ['minClearance','minAssembly'].includes(key) ? measurements.nearPairMinimum : measurements.minimum;
    bucket[key] = Math.min(value,bucket[key]??Infinity);
    if (positive(rules[key]) && value+eps < rules[key])
      report(manufacturing,key,'hard',item,value,rules[key],reason,'按原工艺限制调整尺寸或位置');
  }

  const copper = [], bodies = [], refs = new Set();
  const ready = stage !== 'placement';
  if (!['placement','prePour','postPour','final'].includes(stage))
    missing(manufacturing,'stage',null,'未指定有效阶段');
  if (!positive(board.width) || !positive(board.height))
    missing(manufacturing,'outline',null,'缺少矩形板框尺寸');
  if (!Number.isInteger(rules.layers) || rules.layers < 1)
    missing(manufacturing,'layers',null,'缺少层数');
  if (board.pours?.length || board.cutouts?.length || board.zones?.length)
    missing(manufacturing,'unsupportedGeometry',null,'未计算铺铜、区域或内铣槽');
  const limits = ['minEdge','minClearance','minAssembly'];
  if (ready || board.tracks?.length) limits.push('minWidth');
  if (board.vias?.length) limits.push('minAnnular','minDrill');
  for (const key of limits) if (!positive(rules[key]))
    missing(manufacturing,'rule.'+key,null,'缺少正值工艺下限 '+key);

  for (const kind of ['parts','pads','tracks','vias']) {
    const rows = board[kind];
    if (!Array.isArray(rows) || (!rows.length && (kind==='parts'||kind==='pads'||(kind==='tracks'&&ready)))) {
      missing(manufacturing,'missing.'+kind,null,'缺少 '+kind+' 几何清单');
      continue;
    }
    for (const obj of rows) {
      const via = kind==='vias', track = kind==='tracks', body = kind==='parts';
      const valid = obj && (body || validName(obj.net)) &&
        (via || (Number.isInteger(obj.layer) && obj.layer>=1 && obj.layer<=rules.layers)) &&
        (track ? [obj.x1,obj.y1,obj.x2,obj.y2].every(Number.isFinite) && positive(length(obj)) && positive(obj.width) :
          [obj.x,obj.y].every(Number.isFinite) && (via ?
            positive(obj.drill) && positive(obj.diameter) && obj.fromLayer==null && obj.toLayer==null :
            positive(obj.width) && positive(obj.height) && Number.isFinite(obj.angle??0) &&
            validName(obj.ref) && (body ? !refs.has(obj.ref) : refs.has(obj.ref)) &&
            (!obj.shape || obj.shape==='rect' || (!body && obj.shape==='circle' && obj.width===obj.height))));
      if (!valid) {
        missing(manufacturing,'geometry.'+kind,obj,'缺失、重复或不支持的几何及网络属性');
        continue;
      }
      const part = shape(obj,kind);
      if (body) {
        refs.add(obj.ref);
        bodies.push(part);
        continue;
      }
      copper.push(part);
      if (positive(board.width) && positive(board.height))
        minimum('minEdge',Math.min(part.left,part.bottom,board.width-part.right,board.height-part.top),obj,'铜到板边距离不足');
      if (track) minimum('minWidth',obj.width,obj,'线宽不足');
      if (via) {
        minimum('minDrill',obj.drill,obj,'过孔孔径不足');
        minimum('minAnnular',(obj.diameter-obj.drill)/2,obj,'过孔环宽不足');
      }
    }
  }

  const parent = new Map(copper.map(o=>[o,o]));
  function root(o) {
    while (o!==parent.get(o)) {
      parent.set(o,parent.get(parent.get(o)));
      o = parent.get(o);
    }
    return o;
  }
  function scan(rows,key) {
    const limit = positive(rules[key]) ? rules[key] : 0;
    rows.sort((a,b)=>a.left-b.left);
    for (let i=0;i<rows.length;i++) {
      const a = rows[i];
      for (let j=i+1;j<rows.length && rows[j].left<=a.right+limit+eps;j++) {
        const b = rows[j];
        if (a.kind!=='vias' && b.kind!=='vias' && a.item.layer!==b.item.layer) continue;
        if (b.bottom>a.top+limit+eps || b.top<a.bottom-limit-eps) continue;
        const distance = gap(a,b);
        if (key==='minAssembly') minimum(key,distance,a.item,'同面装配间距不足，对象 '+b.item.ref);
        else if (a.item.net!==b.item.net) minimum(key,distance,a.item,'异网铜间距不足，对象 '+b.item.net);
        else if (distance<=eps) parent.set(root(a),root(b));
      }
    }
  }
  scan(bodies,'minAssembly');
  scan(copper,'minClearance');
  const has = (source,severity) => issues.some(i=>i.source===source && i.severity===severity);
  if (!has(manufacturing,'unknown')) metrics.manufacturing = has(manufacturing,'hard') ? 0 : 100;

  const supplies = rules.supplies;
  if (!ready || has(manufacturing,'unknown') || issues.some(i=>i.code==='minClearance')) {
    missing(power,'supplyGeometry',null,'布线或工艺取证不完整，或存在异网间距问题');
  } else if (!Array.isArray(supplies) || !supplies.length ||
    !positive(rules.copperThicknessMm) || !positive(rules.maxCurrentDensityAmm2)) {
    missing(power,'supplyRules',null,'缺少供电清单、铜厚或电流密度限制');
  } else {
    const used = new Set();
    let worst = 1;
    for (const rail of supplies) {
      if (!rail || !validName(rail.net) || !validName(rail.returnNet) || rail.net===rail.returnNet ||
        used.has(rail.net) || used.has(rail.returnNet) ||
        ![rail.currentA,rail.maxDropV,rail.maxLoopMm,rail.maxLossW].every(positive)) {
        missing(power,'supplyInput',rail,'需独立供回电网络、负载电流和压降、回路长度、损耗上限');
        continue;
      }
      const nets = [rail.net,rail.returnNet];
      const branches = nets.map(net=>{
        used.add(net);
        return copper.filter(o=>o.item.net===net);
      });
      const terminals = branches.map(group=>new Set(group.filter(o=>o.kind==='pads').map(o=>o.item.ref)));
      if (branches.some(group=>!group.some(o=>o.kind==='tracks') || new Set(group.map(root)).size!==1) ||
        [...terminals[0]].filter(ref=>terminals[1].has(ref)).length<2) {
        missing(power,'supplyPath',rail,'供回电铜未分别连通，或缺少共同源端和负载端器件');
        continue;
      }
      const conductors = branches.flat().filter(o=>o.kind!=='pads');
      if (conductors.some(o=>o.kind==='vias') &&
        ![rules.boardThicknessMm,rules.platingMm].every(positive)) {
        missing(power,'viaBarrel',rail,'缺少板厚或孔壁镀铜厚度');
        continue;
      }
      let loopMm=0, resistanceOhm=0, currentDensityAmm2=0;
      for (const {kind,item} of conductors) {
        const via = kind==='vias';
        const mm = via ? rules.boardThicknessMm : length(item);
        const area = via ? Math.PI*rules.platingMm*(item.drill+rules.platingMm)
          : item.width*rules.copperThicknessMm;
        loopMm += mm;
        resistanceOhm += 1.724e-5*mm/area;
        currentDensityAmm2 = Math.max(currentDensityAmm2,rail.currentA/area);
      }
      const dropV = rail.currentA*resistanceOhm, lossW = dropV*rail.currentA;
      if (![loopMm,resistanceOhm,dropV,lossW,currentDensityAmm2].every(positive)) {
        missing(power,'supplyRange',rail,'物理量超出数值范围');
        continue;
      }
      measurements.supplies.push({net:rail.net,returnNet:rail.returnNet,estimate:true,
        currentA:rail.currentA,loopMm,resistanceOhm,dropV,lossW,currentDensityAmm2});
      for (const [code,value,limit,reason] of [
        ['loopMm',loopMm,rail.maxLoopMm,'供回电总铜长'],
        ['dropV',dropV,rail.maxDropV,'直流压降'],
        ['lossW',lossW,rail.maxLossW,'铜导体焦耳损耗'],
        ['currentDensityAmm2',currentDensityAmm2,rules.maxCurrentDensityAmm2,'最小截面电流密度']
      ]) {
        worst = Math.max(worst,value/limit);
        if (value > limit*(1+eps)) report(power,code,'quality',rail,value,limit,
          reason+'估算超限','结合分支电流复核回路、线宽及散热');
      }
    }
    // Worst normalized stress: adding easy rails cannot dilute a weak one.
    if (!has(power,'unknown')) metrics.power = 100/worst;
  }
  return {metrics,issues,measurements};
}

