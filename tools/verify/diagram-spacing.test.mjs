import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

const require = createRequire(new URL('../../frontend/package.json', import.meta.url))
const { build } = require('esbuild')
const { outputFiles } = await build({
  entryPoints: [fileURLToPath(new URL('../../frontend/src/diagramSpacing.ts', import.meta.url))],
  bundle: true, write: false, format: 'esm', platform: 'node',
})
const { alignDrag, spreadDiagram, placeRelationshipLabels, routeIntersectsRect } = await import(
  `data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString('base64')}`
)

test('drag snaps to edges and fractional centers and spans both shapes with the guides', () => {
  const box = { x: 90, y: 40, w: 119, h: 49 }
  const reference = { x: 300, y: 150, w: 120, h: 57 }
  const result = alignDrag(box, [reference], { x: 213, y: 112 }, { x: -90, y: -40 }, { x: 800, y: 600 }, 6)
  assert.deepEqual(result.delta, { x: 211, y: 110 })
  assert.deepEqual(result.guides, [{ axis: 'x', at: 420, start: 144, end: 213 },
    { axis: 'y', at: 150, start: 294, end: 426 }])
  const center = alignDrag(box, [reference], { x: 210.5, y: 114 }, { x: -90, y: -40 }, { x: 800, y: 600 }, 6)
  assert.deepEqual(center.delta, { x: 210.5, y: 114 })
  assert.equal(center.guides[0].at, 360)
})

test('drag drops the guide outside the tolerance and rejects snapping past document limits', () => {
  const box = { x: 80, y: 120, w: 60, h: 40 }
  const reference = { x: 100, y: 200, w: 60, h: 40 }
  const result = alignDrag(box, [reference], { x: 17, y: 67 }, { x: -80, y: -120 }, { x: 18, y: 1000 }, 6)
  assert.deepEqual(result, { delta: { x: 17, y: 67 }, guides: [] })
})

test('spacing keeps mapped pairs aligned and opens room for fields and labels', () => {
  const units = [0, 1, 2].flatMap(row => [0, 1].map(column => ({
    id: `${row}:${column}`, x: 120 + column * 310, y: 80 + row * 90, w: 260, h: 65, height: 104,
  })))
  const result = spreadDiagram(units, { maxX: 2000, maxY: 2000 })
  const [left, right, next, nextRight] = result
  assert.equal(left.y, right.y)
  assert.equal(next.y, nextRight.y)
  assert.equal(next.x, left.x)
  assert.equal(right.x - left.x - 260, 112)
  assert.equal(next.y - left.y - left.h, 78)
  const adjusted = units.map((unit, i) => ({ ...unit, ...result[i], h: result[i].h }))
  assert.deepEqual(spreadDiagram(adjusted, { maxX: 2000, maxY: 2000 }), result)
})

test('spread shifts the whole diagram if margins are needed near the document end', () => {
  const units = [
    { id: 'left', x: 710, y: 500, w: 105, h: 80 },
    { id: 'right', x: 850, y: 500, w: 130, h: 80 },
  ]
  const positions = spreadDiagram(units, { maxX: 1000, maxY: 1000 })
  assert(positions[0].x < units[0].x)
  assert.equal(positions[1].x + units[1].w, 1000)
  assert.equal(positions[1].x - positions[0].x - units[0].w, 112)
})

test('relationship labels avoid intervening nodes and overlapping neighbors', () => {
  const nodes = [{ x: 105, y: 17, w: 80, h: 47 }]
  const routes = new Map([
    ['trace', [{ x: 0, y: 40 }, { x: 300, y: 40 }]],
    ['dependency', [{ x: 0, y: 46 }, { x: 300, y: 46 }]],
  ])
  const labels = [...routes].map(([id, route]) => ({ id, route, width: 60, height: 15 }))
  const positions = placeRelationshipLabels(labels, nodes, routes)
  const a = positions.get('trace')
  const b = positions.get('dependency')
  for (const position of [a, b]) assert(position.x + 30 < 105 || position.x - 30 > 185)
  assert(Math.abs(a.x - b.x) >= 60 || Math.abs(a.y - b.y) >= 15)
})

test('marquee hits the path through a narrow strip, including partial and diagonal routes', () => {
  const rect = { x: 40, y: 30, w: 10, h: 50 }
  const route = (...points) => points.map(([x, y]) => ({ x, y }))
  assert(routeIntersectsRect(route([0, 45], [100, 45]), rect))
  assert(routeIntersectsRect(route([0, 20], [45, 20], [45, 90], [0, 90]), rect))
  assert(routeIntersectsRect(route([100, 120], [0, 0]), rect))
  assert.equal(routeIntersectsRect(route([80, 70], [45, 110]), rect), false)
  assert.equal(routeIntersectsRect(route([0, 29], [100, 29]), rect), false)
})
