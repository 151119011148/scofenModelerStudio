import { actorParts, matchesRouteAnchor, nearestRouteAnchor, orthogonalRoute, routeAnchored, routeAnchorPoint, simplifyRoute, type RouteAnchor, type RoutePoint, type RouteRect } from './notation'

type Side = RouteAnchor['side']
export type RoutingNode = { id: string; rect: RouteRect; avoid: boolean; footprint?: RouteRect; caption?: RouteRect }
export type DiagramEdge = {
  id: string; sourceId: string; targetId: string
  fixed?: RoutePoint[]; manual?: RoutePoint[]; cached?: RoutePoint[]
  branch?: RoutePoint[]
  sourceAnchor?: RouteAnchor; targetAnchor?: RouteAnchor
  straight?: boolean
  preferStraight?: boolean
  preferredAxis?: 'horizontal' | 'vertical'
}

export interface RoutingInput {
  nodes: RoutingNode[]
  edges: DiagramEdge[]
}

export interface RoutingReference extends RoutingInput {
  routes: Map<string, RoutePoint[]>
}
type Node = RoutingNode
type End = { node: Node; other: Node; side: Side; offset: number; edgeId: string; anchor?: RouteAnchor }
type Segment = { horizontal: boolean; axis: number; low: number; high: number }
type Diagonal = readonly [RoutePoint, RoutePoint]
type Candidate = { points: RoutePoint[]; hits: number; joins: number; spacing: number; crossings: number; score: number }

// Leave room for the arrowhead before an elbow, and for reading a line beside a shape.
export const ROUTE_SHAPE_CLEARANCE = 26
export const LANE_GAP = 22
const ANCHOR_GAP = 7
const noRoute: Candidate = { points: [], hits: Infinity, joins: Infinity, spacing: Infinity, crossings: Infinity, score: Infinity }
const SIDES: Side[] = ['top', 'right', 'left', 'bottom']

function segments(points: RoutePoint[]): Segment[] {
  return points.slice(1).flatMap((point, index) => {
    const previous = points[index]
    const horizontal = point.y === previous.y
    if (!horizontal && point.x !== previous.x) return []
    const a = horizontal ? point.x : point.y
    const b = horizontal ? previous.x : previous.y
    return a === b ? [] : [{ horizontal, axis: horizontal ? point.y : point.x, low: Math.min(a, b), high: Math.max(a, b) }]
  })
}

function entersBox(segment: Segment, { x, y, w, h }: RouteRect) {
  const { horizontal, axis, low, high } = segment
  const perpendicular = horizontal ? y : x
  const along = horizontal ? x : y
  return axis > perpendicular && axis < perpendicular + (horizontal ? h : w)
    && low < along + (horizontal ? w : h) && high > along
}

function followsBorder(segment: Segment, { x, y, w, h }: RouteRect) {
  const { horizontal, axis, low, high } = segment
  const border = horizontal ? y : x
  const depth = horizontal ? h : w
  const start = horizontal ? x : y
  const end = start + (horizontal ? w : h)
  return (Math.abs(axis - border) < 0.1 || Math.abs(axis - border - depth) < 0.1)
    && Math.min(high, end) - Math.max(low, start) > 0.1
}

function proximityCost({ horizontal, axis, low, high }: Segment, { x, y, w, h }: RouteRect) {
  const start = horizontal ? y : x
  const end = start + (horizontal ? h : w)
  const gap = Math.max(start - axis, axis - end)
  if (gap < 0 || gap >= ROUTE_SHAPE_CLEARANCE - 0.001) return 0
  const along = horizontal ? x : y
  const overlap = Math.min(high, along + (horizontal ? w : h)) - Math.max(low, along)
  if (overlap <= 0) return 0
  return (ROUTE_SHAPE_CLEARANCE - gap) * Math.min(overlap, 90) / 18
}

/** Distinguish a shared segment or apparent junction from a crossing through both lines. */
function contact(a: Segment, b: Segment): 0 | 1 | 2 {
  if (a.horizontal === b.horizontal) {
    const distance = Math.abs(a.axis - b.axis)
    const overlap = Math.min(a.high, b.high) - Math.max(a.low, b.low)
    return distance < 3 && (overlap > 0 || (distance === 0 && overlap === 0)) ? 2 : 0
  }
  if (b.axis < a.low || b.axis > a.high || a.axis < b.low || a.axis > b.high) return 0
  return b.axis === a.low || b.axis === a.high || a.axis === b.low || a.axis === b.high ? 2 : 1
}

function diagonalContact(leg: Segment, [a, b]: Diagonal): 0 | 1 | 2 {
  const [x, y] = leg.horizontal ? [a.y, b.y] : [a.x, b.x]
  const ratio = (leg.axis - x) / (y - x)
  if (ratio < 0 || ratio > 1) return 0
  const [start, end] = leg.horizontal ? [a.x, b.x] : [a.y, b.y]
  const along = start + ratio * (end - start)
  if (along < leg.low || along > leg.high) return 0
  return ratio === 0 || ratio === 1 || along === leg.low || along === leg.high ? 2 : 1
}

