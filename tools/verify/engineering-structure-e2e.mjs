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
try {
  const auth = await api('auth/login', { username: 'scofen', password: process.env.SCOFEN_PASSWORD ?? '' }); token = auth.token
  const directory = await api('workspaces')
  project = (await api('workspaces/projects', { spaceCode: directory.spaces.find(s => s.kind === 'personal').code, name: '结构与项目策略验收' })).id
  let model = await api('model'); const root = model.elements.find(e => !e.ownerId).id
  await cmd('CREATE_ELEMENTS', { elements: [
    { id: 'class-a', type: 'Class', name: '源类', ownerId: root },
    { id: 'class-b', type: 'Class', name: '目标类', ownerId: root },
    { id: 'property-a', type: 'Property', name: '待移动属性', ownerId: 'class-a', properties: { type: 'class-b' } },
  ] })
  await page.goto(APP)
  await run(auth => { localStorage.setItem('scofen.modeler.token', auth.token); localStorage.setItem('scofen.modeler.user', JSON.stringify(auth.user)) }, auth)
  await page.goto(APP + '?project=' + project)
  await click('项目工作区'); await click('工程工具'); await click('结构与受控重构')
  await fill('[aria-label="重构对象筛选"]', '待移动属性')
  await run(() => document.querySelector('[aria-label="重构选择 待移动属性"]').click())
  await fill('[aria-label="重构目标"]', 'class-b')
  await click('预览重构')
  assert(await waitFor(page, '!!document.querySelector(\'[aria-label="结构修改预览"]\')'))
  check('Refactoring preview preserves the canonical model', (await api('model')).elements.find(e => e.id === 'property-a').ownerId === 'class-a')
  const before = (await api('model')).revision
  await click('提交结构修改')
  for(let i=0;i<80&&(await api('model')).revision===before;i++)await sleep(100)
  check('The UI commits a checked ownership move in one revision', (await api('model')).elements.find(e => e.id === 'property-a').ownerId === 'class-b')
  await click('关闭')
  await page.call('Input.dispatchKeyEvent', { type: 'keyDown', key: 'z', code: 'KeyZ', modifiers: 2, windowsVirtualKeyCode: 90 })
  await page.call('Input.dispatchKeyEvent', { type: 'keyUp', key: 'z', code: 'KeyZ', modifiers: 2, windowsVirtualKeyCode: 90 })
  for(let i=0;i<80&&(await api('model')).elements.find(e => e.id === 'property-a').ownerId!=='class-a';i++)await sleep(100)
  check('A single undo restores ownership and reference identity', (await api('model')).elements.find(e => e.id === 'property-a').ownerId === 'class-a')
  model = await api('model')
  await api('commands', { type: 'UPDATE_PROPERTY', payload: { id: 'property-a', key: 'type', value: root }, baseRevision: model.revision, clientCmdId: 'invalid-classifier' }, 'POST', project, 400)
  check('An invalid classifier reference is rejected without writing', (await api('model')).revision === model.revision)

  await click('项目工作区'); await click('工程工具'); await click('结构与受控重构')
  await fill('[aria-label="重构对象筛选"]', '源类')
  await run(() => document.querySelector('[aria-label="重构选择 源类"]').click())
  await fill('[aria-label="新元素类型"]', 'OPERATION'); await fill('[aria-label="新元素名称"]', '智能创建操作')
  await click('预览智能创建'); await click('提交结构修改')
  for(let i=0;i<80&&!(await api('model')).elements.some(e => e.name==='智能创建操作');i++)await sleep(100)
  check('Smart creation honors the selected classifier context', (await api('model')).elements.find(e => e.name === '智能创建操作').ownerId === 'class-a')

  await click('画布、编号与默认值')
  // The enclosing fieldset stays disabled until the project settings have loaded.
  assert(await waitFor(page, '!!document.querySelector(\'[aria-label="显示网格"]:enabled\')'))
  await run(() => document.querySelector('[aria-label="显示网格"]').click())
  await fill('[aria-label="gridSize"]', '25'); await click('保存画布选项')
  for(let i=0;i<80&&(await api('project/engineering/authoring')).options.gridSize!==25;i++)await sleep(100)
  check('Project canvas options persist on the server', (await api('project/engineering/authoring')).options.gridSize === 25)
  await fill('[aria-label="编号方案名称"]', '系统业务号')
  await fill('[aria-label="查询元素类型"]', 'Block')
  await run(() => document.querySelector('[aria-label="创建时自动编号"]').click())
  await click('保存编号方案')
  for(let i=0;i<80&&!(await api('project/engineering/authoring')).numbering.length;i++)await sleep(100)
  await cmd('CREATE_ELEMENTS', { elements: [
    { id: 'block-a', type: 'Block', name: '系统一', ownerId: root },
    { id: 'block-b', type: 'Block', name: '系统二', ownerId: root },
  ] })
  model = await api('model')
  check('Normal bulk creation receives unique automatic business numbers', model.elements.find(e => e.id === 'block-a').taggedValues.code === 'M-001' && model.elements.find(e => e.id === 'block-b').taggedValues.code === 'M-002')
  assert(await waitFor(page, 'document.querySelector("[data-model-revision]")?.dataset.modelRevision === ' + JSON.stringify(String(model.revision))))
  await fill('[aria-label="项目模板名称"]', '系统工程起步模板'); await click('保存模板新版本')
  for(let i=0;i<80&&!(await api('project/engineering/templates')).length;i++)await sleep(100)
  const template = (await api('project/engineering/templates'))[0]
  check('Template freezes all authoring configurations', (await api('project/engineering/templates/' + template.id)).configuration['engineering-numbering'].length === 1)
  await fill('[aria-label="模板创建项目名称"]', '模板独立副本')
  await click('从模板创建独立项目')
  assert(await waitFor(page, 'location.search.includes("project=") && !location.search.includes(' + JSON.stringify(project) + ')'))
  const cloned = await run(() => new URLSearchParams(location.search).get('project'))
  check('Creating from a template copies configuration into a separate project', (await api('project/engineering/authoring', undefined, 'GET', cloned)).numbering.length === 1)
  await cmd('RENAME_ELEMENT', { id: 'block-a', name: '副本内修改' }, cloned)
  check('Template instances are independent of the source project', (await api('model')).elements.find(e => e.id === 'block-a').name === '系统一')
  check('Template origin retains its immutable source version', (await api('project/engineering/templates/origin', undefined, 'GET', cloned)).version === 1)

  const kinds = await api('metamodel/diagrams')
  check('Class, component and deployment each expose their own diagram specification', ['class','component','deployment'].every(code => kinds.some(k => k.code === code)))
  await page.goto(APP + '?project=' + project + '&kind=diagram&object=d-bdd')
  assert(await waitFor(page, '!!document.querySelector("[data-authoring-grid]")'))
  check('Saved project grid appears on the real canvas', true)
  const exported = await api('exchange/scofen.json')
  check('Presentation aids are not materialized as model elements', !exported.elements?.some(e => e.id === 'authoring-grid'))
  await page.screenshot('engineering-structure')
  check('No runtime exceptions', page.events.filter(item => item.startsWith('exception:')).length === 0)
} catch(error) {
  await page.screenshot('engineering-structure-failed').catch(() => {})
  console.error(error)
  console.error(await run(() => document.querySelector('.project-error')?.innerText ?? document.body.innerText.slice(-700)).catch(() => ''))
  process.exitCode=1
} finally {page.close()}
