import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

const require = createRequire(new URL('../../frontend/package.json', import.meta.url))
const { build } = require('esbuild')
const { outputFiles } = await build({
  entryPoints: [fileURLToPath(new URL('../../frontend/src/sequenceLayout.ts', import.meta.url))],
  bundle: true, write: false, format: 'cjs', platform: 'node',
})
const bundle = { exports: {} }
new Function('require', 'module', outputFiles[0].text)(require, bundle)
const { layoutSequence, sequenceFrameName, sequenceMessageGeometry } = bundle.exports

const lifelines = ['client', 'service', 'worker', 'storage'].map((id, index) => ({
  element: { id, type: 'Lifeline', name: id },
  x: 40 + index * 200, y: 60, w: 150, h: 50,
}))
const message = (id, sourceId, targetId, messageSort = 'synchCall') => ({
  id, type: 'message', sourceId, targetId, name: id, properties: { messageSort },
})
const messages = (relations, elements = []) =>
  Object.fromEntries(layoutSequence(lifelines, relations, { elements, interactionId: 'interaction' })
    .messages.map(item => [item.relation.id, item]))

test('keeps sd separate from the interaction name and normalizes legacy custom headers', () => {
  assert.equal(sequenceFrameName('上传交互'), '上传交互')
  assert.equal(sequenceFrameName('上传交互', ' 01.1a 数模上传 '), '01.1a 数模上传')
  assert.equal(sequenceFrameName('上传交互', 'sd 数模上传'), '数模上传')
  assert.equal(sequenceFrameName('上传交互', 'sdk upload'), 'sdk upload')
  assert.equal(sequenceFrameName('上传交互', 'SD'), '上传交互')
})

test('attaches nested replies to their reverse synchronous calls and closes their execution', () => {
  const view = messages([
    message('upload', 'client', 'service'),
    message('convert', 'service', 'worker'),
    message('save', 'worker', 'storage'),
    message('stored', 'storage', 'worker', 'reply'),
    message('converted', 'worker', 'service', 'reply'),
    message('uploaded', 'service', 'client', 'reply'),
  ])
  for (const [callId, replyId] of [['upload', 'uploaded'], ['convert', 'converted'], ['save', 'stored']]) {
    const call = view[callId]
    const reply = view[replyId]
    assert.equal(call.counterpartId, replyId)
    assert.equal(reply.counterpartId, callId)
    assert.equal(reply.sourceActivation, call.activation)
    assert.equal(call.activation.y + call.activation.height, reply.y)
    const request = sequenceMessageGeometry(call)
    const response = sequenceMessageGeometry(reply)
    assert.equal(request.endX, response.startX)
    assert.equal(request.startX, response.endX)
  }
})

test('an omitted return ends before the caller sends its next request', () => {
  const view = messages([
    message('create scenario', 'client', 'service'),
    message('upload', 'client', 'service'),
    message('task id', 'service', 'client', 'reply'),
  ])
  assert.equal(view['create scenario'].counterpartId, undefined)
  assert(view['create scenario'].activation.y + view['create scenario'].activation.height < view.upload.y)
  assert.equal(view.upload.activation.depth, 0)
  assert.equal(view['task id'].counterpartId, 'upload')
})

test('does not treat async work, a wrong destination, or another alt operand as a reply pair', () => {
  const view = messages([
    message('async', 'client', 'worker', 'asynchCall'),
    message('orphan', 'worker', 'client', 'reply'),
    message('query', 'client', 'service'),
    message('wrong target', 'service', 'worker', 'reply'),
    message('other operand', 'service', 'client', 'reply'),
  ], [{
    id: 'alt', type: 'CombinedFragment', ownerId: 'interaction',
    properties: { interactionOperator: 'alt', coveredFrom: 3, coveredTo: 5, guards: ['available', 'else'] },
  }])
  for (const id of ['async', 'orphan', 'query', 'wrong target', 'other operand']) {
    assert.equal(view[id].counterpartId, undefined)
  }
  assert(view.async.activation.y + view.async.activation.height < view.orphan.y)
})

test('identifies the call and reply gaps shown in the twelve-message upload scenario', () => {
  const viewport = { element: { id: 'viewport', type: 'Lifeline', name: 'Viewport' }, x: 840, y: 60, w: 150, h: 50 }
  const relations = [
    message('1', 'client', 'service'),
    message('2', 'client', 'service'),
    message('3', 'service', 'client', 'reply'),
    message('4', 'service', 'worker', 'asynchCall'),
    message('5', 'worker', 'storage'),
    message('6', 'worker', 'service', 'reply'),
    message('7', 'client', 'service'),
    message('8', 'client', 'service'),
    message('9', 'client', 'viewport'),
    message('10', 'viewport', 'service'),
    message('11', 'service', 'viewport', 'reply'),
    message('12', 'viewport', 'client', 'reply'),
  ]
  const view = layoutSequence([...lifelines, viewport], relations).messages
  const unmatched = sort => view.filter(item => item.sort === sort && !item.counterpartId).map(item => item.seqNo)
  assert.deepEqual(unmatched('synchCall'), [1, 5, 7, 8])
  assert.deepEqual(unmatched('reply'), [6])
  assert.deepEqual(view.filter(item => item.sort === 'reply' && item.counterpartId).map(item => item.counterpartId),
    ['2', '10', '9'])
})
