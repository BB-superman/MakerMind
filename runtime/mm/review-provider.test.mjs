import {test} from 'node:test'
import assert from 'node:assert/strict'
import {requestEngineeringReview as review} from './review-provider.mjs'

const cfg={name:'gpt_pro',model:'gpt-6.3-astra',base:'https://provider.invalid/v1/',key:'test-only'}
const png='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII='
const input={system:'仅复核电气关系',text:'网表与坐标',images:[png,png]}
const result={model:cfg.model,choices:[{finish_reason:'stop',message:{content:'需复核'}}]}
test('isolated multimodal review uses configured chat endpoint and reports actual usage',async t=>{
  const usage={prompt_tokens:42,completion_tokens:5}
  const signal=new AbortController().signal
  const send=t.mock.method(globalThis,'fetch',async(url,opt)=>{
    assert.equal(url,'https://provider.invalid/v1/chat/completions')
    assert.equal(opt.signal,signal)
    assert.equal(opt.redirect,'error')
    assert.equal(opt.headers.Authorization,'Bearer test-only')
    assert.deepEqual(JSON.parse(opt.body),{model:cfg.model,stream:false,messages:[
      {role:'system',content:input.system},
      {role:'user',content:[{type:'text',text:input.text},...input.images.map(url=>({type:'image_url',image_url:{url}}))]}
    ]})
    return Response.json({...result,usage})
  })
  assert.deepEqual(await review(cfg,{...input,signal}),{model:cfg.model,text:'需复核',usage})
  assert.equal(send.mock.callCount(),1)
})
test('text-only review keeps missing usage unknown',async t=>{
  t.mock.method(globalThis,'fetch',async(_,opt)=>{
    assert.equal(JSON.parse(opt.body).messages[1].content,input.text)
    return Response.json(result)
  })
  assert.equal((await review(cfg,{...input,images:[]})).usage,null)
})
test('wrong profile, loopback, disabled config, missing credentials and remote images never send',async t=>{
  const send=t.mock.method(globalThis,'fetch',async()=>assert.fail('unexpected request'))
  for(const override of [{name:'other'},{model:'other'},{enabled:false},{key:''},{base:'http://provider.invalid'},
    {base:'https://localhost:8080'},{base:'https://127.0.0.2'},{base:'https://[::1]'}])
    await assert.rejects(review({...cfg,...override},input),/gpt_pro/)
  await assert.rejects(review(cfg,{...input,images:['https://image.invalid']}),/PNG/)
  await assert.rejects(review(cfg,{...input,signal:AbortSignal.abort()}),{name:'AbortError'})
  assert.equal(send.mock.callCount(),0)
})
test('no retry or alternate model after rejection or truncation',async t=>{
  const responses=[new Response('mock error',{status:429}),Response.json({...result,model:'different'}),
    Response.json({...result,choices:[{...result.choices[0],finish_reason:'length'}]}),Response.json({...result,choices:[]})]
  const send=t.mock.method(globalThis,'fetch',async()=>responses.shift())
  for(const message of [/限流/,/指定模型/,/完整文本/,/完整文本/])await assert.rejects(review(cfg,input),message)
  assert.equal(send.mock.callCount(),4)
})
