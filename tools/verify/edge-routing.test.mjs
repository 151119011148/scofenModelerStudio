import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

const require = createRequire(new URL('../../frontend/package.json', import.meta.url))
const { build } = require('esbuild')
const source = await build({
  stdin: {
    resolveDir: fileURLToPath(new URL('../../frontend/src/', import.meta.url)),
    contents: `export { applyManualRoutes, automaticRoutingInput, previewDiagramRoutes, routeDiagramEdges, routeClearsObstacles } from './edgeRouting'
      export { clipDiagramEnd, compactBddFields, diagramEdgePath, diagramEdgesFor, diagramRelationshipMembership, diagramRouteRect, diagramRoutingNodes } from './diagramGeometry'
      export { fieldStacks, bddFieldText, movableFieldSelection } from './fieldStacks'
      export { layoutUseCases } from './useCaseLayout'
      export { layoutBddHierarchy, layoutRequirementHierarchy, layoutSingleFan } from './hierarchyLayout'
      export { layoutSequence } from './sequenceLayout'
      export { autoLayout, diagramLayoutEdges, layoutSelectedSwimlanes } from './layout'
      export { solveParametricDiagram } from './parametricSolver'
      export { actorParts, interfaceCircleBox, interfaceRoutePoint, moveRouteSegment, nearestRouteSegment, routeEndAnchor } from './notation'`,
  },
  bundle: true, write: false, format: 'esm', platform: 'node',
})
const { applyManualRoutes, automaticRoutingInput, previewDiagramRoutes, routeDiagramEdges, routeClearsObstacles,
  actorParts, clipDiagramEnd, compactBddFields, diagramEdgePath, diagramEdgesFor, diagramRelationshipMembership, diagramRouteRect,
  diagramRoutingNodes, fieldStacks, bddFieldText, movableFieldSelection, layoutUseCases, layoutBddHierarchy, layoutRequirementHierarchy,
  layoutSingleFan, layoutSequence,
  autoLayout, diagramLayoutEdges, layoutSelectedSwimlanes, solveParametricDiagram,
  interfaceCircleBox, interfaceRoutePoint, moveRouteSegment, nearestRouteSegment, routeEndAnchor } =
  await import(`data:text/javascript;base64,${Buffer.from(source.outputFiles[0].text).toString('base64')}`)

const box = (id, x, y, w = 188, h = 78) => ({ id, rect: { x, y, w, h }, avoid: true })

test('package routing detours around standalone package symbols and keeps container interiors usable', () => {
  const place = (id, x, y = 50, w = 110, h = 80, ownerId = null) =>
    ({ element: { id, ownerId, name: id, type: 'Package' }, x, y, w, h, style: {} })
  const positions = [place('client', 20), { ...place('integration', 220), style: { shapeVariant: 'container' } }, place('supplier', 440),
    place('container', 20, 300, 340, 230), place('nested', 66, 360, 95, 80, 'container')]
  const nodes = diagramRoutingNodes('pkg', positions)
  assert.equal(nodes.find(node => node.id === 'container').avoid, false)
  assert.equal(nodes.find(node => node.id === 'integration').avoid, true)
  const crossing = [{ x: 130, y: 90 }, { x: 440, y: 90 }]
  const edges = [{ id: 'dependency', sourceId: 'client', targetId: 'supplier', cached: crossing }]
  const planned = routeDiagramEdges(nodes, edges)
  assert.notDeepEqual(planned.get('dependency'), crossing)
  assert.deepEqual(applyManualRoutes({ nodes, edges: [{ ...edges[0], manual: crossing }] }, planned)
    .get('dependency'), planned.get('dependency'))
})

test('package and requirement ranking distinguish ownership from dependency and trace arrows', () => {
  const elements = ['group', 'parent', 'child', 'proof'].map((id, index) => ({
    id, name: id, type: ['Package', 'Requirement', 'Requirement', 'TestCase'][index], ownerId: id === 'parent' ? 'group' : null,
  }))
  const relationships = [
    { id: 'derive', type: 'deriveReqt', sourceId: 'child', targetId: 'parent' },
    { id: 'verify', type: 'verify', sourceId: 'proof', targetId: 'child' },
  ]
  const pairs = diagramLayoutEdges({ diagramKind: 'req', elements, relationships }).map(({ from, to }) => [from, to])
  assert.deepEqual(pairs, [['parent', 'child'], ['child', 'proof'], ['group', 'parent']])
})

test('one-to-many and many-to-one layout preserve flow direction, while cycles and mixed flows use normal layering', () => {
  const elements = ['hub','one','two','three'].map(id => ({ id, type: 'State', name: id }))
  const input = { elements, diagramKind: 'stm', bounds: { maxX: 4000, maxY: 4000 }, nodeSize: { width: 188, height: 78 } }
  const lines = elements.slice(1).map(({ id }) => ({ id, type: 'transition', sourceId: 'hub', targetId: id }))
  const reverse = r => ({ ...r, sourceId: r.targetId, targetId: r.sourceId })
  for (const direction of ['up', 'down', 'left', 'right']) {
    const axis = ['up','down'].includes(direction) ? 'y' : 'x'
    for (const relationships of [lines, lines.map(reverse)]) {
      const positions = new Map(layoutSingleFan({ ...input, relationships, direction }).map(p => [p.elementId,p]))
      for (const { sourceId, targetId } of relationships) {
        assert.equal(positions.get(sourceId)[axis] < positions.get(targetId)[axis], ['right','down'].includes(direction))
      }
    }
  }
  for (const relationships of [[reverse(lines[0]), ...lines.slice(1)], [...lines, reverse(lines[0])],
    [lines[0], lines[0], lines[2]], [lines[0], { ...lines[1], sourceId: 'one' }, lines[2]]]) {
    assert.equal(layoutSingleFan({ ...input, relationships }), null)
  }
})

test('vertical, horizontal and grid layouts keep actions inside the assigned swimlanes', () => {
  for (const swimlaneLayout of ['vertical', 'horizontal', 'grid']) {
    const grid = swimlaneLayout === 'grid'
    const lanes = grid ? ['a','b','c','d'] : ['a','b']
    const elements = [...lanes.map(id => ({ id, type: 'ActivityPartition', name: id })),
      ...['first','second'].map((id,i) => ({ id, type: 'OpaqueAction', ownerId: lanes[i], name: id }))]
    const relationships = [{ id: 'next', type: 'controlFlow', sourceId: 'first', targetId: 'second' }]
    if (grid) for (const [sourceId, targetId] of [['c', 'first'], ['d', 'second']]) {
      relationships.push({ id: sourceId, type: 'partition', sourceId, targetId })
    }
    const input = { elements, relationships, diagramKind: 'act', swimlaneLayout, swimlaneColumns: new Set(['c','d']),
      bounds: { maxX: 4000, maxY: 4000 }, nodeSize: { width: 120, height: 54 } }
    const result = autoLayout(input)
    assert.equal(result.strategy, 'swimlane')
    const positions = new Map(result.placements.map(p => [p.elementId, p]))
    for (const [index, id] of ['first','second'].entries()) {
      const p = positions.get(id), lane = positions.get(lanes[index])
      const column = grid ? positions.get(lanes[index + 2]) : lane
      assert.ok(p.x >= column.x && p.x + 120 <= column.x + column.w)
      assert.ok(p.y >= lane.y && p.y + 54 <= lane.y + lane.h)
    }
    const across = swimlaneLayout === 'vertical' ? 'x' : 'y'
    assert.ok(positions.get('b')[across] > positions.get('a')[across])
  }
})

