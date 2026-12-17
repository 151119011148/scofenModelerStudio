/** Multi-diagram layout regression. Run with run-engineering-suite.cjs. */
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
      'X-Scofen-Session': 'layout-regression',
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
const project = await api('api/workspaces/projects', { spaceCode: space.code, name: '跨图种排布验证 ' + Date.now() }, space.code)
projectId = project.id
const model = await api('api/model')
revision = model.revision
const owner = model.elements.find(element => !element.ownerId).id
const cases = [
  ['req', 'Requirement', 'deriveReqt'], ['bdd', 'Block', 'association'],
  ['pkg', 'Package', 'dependency'], ['ibd', 'Part', 'connector', 'Block'],
  ['par', 'ValueProperty', 'binding', 'Block'], ['act', 'OpaqueAction', 'controlFlow', 'Activity'],
  ['stm', 'State', 'transition', 'StateMachine'], ['profile', 'Stereotype', 'generalization', 'Profile'],
  ['class', 'Class', 'generalization'], ['component', 'Component', 'dependency'],
  ['deployment', 'Device', 'dependency'], ['uc', 'UseCase', 'association'],
]
for (const [kind, type, link, container] of cases) {
  const diagramId = 'fan-' + kind
  const ownerId = container ? 'container-' + kind : owner
  if (container) await command('CREATE_ELEMENT', { id: ownerId, name: kind + ' context', type: container, ownerId: owner })
  const elements = Array.from({ length: 9 }, (_, index) => ({
    id: kind + '-' + index, name: kind.toUpperCase() + ' ' + index, ownerId,
    type: kind === 'uc' && !index ? 'Actor' : type,
  }))
  await command('CREATE_ELEMENTS', { elements })
  await command('CREATE_DIAGRAM', { id: diagramId, kind, name: '层级验证 ' + kind, ownerId, elementIds: elements.map(e => e.id) })
  for (const i of [6, 2, 5, 1, 4, 8, 3, 7]) {
    const reverse = link === 'deriveReqt' || link === 'generalization'
    await command('CREATE_RELATIONSHIP', { id: kind + '-line-' + i, type: link, diagramId,
      sourceId: elements[reverse ? i : 0].id, targetId: elements[reverse ? 0 : i].id })
  }
  await command('SET_NOTATIONS', { items: elements.map(({ id }, i) => ({
    diagramId, elementId: id, width: 200, height: 100, x: 200 + (i % 3) * 240, y: 150 + Math.floor(i / 3) * 180,
  })) })
}
// Time-based diagrams must not change when the "all diagrams" operation runs.
await command('CREATE_ELEMENT', { id: 'timeline', type: 'Interaction', ownerId: owner, name: '时间序列' })
await command('CREATE_ELEMENTS', { elements: [
  ...['client','server'].map(id => ({ id, ownerId: 'timeline', type: 'Lifeline', name: id })),
  { id: 'task', type: 'Package', ownerId: owner, name: '交付计划', stereotypes: ['ActualProject'],
    properties: { 'schedule:dates': { startDate: '2026-11-23', endDate: '2027-02-21' } } },
] })
await command('CREATE_DIAGRAM', { id: 'messages', kind: 'seq', name: '消息顺序', ownerId: 'timeline', elementIds: ['client','server'] })
await command('CREATE_RELATIONSHIP', { id: 'call', diagramId: 'messages', name: 'call', type: 'message', sourceId: 'client', targetId: 'server' })
for (const id of ['ext-uaf-project-roadmap', 'ext-dodaf-pv2']) {
  await command('CREATE_DIAGRAM', { id, kind: 'bdd', customTypeId: id, name: id, ownerId: owner, elementIds: ['task'] })
}
const timeNotations = snapshot => snapshot.notations.filter(n => ['messages', 'ext-uaf-project-roadmap', 'ext-dodaf-pv2'].includes(n.diagramId))
const initial = await api('api/model')
assert.equal(timeNotations(initial).length, 4)

const page = await connect()
const run = (fn, arg) => page.evaluate('(' + fn + ')(' + JSON.stringify(arg ?? null) + ')')
const pause = ms => new Promise(resolve => setTimeout(resolve, ms))
async function open(kind) {
  const url = new URL(app)
  url.search = new URLSearchParams({ project: projectId, kind: 'diagram', object: 'fan-' + kind })
  await page.call('Page.navigate', { url: url.href })
  assert.ok(await waitFor(page, `!!document.querySelector('[data-canvas-relation-id="${kind}-line-8"] [data-edge-path]') && !!document.querySelector('.project-dialog > header button')`, 160, 100), kind)
  await page.evaluate("document.querySelector('.project-dialog > header button').click()")
}
async function layout(direction) {
  await page.evaluate("document.querySelector('[data-toolbar-menu=layout] > summary').click(); document.querySelector('[data-diagram-action=auto-layout]').click()")
  assert.ok(await waitFor(page, '!!document.querySelector(".modal option[value=down]")'))
  await run(direction => {
    for (const value of ['all', direction]) {
      const sel = document.querySelector('.modal option[value=' + (value === 'all' ? 'all' : 'down') + ']').parentElement
      sel.value = value
      sel.dispatchEvent(new Event('change', { bubbles: true }))
    }
  }, direction)
  await pause(80)
  await page.evaluate("document.querySelector('.modal .modal-actions button.primary').click()")
  assert.ok(await waitFor(page, '!!document.querySelector("[data-diagram-action=auto-layout]:enabled") && !document.querySelector(".modal option[value=down]")', 240, 100))
  await pause(350)
  return api('api/model')
}
async function reroute() {
  await page.evaluate("document.querySelector('[data-toolbar-menu=layout] > summary').click(); document.querySelector('[data-diagram-action=reroute]').click()")
  await pause(230)
  assert.ok(await waitFor(page, '!!document.querySelector("[data-diagram-action=auto-layout]:enabled")'))
  return api('api/model')
}
function inspect(snapshot, kind) {
  const diagramId = 'fan-' + kind
  const items = snapshot.notations.filter(n => n.diagramId === diagramId)
  const hub = items.find(n => n.elementId === kind + '-0')
  const peers = items.filter(n => n !== hub)
  const vertical = peers.every(n => n.y === peers[0].y)
  assert.ok(vertical || peers.every(n => n.x === peers[0].x), kind + ' aligned peers')
  const center = n => vertical ? n.x + n.width / 2 : n.y + n.height / 2
  const axis = center(hub)
  peers.sort((a, b) => center(a) - center(b))
  const paths = peers.map(n => {
    const rel = snapshot.relationships.find(r => r.id === kind + '-line-' + n.elementId.split('-').at(-1))
    const path = rel.properties['autoRoute:' + diagramId]
    return rel.targetId === hub.elementId ? path : path?.slice().reverse()
  })
  return { items, hub, vertical, axis, peers, paths }
}

