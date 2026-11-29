import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

const require = createRequire(new URL('../../frontend/package.json', import.meta.url))
const { build } = require('esbuild')
const source = await build({
  entryPoints: [fileURLToPath(new URL('../../frontend/src/edgeRouting.ts', import.meta.url))],
  bundle: true, write: false, format: 'esm', platform: 'node',
})
const { routeDiagramEdges } = await import(`data:text/javascript;base64,${Buffer.from(source.outputFiles[0].text).toString('base64')}`)

const box = (id, x, y, w = 188, h = 78) => ({ id, rect: { x, y, w, h }, avoid: true })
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