test('sequence messages retain time order and aligned lifelines independently of fan routing', () => {
  const nodes = ['a','b','c'].map((id,i) => ({ element: { id, name:id, type:'Lifeline' }, x: 50+i*230, y: 100+i*30, w:160, h:80 }))
  const messages = ['b','c'].map((id,i) => ({ id, name:id, type:'message', sourceId:'a', targetId:id, properties: { messageOrder: 2-i } }))
  const seq = layoutSequence(nodes, messages)
  assert.deepEqual(seq.messages.map(m => m.order), [1,2])
  assert.ok(seq.messages[0].y < seq.messages[1].y)
  assert.deepEqual(seq.lifelines.map(l => l.y), [100,100,100])
  assert.equal(new Set(seq.lifelines.map(l => l.axisX)).size, 3)
  assert.ok(diagramEdgesFor(messages, 'd', diagramRoutingNodes('seq', nodes), 'seq').every(edge => !edge.branch))
})

test('use-case fan retains eight direct links without crossing near the actor', () => {
  const actor = { id: 'actor', type: 'Actor', name: 'UC 0' }
  const cases = Array.from({length:8}, (_,i) => ({ id: 'u'+i, name: 'UC '+i, type: 'UseCase' }))
  const elements = [actor, ...cases]
  const relationships = [6,2,5,1,4,8,3,7].map(i => ({ id: 'rel-'+i, sourceId: actor.id, targetId: cases[i-1].id, type: 'association' }))
  const orient = (a,b,c) => {
    const cross = (b.x-a.x)*(c.y-a.y) - (b.y-a.y)*(c.x-a.x)
    return Math.abs(cross) < 1e-6 ? 0 : Math.sign(cross)
  }
  for (const direction of ['down','up','right','left']) {
    const placed = layoutUseCases({ elements, relationships, direction, nodeSize: { width:200, height:100 }, bounds:{maxX:5000,maxY:5000} })
    const nodes = diagramRoutingNodes('uc', placed.map(p => ({ ...p, element: elements.find(e=>e.id===p.elementId), w:200, h:100, style:{} })))
    const edges = diagramEdgesFor(relationships,'d',nodes,'uc')
    const paths = routeDiagramEdges(nodes,edges)
    const rect = id => nodes.find(n=>n.id===id).rect
    const shown = edges.map(e => diagramEdgePath(paths.get(e.id),'Actor',rect(e.sourceId),'UseCase',rect(e.targetId)))
    assert.ok(shown.every(path=>path.length===2),direction)
    for (const [i,[a,b]] of shown.entries()) for (const [c,d] of shown.slice(i+1)) {
      assert.ok(orient(a,b,c)*orient(a,b,d)>=0 || orient(c,d,a)*orient(c,d,b)>=0, direction+' '+JSON.stringify([a,b,c,d]))
    }
  }
})

test('activity retry loops preserve forward order across swimlanes', () => {
  const elements = [
    { id: 'one', type: 'ActivityPartition', name: 'Zulu Lane' },
    { id: 'two', type: 'ActivityPartition', name: 'Alpha Lane' },
    { id: 'start', type: 'InitialNode', name: 'Start', ownerId: 'one' },
    { id: 'request', type: 'Action', name: 'Zulu request', ownerId: 'one' },
    { id: 'approve', type: 'Action', name: 'Alpha approve', ownerId: 'two' },
    { id: 'done', type: 'ActivityFinalNode', name: 'Done', ownerId: 'one' },
  ]
  const relationships = [['start', 'request'], ['request', 'approve'], ['approve', 'request'], ['approve', 'done']]
    .map(([sourceId, targetId]) => ({ type: 'controlFlow', sourceId, targetId }))
  const { placements } = autoLayout({ diagramKind: 'act', elements, relationships, bounds: { maxX: 1200, maxY: 1200 },
    nodeSize: { width: 160, height: 80 } })
  const byId = new Map(placements.map(item => [item.elementId, item]))
  assert.ok(byId.get('start').y < byId.get('request').y && byId.get('request').y < byId.get('approve').y
    && byId.get('approve').y < byId.get('done').y)
  assert.ok(byId.get('approve').x > byId.get('two').x)
  assert.ok(byId.get('one').x < byId.get('two').x)
})

test('BDD field groups fit a shared outline and keep their original notation coordinates', () => {
  const position = (id, type, y, h, ownerId = null) => ({
    element: { id, type, ownerId, name: id }, x: 20, y, w: 260, h, style: {},
  })
  const header = position('block', 'Block', 50, 58)
  const rows = [position('first','Property',108,38,'block'), position('count','ValueProperty',146,38,'block'),
    position('last','Property',184,38,'block')]
  const detached = position('detached','Property',320,38,'block')
  const raw = [header, ...rows, detached]
  const stacks = fieldStacks('bdd', raw)
  const display = compactBddFields(raw, stacks, {
    codeOf: type => type, typeInfo: new Map(), childrenByOwner: new Map(),
    elementById: new Map(raw.map(({ element }) => [element.id, element])),
  })
  const block = display[0]
  assert.deepEqual(block.compartments.sections.map(section => section.label), ['属性','值属性'])
  const fields = display.filter(item => item.compartmentRow)
  assert.deepEqual(fields.map(item => item.element.id), ['first','last','count'])
  assert(fields.every(item => item.y + item.h <= block.y + block.h))
  assert.equal(display.find(item => item.element.id === 'detached'), detached)
  assert.equal(raw[0].h, 58)
  assert.equal(raw[2].y, 146)
  const byId = new Map(diagramRoutingNodes('bdd', display).map(item => [item.id, item]))
  assert.equal(byId.get('block').rect.h, block.h)
  assert.equal(byId.get('first').footprint.h, block.h)
  assert.deepEqual([...movableFieldSelection(new Set(['block']), stacks)], ['block','first','count','last'])
  assert.deepEqual([...movableFieldSelection(new Set(['first']), stacks)], [])
})

test('BDD field signatures show saved type, multiplicity, direction and initial value', () => {
  const member = { name: 'status', properties: { type: 'int', lowerValue: '0', upperValue: '*', direction: 'out',
    defaultValue: 0, visibility: 'private', isDerived: true } }
  assert.equal(bddFieldText(member, new Map([['int', { name: 'Integer' }]])), '− out /status : Integer [0..*] = 0')
  assert.equal(bddFieldText({ name: 'documentId', properties: {} }, new Map()), 'documentId')
})

test('shared endpoints do not pull in a relation explicitly listed on a different diagram', () => {
  const showsRelationship = diagramRelationshipMembership([
    { id: 'physical', relationshipIds: ['physical-link', 'shared', 'second-physical-link'] },
    { id: 'logical', relationshipIds: ['logical-link', 'shared'] },
    { id: 'legacy', relationshipIds: [] },
  ])
  const relations = ['physical-link', 'logical-link', 'shared', 'second-physical-link', 'new-link']
  const visible = (diagramId) => relations.filter(id => showsRelationship(diagramId, id))

  assert.deepEqual(visible('physical'), ['physical-link', 'shared', 'second-physical-link', 'new-link'])
  assert.deepEqual(visible('logical'), ['logical-link', 'shared', 'new-link'])
  assert.deepEqual(visible('legacy'), relations)
})

test('orthogonal lines reach package tabs and action corners without altering saved points', () => {
  const pos = { x: 10, y: 20, w: 200, h: 100, element: { name: 'A', type: 'Package', id: 'package' }, style: {} }
  const pkg = diagramRoutingNodes('pkg', [pos])[0].rect
  const above = x => clipDiagramEnd('Package', { x, y: 20 }, { x, y: 0 }, pkg)
  assert.equal(above(30).y, 20)
  assert.ok(Math.abs(above(68).y - 33) < 1e-6)
  assert.equal(above(110).y, 46)
  assert.equal(clipDiagramEnd('Package', { x: 110, y: 20 }, { x: 110, y: 0 },
    { ...pkg, style: { shapeVariant: 'container' } }).y, 20)
  const point = { x: 30, y: 120 }
  const hit = clipDiagramEnd('OpaqueAction', point, { x: 30, y: 200 }, pos)
  assert.deepEqual(point, { x: 30, y: 120 })
  assert.equal(hit.x, 30)
  assert.ok(Math.abs(Math.hypot(hit.x - 52, hit.y - 78) - 42) < 1e-6)
  assert.equal(hit.y, clipDiagramEnd('OpaqueAction', { x: 190, y: 120 }, { x: 190, y: 200 }, pos).y)
})

