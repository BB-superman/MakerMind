import {usePreferences} from '@/lib/mm-preferences'
import { useEffect, useRef, useState } from 'react'
import * as T from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'

export type Part = {name:string;positions:number[];indices:number[];color:number[]}
type Model = T.Mesh<T.BufferGeometry,T.MeshStandardMaterial>

export default function AssemblyViewer({parts}:{parts:Part[]}) {
  const {camera:view,zoom}=usePreferences()
  const host=useRef<HTMLDivElement>(null)
  const [selected,select]=useState(0)
  const [levels,setLevels]=useState<Record<number,number>>({})
  const [error,setError]=useState('')
  const controlsRef=useRef<OrbitControls|null>(null)
  const sceneRef=useRef<{models:Model[];draw:()=>void}|null>(null)
  useEffect(()=>{
    const div=host.current!
    let renderer:T.WebGLRenderer
    try{renderer=new T.WebGLRenderer({alpha:true,antialias:true})}
    catch{setError('当前显卡无法启动 WebGL 2，请检查图形加速设置。');return}
    const canvas=renderer.domElement
    renderer.setPixelRatio(Math.min(window.devicePixelRatio,2))
    div.append(canvas)
    const scene=new T.Scene()
    scene.add(new T.HemisphereLight(0xffffff,0xdadfe9,1.7))
    const sun=new T.DirectionalLight(0xfff8ea,2.1)
    sun.position.set(2,-3,5)
    scene.add(sun)
    const models=parts.map((part,i)=>{
      const geometry=new T.BufferGeometry()
      geometry.setAttribute('position',new T.Float32BufferAttribute(part.positions,3))
      geometry.setIndex(part.indices)
      geometry.computeVertexNormals()
      const [r,g,b]=part.color
      const material=new T.MeshStandardMaterial({color:new T.Color().setRGB(r,g,b,T.SRGBColorSpace),roughness:.62,side:T.DoubleSide})
      const mesh=new T.Mesh(geometry,material)
      mesh.userData.index=i
      scene.add(mesh)
      return mesh
    })
    const bounds=new T.Box3().setFromObject(scene)
    const center=bounds.getCenter(new T.Vector3())
    const radius=Math.max(bounds.getSize(new T.Vector3()).length()/2,.01)
    const camera=new T.OrthographicCamera(-radius,radius,radius,-radius,radius*.001,radius*20)
    camera.up.set(0,0,1)
    const eye=view==='top'?new T.Vector3(0,0,5):view==='front'?new T.Vector3(0,-5,0):new T.Vector3(2,-5,2)
    if(view==='top')camera.up.set(0,1,0)
    camera.position.copy(center).add(eye.multiplyScalar(radius))
    const controls=new OrbitControls(camera,canvas)
    controls.zoomSpeed=zoom
    controls.target.copy(center)
    controls.update()
    controls.saveState()
    controlsRef.current=controls
    const draw=()=>renderer.render(scene,camera)
    sceneRef.current={models,draw}
    controls.addEventListener('change',draw)
    const observer=new ResizeObserver(()=>{
      const w=div.clientWidth,h=div.clientHeight
      if(!w||!h)return
      const scale=radius/Math.min(w,h)
      camera.left=-w*scale
      camera.right=w*scale
      camera.top=h*scale
      camera.bottom=-h*scale
      camera.updateProjectionMatrix()
      renderer.setSize(w,h)
      draw()
    })
    observer.observe(div)
    let start=[0,0]
    canvas.onpointerdown=e=>{start=[e.clientX,e.clientY]}
    canvas.onclick=e=>{
      if(Math.hypot(e.clientX-start[0],e.clientY-start[1])>4)return
      const rect=canvas.getBoundingClientRect()
      const ray=new T.Raycaster()
      ray.setFromCamera(new T.Vector2((e.clientX-rect.left)/rect.width*2-1,1-(e.clientY-rect.top)/rect.height*2),camera)
      const hit=ray.intersectObjects(models.filter(m=>m.visible)).find(h=>(h.object as Model).material.opacity>.25)
      if(hit)select(hit.object.userData.index)
    }
    return ()=>{
      observer.disconnect()
      controls.dispose()
      models.forEach(m=>{m.geometry.dispose();m.material.dispose()})
      renderer.dispose()
      canvas.remove()
      sceneRef.current=null
      controlsRef.current=null
    }
  },[parts,view,zoom])
  useEffect(()=>{
    sceneRef.current?.models.forEach((mesh,i)=>{
      const material=mesh.material
      material.opacity=1-(levels[i]??0)/100
      mesh.visible=material.opacity>0
      material.transparent=material.opacity<1
      material.depthWrite=!material.transparent
      material.emissive.set(i===selected?0x13344b:0)
      material.needsUpdate=true
    })
    sceneRef.current?.draw()
  },[levels,selected,parts,view,zoom])
  const value=levels[selected]??0
  return <div className="flex min-h-0 flex-1 flex-col">
    <div className="flex flex-wrap items-center gap-3 border-b px-3 py-2 text-xs">
      <select aria-label="装配零件" className="max-w-52 rounded border bg-background p-1" value={selected}
        onChange={e=>select(Number(e.target.value))}>
        {parts.map((p,i)=><option key={i} value={i}>{i+1} · {p.name}</option>)}
      </select>
      <label className="flex items-center gap-2">透明度
        <input className="w-24 accent-primary" type="range" min="0" max="100" value={value}
          onChange={e=>setLevels({...levels,[selected]:Number(e.target.value)})}/>
        <span className="w-8 tabular-nums">{value}%</span>
      </label>
      <button onClick={()=>{setLevels({});controlsRef.current?.reset()}}>复位</button>
    </div>
    {error && <p className="p-3 text-destructive">{error}</p>}
    <div ref={host} className="relative min-h-0 flex-1 overflow-hidden bg-muted/40"/>
    <div className="px-3 py-2 text-xs text-muted-foreground">{parts.length} 个零件 · 点击选中 · 拖动旋转 · 滚轮缩放 · 右键平移</div>
  </div>
}