// Treat a shared endpoint as a junction; all other intersections between these branches are unexpected.
function checkSegments(paths, items, kind) {
  const segments = []
  const sign = (a, b, c) => {
    const area = (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x)
    return Math.abs(area) < 0.001 ? 0 : Math.sign(area)
  }
  for (const path of paths) {
    for (let i = 1; i < path.length; i++) {
      const a = path[i - 1], b = path[i]
      for (const [c, d] of segments) {
        assert.ok(sign(a,b,c) * sign(a,b,d) >= 0 || sign(c,d,a) * sign(c,d,b) >= 0, kind + ' crossing')
      }
      segments.push([a, b])
      if (kind === 'uc') continue
      assert.ok(a.x === b.x || a.y === b.y, kind + ' orthogonal')
      for (const { x, y, width, height } of items) {
        const hits = Math.min(a.x,b.x) < x + width && Math.max(a.x,b.x) > x &&
          Math.min(a.y,b.y) < y + height && Math.max(a.y,b.y) > y
        assert.ok(!hits, kind + ' path runs through a node')
      }
    }
  }
}

function validate(snapshot, direction) {
  assert.deepEqual(timeNotations(snapshot), timeNotations(initial))
  assert.deepEqual(snapshot.elements, initial.elements)
  for (const [kind] of cases) {
    const { vertical, axis, items, hub, peers, paths } = inspect(snapshot, kind)
    assert.equal(items.length, 9)
    if (direction !== 'auto') assert.equal(vertical, ['up','down'].includes(direction), kind)
    const peer = peers[0]
    if (direction === 'up') assert.ok(peer.y + peer.height < hub.y, kind)
    if (direction === 'down') assert.ok(peer.y > hub.y + hub.height, kind)
    if (direction === 'left') assert.ok(peer.x + peer.width < hub.x, kind)
    if (direction === 'right') assert.ok(peer.x > hub.x + hub.width, kind)
    if (kind === 'uc') continue // The actor is aligned at the arms; use the actual painted paths below.
    const cross = vertical ? 'x' : 'y'
    const along = vertical ? 'y' : 'x'
    for (let i = 0; i < 4; i++) {
      const left = paths[i], right = paths[7 - i]
      assert.ok(left && right && left.length === right.length, kind + ' saved paths')
      for (const [index, point] of left.entries()) {
        assert.ok(Math.abs(point[cross] + right[index][cross] - axis * 2) < 0.01, kind + ' mirror')
        assert.equal(point[along], right[index][along], kind + ' lane')
      }
    }
    checkSegments(paths, items, kind)
  }
  console.log('PASS', direction, '11 orthogonal diagrams centered with 4 mirrored pairs each; sequence and schedules unchanged')
}

try {
  await page.goto(app.href)
  await run(s => {
    localStorage.setItem('scofen.modeler.token', s.token)
    localStorage.setItem('scofen.modeler.user', JSON.stringify(s.user))
    localStorage.setItem('scofen.modeler.locale', 'zh')
  }, session)
  await open('req')
  let placed
  for (const direction of ['auto', 'up', 'left', 'right', 'down']) {
    placed = await layout(direction)
    validate(placed, direction)
  }
  for (const [kind] of cases) {
    await open(kind)
    const routed = await reroute()
    const saved = inspect(routed, kind)
    const expected = inspect(placed, kind)
    assert.deepEqual(saved.items, expected.items, kind + ' positions')
    if (kind !== 'uc') assert.deepEqual(saved.paths, expected.paths, kind + ' reroute')
    const actual = await run(() => Array.from(document.querySelectorAll('[data-edge-path]'),
      line => Array.from(line.points, p => ({ x: p.x, y: p.y }))))
    assert.equal(actual.length, 8, kind)
    if (kind === 'uc') assert.ok(actual.every(p => p.length === 2), 'use-case links stay straight')
    // Endpoints are clipped to painted corners/tabs inside the bounding box.
    // The stored orthogonal paths above were checked against all node boxes.
    checkSegments(actual, [], kind)
  }
  assert.ok(!page.events.some(event => event.startsWith('exception:')), page.events.join('\n'))
  console.log('PASS — rerouting across 12 kinds kept node positions and use-case direct links')
} catch (error) {
  await page.screenshot('matrix-failure')
  throw error
} finally { page.close() }