test('actor leads reach the painted arms and use-case diagonals reach the ellipse', () => {
  const actor = diagramRouteRect({ x: 100, y: 100, w: 168, h: 84, element: { type: 'Actor' } })
  const arm = actorParts(actor).segments[1][1]
  assert.deepEqual(clipDiagramEnd('Actor', arm, { x: arm.x + 100, y: arm.y }, actor), arm)
  const oval = { x: 300, y: 150, w: 152, h: 52 }
  const next = { x: 200, y: 132 }
  const point = { x: 300, y: 168 }
  const hit = clipDiagramEnd('UseCase', point, next, oval)
  assert(Math.abs(((hit.x - 376) / 76) ** 2 + ((hit.y - 176) / 26) ** 2 - 1) < 0.00001)
  assert(Math.abs((hit.x - next.x) * (point.y - next.y) - (hit.y - next.y) * (point.x - next.x)) < 0.00001)
})

test('use-case automatic straight lines fall back when a node blocks the route', () => {
  const nodes = [box('a', 0, 0, 44, 56), box('b', 360, 110, 152, 52)]
  const edges = diagramEdgesFor([{ id: 'link', type: 'association', sourceId: 'a', targetId: 'b' }], 'uc-1', nodes, 'uc')
  const straight = routeDiagramEdges(nodes, edges).get('link')
  assert.equal(straight.length, 2)
  assert.notEqual(straight[0].y, straight[1].y)
  const edited = [{ ...edges[0], manual: [{ x: 44, y: 24 }, { x: 360, y: 148 }] }]
  assert.deepEqual(applyManualRoutes({ nodes, edges: edited }, new Map([['link', straight]])).get('link'), edited[0].manual)
  const blocked = routeDiagramEdges([...nodes, box('between', 165, 40, 60, 110)], edges).get('link')
  assert(blocked.length > 2)
  assert(blocked.slice(1).every((point, i) => point.x === blocked[i].x || point.y === blocked[i].y))
})

test('use-case routing tries another clear straight line when the center path is blocked', () => {
  const nodes = [box('actor', 20, 40, 40, 60), box('usecase', 300, 40, 140, 60), box('note', 160, 64, 30, 12)]
  const edges = diagramEdgesFor([{ id: 'link', type: 'association', sourceId: 'actor', targetId: 'usecase' }], 'uc-1', nodes, 'uc')
  const route = routeDiagramEdges(nodes, edges).get('link')
  assert.equal(route.length, 2)
  const [start, end] = route
  const y = start.y + (end.y - start.y) * (175 - start.x) / (end.x - start.x)
  assert(y < 64 || y > 76)
})

test('use-case layout aligns use cases and separates participants with shared associations', () => {
  const element = (id, type) => ({ id, type, name: id })
  const actors = ['primary', 'secondary', 'external'].map(id => element(id, 'Actor'))
  const cases = ['a', 'b', 'c', 'd'].map(id => element(id, 'UseCase'))
  const link = (sourceId, targetId) => ({ id: sourceId + targetId, type: 'association', sourceId, targetId })
  const relationships = cases.flatMap(({ id }) => [link('primary', id), link(id, 'secondary')])
  relationships.push(link('external', 'c'))
  const input = { elements: [...actors, ...cases], relationships, nodeSize: { width: 175, height: 75 },
    sizeOf: id => ({ w: id.length === 1 ? 240 + (id.charCodeAt(0) - 97) * 20 : 175, h: 75 }),
    bounds: { maxX: 1600, maxY: 1200 } }
  const right = new Map(layoutUseCases(input).map(p => [p.elementId, p]))
  assert.equal(right.size, input.elements.length)
  assert.equal(new Set(cases.map(({ id }) => right.get(id).x + input.sizeOf(id).w / 2)).size, 1)
  assert(right.get('primary').x < right.get('a').x)
  assert(right.get('secondary').x > right.get('a').x)
  assert(right.get('external').x > right.get('a').x)
  const down = new Map(layoutUseCases({ ...input, direction: 'down', nameOrder: 'desc' }).map(p => [p.elementId, p]))
  assert(down.get('primary').y < down.get('a').y)
  assert(down.get('d').x < down.get('a').x)
  assert.equal(layoutUseCases({ ...input, bounds: { maxX: 200, maxY: 200 } }), null)
})

test('requirement fan-out centers the parent above all eight derived requirements and keeps the reading note below', () => {
  const root = { id: 'overall', type: 'Requirement', name: 'N1-G1 平台与插件总体需求' }
  const children = Array.from({ length: 8 }, (_, i) =>
    ({ id: 'plt-' + i, type: 'Requirement', name: 'PLT-0' + (i + 1) }))
  const note = { id: 'notes', type: 'Comment', name: '阅读说明' }
  const elements = [root, ...children, note]
  const relationships = [...children].reverse().map(child =>
    ({ id: child.id, type: 'deriveReqt', sourceId: child.id, targetId: root.id }))
  const sizeOf = () => ({ w: 350, h: 190 })
  const input = { diagramKind: 'req', elements, relationships, sizeOf, bounds: { maxX: 10000, maxY: 10000 } }
  const placements = layoutRequirementHierarchy(input)
  const [parent, ...branches] = placements.slice(0, -1)
  assert.deepEqual(branches.map(branch => branch.elementId), children.map(child => child.id))
  assert.equal(new Set(branches.map(branch => branch.y)).size, 1)
  assert(branches[0].y > parent.y + sizeOf().h)
  assert.equal(parent.x, (branches[0].x + branches.at(-1).x) / 2)
  assert(placements.at(-1).y > branches[0].y + sizeOf().h)

  const nodes = placements.map(({ elementId, x, y }) => box(elementId, x, y, sizeOf().w, sizeOf().h))
  const edges = diagramEdgesFor(relationships, 'requirements', nodes, 'req')
  assert(edges.every(edge => edge.preferredAxis === 'vertical'))
  const routes = routeDiagramEdges(nodes, edges)
  assert.equal(routes.size, 8)
  assert([...routes.values()].every(route =>
    route[0].y === branches[0].y && route.at(-1).y === parent.y + sizeOf().h), JSON.stringify([...routes]))
  assert.equal(new Set([...routes.values()].map(route => route.at(-1).x)).size, 8)
  const axis = parent.x + sizeOf().w / 2
  for (let i = 0; i < children.length / 2; i++) {
    const left = routes.get(children[i].id)
    const right = routes.get(children.at(-1 - i).id)
    assert.deepEqual(right, left.map(({ x, y }) => ({ x: 2 * axis - x, y })))
  }
})

