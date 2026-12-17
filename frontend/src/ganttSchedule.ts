import type { Diagram, ModelElement, Notation, StyleMap } from './types'

export const SCHEDULE_DATES = 'schedule:dates'
export const DAY = 86_400_000
export const dayNumber = (date: string) => Date.parse(date) / DAY

// Keep the bar, leading stripe, text and objective badge together across themes.
export const GANTT_PALETTE = [
  { fill: '#d9e6ff', stroke: '#5481f2', fontColor: '#2b5fd5', badge: '#e5edff' },
  { fill: '#cff1e9', stroke: '#20b19a', fontColor: '#007f74', badge: '#ddf6f0' },
  { fill: '#ffe8c8', stroke: '#f6a340', fontColor: '#b65d12', badge: '#fff0dc' },
  { fill: '#e9e0ff', stroke: '#9668e7', fontColor: '#764bc8', badge: '#f0eaff' },
]

export type Dates = { startDate: string; endDate: string; actualStart?: string; actualEnd?: string }
export type Row = {
  element: ModelElement
  dates: Dates
  milestone: boolean
  depth: number
  notation?: Notation
  palette: typeof GANTT_PALETTE[number]
  style: StyleMap
  objective?: string
}

export function readDates(element: ModelElement): Dates | undefined {
  const value = element.properties?.[SCHEDULE_DATES] as Partial<Dates> | undefined
  if (!value || typeof value.startDate !== 'string' || typeof value.endDate !== 'string') return
  const start = dayNumber(value.startDate)
  const end = dayNumber(value.endDate)
  if (!Number.isFinite(start) || !Number.isFinite(end) || start > end) return
  const actualStart = typeof value.actualStart === 'string' && Number.isFinite(dayNumber(value.actualStart)) ? value.actualStart : undefined
  const actualEnd = typeof value.actualEnd === 'string' && Number.isFinite(dayNumber(value.actualEnd)) ? value.actualEnd : undefined
  return { startDate: value.startDate, endDate: value.endDate, actualStart, actualEnd }
}

// Short bars need the task itself. Keep the complete name in the list, title and accessible label.
export function barLabel(name: string, width: number) {
  return width < 160 ? name.replace(/^(?:(?:已完成|未完成|进行中|Completed|Pending)\s+)?W\d+(?:-\d+)?\s+(?=\S)/i, '') : name
}

function objectiveCode(element: ModelElement) {
  return element.name.trim().match(/^O[1-9]\d*(?=\s|$|[.:：、-])/i)?.[0]
}

export function palettePatch({ fill, stroke, fontColor }: Row['palette']): StyleMap {
  return { fill, stroke, fontColor, fillOpacity: '1' }
}

// Keep a custom dark fill legible when the user has not chosen a text color.
function barText(fill: string, fallback: string) {
  if (fill === 'none' || fill === 'transparent') return 'var(--text)'
  const rgb = fill.length === 4 ? fill.slice(1).replace(/./g, '$&$&') : fill.slice(1, 7)
  const [r, g, b] = [0, 2, 4].map(i => parseInt(rgb.slice(i, i + 2), 16))
  const brightness = 0.299 * r + 0.587 * g + 0.114 * b
  return brightness < 148 ? '#ffffff' : brightness < 215 ? '#17243c' : fallback
}

export function scheduleRows(diagram: Diagram, elements: ModelElement[], activeNotations: Notation[],
  shared: Record<string, StyleMap>): Row[] {
  const byId = new Map(elements.map(item => [item.id, item]))
  const byElement = new Map(activeNotations.map(n => [n.elementId, n]))
  // Resolve scheduled ancestors even outside a detail view. Use membership order, not
  // chronological order, for unnumbered groups so editing dates cannot recolor them.
  const groupsByRoot = new Map<string, number>()
  const entries = [...new Set(diagram.elementIds)].flatMap(id => {
    const element = byId.get(id)
    const dates = element && readDates(element)
    if (!element || !dates) return []
    const milestone = element.type.replace(/_/g, '').toUpperCase() === 'INSTANCESPECIFICATION'
    let root = element
    const seen = new Set<string>()
    while (root.ownerId && !seen.has(root.ownerId)) {
      const owner = byId.get(root.ownerId)
      if (!owner || !readDates(owner)) break
      seen.add(root.id)
      root = owner
    }
    const code = objectiveCode(root)
    if (!groupsByRoot.has(root.id) && (!milestone || root !== element)) {
      groupsByRoot.set(root.id, groupsByRoot.size)
    }
    const group = code ? Number(code.slice(1)) - 1 : groupsByRoot.get(root.id) ?? 0
    const palette = GANTT_PALETTE[group % GANTT_PALETTE.length] ?? GANTT_PALETTE[0]
    const notation = byElement.get(id)
    const overrides = { ...shared[id], ...notation?.style }
    const style = { ...palettePatch(palette), ...overrides }
    if (!overrides.fontColor) {
      style.fontColor = Number(style.fillOpacity) < 0.5 ? 'var(--text)' : barText(style.fill, palette.fontColor)
    }
    return [{ element, dates, milestone, notation, style, palette, objective: objectiveCode(element) }]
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
    group.sort((a, b) => Number(!a.objective) - Number(!b.objective)
      || (a.objective && b.objective ? Number(a.objective.slice(1)) - Number(b.objective.slice(1)) : 0)
      || a.dates.startDate.localeCompare(b.dates.startDate)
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
