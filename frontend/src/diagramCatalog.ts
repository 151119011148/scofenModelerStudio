import type { Diagram, ModelElement } from './types'

export type CatalogMode = 'type' | 'name' | 'package' | 'list'
export interface CatalogItem {
  diagram: Diagram
  typeName: string
  ownerPath: string
  search: string
}
export interface CatalogGroup {
  key: string
  label: string
  path: string
  items: CatalogItem[]
}

const normalize = (value: string) => value.normalize('NFKC').toLowerCase()

// A single initial would put 01, 02, ... 09 under "0". Keep the complete chapter number.
function nameGroup(name: string) {
  const trimmed = name.normalize('NFKC').trim()
  return trimmed.match(/^\d+/)?.[0] ?? Array.from(trimmed)[0]?.toUpperCase() ?? '#'
}

export function diagramGroups(diagrams: Diagram[], elements: ReadonlyMap<string, ModelElement>,
  mode: CatalogMode, label: (key: string) => string, locale: string, noPackage: string) {
  const groups = new Map<string, CatalogGroup>()
  const sort = new Intl.Collator(locale, { numeric: true, sensitivity: 'base' })
  const owners = new Map<string | null, ModelElement[]>()
  for (const diagram of diagrams) {
    let chain = owners.get(diagram.ownerId)
    if (!chain) {
      chain = []
      const seen = new Set<string>()
      let id = diagram.ownerId
      while (id && !seen.has(id)) {
        seen.add(id)
        const owner = elements.get(id)
        if (!owner) break
        chain.push(owner)
        id = owner.ownerId
      }
      owners.set(diagram.ownerId, chain)
    }
    const ownerPath = chain.map(owner => owner.name).reverse().join(' / ')
    const type = diagram.customTypeId || diagram.kind
    const typeName = label(type)
    let key = type, title = typeName, path = typeName
    if (mode === 'package') {
      const index = chain.findIndex(owner => owner.type.toLowerCase() === 'package')
      key = chain[index]?.id ?? ''
      title = chain[index]?.name ?? noPackage
      path = index < 0 ? title : chain.slice(index).map(owner => owner.name).reverse().join(' / ')
    } else if (mode === 'name') {
      key = title = path = nameGroup(diagram.name)
    } else if (mode === 'list') {
      key = title = path = ''
    }
    let group = groups.get(key)
    if (!group) {
      group = { key, label: title, path, items: [] }
      groups.set(key, group)
    }
    group.items.push({ diagram, typeName, ownerPath,
      search: normalize([diagram.name, typeName, diagram.kind, ownerPath].join(' ')) })
  }
  const result = [...groups.values()]
  for (const group of result) {
    group.items.sort((a, b) => sort.compare(a.diagram.name, b.diagram.name) || sort.compare(a.ownerPath, b.ownerPath))
  }
  if (mode !== 'type') result.sort((a, b) => sort.compare(a.path, b.path))
  return result
}

export function filterGroups(groups: CatalogGroup[], query: string, favorites: ReadonlySet<string> | null) {
  const terms = normalize(query).trim().split(/\s+/).filter(Boolean)
  if (!terms.length && !favorites) return groups
  return groups.map(group => ({
    ...group, items: group.items.filter(item => (!favorites || favorites.has(item.diagram.id))
      && terms.every(term => item.search.includes(term))),
  })).filter(group => group.items.length > 0)
}
