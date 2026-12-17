/** Isolated Requirement routing regression. Run with run-engineering-suite.cjs. */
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
      'X-Scofen-Session': 'requirements-elbow-regression',
      ...(token ? { Authorization: 'Bearer ' + token } : {}),
      ...(project ? { 'X-Scofen-Project': project } : {}),
    },
  })
  const body = await response.json()
  assert.ok(response.ok, `${path}: HTTP ${response.status} ${JSON.stringify(body)}`)
  return body
}

async function command(type, payload) {
  const patch = await api('api/commands', { type, payload, baseRevision: revision, clientCmdId: `req-${type}-${revision}` })
  revision = patch.revision
}

const session = await api('api/auth/login', { username: 'scofen', password })
token = session.token
const directory = await api('api/workspaces')
const space = directory.spaces.find(item => item.kind === 'personal')
assert.ok(space)
const project = await api('api/workspaces/projects', { spaceCode: space.code, name: '需求图走线回归 ' + Date.now() }, space.code)
projectId = project.id
const model = await api('api/model')
revision = model.revision
const owner = model.elements.find(element => !element.ownerId).id
const diagramId = 'req-elbow'
const children = ['03', '08', '04', '07', '05', '06', '01', '02']
const tasks = [...children, 'overall', 'note'].map(id => ({
  id, type: id === 'note' ? 'Comment' : 'Requirement', ownerId: owner,
  name: id === 'note' ? '阅读说明' : id === 'overall' ? 'N1-G1 平台与插件总体需求' : 'PLT-' + id,
}))
await command('CREATE_ELEMENTS', { elements: tasks })
await command('CREATE_DIAGRAM', { id: diagramId, name: '平台与插件需求图', kind: 'req', ownerId: owner,
  elementIds: tasks.map(t => t.id) })
for (const id of [...children].sort()) {
  await command('CREATE_RELATIONSHIP', { id: 'derive-' + id, type: 'deriveReqt', diagramId, sourceId: id, targetId: 'overall' })
}
await command('SET_NOTATIONS', { items: tasks.map(({ id }, index) => ({
  diagramId, elementId: id, width: 352, height: 192,
  style: { fill: id === 'note' ? '#fff9ea' : id === 'overall' ? '#dbeafe' : '#fff4cc' },
  x: id === 'note' ? 36 : id === 'overall' ? 136 : 1106,
  y: id === 'note' ? 76 : id === 'overall' ? 734 : 76 + index * 236,
})) })

async function savedRoutes() {
  for (let i = 0; i < 80; i++) {
    const snapshot = await api('api/model')
    if (snapshot.revision > revision) {
      revision = snapshot.revision
      const nodes = snapshot.notations.filter(n => n.diagramId === diagramId)
      const lines = snapshot.relationships.filter(e => e.id.startsWith('derive-'))
      const routes = lines.map(line => line.properties['autoRoute:' + diagramId])
      assert.equal(lines.length, 8)
      const hub = nodes.find(n => n.elementId === 'overall')
      const upper = [], lower = []
      for (const [index, route] of routes.entries()) {
        const child = nodes.find(n => n.elementId === lines[index].sourceId)
        assert.ok(route?.length === 3 || route?.length === 2, JSON.stringify(route))
        assert.equal(route[0].x, child.x)
        assert.equal(route[0].y, route[1].y)
        const end = route.at(-1)
        if (route.length === 2) {
          assert.equal(end.x, hub.x + hub.width)
          continue
        }
        assert.equal(route[1].x, end.x)
        if (route[0].y < hub.y) {
          assert.equal(end.y, hub.y)
          upper.push(end.x)
        } else {
          assert.equal(end.y, hub.y + hub.height)
          lower.push(end.x)
        }
      }
      assert.equal(new Set(upper).size, upper.length)
      assert.equal(new Set(lower).size, lower.length)
      console.log('Routes:', upper.length, 'top,', lower.length, 'bottom,', 8 - upper.length - lower.length, 'straight')
      return { nodes, lines, routes, upper, lower }
    }
    await new Promise(resolve => setTimeout(resolve, 150))
  }
  throw Error('No layout command was saved')
}

