import { useId, useState } from 'react'
import type { FormEvent } from 'react'
import { useI18n } from './i18n'
import { requestId } from './projectWorkflow'
import type { Diagram, ModelElement, Relationship } from './types'
import './gantt.css'

export const SCHEDULE_DATES = 'schedule:dates'
const UAF_ROADMAP = 'ext-uaf-project-roadmap'
const DODAF_TIMELINE = 'ext-dodaf-pv2'
const DAY = 86_400_000
const ROW = 42
const ENDPOINT_PADDING = 32
const DEPENDENCY_CLEARANCE = 22

export function isScheduleDiagram(diagram: Diagram | null | undefined) {
  return diagram?.customTypeId === UAF_ROADMAP || diagram?.customTypeId === DODAF_TIMELINE
}

type Dates = { startDate: string; endDate: string; actualStart?: string; actualEnd?: string }
type Row = { element: ModelElement; dates: Dates; milestone: boolean; depth: number }
type Draft = Dates & { id?: string; name: string; milestone: boolean; parent: string }
type Command = (type: string, payload: Record<string, unknown>) => Promise<boolean>

const dateText = (day: number) => new Date(day * DAY).toISOString().slice(0, 10)
const dayNumber = (date: string) => Date.parse(date) / DAY
const plannedAfter = (end: number) => dateText(end + 1)

function readDates(element: ModelElement): Dates | undefined {
  const value = element.properties?.[SCHEDULE_DATES] as Partial<Dates> | undefined
  if (!value || typeof value.startDate !== 'string' || typeof value.endDate !== 'string') return
  const start = dayNumber(value.startDate)
  const end = dayNumber(value.endDate)
  if (!Number.isFinite(start) || !Number.isFinite(end) || start > end) return
  const actualStart = typeof value.actualStart === 'string' && Number.isFinite(dayNumber(value.actualStart)) ? value.actualStart : undefined
  const actualEnd = typeof value.actualEnd === 'string' && Number.isFinite(dayNumber(value.actualEnd)) ? value.actualEnd : undefined
  return { startDate: value.startDate, endDate: value.endDate, actualStart, actualEnd }
}

function scheduleRows(diagram: Diagram, elements: ModelElement[]): Row[] {
  const members = new Set(diagram.elementIds)
  const entries = elements.flatMap(element => {
    const dates = members.has(element.id) ? readDates(element) : undefined
    return dates ? [{ element, dates, milestone: element.type.replace(/_/g, '').toUpperCase() === 'INSTANCESPECIFICATION' }] : []
  })
  const ids = new Set(entries.map(entry => entry.element.id))
  const groups = new Map<string | null, typeof entries>()
  for (const entry of entries) {
    const owner = entry.element.ownerId
    const parent = owner && ids.has(owner) ? owner : null
    const group = groups.get(parent) ?? []
    group.push(entry)
    groups.set(parent, group)
  }
  for (const group of groups.values()) {
    group.sort((a, b) => a.dates.startDate.localeCompare(b.dates.startDate)
      || a.dates.endDate.localeCompare(b.dates.endDate) || a.element.id.localeCompare(b.element.id))
  }
  const rows: Row[] = []
  const append = (parent: string | null, depth: number) => {
    for (const row of groups.get(parent) ?? []) {
      rows.push({ ...row, depth })
      append(row.element.id, depth + 1)
    }
  }
  append(null, 0)
  return rows
}

