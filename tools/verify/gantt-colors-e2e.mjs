/** Isolated Gantt style regression. Run with run-engineering-suite.cjs. */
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
      'X-Scofen-Session': 'gantt-color-regression',
      ...(token ? { Authorization: 'Bearer ' + token } : {}),
      ...(project ? { 'X-Scofen-Project': project } : {}),
    },
  })
  const body = await response.json()
  assert.ok(response.ok, `${path}: HTTP ${response.status} ${JSON.stringify(body)}`)
  return body
}

async function command(type, payload) {
  const patch = await api('api/commands', { type, payload, baseRevision: revision, clientCmdId: `gantt-${type}-${revision}` })
  revision = patch.revision
}

const session = await api('api/auth/login', { username: 'scofen', password })
token = session.token
const directory = await api('api/workspaces')
const space = directory.spaces.find(item => item.kind === 'personal')
assert.ok(space)
const project = await api('api/workspaces/projects', { spaceCode: space.code, name: '甘特图颜色回归 ' + Date.now() }, space.code)
projectId = project.id
const model = await api('api/model')
revision = model.revision
const owner = model.elements.find(element => !element.ownerId).id
const diagramId = 'gantt-test'
const task = (id, name, ownerId, startDate, endDate = '2027-02-21') => ({
  id, name, ownerId, type: 'Package', stereotypes: ['ActualProject'],
  properties: { 'schedule:dates': { startDate, endDate } },
})
const elements = [
  task('one', 'O1 平台性能', owner, '2026-11-23'),
  task('two', 'O2 应用接入', owner, '2026-11-23'),
  task('three', 'O3 客户交付', owner, '2026-11-30'),
  task('four', 'O4 内核', owner, '2026-11-23'),
  task('child', 'KR 首次验收', 'three', '2026-12-01', '2026-12-31'),
  { ...task('mark', 'M1 评审', owner, '2027-01-01', '2027-01-01'),
    type: 'INSTANCE_SPECIFICATION', stereotypes: ['ActualProjectMilestone'] },
]
await command('CREATE_ELEMENTS', { elements })
await command('CREATE_DIAGRAM', { id: diagramId, kind: 'bdd', customTypeId: 'ext-uaf-project-roadmap',
  name: '交付计划', ownerId: owner, elementIds: elements.map(e => e.id) })
await command('CREATE_DIAGRAM', { id: 'detail', kind: 'bdd', customTypeId: 'ext-dodaf-pv2',
  name: '分项计划', ownerId: owner, elementIds: ['child'] })
const first = (await api('api/model')).notations.find(n => n.diagramId === diagramId && n.elementId === 'one')
await command('SET_NOTATION_STYLE', { items: [{ notationId: first.id, style: { fill: '#ffffff', strokeWidth: '2' } }] })

const page = await connect()
const open = async id => {
  const url = new URL(app)
  url.search = new URLSearchParams({ project: projectId, kind: 'diagram', object: id })
  await page.goto(url.href)
  assert.ok(await waitFor(page, "!!document.querySelector('.gantt-bar')"))
}
const click = async selector => {
  const element = 'document.querySelector(' + JSON.stringify(selector) + ')'
  assert.ok(await waitFor(page, element + ' && !' + element + '.disabled', 40, 100), selector)
  await page.evaluate(element + '.click()')
}
const bar = id => '.gantt-bar[data-element-id="' + id + '"]'
const expectColor = async (id, rgb) => {
  const actual = 'getComputedStyle(document.querySelector(' + JSON.stringify(bar(id)) + ')).backgroundColor'
  assert.ok(await waitFor(page, actual + ' === ' + JSON.stringify(rgb), 40, 100), id + ': ' + await page.evaluate(actual))
}
try {
  await page.call('Emulation.setDeviceMetricsOverride', { width: 2240, height: 1460, deviceScaleFactor: 1, mobile: false })
  await page.goto(app.href)
  await page.evaluate(`localStorage.setItem('scofen.modeler.token', ${JSON.stringify(token)});
    localStorage.setItem('scofen.modeler.user', ${JSON.stringify(JSON.stringify(session.user))});`)
  await open(diagramId)
  await expectColor('one', 'rgb(255, 255, 255)')
  await expectColor('two', 'rgb(207, 241, 233)')
  await expectColor('three', 'rgb(255, 232, 200)')
  await expectColor('child', 'rgb(255, 232, 200)')
  await expectColor('four', 'rgb(233, 224, 255)')
  assert.equal((await api('api/model')).revision, revision)
  await click('.tb-tabs button:nth-child(2)')
  await click('[data-gantt-palette]')
  await expectColor('one', 'rgb(217, 230, 255)')
  const grouped = await api('api/model')
  assert.equal(grouped.revision, revision + 1)
  assert.equal(grouped.notations.find(n => n.id === first.id).style.strokeWidth, '2')
  assert.deepEqual(grouped.notations.find(n => n.diagramId === 'detail').style, {})
  await click('.tbi[title*="Ctrl/⌘ + Z"]')
  await expectColor('one', 'rgb(255, 255, 255)')
  console.log('PASS — saved white override, objective colors, one-command grouping, undo and diagram isolation')
  await click(bar('child'))
  assert.equal(await page.evaluate("document.querySelector('#sp-node-fill').value"), '#ffe8c8')
  await page.evaluate(`(() => {
    const input = document.querySelector('#sp-node-fill')
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, '#112233')
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })()`)
  await expectColor('child', 'rgb(17, 34, 51)')
  assert.equal(await page.evaluate("getComputedStyle(document.querySelector('.gantt-bar.selected')).color"), 'rgb(255, 255, 255)')
  await click('[data-gantt-color="#e9e0ff"]')
  await expectColor('child', 'rgb(233, 224, 255)')
  await click(bar('mark'))
  await click('[data-gantt-color="#cff1e9"]')
  await expectColor('mark', 'rgb(207, 241, 233)')
  await click(bar('two'))
  await click('#sp-node-fill + .sp-swatches [data-style-swatch="#1890ff"]')
  await expectColor('two', 'rgb(24, 144, 255)')
  await click('.theme-switch')
  await expectColor('child', 'rgb(233, 224, 255)')
  await page.screenshot('gantt-light')
  await open(diagramId)
  await expectColor('child', 'rgb(233, 224, 255)')
  await expectColor('mark', 'rgb(207, 241, 233)')
  await expectColor('two', 'rgb(24, 144, 255)')
  await click('.tb-tabs button:nth-child(2)')
  await click(bar('child'))
  await click('[data-style-reset="node"]')
  await expectColor('child', 'rgb(255, 232, 200)')
  await open('detail')
  await expectColor('child', 'rgb(255, 232, 200)')
  console.log('PASS — child task, milestone, custom swatch, theme switch, reload, reset and off-chart owner')
  assert.ok(!page.events.some(event => event.startsWith('exception:')), page.events.join('\n'))
} catch (error) {
  await page.screenshot('gantt-failure')
  throw error
} finally {
  page.close()
}
