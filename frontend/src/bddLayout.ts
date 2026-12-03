import { isBddFieldOwner } from './fieldStacks'
import { compareLayoutNames, type LayoutDirection, type LayoutInput, type Placement } from './layout'
import { normalizeRelKey, normalizeTypeKey } from './notation'

const MARGIN = 36
const TOP = 76
const SIBLING_GAP = 40
const MIN_LAYER_GAP = 76

/** A BDD tree keeps siblings on the same rank, even if that makes the diagram wide. */
export function layoutBddHierarchy(input: Omit<LayoutInput, 'direction'> & { direction?: LayoutDirection | 'left' | 'up' }): Placement[] | null {
  if (input.elements.length < 3 || !input.elements.every(element => isBddFieldOwner(element.type))) return null
  const elements = new Map(input.elements.map(element => [element.id, element]))
  const children = new Map(input.elements.map(({ id }) => [id, new Set<string>()]))
  const parents = new Map<string, string>()
  let explicitHierarchy = false
  for (const relation of input.relationships) {
    const { sourceId, targetId } = relation
    if (!elements.has(sourceId) || !elements.has(targetId)) continue
    const type = normalizeRelKey(relation.type)
    const structural = ['containment', 'composition', 'aggregation', 'generalization'].includes(type)
    // An unnamed block association can describe decomposition if the entire graph forms a tree.
    // Named associations and cardinalities normally describe a different view, such as an ER diagram.
    const association = type === 'association'
      && /^(association|关联)?$/i.test(relation.name?.trim() ?? '')
      && [sourceId, targetId].every(id => normalizeTypeKey(elements.get(id)!.type) === 'block')
      && !Object.entries(relation.properties ?? {}).some(([key, value]) =>
        /multiplicity|cardinality|lower|upper/i.test(key) && value !== '' && value != null)
    if ((!structural && !association) || sourceId === targetId) return null
    explicitHierarchy ||= structural
    const [parent, child] = type === 'generalization' ? [targetId, sourceId] : [sourceId, targetId]
    if (parents.has(child)) return null
    parents.set(child, parent)
    children.get(parent)!.add(child)
  }
  const roots = input.elements.filter(({ id }) => !parents.has(id))
  if (roots.length !== 1 || (!explicitHierarchy && ![...children.values()].some(group => group.size > 1))) return null

  const order = (a: string, b: string) => {
    if (!input.nameOrder || input.nameOrder === 'none') return 0
    return (input.nameOrder === 'desc' ? -1 : 1) * compareLayoutNames(elements.get(a)!.name, elements.get(b)!.name)
  }
  const ordered = new Map([...children].map(([id, group]) => [id, [...group].sort(order)]))
  const rank = new Map([[roots[0].id, 0]])
  const traversal = [roots[0].id]
  for (const id of traversal) for (const child of ordered.get(id)!) {
    rank.set(child, rank.get(id)! + 1)
    traversal.push(child)
  }
  if (traversal.length !== elements.size) return null // A disconnected cycle has no root of its own.

  const dimensions = new Map(input.elements.map(({ id }) => [id,
    input.sizeOf?.(id) ?? { w: input.nodeSize.width, h: input.nodeSize.height }]))
  const place = (horizontal: boolean, reverse: boolean): Placement[] | null => {
    const major = (id: string) => horizontal ? dimensions.get(id)!.w : dimensions.get(id)!.h
    const cross = (id: string) => horizontal ? dimensions.get(id)!.h : dimensions.get(id)!.w
    const widths = new Map<string, number>()
    const childWidths = new Map<string, number>()
    for (const id of [...traversal].reverse()) {
      const group = ordered.get(id)!
      const width = group.reduce((sum, child) => sum + widths.get(child)!, 0) + Math.max(0, group.length - 1) * SIBLING_GAP
      childWidths.set(id, width)
      widths.set(id, Math.max(cross(id), width))
    }
    const layerExtents: number[] = []
    const fan: number[] = []
    for (const id of traversal) {
      const depth = rank.get(id)!
      layerExtents[depth] = Math.max(layerExtents[depth] ?? 0, major(id))
      fan[depth] = Math.max(fan[depth] ?? 0, ordered.get(id)!.length)
    }
    const majorStart = horizontal ? MARGIN : TOP
    const crossStart = horizontal ? TOP : MARGIN
    let cursor = majorStart
    const layers = layerExtents.map((extent, depth) => {
      const leading = cursor
      cursor += extent + (depth + 1 < layerExtents.length ? Math.max(MIN_LAYER_GAP, 26 + fan[depth] * 10) : 0)
      return leading
    })
    const crossEnd = crossStart + widths.get(traversal[0])!
    if (cursor + MARGIN > (horizontal ? input.bounds.maxX : input.bounds.maxY)
      || crossEnd + MARGIN > (horizontal ? input.bounds.maxY : input.bounds.maxX)) return null
    const starts = new Map([[traversal[0], crossStart]])
    return traversal.map((id) => {
      const start = starts.get(id)!
      const width = widths.get(id)!
      let offset = start + (width - childWidths.get(id)!) / 2
      for (const child of ordered.get(id)!) {
        starts.set(child, offset)
        offset += widths.get(child)! + SIBLING_GAP
      }
      const center = Math.round(start + (width - cross(id)) / 2)
      const depth = rank.get(id)!
      const leading = layers[depth]
      const along = reverse ? majorStart + cursor - leading - major(id) : leading
      return horizontal ? { elementId: id, x: along, y: center } : { elementId: id, x: center, y: along }
    })
  }
  if (input.direction === 'right' || input.direction === 'left') return place(true, input.direction === 'left')
  if (input.direction === 'down' || input.direction === 'up') return place(false, input.direction === 'up')
  return place(false, false) ?? place(true, false)
}
