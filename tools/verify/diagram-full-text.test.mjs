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
    contents: [
      "export { ExportDiagram } from './DiagramComparison'",
      "export { fitDiagramText, layoutDiagramText, layoutNodeHeading } from './diagramText'",
      "export { layoutAssociationEnds } from './AssociationEndLabels'",
      "export { layoutDiagramRelationLabels } from './diagramRelationLabels'",
      "export { wrapLabel } from './notation'",
      "export { layoutSequence } from './sequenceLayout'",
      "export { fixedFrameOf, frameBoundsPatch, includeFrame } from './diagramFrame'",
    ].join('\n'),
    resolveDir: fileURLToPath(new URL('../../frontend/src/', import.meta.url)),
  },
  bundle: true, write: false, format: 'cjs', packages: 'external', platform: 'node', jsx: 'automatic',
})
const bundle = { exports: {} }
new Function('require', 'module', 'localStorage', outputFiles[0].text)(require, bundle, { getItem: () => 'zh' })
const { ExportDiagram, fitDiagramText, layoutDiagramText, layoutNodeHeading, layoutAssociationEnds, layoutDiagramRelationLabels,
  layoutSequence, wrapLabel, fixedFrameOf, frameBoundsPatch, includeFrame } = bundle.exports

const element = (id, type, name, ownerId = null, properties = {}) => ({
  id, type, name, ownerId, properties, stereotypes: [], taggedValues: {}, documentation: '', xmiId: null,
})
const pos = (element, x = 40, y = 60, w = 144, h = 64, style = {}) => ({ element, x, y, w, h, style })
const context = {
  typeInfo: new Map(), codeOf: type => type, nodeSize: { width: 144, height: 64 },
  childrenByOwner: new Map(), elementById: new Map(), frameDefaultOpen: true,
}
const visibleText = markup => markup.replace(/<title>.*?<\/title>/gs, '').replace(/<[^>]+>/g, '')
const longName = 'entity / repository / snapshotQueryBaseline / reusableDatabaseGateway'
const narrative = '无可用连接时保留原工件及待验证的依赖引用，恢复后逐项重新校验'

const exportMarkup = (kind, placements, owned = [], relationships = [], ownerId, style = {}) => {
  const id = 'diagram'
  const elements = [...new Map([...placements.map(p => p.element), ...owned].map(item => [item.id, item])).values()]
  const notations = placements.map((p, index) => ({ diagramId: id, elementId: p.element.id, id: 'notation-' + index,
    x: p.x, y: p.y, width: p.w, height: p.h, style: p.style }))
  const snapshot = { revision: 1, elements, relationships, notations, comments: [],
    diagrams: [{ id, kind, ownerId, name: '全文回归图', elementIds: [...new Set(placements.map(p => p.element.id))],
      relationshipIds: relationships.map(rel => rel.id), hiddenRelationshipIds: [], style }] }
  return renderToStaticMarkup(createElement(ExportDiagram, { snapshot, id, context }))
}

test('wraps all identifier characters and tracks authored blank lines', () => {
  assert.equal(wrapLabel(longName, 110, 12).join(''), longName)
  assert.deepEqual(wrapLabel('标题\r\n\r\n  正文🌐 / 尾部', 500, 12), ['标题', '', '  正文🌐 / 尾部'])
  assert.equal(wrapLabel('中文NextONEWWWW🌐', 28, 12).join(''), '中文NextONEWWWW🌐')
})

test('displays the full long package title and makes room for the next shape', () => {
  const pkg = pos(element('pkg', 'Package', longName), 40, 60, 115, 30)
  const next = pos(element('next', 'Package', 'adapter'), 40, 100)
  const [display, shifted] = layoutDiagramText('pkg', [pkg, next], context)
  assert(display.h > pkg.h)
  assert(shifted.y >= display.y + display.h)
  assert.equal(pkg.h, 30)
  assert.equal(next.y, 100)
  const markup = exportMarkup('pkg', [pkg, next])
  assert(visibleText(markup).includes(longName))
  assert(!visibleText(markup).includes('…'))
})

