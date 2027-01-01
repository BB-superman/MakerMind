// Usage: node quote.mjs 1 C2848306:1 C2838502:1
import {pathToFileURL} from 'node:url'
function quantity(value) {
  const number = Number(value)
  if (!Number.isSafeInteger(number) || number < 1) throw Error('数量须为正整数')
  return number
}
export async function quoteBom(batch,rows,expected=new Map()) {
  const units = quantity(batch)
  const bom = new Map()
  const alternatives = new Map()
  for (const row of rows) {
    const match = /^(C\d+):(\d+)(?:=(C\d+(?:,C\d+)*))?$/i.exec(row)
    if (!match) throw Error('请提供 C编号:单台用量')
    const code = match[1].toUpperCase()
    bom.set(code, quantity((bom.get(code) || 0) + quantity(match[2])))
    if (match[3]) {
      const candidates = alternatives.get(code) ?? new Set()
      for (const id of match[3].toUpperCase().split(',')) if (id!==code) candidates.add(id)
      alternatives.set(code,candidates)
    }
  }
  if (!bom.size) throw Error('请提供元器件清单')

  let blocked
  const pages = new Map()
  function page(url) {
    if (!pages.has(url)) pages.set(url,readPage(url))
    return pages.get(url)
  }
  async function readPage(url) {
    if (blocked) throw Error(blocked)
    const response = await fetch(url,{signal:AbortSignal.timeout(12000),redirect:'manual'})
    const location = response.headers.get('location')
    if (location && new URL(location,url).hostname==='passport.jlc.com')
      blocked = '立创商城要求登录，请提供商城配单报价'
    if ([403,429].includes(response.status)) blocked = '商城暂时限制查询，请稍后核价'
    if (blocked) throw Error(blocked)
    if (!response.ok) throw Error('商城响应 ' + response.status)
    const html = await response.text()
    const json = html.match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/)?.[1]
    if (!json) throw Error('商城未返回有效商品数据')
    return JSON.parse(json).props.pageProps
  }

  // Keep millionths of a yuan throughout. No checkout rounding is assumed.
  function yuan(amount) {
    return (amount / 1000000n) + '.' + String(amount % 1000000n).padStart(6,'0').replace(/0{1,4}$/,'')
  }
  async function quote(code, perUnit) {
    const source = 'https://so.szlcsc.com/global.html?k=' + code
    const row = {code,perUnit,source,need:quantity(perUnit*units)}
    try {
      const search = await page(source)
      const part = search.soData?.searchResult?.productRecordList?.find(r=>r.productVO?.productCode===code)?.productVO
      if (!part || !/^\d+$/.test(part.productId)) throw Error('缺少商城公开价格')
      row.url = 'https://item.szlcsc.com/' + part.productId + '.html'
      const detail = (await page(row.url)).webData?.productRecord
      if (!detail || ['productCode','productModel','encapsulationModel','productGradePlateName','theRatio','minBuyNumber']
        .some(key=>!part[key] || part[key]!==detail[key])) throw Error('商品信息不一致')
      const identity=expected.get(code)
      Object.assign(row,{model:part.productModel,brand:part.productGradePlateName,package:part.encapsulationModel})
      if(identity){
        const normalize=value=>String(value||'').trim().toUpperCase().replace(/\s/g,'')
        if(!identity.mpn || normalize(identity.mpn)!==normalize(row.model)) throw Error('型号不符或缺失')
        if(!identity.package || normalize(identity.package)!==normalize(row.package))throw Error('封装待核对')
        row.matched=true
      }
      const step = quantity(part.theRatio)
      const minimum = quantity(part.minBuyNumber)
      if (part.convesionRatio!==step || part.productUnit!=='个' || part.productUnsealVendition==='no')
        throw Error('包装或销售单位需手动确认')
      const need = quantity(perUnit * units)
      const packs = Math.max(minimum, Math.ceil(need / step))
      const buy = quantity(packs * step)
      const stock = Math.min(part.stockNumber,detail.stockNumber,part.validStockNumber * step)
      Object.assign(row,{model:part.productModel,brand:part.productGradePlateName,package:part.encapsulationModel,
        step,minimum:minimum*step,stock,need,buy,surplus:buy-need})
      if (!Number.isSafeInteger(stock) || stock<0) throw Error('库存信息不完整')
      if (stock<buy || (part.maxBuyNumber>0 && packs>part.maxBuyNumber)) {
        row.shortage = true
        throw Error(stock===0 ? '缺货' : '可购数量不足')
      }
      if(!part.isShowPrice)throw Error('缺少商城公开价格')
      const tier = part.productPriceList?.find(p=>p.startPurchasedNumber<=packs &&
        (p.endPurchasedNumber===-1 || packs<=p.endPurchasedNumber))
      if (!tier || tier.productPrice!==tier.thePrice || !(tier.productPrice>0) ||
          !/^\d+(\.\d{1,6})?$/.test(String(tier.productPrice))) throw Error('无可核实的适用阶梯价')
      const [whole,fraction=''] = String(tier.productPrice).split('.')
      const price = BigInt(whole + fraction.padEnd(6,'0'))
      const usage = price * BigInt(perUnit)
      const purchase = price * BigInt(buy)
      Object.assign(row,{tierFrom:tier.startPurchasedNumber*step,price:String(tier.productPrice),
        usage:yuan(usage),purchase:yuan(purchase)})
      return {row,usage,purchase}
    } catch (error) {
      const missing = error.name==='TimeoutError' ? '商城查询超时' :
        error.message==='fetch failed' ? '商城网络连接失败' : error.message
      return {row:{...row,missing}}
    }
  }
  const items = [...bom]
  async function quoteBatch(items) {
    const batchResults = []
    for (let i=0;i<items.length;) {
      const concurrency = i===0 ? 1 : 4
      const group = items.slice(i,i+concurrency)
      batchResults.push(...await Promise.all(group.map(([code,count])=>quote(code,count))))
      i+=group.length
    }
    return batchResults
  }
  const results = await quoteBatch(items)
  for (const {row} of results) {
    const candidates = alternatives.get(row.code)
    if (!row.shortage || !candidates || blocked) continue
    const quotes = await quoteBatch([...candidates].map(id=>[id,row.perUnit]))
    row.alternatives = quotes.map(item=>item.row)
  }
  const priced = results.filter(item=>!item.row.missing)
  const subtotal = key => priced.length ? yuan(priced.reduce((sum,item)=>sum+item[key],0n)) : null
  return {source:'立创商城公开阶梯价',currency:'CNY',tax:'未单独核实',
    checkedAt:new Date().toISOString(),units,blocked,coverage:priced.length+'/'+items.length,
    usageSubtotal:subtotal('usage'),purchaseSubtotal:subtotal('purchase'),parts:results.map(item=>item.row)}
}

if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href){
  console.log(JSON.stringify(await quoteBom(process.argv[2],process.argv.slice(3)),null,2))
}
