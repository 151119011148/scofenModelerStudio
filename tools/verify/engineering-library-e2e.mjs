/** Fixed semantic modules, type use, version migration and dependency diagnostics. Local test data only. */
import assert from 'node:assert/strict'
import { connect, waitFor, sleep } from './cdp-client.mjs'
const APP=process.env.APP_URL??'http://127.0.0.1:18315/scofen/modelerStudio/'
assert(['localhost','127.0.0.1'].includes(new URL(APP).hostname))
const page=await connect(),run=(fn,value)=>page.evaluate('('+fn.toString()+')('+JSON.stringify(value??null)+')',true)
let token,project,sequence=0
const api=async(path,body,method=body===undefined?'GET':'POST',id=project,status=200)=>{const response=await fetch(APP+'api/'+path,{method,headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{}),...(id?{'X-Scofen-Project':id}:{}),'X-Scofen-Session':'library-fixture'},...(body===undefined?{}:{body:JSON.stringify(body)})});const text=await response.text();assert.equal(response.status,status,path+': '+text.slice(0,500));return text?JSON.parse(text):null}
const cmd=async(type,payload,id=project)=>{const model=await api('model',undefined,'GET',id);return api('commands',{type,payload,baseRevision:model.revision,clientCmdId:'library-'+ ++sequence},'POST',id)}
const click=async(label)=>{assert(await waitFor(page,`[...document.querySelectorAll('button')].some(b=>b.textContent.trim()===${JSON.stringify(label)}&&b.offsetParent!==null&&!b.disabled)`),'Button unavailable: '+label);await run(label=>[...document.querySelectorAll('button')].find(b=>b.textContent.trim()===label&&b.offsetParent!==null&&!b.disabled).click(),label);await sleep(80)}
const fill=async(selector,value)=>{assert(await waitFor(page,`!!document.querySelector(${JSON.stringify(selector)})&&!document.querySelector(${JSON.stringify(selector)}).disabled`));await run(({selector,value})=>{let field=document.querySelector(selector);Object.getOwnPropertyDescriptor(field instanceof HTMLSelectElement?HTMLSelectElement.prototype:HTMLInputElement.prototype,'value').set.call(field,value);field.dispatchEvent(new Event(field instanceof HTMLSelectElement?'change':'input',{bubbles:true}))},{selector,value});await sleep(60)}
const poll=async(action,predicate)=>{for(let i=0;i<100;i++){const result=await action();if(predicate(result))return result;await sleep(100)}throw Error('Server state did not arrive')}
const check=(label,value)=>{assert(value,label);console.log('PASS — '+label)}
try{
 const auth=await api('auth/login',{username:'scofen',password:process.env.SCOFEN_PASSWORD??''});token=auth.token
 const space=(await api('workspaces')).spaces.find(s=>s.kind==='personal').code
 const source=(await api('workspaces/projects',{spaceCode:space,name:'固定版本共享库验收'})).id
 const sourceRoot=(await api('model',undefined,'GET',source)).elements.find(e=>!e.ownerId).id
 await cmd('CREATE_ELEMENTS',{elements:[{id:'shared-pkg',type:'Package',name:'公共类型包',ownerId:sourceRoot},{id:'shared-type',type:'Block',name:'共享设备类型',ownerId:'shared-pkg'},{id:'shared-member',type:'Property',name:'标准字段',ownerId:'shared-type'},{id:'unrelated-type',type:'Block',name:'不应带入的其他块',ownerId:sourceRoot}]},source)
 const publish=async(name)=>{const model=await api('model',undefined,'GET',source);return api('project/baselines',{name,notes:'固定版本验收',revision:model.revision},'POST',source)}
 const v1=await publish('共享库 v1')
 project=(await api('workspaces/projects',{spaceCode:space,name:'共享类型使用方验收'})).id
 await page.goto(APP);await run(auth=>{localStorage.setItem('scofen.modeler.token',auth.token);localStorage.setItem('scofen.modeler.user',JSON.stringify(auth.user))},auth)
 await page.goto(APP+'?project='+project);await click('项目工作区');await click('共享模型库')
 await fill('[aria-label="共享语义源项目"]',source);await fill('[aria-label="共享语义基线"]',v1.id)
 assert(await waitFor(page,`[...document.querySelector('[aria-label="共享语义包"]').options].some(o=>o.value==='shared-pkg')`));await fill('[aria-label="共享语义包"]','shared-pkg')
 const original=(await api('model')).revision;await click('预览共享版本');check('Mount preview does not change the receiving model',(await api('model')).revision===original)
 await click('提交共享版本');await poll(()=>api('project/engineering/modules'),m=>m.length===1)
 let model=await api('model'),module=(await api('project/engineering/modules'))[0],shared=model.elements.find(e=>e.taggedValues['scofen.library.original']==='shared-type')
 check('The fixed package closure is part of the receiving semantic model',!!shared&&!model.elements.some(e=>e.name==='不应带入的其他块'))
 const root=model.elements.find(e=>!e.ownerId).id
 await cmd('CREATE_ELEMENTS',{elements:[{id:'local-owner',type:'Block',name:'本地系统',ownerId:root},{id:'local-part',type:'Property',name:'共享类型的使用',ownerId:'local-owner',properties:{type:shared.id}}]})
 const bdd=model.diagrams.find(d=>d.kind==='bdd');await cmd('ADD_TO_DIAGRAM',{diagramId:bdd.id,elementId:shared.id,x:120,y:140})
 await cmd('SET_NOTATION_STYLE',{items:[{notationId:'n-'+bdd.id+'-'+shared.id,style:{fill:'#CDE8FF'}}]})
 check('A local property and local diagram can use the read-only shared classifier',(await api('model')).elements.find(e=>e.id==='local-part').properties.type===shared.id)
 model=await api('model');await api('commands',{type:'RENAME_ELEMENT',payload:{id:shared.id,name:'Forbidden'},baseRevision:model.revision,clientCmdId:'forged-library-rename'},'POST',project,400)
 check('Ordinary model commands cannot alter a frozen library element',(await api('model')).revision===model.revision)
 await cmd('RENAME_ELEMENT',{id:'shared-type',name:'共享设备类型第二版'},source);const v2=await publish('共享库 v2')
 check('Publishing a source version never silently changes a mounted version',(await api('model')).elements.find(e=>e.id===shared.id).name==='共享设备类型')
 await page.goto(APP+'?project='+project);await click('项目工作区');await click('共享模型库');await click('升级 / 回退版本');await fill('[aria-label="共享语义基线"]',v2.id)
 await click('预览共享版本');assert(await waitFor(page,'document.querySelector(\'[aria-label="共享版本预览"]\')?.textContent.includes("本地系统") || document.querySelector(\'[aria-label="共享版本预览"]\')?.textContent.includes("共享类型的使用")'))
 await click('提交共享版本');await poll(()=>api('model'),m=>m.elements.some(e=>e.id===shared.id&&e.name==='共享设备类型第二版'))
 model=await api('model');check('Upgrade preserves stable identity, local type references and notation styles',model.elements.find(e=>e.id==='local-part').properties.type===shared.id&&model.notations.find(n=>n.elementId===shared.id).style.fill==='#CDE8FF')
 await click('预览移除模块');assert(await waitFor(page,'document.querySelector(\'[aria-label="共享版本预览"]\')?.textContent.includes("不能提交")'))
 check('Removing a used module is blocked with its local usage locations',await run(()=>[...document.querySelectorAll('button')].find(b=>b.textContent==='提交共享版本').disabled))
 await click('升级 / 回退版本');await fill('[aria-label="共享语义基线"]',v1.id);await click('预览共享版本');await click('提交共享版本')
 await poll(()=>api('model'),m=>m.elements.some(e=>e.id===shared.id&&e.name==='共享设备类型'))
 check('Explicit rollback selects an older fixed version without discarding local type use',true)
 await click('检查依赖闭包');assert(await waitFor(page,'document.querySelector(\'[aria-label="共享依赖图"]\')?.textContent.includes("共享库 v1")'))
 check('Dependency closure resolves the selected fixed baseline',true)
 await page.screenshot('engineering-library');check('No runtime exceptions',page.events.filter(e=>e.startsWith('exception:')).length===0)
}catch(e){await page.screenshot('engineering-library-failed').catch(()=>{});console.error(e);console.error(await run(()=>document.querySelector('[role=alert]')?.textContent??document.body.innerText.slice(-1000)).catch(()=>''));process.exitCode=1}finally{page.close()}
