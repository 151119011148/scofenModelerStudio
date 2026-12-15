import type { ModelElement, ModelSnapshot, PropertyCatalogInfo, PropertySpec } from './types'
import { portContract } from './modelSemantics'

export interface PropertyCell { id: string; key: string; value: unknown }
export interface SheetColumn { key: string; label: string; readonly?: boolean }
export function propertySpec(catalog: PropertyCatalogInfo | null, element: ModelElement, key: string): PropertySpec | undefined {
  const normalized = (text: string) => text.split('::').at(-1)!.replace(/_/g, '').toLowerCase()
  const entry = Object.entries(catalog?.types ?? {}).find(([type]) => normalized(type) === normalized(element.type))?.[1]
  return entry?.properties.find(property => property.key === key)
}
export function sheetValue(element: ModelElement, key: string, model?: ModelSnapshot): unknown {
  if (model && /^(?:flow)?port$/i.test(element.type.replace(/_/g, '')) && ['provided', 'required'].includes(key)) return portContract(model, element)[key as 'provided' | 'required']
  if (key === '$type') return element.type
  if (key === '$ownerId') return element.ownerId
  if (['name', 'documentation', 'xmiId', 'stereotypes', 'taggedValues'].includes(key)) return element[key as keyof ModelElement]
  return element.properties?.[key]
}

/** Excel-compatible TSV, including quoted tabs/newlines and doubled quotes. */
export function parseTsv(text: string): string[][] {
  if (text.length > 4_000_000) throw Error('粘贴内容超过 4 MB，请拆分批次')
  const rows: string[][] = [], row: string[] = []
  let value = '', quoted = false, closed = false
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { value += '"'; i++ }
      else if (c === '"') { quoted = false; closed = true }
      else value += c
    } else if (c === '"' && value === '' && !closed) quoted = true
    else if (c === '\t' || c === '\n' || c === '\r') {
      row.push(value); value = ''; closed = false
      if (c !== '\t') {
        rows.push([...row]); row.length = 0
        if (c === '\r' && text[i + 1] === '\n') i++
      }
    } else {
      if (closed) throw Error('单元格引号后存在无效文字')
      value += c
    }
  }
  if (quoted) throw Error('粘贴内容有未闭合的引号')
  if (value || row.length || !rows.length) { row.push(value); rows.push([...row]) }
  if (rows.reduce((sum, item) => sum + item.length, 0) > 20_000) throw Error('一次最多粘贴 20000 个单元格')
  return rows
}
export const formatTsv = (rows: unknown[][]) => rows.map(row => row.map(value => {
  const text = value == null ? '' : typeof value === 'object' ? JSON.stringify(value) : String(value)
  return /[\t\r\n"]/.test(text) ? '"' + text.replace(/"/g, '""') + '"' : text
}).join('\t')).join('\r\n')

export function typedCell(text: string, spec?: PropertySpec): unknown {
  if (!spec) throw Error('该类型不支持此属性')
  if (!spec.editable || spec.computed) throw Error('该属性只读')
  if (text === '') return null
  switch (spec.kind) {
    case 'BOOLEAN': {
      if (/^(true|1|是)$/i.test(text)) return true
      if (/^(false|0|否)$/i.test(text)) return false
      throw Error('请输入 是/否 或 true/false')
    }
    case 'INTEGER': case 'REAL': case 'UNLIMITED_NATURAL': {
      if (spec.kind === 'UNLIMITED_NATURAL' && text === '*') return '*'
      const number = Number(text)
      if (!text.trim() || !Number.isFinite(number) || spec.kind !== 'REAL' && !Number.isInteger(number)) throw Error('数值格式无效')
      return number
    }
    case 'ENUM': if (!spec.options.includes(text)) throw Error('枚举值须为：' + spec.options.join(' / ')); return text
    case 'STRING_LIST': case 'REFERENCE_LIST': {
      try { const value: unknown = JSON.parse(text); if (Array.isArray(value) && value.every(item => typeof item === 'string')) return value } catch { /* comma-separated values */ }
      return text.split(',').map(item => item.trim()).filter(Boolean)
    }
    default: return text
  }
}

export function rectangleEdits(rows: ModelElement[], columns: SheetColumn[], catalog: PropertyCatalogInfo | null,
  anchor: { row: number; column: number }, data: string[][]): PropertyCell[] {
  const cells: PropertyCell[] = []
  for (let r = 0; r < data.length; r++) for (let c = 0; c < data[r].length; c++) {
    const element = rows[anchor.row + r], column = columns[anchor.column + c]
    if (!element || !column) throw Error(`第 ${r + 1} 行、第 ${c + 1} 列超出当前表格范围`)
    if (column.readonly) throw Error(`「${column.label}」为只读列`)
    try { cells.push({ id: element.id, key: column.key, value: typedCell(data[r][c], propertySpec(catalog, element, column.key)) }) }
    catch (error) { throw Error(`${element.name} · ${column.label}：${error instanceof Error ? error.message : String(error)}`) }
  }
  return cells
}
