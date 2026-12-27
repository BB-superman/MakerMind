const $=id=>document.getElementById(id),types={
rc:['RC 低通滤波器','ANALOG / RC','计算一阶无源低通电路的理想截止频率。',['电阻 R · kΩ','电容 C · nF'],[10,10],'假设信号源内阻为零，输出无负载。未执行 SPICE 仿真。'],
fit:['板壳净高检查','MECHANICAL / FIT','核对板顶面到上盖内壁之间的可用高度。',['内部净高 mm','器件高度 mm','最小间隙 mm'],[9,8.4,1],'只检查竖直净高，未读取 STEP，也不判断横向干涉。'],
pin:['引脚映射复核','FIRMWARE / PINS','对照电路连接与固件配置中的同一信号。',['原理图引脚','程序引脚'],['PA3','PA4'],'仅核对引脚标识，忽略大小写。电平与复用功能需另行检查。']};
const items=Object.keys(types).map(kind=>({kind,title:types[kind][0],base:types[kind][4],values:[...types[kind][4]]}))
let cur=items[0],report=null,width=300
function check(k,v){
 if(!Array.isArray(v)||v.length!==types[k][4].length)throw Error('参数数量不正确')
 if(k==='pin'){if(!v.every(x=>typeof x==='string'&&/^[a-z0-9_.-]{1,24}$/i.test(x.trim())))throw Error('请输入有效的引脚标识')
 let ok=v[0].trim().toUpperCase()===v[1].trim().toUpperCase();return [ok?'一致':'不一致',ok?'两个引脚标识相同。':'检查网络对应关系，或修正程序配置。',ok]}
 if(v.some((x,j)=>!['number','string'].includes(typeof x)||!String(x).trim()||!Number.isFinite(+x)||+x<0||(+x===0&&!(k==='fit'&&j===2))))throw Error('请输入有效正数，最小间隙允许为零。')
 let [a,b,c]=v.map(Number)
 if(k==='rc'){let f=1e6/(2*Math.PI*a*b);if(!Number.isFinite(f)||f===0)throw Error('数值超出计算范围');return [(f<.01?f.toExponential(3):f.toFixed(2))+' Hz','f = 1 / (2πRC)',true]}
 let gap=+(a-b).toFixed(9);return [gap<0?'实体相交':gap<c?'间隙不足':'通过','实际间隙 '+gap+' mm'+(gap<c?'，还差 '+Number(c-gap).toFixed(3)+' mm。':'，满足要求。'),gap>=c]
}
function diagram(ok){
 let k=cur.kind,v=cur.values,color=ok?'#8adcc2':'#f2bb83',s
 if(k==='rc')s='<path d="M65 83H133V67H239V99H133V83M239 83H493M368 83V123M331 123H405M331 138H405M368 138V180M344 180H392M354 189H382M363 198H373"/><circle cx="368" cy="83" r="4" fill="currentColor"/><text x="24" y="89">IN</text><text x="500" y="89">OUT</text><text x="156" y="49">R1</text><text x="411" y="138">C1</text>'
 if(k==='fit'){let [a,b,c]=v.map(Number),m=140/Math.max(a,b+c),y=185-a*m,z=185-b*m;s='<path d="M70 185V'+y+'H465V185M82 185H454V200H82Z"/><rect x="150" width="150" y="'+z+'" height="'+b*m+'" fill="#444e5d"/><path d="M340 '+y+'V185M330 '+y+'h20M330 185h20"/><text x="355" y="143">'+a+' mm</text><text x="200" y="158">U1</text>'}
 if(k==='pin')s='<rect x="20" y="52" width="170" height="110" rx="6"/><rect x="370" y="52" width="170" height="110" rx="6"/><path d="M190 107H260M300 107H370"/><text x="269" y="114">'+(ok?'=':'≠')+'</text><text x="55" y="114">'+v[0].trim().slice(0,9)+'</text><text x="407" y="114">'+v[1].trim().slice(0,9)+'</text>'
 $('graphic').innerHTML='<svg viewBox="0 0 560 220" fill="none" style="color:'+color+'" stroke="currentColor" stroke-width="2"><style>text{font:18px Consolas;stroke:none;fill:#e1e6ed}</style>'+s+'</svg>'
}
function update(){
 let k=cur.kind,t=types[k];$('notice').textContent='';$('diff').textContent=t[3].map((x,i)=>x+'\n'+cur.base[i]+'  →  '+cur.values[i]).join('\n')
 try{let [a,b,ok]=check(k,cur.values);$('result').textContent=a;$('reason').textContent=b;$('result').style.color=ok?'#8adcc2':'#f2bb83';diagram(ok);report={format:'MakerMind/0.1',...cur,result:a,detail:b,pass:ok}}
 catch(e){report=null;$('graphic').textContent='等待有效输入';$('result').textContent='未验证';$('result').style.color='#e3b686';$('reason').textContent=e.message}
 $('save').disabled=!report
}
function tree(){ $('tree').replaceChildren();for(let item of items.filter(x=>x.title.toLowerCase().includes($('search').value.toLowerCase()))){let b=document.createElement('button');b.textContent=item.title;b.className=item===cur?'selected':'';b.onclick=()=>{cur=item;show()};$('tree').append(b)}}
function show(){tree();$('reset').disabled=$('add').disabled=cur.kind==='bom';if(cur.kind==='bom')return bomView();let [_,type,desc,fields,base,limit]=types[cur.kind];$('path').textContent='工程验证   /   '+cur.title;$('name').textContent=cur.title;$('type').textContent=type;$('descr').textContent=desc;$('limit').textContent=limit;$('inputs').replaceChildren()
 fields.forEach((f,i)=>{let l=document.createElement('label'),x=document.createElement('input');l.textContent=f;x.type=cur.kind==='pin'?'text':'number';x.step='any';x.value=cur.values[i];x.oninput=()=>{cur.values[i]=x.value;update()};l.append(x);$('inputs').append(l)});update()}
