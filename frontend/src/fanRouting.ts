import { LANE_GAP, ROUTE_SHAPE_CLEARANCE, sideAnchorOffset } from './edgeRouting'
import { isRequirementHierarchyRelation, normalizeRelKey, type RoutePoint, type RouteRect } from './notation'
import type { Relationship } from './types'

// Sequence messages, use-case links and partition membership have their own layout rules.
const fanTypes: Record<string, readonly string[]> = {
  bdd: ['association', 'containment', 'composition', 'aggregation', 'generalization', 'dependency', 'realization', 'interfacerealization', 'usage'],
  pkg: ['containment', 'import', 'access', 'generalization', 'dependency', 'packagemerge', 'usage'],
  ibd: ['connector', 'binding', 'itemflow', 'delegation', 'informationflow'],
  par: ['binding', 'constraintparameter'],
  act: ['controlflow', 'objectflow'],
  stm: ['transition'],
  profile: ['generalization', 'containment', 'dependency', 'profileapplication'],
  class: ['association', 'containment', 'generalization', 'dependency', 'realization', 'interfacerealization', 'usage'],
  component: ['dependency', 'usage', 'realization', 'interfacerealization', 'connector', 'delegation', 'manifestation', 'association'],
  deployment: ['deployment', 'manifestation', 'dependency', 'association', 'usage', 'containment'],
}

export function isFanRelation(kind: string, type: string) {
  return kind === 'req' ? isRequirementHierarchyRelation(type) : !!fanTypes[kind]?.includes(normalizeRelKey(type))
}

type Branch = { relation: Relationship; peer: RouteRect; center: number }

const swap = ({ x, y, w, h }: RouteRect) => ({ x: y, y: x, w: h, h: w })

/** Opposite branches can share a height because their horizontal runs are disjoint.
 * Route the outermost pair nearest the parent and the innermost pair nearest the row. */
function planRow(paths: Map<string, RoutePoint[]>, id: string, hub: RouteRect, group: Branch[], below: boolean, rotated = false) {
  const sign = below ? 1 : -1
  const hubY = below ? hub.y + hub.h : hub.y
  const facingY = (peer: RouteRect) => below ? peer.y : peer.y + peer.h
  const row = group.filter(({ peer }) => sign * (facingY(peer) - hubY) >= 2 * ROUTE_SHAPE_CLEARANCE)
  if (row.length < 2 || Math.max(...row.map(b => b.peer.y)) >= Math.min(...row.map(b => b.peer.y + b.peer.h))) return
  row.sort((a, b) => a.peer.x - b.peer.x)
  if (row.some(({ peer }, i) => i > 0 && row[i - 1].peer.x + row[i - 1].peer.w > peer.x)) return

  const branches = row.map(({ relation, peer }, i) => {
    const hubX = hub.x + sideAnchorOffset(hub.w, row.length, i)
    const center = peer.x + peer.w / 2
    // The middle branch can stay straight even if the central child was nudged.
    const middle = i === (row.length - 1) / 2 && Math.abs(center - hubX) <= peer.w / 2 - 7
    const x = middle || Math.abs(center - hubX) < 1 ? hubX : center
    const lane = x === hubX ? -1 : x < hubX ? i : row.length - 1 - i
    return { relation, x, y: facingY(peer), hubX, lane }
  })
  const gap = Math.min(...branches.map(b => sign * (b.y - hubY)))
  const intervals = Math.max(0, ...branches.map(b => b.lane))
  const step = Math.min(LANE_GAP, (gap - 2 * ROUTE_SHAPE_CLEARANCE) / Math.max(1, intervals))
  if (intervals && step < 3) return // Not enough space for separate parallel segments.
  for (const { relation, x, y, hubX, lane } of branches) {
    const bendY = hubY + sign * (gap / 2 + (lane - intervals / 2) * step)
    const points = [{ x, y }]
    if (lane >= 0) points.push({ x, y: bendY }, { x: hubX, y: bendY })
    points.push({ x: hubX, y: hubY })
    const path = rotated ? points.map(({ x, y }) => ({ x: y, y: x })) : points
    paths.set(relation.id, relation.targetId === id ? path : path.reverse())
  }
}