test('requirement rows use paired, nested lanes regardless of direction, edge order or previous layout', () => {
  for (const count of [2, 5, 8, 9]) for (const up of [false, true]) {
    const parent = box('hub', 1750, up ? 550 : 50, 352, 192)
    const center = parent.rect.x + parent.rect.w / 2
    const siblings = Array.from({ length: count }, (_, i) =>
      box('c' + i, parent.rect.x + (i - (count - 1) / 2) * 392, up ? 50 : 550, 352, 192))
    const nodes = [parent, ...siblings]
    const lines = siblings.map(({ id }) => ({ id, type: 'deriveReqt',
      sourceId: up ? 'hub' : id, targetId: up ? id : 'hub' }))
    const edges = diagramEdgesFor(lines, 'd', nodes, 'req')
    const old = [{ x: siblings[0].rect.x + 176, y: 550 }, { x: siblings[0].rect.x + 176, y: 280 },
      { x: center - 60, y: 280 }, { x: center - 60, y: 242 }]
    if (!up) edges[0].cached = old
    const routes = routeDiagramEdges(nodes, automaticRoutingInput({ nodes, edges }).edges)
    const reverse = routeDiagramEdges(nodes, diagramEdgesFor(lines.reverse(), 'd', nodes, 'req'))
    const paths = siblings.map(child => {
      const route = routes.get(child.id)
      assert.deepEqual(route, reverse.get(child.id))
      const towardParent = up ? [...route].reverse() : route
      assert.ok(routeClearsObstacles(towardParent, child, parent, nodes))
      return towardParent
    })
    if (count % 2) assert.equal(paths[Math.floor(count / 2)].length, 2)
    for (let i = 0; i < Math.floor(count / 2); i++) {
      const left = paths[i], right = paths[count - 1 - i]
      assert.equal(left.length, 4)
      assert.deepEqual(right, left.map(({ x, y }) => ({ x: 2 * center - x, y })))
      assert.equal(left[0].x, siblings[i].rect.x + 176)
      assert.equal(left[3].y, up ? 550 : 242)
      if (i > 0) assert.equal((left[1].y - paths[i - 1][1].y) * (up ? -1 : 1), 22)
    }
  }
})

test('paired requirement lanes respect manual paths and detour around an intervening note', () => {
  const parent = box('hub', 400, 50, 200, 100)
  const left = box('left', 50, 450, 200, 100)
  const right = box('right', 750, 450, 200, 100)
  const lines = [left, right].map(({ id }) => ({ id, sourceId: id, targetId: parent.id, type: 'deriveReqt' }))
  const nodes = [parent, left, right]
  const edges = diagramEdgesFor(lines, 'd', nodes, 'req')
  const automatic = routeDiagramEdges(nodes, edges).get('left')
  const manual = automatic.map((point, i) => i === 1 || i === 2 ? { ...point, y: 210 } : point)
  assert.deepEqual(routeDiagramEdges(nodes, [{ ...edges[0], manual }, edges[1]]).get('left'), manual)
  const blocked = [...nodes, box('note', 275, 260, 110, 80)]
  const detour = routeDiagramEdges(blocked, edges).get('left')
  assert.notDeepEqual(detour, automatic)
  assert.ok(routeClearsObstacles(detour, left, parent, blocked))
})

test('requirement trees use ownership and derivation levels, and respect explicit direction', () => {
  const elements = [
    { id: 'root-a', name: 'A' },
    { id: 'root-b', name: 'B' },
    { id: 'child', name: 'A1', ownerId: 'root-a' },
    { id: 'detail', name: 'A1.1' },
  ].map(element => ({ ...element, type: 'Requirement' }))
  const relationships = [{ id: 'derive', type: 'deriveReqt', sourceId: 'detail', targetId: 'child' }]
  const input = { diagramKind: 'req', elements, relationships, nodeSize: { width: 160, height: 80 },
    bounds: { maxX: 2000, maxY: 2000 } }
  const byId = placements => new Map(placements.map(item => [item.elementId, item]))
  const down = byId(layoutRequirementHierarchy(input))
  assert.equal(down.get('root-a').y, down.get('root-b').y)
  assert(down.get('root-a').y < down.get('child').y)
  assert(down.get('child').y < down.get('detail').y)
  const right = byId(layoutRequirementHierarchy({ ...input, direction: 'right' }))
  assert(right.get('root-a').x < right.get('child').x)
  assert(right.get('child').x < right.get('detail').x)
  const up = byId(layoutRequirementHierarchy({ ...input, direction: 'up' }))
  assert(up.get('root-a').y > up.get('child').y)
  assert(up.get('child').y > up.get('detail').y)
  assert.equal(layoutRequirementHierarchy({ ...input, direction: 'down', bounds: { maxX: 100, maxY: 2000 } }), null)
  assert.equal(layoutRequirementHierarchy({ ...input, relationships: [...relationships,
    { id: 'shared', type: 'deriveReqt', sourceId: 'detail', targetId: 'root-b' }] }), null)
})
test('BDD fan-out prefers the facing top edges of a row and a straight vertical branch', () => {
  const nodes = [box('parent', 420, 50, 220, 68),
    ...Array.from({ length: 5 }, (_, i) => box('child-' + i, 70 + i * 185, 285, 150, 64))]
  const relations = nodes.slice(1).map((node, i) => ({ id: 'line-' + i, type: 'association', sourceId: 'parent', targetId: node.id }))
  const edges = diagramEdgesFor(relations, 'bdd-1', nodes, 'bdd')
  const paths = [...routeDiagramEdges(nodes, edges).values()]
  assert(paths.every(path => path[0].y === 118 && path.at(-1).y === 285 && path.length <= 4), JSON.stringify(paths))
  assert(paths.some(path => path.length === 2 && path[0].x === path[1].x))
})

test('BDD decomposition keeps all five wide sibling blocks on the same layer', () => {
  const elements = ['center', 'nav', 'dict', 'asset', 'csv', 'derive'].map(id => ({ id, type: 'Block', name: id }))
  const relationships = elements.slice(1).map(({ id }) =>
    ({ id, type: 'Association', sourceId: 'center', targetId: id, name: 'association' }))
  const sizeOf = id => ({ w: id === 'center' ? 310 : 255, h: id === 'center' ? 70 : 72 })
  const input = { elements, relationships, sizeOf, bounds: { maxX: 2000, maxY: 1400 } }
  const placements = layoutBddHierarchy(input)
  const [root, ...children] = placements
  assert.equal(new Set(children.map(child => child.y)).size, 1)
  assert(children[0].y > root.y + sizeOf(root.elementId).h)
  const center = root.x + sizeOf(root.elementId).w / 2
  assert(Math.abs(center - (children[0].x + children.at(-1).x + 255) / 2) < 1)
  const nodes = placements.map(({ elementId, x, y }) => {
    const { w, h } = sizeOf(elementId)
    return box(elementId, x, y, w, h)
  })
  const paths = routeDiagramEdges(nodes, diagramEdgesFor(relationships, 'bdd-1', nodes, 'bdd'))
  assert([...paths.values()].every(route => route[0].y === root.y + 70 && route.at(-1).y === children[0].y))
  assert.equal(new Set([...paths.values()].map(route => route[0].x)).size, 5)
  const right = layoutBddHierarchy({ ...input, direction: 'right', nameOrder: 'desc' })
  assert.equal(new Set(right.slice(1).map(child => child.x)).size, 1)
  assert.equal(right[1].elementId, 'nav')
  const reverse = relationships.map(({ id, sourceId, targetId }) =>
    ({ id, type: 'Generalization', sourceId: targetId, targetId: sourceId }))
  assert.deepEqual(layoutBddHierarchy({ ...input, relationships: reverse }), placements)
  assert.equal(layoutBddHierarchy({ ...input, relationships: [...relationships,
    { id: 'shared', type: 'association', sourceId: 'csv', targetId: 'asset' }] }), null)
  assert.equal(layoutBddHierarchy({ ...input, relationships: relationships.map(r => ({ ...r, name: 'document_id' })) }), null)
})

