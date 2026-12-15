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
const samples={},sockets=[],page=await connect(),run=(fn,arg)=>page.evaluate('('+fn.toString()+')('+JSON.stringify(arg??null)+')',true)
const api=async(path,body,session='scale-seed',method=body===undefined?'GET':'POST')=>{
 const response=await fetch(APP+'api/'+path,{method,headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{}),...(project?{'X-Scofen-Project':project}:{}),'X-Scofen-Session':session},...(body===undefined?{}:{body:JSON.stringify(body)})});const text=await response.text();let value;try{value=text?JSON.parse(text):null}catch{value=text.slice(0,300)}if(!response.ok)throw Object.assign(Error(path+': '+JSON.stringify(value).slice(0,500)),{status:response.status});return value
}
const measure=async(name,action)=>{const start=performance.now();const value=await action();(samples[name]??=[]).push(performance.now()-start);return value}
const telemetry=async()=>{const value=await api('v1/telemetry');peakHeap=Math.max(peakHeap,value.heapUsedBytes);return value}
const transaction=async(commands)=>{const value=await api('v1/transactions',{revision,requestId:crypto.randomUUID(),commands,reason:'Isolated scale benchmark fixture'});revision=value.revision;return value}
const click=async label=>{assert(await waitFor(page,`[...document.querySelectorAll('button')].some(b=>b.textContent.trim()===${JSON.stringify(label)}&&b.offsetParent!==null&&!b.disabled)`,100,100),'Button unavailable: '+label);await run(label=>[...document.querySelectorAll('button')].find(b=>b.textContent.trim()===label&&b.offsetParent!==null&&!b.disabled).click(),label)}
const percentile=(values,q)=>{let sorted=[...values].sort((a,b)=>a-b);return Math.round(sorted[Math.max(0,Math.ceil(sorted.length*q)-1)]*100)/100}
try{
 const auth=await api('auth/login',{username:'scofen',password:process.env.SCOFEN_PASSWORD??''});token=auth.token
 const space=(await api('workspaces')).spaces.find(s=>s.kind==='personal').code;project=(await api('workspaces/projects',{spaceCode:space,name:'一万元素三百图二十会话基准'})).id
 let model=await api('model');revision=model.revision;const root=model.elements.find(e=>!e.ownerId).id
 const packages=Array.from({length:100},(_,i)=>({id:'scale-pkg-'+i,type:'Package',name:'规模包 '+i,ownerId:root}))
 await transaction([{type:'CREATE_ELEMENTS',payload:{elements:packages}}])
 for(let start=0;start<9900;start+=500){const elements=Array.from({length:Math.min(500,9900-start)},(_,j)=>({id:'scale-block-'+(start+j),type:'Block',name:'规模模型 '+String(start+j).padStart(5,'0'),ownerId:'scale-pkg-'+Math.floor((start+j)/99)}));await transaction([{type:'CREATE_ELEMENTS',payload:{elements}}]);console.log('Fixture elements: '+(start+elements.length+100));await telemetry()}
 for(let start=0;start<300;start+=25){const commands=Array.from({length:Math.min(25,300-start)},(_,j)=>({type:'CREATE_DIAGRAM',payload:{id:'scale-diagram-'+(start+j),kind:'bdd',name:'规模图 '+(start+j),ownerId:'scale-pkg-'+((start+j)%100),elementIds:Array.from({length:33},(_,k)=>'scale-block-'+((start+j)*33+k))}}));await transaction(commands)}
 for(let start=0;start<3000;start+=250)await transaction(Array.from({length:250},(_,j)=>({type:'CREATE_RELATIONSHIP',payload:{id:'scale-rel-'+(start+j),type:'association',sourceId:'scale-block-'+(start+j),targetId:'scale-block-'+(start+j+1)}})))
 const conditions=await telemetry();assert(conditions.elements>=10000&&conditions.diagrams>=300);console.log('PASS — Fixed workload: 10000 authored elements, 300 populated diagrams, 3000 relationships')
 for(let i=0;i<12;i++)await measure('modelSnapshot',()=>api('v1/model'))
 for(let i=0;i<30;i++)await measure('query',()=>api('v1/query?limit=20000',{types:['Block'],scopeIds:['scale-pkg-'+(i%100)]}))
 await page.goto(APP);await run(auth=>{localStorage.setItem('scofen.modeler.token',auth.token);localStorage.setItem('scofen.modeler.user',JSON.stringify(auth.user))},auth)
 for(let i=0;i<5;i++)await measure('browserOpen',async()=>{await page.goto(APP+'?project='+project+'&kind=diagram&object=scale-diagram-'+i);assert(await waitFor(page,'!!document.querySelector(".app[data-model-revision]")&&document.querySelectorAll("svg [data-element-id]").length>=33',150,100));await run(()=>[...document.querySelectorAll('button')].find(b=>b.textContent.trim()==='关闭'&&b.offsetParent!==null)?.click())})
 for(let i=0;i<5;i++)await measure('browserLayout33',async()=>{await click('排布');await click('开始排布');assert(await waitFor(page,'!document.querySelector(".modal-title")?.textContent.includes("自动排布")',200,100))})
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
 const report={at:new Date().toISOString(),commit:execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8',windowsHide:true}).trim(),dirty:true,environment:{os:os.platform()+' '+os.release(),cpu:os.cpus()[0]?.model,logicalCpus:os.cpus().length,memoryGiB:Math.round(os.totalmem()/2**30),network:'localhost HTTP; no artificial latency',persistence:'in-memory; excludes MySQL durability cost',browser:'headless Chrome 1550x1080',heapMaxBytes:conditions.heapMaxBytes},workload:{authoredElements:10000,additionalSystemElements:conditions.elements-10000,diagrams:conditions.diagrams,populatedBenchmarkDiagrams:300,relationships:3000,sessions:20,concurrentEdits:100,casConflicts:conflicts},timing,peakObservedHeapBytes:peakHeap,correctness:{allEditsRetained:true,allRevisionIncrements:true,browserRuntimeExceptions:page.events.filter(e=>e.startsWith('exception:')).length},limits:['Local repeatable fixture, not a production SLA.','Five browser-open/layout samples are exploratory, not statistically stable P95.','Database, slower network, large single diagrams and delivery export are separate measurements.']}
 const out=process.env.SCOFEN_SHOTS??os.tmpdir();await mkdir(out,{recursive:true});await writeFile(join(out,'engineering-scale-result.json'),JSON.stringify(report,null,2));console.log(JSON.stringify({timing,peakObservedHeapMiB:Math.round(peakHeap/2**20),casConflicts:conflicts}));assert.equal(report.correctness.browserRuntimeExceptions,0)
}catch(error){console.error(error);await page.screenshot('engineering-scale-failed').catch(()=>{});console.error(await run(()=>document.body.innerText.slice(-600)).catch(()=>''));process.exitCode=1}finally{for(const socket of sockets)socket.close();page.close()}