/** Check a direct connection against the open interior of a rectangle. */
function directEntersBox(a: RoutePoint, b: RoutePoint, box: RouteRect): boolean {
  let enter = 0
  let exit = 1
  for (const [start, end, min, max] of [
    [a.x, b.x, box.x, box.x + box.w], [a.y, b.y, box.y, box.y + box.h],
  ]) {
    const delta = end - start
    if (!delta) {
      if (start <= min || start >= max) return false
      continue
    }
    const first = (min - start) / delta
    const last = (max - start) / delta
    enter = Math.max(enter, Math.min(first, last))
    exit = Math.min(exit, Math.max(first, last))
  }
  return enter + 0.000001 < exit
}

function routeObstacles(source: Node, target: Node, obstacles: RouteRect[]) {
  const ends = [source.footprint ?? source.rect, target.footprint ?? target.rect]
  return [...new Set([...ends, ...[source, target].flatMap(node => node.caption ?? []), ...obstacles])]
}

/** 已保存的自动折线在图元移动后也要重新检查全程。 */
export function routeClearsObstacles(route: RoutePoint[], source: Node, target: Node, nodes: RoutingNode[]): boolean {
  return clearsBoxes(route, source, target, routeObstacles(source, target,
    obstaclesFor(nodes)))
}

function obstaclesFor(nodes: Node[]) {
  return nodes.filter(node => node.avoid).flatMap(node => [...(node.caption ? [node.caption] : []), node.footprint ?? node.rect])
}

function clearsBoxes(route: RoutePoint[], source: Node, target: Node, boxes: RouteRect[]): boolean {
  const legs = segments(route)
  return legs.length > 0 && route.every((point, i) => i === 0 || point.x === route[i - 1].x || point.y === route[i - 1].y)
    && routeAnchored(route, source.rect, target.rect)
    && legs.every((leg) => boxes.every((box) => !entersBox(leg, box)))
}

function lead({ node: { rect }, side, offset }: End, distance: number): [RoutePoint, RoutePoint] {
  const { x, y, w, h } = rect
  switch (side) {
    case 'left': return [{ x, y: y + offset }, { x: x - distance, y: y + offset }]
    case 'right': return [{ x: x + w, y: y + offset }, { x: x + w + distance, y: y + offset }]
    case 'top': return [{ x: x + offset, y }, { x: x + offset, y: y - distance }]
    case 'bottom': return [{ x: x + offset, y: y + h }, { x: x + offset, y: y + h + distance }]
  }
}

function bendLead(end: End, boxes: RouteRect[]) {
  const [anchor] = lead(end, 0)
  const across = end.side === 'left' || end.side === 'right'
  const along = across ? anchor.y : anchor.x
  const origin = across ? anchor.x : anchor.y
  const forward = end.side === 'right' || end.side === 'bottom'
  // Use the center of a narrow passage if the perpendicular lead faces another shape.
  let distance = ROUTE_SHAPE_CLEARANCE
  for (const { x, y, w, h } of boxes) {
    const start = across ? y : x
    const span = across ? h : w
    if (along <= start || along >= start + span) continue
    const edge = across ? x : y
    const gap = forward ? edge - origin : origin - edge - (across ? w : h)
    if (gap >= 0) distance = Math.min(distance, Math.max(0.5, gap / 2))
  }
  return lead(end, distance)
}

function sideSpan({ w, h }: RouteRect, side: Side) {
  return side === 'left' || side === 'right' ? h : w
}

/** Evenly distribute endpoints about the side's midpoint, in peer order. */
export function sideAnchorOffset(span: number, count: number, index: number) {
  const step = Math.min(LANE_GAP, span * 0.78 / Math.max(1, count - 1))
  return span / 2 + (index - (count - 1) / 2) * step
}

function sideExposed({ rect, footprint }: RoutingNode, side: Side): boolean {
  return !footprint || (side !== 'top' && side !== 'bottom')
    || (side === 'top' ? rect.y <= footprint.y + 0.1 : rect.y + rect.h >= footprint.y + footprint.h - 0.1)
}

function anchorSpacing(point: RoutePoint, taken: RoutePoint[]) {
  const distance = Math.min(ANCHOR_GAP, ...taken.map((other) => Math.hypot(other.x - point.x, other.y - point.y)))
  return distance >= ANCHOR_GAP - 0.001 ? ANCHOR_GAP : distance
}