test('interface endpoints follow the circle and retain each lead axis', () => {
  const circle = interfaceCircleBox({ x: 200, y: 70, w: 300, h: 80 })
  const radius = circle.w / 2
  const x = circle.x + radius
  const y = circle.y + radius
  assert.equal(x, 350)
  assert.equal(y, 110)
  for (const [point, outside] of [
    [{ x: x - radius, y: y - 9 }, { x: x - 80, y: y - 9 }],
    [{ x: x + radius, y: y + 8 }, { x: x + 75, y: y + 8 }],
    [{ x: x + 11, y: y - radius }, { x: x + 11, y: y - 90 }],
    [{ x: x - 12, y: y + radius }, { x: x - 12, y: y + 90 }],
    [{ x: x - radius, y: y + 6 }, { x: x - 100, y: y + 43 }],
  ]) {
    const clipped = interfaceRoutePoint(point, outside, circle)
    assert(Math.abs(Math.hypot(clipped.x - x, clipped.y - y) - radius) < 0.000001)
    const cross = (clipped.x - outside.x) * (point.y - outside.y) - (clipped.y - outside.y) * (point.x - outside.x)
    assert(Math.abs(cross) < 0.000001)
  }
})

test('a saved diagonal that misses the circle still reaches its real outline', () => {
  const circle = { x: 0, y: 0, w: 40, h: 40 }
  const clipped = interfaceRoutePoint({ x: 0, y: 2 }, { x: -20, y: 23 }, circle)
  assert(Math.abs(Math.hypot(clipped.x - 20, clipped.y - 20) - 20) < 0.000001)
  assert(clipped.x < 20 && clipped.y < 20)
})
const legs = (points) => points.slice(1).map((point, i) => {
  const previous = points[i]
  const horizontal = point.y === previous.y
  assert(horizontal || point.x === previous.x, 'all segments are horizontal or vertical')
  const along = horizontal ? 'x' : 'y'
  return {
    horizontal, axis: horizontal ? point.y : point.x,
    low: Math.min(point[along], previous[along]), high: Math.max(point[along], previous[along]),
  }
})

test('automatic edges spread shared ports and avoid nodes and occupied segments', () => {
  const nodes = [box('library', 95, 78), box('class', 363, 78, 210), box('asset', 665, 78),
    box('attribute', 95, 300), box('value', 665, 300), box('ref', 365, 502, 207)]
  const edges = [
    ['library', 'class'], ['class', 'asset'], ['class', 'attribute'], ['class', 'value'],
    ['class', 'ref'], ['asset', 'ref'], ['asset', 'value'], ['attribute', 'value'],
    ['value', 'ref'], ['class', 'asset'], ['library', 'attribute'],
  ].map(([sourceId, targetId], i) => ({ id: String(i), sourceId, targetId }))
  const manual = [{ x: 100, y: 156 }, { x: 100, y: 300 }]
  edges.at(-1).fixed = manual
  const routes = routeDiagramEdges(nodes, edges)
  assert.deepEqual(routes.get('10'), manual)
  assert.equal(new Set(['2', '3', '4'].map((id) => routes.get(id)[0].x)).size, 3)
  assert.notDeepEqual(routes.get('1'), routes.get('9'))
  const occupied = []
  for (const { id, sourceId, targetId } of edges) {
    const route = legs(routes.get(id))
    for (const leg of route) {
      for (const node of nodes) {
        if (node.id === sourceId || node.id === targetId) continue
        const { x, y, w, h } = node.rect
        const crosses = leg.horizontal
          ? leg.axis > y && leg.axis < y + h && leg.low < x + w && leg.high > x
          : leg.axis > x && leg.axis < x + w && leg.low < y + h && leg.high > y
        assert(!crosses, `${id} passes through ${node.id}`)
      }
      for (const previous of occupied) {
        if (leg.horizontal !== previous.horizontal || Math.abs(leg.axis - previous.axis) >= 3) continue
        assert(Math.min(leg.high, previous.high) - Math.max(leg.low, previous.low) <= 1, `${id} overlaps another edge`)
      }
    }
    occupied.push(...route)
  }
})

test('a self relationship leaves and re-enters on separate sides', () => {
  const node = box('a', 100, 80)
  const points = routeDiagramEdges([node], [{ id: 'loop', sourceId: 'a', targetId: 'a' }]).get('loop')
  assert(points.length >= 4)
  assert.equal(points[0].x, node.rect.x + node.rect.w)
  assert(points[1].x > points[0].x)
  assert.equal(points.at(-1).y, node.rect.y)
  assert(points.at(-2).y < points.at(-1).y)
  legs(points)
})

function shareJunction(a, b) {
  if (a.horizontal === b.horizontal) {
    return Math.abs(a.axis - b.axis) < 3 &&
      Math.min(a.high, b.high) - Math.max(a.low, b.low) > 0.01
  }
  return b.axis >= a.low && b.axis <= a.high && a.axis >= b.low && a.axis <= b.high &&
    (b.axis === a.low || b.axis === a.high || a.axis === b.low || a.axis === b.high)
}

test('legacy elbows close to an endpoint are recomputed on each side of a block', () => {
  for (const [turns, side] of ['bottom', 'left', 'top', 'right'].entries()) {
    const rotate = ({ x, y }) => {
      for (let i = 0; i < turns; i++) [x, y] = [860 - y, x]
      return { x, y }
    }
    const rotatedBox = (id, x, y, w, h) => {
      const a = rotate({ x, y })
      const b = rotate({ x: x + w, y: y + h })
      return box(id, Math.min(a.x, b.x), Math.min(a.y, b.y), Math.abs(b.x - a.x), Math.abs(b.y - a.y))
    }
    const a = rotatedBox('a', 110, 110, 140, 80)
    const b = rotatedBox('b', 460, 380, 140, 80)
    const cached = [{ x: 180, y: 190 }, { x: 180, y: 200 }, { x: 530, y: 200 }, { x: 530, y: 380 }].map(rotate)
    const edge = { id: 'route', sourceId: 'a', targetId: 'b', cached }
    const route = routeDiagramEdges([a, b], [edge]).get(edge.id)
    assert.notDeepEqual(route, cached, side)
    assert(routeClearsObstacles(route, a, b, [a, b]), side)
    const firstLeg = legs(route)[0]
    const lastLeg = legs(route).at(-1)
    assert(firstLeg.high - firstLeg.low >= 26 && lastLeg.high - lastLeg.low >= 26, JSON.stringify(route))
    assert.strictEqual(routeDiagramEdges([a, b], [{ ...edge, manual: cached }]).get(edge.id), cached)
  }
})

test('facing anchors use a centered elbow in a narrow corridor and stay on the boundary', () => {
  const a = box('a', 110, 110, 140, 100)
  const b = box('b', 270, 105, 140, 100)
  const edge = { id: 'route', sourceId: 'a', targetId: 'b',
    sourceAnchor: { side: 'right', ratio: 0.35 }, targetAnchor: { side: 'left', ratio: 0.75 } }
  const route = routeDiagramEdges([a, b], [edge]).get(edge.id)
  assert.deepEqual(route, [{ x: 250, y: 145 }, { x: 260, y: 145 }, { x: 260, y: 180 }, { x: 270, y: 180 }])
})

for (const [kind, type, relation] of [
  ['pkg', 'Package', 'dependency'], ['req', 'Requirement', 'deriveReqt'], ['bdd', 'Block', 'association'],
  ['ibd', 'Part', 'connector'], ['par', 'ValueProperty', 'binding'],
  ['act', 'OpaqueAction', 'controlFlow'], ['stm', 'State', 'transition'], ['uc', 'UseCase', 'association'],
  ['profile', 'Stereotype', 'generalization'],
]) {
  test(`${kind} reroutes around a third symbol with visible clearance`, () => {
    const position = (id, x, y, w, h) => ({ element: { id, type, name: id }, x, y, w, h, style: {} })
    const nodes = diagramRoutingNodes(kind, [
      position('source', 70, 300, 120, 70), position('target', 680, 300, 120, 70),
      position('obstacle', 310, 240, 180, 190),
    ])
    const edges = diagramEdgesFor([{ id: 'route', sourceId: 'source', targetId: 'target', type: relation }], 'diagram', nodes, kind)
    const route = routeDiagramEdges(nodes, edges).get('route')
    assert(routeClearsObstacles(route, nodes[0], nodes[1], nodes))
    const aboveOrBelow = legs(route).filter(leg => leg.horizontal && leg.low < 490 && leg.high > 310)
    assert(aboveOrBelow.length > 0 && aboveOrBelow.every(leg => leg.axis <= 214 || leg.axis >= 456), JSON.stringify(route))
  })
}

