import { LANE_GAP, ROUTE_SHAPE_CLEARANCE } from './edgeRouting'
import { isBddFieldOwner } from './fieldStacks'
import { isFanRelation } from './fanRouting'
import { compareLayoutNames, diagramLayoutEdges, type LayoutInput, type Placement } from './layout'
import { isRequirementHierarchyRelation, normalizeRelKey, normalizeTypeKey, shapeOf, type RouteRect } from './notation'

const MARGIN = 36
const TOP = 76
const SIBLING_GAP = 40
const MIN_LAYER_GAP = 76

export function layoutHierarchy(input: LayoutInput, originals: ReadonlyMap<string, RouteRect>): Placement[] | null {
  if (input.diagramKind === 'req') return layoutRequirementHierarchy(input, originals)
  if (input.diagramKind === 'bdd') return layoutBddHierarchy(input) ?? layoutSingleFan(input)
  return layoutSingleFan(input)
}

/** A BDD tree keeps siblings on the same rank, even if that makes the diagram wide. */
export function layoutBddHierarchy(input: LayoutInput): Placement[] | null {
  if (input.elements.length < 3 || !input.elements.every(element => isBddFieldOwner(element.type))) return null
  const elements = new Map(input.elements.map(element => [element.id, element]))
  const children = new Map(input.elements.map(({ id }) => [id, new Set<string>()]))
  const parents = new Set<string>()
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
    parents.add(child)
    children.get(parent)!.add(child)
  }
  const roots = [...children.keys()].filter(id => !parents.has(id))
  if (roots.length !== 1 || (!explicitHierarchy && ![...children.values()].some(group => group.size > 1))) return null
  return placeHierarchy(input, children, roots)
}

/** Keep an existing two-column decomposition horizontal. New trees still default to top-down. */
export function layoutRequirementHierarchy(input: LayoutInput, originals?: ReadonlyMap<string, RouteRect>): Placement[] | null {
  const requirements = input.elements.filter(element => shapeOf(element.type) === 'requirement')
  const notes = input.elements.filter(element => shapeOf(element.type) === 'comment').map(element => element.id)
  if (requirements.length < 2 || requirements.length + notes.length !== input.elements.length) return null

  const children = new Map(requirements.map(({ id }) => [id, new Set<string>()]))
  const parents = new Map<string, string>()
  for (const { from, to, type } of diagramLayoutEdges(input)) {
    const group = children.get(from)
    if (!group || !children.has(to) || !isRequirementHierarchyRelation(type)) continue
    if (from === to || (parents.has(to) && parents.get(to) !== from)) return null
    parents.set(to, from)
    group.add(to)
  }
  if (!parents.size) return null
  const roots = [...children.keys()].filter(id => !parents.has(id))
  const nameOrder = input.nameOrder === 'desc' ? 'desc' : 'asc'
  const parent = roots.length === 1 && originals?.get(roots[0])
  const peers = children.get(roots[0])
  if (parent && originals && peers && peers.size > 1 && peers.size === requirements.length - 1
    && (!input.direction || input.direction === 'auto')) {
    const column = [...peers].flatMap(id => originals.get(id) ?? [])
    const left = Math.max(...column.map(box => box.x))
    const right = Math.min(...column.map(box => box.x + box.w))
    if (column.length === peers.size && left < right) {
      const direction = column.every(box => box.x >= parent.x + parent.w) ? 'right'
        : column.every(box => box.x + box.w <= parent.x) ? 'left' : null
      if (direction) {
        const kept = placeHierarchy({ ...input, nameOrder, direction }, children, roots, notes)
        if (kept) return kept
      }
    }
  }
  return placeHierarchy({ ...input, nameOrder }, children, roots, notes)
}

/** A single source or sink with independent peers can be centered exactly.
 * Leave chains, cycles, shared peers and mixed directions to the layered engine. */
export function layoutSingleFan(input: LayoutInput): Placement[] | null {
  const kind = input.diagramKind ?? ''
  if (kind === 'req' || kind === 'uc' || kind === 'seq') return null
  const notes = input.elements.filter(e => shapeOf(e.type) === 'comment').map(e => e.id)
  const children = new Map(input.elements.filter(e => shapeOf(e.type) !== 'comment').map(e => [e.id, new Set<string>()]))
  if (children.size < 3) return null
  const edges = diagramLayoutEdges(input)
  if (edges.length !== children.size - 1 || edges.some(e => e.from === e.to || !isFanRelation(kind, e.type))) return null
  const { from, to } = edges[0]
  const incoming = edges.every(e => e.to === to)
  if (!incoming && !edges.every(e => e.from === from)) return null
  const hub = incoming ? to : from
  const peers = children.get(hub)
  if (!peers) return null
  for (const edge of edges) {
    const peer = incoming ? edge.from : edge.to
    if (!children.has(peer) || peers.has(peer)) return null
    peers.add(peer)
  }
  const reverse = { up: 'down', down: 'up', left: 'right', right: 'left' } as const
  const direction = input.direction ?? 'auto'
  const place = (dir: keyof typeof reverse) => placeHierarchy({
    ...input, direction: incoming ? reverse[dir] : dir, nameOrder: input.nameOrder === 'desc' ? 'desc' : 'asc',
  }, children, [hub], notes)
  return direction === 'auto' ? place('right') ?? place('down') : place(direction)
}