/** Plan aligned rows and columns. The router still checks every segment and both anchors. */
export function diagramFanPaths(kind: string, relations: Relationship[], boxes: Map<string, RouteRect>) {
  const groups = new Map<string, Branch[]>()
  for (const relation of relations) {
    if (!isFanRelation(kind, relation.type) || relation.sourceId === relation.targetId) continue
    const { sourceId, targetId } = relation
    for (const [id, other] of [[sourceId, targetId], [targetId, sourceId]]) {
      const peer = boxes.get(other)
      if (!peer) continue
      const group = groups.get(id) ?? []
      group.push({ relation, peer, center: peer.y + peer.h / 2 })
      groups.set(id, group)
    }
  }
  const paths = new Map<string, RoutePoint[]>()
  for (const [id, group] of groups) {
    const hub = boxes.get(id)
    if (!hub || group.length < 2) continue
    for (const below of [true, false]) planRow(paths, id, hub, group, below)
    // A column is a row with its axes exchanged. Requirement columns prefer
    // single elbows where space permits, with the paired lanes as a fallback.
    const column = group.map(b => ({ ...b, peer: swap(b.peer) }))
    for (const right of [true, false]) planRow(paths, id, swap(hub), column, right, true)
    if (kind !== 'req') continue
    for (const right of [true, false]) {
      const siblings = group.filter(({ peer }) => right
        ? peer.x >= hub.x + hub.w + ROUTE_SHAPE_CLEARANCE
        : peer.x + peer.w <= hub.x - ROUTE_SHAPE_CLEARANCE)
      if (siblings.length < 2 || Math.max(...siblings.map(b => b.peer.x)) >= Math.min(...siblings.map(b => b.peer.x + b.peer.w))) continue
      const middle = hub.y + hub.h / 2
      // Work outwards from the closest sibling. Each longer run turns one lane farther
      // from the child column so it never crosses the shorter horizontal branches.
      siblings.sort((a, b) => Math.abs(a.center - middle) - Math.abs(b.center - middle) || a.relation.id.localeCompare(b.relation.id))
      const inset = Math.min(ROUTE_SHAPE_CLEARANCE, hub.w / 5)
      const facingX = right ? hub.x + hub.w : hub.x
      let available = hub.w - inset
      const top = Math.min(hub.y, ...siblings.map(b => b.center))
      const bottom = Math.max(hub.y + hub.h, ...siblings.map(b => b.center))
      for (const box of boxes.values()) {
        if (box === hub || box.y >= bottom || box.y + box.h <= top) continue
        const distance = right ? facingX - box.x - box.w : box.x - facingX
        if (distance >= inset + ROUTE_SHAPE_CLEARANCE) available = Math.min(available, distance - ROUTE_SHAPE_CLEARANCE)
      }
      const directY = ({ peer, center }: Branch) => {
        const low = Math.max(peer.y, hub.y)
        const high = Math.min(peer.y + peer.h, hub.y + hub.h)
        const margin = Math.min(inset, peer.h / 4, hub.h / 4)
        if (high - low < 2 * margin) return undefined
        return center >= low + margin && center <= high - margin ? center : (low + high) / 2
      }
      const elbows = siblings.filter(b => directY(b) === undefined)
      const upperCount = elbows.filter(b => b.center < middle).length
      const intervals = Math.max(0, Math.max(upperCount, elbows.length - upperCount) - 1)
      const step = Math.max(8, Math.min(Math.max(LANE_GAP, hub.w / 10), (available - inset) / Math.max(1, intervals)))
      const first = Math.max(inset, Math.min(hub.w / 5, available - intervals * step))
      let above = 0, below = 0
      for (const sibling of siblings) {
        const { relation, peer, center } = sibling
        const xStart = right ? peer.x : peer.x + peer.w
        const straight = directY(sibling)
        let points: RoutePoint[]
        if (straight !== undefined) {
          points = [{ x: xStart, y: straight }, { x: facingX, y: straight }]
        } else {
          const upper = center < middle
          const y = upper ? hub.y : hub.y + hub.h
          if ((upper ? y - center : center - y) < ROUTE_SHAPE_CLEARANCE) continue
          const offset = first + (upper ? above++ : below++) * step
          if (offset > hub.w - inset) continue
          const x = facingX + (right ? -offset : offset)
          points = [{ x: xStart, y: center }, { x, y: center }, { x, y }]
        }
        paths.set(relation.id, relation.targetId === id ? points : points.reverse())
      }
    }
  }
  return paths
}
