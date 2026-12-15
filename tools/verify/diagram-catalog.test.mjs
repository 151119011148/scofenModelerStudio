import { test } from 'node:test'
import assert from 'node:assert/strict'
import { diagramGroups, filterGroups } from '../../frontend/src/diagramCatalog.ts'

const folder = (id, name, ownerId = null, type = 'Package') => [id, { id, name, ownerId, type }]
const elements = new Map([folder('a', '设计'), folder('b', '设计'), folder('block', '宿主', 'b', 'Block')])
const diagrams = [
  { id: 'a', ownerId: 'a', kind: 'bdd', name: '03.10 数据结构' },
  { id: 'b', ownerId: 'block', kind: 'bdd', name: '03.2 插件接口' },
  { id: 'c', ownerId: 'a', kind: 'bdd', customTypeId: 'context', name: '01 上下文' },
]
const groups = mode => diagramGroups(diagrams, elements, mode, kind => kind === 'context' ? '上下文图' : '模块定义图', 'zh', '未分包')

test('Diagram tree keeps custom types and does not rearrange the source snapshot', () => {
  const tree = groups('type')
  assert.deepEqual(tree.map(g => [g.label, g.items.map(i => i.diagram.id)]), [['模块定义图', ['b','a']], ['上下文图', ['c']]])
  assert.deepEqual(diagrams.map(d => d.id), ['a','b','c'])
})
test('Name groups use section numbers, and list order is numeric', () => {
  assert.deepEqual(groups('name').map(g => g.label), ['01', '03'])
  assert.deepEqual(groups('list')[0].items.map(i => i.diagram.id), ['c','b','a'])
})
test('An indirect owner resolves to its nearest package, preserving distinct packages with identical labels', () => {
  const tree = groups('package')
  assert.equal(tree.length, 2)
  assert.equal(tree.find(g => g.key === 'b').items[0].ownerPath, '设计 / 宿主')
  assert.equal(filterGroups(tree, 'ＢＤＤ 03.2 宿主', new Set(['b']))[0].items[0].diagram.id, 'b')
  assert.deepEqual(filterGroups(tree, '宿主', new Set(['a'])), [])
})
test('Missing or cyclic owners never lose diagrams or hang the browser', () => {
  const loop = new Map([folder('a', 'A', 'a', 'Block')])
  const tree = diagramGroups(diagrams, loop, 'package', k => k, 'en', 'Other')
  assert.equal(tree[0].label, 'Other')
  assert.equal(tree[0].items.length, diagrams.length)
})