test('auto keeps an existing requirement column on either side, while explicit vertical direction wins', () => {
  const elements = ['overall', 'first', 'last', 'note'].map(id =>
    ({ id, type: id === 'note' ? 'Comment' : 'Requirement', name: id }))
  const relationships = ['first', 'last'].map(id => ({ id, sourceId: id, targetId: 'overall', type: 'deriveReqt' }))
  const input = { diagramKind: 'req', elements, relationships, bounds: { maxX: 3000, maxY: 3000 },
    nodeSize: { width: 200, height: 96 }, direction: 'auto' }
  for (const left of [true, false]) {
    const column = left ? 10 : 710
    const originals = new Map([
      ['overall', { x: 360, y: 170, w: 200, h: 96 }],
      ['first', { x: column, y: 100, w: 200, h: 96 }],
      ['last', { x: column, y: 260, w: 200, h: 96 }],
    ])
    const [parent, first, last] = layoutRequirementHierarchy(input, originals)
    assert.equal(first.x, last.x)
    assert.equal(first.x < parent.x, left)
    assert.equal(parent.y, (first.y + last.y) / 2)
    const [top, ...peers] = layoutRequirementHierarchy({ ...input, direction: 'down' }, originals)
    assert.ok(top.y < peers[0].y)
    assert.equal(peers[0].y, peers[1].y)
  }
})

test('derived requirements use ordered single elbows, a direct middle link and a clear note margin', () => {
  for (const mirror of [false, true]) {
    const place = (id, x, y) => box(id, mirror ? 1600 - x - 352 : x, y, 352, 192)
    const parent = place('parent', 136, 734)
    const siblings = Array.from({ length: 8 }, (_, i) => place('child-' + i, 1106, 76 + i * 236))
    const note = place('note', 36, 76)
    const nodes = [parent, note, ...siblings]
    const lines = siblings.map(({ id }) => ({ id, sourceId: id, targetId: parent.id, type: 'deriveReqt' }))
    const edges = diagramEdgesFor(lines.reverse(), 'req-test', nodes, 'req')
    const { edges: input } = automaticRoutingInput({ nodes, edges })
    const routes = routeDiagramEdges(nodes, input)
    const reverse = routeDiagramEdges(nodes, [...input].reverse())
    const paths = siblings.map(child => {
      const route = routes.get(child.id)
      assert.deepEqual(route, reverse.get(child.id))
      assert.equal(route[0].x, mirror ? child.rect.x + child.rect.w : child.rect.x)
      assert.equal(route[0].y, route[1].y)
      assert.ok(routeClearsObstacles(route, child, parent, nodes))
      return route
    })
    assert.equal(paths[3].length, 2)
    const gap = (path) => mirror ? note.rect.x - path[1].x : path[1].x - note.rect.x - note.rect.w
    assert.ok(gap(paths[0]) >= 26)
    for (const [branches, y] of [[paths.slice(0, 3), 734], [paths.slice(4).reverse(), 926]]) {
      branches.forEach((path, index) => {
        assert.equal(path.length, 3)
        assert.deepEqual(path[2], { x: path[1].x, y })
        if (index) assert.ok(gap(path) > gap(branches[index - 1]), 'nested vertical legs never cross')
      })
    }
  }
})

test('requirement elbows supersede old automatic detours, respect manual routes, and fall back around obstacles', () => {
  const hub = box('hub', 100, 300, 200, 100)
  const a = box('a', 665, 50)
  const b = box('b', 665, 500)
  const nodes = [a, b, hub]
  const lines = [a, b].map(({ id }) => ({ id, sourceId: id, targetId: 'hub', type: 'deriveReqt' }))
  const old = [{ x: 665, y: 89 }, { x: 440, y: 89 }, { x: 440, y: 340 }, { x: 300, y: 340 }]
  lines[0].properties = { 'autoRoute:d': old }
  const routes = items => routeDiagramEdges(items, diagramEdgesFor(lines, 'd', items, 'req'))
  const preferred = routes(nodes).get('a')
  assert.equal(preferred.length, 3)
  assert.equal(preferred.at(-1).y, hub.rect.y)
  const blocked = [...nodes, box('obstacle', 360, 45, 110, 95)]
  const alternative = routes(blocked).get('a')
  assert.notDeepEqual(alternative, preferred)
  assert.ok(routeClearsObstacles(alternative, a, hub, blocked))
  lines[0].properties = { 'route:d': old }
  assert.deepEqual(routes(nodes).get('a'), old)
  assert.ok(diagramEdgesFor(lines, 'd', nodes, 'bdd').every(edge => !edge.branch))
  assert.ok(diagramEdgesFor(lines.map(line => ({ ...line, type: 'verify' })), 'd', nodes, 'req').every(edge => !edge.branch))
})

test('saved manual and cached paths reserve their endpoint and occupied segments', () => {
  const nodes = [box('origin', 100, 90, 100, 80), box('manual', 430, 90, 100, 80), box('next', 430, 225, 100, 80)]
  const manual = [{ x: 200, y: 130 }, { x: 430, y: 130 }]
  const cached = [{ x: 200, y: 130 }, { x: 315, y: 130 }, { x: 315, y: 265 }, { x: 430, y: 265 }]
  const routes = routeDiagramEdges(nodes, [
    { id: 'cached', sourceId: 'origin', targetId: 'next', cached },
    { id: 'manual', sourceId: 'origin', targetId: 'manual', manual },
  ])
  assert.strictEqual(routes.get('manual'), manual)
  const automatic = routes.get('cached')
  assert.notDeepEqual(automatic, cached)
  assert(Math.hypot(automatic[0].x - 200, automatic[0].y - 130) >= 7 - 0.001)
  assert(legs(automatic).every(leg => legs(manual).every(other => !shareJunction(leg, other))))
})

test('automatic lines avoid endpoints of a crossing or touching route', () => {
  const nodes = [box('a', 70, 220, 80, 60), box('b', 510, 220, 80, 60),
    box('c', 255, 170, 90, 80), box('d', 255, 380, 90, 60)]
  const manual = [{ x: 300, y: 250 }, { x: 300, y: 380 }]
  const cached = [{ x: 150, y: 250 }, { x: 510, y: 250 }]
  const routes = routeDiagramEdges(nodes, [
    { id: 'tee', sourceId: 'a', targetId: 'b', cached },
    { id: 'vertical', sourceId: 'c', targetId: 'd', manual },
  ])
  assert.deepEqual(routes.get('vertical'), manual)
  assert.notDeepEqual(routes.get('tee'), cached)
  assert(legs(routes.get('tee')).every(leg => legs(manual).every(other => !shareJunction(leg, other))))
})

test('blocked preferred sides and compact ports get distinct attachment points', () => {
  const hub = box('hub', 100, 180, 26, 26)
  const peers = Array.from({ length: 6 }, (_, i) => box('p' + i, 360, 33 + 70 * i, 90, 42))
  const blocker = box('blocker', 143, 164, 100, 58)
  const edges = peers.map(peer => ({ id: peer.id, sourceId: hub.id, targetId: peer.id }))
  const routes = routeDiagramEdges([hub, blocker, ...peers], edges)
  const starts = [...routes.values()].map(route => route[0])
  assert.equal(new Set(starts.map(point => point.x + ',' + point.y)).size, edges.length)
  assert(starts.every((point, i) => starts.slice(0, i)
    .every(other => Math.hypot(point.x - other.x, point.y - other.y) >= 7 - 0.001)))
  for (const route of routes.values()) {
    assert(legs(route).every(leg => leg.horizontal
      ? !(leg.axis > 164 && leg.axis < 222 && leg.low < 243 && leg.high > 143)
      : !(leg.axis > 143 && leg.axis < 243 && leg.low < 222 && leg.high > 164)))
  }
})

