import { orthogonalRoute, simplifyRoute, type RoutePoint, type RouteRect } from './notation'

type Side = 'left' | 'right' | 'top' | 'bottom'
type Node = { id: string; rect: RouteRect; avoid: boolean }
export type DiagramEdge = { id: string; sourceId: string; targetId: string; fixed?: RoutePoint[] }
type End = { node: Node; other: Node; side: Side; offset: number; edgeId: string }
type Segment = { horizontal: boolean; axis: number; low: number; high: number }

const CLEARANCE = 10
const NODE_CROSSING = 6_000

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

function conflict(a: Segment, b: Segment) {
  if (a.horizontal === b.horizontal) {
    if (Math.abs(a.axis - b.axis) >= 3) return 0
    const overlap = Math.min(a.high, b.high) - Math.max(a.low, b.low)
    return overlap > 0 ? 110 + overlap * 4 : 0
  }
  return b.axis >= a.low && b.axis <= a.high && a.axis >= b.low && a.axis <= b.high ? 55 : 0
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

function routeBetween(from: End, to: End, obstacles: Node[], occupied: Segment[], laneLimit: number, elbowLimit: number) {
  const distance = from.node === to.node ? CLEARANCE * 2 : CLEARANCE
  const [start, a] = lead(from, distance)
  const [end, b] = lead(to, distance)
  const headsOut = (anchor: RoutePoint, outside: RoutePoint, next: RoutePoint) => outside.x !== anchor.x
    ? next.y === anchor.y && (next.x - anchor.x) * (outside.x - anchor.x) > 0
    : next.x === anchor.x && (next.y - anchor.y) * (outside.y - anchor.y) > 0
  let best: RoutePoint[] = []
  let bestScore = Infinity
  const endpoints = from.node === to.node ? [from.node.rect] : [from.node.rect, to.node.rect]
  const test = (middle: RoutePoint[]) => {
    const route = simplifyRoute([start, a, ...middle, b, end], 0)
    if (route.length < 2 || !headsOut(start, a, route[1]) || !headsOut(end, b, route[route.length - 2])) return
    const legs = segments(route)
    let score = (legs.length - 1) * 11
    for (const leg of legs) {
      if (endpoints.some((box) => entersBox(leg, box))) score += 20_000
      score += leg.high - leg.low
      for (const node of obstacles) {
        if (entersBox(leg, node.rect, 4)) score += entersBox(leg, node.rect) ? NODE_CROSSING : 45
      }
      for (const used of occupied) score += conflict(leg, used)
      if (score >= bestScore) return
    }
    best = route
    bestScore = score
  }
  test([{ x: a.x, y: b.y }])
  test([{ x: b.x, y: a.y }])
  if (bestScore <= Math.abs(start.x - end.x) + Math.abs(start.y - end.y) + 11) return best

  const midX = (a.x + b.x) / 2
  const midY = (a.y + b.y) / 2
  const xLanes = new Set([a.x, b.x, midX, Math.min(a.x, b.x) - CLEARANCE, Math.max(a.x, b.x) + CLEARANCE])
  const yLanes = new Set([a.y, b.y, midY, Math.min(a.y, b.y) - CLEARANCE, Math.max(a.y, b.y) + CLEARANCE])
  for (const { rect } of [...obstacles, from.node, to.node]) {
    xLanes.add(rect.x - CLEARANCE)
    xLanes.add(rect.x + rect.w + CLEARANCE)
    yLanes.add(rect.y - CLEARANCE)
    yLanes.add(rect.y + rect.h + CLEARANCE)
  }
  const nearest = (values: Set<number>, center: number) => [...values]
    .sort((a, b) => Math.abs(a - center) - Math.abs(b - center) || a - b).slice(0, laneLimit)
  const xs = nearest(xLanes, midX)
  const ys = nearest(yLanes, midY)
  for (const x of xs) test([{ x, y: a.y }, { x, y: b.y }])
  for (const y of ys) test([{ x: a.x, y }, { x: b.x, y }])
  if (bestScore >= NODE_CROSSING) {
    for (const x of xs.slice(0, elbowLimit)) for (const y of ys.slice(0, elbowLimit)) {
      test([{ x, y: a.y }, { x, y }, { x: b.x, y }])
      test([{ x: a.x, y }, { x, y }, { x, y: b.y }])
    }
  }
  return best.length ? best : orthogonalRoute(from.node.rect, to.node.rect)
}

/** 自动连线共享端点分配与已占用折线。固定走线也参与避让。 */
export function routeDiagramEdges(nodes: Node[], edges: DiagramEdge[], preview = false): Map<string, RoutePoint[]> {
  const byId = new Map(nodes.map((node) => [node.id, node]))
  const groups = new Map<string, End[]>()
  const routes = new Map<string, RoutePoint[]>()
  const occupied: Segment[] = []
  const pending: { id: string; from: End; to: End }[] = []
  function addEnd(node: Node, other: Node, side: Side, edgeId: string): End {
    const end = { node, other, side, edgeId, offset: 0 }
    const key = `${node.id}:${side}`
    const ends = groups.get(key) ?? []
    ends.push(end)
    groups.set(key, ends)
    return end
  }
  for (const { id, sourceId, targetId, fixed } of edges) {
    const source = byId.get(sourceId)
    const target = byId.get(targetId)
    if (!source || !target) continue
    if (fixed) {
      routes.set(id, fixed)
      occupied.push(...segments(fixed))
      continue
    }
    const baseline = orthogonalRoute(source.rect, target.rect)
    const side = (point: RoutePoint, box: RouteRect): Side => point.x === box.x ? 'left'
      : point.x === box.x + box.w ? 'right' : point.y === box.y ? 'top' : 'bottom'
    const from = addEnd(source, target, source === target ? 'right' : side(baseline[0], source.rect), id)
    const to = addEnd(target, source, source === target ? 'top' : side(baseline[baseline.length - 1], target.rect), id)
    pending.push({ id, from, to })
  }
  for (const ends of groups.values()) {
    const { node: { rect }, side } = ends[0]
    const vertical = side === 'left' || side === 'right'
    const peerCenter = ({ other }: End) => vertical ? other.rect.y + other.rect.h / 2 : other.rect.x + other.rect.w / 2
    const span = vertical ? rect.h : rect.w
    const step = Math.min(22, span * 0.78 / Math.max(1, ends.length - 1))
    ends.sort((a, b) => peerCenter(a) - peerCenter(b) || a.edgeId.localeCompare(b.edgeId))
      .forEach((end, i) => { end.offset = span / 2 + (i - (ends.length - 1) / 2) * step })
  }
  // 拖动时先快速预览，松手后按最终坐标做完整避让。大图限制多拐点搜索的候选数。
  const laneLimit = preview ? 4 : pending.length > 160 ? 8 : 12
  const elbowLimit = preview ? 0 : pending.length > 160 ? 4 : laneLimit
  for (const { id, from, to } of pending) {
    const s = from.node.rect
    const t = to.node.rect
    const minX = Math.min(s.x, t.x) - 100
    const maxX = Math.max(s.x + s.w, t.x + t.w) + 100
    const minY = Math.min(s.y, t.y) - 100
    const maxY = Math.max(s.y + s.h, t.y + t.h) + 100
    const obstacles = nodes.filter(({ id: nodeId, rect, avoid }) => avoid && nodeId !== from.node.id && nodeId !== to.node.id
      && rect.x < maxX && rect.x + rect.w > minX && rect.y < maxY && rect.y + rect.h > minY)
    const nearby = occupied.filter(({ horizontal, axis, low, high }) => horizontal
      ? axis >= minY && axis <= maxY && low <= maxX && high >= minX
      : axis >= minX && axis <= maxX && low <= maxY && high >= minY)
    const route = routeBetween(from, to, obstacles, nearby, laneLimit, elbowLimit)
    routes.set(id, route)
    occupied.push(...segments(route))
  }
  return routes
}
