import type { ModelElement, ModelSnapshot } from './types'
type Contract = { provided: string[]; required: string[] }
const engines = new WeakMap<ModelSnapshot, (id: string) => Contract>()
const code = (type: string) => type.split('::').at(-1)!.replace(/_/g, '').toLowerCase()
const refs = (value: unknown): string[] => Array.isArray(value) ? value.map(String) : typeof value === 'string' && value ? [value] : []
/** Read-only projection of the server's UML Port contract; values are never written into the model. */
export function portContract(model: ModelSnapshot, element: ModelElement): Contract {
  let engine = engines.get(model)
  if (!engine) {
    const elements = new Map(model.elements.map(e => [e.id, e])), cache = new Map<string, Contract>()
    engine = id => {
      const cached = cache.get(id); if (cached) return cached
      const port = elements.get(id), typeId = String(port?.properties?.type ?? ''), type = elements.get(typeId)
      let provided = new Set<string>(), required = new Set<string>()
      if (type && code(type.type) === 'interface') provided.add(typeId)
      else if (type) {
        const owners = new Set([typeId]), queue = [typeId]
        for (let i = 0; i < queue.length; i++) for (const relation of model.relationships) if (relation.type === 'generalization' && relation.sourceId === queue[i] && !owners.has(relation.targetId)) { owners.add(relation.targetId); queue.push(relation.targetId) }
        for (const relation of model.relationships) if (owners.has(relation.sourceId) && code(elements.get(relation.targetId)?.type ?? '') === 'interface') {
          if (relation.type === 'interfaceRealization') provided.add(relation.targetId)
          if (relation.type === 'usage') required.add(relation.targetId)
        }
      }
      if (port?.properties?.isConjugated === true) [provided, required] = [required, provided]
      refs(port?.properties?.provided).forEach(v => provided.add(v)); refs(port?.properties?.required).forEach(v => required.add(v))
      const result = { provided: [...provided], required: [...required] }; cache.set(id, result); return result
    }
    engines.set(model, engine)
  }
  return engine(element.id)
}