function placeOnSide(end: End, side: Side, taken: RoutePoint[], shift = 0) {
  const rect = end.node.rect
  const span = sideSpan(rect, side)
  if (end.anchor) {
    return { end: { ...end, side: end.anchor.side, offset: end.anchor.ratio * sideSpan(rect, end.anchor.side) },
      gap: anchorSpacing(routeAnchorPoint(end.anchor, rect), taken) }
  }
  const inset = Math.min(7, span * 0.11)
  const limit = (offset: number) => Math.max(inset, Math.min(span - inset, offset))
  const preferred = limit((side === end.side ? end.offset : span / 2) + shift)
  const placed = { ...end, side, offset: preferred }
  const spacing = (offset: number) => anchorSpacing(lead({ ...placed, offset }, 0)[0], taken)
  let gap = spacing(preferred)
  if (gap === ANCHOR_GAP) return { end: placed, gap }
  const vertical = side === 'left' || side === 'right'
  const border = lead(placed, 0)[0]
  const neighbors = taken.filter((point) => Math.abs(vertical ? point.x - border.x : point.y - border.y) < ANCHOR_GAP)
    .map((point) => vertical ? point.y - rect.y : point.x - rect.x)
    .sort((a, b) => a - b)
  const offsets = [inset, span - inset, ...neighbors.flatMap((offset, i) =>
    [offset - ANCHOR_GAP, offset + ANCHOR_GAP, (offset + (neighbors[i + 1] ?? span - inset)) / 2])]
  for (const offset of new Set(offsets.map(limit))) {
    const free = spacing(offset)
    if (free > gap || (free === gap && Math.abs(offset - preferred) < Math.abs(placed.offset - preferred))) {
      gap = free
      placed.offset = offset
    }
  }
  return { end: placed, gap }
}

/** Try other open attachment sides before replacing a straight relationship with an elbow. */
function automaticStraightPath(from: End, to: End, boxes: RouteRect[], sourceAnchors: RoutePoint[], targetAnchors: RoutePoint[],
  axis?: DiagramEdge['preferredAxis']) {
  const points = (end: End, taken: RoutePoint[]) => {
    if (end.anchor) return []
    return SIDES.flatMap(side => {
      if (!sideExposed(end.node, side)) return []
      const shift = sideSpan(end.node.rect, side) * 0.25
      return [0, -shift, shift].map(offset => lead(placeOnSide(end, side, taken, offset).end, 0)[0])
    })
  }
  const clear = (a: RoutePoint, b: RoutePoint) => (a.x !== b.x || a.y !== b.y)
    && boxes.every(box => !directEntersBox(a, b, box))
  // A row of use cases should fan out from the actor's chest. Independent
  // anchor shifts can make adjacent rays cross just outside the actor.
  if (axis && !from.anchor && !to.anchor && !!from.node.caption !== !!to.node.caption) {
    const [actor, peer] = from.node.caption ? [from.node.rect, to.node.rect] : [to.node.rect, from.node.rect]
    const x = actor.x + actor.w / 2
    const y = actorParts(actor).segments[1][0].y
    const aim = axis === 'vertical'
      ? { x: peer.x + peer.w / 2, y: peer.y > y ? peer.y : peer.y + peer.h }
      : { x: peer.x > x ? peer.x : peer.x + peer.w, y: peer.y + peer.h / 2 }
    const dx = aim.x - x, dy = aim.y - y
    const sideX = dx > 0 ? actor.x + actor.w : actor.x
    const sideY = dy > 0 ? actor.y + actor.h : actor.y
    const tx = dx ? (sideX - x) / dx : Infinity
    const ty = dy ? (sideY - y) / dy : Infinity
    const hit = tx < ty ? { x: sideX, y: y + tx * dy } : { x: x + ty * dx, y: sideY }
    if (Math.min(tx, ty) < 1 && clear(hit, aim)) return from.node.caption ? [hit, aim] : [aim, hit]
  }
  const start = sideExposed(from.node, from.side) ? lead(placeOnSide(from, from.side, sourceAnchors).end, 0)[0] : null
  const end = sideExposed(to.node, to.side) ? lead(placeOnSide(to, to.side, targetAnchors).end, 0)[0] : null
  if (start && end && clear(start, end)) return [start, end]
  const starts = [...(start ? [start] : []), ...points(from, sourceAnchors)]
  const ends = [...(end ? [end] : []), ...points(to, targetAnchors)]
  let path: RoutePoint[] | undefined
  let shortest = Infinity
  for (const a of starts) for (const b of ends) {
    const length = Math.hypot(b.x - a.x, b.y - a.y)
    if (length >= shortest || !clear(a, b)) continue
    shortest = length
    path = [a, b]
  }
  return path
}

function better(a: Candidate, b: Candidate) {
  return (a.hits - b.hits || a.joins - b.joins || a.crossings - b.crossings || a.spacing - b.spacing || a.score - b.score) < 0
}

