import { matchesRouteAnchor, nearestRouteAnchor, orthogonalRoute, routeAnchored, routeAnchorPoint, simplifyRoute, type RouteAnchor, type RoutePoint, type RouteRect } from './notation'

type Side = RouteAnchor['side']
export type RoutingNode = { id: string; rect: RouteRect; avoid: boolean; footprint?: RouteRect }
export type DiagramEdge = {
  id: string; sourceId: string; targetId: string
  fixed?: RoutePoint[]; manual?: RoutePoint[]; cached?: RoutePoint[]
  sourceAnchor?: RouteAnchor; targetAnchor?: RouteAnchor
  straight?: boolean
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

const CLEARANCE = 10
const LANE_GAP = 22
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

function entersBox(segment: Segment, { x, y, w, h }: RouteRect, padding = 0) {
  const { horizontal, axis, low, high } = segment
  const perpendicular = horizontal ? y : x
  const along = horizontal ? x : y
  return axis > perpendicular - padding && axis < perpendicular + (horizontal ? h : w) + padding
    && low < along + (horizontal ? w : h) + padding && high > along - padding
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

function routeObstacles(source: Node, target: Node, obstacles: RouteRect[]) {
  const ends = [source.footprint ?? source.rect, target.footprint ?? target.rect]
  return [...new Set([...ends, ...obstacles])]
}

/** 已保存的自动折线在图元移动后也要重新检查全程。 */
export function routeClearsObstacles(route: RoutePoint[], source: Node, target: Node, nodes: RoutingNode[]): boolean {
  return clearsBoxes(route, source, target, routeObstacles(source, target,
    nodes.filter((node) => node.avoid).map((node) => node.footprint ?? node.rect)))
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

function sideSpan({ w, h }: RouteRect, side: Side) {
  return side === 'left' || side === 'right' ? h : w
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

function better(a: Candidate, b: Candidate) {
  return (a.hits - b.hits || a.joins - b.joins || a.crossings - b.crossings || a.spacing - b.spacing || a.score - b.score) < 0
}

function routeBetween(from: End, to: End, boxes: RouteRect[], occupied: Segment[], diagonals: Diagonal[], laneLimit: number, elbowLimit: number,
  spacing: number, sideCost: number): Candidate {
  const distance = from.node === to.node ? CLEARANCE * 2 : CLEARANCE
  const [start, a] = lead(from, distance)
  const [end, b] = lead(to, distance)
  if (!sideExposed(from.node, from.side) || !sideExposed(to.node, to.side)) {
    return noRoute
  }
  const headsOut = (anchor: RoutePoint, outside: RoutePoint, next: RoutePoint) => outside.x !== anchor.x
    ? next.y === anchor.y && (next.x - anchor.x) * (outside.x - anchor.x) > 0
    : next.x === anchor.x && (next.y - anchor.y) * (outside.y - anchor.y) > 0
  let best = noRoute
  const endpointBoxes = new Set([from.node.footprint ?? from.node.rect, to.node.footprint ?? to.node.rect])
  const test = (middle: RoutePoint[]) => {
    const route = simplifyRoute([start, a, ...middle, b, end], 0)
    if (route.length < 2 || !headsOut(start, a, route[1]) || !headsOut(end, b, route[route.length - 2])) return
    const legs = segments(route)
    const candidate = { points: route, hits: 0, joins: 0, spacing, crossings: 0, score: (legs.length - 1) * 11 + sideCost }
    for (const leg of legs) {
      candidate.score += leg.high - leg.low
      for (const box of boxes) {
        if (entersBox(leg, box)) candidate.hits += endpointBoxes.has(box) ? 2 : 1
        else if (followsBorder(leg, box)) candidate.joins += 1
        else if (!endpointBoxes.has(box) && entersBox(leg, box, 4)) candidate.score += 45
      }
      for (const used of occupied) {
        const interaction = contact(leg, used)
        if (interaction === 2) candidate.joins += 1
        else if (interaction === 1) candidate.crossings += 1
        else if (leg.horizontal === used.horizontal) {
          const gap = Math.abs(leg.axis - used.axis)
          const overlap = Math.min(leg.high, used.high) - Math.max(leg.low, used.low)
          if (gap < LANE_GAP && overlap > CLEARANCE) candidate.score += (LANE_GAP - gap) * Math.min(overlap, 180) / 40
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

  const midX = (a.x + b.x) / 2
  const midY = (a.y + b.y) / 2
  const xLanes = new Set([a.x, b.x, midX, Math.min(a.x, b.x) - CLEARANCE, Math.max(a.x, b.x) + CLEARANCE])
  const yLanes = new Set([a.y, b.y, midY, Math.min(a.y, b.y) - CLEARANCE, Math.max(a.y, b.y) + CLEARANCE])
  for (const rect of boxes) {
    xLanes.add(rect.x - CLEARANCE)
    xLanes.add(rect.x + rect.w + CLEARANCE)
    yLanes.add(rect.y - CLEARANCE)
    yLanes.add(rect.y + rect.h + CLEARANCE)
  }
  for (const leg of occupied) {
    const lanes = leg.horizontal ? yLanes : xLanes
    lanes.add(leg.axis - LANE_GAP)
    lanes.add(leg.axis + LANE_GAP)
  }
  const nearest = (values: Set<number>, center: number) => [...values]
    .sort((a, b) => Math.abs(a - center) - Math.abs(b - center) || a - b).slice(0, laneLimit)
  const xs = nearest(xLanes, midX)
  const ys = nearest(yLanes, midY)
  for (const x of new Set([...xs, Math.min(...xLanes), Math.max(...xLanes)])) test([{ x, y: a.y }, { x, y: b.y }])
  for (const y of new Set([...ys, Math.min(...yLanes), Math.max(...yLanes)])) test([{ x: a.x, y }, { x: b.x, y }])
  if (best.hits > 0 || best.joins > 0) {
    for (const x of xs.slice(0, elbowLimit)) for (const y of ys.slice(0, elbowLimit)) {
      test([{ x, y: a.y }, { x, y }, { x: b.x, y }])
      test([{ x: a.x, y }, { x, y }, { x, y: b.y }])
    }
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
  return { nodes, edges: edges.map(({ id, sourceId, targetId, cached, straight }) =>
    ({ id, sourceId, targetId, cached, straight })) }
}

function pinnedManualRoute(edge: DiagramEdge, source: Node, target: Node, footprints: RouteRect[]): RoutePoint[] | undefined {
  const { manual, straight, sourceAnchor, targetAnchor } = edge
  return manual && (!straight || source === target) && clearsBoxes(manual, source, target, footprints)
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
  const changed = new Set(input.nodes.filter(node => {
    const before = beforeNodes.get(node.id)
    return !equalRect(node.rect, before?.rect) || !equalRect(node.footprint, before?.footprint)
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
      edge.straight === before.straight && equalAnchor(edge.sourceAnchor, before.sourceAnchor) &&
      equalAnchor(edge.targetAnchor, before.targetAnchor) && equalPath(edge.manual, before.manual) &&
      equalPath(edge.cached, before.cached) && equalPath(edge.fixed, before.fixed))
    if (previous && sameEdge && !changed.has(source.id) && !changed.has(target.id)) {
      routes.set(edge.id, previous)
      continue
    }

    const straight = edge.straight && source !== target
    const boxes = routeObstacles(source, target, [])
    const manual = edge.manual
    if (!straight && manual && clearsBoxes(manual, source, target, boxes) &&
      (!edge.sourceAnchor || matchesRouteAnchor(manual[0], source.rect, edge.sourceAnchor)) &&
      (!edge.targetAnchor || matchesRouteAnchor(manual[manual.length - 1], target.rect, edge.targetAnchor))) {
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
    const candidate = routeBetween(from, to, boxes, [], [], 3, 0, 0, 0)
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
  const pending: { id: string; from: End; to: End; cached?: RoutePoint[]; straight: boolean }[] = []
  const obstacles = [...new Set(nodes.filter((node) => node.avoid).map((node) => node.footprint ?? node.rect))]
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
    const { id, sourceId, targetId, fixed, manual, cached, sourceAnchor, targetAnchor, straight } = edge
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
    const from = addEnd(source, target, source === target ? 'right' : side(baseline[0], source.rect), id, startAnchor)
    const to = addEnd(target, source, source === target ? 'top' : side(baseline[baseline.length - 1], target.rect), id, endAnchor)
    pending.push({ id, from, to, cached, straight: direct })
  }
  for (const ends of groups.values()) {
    const { node: { rect }, side } = ends[0]
    const vertical = side === 'left' || side === 'right'
    const peerCenter = ({ other }: End) => vertical ? other.rect.y + other.rect.h / 2 : other.rect.x + other.rect.w / 2
    const span = sideSpan(rect, side)
    const step = Math.min(22, span * 0.78 / Math.max(1, ends.length - 1))
    ends.sort((a, b) => peerCenter(a) - peerCenter(b) || a.edgeId.localeCompare(b.edgeId))
      .forEach((end, i) => { end.offset = span / 2 + (i - (ends.length - 1) / 2) * step })
  }
  // 拖动时先快速预览，松手后按最终坐标做完整避让。大图限制多拐点搜索的候选数。
  const laneLimit = preview ? 4 : pending.length > 160 ? 8 : 12
  const elbowLimit = preview ? 0 : pending.length > 160 ? 4 : laneLimit
  // Reserve straight edges first so the orthogonal router can avoid their actual diagonals.
  pending.sort((a, b) => Number(b.straight) - Number(a.straight))
  for (const { id, from, to, cached, straight } of pending) {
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
    if (cached && !from.anchor && !to.anchor && clearsBoxes(cached, from.node, to.node, boxes)
      && anchorSpacing(cached[0], sourceAnchors) === ANCHOR_GAP
      && anchorSpacing(cached[cached.length - 1], targetAnchors) === ANCHOR_GAP
      && segments(cached).every((leg) => boxes.every(box => !followsBorder(leg, box))
        && occupied.every(used => !contact(leg, used)) && diagonals.every(diagonal => !diagonalContact(leg, diagonal)))) {
      record(id, from.node, to.node, cached)
      continue
    }
    const candidate = (sourceSide: Side, targetSide: Side, searchDepth: number, sourceShift = 0, targetShift = 0) => {
      const source = placeOnSide(from, sourceSide, sourceAnchors, sourceShift)
      const target = placeOnSide(to, targetSide, targetAnchors, targetShift)
      const spacing = 2 * ANCHOR_GAP - source.gap - target.gap
      const sideCost = (Number(sourceSide !== from.side) + Number(targetSide !== to.side)) * 25
      return routeBetween(source.end, target.end, boxes, occupied, diagonals, laneLimit, searchDepth, spacing, sideCost)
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
