import type { Placement } from './layout'
import { nearestRouteSegment, routeMidpoint, type RoutePoint, type RouteRect } from './notation'

type PositionedUnit = RouteRect & { id: string; height?: number }

export type AlignmentGuide = { axis: 'x' | 'y'; at: number; start: number; end: number }

export function alignDrag(bounds: RouteRect, references: readonly RouteRect[], delta: RoutePoint,
  min: RoutePoint, max: RoutePoint, tolerance: number) {
  function match(axis: 'x' | 'y', span: 'w' | 'h', across: 'x' | 'y', depth: 'w' | 'h') {
    let best: { reference: RouteRect; shift: number; at: number; distance: number; gap: number } | undefined
    for (const reference of references) {
      const start = bounds[across] + delta[across]
      const gap = Math.max(reference[across] - start - bounds[depth], start - reference[across] - reference[depth], 0)
      for (const fraction of [0, 0.5, 1]) {
        const at = reference[axis] + reference[span] * fraction
        const shift = at - (bounds[axis] + bounds[span] * fraction)
        const distance = Math.abs(shift - delta[axis])
        if (shift < min[axis] || shift > max[axis] || distance > tolerance) continue
        if (!best || distance < best.distance || (distance === best.distance && gap < best.gap)) {
          best = { reference, shift, at, distance, gap }
        }
      }
    }
    return best
  }

  const horizontal = match('x', 'w', 'y', 'h')
  const vertical = match('y', 'h', 'x', 'w')
  const snapped = {
    x: horizontal?.shift ?? Math.max(min.x, Math.min(max.x, Math.round(delta.x))),
    y: vertical?.shift ?? Math.max(min.y, Math.min(max.y, Math.round(delta.y))),
  }
  const guides: AlignmentGuide[] = []
  if (horizontal) guides.push({ axis: 'x', at: horizontal.at,
    start: Math.min(bounds.y + snapped.y, horizontal.reference.y) - tolerance,
    end: Math.max(bounds.y + snapped.y + bounds.h, horizontal.reference.y + horizontal.reference.h) + tolerance })
  if (vertical) guides.push({ axis: 'y', at: vertical.at,
    start: Math.min(bounds.x + snapped.x, vertical.reference.x) - tolerance,
    end: Math.max(bounds.x + snapped.x + bounds.w, vertical.reference.x + vertical.reference.w) + tolerance })
  return { delta: snapped, guides }
}

/** Open space between occupied rows and columns without changing their order or alignment. */
export function spreadDiagram(units: PositionedUnit[], bounds: { maxX: number; maxY: number }): Placement[] {
  function spread(axis: 'x' | 'y', size: 'w' | 'h', limit: number, desired: number) {
    const bands: { start: number; end: number; units: PositionedUnit[] }[] = []
    for (const unit of [...units].sort((a, b) => a[axis] - b[axis])) {
      const last = bands.at(-1)
      const end = unit[axis] + unit[size]
      if (last && unit[axis] < last.end - 0.01) {
        last.end = Math.max(last.end, end)
        last.units.push(unit)
      } else {
        bands.push({ start: unit[axis], end, units: [unit] })
      }
    }
    if (!bands.length) return new Map<string, number>()
    const minimum = bands[0].start
    const expandedEnds = bands.map(band => size === 'w' ? band.end
      : Math.max(...band.units.map(unit => unit.y + (unit.height ?? unit.h))))
    const maximum = Math.max(...expandedEnds)
    const needs = bands.map((band, index) => index ? Math.max(0, desired - (band.start - expandedEnds[index - 1])) : 0)
    const required = needs.reduce((sum, amount) => sum + amount, 0)
    if (!required) return new Map(units.map(unit => [unit.id, unit[axis]]))
    const room = Math.max(0, limit - (maximum - minimum))
    const ratio = Math.min(1, room / required)
    const leading = Math.max(0, Math.min(minimum, limit - maximum - required * ratio + minimum))
    let offset = leading - minimum
    const coordinates = new Map<string, number>()
    for (const [index, band] of bands.entries()) {
      offset += needs[index] * ratio
      for (const unit of band.units) coordinates.set(unit.id, unit[axis] + offset)
    }
    return coordinates
  }
  const horizontal = spread('x', 'w', bounds.maxX, 112)
  const vertical = spread('y', 'h', bounds.maxY, 78)
  if (units.some(unit => horizontal.get(unit.id)! + unit.w > bounds.maxX + 0.01
    || vertical.get(unit.id)! + (unit.height ?? unit.h) > bounds.maxY + 0.01)) return []
  return units.map(unit => ({
    elementId: unit.id, x: horizontal.get(unit.id)!, y: vertical.get(unit.id)!,
    ...(unit.height === undefined ? {} : { h: unit.height }),
  }))
}

export type RelationshipLabel = {
  id: string; route: RoutePoint[]; width: number; height: number
  preferred?: RoutePoint
  edgeId?: string
}
type Segment = { id: string; a: RoutePoint; b: RoutePoint }

function overlaps(a: RouteRect, b: RouteRect, pad: number) {
  return a.x < b.x + b.w + pad && a.x + a.w + pad > b.x
    && a.y < b.y + b.h + pad && a.y + a.h + pad > b.y
}