export function GanttView({ diagram, elements, relationships, selectedId, canEdit = false, busy = false,
  onSelect, command }: {
  diagram: Diagram
  elements: ModelElement[]
  relationships: Relationship[]
  selectedId?: string | null
  canEdit?: boolean
  busy?: boolean
  onSelect?: (id: string) => void
  command?: Command
}) {
  const { pick } = useI18n()
  const arrow = useId()
  const [draft, setDraft] = useState<Draft | null>(null)
  const [link, setLink] = useState<{ source: string; target: string } | null>(null)
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const [scale, setScale] = useState('auto')
  const [existing, setExisting] = useState('')
  const rows = scheduleRows(diagram, elements)
  const rowById = new Map(rows.map((row, index) => [row.element.id, { ...row, index }]))
  const heading = diagram.customTypeId === UAF_ROADMAP
    ? pick('UAF Pj-Rm 项目路线图', 'UAF Pj-Rm Projects Roadmap')
    : pick('DoDAF PV-2 项目时间线', 'DoDAF PV-2 Project Timelines')
  const today = dayNumber(new Date().toISOString().slice(0, 10))
  const start = rows.length ? Math.min(...rows.flatMap(row => [row.dates.startDate, row.dates.actualStart ?? row.dates.startDate].map(dayNumber))) : today
  const end = rows.length ? Math.max(...rows.flatMap(row => [row.dates.endDate, row.dates.actualEnd ?? row.dates.endDate].map(dayNumber))) : today
  const days = end - start + 1
  const step = scale === 'day' ? 1 : scale === 'week' ? 7 : days <= 21 ? 1 : days <= 170 ? 7 : Math.ceil(days / 24)
  const tickDays = Math.max(step, Math.ceil(days / 366))
  const tickCount = Math.ceil(days / tickDays)
  const dayWidth = (step === 1 ? 43 : 84) / tickDays
  const timelineWidth = ENDPOINT_PADDING * 2 + Math.ceil(tickCount * tickDays * dayWidth)
  const allowedToEdit = canEdit && !!command && !!diagram.ownerId
  const disabled = saving || busy
  const dateX = (date: string) => ENDPOINT_PADDING + (dayNumber(date) - start) * dayWidth
  const barEnds = (row: Row) => {
    const left = dateX(row.dates.startDate)
    if (row.milestone) return { left: left + dayWidth / 2 - 8, right: left + dayWidth / 2 + 8 }
    return { left, right: dateX(row.dates.endDate) + dayWidth }
  }
  const actualBar = (row: Row) => row.dates.actualStart && row.dates.actualEnd
    ? [{ left: dateX(row.dates.actualStart), right: dateX(row.dates.actualEnd) + dayWidth }] : []
  const edges = relationships.flatMap(relation => {
    if (relation.type.toLowerCase() !== 'dependency'
        || !relation.stereotypes?.some(stereotype =>
          stereotype === 'ProjectSequence' || stereotype === 'MilestoneDependency')) return []
    const source = rowById.get(relation.sourceId)
    const target = rowById.get(relation.targetId)
    if (!source || !target) return []
    const x1 = barEnds(source).right
    const { left, right } = barEnds(target)
    const first = Math.min(source.index, target.index)
    const last = Math.max(source.index, target.index)
    const obstacles = [...actualBar(rows[first]), ...rows.slice(first + 1, last).flatMap(row => [barEnds(row), ...actualBar(row)])]
    const middle = (x1 + left) / 2
    const rightApproach = left - x1 <= DEPENDENCY_CLEARANCE || obstacles.some(box =>
      middle > box.left - DEPENDENCY_CLEARANCE && middle < box.right + DEPENDENCY_CLEARANCE)
    const x2 = rightApproach ? right : left
    const y1 = source.index * ROW + ROW / 2
    const y2 = target.index * ROW + ROW / 2
    const conflict = dayNumber(source.dates.endDate) >= dayNumber(target.dates.startDate)
    const bend = rightApproach ? Math.max(x1, x2, ...obstacles.map(box => box.right)) + DEPENDENCY_CLEARANCE : middle
    return [{ id: relation.id, source: source.element.name, target: target.element.name, conflict,
      path: `M ${x1} ${y1} H ${bend} V ${y2} H ${x2}` }]
  })
  const conflicts = edges.filter(edge => edge.conflict)
  const tasks = rows.filter(row => !row.milestone)
  const selected = selectedId ? rowById.get(selectedId) : undefined
  const available = elements.filter(item => !diagram.elementIds.includes(item.id) && readDates(item)
    && (item.stereotypes.includes('ActualProject') || item.stereotypes.includes('ActualProjectMilestone')))
    .sort((a, b) => a.name.localeCompare(b.name))
  const deliveredThrough = selected ? relationships.filter(item =>
    (item.sourceId === selected.element.id || item.targetId === selected.element.id)
    && !item.stereotypes?.some(stereotype => ['ProjectSequence', 'MilestoneDependency'].includes(stereotype))) : []
  const byId = new Map(elements.map(item => [item.id, item]))

  function openDraft(milestone: boolean, row?: Row) {
    setError('')
    setLink(null)
    const date = rows.length ? plannedAfter(end) : dateText(today)
    setDraft(row ? { ...row.dates, id: row.element.id, name: row.element.name,
      milestone: row.milestone, parent: row.element.ownerId ?? '' }
      : { startDate: date, endDate: date, name: '', milestone,
        parent: selected && !selected.milestone ? selected.element.id : '' })
  }

  async function submitDates(event: FormEvent) {
    event.preventDefault()
    if (!draft || !allowedToEdit || !command || disabled) return
    const dates: Dates = { startDate: draft.startDate, endDate: draft.milestone ? draft.startDate : draft.endDate }
    if (draft.actualStart || draft.actualEnd) {
      dates.actualStart = draft.actualStart
      dates.actualEnd = draft.milestone ? draft.actualStart : draft.actualEnd
      if (!dates.actualStart || !dates.actualEnd || dates.actualEnd < dates.actualStart) {
        setError(pick('请填写有效的实际开始和结束日期。', 'Enter a valid actual start and finish.'))
        return
      }
    }
    if (dates.endDate < dates.startDate) {
      setError(pick('结束日期须在开始日期当天或之后。', 'The finish date must be on or after the start date.'))
      return
    }
    const name = draft.name.trim()
    if (!draft.id && !name) return
    setError('')
    setSaving(true)
    try {
      const saved = draft.id
        ? await command('UPDATE_PROPERTY', { id: draft.id, key: SCHEDULE_DATES, value: dates })
        : await command('CREATE_ELEMENT', {
          id: `e-${requestId()}`, name, ownerId: draft.parent || diagram.ownerId, diagramId: diagram.id,
          type: draft.milestone ? 'INSTANCE_SPECIFICATION' : 'PACKAGE',
          stereotypes: [draft.milestone ? 'ActualProjectMilestone' : 'ActualProject'],
          properties: { [SCHEDULE_DATES]: dates },
        })
      if (saved) setDraft(null)
      else setError(pick('保存失败，请检查工作区提示后重试。', 'Could not save. Check the workspace message and retry.'))
    } finally {
      setSaving(false)
    }
  }

  async function submitLink(event: FormEvent) {
    event.preventDefault()
    if (!link || !command || !allowedToEdit || disabled || link.source === link.target) return
    const source = rowById.get(link.source)
    const target = rowById.get(link.target)
    if (!source || !target) return
    const dependencies = relationships.filter(relation => relation.type.toLowerCase() === 'dependency'
      && relation.stereotypes?.some(stereotype => stereotype === 'ProjectSequence' || stereotype === 'MilestoneDependency'))
    if (dependencies.some(relation => relation.sourceId === link.source && relation.targetId === link.target)) {
      setError(pick('这两个节点之间已有该依赖。', 'This dependency already exists.'))
      return
    }
    const pending = [link.target]
    const visited = new Set<string>()
    for (let index = 0; index < pending.length; index++) {
      const current = pending[index]
      if (current === link.source) {
        setError(pick('这条依赖会形成循环。', 'This dependency would form a cycle.'))
        return
      }
      if (visited.has(current)) continue
      visited.add(current)
      for (const relation of dependencies) if (relation.sourceId === current) pending.push(relation.targetId)
    }
    setError('')
    setSaving(true)
    try {
      if (await command('CREATE_RELATIONSHIP', { id: `r-${requestId()}`, type: 'dependency',
        sourceId: link.source, targetId: link.target, diagramId: diagram.id,
        stereotypes: [source.milestone || target.milestone ? 'MilestoneDependency' : 'ProjectSequence'],
      })) setLink(null)
      else setError(pick('保存失败，请检查工作区提示后重试。', 'Could not save. Check the workspace message and retry.'))
    } finally {
      setSaving(false)
    }
  }

  return <section className="gantt" aria-label={heading}>
    <header className="gantt-toolbar">
      <div><span className="gantt-kicker">{heading}</span><h2>{diagram.name}</h2></div>
      <div className="gantt-actions">
        <label>{pick('时间刻度', 'Scale')} <select value={scale} onChange={event => setScale(event.target.value)}>
          <option value="auto">{pick('自适应', 'Auto')}</option>
          <option value="day">{pick('日', 'Day')}</option>
          <option value="week">{pick('周', 'Week')}</option>
        </select></label>
        {allowedToEdit && <>
          {available.length > 0 && <>
            <select aria-label={pick('选择已有项目任务', 'Choose an existing task')} value={existing}
              onChange={event => setExisting(event.target.value)}>
              <option value="">{pick('选择已有任务或里程碑', 'Choose an existing task or milestone')}</option>
              {available.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
            </select>
            <button type="button" disabled={disabled || !existing} onClick={async () => {
              if (await command?.('ADD_TO_DIAGRAM', { diagramId: diagram.id, elementId: existing })) setExisting('')
            }}>{pick('加入当前路线图', 'Add to this roadmap')}</button>
          </>}
          <button type="button" disabled={disabled} onClick={() => openDraft(false)}>{pick('添加任务', 'Add task')}</button>
          <button type="button" disabled={disabled} onClick={() => openDraft(true)}>{pick('添加里程碑', 'Add milestone')}</button>
          <button type="button" disabled={disabled || rows.length < 2} onClick={() => {
            setDraft(null); setError(''); setLink({ source: rows[0].element.id, target: rows[1].element.id })
          }}>{pick('添加依赖', 'Add dependency')}</button>
        </>}
      </div>
    </header>
    {draft && allowedToEdit && <form className="gantt-edit" onSubmit={submitDates}>
      {draft.id ? <strong>{draft.name}</strong> : <>
        <label>{pick('名称', 'Name')} <input autoFocus required value={draft.name}
          onChange={event => setDraft({ ...draft, name: event.target.value })} /></label>
        <label>{pick('上级任务', 'Parent task')} <select value={draft.parent}
          onChange={event => setDraft({ ...draft, parent: event.target.value })}>
          <option value="">{pick('无', 'None')}</option>
          {tasks.map(row => <option key={row.element.id} value={row.element.id}>{row.element.name}</option>)}
        </select></label>
      </>}
      <label>{draft.milestone ? pick('里程碑日期', 'Milestone date') : pick('开始', 'Start')}
        <input type="date" required value={draft.startDate}
          onChange={event => setDraft({ ...draft, startDate: event.target.value })} />
      </label>
      {!draft.milestone && <label>{pick('结束', 'Finish')} <input type="date" required value={draft.endDate}
        onChange={event => setDraft({ ...draft, endDate: event.target.value })} /></label>}
      <label>{draft.milestone ? pick('实际达成', 'Actual milestone') : pick('实际开始', 'Actual start')}
        <input type="date" value={draft.actualStart ?? ''} onChange={event => setDraft({ ...draft, actualStart: event.target.value })} /></label>
      {!draft.milestone && <label>{pick('实际结束', 'Actual finish')}
        <input type="date" value={draft.actualEnd ?? ''} onChange={event => setDraft({ ...draft, actualEnd: event.target.value })} /></label>}
      <button disabled={disabled}>{pick('保存', 'Save')}</button>
      <button type="button" disabled={saving} onClick={() => { setDraft(null); setError('') }}>{pick('取消', 'Cancel')}</button>
    </form>}
    {link && allowedToEdit && <form className="gantt-edit" onSubmit={submitLink}>
      <label>{pick('前置节点', 'Predecessor')} <select value={link.source} onChange={event => setLink({ ...link, source: event.target.value })}>
        {rows.map(row => <option key={row.element.id} value={row.element.id}>{row.element.name}</option>)}
      </select></label>
      <label>{pick('后置节点', 'Successor')} <select value={link.target} onChange={event => setLink({ ...link, target: event.target.value })}>
        {rows.map(row => <option key={row.element.id} value={row.element.id}>{row.element.name}</option>)}
      </select></label>
      <button disabled={disabled || link.source === link.target}>{pick('保存', 'Save')}</button>
      <button type="button" disabled={saving} onClick={() => { setLink(null); setError('') }}>{pick('取消', 'Cancel')}</button>
    </form>}
    {error && <div className="gantt-error" role="alert">{error}</div>}
    {rows.length ? <>
      <div className="gantt-scroll" tabIndex={0} aria-label={pick('任务时间线', 'Task timeline')}>
        <div className="gantt-board" style={{ gridTemplateColumns: `var(--gantt-list-width) ${timelineWidth}px` }}>
          <div className="gantt-list">
            <div className="gantt-list-heading"><span>{pick('任务 / 里程碑', 'Task / milestone')}</span>
              <span>{pick('开始 / 结束', 'Start / finish')}</span></div>
            {rows.map(row => <div className={`gantt-row${selectedId === row.element.id ? ' selected' : ''}`}
              key={row.element.id} style={{ height: ROW }}>
              <button type="button" className="gantt-task-name" onClick={() => onSelect?.(row.element.id)}
                title={row.element.documentation || row.element.name} style={{ paddingInlineStart: 10 + row.depth * 15 }}>
                <span aria-hidden="true">{row.milestone ? '◆' : row.depth ? '↳' : '■'}</span>
                <span>{row.element.name}</span>
              </button>
              <button type="button" className="gantt-date" disabled={!allowedToEdit || disabled}
                onClick={() => openDraft(row.milestone, row)}
                aria-label={`${pick('编辑日期', 'Edit dates')} · ${row.element.name}`}>
                <time dateTime={row.dates.startDate}>{row.dates.startDate}</time>
                {!row.milestone && <time dateTime={row.dates.endDate}>{row.dates.endDate}</time>}
              </button>
            </div>)}
          </div>
          <div className="gantt-track">
            <div className="gantt-ticks" style={{ paddingInline: ENDPOINT_PADDING }}>
              {Array.from({ length: tickCount }, (_, index) => <time key={index}
                style={{ width: dayWidth * tickDays }} dateTime={dateText(start + index * tickDays)}>
                {dateText(start + index * tickDays).slice(5)}
              </time>)}
            </div>
            <div className="gantt-lanes" style={{ height: ROW * rows.length }}>
              <div aria-hidden="true" className="gantt-grid" style={{
                left: ENDPOINT_PADDING, right: ENDPOINT_PADDING, backgroundSize: `${dayWidth * tickDays}px ${ROW}px`,
              }} />
              <svg className="gantt-arrows" width={timelineWidth} height={ROW * rows.length}
                aria-label={pick('任务依赖', 'Task dependencies')}>
                <defs><marker id={arrow} markerWidth="5" markerHeight="6" refX="4" refY="3" orient="auto">
                  <path d="M0 0 L4 3 L0 6 Z" fill="context-stroke" />
                </marker></defs>
                {edges.map(edge => <path key={edge.id} className={edge.conflict ? 'conflict' : undefined}
                  d={edge.path} markerEnd={`url(#${arrow})`}>
                  <title>{edge.source} → {edge.target}</title>
                </path>)}
              </svg>
              {rows.map((row, index) => row.dates.actualStart && row.dates.actualEnd && <div key={'actual-' + row.element.id}
                className="gantt-actual" title={pick('实际', 'Actual') + ' ' + row.dates.actualStart + ' – ' + row.dates.actualEnd}
                style={{ top: index * ROW + ROW / 2 + 9, left: dateX(row.dates.actualStart),
                  width: dateX(row.dates.actualEnd) - dateX(row.dates.actualStart) + dayWidth }} />)}
              {rows.map((row, index) => {
                const left = dateX(row.dates.startDate)
                const width = dateX(row.dates.endDate) - left + dayWidth
                return <button type="button" key={row.element.id}
                  className={`gantt-bar${row.milestone ? ' milestone' : row.depth ? ' child' : ''}${selectedId === row.element.id ? ' selected' : ''}`}
                  style={{ top: index * ROW + ROW / 2,
                    left: row.milestone ? left + dayWidth / 2 : left, width: row.milestone ? undefined : width }}
                  onClick={() => onSelect?.(row.element.id)}
                  aria-label={row.element.name}
                  title={`${row.element.name} · ${row.dates.startDate}${row.milestone ? '' : ` — ${row.dates.endDate}`}`} />
              })}
            </div>
          </div>
        </div>
      </div>
      <footer className="gantt-legend">
        <span><i className="gantt-task-key" />{pick('任务', 'Task')}</span>
        <span><i className="gantt-milestone-key" />{pick('里程碑', 'Milestone')}</span>
        <span><i className="gantt-actual-key" />{pick('实际日期', 'Actual dates')}</span>
        <span>⟶ {pick('完成后开始', 'Finish to start')}</span>
        {selected && deliveredThrough.length > 0 && <details><summary>{pick('关联能力和交付对象', 'Related capabilities and deliverables')}</summary>
          <ul>{deliveredThrough.map(item => {
            const other = item.sourceId === selected.element.id ? item.targetId : item.sourceId
            return <li key={item.id}>{item.name || item.type} · {byId.get(other)?.name ?? other}</li>
          })}</ul>
        </details>}
        {conflicts.length > 0 && <details className="gantt-conflicts">
          <summary>{conflicts.length} {pick('条依赖日期冲突', 'dependency date conflicts')}</summary>
          <ul>{conflicts.map(edge => <li key={edge.id}>{edge.source} → {edge.target}</li>)}</ul>
        </details>}
      </footer>
    </> : <div className="gantt-empty">{pick('当前图暂无排期任务', 'There are no scheduled tasks in this view.')}</div>}
  </section>
}
