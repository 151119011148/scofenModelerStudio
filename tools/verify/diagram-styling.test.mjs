import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

const require = createRequire(new URL('../../frontend/package.json', import.meta.url))
const { build } = require('esbuild')
const { renderToStaticMarkup } = require('react-dom/server')
const { outputFiles } = await build({
  stdin: {
    contents: "export { renderDiagramNode } from './DiagramNode'; export { applyPatchChanges } from './modelPatch'; export { nodeCaptionLayout } from './shapeStyle'",
    resolveDir: fileURLToPath(new URL('../../frontend/src/', import.meta.url)),
  },
  bundle: true, write: false, format: 'cjs', packages: 'external', platform: 'node', jsx: 'automatic',
})
const bundle = { exports: {} }
new Function('require', 'module', 'localStorage', outputFiles[0].text)(require, bundle, { getItem: () => 'zh' })
const { renderDiagramNode, applyPatchChanges, nodeCaptionLayout } = bundle.exports

test('a bulk font patch retains untouched model tables and the unchanged notations', () => {
  const base = {
    revision: 14,
    elements: Array.from({ length: 2900 }, (_, i) => ({ id: 'e-' + i })),
    relationships: [{ id: 'r-1' }],
    diagrams: [{ id: 'd-1' }],
    notations: Array.from({ length: 600 }, (_, i) => ({ id: 'n-' + i, style: { fontSize: '12' } })),
  }
  const updates = base.notations.slice(30, 230).map(({ id }) =>
    ({ op: 'update', objectType: 'notation', id, after: { id, style: { fontSize: '35' } } }))
  const next = applyPatchChanges(base, updates)
  assert.equal(next.elements, base.elements)
  assert.equal(next.relationships, base.relationships)
  assert.equal(next.diagrams, base.diagrams)
  assert.equal(next.notations[0], base.notations[0])
  assert.equal(next.notations[229].style.fontSize, '35')
  assert.equal(base.notations[229].style.fontSize, '12')
  assert.deepEqual(next.notations.map(item => item.id), base.notations.map(item => item.id))
  assert.equal(applyPatchChanges(base, [{ op: 'update', objectType: 'notation', id: 'missing', after: { id: 'missing' } }]), null)
})

const context = {
  codeOf: value => value, typeInfo: new Map(), seqLifelineById: new Map(),
  childrenByOwner: new Map(), elementById: new Map(),
}

test('35 px requirement and comment names have separate rows from their type labels', () => {
  for (const type of ['Requirement', 'Comment']) {
    const position = { element: { id: type, type, name: 'PLT-03 插件注册与精确版本组合以及工作区插件隔离' },
      x: 100, y: 120, w: 350, h: 190, style: { fontSize: '35' } }
    const svg = renderToStaticMarkup(renderDiagramNode(position, context, 'below'))
    const titleTag = svg.match(/<text[^>]*class="node-name"[^>]*>/)?.[0]
    const typeTag = svg.match(/<text[^>]*class="node-type"[^>]*>/)?.[0]
    assert(titleTag && typeTag)
    assert.match(titleTag, /font-size:35px/)
    const y = (tag) => Number(tag.match(/ y="([^"]+)"/)[1])
    const typeSize = Number(typeTag.match(/font-size:([0-9.]+)px/)[1])
    assert(y(typeTag) - typeSize / 2 > position.y)
    assert(y(titleTag) - 35 / 2 > y(typeTag) + typeSize / 2)
    assert((svg.match(/<tspan/g) ?? []).length > 1)
  }
})

test('caption layout fits both rows and wraps within short heading compartments', () => {
  for (const height of [22, 49, 60, 190]) {
    const layout = nodeCaptionLayout(height, 48)
    assert(layout.fontSize > 0 && layout.fontSize <= 48)
    assert(layout.nameY - layout.fontSize / 2 > layout.typeY + layout.typeFontSize / 2)
    assert(layout.nameY + (layout.maxLines - 1) * layout.lineHeight + layout.fontSize / 2 <= height)
  }
})
