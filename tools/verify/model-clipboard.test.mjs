import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
const require = createRequire(new URL('../../frontend/package.json', import.meta.url))
const { build } = require('esbuild')
const source = await build({ entryPoints: [fileURLToPath(new URL('../../frontend/src/modelClipboard.ts', import.meta.url))],
  bundle: true, write: false, format: 'esm', platform: 'node' })
const { captureModelClipboard: copy, planModelPaste: paste, clipboardSymbols } =
  await import('data:text/javascript;base64,' + Buffer.from(source.outputFiles[0].text).toString('base64'))
const element = (id, ownerId, type = 'Block', properties = {}) => ({
  id, ownerId, type, name: id, properties, documentation: 'Documentation ' + id, stereotypes: [], taggedValues: {}, xmiId: 'xmi-' + id,
})
const fixture = () => ({
  revision: 1,
  elements: [element('root', null, 'Package'), element('target', 'root', 'Package'),
    element('package', 'root', 'Package'), element('a', 'package'), element('b', 'package'),
    element('field', 'a', 'PartProperty', { type: 'b', nested: { references: ['b', 'external'] } }), element('external', 'root')],
  relationships: [{ id: 'ab', name: 'link', type: 'association', ownerId: 'package', sourceId: 'a', targetId: 'b',
    documentation: 'Link documentation', stereotypes: [], taggedValues: { tag: 'a' },
    properties: { 'route:d': [{ x: 100, y: 90, anchor: { side: 'right', ratio: .5 } }, { x: 300, y: 90 }],
      'style:d': { stroke: '#123456' }, memberEnd: ['field'], 'style:unrelated': { stroke: '#000000' } } }],
  diagrams: [{ id: 'd', name: 'View', kind: 'bdd', ownerId: 'package', elementIds: ['a', 'b'], relationshipIds: ['ab'],
    hiddenRelationshipIds: ['ab'], style: { frame: 'off' } }],
  notations: [
    { id: 'n-d-a', diagramId: 'd', elementId: 'a', x: 20, y: 40, width: 80, height: 100, style: { fill: '#112233', shapeVariant: 'database' } },
    { id: 'n-d-b', diagramId: 'd', elementId: 'b', x: 300, y: 40, width: 120, height: 140, style: { fontSize: '18' } },
  ],
})
const options = overrides => ({ ownerId: 'target', suffix: 'copy', ...overrides })
const operation = (plan, type) => plan.operations.filter(o => o.type === type).map(o => o.payload)

test('a copied package freezes its whole owned structure, diagrams and nested references', () => {
  const model = fixture(), snapshot = copy(model, { projectId: 'p', source: 'tree', elementIds: ['package'] })
  model.elements.find(e => e.id === 'field').properties.nested.references[0] = 'changed'
  assert.deepEqual(snapshot.elements.find(e => e.id === 'field').properties.nested.references, ['b', 'external'])
  const plan = paste(snapshot, model, options())
  const elements = operation(plan, 'CREATE_ELEMENTS')[0].elements
  const byName = Object.fromEntries(elements.map(e => [e.name, e]))
  assert.equal(byName.package.ownerId, 'target')
  assert.equal(byName.a.ownerId, byName.package.id)
  assert.equal(byName.field.ownerId, byName.a.id)
  assert.equal(byName.field.properties.type, byName.b.id)
  assert.deepEqual(byName.field.properties.nested.references, [byName.b.id, 'external'])
  assert(elements.every(e => !e.xmiId && !model.elements.some(old => old.id === e.id)))
  const diagram = operation(plan, 'CREATE_DIAGRAM')[0], content = operation(plan, 'SET_DIAGRAM_CONTENT')[0]
  const relation = operation(plan, 'CREATE_RELATIONSHIP')[0]
  assert.equal(diagram.ownerId, byName.package.id)
  assert.equal(relation.ownerId, byName.package.id)
  assert.equal(relation.sourceId, byName.a.id)
  assert.equal(relation.targetId, byName.b.id)
  assert.equal(relation.taggedValues.tag, 'a')
  assert.deepEqual(diagram.relationshipIds, [relation.id])
  assert.deepEqual(content.hiddenRelationshipIds, [relation.id])
  assert.deepEqual(content.notations[0].style, { fill: '#112233', shapeVariant: 'database' })
  assert.equal(content.notations[0].width, 80)
  assert.deepEqual(relation.properties['route:' + diagram.id], snapshot.relationships[0].properties['route:d'])
  assert.equal(relation.properties['style:' + diagram.id].stroke, '#123456')
  assert.equal(relation.properties['style:unrelated'], undefined)
  assert.equal(operation(plan, 'SET_DIAGRAM_STYLE')[0].style.frame, 'off')
  assert.deepEqual(clipboardSymbols(snapshot).map(n => n.elementId), ['package'])
})

