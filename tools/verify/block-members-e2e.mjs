/** Block palette and member rendering in an isolated local fixture. */
import assert from 'node:assert/strict'
import { connect, waitFor } from './cdp-client.mjs'

const app = new URL(process.env.APP_URL ?? 'http://127.0.0.1:18080/')
assert.ok(['localhost', '127.0.0.1'].includes(app.hostname), 'Use a local test instance')
const password = process.env.SCOFEN_PASSWORD ?? ''
let token = ''
let projectId = ''
let revision = 0

async function api(path, payload, project = projectId) {
  const response = await fetch(new URL(path, app), {
    ...(payload ? { method: 'POST', body: JSON.stringify(payload) } : {}),
    headers: {
      'Content-Type': 'application/json',
      'X-Scofen-Session': 'block-members-regression',
      ...(token ? { Authorization: 'Bearer ' + token } : {}),
      ...(project ? { 'X-Scofen-Project': project } : {}),
    },
  })
  const body = await response.json()
  assert.ok(response.ok, `${path}: HTTP ${response.status} ${JSON.stringify(body)}`)
  return body
}

async function command(type, payload) {
  const patch = await api('api/commands', { type, payload, baseRevision: revision, clientCmdId: `block-${type}-${revision}` })
  revision = patch.revision
}

const session = await api('api/auth/login', { username: 'scofen', password })
token = session.token
const directory = await api('api/workspaces')
const space = directory.spaces.find(item => item.kind === 'personal')
assert.ok(space)
const project = await api('api/workspaces/projects', { spaceCode: space.code, name: '块成员回归 ' + Date.now() }, space.code)
projectId = project.id
const model = await api('api/model')
revision = model.revision
const owner = model.elements.find(element => !element.ownerId).id
const diagramId = 'block-members-fixture'
const block = 'b-members'
const tight = 'b-tight'
const clean = 'b-default'
const longName = 'operationWithANameLongEnoughToNeedMoreWidthForTheCompleteSignature'
const row = (id, type, name, ownerId, properties = {}) => ({
  id, type, name, ownerId, properties, stereotypes: [], documentation: '',
})
await command('CREATE_ELEMENTS', {
  elements: [
    row(block, 'Block', '系统控制', owner, { ownedOperation: ['b-op-0'] }),
    row(tight, 'Block', '紧凑块', owner),
    row(clean, 'Block', '默认块', owner),
    row('b-number', 'DataType', '读数', owner),
    row('b-value', 'ValueProperty', 'sample', block, { type: 'b-number', lower: '0', upper: '*', defaultValue: '0' }),
    row('b-port', 'Port', 'status', block, { type: 'b-number' }),
    ...Array.from({ length: 7 }, (_, i) => row(`b-op-${i}`, 'Operation', i ? `execute${i}() : void [L${i}]` : 'configure', block)),
    row('b-input', 'Parameter', 'input', 'b-op-0', { direction: 'in', type: 'b-number' }),
    row('b-result', 'Parameter', 'result', 'b-op-0', { direction: 'return', type: 'b-number' }),
    ...Array.from({ length: 7 }, (_, i) => row(`b-tight-${i}`, 'Operation', i ? `action${i}` : longName, tight)),
  ],
})
await command('CREATE_DIAGRAM', { id: diagramId, kind: 'bdd', name: '块成员回归', ownerId: owner, elementIds: [block, tight, clean] })
await command('SET_NOTATIONS', {
  items: [
    { diagramId, elementId: block, x: 70, y: 80, width: 380, height: 240 },
    { diagramId, elementId: tight, x: 560, y: 80, width: 125, height: 80 },
    { diagramId, elementId: clean, x: 70, y: 380, width: 190, height: 85 },
  ],
})
const notations = (await api('api/model')).notations
await command('SET_NOTATION_STYLE', {
  items: [
    { notationId: notations.find(item => item.elementId === block).id, style: { fill: '#E8F1FB', stroke: '#496982' } },
    { notationId: notations.find(item => item.elementId === tight).id, style: { fill: '#E8F1FB', stroke: '#806450' } },
  ],
})

