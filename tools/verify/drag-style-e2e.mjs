/** Isolated imported symbol drag regression. Run with run-engineering-suite.cjs. */
import assert from 'node:assert/strict'
import { connect, waitFor, sleep } from './cdp-client.mjs'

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
      'X-Scofen-Session': 'drag-style-regression',
      ...(token ? { Authorization: 'Bearer ' + token } : {}),
      ...(project ? { 'X-Scofen-Project': project } : {}),
    },
  })
  const body = await response.json()
  assert.ok(response.ok, `${path}: HTTP ${response.status} ${JSON.stringify(body)}`)
  return body
}

async function command(type, payload) {
  const patch = await api('api/commands', { type, payload, baseRevision: revision, clientCmdId: `drag-${type}-${revision}` })
  revision = patch.revision
}

const session = await api('api/auth/login', { username: 'scofen', password })
token = session.token
const directory = await api('api/workspaces')
const space = directory.spaces.find(item => item.kind === 'personal')
assert.ok(space)
const project = await api('api/workspaces/projects', { spaceCode: space.code, name: '用例图拖动回归 ' + Date.now() }, space.code)
projectId = project.id
const model = await api('api/model')
revision = model.revision
const owner = model.elements.find(element => !element.ownerId).id
const diagramId = 'use-cases'
const symbols = ['dragged', 'control'].map((elementId, index) => ({
  id: diagramId + '--' + elementId, diagramId, elementId, x: 150, y: 100 + index * 320,
  width: 330, height: 130, style: { fill: '#E8F1FB', stroke: '#496982', fontSize: '14', fontColor: '#172B3A' },
}))
await command('CREATE_ELEMENTS', { elements: symbols.map(({ elementId }, i) =>
  ({ id: elementId, type: 'UseCase', ownerId: owner, name: i ? '中立接入工程数据' : '定位装配实例与位姿' })) })
await command('CREATE_DIAGRAM', { id: diagramId, name: '工程数据与上下文用例', kind: 'uc', ownerId: owner,
  elementIds: symbols.map(n => n.elementId), notations: symbols })

const page = await connect()
const url = new URL(app)
url.search = new URLSearchParams({ project: projectId, kind: 'diagram', object: diagramId })
const node = "document.querySelector('g.node[data-element-id=dragged]')"
async function open() {
  await page.goto(url.href)
  assert.ok(await waitFor(page, `!!${node}?.querySelector('ellipse')`, 60, 100))
  await page.evaluate("document.querySelector('.project-dialog > header button')?.click()")
}
const readShape = () => page.evaluate(`(() => {
  const group = ${node}, shape = group.querySelector('ellipse'), text = group.querySelector('text')
  const rect = shape.getBoundingClientRect(), css = getComputedStyle(shape), label = getComputedStyle(text)
  return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2,
    appearance: { rx: shape.rx.baseVal.value, ry: shape.ry.baseVal.value, fill: css.fill, stroke: css.stroke,
      fontSize: label.fontSize, fontColor: label.fill } }
})()`)
try {
  await page.call('Emulation.setDeviceMetricsOverride', { width: 1840, height: 1180, deviceScaleFactor: 1, mobile: false })
  await page.goto(app.href)
  await page.evaluate(`localStorage.setItem('scofen.modeler.token', ${JSON.stringify(token)});
    localStorage.setItem('scofen.modeler.user', ${JSON.stringify(JSON.stringify(session.user))});`)
  await open()
  let expected = symbols[0]
  for (const zoom of [1, 0.8]) {
    if (zoom < 1) {
      await page.evaluate("document.querySelector('.diagram-zoom [title=缩小]').click()")
      assert.ok(await waitFor(page, "document.querySelector('.diagram-zoom-level').textContent === '80%'"))
    }
    const before = await readShape()
    assert.equal(before.appearance.fill, 'rgb(232, 241, 251)')
    const shot = name => page.screenshot('drag-' + zoom * 100 + '-' + name)
    await shot('before')
    const mouse = (type, step) => page.call('Input.dispatchMouseEvent', { type, button: 'left',
      buttons: type === 'mouseReleased' ? 0 : 1, clickCount: 1, x: before.x + step * 24, y: before.y + step * 12 })
    await mouse('mousePressed', 0)
    for (let step = 1; step <= 6; step++) await mouse('mouseMoved', step)
    const dragging = await readShape()
    assert.equal(dragging.appearance.rx, before.appearance.rx)
    assert.equal(dragging.appearance.ry, before.appearance.ry)
    await mouse('mouseReleased', 6)
    let saved
    for (let i = 0; i < 50; i++) {
      saved = await api('api/model')
      if (saved.revision > revision) break
      await sleep(100)
    }
    // The topmost symbol changes the diagram bounds. Only the 144 x 72 px pointer delta should count.
    assert.equal(saved.revision, revision + 1)
    revision = saved.revision
    expected = { ...expected, x: expected.x + 144 / zoom, y: expected.y + 72 / zoom }
    const rows = saved.notations.filter(n => n.diagramId === diagramId)
    assert.deepEqual(rows, [expected, symbols[1]])
    for (const type of ['keyDown', 'keyUp']) await page.call('Input.dispatchKeyEvent', { type, key: 'Escape', code: 'Escape' })
    assert.ok(await waitFor(page, `!${node}.hasAttribute('data-canvas-selected')`, 30, 100))
    const after = await readShape()
    assert.deepEqual(after.appearance, before.appearance)
    assert.ok(Math.abs(after.x - before.x - 144) < 1 && Math.abs(after.y - before.y - 72) < 1)
    await shot('after')
    await open()
    assert.deepEqual((await readShape()).appearance, before.appearance)
    assert.deepEqual((await api('api/model')).notations.filter(n => n.diagramId === diagramId), rows)
    await shot('reloaded')
    console.log('Drag and reload passed', zoom, expected)
  }
} catch (error) {
  await page.screenshot('drag-failure')
  throw error
} finally {
  page.close()
}