function placeHierarchy(
  input: LayoutInput, children: Map<string, Set<string>>, roots: string[], notes: string[] = [],
): Placement[] | null {
  const elements = new Map(input.elements.map(element => [element.id, element]))
  const order = (a: string, b: string) => {
    if (!input.nameOrder || input.nameOrder === 'none') return 0
    return (input.nameOrder === 'desc' ? -1 : 1) * (compareLayoutNames(elements.get(a)!.name, elements.get(b)!.name)
      || compareLayoutNames(a, b))
  }
  const ordered = new Map([...children].map(([id, group]) => [id, [...group].sort(order)]))
  const orderedRoots = [...roots].sort(order)
  const orderedNotes = [...notes].sort(order)
  const rank = new Map(orderedRoots.map(id => [id, 0]))
  const traversal = [...orderedRoots]
  for (const id of traversal) for (const child of ordered.get(id)!) {
    rank.set(child, rank.get(id)! + 1)
    traversal.push(child)
  }
  if (traversal.length !== children.size) return null // A disconnected cycle has no root of its own.

  const dimensions = new Map(input.elements.map(({ id }) => [id,
    input.sizeOf?.(id) ?? { w: input.nodeSize.width, h: input.nodeSize.height }]))
  const place = (horizontal: boolean, reverse: boolean): Placement[] | null => {
    const major = (id: string) => horizontal ? dimensions.get(id)!.w : dimensions.get(id)!.h
    const cross = (id: string) => horizontal ? dimensions.get(id)!.h : dimensions.get(id)!.w
    const widths = new Map<string, number>()
    const childWidths = new Map<string, number>()
    const subtreeWidth = (id: string) => widths.get(id)!
    const groupWidth = (group: string[], size: (id: string) => number) =>
      group.reduce((sum, id) => sum + size(id), 0) + Math.max(0, group.length - 1) * SIBLING_GAP
    for (const id of [...traversal].reverse()) {
      const width = groupWidth(ordered.get(id)!, subtreeWidth)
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
    const treeWidth = groupWidth(orderedRoots, subtreeWidth)
    const notesWidth = groupWidth(orderedNotes, cross)
    const notesDepth = orderedNotes.reduce((largest, id) => Math.max(largest, major(id)), 0)
    // In a horizontal tree, use the free corner above the parent, outside the elbow lanes.
    const corner = horizontal && orderedNotes.length > 0 && orderedRoots.length === 1
      && notesWidth + SIBLING_GAP <= (treeWidth - cross(orderedRoots[0])) / 2
    let cursor = majorStart + (corner ? Math.max(0, notesDepth + SIBLING_GAP - major(orderedRoots[0]) / 2) : 0)
    const layers = layerExtents.map((extent, depth) => {
      const leading = cursor
      const branchGap = input.diagramKind === 'req'
        ? 2 * ROUTE_SHAPE_CLEARANCE + fan[depth] * LANE_GAP : 26 + fan[depth] * 10
      cursor += extent + (depth + 1 < layerExtents.length ? Math.max(MIN_LAYER_GAP, branchGap) : 0)
      return leading
    })
    const totalWidth = Math.max(treeWidth, notesWidth)
    const notesStart = corner ? majorStart : cursor + MIN_LAYER_GAP
    if (orderedNotes.length && !corner) cursor = notesStart + notesDepth
    if (cursor + MARGIN > (horizontal ? input.bounds.maxX : input.bounds.maxY)
      || crossStart + totalWidth + MARGIN > (horizontal ? input.bounds.maxY : input.bounds.maxX)) return null

    const placement = (id: string, leading: number, across: number): Placement => {
      const along = reverse ? majorStart + cursor - leading - major(id) : leading
      const offset = Math.round(across)
      return horizontal ? { elementId: id, x: along, y: offset } : { elementId: id, x: offset, y: along }
    }
    const starts = new Map<string, number>()
    const placeSubtrees = (group: string[], start: number) => {
      for (const id of group) {
        starts.set(id, start)
        start += subtreeWidth(id) + SIBLING_GAP
      }
    }
    placeSubtrees(orderedRoots, crossStart + (totalWidth - treeWidth) / 2)
    const placements = traversal.map(id => {
      const start = starts.get(id)!
      const width = subtreeWidth(id)
      placeSubtrees(ordered.get(id)!, start + (width - childWidths.get(id)!) / 2)
      return placement(id, layers[rank.get(id)!], start + (width - cross(id)) / 2)
    })
    let notesAcross = corner ? crossStart : crossStart + (totalWidth - notesWidth) / 2
    for (const id of orderedNotes) {
      placements.push(placement(id, notesStart, notesAcross))
      notesAcross += cross(id) + SIBLING_GAP
    }
    return placements
  }
  if (input.direction === 'right' || input.direction === 'left') return place(true, input.direction === 'left')
  if (input.direction === 'down' || input.direction === 'up') return place(false, input.direction === 'up')
  return place(false, false) ?? place(true, false)
}
