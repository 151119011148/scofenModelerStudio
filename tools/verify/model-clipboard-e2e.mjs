/** Copy/paste browser regression. Writes only to a newly created test project. */
import { writeFileSync, mkdirSync } from 'node:fs'

const APP_URL = process.env.APP_URL ?? 'http://127.0.0.1:18080/'
const PORT = Number(process.env.CDP_PORT ?? 9461)
const PASSWORD = process.env.SCOFEN_PASSWORD ?? ''
const SHOTS = '/tmp/scofen-visual-shots'

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
let passed = 0
let failed = 0
function check(label, cond, extra = '') {
  if (cond) { passed++; console.log(`    PASS — ${label}`) }
  else { failed++; console.log(`    FAIL — ${label}${extra ? ' :: ' + extra : ''}`) }
  return cond
}

async function connect() {
  const res = await fetch(`http://127.0.0.1:${PORT}/json/version`)
  const info = await res.json()
  const ws = new WebSocket(info.webSocketDebuggerUrl)
  await new Promise((resolve, reject) => {
    ws.onopen = resolve
    ws.onerror = (e) => reject(new Error('ws error: ' + e.message))
  })
  let seq = 0
  const pending = new Map()
  const events = []
  ws.onmessage = (ev) => {
    const msg = JSON.parse(ev.data)
    if (msg.id && pending.has(msg.id)) {
      const { resolve, reject } = pending.get(msg.id)
      pending.delete(msg.id)
      if (msg.error) reject(new Error(msg.error.message))
      else resolve(msg.result)
    } else if (msg.method === 'Runtime.consoleAPICalled' && msg.params?.type === 'error') {
      events.push('console.error: ' + (msg.params.args?.[0]?.value ?? ''))
    } else if (msg.method === 'Runtime.exceptionThrown') {
      events.push('exception: ' + (msg.params?.exceptionDetails?.text ?? ''))
    } else if (msg.method === 'Network.loadingFailed') {
      events.push('loadingFailed: ' + (msg.params?.errorText ?? ''))
    }
  }
  const send = (method, params = {}, sessionId) =>
    new Promise((resolve, reject) => {
      const id = ++seq
      pending.set(id, { resolve, reject })
      ws.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }))
      setTimeout(() => { if (pending.has(id)) { pending.delete(id); reject(new Error('CDP timeout: ' + method)) } }, 30000)
    })
  const { targetId } = await send('Target.createTarget', { url: 'about:blank' })
  const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true })
  const call = (method, params = {}) => send(method, params, sessionId)
  await call('Page.enable'); await call('Runtime.enable'); await call('DOM.enable'); await call('Network.enable')
  const evaluate = async (expression, awaitPromise = false) => {
    const r = await call('Runtime.evaluate', { expression, awaitPromise, returnByValue: true, userGesture: true })
    if (r.exceptionDetails) throw new Error('页面异常: ' + JSON.stringify(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text))
    return r.result.value
  }
  const goto = async (url) => { await call('Page.navigate', { url }); await sleep(1800) }
  const screenshot = async (name) => {
    mkdirSync(SHOTS, { recursive: true })
    const { data } = await call('Page.captureScreenshot', { format: 'png' })
    const path = `${SHOTS}/${name}.png`
    writeFileSync(path, Buffer.from(data, 'base64'))
    return path
  }
  return { call, evaluate, goto, screenshot, events, close: () => ws.close() }
}

async function waitFor(page, expr, tries = 100, gap = 250) {
  for (let i = 0; i < tries; i++) {
    try { if (await page.evaluate(expr)) return true } catch { /* 尚未就绪 */ }
    await sleep(gap)
  }
  return false
}