$('save').onclick=()=>{if(!report)return;let a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify(report,null,2)],{type:'application/json'}));a.download='MakerMind-'+cur.kind+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000)}
$('reset').onclick=()=>{cur.values=[...cur.base];show()}
$('add').onclick=()=>{cur={...cur,title:types[cur.kind][0]+' #'+(items.length+1),base:[...types[cur.kind][4]],values:[...types[cur.kind][4]]};items.push(cur);$('search').value='';show()}
$('open').onclick=()=>$('file').click()
$('file').onchange=async e=>{try{let f=e.target.files[0];if(!f)return;if(f.size>4000000)throw Error();let obj=f.name.toLowerCase().endsWith('.csv')?{format:'MakerMind/0.1',title:f.name,kind:'bom',csv:await f.text()}:JSON.parse(await f.text());let {kind,title,values,base,format,csv}=obj;
if(kind==='bom'&&format==='MakerMind/0.1'&&typeof csv==='string'&&typeof title==='string'){readBom(csv);cur={kind,title,csv};items.push(cur);$('search').value='';show();return}if(format!=='MakerMind/0.1'||!Object.hasOwn(types,kind)||typeof title!=='string'||title.length>100)throw Error();check(kind,values);check(kind,base);cur={kind,title,values,base};items.push(cur);$('search').value='';show();$('notice').textContent='已导入，已按输入重新计算。'}catch{$('notice').textContent='导入失败。请使用 4 MB 以内的验证 JSON 或含位号和数量列的 UTF-8 CSV。'}e.target.value=''}
$('search').oninput=tree
function resize(){$('details').style.width=clampRightSidebarPanelWidth(width,innerWidth,selectLeftColumnWidth(!$('projects').hidden,222))+'px'}
$('left').onclick=()=>{$('projects').hidden=!$('projects').hidden;resize()}
$('right').onclick=()=>{$('details').hidden=!$('details').hidden;resize()}
$('split').onpointerdown=e=>e.target.setPointerCapture(e.pointerId)
$('split').onpointermove=e=>{if(e.target.hasPointerCapture(e.pointerId)){width=innerWidth-e.clientX;resize()}}
$('info').onclick=()=>document.querySelector('dialog').showModal();$('close').onclick=()=>document.querySelector('dialog').close()
window.onresize=resize;resize();show()

function readBom(text){
 if(!text.trim()||text.includes('\uFFFD'))throw Error('请使用 UTF-8 CSV')
 let rows=[],row=[],v='',quoted=false
 const delim=text.split(/\r?\n/)[0].includes('\t')?'\t':','
 for(let i=0;i<=text.length;i++){
 let c=text[i]??'\n'
 if(c==='"'){if(quoted&&text[i+1]==='"'){v+='"';i++}else quoted=!quoted}
 else if(!quoted&&(c===delim||c==='\n')){row.push(v.trim());v='';if(c==='\n'){if(row.some(Boolean))rows.push(row);row=[]}}
 else if(c!=='\r')v+=c
 }
 if(quoted||rows.length<2||rows.length>10001)throw Error('CSV 必须包含表头和 1 至 10000 行数据，检查引号')
 let head=rows.shift().map(x=>x.toLowerCase().replace(/\s/g,'')),idx=names=>head.findIndex(x=>names.includes(x))
 let ref=idx(['位号','元件位号','designator','reference','references','ref','refdes','designators']),qty=idx(['数量','用量','quantity','qty'])
 if(ref<0||qty<0)throw Error('缺少位号或数量列')
 let errors=[],seen=new Map()
 rows.forEach((r,i)=>{
 let refs=(r[ref]||'').split(/[,，;；\s、]+/).filter(Boolean)
 if(r.length!==head.length)errors.push('第 '+(i+1)+' 项列数不符')
 if(!refs.length)errors.push('第 '+(i+1)+' 项缺少位号')
 if(!/^\d+$/.test(r[qty])||Number(r[qty])!==refs.length)errors.push('第 '+(i+1)+' 项数量与位号数不符')
 for(let x of refs){let key=x.toUpperCase();if(!/^[A-Z]+[0-9]+[A-Z]*$/.test(key))errors.push('需人工核对位号 '+key.slice(0,32))
 if(seen.has(key))errors.push(key.slice(0,32)+' 重复，见第 '+seen.get(key)+'、'+(i+1)+' 项');else seen.set(key,i+1)}
 })
 return {rows:rows.length,count:seen.size,errors}
}
function bomView(){
 let data=readBom(cur.csv)
 $('path').textContent='物料检查  /  CSV';$('type').textContent='BOM / LOCAL';$('name').textContent=cur.title
 $('descr').textContent='按行核对数量和位号，并在整份文件内检查重复项。'
 $('inputs').replaceChildren();$('graphic').textContent=data.errors.slice(0,20).join('\n')||'未检测到重复位号或数量差异。'
 $('result').textContent=data.errors.length+' 条提示';$('result').style.color=data.errors.length?'#f2bb83':'#8adcc2'
 $('reason').textContent=data.rows+' 个物料行，'+data.count+' 个不同位号'
 $('diff').textContent='只读检查，不改动源文件。最多展示前 20 条，完整结果见 JSON。'
 $('limit').textContent='不展开 R1-R5 范围。特殊位号需人工复核。报告包含原始 CSV 内容，仅供本地使用。'
 $('notice').textContent='';$('save').disabled=false;report={format:'MakerMind/0.1',kind:'bom',title:cur.title,csv:cur.csv,...data}
}
$('bom').onclick=()=>$('file').click()