test('keeps every class, block and enumeration member in the exported drawing', () => {
  const block = element('block', 'Block', '处理未完成的全文、附件和完整命名空间')
  const classifier = element('class', 'Class', longName)
  const enumeration = element('enum', 'Enumeration', '检查结果')
  const named = (id, owner, type, count) => Array.from({ length: count }, (_, index) =>
    element(id + index, type, id + index + narrative, owner))
  const fields = named('property', block.id, 'Property', 10)
  const operations = named('operation', classifier.id, 'Operation', 12)
  const literals = named('literal', enumeration.id, 'EnumerationLiteral', 8)
  const markup = exportMarkup('bdd', [pos(block), pos(classifier, 330), pos(enumeration, 620)],
    [...fields, ...operations, ...literals])
  const text = visibleText(markup)
  for (const member of [...fields, ...operations, ...literals]) {
    assert(text.includes(member.name), member.id)
    assert(markup.includes(`data-diagram-member="${member.id}"`), member.id)
  }
  assert(!text.includes('…'))
})

test('fits requirement text, comment body and long names at large font sizes', () => {
  const requirement = element('req', 'Requirement', longName, null, { id: 'REQ-42', text: '第一段\n\n' + narrative })
  const note = element('note', 'Comment', '处理说明', null, { body: narrative.repeat(3) })
  const narrow = pos(requirement, 40, 60, 140, 60, { fontSize: '36' })
  const fitted = fitDiagramText('req', narrow, context)
  assert(fitted.h > layoutNodeHeading(fitted, context).height)
  const text = visibleText(exportMarkup('req', [narrow, pos(note, 410)]))
  for (const expected of [longName, 'ID = REQ-42', '第一段', narrative.repeat(3)]) assert(text.includes(expected))
})

test('includes full BDD field signatures and visible association role and relation labels', () => {
  const block = element('block', 'Block', longName)
  const operation = element('op', 'Operation', '处理项目中待检验的模型修订与旧版数据转换', block.id, { type: 'SnapshotResult' })
  const other = element('other', 'Block', '归档')
  const relationName = narrative.repeat(3)
  const rel = { id: 'edge', type: 'association', sourceId: block.id, targetId: other.id,
    name: relationName, properties: { sourceRole: longName, sourceMultiplicity: '1..*' } }
  const markup = exportMarkup('bdd', [pos(block), pos(operation, 40, 124), pos(other, 630, 300)], [], [rel])
  assert(markup.includes('data-bdd-field="op"'))
  const text = visibleText(markup)
  for (const expected of [relationName, operation.name + '() : SnapshotResult', '1..* ' + longName]) assert(text.includes(expected))
  const endpoints = layoutAssociationEnds([{ end: 'source', role: longName, multiplicity: '1..*' }],
    [{ x: 4, y: 20 }, { x: 170, y: 20 }], 22)
  assert(endpoints[0].label.lines.length > 1)
  assert.equal(endpoints[0].label.lines.join(''), '1..* ' + longName)
})

test('puts wrapped relation and endpoint labels outside tight symbols and clear of each other', () => {
  const relation = { id: 'edge', type: 'association', sourceId: 'a', targetId: 'b',
    name: narrative.repeat(3), properties: { sourceRole: longName, targetRole: longName } }
  const symbols = [{ x: 0, y: 0, w: 180, h: 120 }, { x: 0, y: 136, w: 180, h: 120 }]
  const routes = new Map([['edge', [{ x: 90, y: 120 }, { x: 90, y: 136 }]]])
  const { positions, labels } = layoutDiagramRelationLabels([relation], routes, symbols, 'd', 'pkg')
  const boxes = labels.map(({ id, width, height }) => {
    const p = positions.get(id)
    return { x: p.x - width / 2, y: p.y - height / 2, w: width, h: height }
  })
  const intersects = (a, b) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y
  assert.equal(boxes.length, 3)
  assert(boxes.every((box, index) => ![...symbols, ...boxes.slice(index + 1)].some(other => intersects(box, other))))
})