function routeBetween(from: End, to: End, boxes: RouteRect[], occupied: Segment[], diagonals: Diagonal[], laneLimit: number, elbowLimit: number,
  spacing: number, sideCost: number, alignBranches = false): Candidate {
  if (!sideExposed(from.node, from.side) || !sideExposed(to.node, to.side)) {
    return noRoute
  }
  const [start, a] = bendLead(from, boxes)
  const [end, b] = bendLead(to, boxes)
  const clearsLead = (anchor: RoutePoint, outside: RoutePoint, next: RoutePoint) => {
    const axis = outside.x === anchor.x ? 'y' : 'x'
    const cross = axis === 'x' ? 'y' : 'x'
    return next[cross] === anchor[cross] && (next[axis] - outside[axis]) * Math.sign(outside[axis] - anchor[axis]) >= -0.001
  }
  let best = noRoute
  const endpointBoxes = new Set([from.node.footprint ?? from.node.rect, to.node.footprint ?? to.node.rect])
  const verticalPair = (from.side === 'bottom' && to.side === 'top') || (from.side === 'top' && to.side === 'bottom')
  const horizontalPair = (from.side === 'right' && to.side === 'left') || (from.side === 'left' && to.side === 'right')
  const midX = (a.x + b.x) / 2
  const midY = (a.y + b.y) / 2
  const test = (middle: RoutePoint[]) => {
    const route = simplifyRoute([start, a, ...middle, b, end], 0)
    if (route.length < 2 || !clearsLead(start, a, route[1]) || !clearsLead(end, b, route[route.length - 2])) return
    const legs = segments(route)
    const candidate = { points: route, hits: 0, joins: 0, spacing, crossings: 0, score: (legs.length - 1) * 11 + sideCost }
    for (const leg of legs) {
      candidate.score += leg.high - leg.low
      if (alignBranches && verticalPair && leg.horizontal) candidate.score += Math.abs(leg.axis - midY) * 0.12
      if (alignBranches && horizontalPair && !leg.horizontal) candidate.score += Math.abs(leg.axis - midX) * 0.12
      for (const box of boxes) {
        if (entersBox(leg, box)) candidate.hits += endpointBoxes.has(box) ? 2 : 1
        else if (followsBorder(leg, box)) candidate.joins += 1
        else candidate.score += proximityCost(leg, box)
      }
      for (const used of occupied) {
        const interaction = contact(leg, used)
        if (interaction === 2) candidate.joins += 1
        else if (interaction === 1) candidate.crossings += 1
        else if (leg.horizontal === used.horizontal) {
          const gap = Math.abs(leg.axis - used.axis)
          const overlap = Math.min(leg.high, used.high) - Math.max(leg.low, used.low)
          if (gap < LANE_GAP && overlap > 10) candidate.score += (LANE_GAP - gap) * Math.min(overlap, 180) / 40
        }
      }
      for (const diagonal of diagonals) {
        const interaction = diagonalContact(leg, diagonal)
        if (interaction === 2) candidate.joins += 1
        else if (interaction === 1) candidate.crossings += 1
      }
      if (!better(candidate, best)) return
    }
    best = candidate
  }
  test([{ x: a.x, y: b.y }])
  test([{ x: b.x, y: a.y }])
  if (best.hits === 0 && best.joins === 0 && best.crossings === 0 && best.score <= Math.abs(start.x - end.x) + Math.abs(start.y - end.y) + 11 + sideCost) return best

  const clearance = ROUTE_SHAPE_CLEARANCE
  const xLanes = new Set([a.x, b.x, midX, Math.min(a.x, b.x) - clearance, Math.max(a.x, b.x) + clearance])
  const yLanes = new Set([a.y, b.y, midY, Math.min(a.y, b.y) - clearance, Math.max(a.y, b.y) + clearance])
  for (const rect of boxes) {
    xLanes.add(rect.x - clearance)
    xLanes.add(rect.x + rect.w + clearance)
    yLanes.add(rect.y - clearance)
    yLanes.add(rect.y + rect.h + clearance)
  }
  for (const leg of occupied) {
    const lanes = leg.horizontal ? yLanes : xLanes
    lanes.add(leg.axis - LANE_GAP)
    lanes.add(leg.axis + LANE_GAP)
  }
  const nearest = (values: Set<number>, center: number) => [...values]
    .sort((a, b) => Math.abs(a - center) - Math.abs(b - center) || a - b).slice(0, laneLimit)
  const tryLanes = (xs: number[], ys: number[]) => {
    for (const x of xs) test([{ x, y: a.y }, { x, y: b.y }])
    for (const y of ys) test([{ x: a.x, y }, { x: b.x, y }])
    if (best.hits > 0 || best.joins > 0) {
      for (const x of xs.slice(0, elbowLimit)) for (const y of ys.slice(0, elbowLimit)) {
        test([{ x, y: a.y }, { x, y }, { x: b.x, y }])
        test([{ x: a.x, y }, { x, y }, { x, y: b.y }])
      }
    }
  }
  tryLanes([...new Set([...nearest(xLanes, midX), Math.min(...xLanes), Math.max(...xLanes)])],
    [...new Set([...nearest(yLanes, midY), Math.min(...yLanes), Math.max(...yLanes)])])
  if (best.hits > 0) {
    // Narrow channels can disappear once both borders reserve their full clearance.
    const gaps = (axis: 'x' | 'y', span: 'w' | 'h', center: number) => {
      const borders = [...new Set(boxes.flatMap(box => [box[axis], box[axis] + box[span]]))].sort((a, b) => a - b)
      return nearest(new Set(borders.slice(1).flatMap((end, index) => {
        const start = borders[index]
        return end - start < 2 * clearance ? [(start + end) / 2] : []
      })), center)
    }
    tryLanes([...gaps('x', 'w', midX), ...nearest(xLanes, midX)], [...gaps('y', 'h', midY), ...nearest(yLanes, midY)])
  }
  return best
}