const page = await connect()
const open = async id => {
  const url = new URL(app)
  url.search = new URLSearchParams({ project: projectId, kind: 'diagram', object: id })
  await page.goto(url.href)
  assert.ok(await waitFor(page, "!!document.querySelector('.canvas-edge [data-edge-path]')"))
}
const click = async selector => {
  const element = 'document.querySelector(' + JSON.stringify(selector) + ')'
  assert.ok(await waitFor(page, element + ' && !' + element + '.disabled', 40, 100), selector)
  await page.evaluate(element + '.click()')
}
try {
  await page.call('Emulation.setDeviceMetricsOverride', { width: 1980, height: 1660, deviceScaleFactor: 1, mobile: false })
  await page.goto(app.href)
  await page.evaluate(`localStorage.setItem('scofen.modeler.token', ${JSON.stringify(token)});
    localStorage.setItem('scofen.modeler.user', ${JSON.stringify(JSON.stringify(session.user))});`)
  await open(diagramId)
  await page.evaluate("document.querySelector('.project-dialog > header button')?.click()")
  await page.evaluate("document.querySelector('[data-toolbar-menu=layout] > summary').click(); document.querySelector('[data-diagram-action=reroute]').click()")
  const rerouted = await savedRoutes()
  assert.equal(rerouted.nodes.find(n => n.elementId === 'overall').x, 136)
  assert.equal(rerouted.upper.length, 3)
  assert.equal(rerouted.lower.length, 4)
  await page.evaluate("document.querySelector('[aria-label=关闭小地图]')?.click()")
  await page.evaluate("document.querySelector('.diagram-zoom .tbi[title=适应窗口]')?.click()")
  await new Promise(resolve => setTimeout(resolve, 500))
  await page.screenshot('req-rerouted')
  await page.evaluate("document.querySelector('[data-toolbar-menu=layout] > summary').click();")
  await click('[data-diagram-action=auto-layout]')
  await click('.modal .modal-actions button.primary')
  const arranged = await savedRoutes()
  assert.equal(arranged.upper.length, 3)
  assert.equal(arranged.lower.length, 3)
  const peers = arranged.nodes.filter(n => children.includes(n.elementId)).sort((a, b) => a.y - b.y)
  assert.deepEqual(peers.map(n => n.elementId), [...children].sort())
  for (const n of arranged.nodes) {
    assert.equal(n.width, 352)
    assert.equal(n.height, 192)
    assert.deepEqual(n.style, rerouted.nodes.find(prev => prev.id === n.id).style)
  }
  await new Promise(resolve => setTimeout(resolve, 700))
  await page.screenshot('req-arranged')
  // Undo history belongs to the editing session. Check both operations before reloading.
  await click('.tbi[title*="Ctrl/⌘ + Z"]')
  const undone = await savedRoutes()
  assert.deepEqual(undone.nodes, rerouted.nodes)
  assert.deepEqual(undone.routes, rerouted.routes)
  await click('.tbi[title*="Ctrl + Y"]')
  const redone = await savedRoutes()
  assert.deepEqual(redone.nodes, arranged.nodes)
  assert.deepEqual(redone.routes, arranged.routes)
  console.log('PASS — undo and redo restored all coordinates, styles and routes')
  await open(diagramId)
  for (const [i, line] of arranged.lines.entries()) {
    const points = await page.evaluate(`Array.from(document.querySelector('[data-canvas-relation-id="${line.id}"] [data-edge-path]').points, p => ({ x: p.x, y: p.y }))`)
    assert.equal(points.length, arranged.routes[i].length)
    points.forEach((point, j) => assert.ok(Math.hypot(point.x - arranged.routes[i][j].x, point.y - arranged.routes[i][j].y) < 0.01))
  }
  console.log('PASS — reloaded canvas matches all eight saved routes')
  assert.ok(!page.events.some(event => event.startsWith('exception:')), page.events.join('\n'))
} catch (error) {
  await page.screenshot('req-failure')
  throw error
} finally {
  page.close()
}
