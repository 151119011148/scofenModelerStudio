import { test } from 'node:test'
import assert from 'node:assert/strict'
import { barLabel, scheduleRows } from '../../frontend/src/ganttSchedule.ts'

const task = (id, name, ownerId, startDate = '2026-11-23') => ({
  id, name, ownerId, type: 'Package', properties: { 'schedule:dates': { startDate, endDate: '2027-02-20' } },
})

test('Numbered objectives keep HTML colors across dates and missing parent rows', () => {
  const elements = [
    task('p4', 'O4 Four', null), task('p3', 'O3 Three', null, '2026-12-07'),
    task('kr', 'Milestone prep', 'p3'), task('detail', 'W02-3 Deliver', 'kr'),
  ]
  const rows = scheduleRows({ elementIds: elements.map(e => e.id) }, elements, [], {})
  assert.deepEqual(rows.map(r => r.element.id), ['p3', 'kr', 'detail', 'p4'])
  assert.deepEqual(rows.map(r => r.depth), [0, 1, 2, 0])
  assert.deepEqual(rows.map(r => r.style.fill), ['#ffe8c8', '#ffe8c8', '#ffe8c8', '#e9e0ff'])
  const [detail] = scheduleRows({ elementIds: ['detail'] }, elements, [], {})
  assert.equal(detail.style.stroke, '#f6a340')
  assert.equal(detail.style.fontColor, '#b65d12')
  assert.equal(detail.depth, 0)
})

test('Unnumbered groups retain colors when sorting by start date and ignore undated items', () => {
  const elements = [task('a', 'A', null, '2027-01-10'), task('b', 'B', null), task('c', 'C', 'b'), { id: 'd' }]
  const rows = scheduleRows({ elementIds: ['d', 'a', 'b', 'c'] }, elements, [], {})
  assert.deepEqual(rows.map(r => r.element.id), ['b', 'c', 'a'])
  assert.deepEqual(rows.map(r => r.style.fill), ['#cff1e9', '#cff1e9', '#d9e6ff'])
})

test('Diagram overrides win over shared properties without changing either source', () => {
  const notation = { elementId: 'a', style: { fill: '#fff', fillOpacity: '0' } }
  const shared = { a: { fill: '#000000', stroke: '#224466' } }
  const [row] = scheduleRows({ elementIds: ['a'] }, [task('a', 'Activity', null)], [notation], shared)
  assert.equal(row.style.fill, '#fff')
  assert.equal(row.style.fillOpacity, '0')
  assert.equal(row.style.stroke, '#224466')
  assert.equal(row.style.fontColor, 'var(--text)')
  assert.equal(shared.a.fill, '#000000')
  assert.equal(notation.style.stroke, undefined)
})

test('Compact task labels only trim redundant status and week prefixes', () => {
  assert.equal(barLabel('未完成 W09-4 接入模板', 84), '接入模板')
  assert.equal(barLabel('未完成 W09-4 接入模板', 200), '未完成 W09-4 接入模板')
  assert.equal(barLabel('W12', 84), 'W12')
  assert.equal(barLabel('KR2 验收', 84), 'KR2 验收')
})