function equalRect(a?: RouteRect, b?: RouteRect): boolean {
  return a === b || (a !== undefined && b !== undefined && a.x === b.x && a.y === b.y && a.w === b.w && a.h === b.h)
}

function equalAnchor(a?: RouteAnchor, b?: RouteAnchor): boolean {
  return a === b || (a !== undefined && b !== undefined && a.side === b.side && a.ratio === b.ratio)
}

function equalPath(a?: RoutePoint[], b?: RoutePoint[]): boolean {
  return a === b || (a !== undefined && b !== undefined && a.length === b.length &&
    a.every((point, i) => point.x === b[i].x && point.y === b[i].y))
}

export function automaticRoutingInput({ nodes, edges }: RoutingInput): RoutingInput {
  // Each relationship keeps its place in automatic routing, even after its displayed path is edited.
  return { nodes, edges: edges.map(({ id, sourceId, targetId, cached, branch, straight, preferStraight, preferredAxis }) =>
    ({ id, sourceId, targetId, cached, branch, straight, preferStraight, preferredAxis })) }
}

function pinnedManualRoute(edge: DiagramEdge, source: Node, target: Node, footprints: RouteRect[]): RoutePoint[] | undefined {
  const { manual, straight, sourceAnchor, targetAnchor } = edge
  const diagonal = edge.preferStraight && manual?.length === 2 && routeAnchored(manual, source.rect, target.rect)
    && footprints.every(box => !directEntersBox(manual[0], manual[1], box))
  return manual && (!straight || source === target) && (diagonal || clearsBoxes(manual, source, target, footprints))
    && (!sourceAnchor || matchesRouteAnchor(manual[0], source.rect, sourceAnchor))
    && (!targetAnchor || matchesRouteAnchor(manual[manual.length - 1], target.rect, targetAnchor)) ? manual : undefined
}

/** Display saved edits over the automatic layout without moving any other relationship. */
export function applyManualRoutes({ nodes, edges }: RoutingInput, automatic: Map<string, RoutePoint[]>): Map<string, RoutePoint[]> {
  const edited = edges.filter(edge => edge.manual || edge.fixed || edge.sourceAnchor || edge.targetAnchor)
  if (!edited.length) return automatic

  const routes = new Map(automatic)
  const byId = new Map(nodes.map(node => [node.id, node]))
  const footprints = nodes.flatMap(node => node.footprint ? [node.footprint] : [])
  for (const edge of edited) {
    const source = byId.get(edge.sourceId)
    const target = byId.get(edge.targetId)
    if (!source || !target) continue
    let route = edge.fixed ?? pinnedManualRoute(edge, source, target, footprints)
    if (!route) {
      // A resize or an older saved path can require reattaching this edge. Use the same automatic
      // paths as reservations for every edit so that reattaching one edge cannot move another.
      const reserved = edges.flatMap(peer => {
        if (peer.id === edge.id) return [edge]
        const fixed = automatic.get(peer.id)
        return fixed ? [{ id: peer.id, sourceId: peer.sourceId, targetId: peer.targetId, fixed }] : []
      })
      route = routeDiagramEdges(nodes, reserved).get(edge.id)
    }
    if (route) routes.set(edge.id, route)
  }
  return routes
}

