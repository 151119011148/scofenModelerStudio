import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'
const require = createRequire(new URL('../../frontend/package.json', import.meta.url))
const { build } = require('esbuild')
const source = await build({ entryPoints: [fileURLToPath(new URL('../../frontend/src/modelSheet.ts', import.meta.url))], bundle: true, write: false, format: 'esm', platform: 'node' })
const { parseTsv, formatTsv, typedCell, rectangleEdits, sheetValue } = await import('data:text/javascript;base64,' + Buffer.from(source.outputFiles[0].text).toString('base64'))
const spec = (kind, options = []) => ({ key: 'field', label: 'Field', kind, options, editable: true, computed: false })
test('Excel quoted cells preserve tabs, line breaks, quotes and empty fields', () => {
  const values = [['A\tB', 'line1\nline2', 'a"b', ''], ['', '中文', 'last', '']]
  assert.deepEqual(parseTsv(formatTsv(values) + '\r\n'), values)
})
test('Malformed and excessive payloads are rejected instead of silently clipping', () => {
  assert.throws(() => parseTsv('"unclosed'))
  assert.throws(() => parseTsv('"closed"tail'))
  assert.throws(() => parseTsv('x\t'.repeat(20001)))
})
test('Scalar types, enum values and unlimited bounds keep their types', () => {
  assert.equal(typedCell('否', spec('BOOLEAN')), false)
  assert.equal(typedCell('18', spec('INTEGER')), 18)
  assert.equal(typedCell('*', spec('UNLIMITED_NATURAL')), '*')
  assert.equal(typedCell('', spec('REAL')), null)
  assert.throws(() => typedCell('18.1', spec('INTEGER')))
  assert.throws(() => typedCell('other', spec('ENUM', ['private'])))
})
test('Rectangle paste targets real model ids and fails as a whole for unsupported cells', () => {
  const rows = [{ id: 'a', type: 'Block', name: 'A' }, { id: 'b', type: 'Block', name: 'B' }]
  const columns = [{ key: 'name', label: 'Name' }, { key: 'isAbstract', label: 'Abstract' }]
  const catalog = { types: { BLOCK: { properties: [{ ...spec('STRING'), key: 'name' }, { ...spec('BOOLEAN'), key: 'isAbstract' }] } } }
  assert.deepEqual(rectangleEdits(rows, columns, catalog, { row: 0, column: 0 }, [['New A', 'true'], ['New B', 'false']]), [
    { id: 'a', key: 'name', value: 'New A' }, { id: 'a', key: 'isAbstract', value: true },
    { id: 'b', key: 'name', value: 'New B' }, { id: 'b', key: 'isAbstract', value: false },
  ])
  assert.throws(() => rectangleEdits(rows, columns, catalog, { row: 1, column: 0 }, [['B'], ['Overflow']]))
  assert.throws(() => rectangleEdits(rows, columns, catalog, { row: 0, column: 1 }, [['not boolean']])), 'invalid value must not produce partial edits'
})
test('Element kind and classifier type are separate columns', () => {
  const element = { type: 'PartProperty', properties: { type: 'shared-classifier' } }
  assert.equal(sheetValue(element, '$type'), 'PartProperty')
  assert.equal(sheetValue(element, 'type'), 'shared-classifier')
})
