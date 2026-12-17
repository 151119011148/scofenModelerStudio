import type { ModelSnapshot } from './types'

const tableByType = { element: 'elements', relationship: 'relationships', diagram: 'diagrams', notation: 'notations' } as const
type ObjectType = keyof typeof tableByType
type TableKey = (typeof tableByType)[ObjectType]
type SnapshotItem = ModelSnapshot[TableKey][number]

/** Apply server changes in order, retaining the identity of tables that were untouched. */
export function applyPatchChanges(base: ModelSnapshot, raw: unknown[]): ModelSnapshot | null {
  if (!Array.isArray(raw) || raw.length === 0) return null
  const changed = new Map<TableKey, Map<string, SnapshotItem>>()
  for (const item of raw) {
    if (!item || typeof item !== 'object') return null
    const { id, op, objectType, after } = item as { id?: unknown; op?: unknown; objectType?: unknown; after?: unknown }
    if (typeof id !== 'string' || typeof objectType !== 'string' || !Object.hasOwn(tableByType, objectType)) return null
    const key = tableByType[objectType as ObjectType]
    let table = changed.get(key)
    if (!table) {
      table = new Map(base[key].map(entry => [entry.id, entry]))
      changed.set(key, table)
    }
    if (op === 'remove') {
      table.delete(id)
      continue
    }
    if ((op !== 'add' && op !== 'update') || !after || typeof after !== 'object' || (after as { id?: unknown }).id !== id
      || (op === 'update' && !table.has(id))) return null
    table.set(id, after as SnapshotItem)
  }
  const values = <K extends TableKey>(key: K): ModelSnapshot[K] => {
    const table = changed.get(key)
    return table ? [...table.values()] as ModelSnapshot[K] : base[key]
  }
  return {
    ...base,
    elements: values('elements'),
    relationships: values('relationships'),
    diagrams: values('diagrams'),
    notations: values('notations'),
  }
}