/** Use the saved routes as a stable background during pointer gestures or a background route calculation. */
export function previewDiagramRoutes(input: RoutingInput, reference?: RoutingReference): Map<string, RoutePoint[]> {
  const nodes = new Map(input.nodes.map(node => [node.id, node]))
  const beforeNodes = new Map(reference?.nodes.map(node => [node.id, node]))
  const beforeEdges = new Map(reference?.edges.map(edge => [edge.id, edge]))
  const obstacles = obstaclesFor(input.nodes)
  const changed = new Set(input.nodes.filter(node => {
    const before = beforeNodes.get(node.id)
    return !equalRect(node.rect, before?.rect) || !equalRect(node.footprint, before?.footprint) || !equalRect(node.caption, before?.caption)
  }).map(node => node.id))
  const routes = new Map<string, RoutePoint[]>()
  for (const edge of input.edges) {
    const source = nodes.get(edge.sourceId)
    const target = nodes.get(edge.targetId)
    if (!source || !target) continue
    if (edge.fixed) {
      routes.set(edge.id, edge.fixed)
      continue
    }
    const previous = reference?.routes.get(edge.id)
    const before = beforeEdges.get(edge.id)
    const sameEdge = edge === before || (before && edge.sourceId === before.sourceId && edge.targetId === before.targetId &&
      edge.straight === before.straight && edge.preferStraight === before.preferStraight &&
      edge.preferredAxis === before.preferredAxis && equalAnchor(edge.sourceAnchor, before.sourceAnchor) &&
      equalAnchor(edge.targetAnchor, before.targetAnchor) && equalPath(edge.manual, before.manual) &&
      equalPath(edge.branch, before.branch) && equalPath(edge.cached, before.cached) && equalPath(edge.fixed, before.fixed))
    if (previous && sameEdge && !changed.has(source.id) && !changed.has(target.id)) {
      routes.set(edge.id, previous)
      continue
    }

    const straight = edge.straight && source !== target
    const boxes = routeObstacles(source, target, [])
    const manual = edge.manual
    if (manual && pinnedManualRoute(edge, source, target, boxes)) {
      routes.set(edge.id, manual)
      continue
    }
    const baseline = orthogonalRoute(source.rect, target.rect)
    const makeEnd = (node: Node, other: Node, endIndex: number, hint: RouteAnchor | undefined, selfSide: Side): End => {
      const beforeNode = beforeNodes.get(node.id)
      const old = previous?.at(endIndex)
      const anchor = hint ?? (old && beforeNode
        ? nearestRouteAnchor(old, beforeNode.rect, beforeNode.footprint)
        : node === other ? { side: selfSide, ratio: 0.5 }
          : nearestRouteAnchor(baseline.at(endIndex)!, node.rect, node.footprint))
      const exposed = sideExposed(node, anchor.side) ? anchor
        : nearestRouteAnchor(routeAnchorPoint(anchor, node.rect), node.rect, node.footprint)
      return { node, other, side: exposed.side, offset: exposed.ratio * sideSpan(node.rect, exposed.side), edgeId: edge.id }
    }
    const from = makeEnd(source, target, 0, edge.sourceAnchor, 'right')
    const to = makeEnd(target, source, -1, edge.targetAnchor, 'top')
    const a = lead(from, 0)[0], b = lead(to, 0)[0]
    if (straight) {
      routes.set(edge.id, [a, b])
      continue
    }
    if (edge.preferStraight && source !== target && !manual) {
      const path = automaticStraightPath(from, to, routeObstacles(source, target, obstacles), [], [], edge.preferredAxis)
      if (path) {
        routes.set(edge.id, path)
        continue
      }
    }
    const candidate = routeBetween(from, to, boxes, [], [], 3, 0, 0, 0, edge.preferStraight || edge.preferredAxis !== undefined)
    const fallback = simplifyRoute([a, { x: a.x, y: b.y }, b], 0)
    routes.set(edge.id, candidate.points.length ? candidate.points : fallback.length >= 2 ? fallback : baseline)
  }
  return routes
}

