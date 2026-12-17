import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

const require = createRequire(new URL('../../frontend/package.json', import.meta.url))
const { build } = require('esbuild')
const { createElement } = require('react')
const { renderToStaticMarkup } = require('react-dom/server')
const { outputFiles } = await build({
  stdin: {
    contents: "export * from './packageMembers'; export { ExportDiagram } from './DiagramComparison'",
    resolveDir: fileURLToPath(new URL('../../frontend/src/', import.meta.url)),
  },
  bundle: true, write: false, format: 'cjs', packages: 'external', platform: 'node', jsx: 'automatic',
})
const bundle = { exports: {} }
new Function('require', 'module', 'localStorage', outputFiles[0].text)(require, bundle, { getItem: () => 'zh' })
const { fitPackageMembers, layoutPackageMembers, ExportDiagram } = bundle.exports

const element = (id, type, name = id, ownerId = null) => ({
  id, type, name, ownerId, stereotypes: [], documentation: '', taggedValues: {}, xmiId: null,
})
const position = (element, x, y, w = 240, h = 135, style = {}) => ({ element, x, y, w, h, style })
const longName = '客户需求验收与复杂装配模型在多种版本环境下加载后完成结构核对、查看状态以及恢复后的结果一致性'
const fixture = () => {
  const root = element('pkg', 'Package', '05 需求验证')
  const members = Array.from({ length: 64 }, (_, i) => element('item-' + i, 'TestCase',
    i === 63 ? longName : 'TC-' + (i + 1) + ' 需求验收', root.id))
  return { root, members, byOwner: new Map([[root.id, members]]),
    byId: new Map([root, ...members].map(item => [item.id, item])) }
}

test('opens enough room for all 64 members and keeps the complete last member name', () => {
  const { root, byOwner, byId } = fixture()
  const original = position(root, 20, 30, 168)
  const displayed = fitPackageMembers('pkg', original, byOwner, byId)
  const { rows, lineHeight } = displayed.packageMembers
  assert.equal(rows.length, 64)
  assert(rows.at(-1).lines.length > 1)
  assert.equal(rows.at(-1).lines.join(''), longName)
  assert(displayed.h > original.h)
  assert(rows.at(-1).baseline + (rows.at(-1).lines.length - 1) * lineHeight < displayed.h)
  assert.equal(fitPackageMembers('pkg', displayed, byOwner, byId).h, displayed.h)
})

test('wraps wide Latin member names within a narrow package', () => {
  const { root, members, byOwner, byId } = fixture()
  const name = 'W'.repeat(30)
  members[0].name = name
  const original = position(root, 20, 30, 100)
  const { rows, fontSize } = fitPackageMembers('pkg', original, byOwner, byId).packageMembers
  assert.equal(rows[0].lines.join(''), name)
  assert(rows[0].lines.every(line => line.length * fontSize <= original.w - 28))
})

test('keeps unrelated columns in place when a package grows into the space below', () => {
  const { root, byOwner, byId } = fixture()
  const upper = position(root, 20, 30)
  const next = position(element('notes', 'Comment'), 24, 190, 160, 90)
  const continuation = position(element('more', 'Comment'), 24, 324)
  const right = position(element('right', 'Package'), 320, 190)
  const [expanded, moved, following, unrelated] = layoutPackageMembers('pkg',
    [upper, next, continuation, right], byOwner, byId)
  assert(moved.y >= expanded.y + expanded.h + 16)
  assert(following.y >= moved.y + moved.h + 16)
  assert.equal(unrelated, right)
  assert.equal(upper.h, 135)
  assert.equal(next.y, 190)
})

test('includes explicit packaged references once and keeps the selected member filter', () => {
  const { root, members, byOwner, byId } = fixture()
  const extra = element('external-item', 'Operation', '导出的操作')
  byId.set(extra.id, extra)
  root.properties = { packagedElement: [members[0].id, extra.id] }
  const filtered = position(root, 20, 30, 200, 135, { compartments: 'operations' })
  assert.deepEqual(fitPackageMembers('pkg', filtered, byOwner, byId).packageMembers.rows.map(row => row.id),
    [extra.id])
  const all = fitPackageMembers('pkg', { ...filtered, style: {} }, byOwner, byId)
  assert.equal(all.packageMembers.rows.length, members.length + 1)
  const hidden = { ...filtered, style: { compartments: 'none' } }
  assert.equal(fitPackageMembers('pkg', hidden, byOwner, byId), hidden)
  assert.deepEqual(fitPackageMembers('bdd', filtered, byOwner, byId).packageMembers.rows.map(row => row.id), [extra.id])
})

test('renders the full package members in exported SVG, including a reference symbol', () => {
  const { root, members } = fixture()
  const id = 'package-diagram'
  const reference = 'instance-7b141435-400a-4ef8-ab2d-79f6338435f1'
  const notation = (notationId, x) => ({ id: notationId, diagramId: id, elementId: root.id,
    x, y: 40, width: 168, height: 130, style: {} })
  const snapshot = {
    revision: 1, elements: [root, ...members], relationships: [], comments: [],
    diagrams: [{ id, kind: 'pkg', name: 'NextOne 逆向设计导航', ownerId: root.id,
      elementIds: [root.id], relationshipIds: [], hiddenRelationshipIds: [], style: { frame: 'on' } }],
    notations: [notation('package-symbol', 40), notation(reference, 340)],
  }
  const context = { nodeSize: { width: 168, height: 130 }, typeInfo: new Map(),
    codeOf: type => type.toUpperCase(), frameDefaultOpen: true }
  const markup = renderToStaticMarkup(createElement(ExportDiagram, { snapshot, id, context }))
  assert.equal((markup.match(/data-package-member=/g) ?? []).length, 128)
  assert.equal((markup.match(/data-package-member="item-63"/g) ?? []).length, 2)
  assert(markup.replace(/<[^>]+>/g, '').includes(longName))
  assert(!markup.includes('… 61'))
})