test('stacked BDD fields are an obstacle even when the relationship starts on their header', () => {
  const table = box('table', 90, 95, 210, 54)
  table.footprint = { ...table.rect, h: 186 }
  const below = box('below', 90, 372, 210, 68)
  const routes = routeDiagramEdges([table, below], [{ id: 'down', sourceId: 'table', targetId: 'below' }])
  const points = routes.get('down')
  const first = points[0]
  assert(first.x === 90 || first.x === 300 || first.y === 95)
  assert(legs(points).every(leg => leg.horizontal
    ? !(leg.axis > 95 && leg.axis < 281 && leg.low < 300 && leg.high > 90)
    : !(leg.axis > 90 && leg.axis < 300 && leg.low < 281 && leg.high > 95)))
})

test('a clear route detours beyond the end of a crossing line', () => {
  const nodes = [box('left', 30, 144, 70, 72), box('right', 443, 144, 70, 72),
    box('above', 233, 31, 80, 55), box('below', 228, 281, 80, 55)]
  const manual = [{ x: 100, y: 180 }, { x: 443, y: 180 }]
  const auto = routeDiagramEdges(nodes, [
    { id: 'fixed', sourceId: 'left', targetId: 'right', manual },
    { id: 'auto', sourceId: 'above', targetId: 'below' },
  ]).get('auto')
  assert.ok(auto)
  assert(legs(auto).every(segment => segment.horizontal
    ? segment.axis !== 180 || segment.high < 100 || segment.low > 443
    : segment.high < 180 || segment.low > 180 || segment.axis < 100 || segment.axis > 443))
})

test('user anchors stay on the selected sides and retain relative offsets after resize', () => {
  const source = box('table', 95, 72, 140, 260)
  const target = box('other', 460, 210, 112, 118)
  const routeEdge = { id: 'r', sourceId: source.id, targetId: target.id,
    sourceAnchor: { side: 'bottom', ratio: 0.73 }, targetAnchor: { side: 'left', ratio: 0.66 } }
  const points = routeDiagramEdges([source, target], [routeEdge]).get('r')
  assert.deepEqual(points[0], { x: 95 + 140 * 0.73, y: 332 })
  assert.deepEqual(points.at(-1), { x: 460, y: 210 + 118 * 0.66 })
  const resized = box('table', 95, 95, 250, 320)
  const stale = routeDiagramEdges([resized, target], [{ ...routeEdge, manual: points }]).get('r')
  assert.deepEqual(stale[0], { x: 95 + 250 * 0.73, y: 415 })
  assert.deepEqual(stale.at(-1), points.at(-1))
  legs(stale)
})

test('a table self-association clears the border even when a cached line shares the top edge', () => {
  const table = box('table', 95, 90, 560, 186)
  const cached = [{ x: 655, y: 120 }, { x: 675, y: 120 }, { x: 675, y: 90 },
    { x: 75, y: 90 }, { x: 75, y: 114 }, { x: 95, y: 114 }]
  const route = routeDiagramEdges([table], [{ id: 'loop', sourceId: 'table', targetId: 'table', cached }]).get('loop')
  assert.notDeepEqual(route, cached)
  assert(legs(route).every(leg => !leg.horizontal || leg.axis !== 90 || leg.high <= 95 || leg.low >= 655))
})

test('dragging a connected horizontal segment slides both endpoints down their node sides', () => {
  const source = box('source', 20, 20, 110, 80)
  const target = box('target', 310, 20, 110, 80)
  const original = [{ x: 130, y: 60 }, { x: 310, y: 60 }]
  const picked = nearestRouteSegment(original, { x: 218, y: 61 })
  const shifted = moveRouteSegment(original, picked, { x: 10, y: 20 }, source, target)
  assert.deepEqual(shifted, [{ x: 130, y: 80 }, { x: 310, y: 80 }])
})

test('dragging the last vertical run into a lower block moves the endpoint from right to top', () => {
  const source = box('source', 400, 20, 260, 90)
  const target = box('target', 20, 240, 240, 90)
  const original = [{ x: 500, y: 110 }, { x: 500, y: 120 }, { x: 270, y: 120 }, { x: 270, y: 285 }, { x: 260, y: 285 }]
  const shifted = moveRouteSegment(original, 2, { x: -80, y: 0 }, source, target)
  assert.deepEqual(shifted, [{ x: 500, y: 110 }, { x: 500, y: 120 }, { x: 190, y: 120 }, { x: 190, y: 240 }])
  const sourceAnchor = routeEndAnchor(shifted[0], shifted[1], source.rect)
  const targetAnchor = routeEndAnchor(shifted.at(-1), shifted.at(-2), target.rect)
  assert.equal(targetAnchor.side, 'top')
  assert.deepEqual(routeDiagramEdges([source, target], [{ id: 'r', sourceId: source.id, targetId: target.id,
    manual: shifted, sourceAnchor, targetAnchor }]).get('r'), shifted)

  const reversed = moveRouteSegment([...original].reverse(), 1, { x: -80, y: 0 }, target, source)
  assert.deepEqual(reversed, [...shifted].reverse())
  const opposite = moveRouteSegment(original, 2, { x: -280, y: 0 }, source, target)
  assert.deepEqual(opposite.slice(-2), [{ x: -10, y: 285 }, { x: 20, y: 285 }])
})

test('dragging farther than a directly connected side turns around the corner', () => {
  const source = box('source', 20, 20, 110, 80)
  const target = box('target', 310, 20, 110, 80)
  const original = [{ x: 130, y: 60 }, { x: 310, y: 60 }]
  const shifted = moveRouteSegment(original, 0, { x: 0, y: -60 }, source, target)
  assert.deepEqual(shifted, [{ x: 130, y: 20 }, { x: 130, y: 0 }, { x: 310, y: 0 }, { x: 310, y: 20 }])
  assert.deepEqual(routeEndAnchor(shifted[0], shifted[1], source.rect), { side: 'top', ratio: 1 })
  assert.deepEqual(routeEndAnchor(shifted.at(-1), shifted.at(-2), target.rect), { side: 'top', ratio: 0 })
})

test('straight mode draws the saved endpoints without discarding the orthogonal bends', () => {
  const source = box('source', 20, 20, 110, 80)
  const target = box('target', 310, 105, 110, 80)
  const manual = [{ x: 130, y: 60 }, { x: 220, y: 60 }, { x: 220, y: 145 }, { x: 310, y: 145 }]
  const link = { id: 'link', sourceId: source.id, targetId: target.id, manual }
  const nodes = [source, target]
  const direct = routeDiagramEdges(nodes, [{ ...link, straight: true }]).get('link')
  assert.deepEqual(direct, [manual[0], manual[3]])
  assert.deepEqual(routeDiagramEdges(nodes, [link]).get('link'), manual)
  const shifted = moveRouteSegment(direct, 0, { x: 0, y: 16 }, source, target, true)
  assert.equal(shifted.length, 2)
  assert.equal(shifted[0].x, 130)
  assert.equal(shifted[1].x, 310)
  assert(shifted[0].y > direct[0].y && shifted[1].y > direct[1].y)
})