import assert from 'node:assert/strict'
const page=await connect()
const run=(fn,arg)=>page.evaluate('('+fn.toString()+')('+JSON.stringify(arg??null)+')',true)
let token,project,revision=0,sequence=0
const api=async(path,body)=>{
  const response=await fetch(APP_URL+path,{headers:{'Content-Type':'application/json',
    ...(token?{Authorization:'Bearer '+token}:{}),...(project?{'X-Scofen-Project':project}:{}),
    'X-Scofen-Session':'clipboard-fixture'},...(body?{method:'POST',body:JSON.stringify(body)}:{})})
  assert(response.ok,path+' '+response.status+(response.ok?'':' '+await response.text()))
  return response.json()
}
const read=()=>api('api/model')
const cmd=async(type,payload)=>{revision=(await api('api/commands',{type,payload,baseRevision:revision,clientCmdId:'clip-fixture-'+ ++sequence})).revision}
const key=async(key,shift=false)=>{
  const params={key,code:'Key'+key.toUpperCase(),modifiers:2+(shift?8:0),windowsVirtualKeyCode:key.toUpperCase().charCodeAt(0)}
  await page.call('Input.dispatchKeyEvent',{type:'keyDown',...params})
  await page.call('Input.dispatchKeyEvent',{type:'keyUp',...params})
  await sleep(80)
}
const waitModel=async(predicate,message)=>{
  for(let i=0;i<100;i++){const m=await read();if(predicate(m))return m;await sleep(80)}
  throw Error(message+'; '+await run(()=>document.body.innerText.slice(-400)))
}
const tree=async(id,name)=>{
  await run(()=>[...document.querySelectorAll('.tree-head-tab')].find(e=>e.textContent==='项目').click())
  await run(name=>{
    const e=document.querySelector('.browser-filter input')
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(e,name)
    e.dispatchEvent(new Event('input',{bubbles:true}))
  },name)
  assert(await waitFor(page,"!!document.querySelector('[data-tree-id="+id+"]')",40,80),'Tree entry missing '+id)
  await run(id=>{const e=document.querySelector('[data-tree-id="'+id+'"]');e.focus();e.click()},id)
  await sleep(80)
}
const graph=async(id)=>{
  await run(()=>[...document.querySelectorAll('.tree-head-tab')].find(e=>e.textContent==='图表').click())
  assert(await waitFor(page,"!!document.querySelector('[data-diagram-id="+id+"]')",40,80),'Diagram entry missing '+id)
  await run(id=>{const e=document.querySelector('[data-diagram-id="'+id+'"]');e.focus();e.click()},id)
  assert(await waitFor(page,"!!document.querySelector('.doc-tab.active[data-tab-key=\"diagram:"+id+"\"]') || !!document.querySelector('.canvas>svg')",20,50))
  await sleep(160)
}
const clickNode=async(id,control=false)=>{
  const point=await run(id=>{
    const r=document.querySelector('.canvas>svg [data-element-id="'+id+'"]').getBoundingClientRect()
    return{x:r.x+r.width/2,y:r.y+Math.min(20,r.height/3)}
  },id)
  await page.call('Input.dispatchMouseEvent',{type:'mouseMoved',...point,button:'none',buttons:0})
  await page.call('Input.dispatchMouseEvent',{type:'mousePressed',...point,button:'left',buttons:1,modifiers:control?2:0,clickCount:1})
  await page.call('Input.dispatchMouseEvent',{type:'mouseReleased',...point,button:'left',buttons:0,modifiers:control?2:0,clickCount:1})
  await sleep(80)
}
try{
  const auth=await api('api/auth/login',{username:'scofen',password:PASSWORD})
  token=auth.token
  const spaces=await api('api/workspaces')
  project=(await api('api/workspaces/projects',{spaceCode:spaces.spaces.find(s=>s.kind==='personal').code,name:'模型复制粘贴验收'})).id
  const initial=await read();revision=initial.revision
  const root=initial.elements.find(e=>!e.ownerId).id
  await cmd('CREATE_ELEMENTS',{elements:[
    {id:'source',type:'Package',name:'复制源包',ownerId:root},
    {id:'destination',type:'Package',name:'粘贴目标包',ownerId:root},
    {id:'a',type:'Block',name:'发送服务',ownerId:'source',documentation:'模型文档 A',taggedValues:{custom:'b'}},
    {id:'b',type:'Block',name:'接收服务',ownerId:'source',documentation:'模型文档 B'},
    {id:'field',type:'PartProperty',name:'成员引用',ownerId:'a',properties:{type:'b',defaultValue:'b'}},
    {id:'external',type:'Block',name:'外部模型',ownerId:root},
  ]})
  await cmd('CREATE_DIAGRAM',{id:'source-view',kind:'bdd',name:'复制源视图',ownerId:'source',elementIds:['a','b']})
  await cmd('CREATE_DIAGRAM',{id:'destination-view',kind:'bdd',name:'粘贴目标视图',ownerId:'destination',elementIds:[]})
  await cmd('CREATE_DIAGRAM',{id:'reference-view',kind:'bdd',name:'模型引用视图',ownerId:'destination',elementIds:[]})
  await cmd('SET_NOTATIONS',{items:[
    {diagramId:'source-view',elementId:'a',x:100,y:120,width:240,height:160,style:{fill:'#d4f0ff',fontSize:'17',shapeVariant:'database'}},
    {diagramId:'source-view',elementId:'b',x:500,y:120,width:220,height:160,style:{fill:'#ddf5d7',fontSize:'18'}},
  ]})
  await cmd('CREATE_RELATIONSHIP',{id:'internal',type:'association',name:'内部关联',sourceId:'a',targetId:'b',ownerId:'source',
    taggedValues:{keep:'relation metadata'},properties:{'route:source-view':[
      {x:340,y:200,anchor:{side:'right',ratio:.5}},{x:500,y:200,anchor:{side:'left',ratio:.5}}],
      'style:source-view':{stroke:'#9b4c10',strokeWidth:'2'}}})
  await cmd('CREATE_RELATIONSHIP',{id:'outside',type:'dependency',name:'外部依赖',sourceId:'a',targetId:'external'})
  const baseline=await read()
  await page.goto(APP_URL)
  await run(auth=>{localStorage.setItem('scofen.modeler.token',auth.token);localStorage.setItem('scofen.modeler.user',JSON.stringify(auth.user))},auth)
  const url=APP_URL+'?project='+project+'&kind=diagram&object=source-view'
  await page.goto(url)
  await run(()=>document.querySelector('.project-dialog > header button')?.click())
  await tree('source','复制源包')
  await run(()=>document.querySelector('[data-tree-id=source]').dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,clientX:100,clientY:200})))
  await run(()=>[...document.querySelectorAll('.context-menu button')].find(e=>e.textContent==='复制模型 / 图形').click())
  await tree('destination','粘贴目标包')
  await key('v')
  let model=await waitModel(m=>m.elements.some(e=>e.ownerId==='destination'&&e.type==='Package'),'Tree paste did not create a package')
  const first=model.elements.find(e=>e.ownerId==='destination'&&e.type==='Package')
  const aCopy=model.elements.find(e=>e.ownerId===first.id&&e.name==='发送服务')
  const bCopy=model.elements.find(e=>e.ownerId===first.id&&e.name==='接收服务')
  const field=model.elements.find(e=>e.ownerId===aCopy.id&&e.name==='成员引用')
  const copiedGraph=model.diagrams.find(d=>d.ownerId===first.id)
  check('Tree paste deep-copies package children and typed references',field.properties.type===bCopy.id&&first.name==='复制源包')
  check('Tree paste preserves documents and tags',aCopy.documentation==='模型文档 A'&&aCopy.taggedValues.custom==='b'&&field.properties.defaultValue==='b')
  check('Owned diagram and notation styles are copied',!!copiedGraph&&model.notations.some(n=>n.diagramId===copiedGraph.id&&n.elementId===aCopy.id&&n.style.fill==='#d4f0ff'&&n.width===240))
  check('Internal relation follows new endpoints and external relation is not duplicated',
    model.relationships.filter(r=>r.sourceId===aCopy.id&&r.targetId===bCopy.id).length===1&&model.relationships.filter(r=>r.targetId==='external').length===1)
  const firstRevision=model.revision
  await key('v')
  model=await waitModel(m=>m.elements.filter(e=>e.ownerId==='destination'&&e.type==='Package').length===2,'Repeated tree paste nested the new package')
  check('Repeated paste creates a sibling with a unique name',model.elements.some(e=>e.ownerId==='destination'&&e.name==='复制源包 副本')&&model.revision===firstRevision+1)
  await key('z')
  await waitModel(m=>m.elements.filter(e=>e.ownerId==='destination'&&e.type==='Package').length===1,'Undo did not remove one full paste')
  await key('z')
  model=await waitModel(m=>m.elements.filter(e=>e.ownerId==='destination'&&e.type==='Package').length===0,'Undo left copied package')
  check('Two undo actions remove both complete packages without residue',model.elements.length===baseline.elements.length&&model.diagrams.length===baseline.diagrams.length&&model.relationships.length===baseline.relationships.length&&model.notations.length===baseline.notations.length)
  await key('y');await waitModel(m=>m.elements.length>baseline.elements.length,'Redo failed')
  await key('y');await waitModel(m=>m.elements.filter(e=>e.ownerId==='destination'&&e.type==='Package').length===2,'Second redo failed')
  await tree('a','发送服务');await key('c')
  await tree('destination','粘贴目标包')
  const beforeTreeShortcut=await read()
  await key('v')
  model=await waitModel(m=>m.elements.length===beforeTreeShortcut.elements.length+2,'Tree Ctrl+C/V failed')
  check('Tree Ctrl+C/V copies an element with its child into the selected package',model.elements.some(e=>e.ownerId==='destination'&&e.name==='发送服务'))
  await key('z');await waitModel(m=>m.elements.length===beforeTreeShortcut.elements.length,'Tree keyboard paste undo failed')
  await tree(root,initial.elements.find(e=>e.id===root).name)
  await run(()=>{const input=document.querySelector('.browser-filter input');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,'复制源视图');input.dispatchEvent(new Event('input',{bubbles:true}))})
  assert(await waitFor(page,"!!document.querySelector('[data-tree-id=source-view]')",40,80))
  await run(()=>document.querySelector('[data-tree-id=source-view]').dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,clientX:140,clientY:250})))
  await run(()=>[...document.querySelectorAll('.context-menu button')].find(e=>e.textContent==='复制模型 / 图形').click())
  await tree('destination','粘贴目标包')
  const beforeDiagram=await read()
  await key('v')
  model=await waitModel(m=>m.diagrams.length===beforeDiagram.diagrams.length+1,'Standalone diagram copy failed')
  const diagramClone=model.diagrams.find(d=>!beforeDiagram.diagrams.some(old=>old.id===d.id))
  check('A tree diagram can be copied even after the project root was selected',diagramClone.ownerId==='destination'&&diagramClone.elementIds.every(id=>id!=='a'&&id!=='b'))
  await key('z');await waitModel(m=>m.diagrams.length===beforeDiagram.diagrams.length,'Standalone diagram undo failed')
  await graph('source-view')
  await clickNode('a');await clickNode('b',true);await key('c')
  await graph('destination-view')
  const beforeCanvas=await read()
  await key('v')
  model=await waitModel(m=>m.elements.length===beforeCanvas.elements.length+3,'Canvas paste failed')
  const nodes=model.elements.filter(e=>e.ownerId==='destination'&&e.type==='Block')
  const pastedA=nodes.find(e=>e.name==='发送服务'),pastedB=nodes.find(e=>e.name==='接收服务')
  const path=model.relationships.find(r=>r.sourceId===pastedA.id&&r.targetId===pastedB.id)
  const notation=model.notations.find(n=>n.diagramId==='destination-view'&&n.elementId===pastedA.id)
  check('Canvas clone preserves geometry, colors and semantic ownership',notation.x===124&&notation.y===144&&notation.width===240&&notation.height===160&&notation.style.fill==='#d4f0ff')
  check('Canvas clone offsets manual paths and retains attachment sides',path.properties['route:destination-view'][0].x===364&&path.properties['route:destination-view'][0].anchor.side==='right'&&path.properties['style:destination-view'].stroke==='#9b4c10')
  await key('v')
  model=await waitModel(m=>m.elements.length===beforeCanvas.elements.length+6,'Repeated canvas paste failed')
  const nextA=model.elements.find(e=>e.ownerId==='destination'&&e.name==='发送服务 副本')
  check('Repeated canvas paste uses another offset and unique ids',model.notations.some(n=>n.diagramId==='destination-view'&&n.elementId===nextA.id&&n.x===148))
  await key('z');await waitModel(m=>m.elements.length===beforeCanvas.elements.length+3,'Canvas undo failed')
  await key('y');await waitModel(m=>m.elements.length===beforeCanvas.elements.length+6,'Canvas redo failed')
  await graph('reference-view')
  const beforeReference=await read()
  await key('v',true)
  model=await waitModel(m=>m.notations.filter(n=>n.diagramId==='reference-view').length===2,'Reference paste failed')
  check('Reference paste reuses model ids without adding model elements or relations',model.elements.length===beforeReference.elements.length&&model.relationships.length===beforeReference.relationships.length&&model.diagrams.find(d=>d.id==='reference-view').elementIds.includes('a'))
  await key('v',true)
  model=await waitModel(m=>m.notations.filter(n=>n.diagramId==='reference-view').length===4,'Repeated reference paste failed')
  check('Repeated reference paste creates independent symbols for the same models',model.notations.filter(n=>n.diagramId==='reference-view'&&n.id.startsWith('instance-')).length===2&&model.elements.length===beforeReference.elements.length)
  await tree('a','发送服务')
  const beforeDuplicate=await read()
  await key('d')
  model=await waitModel(m=>m.elements.length===beforeDuplicate.elements.length+2,'Tree duplicate failed')
  check('Ctrl+D duplicates a tree element and its children',model.elements.some(e=>e.ownerId==='source'&&e.name==='发送服务 副本'))
  await key('z');await waitModel(m=>m.elements.length===beforeDuplicate.elements.length,'Tree duplicate undo failed')
  const native=await run(()=>{
    const input=document.querySelector('.browser-filter input');input.focus()
    const event=new KeyboardEvent('keydown',{key:'v',ctrlKey:true,bubbles:true,cancelable:true})
    input.dispatchEvent(event)
    return !event.defaultPrevented
  })
  check('Text input keeps native Ctrl+V',native)
  const textCopy=await run(()=>{
    const e=document.querySelector('.props-object'),range=document.createRange()
    range.selectNodeContents(e);getSelection().removeAllRanges();getSelection().addRange(range)
    const event=new KeyboardEvent('keydown',{key:'c',ctrlKey:true,bubbles:true,cancelable:true})
    window.dispatchEvent(event);getSelection().removeAllRanges()
    return !event.defaultPrevented
  })
  check('Selected UI text keeps native Ctrl+C',textCopy)
  await page.goto(APP_URL+'?project='+project+'&kind=diagram&object=destination-view')
  await run(()=>document.querySelector('.project-dialog > header button')?.click())
  assert(await waitFor(page,"!!document.querySelector('.canvas>svg [data-element-id=\""+pastedA.id+"\"]')",40,80),'Pasted symbol missing after refresh')
  check('Saved model copy and notation styles survive refresh',(await read()).notations.some(n=>n.diagramId==='destination-view'&&n.elementId===pastedA.id&&n.style.fill==='#d4f0ff'))
  const {data}=await page.call('Page.captureScreenshot',{format:'png'})
  const shots=process.env.SCOFEN_SHOTS??'target/clipboard-qa';mkdirSync(shots,{recursive:true})
  writeFileSync(shots+'/model-copy-paste.png',Buffer.from(data,'base64'))
  check('No browser runtime exceptions',!page.events.some(e=>e.startsWith('exception:')),JSON.stringify(page.events))
}catch(error){
  console.error(error.stack)
  console.log(await run(()=>document.body.innerText.slice(-700)).catch(()=>null))
  process.exitCode=1
}finally{page.close()}
setTimeout(()=>process.exit(process.exitCode??(failed?1:0)),40)
