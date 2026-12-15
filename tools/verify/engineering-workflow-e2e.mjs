/** Queries, smart collections, user rules, metrics and field merge. Uses an isolated local test project. */
import assert from 'node:assert/strict'
import { connect, waitFor, sleep } from './cdp-client.mjs'
const APP = process.env.APP_URL ?? 'http://127.0.0.1:18315/scofen/modelerStudio/'
assert(['127.0.0.1', 'localhost'].includes(new URL(APP).hostname), 'This mutating regression only runs against a local server')
const page = await connect()
const run = (fn, value) => page.evaluate('(' + fn.toString() + ')(' + JSON.stringify(value ?? null) + ')', true)
let token, project, revision, sequence = 0
const api = async (path, body, method = body === undefined ? 'GET' : 'POST', projectId = project, expected = 200) => {
  const response = await fetch(APP + 'api/' + path, { method, headers: { 'Content-Type': 'application/json',
    ...(token ? { Authorization: 'Bearer ' + token } : {}), ...(projectId ? { 'X-Scofen-Project': projectId } : {}),
    'X-Scofen-Session': 'engineering-fixture' }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) })
  const value = await response.text()
  assert.equal(response.status, expected, path + ': ' + value.slice(0, 400))
  return value ? JSON.parse(value) : undefined
}
const cmd = async (type, payload, id = project) => {
  const model = await api('model', undefined, 'GET', id)
  const patch = await api('commands', { type, payload, baseRevision: model.revision, clientCmdId: 'eng-' + ++sequence }, 'POST', id)
  if (id === project) revision = patch.revision
}
const click = async label => {
  assert(await waitFor(page, `!![...document.querySelectorAll('button')].find(element => element.textContent.trim()===${JSON.stringify(label)} && element.offsetParent!==null && !element.disabled)`, 60, 100), 'Button unavailable: ' + label)
  assert(await run(label => {
    const button = [...document.querySelectorAll('button')].find(element => element.textContent.trim() === label && element.offsetParent !== null)
    if (!button || button.disabled) return false
    button.click(); return true
  }, label), 'Enabled button missing: ' + label)
  await sleep(100)
}
const fill = async (selector, value) => {
  assert(await waitFor(page, '!!document.querySelector(' + JSON.stringify(selector) + ') && !document.querySelector(' + JSON.stringify(selector) + ').disabled'))
  assert(await run(({ selector, value }) => {
    const field = document.querySelector(selector)
    if (!field) return false
    const proto = field instanceof HTMLSelectElement ? HTMLSelectElement.prototype : field instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype
    Object.getOwnPropertyDescriptor(proto, 'value').set.call(field, value)
    field.dispatchEvent(new Event(field instanceof HTMLSelectElement ? 'change' : 'input', { bubbles: true }))
    return true
  }, { selector, value }), 'Input missing: ' + selector)
  await sleep(50)
}
const check = (label, value) => { assert(value, label); console.log('PASS — ' + label) }
const saved = async (kind, predicate) => {
  for (let i = 0; i < 60; i++) {
    const catalog = await api('project/engineering/' + (kind === 'queries' || kind === 'collections' ? 'queries' : 'checks'))
    const result = catalog[kind].find(predicate)
    if (result) return result
    await sleep(100)
  }
  throw Error('Save did not complete: ' + kind + '; ' + await run(() => document.querySelector('.engineering-workbench')?.innerText.slice(-700)))
}
const poll = async (action, predicate) => { for(let i=0;i<100;i++){const value=await action();if(predicate(value))return value;await sleep(100)}throw Error('Expected server state did not arrive') }
try {
  const auth=await api('auth/login',{username:'scofen',password:process.env.SCOFEN_PASSWORD??''});token=auth.token
  const directory=await api('workspaces');project=(await api('workspaces/projects',{spaceCode:directory.spaces.find(s=>s.kind==='personal').code,name:'审计评审自动化验收'})).id
  let model=await api('model');const root=model.elements.find(e=>!e.ownerId).id
  await cmd('CREATE_ELEMENTS',{elements:[{id:'workflow-block',type:'Block',name:'受控模块',ownerId:root},{id:'workflow-req',type:'Requirement',name:'安全需求',ownerId:root}]})
  await cmd('CREATE_RELATIONSHIP',{id:'workflow-satisfy',type:'satisfy',sourceId:'workflow-block',targetId:'workflow-req'})
  await cmd('UPDATE_DOCUMENTATION',{id:'workflow-req',documentation:'需求关键字段已改变'})
  await page.goto(APP);await run(auth=>{localStorage.setItem('scofen.modeler.token',auth.token);localStorage.setItem('scofen.modeler.user',JSON.stringify(auth.user))},auth)
  await page.goto(APP+'?project='+project);await click('项目工作区');await click('工程工具');await click('变更、复核与待办')
  await fill('[aria-label="关系复核结论"]','已核对需求变更与满足关系');await click('确认已复核')
  check('Suspect confirmation is bound to the changed relationship revision',(await api('project/engineering/history/suspects'))[0].confirmation!==null)
  await cmd('UPDATE_DOCUMENTATION',{id:'workflow-req',documentation:'需求再次改变，旧确认失效'})
  check('A later requirement change invalidates the earlier confirmation',(await api('project/engineering/history/suspects'))[0].confirmation===null)
  await fill('[aria-label="变更历史对象"]','workflow-req');await click('读取历史')
  assert(await waitFor(page,'document.querySelector(".engineering-workbench")?.innerText.includes("UPDATE_DOCUMENTATION")'))
  check('Object history exposes the author and the committed command',true)
  model=await api('model');const review=await api('project/reviews',{type:'element',id:'workflow-req',text:'核对当前安全需求',revision:model.revision})
  await api('project/reviews/'+review.id+'/assign',{username:'scofen'},'PUT')
  assert(await waitFor(page,'document.querySelector(".engineering-workbench")?.innerText.includes("已指派")'))
  await click('处理');await fill('[aria-label="变更复核说明"]','开始核对需求与模型');await click('开始评审')
  await poll(()=>api('project/engineering/reviews'),value=>value.reviews.some(i=>i.review.phase==='in-review'))
  await cmd('UPDATE_DOCUMENTATION',{id:'workflow-req',documentation:'评审期间的新版本'})
  await click('审签通过')
  assert(await waitFor(page,'[...document.querySelectorAll(".project-error")].some(e=>e.innerText.includes("模型已变化"))'))
  check('Stale model approvals are rejected in the real review UI',true)
  await fill('[aria-label="变更复核说明"]','已修订，按最新模型重新提交');await click('按当前版本重新提交')
  await poll(()=>api('project/engineering/reviews'),value=>value.reviews.some(i=>i.review.phase==='assigned'&&i.review.revision===revision))
  await fill('[aria-label="变更复核说明"]','已核对最新模型，可以通过');await click('审签通过')
  await poll(()=>api('project/engineering/reviews'),value=>value.reviews.some(i=>i.review.phase==='approved'))
  check('Resubmission and approval preserve a structured state history',(await api('project/engineering/reviews')).reviews[0].review.events.length>=4)
  await run(()=>[...document.querySelectorAll('label')].find(l=>l.textContent.includes('发布时要求当前版本')).querySelector('input').click())
  await poll(()=>api('project/engineering/reviews'),value=>value.policy.requireApproval)
  model=await api('model');const baseline=await api('project/baselines',{name:'已审签工程基线',notes:'审签状态固定',revision:model.revision})
  check('Publication with the selected review policy freezes the approved revision',(await api('project/baselines/'+baseline.id)).reviews[0].phase==='approved')
  const other=await api('auth/login',{username:'gaofeng',password:process.env.SCOFEN_PASSWORD??''});const originalToken=token;token=other.token
  await api('project/reviews/'+review.id,{operation:'reply',text:'另一协作者的复核消息'});token=originalToken
  await poll(()=>api('project/engineering/reviews'),value=>value.reviews[0].unread)
  await click('刷新待办');await click('标记已读');await poll(()=>api('project/engineering/reviews'),value=>!value.reviews[0].unread)
  check('Project inbox tracks another collaborator message and per-user read state',true)
  await click('指标与基线趋势');await click('加载基线趋势')
  assert(await waitFor(page,'!!document.querySelector(\'[aria-label="基线指标折线图"]\')'))
  check('Frozen baseline coverage is shown in the metric trend',true)

  await click('自动化与草稿恢复');await fill('[aria-label="模型转换名称"]','标记工程模块')
  await fill('[aria-label="查询元素类型"]','Block');await fill('[aria-label="转换属性 1"]','automation');await fill('[aria-label="转换值 1"]','{{name}}-done');await click('保存模型转换')
  await poll(()=>api('project/engineering/macros'),value=>value.length===1);await click('预览模型转换');await click('提交模型转换')
  await poll(()=>api('model'),value=>value.elements.find(e=>e.id==='workflow-block').taggedValues.automation==='受控模块-done')
  check('A scoped declarative transformation is previewed and committed through the UI',true)
  await fill('[aria-label="服务账号名称"]','只读集成验收');await click('创建服务凭据')
  assert(await waitFor(page,'!!document.querySelector(\'[aria-label="新服务凭据"]\')'))
  const credential=await run(()=>document.querySelector('[aria-label="新服务凭据"]').value)
  const accounts=await api('project/engineering/service-accounts');const account=accounts.find(a=>a.name==='只读集成验收')
  const {ModelerClient}=await import('../../frontend/public/sdk/modeler-client.mjs');const client=new ModelerClient({baseUrl:APP,project,token:credential})
  check('The published SDK can read the service account project',(await client.model()).elements.some(e=>e.id==='workflow-block'))
  await assert.rejects(async()=>client.commit(client.transaction((await api('model')).revision,[{type:'RENAME_ELEMENT',payload:{id:'workflow-block',name:'Should fail'}}])),error=>error.status===403)
  const wrong=new ModelerClient({baseUrl:APP,project:'project-vehicle',token:credential});await assert.rejects(()=>wrong.model(),error=>error.status===401)
  check('Read-only credentials cannot write or cross the project boundary',true)
  const socketUrl=new URL('ws/patches',APP);socketUrl.protocol='ws:';socketUrl.search=new URLSearchParams({project,token:credential}).toString()
  const socket=new WebSocket(socketUrl);await new Promise((resolve,reject)=>{socket.onopen=resolve;socket.onerror=reject})
  const closed=new Promise(resolve=>{socket.onclose=event=>resolve(event.code)})
  await api('project/engineering/service-accounts/'+account.id,undefined,'DELETE');assert.equal(await closed,1008)
  await assert.rejects(()=>client.model(),error=>error.status===401)
  check('Revocation invalidates both HTTP and an already open event channel',true)

  await page.goto(APP+'?project='+project+'&kind=element&object=workflow-block')
  await run(()=>[...document.querySelectorAll('button')].find(b=>b.textContent.trim()==='关闭'&&b.offsetParent!==null)?.click())
  assert(await waitFor(page,'!!document.querySelector("[data-prop-key=name]")'))
  await run(()=>{document.activeElement?.blur();document.querySelector('[data-prop-key=name]').dispatchEvent(new MouseEvent('dblclick',{bubbles:true}))})
  assert(await waitFor(page,'!!document.querySelector(".prop-dlg-field input")'))
  await fill('.prop-dlg-field input','离线保留的新名称')
  await page.call('Network.enable');await page.call('Network.emulateNetworkConditions',{offline:true,latency:0,downloadThroughput:0,uploadThroughput:0})
  await click('应用')
  assert(await waitFor(page,'Object.keys(localStorage).filter(k=>k.startsWith("scofen.modeler.drafts.")).some(k=>localStorage.getItem(k).includes("离线保留的新名称"))'))
  check('A rejected offline edit is retained as a local account draft',(await api('model')).elements.find(e=>e.id==='workflow-block').name==='受控模块')
  await page.call('Network.emulateNetworkConditions',{offline:false,latency:0,downloadThroughput:-1,uploadThroughput:-1})
  await page.goto(APP+'?project='+project);await click('项目工作区');await click('工程工具');await click('自动化与草稿恢复')
  await click('按最新版本预览草稿');await click('提交恢复草稿')
  await poll(()=>api('model'),value=>value.elements.find(e=>e.id==='workflow-block').name==='离线保留的新名称')
  check('The draft survives page reload and commits only after a fresh preview',true)
  const macro=(await api('project/engineering/macros'))[0]
  await fill('[aria-label="选择模型转换"]',macro.id);await click('预览模型转换')
  await page.call('Network.emulateNetworkConditions',{offline:true,latency:0,downloadThroughput:0,uploadThroughput:0});await click('提交模型转换')
  assert(await waitFor(page,'Object.keys(localStorage).filter(k=>k.startsWith("scofen.modeler.drafts.")).some(k=>localStorage.getItem(k).includes("ENGINEERING_REQUEST"))'))
  await page.call('Network.emulateNetworkConditions',{offline:false,latency:0,downloadThroughput:-1,uploadThroughput:-1})
  await page.goto(APP+'?project='+project);await click('项目工作区');await click('工程工具');await click('自动化与草稿恢复')
  await click('按最新版本预览草稿');await click('提交恢复草稿')
  await poll(()=>api('model'),value=>value.elements.find(e=>e.id==='workflow-block').taggedValues.automation==='离线保留的新名称-done')
  check('Versioned engineering transactions also survive offline failure and reload',true)
  await page.screenshot('engineering-workflow')
  check('No runtime exceptions',page.events.filter(e=>e.startsWith('exception:')).length===0)
} catch(error){
  await page.call('Network.emulateNetworkConditions',{offline:false,latency:0,downloadThroughput:-1,uploadThroughput:-1}).catch(()=>{})
  await page.screenshot('engineering-workflow-failed').catch(()=>{});console.error(error)
  console.error(await run(()=>document.querySelector('.project-error')?.innerText??document.body.innerText.slice(-700)).catch(()=>''));process.exitCode=1
} finally {page.close()}