test('sequence captions, frames and guards stay complete within the export bounds', () => {
  const owner = element('interaction', 'Interaction', longName)
  const left = element('left', 'Lifeline', narrative, owner.id)
  const right = element('right', 'Lifeline', longName, owner.id)
  const fragment = element('fragment', 'CombinedFragment', '分支', owner.id, {
    interactionOperator: 'alt', coveredFrom: 1, coveredTo: 2, guards: [narrative, longName],
  })
  const relations = [
    { id: 'call', type: 'message', sourceId: left.id, targetId: right.id, name: narrative.repeat(3),
      properties: { messageSort: 'synchCall' } },
    { id: 'return', type: 'message', sourceId: right.id, targetId: left.id, name: longName,
      properties: { messageSort: 'reply' } },
  ]
  const positions = [pos(left), pos(right, 265), pos(fragment, 40, 160)]
  const title = narrative.repeat(2)
  const view = layoutSequence(positions, relations, {
    interactionId: owner.id, elements: [owner, fragment], frameStyle: { frameTitle: title },
  })
  const caption = view.messages[0].caption
  assert(caption.lines.length > 1)
  assert(view.lifelines[0].height > 44)
  assert(caption.x >= view.box.left && caption.x + caption.w <= view.box.right)
  const text = visibleText(exportMarkup('seq', positions, [owner], relations, owner.id, { frameTitle: title }))
  for (const expected of [narrative.repeat(3), title, `[${longName}]`, `[${narrative}]`]) assert(text.includes(expected))
  const heading = exportMarkup('seq', positions, [owner], relations, owner.id, { frameTitle: 'sd ' + longName })
  assert.match(heading, /data-frame-kind="sd" data-frame-title="sd entity/)
  assert.match(heading, /data-seq-frame-keyword="true">sd<\/tspan>/)
})

test('reserves space for wrapped swimlane headings without covering lane actions', () => {
  const lane = pos(element('lane', 'ActivityPartition', longName), 40, 60, 160, 220, { fontSize: 26 })
  const action = pos(element('action', 'OpaqueAction', '检查'), 60, 103, 100, 44)
  const [fitted, moved] = layoutDiagramText('act', [lane, action], { ...context, swimlaneLayout: 'vertical' })
  assert(moved.y >= fitted.y + fitted.swimlaneHeader.height)
  assert(moved.y + moved.h <= fitted.y + fitted.h)
  assert.equal(action.y, 103)

  const column = { ...lane, h: 34, style: { ...lane.style, swimlaneAxis: 'column' } }
  const gridContext = { ...context, swimlaneLayout: 'grid' }
  const fittedColumn = fitDiagramText('act', column, gridContext)
  assert.equal(fittedColumn.y + fittedColumn.h, column.y + column.h)
  assert(visibleText(exportMarkup('act', [lane, action])).includes(longName))
})

test('fixed diagram frame keeps its saved rectangle while export includes content outside it', () => {
  const fixed = { x: -15, y: 20, w: 600, h: 400 }
  const style = frameBoundsPatch(fixed)
  assert.deepEqual(fixedFrameOf(style), fixed)
  assert.equal(fixedFrameOf({ frameBounds: '0,0,119,400' }), undefined)
  const pkg = pos(element('pkg', 'Package', longName), 790, 520, 140, 64)
  const frame = /data-frame-fixed="true"><rect x="-15" y="20" width="600" height="400"/
  for (const positions of [[], [pos(pkg.element)], [pkg]]) {
    const markup = exportMarkup('pkg', positions, [], [], null, style)
    assert.match(markup, frame)
    if (!positions.length) continue
    assert(visibleText(markup).includes(longName))
  }
  const markup = exportMarkup('pkg', [pkg], [], [], null, style)
  const [x, y, w, h] = markup.match(/viewBox="([^"]+)"/)[1].split(' ').map(Number)
  assert(x + w >= pkg.x + pkg.w && y + h >= pkg.y + pkg.h)
  assert.deepEqual(includeFrame({ left: 790, top: 520, right: 930, bottom: 584 }, fixed),
    { left: -15, top: 20, right: 930, bottom: 584 })
})

test('sequence messages extend the usable drawing area without resizing a fixed sd frame', () => {
  const interaction = element('i', 'Interaction', longName)
  const a = pos(element('a', 'Lifeline', 'Caller', interaction.id))
  const b = pos(element('b', 'Lifeline', 'Receiver', interaction.id), 330)
  const fixed = { x: 5, y: 8, w: 220, h: 130 }
  const options = { interactionId: interaction.id, elements: [interaction], frameStyle: frameBoundsPatch(fixed) }
  const messages = Array.from({ length: 6 }, (_, index) => ({
    id: 'm-' + index, type: 'message', name: 'Call ' + index, sourceId: 'a', targetId: 'b',
    properties: { messageSort: 'synchCall', messageOrder: index + 1 },
  }))
  for (const relations of [[], messages]) {
    const { frame, box } = layoutSequence([a, b], relations, options)
    assert.deepEqual([frame.x, frame.y, frame.width, frame.height], [fixed.x, fixed.y, fixed.w, fixed.h])
    assert(box.right > fixed.x + fixed.w && box.bottom > fixed.y + fixed.h)
    assert(frame.fit.w > fixed.w)
  }
})