test('node movement keeps unrelated routes and reconnects the moved end to its new boundary', () => {
  const nodes = [box('a', 20, 20), box('b', 410, 40), box('c', 20, 280), box('d', 410, 280)]
  const edges = [{ id: 'ab', sourceId: 'a', targetId: 'b' }, { id: 'cd', sourceId: 'c', targetId: 'd' }]
  const routes = routeDiagramEdges(nodes, edges)
  const moved = [{ ...nodes[0], rect: { ...nodes[0].rect, y: 126 } }, ...nodes.slice(1)]
  const preview = previewDiagramRoutes({ nodes: moved, edges }, { nodes, edges, routes })
  assert.strictEqual(preview.get('cd'), routes.get('cd'))
  assert.notDeepEqual(preview.get('ab'), routes.get('ab'))
  assert.equal(preview.get('ab')[0].x, moved[0].rect.x + moved[0].rect.w)
  assert(preview.get('ab')[0].y >= moved[0].rect.y)
  legs(preview.get('ab'))
})

test('edge preview draws the current path first and leaves other edges untouched', () => {
  const nodes = [box('a', 20, 20), box('b', 410, 20), box('c', 20, 280), box('d', 410, 280)]
  const edges = [{ id: 'ab', sourceId: 'a', targetId: 'b' }, { id: 'cd', sourceId: 'c', targetId: 'd' }]
  const routes = routeDiagramEdges(nodes, edges)
  const moved = [{ x: 208, y: 78 }, { x: 410, y: 78 }]
  const preview = previewDiagramRoutes({ nodes, edges: [{ ...edges[0], fixed: moved }, edges[1]] }, { nodes, edges, routes })
  assert.strictEqual(preview.get('ab'), moved)
  assert.strictEqual(preview.get('cd'), routes.get('cd'))
})

test('saving or reopening a manually moved edge preserves its parallel peer and an unrelated crossing', () => {
  const nodes = [box('a', 0, 100, 80, 80), box('b', 440, 100, 80, 80),
    box('c', 220, 0, 80, 40), box('d', 220, 260, 80, 40)]
  const edges = [
    { id: 'moved', sourceId: 'a', targetId: 'b' },
    { id: 'peer', sourceId: 'a', targetId: 'b' },
    { id: 'crossing', sourceId: 'c', targetId: 'd' },
  ]
  const initial = automaticRoutingInput({ nodes, edges })
  const unedited = routeDiagramEdges(initial.nodes, initial.edges)
  const manual = [{ x: 80, y: 173 }, { x: 440, y: 173 }]
  const saved = { nodes, edges: [{ ...edges[0], manual,
    sourceAnchor: { side: 'right', ratio: 73 / 80 }, targetAnchor: { side: 'left', ratio: 73 / 80 } }, ...edges.slice(1)] }

  assert.deepEqual(automaticRoutingInput(saved), initial)
  assert.notDeepEqual(routeDiagramEdges(nodes, saved.edges).get('peer'), unedited.get('peer'),
    'the old shared reservation logic changes the peer for this fixture')
  const afterSave = applyManualRoutes(saved, unedited)
  assert.strictEqual(afterSave.get('moved'), manual)
  assert.strictEqual(afterSave.get('peer'), unedited.get('peer'))
  assert.strictEqual(afterSave.get('crossing'), unedited.get('crossing'))
  const reopened = automaticRoutingInput(saved)
  assert.deepEqual(applyManualRoutes(saved, routeDiagramEdges(reopened.nodes, reopened.edges)), afterSave)

  const stale = { ...saved, edges: [{ ...saved.edges[0], manual: [{ x: 65, y: 170 }, { x: 470, y: 170 }] }, ...edges.slice(1)] }
  const reattached = applyManualRoutes(stale, unedited)
  assert.deepEqual(reattached.get('moved')?.[0], { x: 80, y: 173 })
  assert.strictEqual(reattached.get('peer'), unedited.get('peer'))
  assert.strictEqual(reattached.get('crossing'), unedited.get('crossing'))
})

test('selection layout across swimlanes preserves the frames and avoids unselected nodes', () => {
  const elements = [
    ['lane-a', 'ActivityPartition'], ['lane-b', 'ActivityPartition'],
    ['start', 'InitialNode', 'lane-a'], ['submit', 'OpaqueAction', 'lane-a'],
    ['review', 'OpaqueAction', 'lane-b'], ['done', 'ActivityFinalNode', 'lane-b'],
  ].map(([id,type,ownerId]) => ({ id, name: id, type, ownerId }))
  const relationships = [['start','submit'], ['submit','review'], ['review','done']]
    .map(([sourceId,targetId],index) => ({ id: 'r'+index, type: 'controlFlow', sourceId, targetId }))
  const r = (x, y, w = 120, h = 54) => ({ x, y, w, h })
  const original = new Map([
    ['lane-a',r(20,20,245,500)], ['lane-b',r(265,20,245,500)],
    ['start',r(90,74,24,24)], ['submit',r(128,350)], ['review',r(281,147)], ['done',r(370,417,24,24)],
  ])
  const input = { diagramKind: 'act', elements, relationships, bounds: { maxX: 1200, maxY: 900 },
    nodeSize: { width: 120, height: 54 }, sizeOf: id => original.get(id), swimlaneLayout: 'vertical' }
  const before = JSON.stringify([...original])
  const result = layoutSelectedSwimlanes(input, original, new Set(['lane-a','submit','review']))
  assert.deepEqual(result.map(item => item.elementId), ['submit','review'])
  assert.equal(JSON.stringify([...original]), before)
  assert(result[0].y < result[1].y)
  for (const [index, node] of result.entries()) {
    const lane = original.get(index ? 'lane-b' : 'lane-a')
    assert(node.x >= lane.x + 8 && node.x + 120 <= lane.x + lane.w - 8)
    assert(node.y > lane.y + 30 && node.y + 54 <= lane.y + lane.h - 8)
    for (const fixed of ['start', 'done'].map(id => original.get(id))) {
      assert(node.x + 120 <= fixed.x || node.x >= fixed.x + fixed.w || node.y + 54 <= fixed.y || node.y >= fixed.y + fixed.h)
    }
  }
})

test('parametric equations propagate over bindings, compute chained values and report conflicting inputs', () => {
  const node = (id, type, ownerId, properties, name = id) => ({ id, type, name, ownerId, properties })
  const elements = [
    node('v', 'ValueProperty'), node('i', 'ValueProperty', null, { defaultValue: '2.5' }),
    node('power', 'ValueProperty'), node('result', 'ValueProperty'),
    node('a', 'ConstraintBlock', null, { constraint: 'p = u * c' }),
    node('b', 'ConstraintBlock', null, { constraint: 'y = -x^2 + 9' }),
    ...['p','u','c'].map(id => node(id, 'ConstraintParameter','a')),
    ...['x','y'].map(id => node(id, 'ConstraintParameter','b')),
  ]
  const relations = [['v','u'],['i','c'],['power','p'],['power','x'],['result','y']]
    .map(([sourceId,targetId]) => ({ type: 'binding', sourceId, targetId }))
  const diagram = { kind: 'par', elementIds: ['v','i','power','result','b','a'] }
  const result = solveParametricDiagram(diagram, elements, relations, new Map([['v',12]]))
  assert.equal(result.properties.find(item => item.id === 'power').value, 30)
  assert.equal(result.properties.find(item => item.id === 'result').value, -891)
  assert.deepEqual(result.equations.map(item => item.state), ['solved','solved'])
  const conflicting = solveParametricDiagram(diagram, elements, relations, new Map([['v',12],['power',10]]))
  assert.equal(conflicting.equations.find(item => item.label === 'a').state, 'conflict')
  elements.find(e => e.id === 'b').properties.constraint = 'y = x / 0; y = missing + 1; y = 1+f(x)'
  const failures = solveParametricDiagram(diagram, elements, relations, new Map([['v',12]]))
  assert.deepEqual(failures.equations.slice(0,3).map(item => item.state), ['nonFinite','unknownSymbol','invalid'])
})