test('canvas cloning translates manual paths and retains endpoint anchors and symbol styling', () => {
  const model = fixture(), snapshot = copy(model, { projectId: 'p', source: 'canvas', elementIds: ['a', 'b'], diagramId: 'd' })
  const plan = paste(snapshot, model, options({ diagramId: 'd', offset: { x: 48, y: 24 } }))
  const relation = operation(plan, 'CREATE_RELATIONSHIP')[0]
  assert.deepEqual(relation.properties['route:d'], [
    { x: 148, y: 114, anchor: { side: 'right', ratio: .5 } }, { x: 348, y: 114 },
  ])
  const rows = operation(plan, 'SET_DIAGRAM_CONTENT')[0].notations
  assert.deepEqual([rows[0].x, rows[0].y, rows[0].width, rows[0].height], [68, 64, 80, 100])
  assert.equal(rows[0].style.fill, '#112233')
  assert.equal(rows[1].style.fontSize, '18')
  assert.deepEqual(operation(plan, 'SET_DIAGRAM_CONTENT')[0].expectedElementIds, ['a', 'b'])
})

test('only roots need collision names; deep children retain their own names and owners', () => {
  const model = fixture(), snapshot = copy(model, { projectId: 'p', source: 'tree', elementIds: ['a', 'field'] })
  model.elements.push(element('taken', 'package')); model.elements.at(-1).name = 'a copy'
  const plan = paste(snapshot, model, options({ ownerId: 'package' }))
  const rows = operation(plan, 'CREATE_ELEMENTS')[0].elements
  assert.deepEqual(rows.map(e => e.name), ['a copy 2', 'field'])
  assert.equal(rows[1].ownerId, rows[0].id)
})

test('reference pasting creates only symbols and never clones or alters model elements', () => {
  const model = fixture(), original = structuredClone(model)
  const snapshot = copy(model, { projectId: 'p', source: 'canvas', elementIds: ['a', 'b'], diagramId: 'd' })
  const plan = paste(snapshot, model, options({ diagramId: 'd', reference: true }))
  assert.deepEqual(plan.operations.map(o => o.type), ['CREATE_NOTATION_INSTANCE', 'CREATE_NOTATION_INSTANCE'])
  assert.deepEqual(plan.operations.map(o => o.payload.elementId), ['a', 'b'])
  assert(plan.operations.every(o => /^instance-[0-9a-f-]{36}$/.test(o.payload.id)))
  assert.deepEqual(model, original)
  assert.equal(plan.elementCount, 0)
})

test('copying a reference symbol uses that symbol geometry, not another representation', () => {
  const model = fixture()
  model.notations.push({ ...model.notations[0], id: 'instance-11111111-1111-4111-8111-111111111111', x: 700 })
  const snapshot = copy(model, { projectId: 'p', source: 'canvas', elementIds: ['a'], diagramId: 'd',
    notationIds: [model.notations.at(-1).id] })
  assert.equal(snapshot.symbols.length, 1)
  assert.equal(snapshot.symbols[0].x, 700)
  const plan = paste(snapshot, model, options({ diagramId: 'd' }))
  assert.equal(operation(plan, 'SET_DIAGRAM_CONTENT')[0].notations[0].x, 724)
})