function segmentIntersectsRect(a: RoutePoint, b: RoutePoint, rect: RouteRect, pad = 0) {
  // Intersect the line segment with the rectangle, including user-drawn diagonal lines.
  let enter = 0
  let exit = 1
  for (const [start, delta, min, max] of [
    [a.x, b.x - a.x, rect.x - pad, rect.x + rect.w + pad],
    [a.y, b.y - a.y, rect.y - pad, rect.y + rect.h + pad],
  ]) {
    if (delta === 0) {
      if (start < min || start > max) return false
      continue
    }
    const low = (min - start) / delta
    const high = (max - start) / delta
    enter = Math.max(enter, Math.min(low, high))
    exit = Math.min(exit, Math.max(low, high))
    if (enter > exit) return false
  }
  return true
}

export function routeIntersectsRect(route: readonly RoutePoint[], rect: RouteRect) {
  return route.some((end, i) => i > 0 && segmentIntersectsRect(route[i - 1], end, rect))
}

/** Keep a distant label traceable to its relationship when there is no room next to the line. */
export function relationshipLabelLeader(route: RoutePoint[], rect: RouteRect) {
  if (route.length < 2) return undefined
  const middle = { x: rect.x + rect.w / 2, y: rect.y + rect.h / 2 }
  const index = nearestRouteSegment(route, middle)
  const a = route[index], b = route[index + 1]
  const dx = b.x - a.x, dy = b.y - a.y
  const length = dx * dx + dy * dy
  const fraction = length ? Math.max(0, Math.min(1, ((middle.x - a.x) * dx + (middle.y - a.y) * dy) / length)) : 0
  const from = { x: a.x + dx * fraction, y: a.y + dy * fraction }
  const to = { x: Math.max(rect.x, Math.min(rect.x + rect.w, from.x)),
    y: Math.max(rect.y, Math.min(rect.y + rect.h, from.y)) }
  return Math.hypot(to.x - from.x, to.y - from.y) > 12 ? { from, to } : undefined
}

export function placeRelationshipLabels(labels: RelationshipLabel[], nodes: RouteRect[], routes: Map<string, RoutePoint[]>) {
  const placed: RouteRect[] = []
  const positions = new Map<string, RoutePoint>()
  const segments = [...routes].flatMap(([id, route]) => route.slice(1).map((b, index) => ({ id, a: route[index], b })))
  for (const { id, route, width, height, preferred, edgeId = id } of labels) {
    const middle = preferred ?? routeMidpoint(route)
    let best = middle
    let lowest = Infinity
    let hasClearSpace = false
    const consider = (center: RoutePoint, offsetCost = 0) => {
      const rectangle = { x: center.x - width / 2, y: center.y - height / 2, w: width, h: height }
      let cost = offsetCost + Math.hypot(center.x - middle.x, center.y - middle.y) * 0.15
      if (nodes.some(node => overlaps(node, rectangle, 4)) || placed.some(other => overlaps(other, rectangle, 5))) return
      hasClearSpace = true
      const leader = relationshipLabelLeader(route, rectangle)
      if (leader && [...nodes, ...placed].some(node => segmentIntersectsRect(leader.from, leader.to, node))) cost += 600
      if (cost >= lowest) return
      for (const segment of segments) {
        if (segment.id !== edgeId && segmentIntersectsRect(segment.a, segment.b, rectangle, 2)) cost += 140
        if (cost >= lowest) return
      }
      lowest = cost
      best = center
    }
    consider(middle)
    if (lowest > 0) {
      for (let index = 1; index < route.length; index++) {
        const a = route[index - 1]
        const b = route[index]
        const horizontal = b.y === a.y
        const length = Math.hypot(b.x - a.x, b.y - a.y)
        const inset = Math.min(0.5, ((horizontal ? width : height) / 2 + 9) / Math.max(1, length))
        for (const ratio of new Set([0.5, 0.28, 0.72, inset, 1 - inset])) {
          const x = a.x + (b.x - a.x) * ratio
          const y = a.y + (b.y - a.y) * ratio
          if (horizontal) {
            consider({ x, y })
            for (const sign of [-1, 1]) consider({ x, y: y + sign * (height / 2 + 5) }, 14)
          } else {
            for (const sign of [-1, 1]) consider({ x: x + sign * (width / 2 + 5), y }, 8)
          }
        }
      }
    }
    if (!hasClearSpace) {
      // Long labels need space even when every segment passes through a narrow corridor.
      const obstacles = [...nodes, ...placed]
      const left = Math.min(...obstacles.map(o => o.x))
      const top = Math.min(...obstacles.map(o => o.y))
      const right = Math.max(...obstacles.map(o => o.x + o.w))
      const bottom = Math.max(...obstacles.map(o => o.y + o.h))
      consider({ x: left - width / 2 - 10, y: middle.y })
      consider({ x: right + width / 2 + 10, y: middle.y })
      consider({ x: middle.x, y: top - height / 2 - 10 })
      consider({ x: middle.x, y: bottom + height / 2 + 10 })
    }
    placed.push({ x: best.x - width / 2, y: best.y - height / 2, w: width, h: height })
    positions.set(id, best)
  }
  return positions
}
