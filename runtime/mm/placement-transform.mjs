// H4 geometry: absolute mm, +90 degrees rotates +X toward +Y on either side.
// Use exact quarter-turns to avoid numerical drift at tangent board edges.
function rotation(angle) {
  const a=angle%360
  if (a%90===0) {
    const i=(a/90+4)%4
    return [[1,0],[0,1],[-1,0],[0,-1]][i]
  }
  const radians=a*Math.PI/180
  return [Math.cos(radians),Math.sin(radians)]
}

function checkPose({x,y,angle=0}) {
  if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(angle))
    throw new RangeError('Expected finite absolute coordinates and angle')
}

// Always pass the original board for a new proposal. Return only this part and
// its pads, in original pin order. Layer changes would require a separate mirror.
export function transformPart(board,ref,x,y,angle) {
  const matches=board.parts.filter(p=>p.ref===ref)
  if (matches.length!==1) throw new RangeError('Expected one part for '+ref)
  const original=matches[0]
  checkPose(original)
  angle??=original.angle??0
  const part={...original,x,y,angle}
  checkPose(part)
  const delta=angle-(original.angle??0)
  const [c,s]=rotation(delta)
  const pads=[]
  for (const pad of board.pads??[]) {
    if (pad.ref!==ref) continue
    checkPose(pad)
    const dx=pad.x-original.x,dy=pad.y-original.y
    const direction=((pad.angle??0)+delta)%360
    pads.push({...pad,x:x+(dx*c-dy*s),y:y+(dx*s+dy*c),
      angle:direction<0?direction+360:direction||0})
  }
  return {part,pads}
}

// Pass the matching pad subset. Dimensions are local to each shape, whereas
// the angles are absolute. Noncircular pads reserve their enclosing rectangle.
export function placementBounds(part,pads=[]) {
  let left=Infinity,right=-Infinity,top=Infinity,bottom=-Infinity
  function include(item) {
    checkPose(item)
    const {x,y,width,height}=item
    if (!Number.isFinite(width) || width<=0 || !Number.isFinite(height) || height<=0)
      throw new RangeError('Expected positive body and pad dimensions')
    const [c,s]=item!==part && item.shape==='circle' && width===height
      ? [1,0] : rotation(item.angle??0)
    const halfW=(Math.abs(c)*width+Math.abs(s)*height)/2
    const halfH=(Math.abs(s)*width+Math.abs(c)*height)/2
    left=Math.min(left,x-halfW)
    right=Math.max(right,x+halfW)
    top=Math.min(top,y-halfH)
    bottom=Math.max(bottom,y+halfH)
  }
  include(part)
  for (const pad of pads) include(pad)
  return {left,right,top,bottom}
}