test('reference paste into another diagram carries only per-diagram edge appearance', () => {
  const model = fixture()
  model.diagrams.push({ id: 'other', kind: 'bdd', name: 'Other', ownerId: 'target', elementIds: [], relationshipIds: [] })
  const snapshot = copy(model, { projectId: 'p', source: 'canvas', elementIds: ['a', 'b'], diagramId: 'd' })
  const plan = paste(snapshot, model, options({ diagramId: 'other', reference: true }))
  assert.deepEqual(operation(plan, 'UPDATE_PROPERTY').map(o => [o.id, o.key]), [['ab', 'style:other'], ['ab', 'route:other']])
  assert.equal(operation(plan, 'UPDATE_PROPERTY')[1].value[0].x, 124)
  assert.equal(operation(plan, 'CREATE_ELEMENTS').length, 0)
  assert.equal(operation(plan, 'CREATE_RELATIONSHIP').length, 0)
})

test('member copying on the same canvas retains each original semantic owner', () => {
  const model = fixture(), snapshot = copy(model, { projectId: 'p', source: 'tree', elementIds: ['field'] })
  const plan = paste(snapshot, model, options({ diagramId: 'd', ownerId: 'root', rootOwners: { field: 'a' } }))
  assert.equal(operation(plan, 'CREATE_ELEMENTS')[0].elements[0].ownerId, 'a')
})

test('literal text, stereotype names, colors and anchor enums are not mistaken for model ids', () => {
  const model = fixture()
  model.elements.push(element('red', 'package'), element('right', 'package'))
  model.elements.find(e => e.id === 'field').properties = { type: 'red', defaultValue: 'red', alias: 'right' }
  const a = model.elements.find(e => e.id === 'a')
  a.stereotypes = ['red']; a.taggedValues = { name: 'right' }
  model.notations[0].style.fill = 'red'
  const snapshot = copy(model, { projectId: 'p', source: 'tree', elementIds: ['package'] })
  snapshot.literalPropertyKeys = { field: ['alias'] }
  const plan = paste(snapshot, model, options())
  const rows = operation(plan, 'CREATE_ELEMENTS')[0].elements
  const field = rows.find(e => e.name === 'field'), red = rows.find(e => e.name === 'red')
  assert.equal(field.properties.type, red.id)
  assert.equal(field.properties.defaultValue, 'red')
  assert.equal(field.properties.alias, 'right')
  assert.deepEqual(rows.find(e => e.name === 'a').stereotypes, ['red'])
  assert.deepEqual(rows.find(e => e.name === 'a').taggedValues, { name: 'right' })
  assert.equal(operation(plan, 'SET_DIAGRAM_CONTENT')[0].notations[0].style.fill, 'red')
  const diagram = operation(plan, 'CREATE_DIAGRAM')[0]
  assert.equal(operation(plan, 'CREATE_RELATIONSHIP')[0].properties['route:' + diagram.id][0].anchor.side, 'right')
})

test('copying a diagram owner on a canvas does not select all symbols on its owned diagram', () => {
  const model = fixture()
  model.diagrams[0].ownerId = 'a'
  const snapshot = copy(model, { projectId: 'p', source: 'canvas', elementIds: ['a'], diagramId: 'd' })
  assert.equal(snapshot.notations.length, 2)
  assert.deepEqual(clipboardSymbols(snapshot).map(n => n.elementId), ['a'])
  const plan = paste(snapshot, model, options({ diagramId: 'd' }))
  const target = operation(plan, 'SET_DIAGRAM_CONTENT').find(o => o.diagramId === 'd')
  assert.equal(target.notations.length, 1)
  assert.equal(plan.elementCount, 2)
})
