import { useEffect, useMemo, useRef, useState } from 'react'
import type { ClipboardEvent, KeyboardEvent } from 'react'
import { engineeringApi, getModel, getProjectId, getProperties } from './api'
import { requestId } from './projectWorkflow'
import type { Difference } from './projectWorkflow'
import type { ModelElement, ModelSnapshot, PropertyCatalogInfo, StyleMap } from './types'
import { formatTsv, parseTsv, propertySpec, rectangleEdits, sheetValue, type PropertyCell, type SheetColumn } from './modelSheet'

type Point = { row: number; column: number }
type Preview = { revision: number; requestId: string; cells: PropertyCell[]; changes: Difference[] }
const DEFAULT_COLUMNS = ['name', '$type', '$ownerId', 'documentation']
const text = (value: unknown) => value == null ? '' : typeof value === 'object' ? JSON.stringify(value) : String(value)
const norm = (value: string) => value.replace(/_/g, '').toLowerCase()

export function PropertySheet({ rows, allElements, model, revision, columns: chosen, onColumns, canEdit, onRefresh, sharedStyles }: {
  rows: ModelElement[]; allElements: ModelElement[]; revision: number; columns: string[]; onColumns: (keys: string[]) => void
  canEdit: boolean; onRefresh: () => Promise<unknown>
  model?: ModelSnapshot
  sharedStyles?: Record<string, StyleMap>
}) {
  const project = getProjectId()
  const api = useMemo(() => engineeringApi(project), [project])
  const [catalog, setCatalog] = useState<PropertyCatalogInfo | null>(null)
  const [anchor, setAnchor] = useState<Point>({ row: 0, column: 0 })
  const [end, setEnd] = useState<Point>({ row: 0, column: 0 })
  const [editing, setEditing] = useState<Point | null>(null)
  const [draft, setDraft] = useState('')
  const [fillValue, setFillValue] = useState('')
  const [preview, setPreview] = useState<Preview | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [page, setPage] = useState(0)
  const grid = useRef<HTMLDivElement>(null)
  const limit = 100
  useEffect(() => { let active = true; void getProperties().then(value => { if (active) setCatalog(value) })
    .catch(reason => { if (active) setError(String(reason)) }); return () => { active = false }
  }, [])
  const candidates = useMemo(() => {
    const columns = new Map<string, SheetColumn>([['name', { key: 'name', label: '名称' }], ['$type', { key: '$type', label: '元素类型', readonly: true }],
      ['$ownerId', { key: '$ownerId', label: '所属元素', readonly: true }], ['documentation', { key: 'documentation', label: '文档' }]])
    const types = new Set(rows.map(row => norm(row.type)))
    for (const [type, entry] of Object.entries(catalog?.types ?? {})) if (types.has(norm(type))) for (const property of entry.properties) {
      if (!columns.has(property.key)) columns.set(property.key, { key: property.key, label: property.label, readonly: !property.editable })
    }
    return [...columns.values()]
  }, [catalog, rows])
  const columns = useMemo(() => {
    const keys = chosen.some(key => ['satisfy', 'verify', 'execution'].includes(key)) ? DEFAULT_COLUMNS : chosen
    const selected = keys.map(key => candidates.find(column => column.key === key)).filter((column): column is SheetColumn => !!column)
    return selected.length ? selected : candidates.filter(column => DEFAULT_COLUMNS.includes(column.key))
  }, [chosen, candidates])
  const currentPage = Math.min(page, Math.max(0, Math.ceil(rows.length / limit) - 1))
  const displayed = rows.slice(currentPage * limit, (currentPage + 1) * limit)
  const rectangle = { top: Math.min(anchor.row, end.row), bottom: Math.max(anchor.row, end.row), left: Math.min(anchor.column, end.column), right: Math.max(anchor.column, end.column) }
  const selected = (row: number, column: number) => row >= rectangle.top && row <= rectangle.bottom && column >= rectangle.left && column <= rectangle.right
  const labelValue = (element: ModelElement, column: SheetColumn) => {
    const value = sheetValue(element, column.key, model)
    if (column.key === '$ownerId') return allElements.find(item => item.id === value)?.name ?? text(value)
    const spec = propertySpec(catalog, element, column.key)
    if (spec?.kind === 'REFERENCE' && spec.referencesElement) return allElements.find(item => item.id === value)?.name ?? text(value)
    return text(value)
  }
  const previewCells = async (cells: PropertyCell[], expected = revision) => {
    if (busy || !canEdit) return
    setBusy(true); setError('')
    try {
      const request = { revision: expected, requestId: requestId(), cells }
      const result = await api.send<{ changes: Difference[] }>('edits/preview', request)
      setPreview({ ...request, changes: result.changes }); setEditing(null)
    } catch (reason) { setError(reason instanceof Error ? reason.message : String(reason)) }
    finally { setBusy(false) }
  }
  const paste = (event: ClipboardEvent) => {
    if ((event.target as HTMLElement).matches('input,textarea,select')) return
    event.stopPropagation(); event.preventDefault()
    if (!canEdit) return
    try { void previewCells(rectangleEdits(displayed, columns, catalog, anchor, parseTsv(event.clipboardData.getData('text/plain')))) }
    catch (reason) { setError(reason instanceof Error ? reason.message : String(reason)) }
  }
  const copy = (event: ClipboardEvent) => {
    if ((event.target as HTMLElement).matches('input,textarea,select')) return
    event.preventDefault(); event.stopPropagation()
    const values = displayed.slice(rectangle.top, rectangle.bottom + 1).map(row => columns.slice(rectangle.left, rectangle.right + 1).map(column => sheetValue(row, column.key, model)))
    event.clipboardData.setData('text/plain', formatTsv(values))
  }
  const keyboard = (event: KeyboardEvent) => {
    if ((event.target as HTMLElement).matches('input,textarea,select')) return
    if ((event.ctrlKey || event.metaKey) && ['c', 'v'].includes(event.key.toLowerCase())) { event.stopPropagation(); return }
    if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)) {
      event.preventDefault(); event.stopPropagation()
      const next = { row: Math.max(0, Math.min(displayed.length - 1, end.row + (event.key === 'ArrowDown' ? 1 : event.key === 'ArrowUp' ? -1 : 0))),
        column: Math.max(0, Math.min(columns.length - 1, end.column + (event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0))) }
      setEnd(next); if (!event.shiftKey) setAnchor(next)
    }
  }
  const applyDraft = () => {
    if (!editing || !displayed[editing.row] || !columns[editing.column]) return
    try { void previewCells(rectangleEdits(displayed, columns, catalog, editing, [[draft]])) }
    catch (reason) { setError(reason instanceof Error ? reason.message : String(reason)) }
  }
  return <>
    <div className="project-actions">
      <details><summary>属性列（{columns.length}）</summary><div className="property-sheet-columns">{candidates.map(column => <label key={column.key}>
        <input type="checkbox" checked={columns.some(item => item.key === column.key)} onChange={event => {
          const keys = columns.map(item => item.key)
          onColumns(event.target.checked ? [...keys, column.key] : keys.filter(key => key !== column.key))
        }} />{column.label}{column.readonly ? '（只读）' : ''}
      </label>)}</div></details>
      <span>选择单元格，Shift 扩展选区，Ctrl+C/V 复制粘贴，双击编辑。</span>
      <label>选区统一填写<input aria-label="选区统一填写" disabled={!canEdit || busy} value={fillValue} onChange={event => setFillValue(event.target.value)} /></label>
      <button type="button" disabled={!canEdit || busy || !displayed.length} onClick={() => {
        try {
          const data = Array.from({ length: rectangle.bottom - rectangle.top + 1 }, () => Array.from({ length: rectangle.right - rectangle.left + 1 }, () => fillValue))
          void previewCells(rectangleEdits(displayed, columns, catalog, { row: rectangle.top, column: rectangle.left }, data))
        } catch (reason) { setError(reason instanceof Error ? reason.message : String(reason)) }
      }}>预览选区修改</button>
    </div>
    {error && <p role="alert" className="project-error">{error}</p>}
    <div className="tv-scroll property-sheet" role="grid" aria-label="模型属性表" tabIndex={0} ref={grid} onKeyDown={keyboard} onPaste={paste} onCopy={copy}>
      <table className="v-table"><thead><tr><th>行</th>{columns.map(column => <th key={column.key}>{column.label}</th>)}</tr></thead>
        <tbody>{displayed.map((element, row) => <tr key={element.id} data-element-id={element.id}
          style={{ background: sharedStyles?.[element.id]?.fill, color: sharedStyles?.[element.id]?.fontColor }}><th>{currentPage * limit + row + 1}</th>
          {columns.map((column, c) => {
            const spec = propertySpec(catalog, element, column.key)
            const readonly = column.readonly || !spec?.editable || element.id.startsWith('ext-')
            const isEditing = editing?.row === row && editing.column === c
            return <td key={column.key} data-sheet-row={row} data-sheet-column={c} aria-selected={selected(row, c)}
              className={(selected(row, c) ? 'sheet-selected ' : '') + (readonly ? 'sheet-readonly' : '')}
              onPointerDown={event => {
                if (event.button !== 0 || (event.target as HTMLElement).matches('input,textarea,select,button')) return
                grid.current?.focus(); setError('')
                const point = { row, column: c }; if (!event.shiftKey) setAnchor(point); setEnd(point)
              }} onPointerEnter={event => { if (event.buttons === 1) setEnd({ row, column: c }) }}
              onDoubleClick={event => { event.stopPropagation(); if (!canEdit || readonly || busy) return
                setEditing({ row, column: c }); setDraft(text(sheetValue(element, column.key, model)))
              }}>
              {isEditing ? <div className="property-sheet-editor" onKeyDown={event => { event.stopPropagation(); if (event.key === 'Escape') setEditing(null); if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); applyDraft() } }}>
                {spec?.kind === 'ENUM' || spec?.kind === 'BOOLEAN' || spec?.kind === 'REFERENCE' && spec.referencesElement
                  ? <select autoFocus aria-label="编辑属性值" value={draft} onChange={event => setDraft(event.target.value)}>
                    <option value="">清空</option>{spec.kind === 'ENUM' ? spec.options.map(value => <option key={value} value={value}>{value}</option>)
                      : spec.kind === 'BOOLEAN' ? <><option value="true">是</option><option value="false">否</option></>
                      : allElements.filter(item => !spec.referenceTarget || norm(item.type) === norm(spec.referenceTarget)).map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
                  </select>
                  : <input autoFocus aria-label="编辑属性值" value={draft} onChange={event => setDraft(event.target.value)} />}
                <button type="button" disabled={busy} onClick={applyDraft}>预览</button><button type="button" onClick={() => setEditing(null)}>取消</button>
              </div> : labelValue(element, column) || '—'}
            </td>
          })}</tr>)}</tbody></table>
      {!displayed.length && <p>没有符合条件的元素。</p>}
    </div>
    <div className="project-actions"><button type="button" disabled={currentPage === 0} onClick={() => { setPage(currentPage - 1); setAnchor({ row: 0, column: 0 }); setEnd({ row: 0, column: 0 }) }}>上一页</button>
      <span>第 {currentPage + 1}/{Math.max(1, Math.ceil(rows.length / limit))} 页 · 共 {rows.length} 行</span>
      <button type="button" disabled={(currentPage + 1) * limit >= rows.length} onClick={() => { setPage(currentPage + 1); setAnchor({ row: 0, column: 0 }); setEnd({ row: 0, column: 0 }) }}>下一页</button></div>
    {preview && <section className="property-sheet-preview" aria-label="批量属性修改预览"><h3>修改预览 · {preview.changes.length} 项差异</h3>
      <p>rev {preview.revision}，本次将作为一次操作提交，可一步撤销。</p>
      <table className="project-grid"><thead><tr><th>对象</th><th>属性</th><th>原值</th><th>新值</th></tr></thead><tbody>{preview.changes.slice(0, 200).map((change, i) =>
        <tr key={i}><td>{change.label}</td><td>{change.field}</td><td>{text(change.before)}</td><td>{text(change.after)}</td></tr>)}</tbody></table>
      {preview.changes.length > 200 && <p>预览显示前 200 项，共 {preview.changes.length} 项。</p>}
      <div className="project-actions"><button type="button" disabled={busy || !canEdit || revision !== preview.revision || !preview.changes.length} onClick={async () => {
        setBusy(true); setError('')
        try { await api.send('edits', { revision: preview.revision, requestId: preview.requestId, cells: preview.cells }); setPreview(null); await onRefresh() }
        catch (reason) { setError(reason instanceof Error ? reason.message : String(reason)) } finally { setBusy(false) }
      }}>提交全部修改</button>
        <button type="button" disabled={busy} onClick={async () => { try { const fresh = await getModel(); await previewCells(preview.cells, fresh.revision) } catch (reason) { setError(String(reason)) } }}>按最新版本重新预览</button>
        <button type="button" disabled={busy} onClick={() => setPreview(null)}>取消修改</button>
        {revision !== preview.revision && <span role="alert">模型已有更新，草稿已保留，请重新预览。</span>}
      </div>
    </section>}
  </>
}
