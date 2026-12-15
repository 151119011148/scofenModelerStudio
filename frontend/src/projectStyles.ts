import type { ModelSnapshot, StyleMap } from './types'
import type { QuerySpec } from './engineering'
export interface SharedStyle { id: string; name: string; target: 'node' | 'edge' | 'frame'; parentId: string; scope: QuerySpec; style: StyleMap; priority: number; enabled: boolean }
export interface ResolvedStyles { revision: number; nodes: Record<string, StyleMap>; edges: Record<string, StyleMap>; frames: Record<string, StyleMap>; legends?: { id: string; name: string; target: string; style: StyleMap; members: string[] }[] }
export const EMPTY_STYLES: ResolvedStyles = { revision: -1, nodes: {}, edges: {}, frames: {}, legends: [] }
const previews = new WeakMap<ModelSnapshot, { defaults: ResolvedStyles; result: ModelSnapshot }>()
/** Only for read-only reports/previews. The editor keeps canonical model and local overrides separate. */
export function stylePreview(model: ModelSnapshot, defaults?: ResolvedStyles): ModelSnapshot {
  if (!defaults) return model
  const cached = previews.get(model)
  if (cached?.defaults === defaults) return cached.result
  const diagrams = model.diagrams.map(diagram => ({ diagram, elements: new Set(diagram.elementIds), relations: new Set(diagram.relationshipIds) }))
  const result = { ...model,
    notations: model.notations.map(n => ({ ...n, style: { ...defaults.nodes[n.elementId], ...n.style } })),
    diagrams: model.diagrams.map(d => ({ ...d, style: { ...defaults.frames[d.id], ...d.style } })),
    relationships: model.relationships.map(r => {
      if (!defaults.edges[r.id]) return r
      const properties = { ...r.properties }
      for (const { diagram, elements, relations } of diagrams) {
        if (!relations.has(r.id) && !(elements.has(r.sourceId) && elements.has(r.targetId))) continue
        const key = 'style:' + diagram.id
        properties[key] = { ...defaults.edges[r.id], ...(properties[key] as StyleMap ?? {}) }
      }
      return { ...r, properties }
    }),
  }
  previews.set(model, { defaults, result })
  return result
}