const page = await connect()
try {
  await page.goto(app.href)
  await page.evaluate(`localStorage.setItem('scofen.modeler.token', ${JSON.stringify(token)});
    localStorage.setItem('scofen.modeler.user', ${JSON.stringify(JSON.stringify(session.user))});`)
  const url = new URL(app)
  url.search = new URLSearchParams({ project: projectId, kind: 'diagram', object: diagramId })
  await page.goto(url.href)
  const selector = id => '.canvas svg g.node[data-element-id="' + id + '"]'
  const shape = id => page.evaluate(`(()=>{
    const node=document.querySelector(${JSON.stringify(selector(id))})
    if(!node)return null
    const rect=node.querySelector('rect')
    const rows=[...node.querySelectorAll('text.node-child')].map(text=>({
      label:[...text.childNodes].filter(child=>child.nodeType===3).map(child=>child.textContent).join('').trim(),
      title:text.querySelector('title')?.textContent,
    }))
    return {fill:rect.getAttribute('fill'),stroke:rect.getAttribute('stroke'),rows}
  })()`)
  assert.ok(await waitFor(page, `!!document.querySelector(${JSON.stringify(selector(block))})`))
  await page.evaluate(`document.querySelector('.project-dialog > header button')?.click()`)
  const full = await shape(block)
  assert.equal(full.fill, 'url(#hw-block)')
  assert.equal(full.stroke, '#ad9d85')
  assert.equal((await shape(clean)).fill, full.fill)
  assert.equal((await shape(tight)).stroke.toLowerCase(), '#806450')
  assert.equal((await shape(tight)).fill.toLowerCase(), '#e8f1fb')
  console.log('PASS — 默认块与旧配色块统一为米黄，单独定制的边框和填充保留')

  assert.equal(full.rows.length, 9)
  assert.ok(full.rows.some(item => item.label === 'sample : 读数 [0..*] = 0'))
  assert.ok(full.rows.some(item => item.label === 'status : 读数'))
  assert.ok(full.rows.some(item => item.label === 'configure(in input : 读数) : 读数'))
  assert.ok(full.rows.some(item => item.label === 'execute6() : void [L6]'))
  console.log('PASS — 高框展示 9 条成员，包含类型、多重性、默认值、参数及返回值')

  const small = await shape(tight)
  assert.ok(small.rows.some(item => item.label.startsWith('…') && item.title.includes(longName)))
  await page.evaluate(`document.querySelector('.diagram-zoom .tbi[title="适应窗口"]')?.click()`)
  const point = await page.evaluate(`(()=>{
    const r=document.querySelector(${JSON.stringify(selector(tight))}+' rect').getBoundingClientRect()
    return {x:r.left+r.width/2,y:r.top+r.height/2}
  })()`)
  await page.call('Input.dispatchMouseEvent', { ...point, type: 'mousePressed', button: 'left', clickCount: 1 })
  await page.call('Input.dispatchMouseEvent', { ...point, type: 'mouseReleased', button: 'left', clickCount: 1 })
  await page.evaluate(`[...document.querySelectorAll('.menubar .mb-btn')].find(button=>button.textContent.trim()==='编辑')?.click()`)
  assert.ok(await waitFor(page, `(()=>{
    const item=[...document.querySelectorAll('.mb-drop button')].find(button=>button.textContent.includes('按内容调整尺寸'))
    if(!item||item.disabled)return false
    item.click(); return true
  })()`))
  assert.ok(await waitFor(page, `document.querySelectorAll(${JSON.stringify(selector(tight) + ' text.node-child')}).length===7`))
  assert.ok((await shape(tight)).rows.some(item => item.label === longName + '()'))
  console.log('PASS — 窄框保留完整悬浮提示，按内容调整后展示所有条目的完整文本')
} finally {
  page.close()
}
