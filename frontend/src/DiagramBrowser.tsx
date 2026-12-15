import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { KeyboardEvent, MouseEvent } from 'react'
import { diagramGroups, filterGroups, type CatalogMode } from './diagramCatalog'
import { pick, t, useLocale } from './i18n'
import { DiagramIcon, TypeIcon } from './icons'
import type { Diagram, ModelElement } from './types'
import './diagramBrowser.css'

interface Props {
  account: string
  project: string
  diagrams: Diagram[]
  elements: ReadonlyMap<string, ModelElement>
  activeId: string
  label: (type: string) => string
  open: (id: string) => void
  menu: (event: MouseEvent, id: string) => void
}

interface Preferences {
  mode: CatalogMode
  favorites: string[]
  collapsed: Partial<Record<CatalogMode, string[]>>
}
const modes = ['type', 'package', 'name', 'list'] as const
function readPreferences(key: string): Preferences {
  const prefs: Preferences = { mode: 'type', favorites: [], collapsed: {} }
  const strings = (value: unknown): value is string[] => Array.isArray(value) && value.every(v => typeof v === 'string')
  try {
    const data = JSON.parse(localStorage.getItem(key) ?? 'null')
    if (modes.includes(data?.mode)) prefs.mode = data.mode
    if (strings(data?.favorites)) prefs.favorites = data.favorites
    for (const mode of modes) {
      if (strings(data?.collapsed?.[mode])) prefs.collapsed[mode] = data.collapsed[mode]
    }
    if (!data) {
      const legacy = JSON.parse(localStorage.getItem('scofen.modeler.collapsedChartKinds') ?? '[]')
      if (strings(legacy) && legacy.length) prefs.collapsed.type = legacy
    }
  } catch { /* Storage may be disabled. */ }
  return prefs
}

const paths = {
  search: 'M16 16l5 5 M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 1 1 15 0',
  locate: 'M12 2v4m0 12v4M2 12h4m12 0h4 M20 12a8 8 0 1 1-16 0 8 8 0 1 1 16 0 M14 12a2 2 0 1 1-4 0 2 2 0 1 1 4 0',
  star: 'M12 2.8l2.9 5.9 6.6 1-4.8 4.6 1.1 6.5-5.8-3-5.8 3 1.1-6.5-4.8-4.6 6.6-1Z',
  expand: 'M6 9l6-6 6 6M6 15l6 6 6-6',
  collapse: 'M6 4l6 6 6-6M6 20l6-6 6 6',
  clear: 'M6 6l12 12M18 6L6 18',
  arrow: 'M9 5l7 7-7 7',
}
function Icon({ name }: { name: keyof typeof paths }) {
  return <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d={paths[name]} /></svg>
}

