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
  const auth = await api('auth/login', { username: 'scofen', password: process.env.SCOFEN_PASSWORD ?? '' })
  token = auth.token
  const directory = await api('workspaces')
  project = (await api('workspaces/projects', { spaceCode: directory.spaces.find(item => item.kind === 'personal').code, name: '工程工具验收' })).id
  const initial = await api('model'); revision = initial.revision
  const root = initial.elements.find(element => !element.ownerId).id
  await cmd('CREATE_ELEMENTS', { elements: [
    { id: 'eng-block', type: 'Block', ownerId: root, name: '受检系统' },
    { id: 'eng-port', type: 'Port', ownerId: 'eng-block', name: '未定义输入' },
  ] })
  await page.goto(APP)
  await run(auth => { localStorage.setItem('scofen.modeler.token', auth.token); localStorage.setItem('scofen.modeler.user', JSON.stringify(auth.user)) }, auth)
  await page.goto(APP + '?project=' + project)
  assert(await waitFor(page, "!![...document.querySelectorAll('button')].find(e=>e.textContent.trim()==='项目工作区')"))
  await click('项目工作区'); await click('工程工具')
  assert(await waitFor(page, "!!document.querySelector('[aria-label=\"查询名称\"]')"))
  await fill('[aria-label="查询名称"]', '可复用的块查询')
  await fill('[aria-label="查询元素类型"]', 'Block')
  await click('运行查询')
  assert(await waitFor(page, "document.querySelector('.engineering-results')?.innerText.includes('受检系统')"))
  await click('保存查询')
  const query = await saved('queries', item => item.name === '可复用的块查询')
  check('Query builder saves and executes the declarative query', (await api('project/engineering/queries/' + query.id + '/result')).ids.includes('eng-block'))

  await click('选择全部结果')
  await run(() => {
    const label = [...document.querySelectorAll('.engineering-workbench label')].find(label => label.textContent.startsWith('智能包名称'))
    const field = label.querySelector('input'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(field, '常用系统')
    field.dispatchEvent(new Event('input', { bubbles: true }))
  })
  await click('加入选中查询结果'); await click('保存智能包')
  const collection = await saved('collections', item => item.name === '常用系统')
  check('Smart collection preserves semantic ownership', (await api('project/engineering/collections/' + collection.id + '/members')).result.ids.includes('eng-block')
    && (await api('model')).elements.find(item => item.id === 'eng-block').ownerId === root)

  await click('自定义规则')
  await fill('[aria-label="规则名称"]', '输入必须有说明')
  await fill('[aria-label="查询元素类型"]', 'Port')
  await fill('[aria-label="条件 1 属性"]', 'documentation')
  await fill('[aria-label="规则问题说明"]', '请填写输入端口说明')
  await click('保存规则')
  const rule = await saved('rules', item => item.name === '输入必须有说明')
  await click('执行自定义规则')
  assert(await waitFor(page, "document.querySelector('.engineering-workbench')?.innerText.includes('请填写输入端口说明')"))
  check('User-defined rule identifies the intended model object', (await api('project/engineering/rules/check')).findings.some(item => item.issue.targetId === 'eng-port'))
  await api('project/engineering/rules', { ...rule, severity: 'error', fix: { property: 'documentation', value: '已登记端口说明' } }, 'PUT')
  await api('project/baselines', { name: 'Must fail', notes: '', revision }, 'POST', project, 400)
  check('Unresolved error rules prevent baseline publication', true)
  await click('执行自定义规则')
  await click('预览修复')
  assert(await waitFor(page, "document.querySelector('.engineering-workbench')?.innerText.includes('应用修复（可撤销）')"))
  const beforeRepair = (await api('model')).revision
  await click('应用修复（可撤销）')
  for (let i = 0; i < 80 && (await api('model')).revision === beforeRepair; i++) await sleep(100)
  let model = await api('model'); revision = model.revision
  check('Rule repair preview applies one revision and clears the violation', revision === beforeRepair + 1
    && model.elements.find(item => item.id === 'eng-port').documentation === '已登记端口说明'
    && !(await api('project/engineering/rules/check')).findings.length)

  await click('指标与基线趋势')
  await run(() => {
    const field = [...document.querySelectorAll('.engineering-workbench label')].find(label => label.textContent.startsWith('指标名称')).querySelector('input')
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(field, '块数量'); field.dispatchEvent(new Event('input', { bubbles: true }))
  })
  await fill('[aria-label="查询元素类型"]', 'Block')
  await click('保存指标'); await saved('metrics', item => item.name === '块数量')
  await click('计算指标')
  assert(await waitFor(page, "document.querySelector('.engineering-workbench tbody')?.innerText.includes('块数量')"))
  check('Metric editor calculates from the shared query engine', (await api('project/engineering/metrics/result')).values.find(item => item.name === '块数量').value === 1)
  await click('共享样式与图例')
  await fill('[aria-label="共享样式名称"]', '系统浅蓝')
  await fill('[aria-label="查询元素类型"]', 'Block')
  await run(() => document.querySelector('[aria-label="启用填充色"]').click())
  await fill('[aria-label="填充色"]', '#abcdee')
  await click('保存共享样式')
  assert(await waitFor(page, "document.querySelector('.engineering-workbench')?.innerText.includes('共享样式已保存')"))
  check('Conditional shared style is editable through the product UI', (await api('project/engineering/styles/resolved')).nodes['eng-block'].fill === '#abcdee')
  const baseline = await api('project/baselines', { name: '工程基线', notes: '', revision })
  check('Baseline freezes query, rule and metric definitions', (await api('project/baselines/' + baseline.id)).configuration['engineering-rule'].length === 1)

  await click('关闭')
  await click('文件'); await click('新建通用表')
  assert(await waitFor(page, "!!document.querySelector('[aria-label=\"共用模型查询\"]')"))
  assert(await waitFor(page, `!!document.querySelector('[aria-label="共用模型查询"] option[value="q:${query.id}"]')`))
  await fill('[aria-label="共用模型查询"]', 'q:' + query.id)
  assert(await waitFor(page, "document.querySelectorAll('[data-table-view=generic] tbody [data-element-id]').length===1"))
  check('Generic table reuses the exact saved query result', await run(() => document.querySelector('[data-table-view=generic] tbody [data-element-id]')?.dataset.elementId === 'eng-block'))
  check('The same conditional style applies to property sheet rows', await run(() => getComputedStyle(document.querySelector('.property-sheet [data-element-id="eng-block"]')).backgroundColor === 'rgb(171, 205, 238)'))

  await cmd('CREATE_ELEMENT', { id: 'eng-block-2', type: 'Block', ownerId: root, name: '第二系统' })
  assert(await waitFor(page, "document.querySelectorAll('.property-sheet tbody [data-element-id]').length===2"))
  await run(() => {
    document.querySelector('.property-sheet-columns').parentElement.open = true
    for (const label of document.querySelectorAll('.property-sheet-columns label')) {
      const checkbox = label.querySelector('input')
      if (label.textContent.includes('元素类型') || label.textContent.includes('所属元素')) checkbox.click()
    }
  })
  const rowIds = await run(() => [...document.querySelectorAll('.property-sheet tbody tr')].map(row => row.dataset.elementId))
  const paste = async (row, column, text) => {
    assert(await waitFor(page, `!!document.querySelector('[data-sheet-row="${row}"][data-sheet-column="${column}"]')`))
    await run(({ row, column }) => {
    const cell = document.querySelector(`[data-sheet-row="${row}"][data-sheet-column="${column}"]`)
    cell.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0 }))
    }, { row, column })
    await sleep(60)
    return run(text => {
    const data = new DataTransfer(); data.setData('text/plain', text)
    document.querySelector('.property-sheet').dispatchEvent(new ClipboardEvent('paste', { bubbles: true, clipboardData: data }))
    }, text)
  }
  const beforePaste = await api('model')
  await paste(0, 0, 'Alpha\t"First\nline"\r\nBeta\tSecond')
  assert(await waitFor(page, "!!document.querySelector('[aria-label=\"批量属性修改预览\"]')"))
  check('Rectangle paste previews without modifying the model', (await api('model')).revision === beforePaste.revision)
  await click('提交全部修改')
  for (let i = 0; i < 80 && (await api('model')).revision === beforePaste.revision; i++) await sleep(100)
  const afterPaste = await api('model')
  check('Typed property sheet commits the complete rectangle in one revision', afterPaste.revision === beforePaste.revision + 1
    && afterPaste.elements.find(item => item.id === rowIds[0]).name === 'Alpha'
    && afterPaste.elements.find(item => item.id === rowIds[0]).documentation === 'First\nline'
    && afterPaste.elements.find(item => item.id === rowIds[1]).name === 'Beta')
  await run(() => document.querySelector('.property-sheet').focus())
  await page.call('Input.dispatchKeyEvent', { type: 'keyDown', key: 'z', code: 'KeyZ', modifiers: 2, windowsVirtualKeyCode: 90 })
  await page.call('Input.dispatchKeyEvent', { type: 'keyUp', key: 'z', code: 'KeyZ', modifiers: 2, windowsVirtualKeyCode: 90 })
  for (let i = 0; i < 80 && (await api('model')).revision === afterPaste.revision; i++) await sleep(100)
  const undone = await api('model')
  check('One undo restores the complete pasted rectangle', rowIds.every(id => undone.elements.find(item => item.id === id).name === beforePaste.elements.find(item => item.id === id).name))
  assert(await waitFor(page, "!document.querySelector('[data-query-pending]') && document.querySelector('.property-sheet tbody')?.innerText.includes('受检系统')"))
  await run(() => {
    document.querySelector('.property-sheet-columns').parentElement.open = true
    const label = [...document.querySelectorAll('.property-sheet-columns label')].find(label => label.textContent.includes('元素类型'))
    label.querySelector('input').click()
  })
  await paste(0, 2, 'Invalid element kind')
  assert(await waitFor(page, "[...document.querySelectorAll('.project-error')].some(item=>item.innerText.includes('只读'))"))
  check('Read-only cells reject the entire paste without a revision', (await api('model')).revision === undone.revision)

  const branch = await api('project/branches', { baseline: baseline.id, name: '字段合并验收' })
  await cmd('RENAME_ELEMENT', { id: 'eng-block', name: '主线名称' })
  await cmd('UPDATE_DOCUMENTATION', { id: 'eng-block', documentation: '分支说明' }, branch.id)
  const independent = await api('project/branches/' + branch.id + '/merge')
  check('Independent changes on the same object merge without conflict', independent.conflicts.length === 0)
  await cmd('RENAME_ELEMENT', { id: 'eng-block', name: '分支名称' }, branch.id)
  const conflicted = await api('project/branches/' + branch.id + '/merge')
  check('True conflict is isolated to one field', conflicted.conflicts.length === 1 && conflicted.conflicts[0].field === '/name')
  await click('项目工作区'); await click('基线与报告')
  assert(await waitFor(page, `!!document.querySelector('select option[value="${branch.id}"]')`))
  await fill(`select:has(option[value="${branch.id}"])`, branch.id)
  await click('预览三方合并')
  assert(await waitFor(page, "[...document.querySelectorAll('label')].some(item=>item.textContent.startsWith('此字段处理'))"))
  await run(() => {
    for (const field of [...document.querySelectorAll('label')].filter(label => label.textContent.startsWith('此字段处理')).map(label => label.querySelector('select'))) {
      Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(field, 'branch')
      field.dispatchEvent(new Event('change', { bubbles: true }))
    }
  })
  await click('提交合并')
  for (let i = 0; i < 80 && (await api('model')).elements.find(item => item.id === 'eng-block').name !== '分支名称'; i++) await sleep(100)
  model = await api('model')
  check('Chosen field and non-conflicting fields both survive branch merge', model.elements.find(item => item.id === 'eng-block').name === '分支名称'
    && model.elements.find(item => item.id === 'eng-block').documentation === '分支说明')
  await page.goto(APP + '?project=' + project)
  await click('项目工作区'); await click('工程工具')
  assert(await waitFor(page, "document.querySelector('[aria-label=\"保存的查询\"]')?.innerText.includes('可复用的块查询')"))
  await page.screenshot('engineering-analysis')
  check('Engineering definitions survive refresh', true)
  const diagram = model.diagrams.find(item => item.kind === 'bdd')
  await cmd('ADD_TO_DIAGRAM', { diagramId: diagram.id, elementId: 'eng-block', x: 160, y: 180 })
  await page.goto(APP + '?project=' + project + '&kind=diagram&object=' + diagram.id)
  assert(await waitFor(page, '!!document.querySelector(\'svg [data-element-id="eng-block"]\')'))
  check('Shared defaults appear on canvas without being materialized', await run(() => [...document.querySelectorAll('svg [data-element-id="eng-block"] [fill]')].some(node => node.getAttribute('fill') === '#abcdee'))
    && !(await api('model')).notations.find(item => item.elementId === 'eng-block').style.fill)
  await cmd('SET_NOTATION_STYLE', { items: [{ notationId: (await api('model')).notations.find(item => item.elementId === 'eng-block').id, style: { fill: '#ccddaa' } }] })
  assert(await waitFor(page, '[...document.querySelectorAll(\'svg [data-element-id="eng-block"] [fill]\')].some(node=>node.getAttribute("fill")==="#ccddaa")'))
  check('Local notation overrides win over shared styles', true)
  check('Baseline preview keeps its frozen style definitions', (await api('project/baselines/' + baseline.id)).styles.nodes['eng-block'].fill === '#abcdee')
  check('No runtime exceptions', page.events.filter(item => item.startsWith('exception:')).length === 0)
} catch (error) {
  await page.screenshot('engineering-analysis-failed').catch(() => {})
  console.error(error)
  console.error(await run(() => document.querySelector('.project-error')?.innerText ?? document.body.innerText.slice(-700)).catch(() => ''))
  process.exitCode = 1
} finally { page.close() }
