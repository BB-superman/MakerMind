import {readFileSync} from "node:fs";
import {join} from "node:path";

// The viewer runs from file:// without fetching a CDN or a local service.
function viewer(data,dimensions){
  const canvas=document.querySelector("canvas"),g=canvas.getContext("webgl",{antialias:true});
  if(!g){canvas.replaceWith("WebGL 不可用，请打开装配 STEP。");return}
  const program=g.createProgram();
  function shader(type,src){
    const s=g.createShader(type);
    g.shaderSource(s,src);g.compileShader(s);
    if(!g.getShaderParameter(s,g.COMPILE_STATUS))throw Error(g.getShaderInfoLog(s));
    g.attachShader(program,s);
  }
  shader(g.VERTEX_SHADER,`attribute vec3 p,n;
    uniform vec2 angle,scale;
    uniform float offset;
    varying float light;
    vec3 rotate(vec3 v){
      float c=cos(angle.x),s=sin(angle.x),a=cos(angle.y),b=sin(angle.y);
      float y=s*v.x+c*v.y;
      return vec3(c*v.x-s*v.y,b*y+a*v.z,a*y-b*v.z);
    }
    void main(){
      vec3 pos=rotate(p+vec3(0.,0.,offset));
      gl_Position=vec4(pos.xy*scale,pos.z/150.,1.);
      light=.62+.38*dot(rotate(n),normalize(vec3(-.4,.7,-.6)));
    }`);
  shader(g.FRAGMENT_SHADER,`precision mediump float;uniform vec3 color; varying float light;
    void main(){gl_FragColor=vec4(color*light,1.);}`);
  g.linkProgram(program);
  if(!g.getProgramParameter(program,g.LINK_STATUS))throw Error(g.getProgramInfoLog(program));
  g.useProgram(program);g.enable(g.DEPTH_TEST);g.clearColor(.94,.96,.96,1);
  const meshes=data.map(str=>{
    const bytes=Uint8Array.from(atob(str),c=>c.charCodeAt(0));
    const view=new DataView(bytes.buffer),count=view.getUint32(80,true),arr=new Float32Array(count*18);
    for(let i=0;i<count;i++){
      const at=84+i*50;
      for(let j=0;j<3;j++)for(let k=0;k<3;k++){
        arr[i*18+j*6+k]=view.getFloat32(at+12+j*12+k*4,true);
        arr[i*18+j*6+3+k]=view.getFloat32(at+k*4,true);
      }
    }
    return arr;
  });
  // Board envelope only. The CAD model does not include component bodies.
  const board=[];
  const [width,depth,thickness,z,top]=dimensions;
  const points=Array.from({length:8},(_,i)=>[(i&1?1:-1)*width/2,(i&2?1:-1)*depth/2,i&4?thickness:0]);
  for(const [a,b,c,d,...normal] of [[0,1,3,2,0,0,-1],[4,5,7,6,0,0,1],[0,1,5,4,0,-1,0],
    [2,3,7,6,0,1,0],[0,2,6,4,-1,0,0],[1,3,7,5,1,0,0]])
    for(const i of [a,b,c,a,c,d])board.push(...points[i],...normal);
  meshes.push(new Float32Array(board));
  const buffers=meshes.map(arr=>{
    const b=g.createBuffer();g.bindBuffer(g.ARRAY_BUFFER,b);g.bufferData(g.ARRAY_BUFFER,arr,g.STATIC_DRAW);return b;
  });
  const uniform=name=>g.getUniformLocation(program,name);
  let yaw=-.55,pitch=.74,start;
  const slider=document.querySelector("#spread");
  function draw(){
    const gap=Number(slider.value);
    canvas.width=Math.round(canvas.clientWidth*devicePixelRatio);
    canvas.height=Math.round(canvas.clientHeight*devicePixelRatio);
    g.viewport(0,0,canvas.width,canvas.height);
    g.clear(g.COLOR_BUFFER_BIT|g.DEPTH_BUFFER_BIT);
    const span=Math.min(canvas.width,canvas.height)/48;
    g.uniform2f(uniform("scale"),span/canvas.width,span/canvas.height);
    g.uniform2f(uniform("angle"),yaw,pitch);
    meshes.forEach((arr,i)=>{
      g.bindBuffer(g.ARRAY_BUFFER,buffers[i]);
      for(const [name,offset] of [["p",0],["n",12]]){
        const loc=g.getAttribLocation(program,name);
        g.enableVertexAttribArray(loc);g.vertexAttribPointer(loc,3,g.FLOAT,false,24,offset);
      }
      g.uniform1f(uniform("offset"),[-gap,top+gap,z][i]-top/2);
      g.uniform3fv(uniform("color"),[[.22,.36,.43],[.68,.8,.85],[.04,.56,.4]][i]);
      g.drawArrays(g.TRIANGLES,0,arr.length/6);
    });
  }
  canvas.onpointerdown=e=>{start=[e.clientX,e.clientY,yaw,pitch];canvas.setPointerCapture(e.pointerId)};
  canvas.onpointermove=e=>{if(start){yaw=start[2]+(e.clientX-start[0])*.012;pitch=start[3]+(e.clientY-start[1])*.012;draw()}};
  canvas.onlostpointercapture=()=>{start=null};
  slider.oninput=draw;
  window.addEventListener("resize",draw);draw();
}

