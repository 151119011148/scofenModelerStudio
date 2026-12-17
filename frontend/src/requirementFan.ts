import { LANE_GAP, ROUTE_SHAPE_CLEARANCE } from './edgeRouting'
import { isRequirementHierarchyRelation, type RoutePoint, type RouteRect } from './notation'
import type { Relationship } from './types'

type Branch = { relation: Relationship; peer: RouteRect; center: number }

/** Prefer a single elbow for siblings in a column. The router still checks every segment and both anchors. */
export function requirementFanPaths(relations: Relationship[], boxes: Map<string, RouteRect>) {
  const groups = new Map<string, Branch[]>()
  for (const relation of relations) {
    if (!isRequirementHierarchyRelation(relation.type) || relation.sourceId === relation.targetId) continue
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
