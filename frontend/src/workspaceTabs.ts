import type { ModelSnapshot } from './types'

export interface DocTab {
  kind: 'diagram' | 'element' | 'view'
  id: string
  pinned?: boolean
}

export type DiagramJump = 'new' | 'replace'

export interface WorkspaceTabs {
  tabs: DocTab[]
  active: string
  diagramId: string
  recent: string[]
  jump: DiagramJump
}

const storageKey = (user: string, project: string) => 'scofen.modeler.workspace.' + JSON.stringify([user, project])

export const tabKey = (tab: DocTab) => `${tab.kind}:${tab.id}`

export function readWorkspaceTabs(user: string, project: string): WorkspaceTabs | null {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey(user, project)) ?? 'null') as Partial<WorkspaceTabs> | null
    if (!saved || !Array.isArray(saved.tabs)) return null
    const seen = new Set<string>()
    const tabs = saved.tabs.flatMap((tab): DocTab[] => {
      if (!tab || !['diagram', 'view', 'element'].includes(tab.kind) || typeof tab.id !== 'string') return []
      const key = tabKey(tab)
      if (seen.has(key)) return []
      seen.add(key)
      return [{ kind: tab.kind, id: tab.id, pinned: tab.kind === 'diagram' && tab.pinned === true }]
    })
    return {
      tabs: [...tabs.filter(tab => tab.pinned), ...tabs.filter(tab => !tab.pinned)],
      active: typeof saved.active === 'string' ? saved.active : '',
      diagramId: typeof saved.diagramId === 'string' ? saved.diagramId : '',
      recent: Array.isArray(saved.recent) ? [...new Set(saved.recent.filter(id => typeof id === 'string'))].slice(0, 12) : [],
      jump: saved.jump === 'replace' ? 'replace' : 'new',
    }
  } catch {
    return null
  }
}

export function saveWorkspaceTabs(user: string, project: string, workspace: WorkspaceTabs) {
  try {
    localStorage.setItem(storageKey(user, project), JSON.stringify(workspace))
  } catch {
    // 标签操作也可在禁用浏览器存储的环境中使用。
  }
}

export function validTabs(tabs: DocTab[], model: ModelSnapshot, views: ReadonlySet<string>): DocTab[] {
  const diagrams = new Set(model.diagrams.map(({ id }) => id))
  const elements = new Set(model.elements.map(({ id }) => id))
  const valid = tabs.filter(tab => (tab.kind === 'diagram' ? diagrams : tab.kind === 'element' ? elements : views).has(tab.id))
  return valid.length === tabs.length ? tabs : valid
}

export function openDocTab(tabs: DocTab[], tab: DocTab, replace?: string): DocTab[] {
  const key = tabKey(tab)
  if (tabs.some(item => tabKey(item) === key)) return tabs
  const index = replace ? tabs.findIndex(item => tabKey(item) === replace && !item.pinned) : -1
  return index < 0 ? [...tabs, tab] : tabs.map((item, position) => position === index ? tab : item)
}

export function togglePin(tabs: DocTab[], target: DocTab): DocTab[] {
  const key = tabKey(target)
  const current = tabs.find(tab => tabKey(tab) === key)
  if (!current || current.kind !== 'diagram') return tabs
  const others = tabs.filter(tab => tabKey(tab) !== key)
  const index = others.filter(tab => tab.pinned).length
  return [...others.slice(0, index), { ...current, pinned: !current.pinned }, ...others.slice(index)]
}

export function moveDocTab(tabs: DocTab[], from: string, to: string, after: boolean): DocTab[] {
  const source = tabs.find(tab => tabKey(tab) === from)
  const target = tabs.find(tab => tabKey(tab) === to)
  if (!source || !target || source === target || source.pinned || target.pinned) return tabs
  const remaining = tabs.filter(tab => tab !== source)
  const index = remaining.indexOf(target) + Number(after)
  return [...remaining.slice(0, index), source, ...remaining.slice(index)]
}