/** 自动连线共享端点分配与已占用折线。固定走线也参与避让。 */
export function routeDiagramEdges(nodes: Node[], edges: DiagramEdge[], preview = false): Map<string, RoutePoint[]> {
  const byId = new Map(nodes.map((node) => [node.id, node]))
  const groups = new Map<string, End[]>()
  const routes = new Map<string, RoutePoint[]>()
  const occupied: Segment[] = []
  const diagonals: Diagonal[] = []
  const anchors = new Map<string, RoutePoint[]>()
  const pending: { id: string; from: End; to: End; cached?: RoutePoint[]; branch?: RoutePoint[]; straight: boolean; preferStraight: boolean; preferredAxis?: DiagramEdge['preferredAxis'] }[] = []
  const obstacles = [...new Set(obstaclesFor(nodes))]
  const footprints = [...new Set(nodes.flatMap((node) => node.footprint ? [node.footprint] : []))]
  function record(id: string, source: Node, target: Node, route: RoutePoint[]) {
    routes.set(id, route)
    occupied.push(...segments(route))
    if (route.length === 2 && route[0].x !== route[1].x && route[0].y !== route[1].y) {
      diagonals.push([route[0], route[1]])
    }
    for (const [node, point] of [[source, route[0]], [target, route[route.length - 1]]] as const) {
      const taken = anchors.get(node.id) ?? []
      taken.push(point)
      anchors.set(node.id, taken)
    }
  }
  function addEnd(node: Node, other: Node, side: Side, edgeId: string, anchor?: RouteAnchor): End {
    const end = { node, other, side: anchor?.side ?? side, edgeId, offset: 0, anchor }
    if (anchor) return end
    const key = `${node.id}:${side}`
    const ends = groups.get(key) ?? []
    ends.push(end)
    groups.set(key, ends)
    return end
  }
  for (const edge of edges) {
    const { id, sourceId, targetId, fixed, manual, cached, sourceAnchor, targetAnchor, straight, preferredAxis } = edge
    const source = byId.get(sourceId)
    const target = byId.get(targetId)
    if (!source || !target) continue
    // 保留可用的手调路径，旧手调线压到 BDD 字段时用自动路径显示。
    const direct = Boolean(straight && source !== target)
    const pinned = fixed ?? pinnedManualRoute(edge, source, target, footprints)
    if (pinned) {
      record(id, source, target, pinned)
      continue
    }
    const baseline = orthogonalRoute(source.rect, target.rect)
    const side = (point: RoutePoint, box: RouteRect): Side => point.x === box.x ? 'left'
      : point.x === box.x + box.w ? 'right' : point.y === box.y ? 'top' : 'bottom'
    const originalEnds = direct && manual && routeAnchored(manual, source.rect, target.rect) ? manual : null
    const startAnchor = sourceAnchor ?? (originalEnds ? nearestRouteAnchor(originalEnds[0], source.rect, source.footprint) : undefined)
    const endAnchor = targetAnchor ?? (originalEnds
      ? nearestRouteAnchor(originalEnds[originalEnds.length - 1], target.rect, target.footprint) : undefined)
    const preferStraight = Boolean(edge.preferStraight && source !== target && !manual)
    const down = source.rect.y + source.rect.h <= target.rect.y
    const useVertical = preferredAxis === 'vertical' && (down || target.rect.y + target.rect.h <= source.rect.y)
    const right = source.rect.x + source.rect.w <= target.rect.x
    const useHorizontal = (preferStraight || preferredAxis === 'horizontal') && (right || target.rect.x + target.rect.w <= source.rect.x)
    const sourceSide = source === target ? 'right'
      : useVertical ? (down ? 'bottom' : 'top') : useHorizontal ? (right ? 'right' : 'left') : side(baseline[0], source.rect)
    const targetSide = source === target ? 'top'
      : useVertical ? (down ? 'top' : 'bottom') : useHorizontal ? (right ? 'left' : 'right') : side(baseline.at(-1)!, target.rect)
    const from = addEnd(source, target, sourceSide, id, startAnchor)
    const to = addEnd(target, source, targetSide, id, endAnchor)
    pending.push({ id, from, to, cached, branch: edge.branch, straight: direct, preferStraight, preferredAxis })
  }
  for (const ends of groups.values()) {
    const { node: { rect }, side } = ends[0]
    const vertical = side === 'left' || side === 'right'
    const peerCenter = ({ other }: End) => vertical ? other.rect.y + other.rect.h / 2 : other.rect.x + other.rect.w / 2
    const span = sideSpan(rect, side)
    ends.sort((a, b) => peerCenter(a) - peerCenter(b) || a.edgeId.localeCompare(b.edgeId))
      .forEach((end, i) => { end.offset = sideAnchorOffset(span, ends.length, i) })
  }
  // 拖动时先快速预览，松手后按最终坐标做完整避让。大图限制多拐点搜索的候选数。
  const laneLimit = preview ? 4 : pending.length > 160 ? 8 : 12
  const elbowLimit = preview ? 0 : pending.length > 160 ? 4 : laneLimit
  // Reserve straight edges first so the orthogonal router can avoid their actual diagonals.
  const routingPriority = (edge: typeof pending[number]) => edge.straight ? 2 : edge.preferStraight ? 1 : 0
  pending.sort((a, b) => routingPriority(b) - routingPriority(a))
  for (const { id, from, to, cached, branch, straight, preferStraight, preferredAxis } of pending) {
    const alignBranches = preferredAxis !== undefined
    const s = from.node.rect
    const t = to.node.rect
    const boxes = routeObstacles(from.node, to.node, obstacles)
    const sourceAnchors = anchors.get(from.node.id) ?? []
    const targetAnchors = anchors.get(to.node.id) ?? []
    if (straight) {
      const exposedSide = ({ node, side, other }: End): Side => {
        if (sideExposed(node, side)) return side
        const { rect } = node
        return other.rect.x + other.rect.w / 2 < rect.x + rect.w / 2 ? 'left' : 'right'
      }
      const a = lead(placeOnSide(from, exposedSide(from), sourceAnchors).end, 0)[0]
      const b = lead(placeOnSide(to, exposedSide(to), targetAnchors).end, 0)[0]
      record(id, from.node, to.node, [a, b])
      continue
    }
    if (preferStraight) {
      const path = automaticStraightPath(from, to, boxes, sourceAnchors, targetAnchors, preferredAxis)
      if (path) {
        record(id, from.node, to.node, path)
        continue
      }
    }
    const usable = (path: RoutePoint[]) => !from.anchor && !to.anchor && clearsBoxes(path, from.node, to.node, boxes)
      && anchorSpacing(path[0], sourceAnchors) === ANCHOR_GAP
      && anchorSpacing(path[path.length - 1], targetAnchors) === ANCHOR_GAP
      && segments(path).every(leg => boxes.every(box => proximityCost(leg, box) === 0)
        && occupied.every(used => !contact(leg, used)) && diagonals.every(diagonal => !diagonalContact(leg, diagonal)))
    // A clear sibling branch takes precedence over a stale ELK detour. Manual routes were reserved above.
    const preferred = branch && usable(branch) ? branch : cached && usable(cached) ? cached : undefined
    if (preferred) {
      record(id, from.node, to.node, preferred)
      continue
    }
    const candidate = (sourceSide: Side, targetSide: Side, searchDepth: number, sourceShift = 0, targetShift = 0) => {
      const source = placeOnSide(from, sourceSide, sourceAnchors, sourceShift)
      const target = placeOnSide(to, targetSide, targetAnchors, targetShift)
      const sideCost = (Number(sourceSide !== from.side) + Number(targetSide !== to.side)) * 25
      const route = (a: typeof source, b: typeof target) => routeBetween(a.end, b.end, boxes, occupied, diagonals,
        laneLimit, searchDepth, 2 * ANCHOR_GAP - a.gap - b.gap, sideCost, preferStraight || alignBranches)
      let best = route(source, target)
      const facing = (sourceSide === 'bottom' && targetSide === 'top' && s.y + s.h < t.y)
        || (sourceSide === 'top' && targetSide === 'bottom' && t.y + t.h < s.y)
        || (sourceSide === 'right' && targetSide === 'left' && s.x + s.w < t.x)
        || (sourceSide === 'left' && targetSide === 'right' && t.x + t.w < s.x)
      if ((!preferStraight && !alignBranches) || !facing || sourceShift || targetShift || best.points.length === 2) return best
      const axis = sourceSide === 'top' || sourceSide === 'bottom' ? 'x' : 'y'
      const difference = t[axis] + target.end.offset - s[axis] - source.end.offset
      if (!difference) return best
      if (!from.anchor) {
        const aligned = placeOnSide(from, sourceSide, sourceAnchors, source.end.offset - (sourceSide === from.side ? from.offset : sideSpan(s, sourceSide) / 2) + difference)
        const next = route(aligned, target)
        if (next.points.length === 2 && better(next, best)) best = next
      }
      if (!to.anchor) {
        const aligned = placeOnSide(to, targetSide, targetAnchors, target.end.offset - (targetSide === to.side ? to.offset : sideSpan(t, targetSide) / 2) - difference)
        const next = route(source, aligned)
        if (next.points.length === 2 && better(next, best)) best = next
      }
      return best
    }
    let best = candidate(from.side, to.side, elbowLimit)
    const needsAlternative = () => best.hits || best.joins || best.spacing || best.crossings
    const direct = lead(placeOnSide(from, from.side, sourceAnchors).end, 0)[0]
    const destination = lead(placeOnSide(to, to.side, targetAnchors).end, 0)[0]
    const longDetour = () => best.score > Math.abs(direct.x - destination.x) + Math.abs(direct.y - destination.y) + 130
    if (best.hits || (!preview && (needsAlternative() || longDetour()))) {
      const allowed = (end: End) => end.anchor ? [end.side] : [end.side, ...SIDES.filter(side => side !== end.side)]
      const alternatives = allowed(from).flatMap(sourceSide => allowed(to).map(targetSide => ({ sourceSide, targetSide })))
      alternatives.sort((a, b) =>
        Number(a.sourceSide !== from.side) + Number(a.targetSide !== to.side)
        - Number(b.sourceSide !== from.side) - Number(b.targetSide !== to.side))
      for (const { sourceSide, targetSide } of alternatives.slice(1)) {
        if (from.node === to.node && sourceSide === targetSide && !from.anchor && !to.anchor) continue
        const next = candidate(sourceSide, targetSide, Math.min(elbowLimit, 4))
        if (better(next, best)) best = next
        if (!needsAlternative() && !longDetour()) break
      }
      if (!preview && needsAlternative()) {
        const space = (end: End) => Math.max(8, sideSpan(end.node.rect, end.side) * 0.24)
        for (const [sourceShift, targetShift] of [[-space(from), 0], [space(from), 0], [0, -space(to)], [0, space(to)]]) {
          if ((sourceShift && from.anchor) || (targetShift && to.anchor)) continue
          const next = candidate(from.side, to.side, 4, sourceShift, targetShift)
          if (better(next, best)) best = next
          if (!needsAlternative()) break
        }
      }
    }
    if (!best.points.length && (from.anchor || to.anchor)) {
      // A narrow gap can be shorter than a standard lead. Keep the selected boundary points.
      const a = placeOnSide(from, from.side, sourceAnchors).end
      const b = placeOnSide(to, to.side, targetAnchors).end
      const start = lead(a, 0)[0]
      const end = lead(b, 0)[0]
      const translated = simplifyRoute([start, { x: start.x, y: end.y }, end], 0)
      if (translated.length > 1) {
        record(id, from.node, to.node, translated)
        continue
      }
    }
    const route = best.points.length ? best.points : orthogonalRoute(s, t)
    record(id, from.node, to.node, route)
  }
  return routes
}