export function DiagramBrowser({ account, project, diagrams, elements, activeId, label, open, menu }: Props) {
  const locale = useLocale()
  const storage = 'scofen.modeler.diagramBrowser.' + JSON.stringify([account, project])
  const [prefs, setPrefs] = useState(() => readPreferences(storage))
  const { mode } = prefs
  const [query, setQuery] = useState('')
  const [starredOnly, setStarredOnly] = useState(false)
  const [filteredClosed, setFilteredClosed] = useState<string[]>([])
  const [locate, setLocate] = useState(0)
  const search = useRef<HTMLInputElement>(null)
  const list = useRef<HTMLDivElement>(null)
  const grouped = mode !== 'list'
  const filtered = !!query.trim() || starredOnly
  const favorites = useMemo(() => new Set(prefs.favorites), [prefs.favorites])
  const groups = useMemo(() => diagramGroups(diagrams, elements, mode, label, locale,
    pick('未分包', 'No package')), [diagrams, elements, mode, label, locale])
  const results = useMemo(() => filterGroups(groups, query, starredOnly ? favorites : null),
    [groups, query, starredOnly, favorites])
  const count = results.reduce((sum, group) => sum + group.items.length, 0)
  const activeGroup = groups.find(g => g.items.some(i => i.diagram.id === activeId))?.key
  // Keep small models fully expanded. Start large catalogs at the current diagram.
  const closed = filtered ? filteredClosed : prefs.collapsed[mode] ?? (diagrams.length > 30
    ? groups.filter(g => g.key !== (activeGroup ?? groups[0]?.key)).map(g => g.key) : [])
  function setClosed(keys: string[]) {
    if (filtered) setFilteredClosed(keys)
    else setPrefs(prev => ({ ...prev, collapsed: { ...prev.collapsed, [mode]: keys } }))
  }
  function filter(value: string, stars = starredOnly) {
    setQuery(value)
    setStarredOnly(stars)
    setFilteredClosed([])
    if (list.current) list.current.scrollTop = 0
  }
  function locateActive() {
    if (activeGroup === undefined) return
    filter('', false)
    setPrefs(prev => {
      const saved = prev.collapsed[mode]
      return saved ? { ...prev, collapsed: { ...prev.collapsed, [mode]: saved.filter(key => key !== activeGroup) } } : prev
    })
    setLocate(n => n + 1)
  }
  useEffect(() => {
    try { localStorage.setItem(storage, JSON.stringify(prefs)) } catch { /* Session only. */ }
  }, [storage, prefs])

  const previousId = useRef(activeId)
  useLayoutEffect(() => {
    // Track tab switches, without re-opening a group the user just collapsed.
    if (previousId.current === activeId || activeGroup === undefined) return
    previousId.current = activeId
    if (!filtered && grouped && closed.includes(activeGroup)) setClosed(closed.filter(k => k !== activeGroup))
  }, [activeId, activeGroup, filtered, grouped, closed])

  const activeHidden = grouped && activeGroup !== undefined && closed.includes(activeGroup)
  useLayoutEffect(() => {
    const container = list.current
    if (!container || filtered) return
    const target = container.querySelector<HTMLElement>('.chart-item.active, .chart-group-head[data-current="true"][aria-expanded="false"]')
    if (!target) return
    const row = target.getBoundingClientRect()
    const rect = container.getBoundingClientRect()
    if (row.top < rect.top + (grouped ? row.height : 0) || row.bottom > rect.bottom) {
      container.scrollTop += row.top - rect.top - (rect.height - row.height) / 2
    }
  }, [activeId, mode, locate, activeHidden, filtered, grouped, activeGroup])

  function onKeys(event: KeyboardEvent<HTMLDivElement>) {
    const el = event.target as HTMLElement
    if (event.key === 'Escape' && filtered) {
      event.preventDefault()
      event.stopPropagation()
      filter('', false)
      search.current?.focus()
      return
    }
    if (event.nativeEvent.isComposing || event.altKey || event.ctrlKey || event.metaKey) return
    const rows = Array.from(list.current?.querySelectorAll<HTMLButtonElement>('.chart-group-head, .chart-item') ?? [])
    if (el === search.current) {
      if (event.key === 'Enter') list.current?.querySelector<HTMLButtonElement>('.chart-item')?.click()
      if (event.key !== 'ArrowDown') return
    } else if (!rows.includes(el as HTMLButtonElement)) return
    const pos = rows.indexOf(el as HTMLButtonElement)
    const head = el.closest('.chart-group')?.querySelector<HTMLButtonElement>('.chart-group-head')
    let target: HTMLButtonElement | null | undefined
    switch (event.key) {
      case 'ArrowUp': target = rows[pos - 1]; break
      case 'ArrowDown': target = rows[pos + 1]; break
      case 'Home': target = rows[0]; break
      case 'End': target = rows.at(-1); break
      case 'ArrowLeft':
        if (head === el && head.ariaExpanded === 'true') head.click()
        else target = head
        break
      case 'ArrowRight':
        if (head === el && head.ariaExpanded === 'false') head.click()
        else if (head === el) target = rows[pos + 1]
        break
      default: return
    }
    event.preventDefault()
    event.stopPropagation()
    target?.focus()
  }

  const starLabel = pick('只看收藏', 'Favorites only')
  const here = pick('定位当前图', 'Locate active diagram')
  const names = {
    type: pick('按类型', 'By type'), package: pick('按包', 'By package'),
    name: pick('按名称', 'By name'), list: pick('列表', 'List'),
  }
  return <div className="diagram-catalog" onKeyDown={onKeys}>
    <div className="dc-toolbar">
      <select value={mode} aria-label={pick('图表分组', 'Group diagrams')} onChange={e => {
        setPrefs({ ...prefs, mode: e.target.value as CatalogMode })
        setFilteredClosed([])
      }}>
        {modes.map(key => <option key={key} value={key}>{names[key]}</option>)}
      </select>
      <button type="button" title={t('展开全部')} aria-label={t('展开全部')} disabled={!grouped || !closed.length}
        onClick={() => setClosed([])}><Icon name="expand" /></button>
      <button type="button" title={t('折叠全部')} aria-label={t('折叠全部')} disabled={!grouped || !results.some(g => !closed.includes(g.key))}
        onClick={() => setClosed(results.map(g => g.key))}><Icon name="collapse" /></button>
      <span className="dc-separator" />
      <button type="button" title={starLabel} aria-label={starLabel} aria-pressed={starredOnly}
        onClick={() => filter(query, !starredOnly)}><Icon name="star" /></button>
      <button type="button" title={here} aria-label={here} disabled={activeGroup === undefined}
        onClick={locateActive}><Icon name="locate" /></button>
    </div>
    <div className="dc-search">
      <Icon name="search" />
      <input ref={search} value={query} onChange={e => filter(e.target.value)}
        placeholder={pick('查找图表…', 'Find diagrams…')} aria-label={pick('查找图表、类型或所属包', 'Find by diagram, type or package')} />
      {query && <button type="button" aria-label={t('清除筛选')} title={t('清除筛选')}
        onClick={() => { filter(''); search.current?.focus() }}><Icon name="clear" /></button>}
      <span role="status">{filtered ? count + ' / ' : ''}{diagrams.length}{pick(' 张', ' total')}</span>
    </div>
    <div ref={list} className="dc-list">
      {results.map(group => {
        const expanded = !grouped || !closed.includes(group.key)
        return <section className="chart-group" key={group.key}>
          {grouped && <button type="button" className="chart-group-head" title={group.path}
            aria-expanded={expanded} data-current={group.key === activeGroup}
            onClick={() => setClosed(expanded ? [...closed, group.key] : closed.filter(k => k !== group.key))}>
            <Icon name="arrow" />
            {mode === 'type' ? <DiagramIcon code={group.items[0].diagram.kind} size={16} /> : <TypeIcon code="PACKAGE" size={16} />}
            <span className="chart-group-label">{group.label}</span>
            <span className="chart-group-count">{group.items.length}</span>
          </button>}
          {expanded && group.items.map(({ diagram, typeName, ownerPath }) => {
            const current = diagram.id === activeId, starred = favorites.has(diagram.id)
            const star = starred ? pick('取消收藏', 'Remove favorite') : pick('加入收藏', 'Add favorite')
            const title = [diagram.name, ownerPath, typeName + ' · ' + diagram.elementIds.length + pick(' 个元素', ' elements')].filter(Boolean).join('\n')
            return <div className="dc-row" data-nested={grouped} key={diagram.id} onContextMenu={event => menu(event, diagram.id)}>
              <button type="button" className={'chart-row chart-item' + (current ? ' active' : '')}
                title={title} aria-current={current ? 'true' : undefined} data-diagram-id={diagram.id}
                onClick={() => open(diagram.id)}>
                <DiagramIcon code={diagram.kind} size={16} title={typeName} />
                <span className="chart-row-name">{diagram.name}</span>
              </button>
              <button type="button" className="dc-star" aria-label={star + ' · ' + diagram.name} title={star}
                aria-pressed={starred} onClick={() => setPrefs({ ...prefs, favorites: starred
                  ? prefs.favorites.filter(id => id !== diagram.id) : [...prefs.favorites, diagram.id] })}>
                <Icon name="star" />
              </button>
            </div>
          })}
        </section>
      })}
      {!count && <div className="dc-empty">
        {diagrams.length === 0 ? t('暂无图，右键空白处新建图') : <>
          <span>{starredOnly && !query.trim() ? pick('还没有收藏的图表', 'No favorites yet') : pick('没有匹配的图表', 'No matching diagrams')}</span>
          <button type="button" onClick={() => filter('', false)}>{pick('显示全部图表', 'Show all diagrams')}</button>
        </>}
      </div>}
    </div>
  </div>
}
