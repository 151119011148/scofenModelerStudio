/** Office delivery from a frozen query/template and vector atlas / selection output. Local fixtures only. */
import assert from 'node:assert/strict'
import { readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { connect, waitFor, sleep } from './cdp-client.mjs'
const APP=process.env.APP_URL??'http://127.0.0.1:18315/scofen/modelerStudio/'
assert(['localhost','127.0.0.1'].includes(new URL(APP).hostname))
const page=await connect(),run=(fn,value)=>page.evaluate('('+fn.toString()+')('+JSON.stringify(value??null)+')',true)
let token,project,sequence=0
const api=async(path,body,method=body===undefined?'GET':'POST')=>{const response=await fetch(APP+'api/'+path,{method,headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{}),...(project?{'X-Scofen-Project':project}:{}),'X-Scofen-Session':'delivery-fixture'},...(body===undefined?{}:{body:JSON.stringify(body)})});const text=await response.text();assert.equal(response.status,200,path+': '+text.slice(0,500));return text?JSON.parse(text):null}
const cmd=async(type,payload)=>{const model=await api('model');return api('commands',{type,payload,baseRevision:model.revision,clientCmdId:'delivery-'+ ++sequence})}
const click=async label=>{assert(await waitFor(page,`[...document.querySelectorAll('button')].some(b=>b.textContent.trim()===${JSON.stringify(label)}&&b.offsetParent!==null&&!b.disabled)`,100,100),'Button unavailable: '+label);await run(label=>[...document.querySelectorAll('button')].find(b=>b.textContent.trim()===label&&b.offsetParent!==null&&!b.disabled).click(),label);await sleep(80)}
const fill=async(selector,value)=>{assert(await waitFor(page,`!!document.querySelector(${JSON.stringify(selector)})&&!document.querySelector(${JSON.stringify(selector)}).disabled`));await run(({selector,value})=>{let field=document.querySelector(selector);if(Array.isArray(value)){for(const option of field.options)option.selected=value.includes(option.value)}else Object.getOwnPropertyDescriptor(field instanceof HTMLSelectElement?HTMLSelectElement.prototype:HTMLInputElement.prototype,'value').set.call(field,value);field.dispatchEvent(new Event(field instanceof HTMLSelectElement?'change':'input',{bubbles:true}))},{selector,value});await sleep(60)}
const poll=async(action,predicate)=>{for(let i=0;i<100;i++){const result=await action();if(predicate(result))return result;await sleep(100)}throw Error('State did not arrive')}
const check=(label,value)=>{assert(value,label);console.log('PASS — '+label)}
const out=process.env.SCOFEN_SHOTS
try{
 assert(out,'Set SCOFEN_SHOTS to an isolated download directory');await page.call('Browser.setDownloadBehavior',{behavior:'allow',downloadPath:out})
 const auth=await api('auth/login',{username:'scofen',password:process.env.SCOFEN_PASSWORD??''});token=auth.token
 const space=(await api('workspaces')).spaces.find(s=>s.kind==='personal').code;project=(await api('workspaces/projects',{spaceCode:space,name:'固定基线交付验收'})).id
 let model=await api('model'),root=model.elements.find(e=>!e.ownerId).id,bdd=model.diagrams.find(d=>d.kind==='bdd')
 await cmd('CREATE_ELEMENTS',{elements:[{id:'delivery-block',type:'Block',name:'冻结的中文控制器',ownerId:root,properties:{isAbstract:true},taggedValues:{weight:'42'}},{id:'delivery-peer',type:'Block',name:'远端模块',ownerId:root}]})
 await cmd('ADD_TO_DIAGRAM',{diagramId:bdd.id,elementId:'delivery-block',x:100,y:100});await cmd('ADD_TO_DIAGRAM',{diagramId:bdd.id,elementId:'delivery-peer',x:1800,y:900});await cmd('CREATE_RELATIONSHIP',{id:'delivery-rel',type:'association',sourceId:'delivery-block',targetId:'delivery-peer',diagramId:bdd.id})
 const query=await api('project/engineering/queries',{id:'',name:'交付统一范围',spec:{types:['Block']}},'PUT')
 await page.goto(APP);await run(auth=>{localStorage.setItem('scofen.modeler.token',auth.token);localStorage.setItem('scofen.modeler.user',JSON.stringify(auth.user))},auth)
 await page.goto(APP+'?project='+project);await click('项目工作区');await click('基线与报告')
 assert(await waitFor(page,'[...document.querySelectorAll("summary")].some(s=>s.textContent==="配置并保存项目交付模板")'))
 await run(()=>[...document.querySelectorAll('summary')].find(s=>s.textContent==='配置并保存项目交付模板').click())
 await fill('[aria-label="交付模板名称"]','中文工程验收');await fill('[aria-label="交付文档标题"]','中文工程交付');await fill('[aria-label="交付查询范围"]',query.id);await fill('[aria-label="交付属性列"]','name,isAbstract,taggedValues.weight');await fill('[aria-label="交付模板图表"]',[bdd.id]);await click('保存交付模板')
 const templates=await poll(()=>api('project/engineering/reports'),list=>list.length===1),template=templates[0]
 model=await api('model');const baseline=await api('project/baselines',{name:'交付冻结基线',notes:'模型与配置一同冻结',revision:model.revision})
 await cmd('RENAME_ELEMENT',{id:'delivery-block',name:'工作模型后续修改'})
 await api('project/engineering/queries',{...query,spec:{types:['Requirement']}},'PUT')
 await page.goto(APP+'?project='+project);await click('项目工作区');await click('基线与报告')
 await fill('[aria-label="已发布基线"]',baseline.id);assert(await waitFor(page,`[...document.querySelector('[aria-label="基线交付模板"]').options].some(o=>o.value===${JSON.stringify(template.id)})`));await fill('[aria-label="基线交付模板"]',template.id)
 await click('预览固定基线交付');assert(await waitFor(page,'document.querySelector(\'[aria-label="交付预览"]\')?.textContent.includes("冻结的中文控制器")'))
 check('Delivery preview uses the frozen query and model after live changes',await run(()=>!document.querySelector('[aria-label="交付预览"]').textContent.includes('工作模型后续修改')))
 for(const format of ['DOCX','XLSX']){await click('下载基线 '+format);const files=await poll(()=>readdir(out),files=>files.some(file=>file===`中文工程交付-rev${baseline.revision}.${format.toLowerCase()}`));const bytes=await readFile(join(out,files.find(f=>f===`中文工程交付-rev${baseline.revision}.${format.toLowerCase()}`)));check('The UI generates a real '+format+' file',bytes.length>3000&&bytes[0]===0x50&&bytes[1]===0x4b)}
 await run(()=>[...document.querySelectorAll('summary')].find(s=>s.textContent.startsWith('分页图册 / PDF')).click())
 await fill('[aria-label="分页图册图表"]',[bdd.id]);await fill('[aria-label="图册分页方式"]','scale');await fill('[aria-label="图册比例"]','200');await click('生成分页图册')
 assert(await waitFor(page,'!!document.querySelector(\'iframe[title="分页图册预览"]\')?.contentDocument?.querySelector(".page")'))
 const result=await run(()=>{const d=document.querySelector('iframe[title="分页图册预览"]').contentDocument;return {pages:d.querySelectorAll('.page').length,text:d.body.textContent,links:d.querySelectorAll('svg a[href*="baseline="]').length}})
 check('A3/A4 atlas tiles a wide frozen diagram and retains Chinese model links',result.pages>1&&result.text.includes('冻结的中文控制器')&&result.links>0)
 await page.screenshot('engineering-delivery')
 await run(()=>[...document.querySelectorAll('button')].find(b=>b.textContent.trim()==='关闭'&&b.offsetParent!==null)?.click())
 await page.goto(APP+'?project='+project+'&kind=diagram&object='+bdd.id);assert(await waitFor(page,'document.querySelectorAll("svg [data-element-id]").length>=2'));await run(()=>[...document.querySelectorAll('button')].find(b=>b.textContent.trim()==='关闭'&&b.offsetParent!==null)?.click())
 const point=await run(()=>{const b=document.querySelector('svg [data-element-id="delivery-block"]').getBoundingClientRect();return {x:b.x+b.width/2,y:b.y+b.height/2}})
 await page.call('Input.dispatchMouseEvent',{type:'mousePressed',button:'left',clickCount:1,...point});await page.call('Input.dispatchMouseEvent',{type:'mouseReleased',button:'left',clickCount:1,...point});await sleep(80)
 assert(await waitFor(page,'!!document.querySelector(\'svg [data-element-id="delivery-block"][data-canvas-selected="true"]\')'))
 await click('文件');await click('选区与高清导出…');await fill('[aria-label="图形导出范围"]','selection');await fill('[aria-label="图形导出格式"]','svg');await click('导出所选范围')
 const selected=await poll(()=>readdir(out),files=>files.some(f=>f.endsWith('-选区.svg')));const svg=await readFile(join(out,selected.find(f=>f.endsWith('-选区.svg'))),'utf8')
 check('Selection export omits other symbols, frame and interaction handles',svg.includes('工作模型后续修改')&&!svg.includes('远端模块')&&!svg.includes('data-export="omit"'))
 model=await api('model');const beforeSize=model.notations.find(n=>n.elementId==='delivery-block')
 await click('编辑');await click('按内容调整尺寸');await poll(()=>api('model'),m=>m.revision>model.revision)
 const sized=await api('model'),afterSize=sized.notations.find(n=>n.elementId==='delivery-block')
 check('Content sizing changes notation geometry without altering semantic data',sized.elements.find(e=>e.id==='delivery-block').name==='工作模型后续修改'&&(afterSize.width!==beforeSize.width||afterSize.height!==beforeSize.height))
 await cmd('UPDATE_PROPERTY',{id:'delivery-rel',key:'style:'+bdd.id,value:{labelOffsetX:'80',labelOffsetY:'30',lineColor:'#2468AC'}})
 await page.goto(APP+'?project='+project+'&kind=relationship&object=delivery-rel');await run(()=>[...document.querySelectorAll('button')].find(b=>b.textContent.trim()==='关闭'&&b.offsetParent!==null)?.click());await click('样式');await click('标签位置复位')
 await poll(()=>api('model'),m=>!m.relationships.find(r=>r.id==='delivery-rel').properties['style:'+bdd.id].labelOffsetX)
 check('Label reset keeps the rest of the per-diagram line style',(await api('model')).relationships.find(r=>r.id==='delivery-rel').properties['style:'+bdd.id].lineColor==='#2468AC')
 check('No runtime exceptions',page.events.filter(e=>e.startsWith('exception:')).length===0)
}catch(error){await page.screenshot('engineering-delivery-failed').catch(()=>{});console.error(error);console.error(await run(()=>document.querySelector('[role=alert]')?.textContent??document.body.innerText.slice(-1100)).catch(()=>''));process.exitCode=1}finally{page.close()}