const escape=s=>String(s).replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;");
export function productPage(root,v,report,rows){
  const job=JSON.parse(readFileSync(join(root,"cad-job.json"))).parameters;
  const meshes=["lower-shell","lid"].map(name=>{
    const bytes=readFileSync(join(root,"enclosure",name+".stl"));
    if(bytes.length!==84+50*bytes.readUInt32LE(80))throw Error("STL 数据不完整");
    return bytes.toString("base64");
  });
  const dims=[job.board.widthMm,job.board.depthMm,job.board.thicknessMm,job.baseThicknessMm+job.standoffHeightMm,job.innerHeightMm+job.baseThicknessMm];
  const labels={passed:"通过",failed:"失败",unverified:"未验证",warning:"警告"};
  const list=items=>items.map(s=>"<li>"+escape(s)+"</li>").join("");
  return `<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>MakerMind · 温湿度计 V${v.version}</title>
<style>
*{box-sizing:border-box}body{margin:auto;max-width:1100px;padding:32px 4%;font:15px/1.65 system-ui;color:#17353c;background:#f6f8f8}
header,nav{display:flex;flex-wrap:wrap;align-items:center;gap:12px}header{justify-content:space-between}strong{letter-spacing:.12em}
h1{font-size:clamp(26px,4vw,40px);margin:22px 0 4px}h2{font-size:18px;margin:0 0 12px}
section{background:white;padding:20px;border:1px solid #dfe8e9;border-radius:16px;margin:18px 0;overflow:auto}
canvas{width:100%;height:360px;cursor:grab;touch-action:none;border-radius:10px}input{vertical-align:middle;accent-color:#007868}
a{color:#006d66;text-decoration:underline;text-underline-offset:4px}em,.failed{color:#ae3520;font-style:normal;font-weight:650}
.passed{color:#00745a}.warning{color:#926106}.unverified,small{color:#5c6d74}table{border-collapse:collapse;width:100%}td,th{text-align:left;padding:9px;border-bottom:1px solid #e4ebed}
.grid{display:grid;grid-template-columns:3fr 2fr;gap:18px}ul{padding-left:20px}small{display:block} @media(max-width:740px){.grid{display:block}canvas{height:280px}}
</style><header><strong>MAKERMIND / V${v.version}</strong><em>开发副本 · 禁止生产发布</em></header>
<h1>桌面温湿度计</h1><p>ESP32-C3-MINI-1 · SHT30 · 外接 OLED · ${v.option.unitKey?"温标切换键":"无温标键"}</p>
<nav><a href="C3Climate.eprj3/">EDA 工程</a><a href="enclosure/enclosure.step">装配 STEP</a><a href="firmware/">固件</a><a href="BOM.csv">物料表</a><a href="version-audit.json">审计数据</a><a href="README.txt">使用说明</a></nav>
<div class="grid"><section><canvas aria-label="外壳与 PCB 外形三维模型"></canvas>
<label>装配 <input id="spread" type="range" min="0" max="20" value="12"> 分解</label>
<small>拖动旋转 · 实际外壳网格与绿色 PCB 外形，不含器件实体</small></section>
<section><h2>版本概览</h2><p>${dims[0]} × ${dims[1]} mm · 双层板</p><p>${escape(v.summary)}</p>
<h2>变更与锁定</h2><p>锁定 ${escape(v.locks.join("、")||"无")}</p><ul>${list([...v.diff,...v.conflicts])||"<li>初始开发版本</li>"}</ul></section></div>
<section><h2>检查记录 · ${report.counts.passed||0} / ${report.checks.length} 通过</h2><table>${report.checks.map(c=>`<tr><td class="${c.state}">${labels[c.state]}</td><td>${escape(c.tool)}</td><td>${escape(c.message)}<small>${escape(c.evidence.join(" · "))}</small></td></tr>`).join("")}</table></section>
<section><h2>物料 · 总价未知</h2><table>${rows.map((row,i)=>"<tr>"+row.map(value=>i?"<td>"+escape(value)+"</td>":"<th>"+escape(value)+"</th>").join("")+"</tr>").join("")}</table></section>
<script>(${viewer.toString()})(${JSON.stringify(meshes)},${JSON.stringify(dims)})</script></html>`;
}
