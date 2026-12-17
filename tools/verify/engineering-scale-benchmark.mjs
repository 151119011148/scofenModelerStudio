/** Repeatable local workload. Never runs against production; outputs timings, conditions and correctness evidence. */
import assert from 'node:assert/strict'
import { writeFile, mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import os from 'node:os'
import { execFileSync } from 'node:child_process'
import { connect, waitFor, sleep } from './cdp-client.mjs'
const APP=process.env.APP_URL??'http://127.0.0.1:18315/scofen/modelerStudio/'
assert(['localhost','127.0.0.1'].includes(new URL(APP).hostname),'Use an isolated local benchmark server')
let token,project,revision=0,sequence=0,peakHeap=0
const samples={},exportBytes={},sockets=[],page=await connect(),run=(fn,arg)=>page.evaluate('('+fn.toString()+')('+JSON.stringify(arg??null)+')',true)
const api=async(path,body,session='scale-seed',method=body===undefined?'GET':'POST')=>{
 const response=await fetch(APP+'api/'+path,{method,headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{}),...(project?{'X-Scofen-Project':project}:{}),'X-Scofen-Session':session},...(body===undefined?{}:{body:JSON.stringify(body)})});const text=await response.text();let value;try{value=text?JSON.parse(text):null}catch{value=text.slice(0,300)}if(!response.ok)throw Object.assign(Error(path+': '+JSON.stringify(value).slice(0,500)),{status:response.status});return value
}
const measure=async(name,action)=>{const start=performance.now();const value=await action();(samples[name]??=[]).push(performance.now()-start);return value}
const telemetry=async()=>{const value=await api('v1/telemetry');peakHeap=Math.max(peakHeap,value.heapUsedBytes);return value}
const transaction=async(commands)=>{const value=await api('v1/transactions',{revision,requestId:crypto.randomUUID(),commands,reason:'Isolated scale benchmark fixture'});revision=value.revision;return value}
const click=async label=>{assert(await waitFor(page,`[...document.querySelectorAll('button')].some(b=>b.textContent.trim()===${JSON.stringify(label)}&&b.offsetParent!==null&&!b.disabled)`,100,100),'Button unavailable: '+label);await run(label=>[...document.querySelectorAll('button')].find(b=>b.textContent.trim()===label&&b.offsetParent!==null&&!b.disabled).click(),label)}
const percentile=(values,q)=>{let sorted=[...values].sort((a,b)=>a-b);return Math.round(sorted[Math.max(0,Math.ceil(sorted.length*q)-1)]*100)/100}
let layoutSequence=0
const measuredLayout=async(name,diagramId,nodeCount)=>{
 const before=await api('model'),first=before.diagrams.find(d=>d.id===diagramId).elementIds[0],y=8000+(++layoutSequence)*17
 const seeded=await api('commands',{type:'MOVE_NOTATION',payload:{diagramId,elementId:first,x:120,y},baseRevision:before.revision,clientCmdId:crypto.randomUUID()})
 assert(await waitFor(page,'Number(document.querySelector(".app")?.dataset.modelRevision)>='+seeded.revision,300,100))
 await measure(name,async()=>{await run(()=>document.querySelector('[data-toolbar-menu=layout] > summary').click());await click('自动排布当前图');await click('开始排布');assert(await waitFor(page,'Number(document.querySelector(".app")?.dataset.modelRevision)>'+seeded.revision+'&&!document.querySelector(\'[data-diagram-action=auto-layout]\')?.disabled',2400,100),'Layout must finish and persist, not just close its dialog')})
 const after=await api('model'),notations=after.notations.filter(n=>n.diagramId===diagramId)
 assert(notations.length>=nodeCount&&notations.find(n=>n.elementId===first).y!==y,'Layout positions must actually change')
 assert(!await run(()=>document.body.innerText.includes('自动排布失败：')))
 revision=after.revision
}
try{
 const auth=await api('auth/login',{username:'scofen',password:process.env.SCOFEN_PASSWORD??''});token=auth.token
 const space=(await api('workspaces')).spaces.find(s=>s.kind==='personal').code;project=(await api('workspaces/projects',{spaceCode:space,name:'一万元素三百图二十会话基准'})).id
 let model=await api('model');revision=model.revision;const root=model.elements.find(e=>!e.ownerId).id
 const packages=Array.from({length:100},(_,i)=>({id:'scale-pkg-'+i,type:'Package',name:'规模包 '+i,ownerId:root}))
 await transaction([{type:'CREATE_ELEMENTS',payload:{elements:packages}}])
 for(let start=0;start<9900;start+=500){const elements=Array.from({length:Math.min(500,9900-start)},(_,j)=>({id:'scale-block-'+(start+j),type:'Block',name:'规模模型 '+String(start+j).padStart(5,'0'),ownerId:'scale-pkg-'+Math.floor((start+j)/99)}));await transaction([{type:'CREATE_ELEMENTS',payload:{elements}}]);console.log('Fixture elements: '+(start+elements.length+100));await telemetry()}
 for(let start=0;start<3000;start+=250)await transaction(Array.from({length:250},(_,j)=>{const index=start+j,source=Math.floor(index/10)*33+(index%10)*3;return {type:'CREATE_RELATIONSHIP',payload:{id:'scale-rel-'+index,type:'association',sourceId:'scale-block-'+source,targetId:'scale-block-'+(source+1)}}}))
 for(let start=0;start<300;start+=25){const commands=Array.from({length:Math.min(25,300-start)},(_,j)=>({type:'CREATE_DIAGRAM',payload:{id:'scale-diagram-'+(start+j),kind:'bdd',name:'规模图 '+(start+j),ownerId:'scale-pkg-'+((start+j)%100),elementIds:Array.from({length:33},(_,k)=>'scale-block-'+((start+j)*33+k)),relationshipIds:Array.from({length:10},(_,k)=>'scale-rel-'+((start+j)*10+k))}}));await transaction(commands)}
 const conditions=await telemetry();assert(conditions.elements>=10000&&conditions.diagrams>=300);console.log('PASS — Fixed workload: 10000 authored elements, 300 populated diagrams, 3000 relationships')
 for(let i=0;i<12;i++)await measure('modelSnapshot',()=>api('v1/model'))
 for(let i=0;i<30;i++)await measure('query',()=>api('v1/query?limit=20000',{types:['Block'],scopeIds:['scale-pkg-'+(i%100)]}))
 await page.goto(APP);await run(auth=>{localStorage.setItem('scofen.modeler.token',auth.token);localStorage.setItem('scofen.modeler.user',JSON.stringify(auth.user))},auth)
 // The general regression helper intentionally sleeps 1800ms after navigation.
 // Performance sampling must navigate directly and observe the requested diagram instead.
 for(let i=0;i<5;i++)await measure('browserOpen',async()=>{await page.call('Page.navigate',{url:APP+'?project='+project+'&kind=diagram&object=scale-diagram-'+i});assert(await waitFor(page,'!!document.querySelector(".app[data-model-revision]")&&!!document.querySelector(\'svg [data-element-id="scale-block-'+(i*33)+'"]\')&&document.querySelectorAll("svg [data-element-id]").length>=33',300,50));await run(()=>document.querySelector('.project-dialog > header button')?.click());await run(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))))})
 for(let i=0;i<5;i++)await measuredLayout('browserLayout33','scale-diagram-4',33)
 // A single populated diagram is a separate workload from 300 ordinary diagrams.
 revision=(await telemetry()).revision
 const largeRelations=(await api('model')).relationships.filter(r=>r.id.startsWith('scale-rel-')&&Number(r.sourceId.slice(12))<500&&Number(r.targetId.slice(12))<500).map(r=>r.id)
 assert(largeRelations.length>=150)
 await transaction([{type:'CREATE_DIAGRAM',payload:{id:'scale-large',kind:'bdd',name:'单张五百节点规模图',ownerId:root,elementIds:Array.from({length:500},(_,i)=>'scale-block-'+i),relationshipIds:largeRelations}}])
 await measure('browserOpen500',async()=>{await page.call('Page.navigate',{url:APP+'?project='+project+'&kind=diagram&object=scale-large'});assert(await waitFor(page,'document.querySelectorAll("svg [data-element-id]").length>=500',600,50));await run(()=>document.querySelector('.project-dialog > header button')?.click());await run(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))))})
 await measuredLayout('browserLayout500','scale-large',500)
 await telemetry()
 const reportTemplate=await api('project/engineering/reports',{id:'',name:'一万元素规模交付',title:'规模交付',queryId:'',columns:['name','type','ownerId','documentation'],sections:['elements','trace','diagrams'],diagrams:['scale-large'],orientation:'landscape'})
 const baseline=await measure('baseline10000',async()=>{revision=(await telemetry()).revision;return api('project/baselines',{name:'规模交付固定基线',notes:'一万元素及单张五百节点图',revision})})
 const deliveryPreview=await api('project/engineering/reports/preview',{baseline:baseline.id,template:reportTemplate.id,images:[]});assert(deliveryPreview.total>=10000)
 for(const format of ['docx','xlsx'])for(let attempt=0;attempt<3;attempt++)await measure('export10000'+format.toUpperCase(),async()=>{
   const response=await fetch(APP+'api/project/engineering/reports/'+format,{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token,'X-Scofen-Project':project},body:JSON.stringify({baseline:baseline.id,template:reportTemplate.id,images:[]})});const bytes=new Uint8Array(await response.arrayBuffer());assert.equal(response.status,200,new TextDecoder().decode(bytes).slice(0,400));assert(bytes.length>10000&&bytes[0]===0x50&&bytes[1]===0x4b);exportBytes[format]=bytes.length;await telemetry()
 })
 console.log('PASS — A single 500-node diagram lays out and the 10000-element frozen baseline exports DOCX/XLSX')
 await click('表格');await run(()=>document.querySelector('[data-table-view-id="generic-matrix"]')?.click())
 assert(await waitFor(page,'!!document.querySelector(\'[aria-label="行元素类型"]\')',200,100))
 const select=async(label,value)=>run(({label,value})=>{const e=document.querySelector('[aria-label="'+label+'"]');Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,'value').set.call(e,value);e.dispatchEvent(new Event('change',{bubbles:true}))},{label,value})
 await measure('matrix80x80Initial',async()=>{await select('行元素类型','Block');await select('来源元素类型','Block');assert(await waitFor(page,'document.querySelectorAll(".matrix-cell").length===6400',400,100))})
 for(let attempt=0;attempt<3;attempt++)await measure('matrix80x80Page',async()=>{const first=await run(()=>document.querySelector('.matrix-row')?.textContent);await click('下一组行');assert(await waitFor(page,'document.querySelectorAll(".matrix-cell").length===6400&&document.querySelector(".matrix-row")?.textContent!=='+JSON.stringify(first),300,100))})
 console.log('PASS — A 9900 by 9900 model matrix renders and pages through bounded 80 by 80 cells')
 // Concurrent edit measurements use the ordinary 33-node view, not the matrix stress view.
 await page.goto(APP+'?project='+project+'&kind=diagram&object=scale-diagram-0');assert(await waitFor(page,'document.querySelectorAll("svg [data-element-id]").length>=33',300,100))
 revision=(await telemetry()).revision
 for(let i=0;i<20;i++)await measure('singleEdit',async()=>{const value=await api('commands',{type:'UPDATE_DOCUMENTATION',payload:{id:'scale-block-'+i,documentation:'基准修改 '+i},baseRevision:revision,clientCmdId:'scale-single-'+ ++sequence});revision=value.revision})
 for(let i=0;i<20;i++){
   const url=new URL('ws/patches',APP);url.protocol='ws:';url.search=new URLSearchParams({project,token}).toString();const socket=new WebSocket(url);sockets.push(socket);await new Promise((resolve,reject)=>{socket.onopen=resolve;socket.onerror=reject})
 }
 const baseRevision=(await telemetry()).revision;let conflicts=0
 await Promise.all(Array.from({length:20},(_,session)=> (async()=>{for(let edit=0;edit<5;edit++){
   const started=performance.now(),id=crypto.randomUUID();let accepted=false
   for(let attempt=0;attempt<100&&!accepted;attempt++){
    const current=(await telemetry()).revision
    try{await api('commands',{type:'UPDATE_DOCUMENTATION',payload:{id:'scale-block-'+session,documentation:'session-'+session+'-edit-'+edit},baseRevision:current,clientCmdId:id},'scale-session-'+session);accepted=true}catch(e){if(e.status!==409)throw e;conflicts++;await sleep(10+session*2)}
   }
   assert(accepted,'CAS retry exhausted');(samples.concurrentEdit??=[]).push(performance.now()-started)
 }})()))
 model=await api('model');assert.equal(model.revision,baseRevision+100);for(let session=0;session<20;session++)assert.equal(model.elements.find(e=>e.id==='scale-block-'+session).documentation,'session-'+session+'-edit-4')
 console.log('PASS — Twenty open event channels and twenty writers commit 100 edits without overwritten fields')
 await telemetry();await page.screenshot('engineering-scale')
 const timing=Object.fromEntries(Object.entries(samples).map(([name,values])=>[name,{count:values.length,p50ms:percentile(values,.5),p95ms:percentile(values,.95),maxMs:percentile(values,1)}]))
 const report={at:new Date().toISOString(),commit:execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8',windowsHide:true}).trim(),dirty:true,environment:{os:os.platform()+' '+os.release(),cpu:os.cpus()[0]?.model,logicalCpus:os.cpus().length,memoryGiB:Math.round(os.totalmem()/2**30),network:'localhost HTTP; no artificial latency',persistence:process.env.SCOFEN_USE_TEST_MYSQL==='1'?'MySQL 8.4; isolated loopback container; synchronous snapshot/audit/receipt writes':'in-memory; excludes MySQL durability cost',browser:'headless Chrome 1550x1080; application assets warm; navigation waits for requested symbols and two animation frames',heapMaxBytes:conditions.heapMaxBytes},workload:{authoredElements:10000,additionalSystemElements:conditions.elements-10000,diagrams:conditions.diagrams+1,populatedBenchmarkDiagrams:301,largeSingleDiagramNodes:500,largeSingleDiagramRelationships:largeRelations.length,ordinaryDiagramRelationships:10,matrixCandidates:[9900,9900],matrixRenderedCells:6400,exportRows:deliveryPreview.total,exportBytes,relationships:3000,sessions:20,concurrentEdits:100,casConflicts:conflicts},timing,peakObservedHeapBytes:peakHeap,correctness:{allEditsRetained:true,allRevisionIncrements:true,browserRuntimeExceptions:page.events.filter(e=>e.startsWith('exception:')).length},limits:['Local repeatable fixture, not a production SLA.','Five ordinary browser, one large-diagram and three export/matrix samples are exploratory, not statistically stable P95.','Loopback network excludes production latency; reports measure semantic tables with a diagram link, without client-rendered PNG images.','Layout timings end after server persistence and browser revision refresh; each sample first perturbs a notation outside the timed section.']}
 const out=process.env.SCOFEN_SHOTS??os.tmpdir();await mkdir(out,{recursive:true});await writeFile(join(out,'engineering-scale-result.json'),JSON.stringify(report,null,2));console.log(JSON.stringify({timing,peakObservedHeapMiB:Math.round(peakHeap/2**20),casConflicts:conflicts}));assert.equal(report.correctness.browserRuntimeExceptions,0)
}catch(error){console.error(error);await page.screenshot('engineering-scale-failed').catch(()=>{});console.error(await run(()=>document.body.innerText.slice(-600)).catch(()=>''));process.exitCode=1}finally{for(const socket of sockets)socket.close();page.close()}
