const fs = require('node:fs')
const path = require('node:path')
const root = process.argv[2]
const {evaluateJlcSurrogate} = require(path.join(root,'rbf.cjs'))
require(path.join(root,'eext-design-rule-generator-HEAD/iframe/jlc-models.js'))
const type = 'DiffEdgeCoupledCoatedMicrostrip1B'
const model = globalThis.__ADR_JLC_MODELS__[type]
const rows = JSON.parse(fs.readFileSync(0,'utf8'))
for (const row of rows) {
  const geometry = {H1:row.height,Er1:row.er,W1:row.width,W2:row.width-.7,
    S1:row.gap,T1:row.copper/25.4,C1:1.2,C2:.6,C3:1.2,CEr:3.8}
  const outOfRange = model.f.filter((name,i)=>{
    const values = model.c.map(center=>Math.exp((center[i]*model.q[i]+model.h[i])*model.s[i]))
    return geometry[name]<Math.min(...values)-.001 || geometry[name]>Math.max(...values)+.001
  })
  row.extrapolation = outOfRange
  row.ohms = evaluateJlcSurrogate(type,geometry,model)
}
console.log(JSON.stringify(rows))
