// 自动排布：把「关系散乱」的图重排成层次清楚、疏密均匀的图面。
//
// layered —— 沿关系语义分层：控制流 / 转移 / 用例包含这些硬方向边决定拓扑与层号；
//            依赖、追溯这类软方向边只在两端次序一致时顺势加深；关联、包含不表达先后、不参与分层。
//            泛化把父端归一成上游（父在上、子在下），satisfy/trace 把需求端归一成上游
//            （需求在上、实现在下），追溯图一打开就是「需求树挂着实现」的读法。
//            层内用中位数重心法排序以减少交叉；同一策略还会算一套「聚簇序」——
//            同父（同包/同块）的元素在层内抱团、簇间留隙，图面读起来是「组」不是散沙，
//            两套候选一起交给打分选优，谁更美用谁。
// hubbed  —— 高度数的中心节点（参与者、系统块）摘出来贴在最外侧一列，其余按「连到哪个中心」
//            成簇分块铺开，中心纵向对齐到自己那簇的中位位置。用例图这类星形结构只有这么排
//            才不是一张网：同一个中心的线聚成扇形，彼此不再穿插。
// grouped —— 按父子归属分块（包、系统块、状态机），父在上、子在下成排铺开，适合关系稀疏的结构图。
//
// strategy 为 'auto' 时三种策略、两个方向、几档折行宽度各算一遍，再按包围盒量化取舍：
// 接近视口比例、占文档面积小、折行少者胜。这里只做计算；落库由调用方发一条 SET_NOTATIONS 一次写完。

import type { ModelElement, Relationship } from './types'
import { isPartitionType, SWIMLANE_HEADER } from './notation'
import { normalizeTypeName } from './customTypes'
import { SWIMLANE_SIDE_HEADER, type SwimlaneLayout } from './swimlanes'

export type LayoutStrategy = 'layered' | 'grouped' | 'hubbed' | 'swimlane'
export type LayoutChoice = LayoutStrategy | 'auto'
export type LayoutAxis = 'right' | 'down'
/** 华望 elk.layered 的显式方向：auto 仍由打分选，其余锁定一个方向。 */
export type LayoutDirection = 'auto' | LayoutAxis | 'left' | 'up'
/** 华望「类图布局」菜单里的按名称次序选项。 */
export type LayoutNameOrder = 'none' | 'asc' | 'desc'

export interface Placement {
  elementId: string
  x: number
  y: number
  /** 泳道等需要随排布改尺寸的记法才携带；缺省时沿用记法原有尺寸。 */
  w?: number
  h?: number
}

export interface LayoutInput {
  diagramKind?: string
  /** 图上的元素；顺序无关，内部按名称取稳定次序。 */
  elements: ModelElement[]
  /** 全部关系，只取两端都在这张图上的那些。 */
  relationships: Relationship[]
  /** 文档范围（服务端 CANVAS_MAX_*），排布结果必须落在里面。 */
  bounds: { maxX: number; maxY: number }
  nodeSize: { width: number; height: number }
  /** 现有记法的尺寸；缺省用 nodeSize。 */
  sizeOf?: (elementId: string) => { w: number; h: number } | undefined
  strategy?: LayoutChoice
  /** 华望方向：指定后只算该方向的候选；缺省 auto 保持原有打分选向。 */
  direction?: LayoutDirection
  /** 华望名称次序：指定后层内按名称排序，不再按中位数重心。 */
  nameOrder?: LayoutNameOrder
  swimlaneLayout?: SwimlaneLayout
  swimlaneColumns?: ReadonlySet<string>
}

export interface LayoutResult {
  placements: Placement[]
  strategy: LayoutStrategy
  axis: LayoutAxis
  /** 关系方向上折了几「行」（蛇形换行），用来说明图面被折了几段。 */
  bands: number
  extent: { width: number; height: number }
}

type LayoutRect = { x: number; y: number; w: number; h: number }

/** Keep the selected arrangement near its original position while avoiding anchored symbols. */
export function placePartialLayout(
  placements: Placement[], original: Map<string, LayoutRect>, fixed: LayoutRect[],
  sizeOf: (id: string) => { w: number; h: number }, bounds: LayoutInput['bounds'],
): Placement[] | null {
  if (!placements.length) return []
  const current = placements.flatMap(({ elementId }) => {
    const rect = original.get(elementId)
    return rect ? [rect] : []
  })
  const originX = Math.min(...placements.map(item => item.x))
  const originY = Math.min(...placements.map(item => item.y))
  const left = current.length ? Math.min(...current.map(item => item.x)) : originX
  const top = current.length ? Math.min(...current.map(item => item.y)) : originY
  const right = Math.max(...placements.map(item => item.x - originX + (item.w ?? sizeOf(item.elementId).w)))
  const bottom = Math.max(...placements.map(item => item.y - originY + (item.h ?? sizeOf(item.elementId).h)))
  if (right > bounds.maxX || bottom > bounds.maxY) return null
  const xs = new Set([left, 0, ...fixed.flatMap(rect => [rect.x + rect.w + 20, rect.x - right - 20])])
  const ys = new Set([top, 0, ...fixed.flatMap(rect => [rect.y + rect.h + 20, rect.y - bottom - 20])])
  const nearby = (values: Set<number>, origin: number, max: number) =>
    [...new Set([...values].map(value => Math.min(max, Math.max(0, value))))]
      .sort((a, b) => Math.abs(a - origin) - Math.abs(b - origin)).slice(0, 24)
  const candidates = nearby(xs, left, bounds.maxX - right)
    .flatMap(x => nearby(ys, top, bounds.maxY - bottom).map(y => ({ x, y })))
    .sort((a, b) => Math.hypot(a.x - left, a.y - top) - Math.hypot(b.x - left, b.y - top))
  for (const candidate of candidates) {
    const moved = placements.map(item => ({ ...item, x: item.x + candidate.x - originX, y: item.y + candidate.y - originY }))
    if (moved.every(item => {
      const size = sizeOf(item.elementId)
      return fixed.every(rect => item.x + (item.w ?? size.w) + 10 <= rect.x || item.x - 10 >= rect.x + rect.w
        || item.y + (item.h ?? size.h) + 10 <= rect.y || item.y - 10 >= rect.y + rect.h)
    })) return moved
  }
  return null
}

const MARGIN = 36
/**
 * 拆段与折行的候选尺寸。
 * 一层沿跨轴铺过 crossLimit 就拆成下一段；主轴铺过 majorLimit 就折一行。
 * 两者必须成组试：一段取 1080 宽、折 5 行就要 5880 高，超出文档范围只能硬钳，
 * 钳完就是叠盒子。候选铺开后由打分挑出既不叠、比例又接近视口的那一组。
 */
const LAYOUT_SIZES: { cross: number, major: number }[] = [
  { cross: 600, major: 1400 },
  { cross: 600, major: 2200 },
  { cross: 1080, major: 1400 },
  { cross: 1080, major: 2200 },
  { cross: 1080, major: 3200 },
  { cross: 1680, major: 2200 },
  { cross: 1680, major: 3200 },
  { cross: 1080, major: Number.POSITIVE_INFINITY },
  // 华望口径：elk.layered 按内容铺开、从不折行（画布随内容扩展）。画布扩到
  // 10000×10000 之后这条候选终于放得下，交给打分与折行候选公平竞争。
  { cross: Number.POSITIVE_INFINITY, major: Number.POSITIVE_INFINITY },
]
/**
 * 层与层之间留给关系通道的距离；同层节点之间贴得紧一些。
 * 数值对齐华望 elk.layered：同层 nodeNode=24、层间 nodeNodeBetweenLayers=50。
 */
const GAP_MAJOR = 50
const GAP_MINOR = 24
const GROUP_GAP = 56
/** 图面指标（交叉、重叠）是 O(n²)；超过这个规模只按几何量取舍，避免全项目排布卡住界面。 */
const METRIC_MAX = 900
/** 备用布局优先横向均衡铺开。 */
const TARGET_ASPECT = 1.5
/** 序列图的记法归生命线自己排（表头 + 生命线），自动排布不动它。 */
export const LAYOUT_IMMUTABLE_KINDS: string[] = ['seq']

interface LayoutNode {
  id: string
  name: string
  type: string
  ownerId: string | null
  /** 语义聚簇键：沿所有权上溯到的图上最顶层祖先，同父元素排布时抱团。 */
  clusterKey: string
  w: number
  h: number
  entry: boolean
}

/**
 * 关系对「层次」的话语权（语义分层）：
 *  2 = 硬方向 —— 决定拓扑与层号（控制流、泛化、用例包含这些「先后/上下」语义明确的边）；
 *  1 = 软方向 —— 只把目标向后拉，不参与拓扑（依赖、追溯这类弱顺序，方向一致才借力）；
 *  0 = 无方向 —— 关联、包含、分区不表达先后，强行分层会把图拉成长链。
 */
interface LayoutEdge {
  from: string
  to: string
  /** 关系类型（小写归一），泳道排布据此识别 partition 归属。 */
  type: string
  tier: 0 | 1 | 2
  relation?: Relationship
}

interface Graph {
  nodes: LayoutNode[]
  byId: Map<string, LayoutNode>
  edges: LayoutEdge[]
  childrenOf: Map<string, string[]>
  behavior: boolean
  nameOrder: LayoutNameOrder
}

interface Slot {
  id: string
  width: number
  height: number
}

export function isLayoutImmutable(kind: string): boolean {
  return LAYOUT_IMMUTABLE_KINDS.includes(kind)
}

export function autoLayout(input: LayoutInput): LayoutResult {
  const graph = prepare(input)
  if (graph.nodes.length === 0) {
    return emptyResult('layered', 'right')
  }
  // 图上只要有活动分区（泳道），泳道排布就是唯一正确形态：
  // 分层 / 枢纽 / 分组都会把泳道打散成普通盒子、动作也不在泳道内，故直接短路。
  if (graph.nodes.some((node) => isPartitionType(node.type))) {
    if (input.swimlaneLayout === 'grid') return layoutSwimlane(graph, input.bounds, SWIMLANE_HEADER, input.swimlaneColumns ?? new Set())
    if (input.swimlaneLayout !== 'horizontal') return layoutSwimlane(graph, input.bounds)
    const nodes = graph.nodes.map(node => ({ ...node, w: node.h, h: node.w }))
    const rotated = layoutSwimlane({ ...graph, nodes, byId: new Map(nodes.map(node => [node.id, node])) },
      { maxX: input.bounds.maxY, maxY: input.bounds.maxX }, SWIMLANE_SIDE_HEADER)
    return {
      ...rotated, axis: 'right', extent: { width: rotated.extent.height, height: rotated.extent.width },
      placements: rotated.placements.map(({ x, y, w, h, elementId }) => ({ elementId, x: y, y: x, w: h, h: w })),
    }
  }
  const choice = input.strategy ?? 'auto'
  const wantLayered = choice === 'auto' || choice === 'layered'
  const wantHubbed = choice === 'auto' || choice === 'hubbed'
  // 每个尺寸都排两遍：纯中位数序（交叉最少）与聚簇序（同父抱团、簇间留隙），
  // 谁更美由打分说了算——语义清晰不该靠牺牲交叉数换，也不该反过来。
  const baseRanks = wantLayered ? rankNodes(graph) : []
  // 华望「类图布局（按名称正序 / 倒序）」：层内直接按名称排，不走中位数重心 / 聚簇。
  const nameOrder = input.nameOrder ?? 'none'
  const byName = (order: 'asc' | 'desc') => baseRanks.map((group) =>
    [...group].sort((a, b) => {
      const left = graph.byId.get(a)?.name ?? a
      const right = graph.byId.get(b)?.name ?? b
      return (order === 'asc' ? cmp(left, right) : cmp(right, left)) || cmp(a, b)
    }))
  const ranksPlain = wantLayered
    ? (nameOrder === 'none' ? orderRanks(graph, baseRanks) : byName(nameOrder))
    : []
  const ranksCluster = wantLayered && nameOrder === 'none' ? orderRanks(graph, baseRanks, true) : []
  const CLUSTER_GAP = 26
  // 华望方向显式化：指定向右 / 向下时只算该方向，auto 仍由打分在两个方向里选。
  const AXES: LayoutAxis[] = input.direction === 'right' || input.direction === 'left' ? ['right']
    : input.direction === 'down' || input.direction === 'up' ? ['down'] : ['right', 'down']
  const layered = wantLayered
    ? LAYOUT_SIZES.flatMap((size) => AXES.flatMap((axis) => [
      layoutLayered(graph, ranksPlain, axis, input.bounds, size),
      ...(ranksCluster.length > 0
        ? [layoutLayered(graph, ranksCluster, axis, input.bounds, size, CLUSTER_GAP)]
        : []),
    ]))
    : []
  const hubbed = wantHubbed
    ? hubCrossLimits(graph, input.bounds).flatMap((cross) => AXES.map((axis) =>
      layoutHubbed(graph, axis, input.bounds, cross)))
    : []
  const candidates: LayoutResult[] = choice === 'grouped'
    ? [layoutGrouped(graph, input.bounds)]
    : [...layered, ...hubbed, ...(choice === 'auto' ? [layoutGrouped(graph, input.bounds)] : [])]
  // 任何策略都必须把图上的元素全部安置，缺一个就不采纳（宁可退回另一种排法）。
  const usable = candidates.filter((candidate) => candidate.placements.length === graph.nodes.length
    && !hasLayoutOverlap(candidate.placements, (id) => graph.byId.get(id)!))
  if (usable.length === 0) {
    return emptyResult(choice === 'auto' ? 'layered' : choice, 'right')
  }
  // 图面指标是 O(e²)，每个候选只算一次分。
  const scored = usable.map((candidate) => ({ candidate, value: score(candidate, graph, input.bounds) }))
  const best = scored.reduce((best, entry) => (entry.value < best.value ? entry : best)).candidate
  const reverseX = input.direction === 'left' && best.axis === 'right'
  const reverseY = input.direction === 'up' && best.axis === 'down'
  if (!reverseX && !reverseY) return best
  return {
    ...best,
    placements: best.placements.map((placement) => {
      const node = graph.byId.get(placement.elementId)!
      return {
        ...placement,
        x: reverseX ? best.extent.width - placement.x - node.w : placement.x,
        y: reverseY ? best.extent.height - placement.y - node.h : placement.y,
      }
    }),
  }
}

function emptyResult(strategy: LayoutStrategy, axis: LayoutAxis): LayoutResult {
  return { placements: [], strategy, axis, bands: 0, extent: { width: 0, height: 0 } }
}

/**
 * 图面质量的可解释打分，越小越好：
 * 先排除重叠候选，再按连线交叉、比例偏离、占文档面积、折行和超范围打分。
 * 规模超过 METRIC_MAX 时只算几何项：图面指标是 O(n²)，全项目一次排布不该为此卡住界面。
 */
function score(result: LayoutResult, graph: Graph, bounds: { maxX: number; maxY: number }): number {
  const width = Math.max(result.extent.width, 1)
  const height = Math.max(result.extent.height, 1)
  const sizes = new Map(graph.nodes.map((node) => [node.id, { w: node.w, h: node.h }]))
  const measurable = graph.nodes.length <= METRIC_MAX && graph.edges.length <= METRIC_MAX
  const crossings = !measurable || graph.edges.length === 0
    ? 0
    : crossingsOf(result.placements, sizes, graph.edges)
  const edgeCount = Math.max(graph.edges.length, 1)
  const crossCost = (crossings / edgeCount) * 4
  const aspectCost = Math.abs(Math.log(width / height / TARGET_ASPECT)) * 2.2
  // 稀疏惩罚：同样数目的盒子铺得越开越难读——空白会把关系线拉成穿过整张图的长斜线，
  // 交叉数为 0 也可能是张没法看的网，所以密度要单独计一笔。
  const nodeArea = graph.nodes.reduce((sum, node) => sum + node.w * node.h, 0)
  const spreadCost = Math.log(Math.max(width * height, 1) / Math.max(nodeArea, 1)) * 0.6
  const areaCost = (width * height) / Math.max(bounds.maxX * bounds.maxY, 1)
  const bandCost = Math.max(0, result.bands - 1) * 0.3
  const overflow = Math.max(0, width / Math.max(bounds.maxX, 1) - 1)
    + Math.max(0, height / Math.max(bounds.maxY, 1) - 1)
  return crossCost + aspectCost + spreadCost + areaCost + bandCost + overflow * 4
}

/** 范围收紧时也不能叠放。泳道允许完整容纳成员，但泳道之间仍须分开。 */
export function hasLayoutOverlap(
  placements: Placement[],
  sizeOf: (id: string) => { w: number; h: number },
  allowContainers = false,
): boolean {
  const boxes = placements.map((placement) => {
    const size = sizeOf(placement.elementId)
    return {
      ...placement,
      right: placement.x + (placement.w ?? size.w),
      bottom: placement.y + (placement.h ?? size.h),
    }
  }).sort((a, b) => a.x - b.x)
  for (let i = 0; i < boxes.length; i += 1) {
    const a = boxes[i]
    for (let j = i + 1; j < boxes.length && boxes[j].x < a.right; j += 1) {
      const b = boxes[j]
      if (a.y >= b.bottom || b.y >= a.bottom) continue
      if (allowContainers && a.w !== undefined && b.w === undefined
        && b.right <= a.right && b.y >= a.y && b.bottom <= a.bottom) continue
      return true
    }
  }
  return false
}

/** 中心连线的两两相交数：共端点的两条线不算交叉。与渲染器的画线口径一致（两端正方形盒中心）。 */
function crossingsOf(placements: Placement[], sizes: Map<string, { w: number; h: number }>, edges: LayoutEdge[]): number {
  const center = new Map<string, { x: number; y: number }>()
  for (const placement of placements) {
    const size = sizes.get(placement.elementId) ?? { w: 0, h: 0 }
    center.set(placement.elementId, { x: placement.x + size.w / 2, y: placement.y + size.h / 2 })
  }
  const segments = edges
    .map((edge) => ({ from: edge.from, to: edge.to, a: center.get(edge.from), b: center.get(edge.to) }))
    .filter((segment): segment is { from: string, to: string, a: { x: number, y: number }, b: { x: number, y: number } } =>
      segment.a !== undefined && segment.b !== undefined)
  let count = 0
  for (let i = 0; i < segments.length; i++) {
    for (let j = i + 1; j < segments.length; j++) {
      const left = segments[i]
      const right = segments[j]
      if (left.from === right.from || left.from === right.to || left.to === right.from || left.to === right.to) {
        continue
      }
      if (intersect(left.a, left.b, right.a, right.b)) {
        count++
      }
    }
  }
  return count
}

function orient(a: { x: number; y: number }, b: { x: number; y: number }, c: { x: number; y: number }): number {
  return Math.sign((b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x))
}

function intersect(p1: { x: number; y: number }, p2: { x: number; y: number },
  p3: { x: number; y: number }, p4: { x: number; y: number }): boolean {
  return orient(p3, p4, p1) !== orient(p3, p4, p2) && orient(p1, p2, p3) !== orient(p1, p2, p4)
}

/* ── 输入归一 ── */

const TRACE = new Set(['satisfy', 'trace', 'verify', 'allocate'])
const MEDIUM = new Set(['dependency', 'usage', 'realization', 'realize', 'manifest', 'expose'])
const WEAK = new Set(['association', 'containment', 'refine', 'partition'])

export function isBehaviorLayout(kind: string | undefined): boolean {
  return kind === 'act' || kind === 'stm'
}

export function isLayoutEntry(element: ModelElement): boolean {
  const type = normalizeTypeName(element.type)
  return type === 'initialnode' || (type === 'pseudostate' && normalizeTypeName(String(element.properties?.kind ?? 'initial')) === 'initial')
}

/** 泛化与需求追溯按图面的阅读方向分层，关系本身的箭头方向保持原值。 */
export function orderLayoutEdge(relation: Relationship, typeOf: (id: string) => string, kind?: string): LayoutEdge {
  const type = relation.type.toLowerCase().replace(/[^a-z]/g, '')
  const from = relation.sourceId
  const to = relation.targetId
  if (kind === 'req' && ['derivereqt', 'refine', 'copy'].includes(type) && /requirement/i.test(typeOf(to))) {
    return { from: to, to: from, type, tier: 2 }
  }
  if (kind === 'pkg' && ['dependency', 'usage', 'import', 'access', 'packagemerge'].includes(type)) {
    return { from, to, type, tier: 2 }
  }
  if (WEAK.has(type)) return { from, to, type, tier: 0 }
  if (type === 'generalization' || (TRACE.has(type) && /requirement/i.test(typeOf(to)))) {
    return { from: to, to: from, type, tier: 2 }
  }
  const soft = MEDIUM.has(type) || (TRACE.has(type) && !/requirement/i.test(typeOf(from)))
  return { from, to, type, tier: soft ? 1 : 2 }
}

/** Ownership constrains ranking even when the diagram omits a containment connector. */
export function diagramLayoutEdges({ elements, relationships, diagramKind }: LayoutInput): LayoutEdge[] {
  const byId = new Map(elements.map(element => [element.id, element]))
  const edges = relationships.flatMap<LayoutEdge>(relation => {
    const source = byId.get(relation.sourceId)
    const target = byId.get(relation.targetId)
    if (!source || !target) return []
    const edge = orderLayoutEdge(relation, id => byId.get(id)?.type ?? '', diagramKind)
    if ((diagramKind === 'pkg' || diagramKind === 'req') && edge.type === 'containment') {
      const [parent, child] = source.ownerId === target.id ? [target, source] : [source, target]
      return [{ from: parent.id, to: child.id, type: edge.type, tier: 2, relation }]
    }
    return [{ ...edge, relation }]
  })
  if (diagramKind === 'pkg' || diagramKind === 'req') {
    const containment = new Set(edges.filter(edge => edge.type === 'containment').map(edge => JSON.stringify([edge.from, edge.to])))
    for (const { id, ownerId } of elements) {
      if (!ownerId || ownerId === id || !byId.has(ownerId) || containment.has(JSON.stringify([ownerId, id]))) continue
      edges.push({ from: ownerId, to: id, type: 'containment', tier: 2, relation: undefined })
    }
  }
  return edges
}

function prepare(input: LayoutInput): Graph {
  const onDiagram = new Set(input.elements.map((element) => element.id))
  const nodes: LayoutNode[] = input.elements.map((element) => {
    const measured = input.sizeOf?.(element.id)
    return {
      id: element.id,
      name: element.name ?? element.id,
      type: element.type,
      ownerId: element.ownerId,
      clusterKey: element.id,
      w: measured?.w ?? input.nodeSize.width,
      h: measured?.h ?? input.nodeSize.height,
      entry: isLayoutEntry(element),
    }
  })
  nodes.sort((a, b) => cmp(a.name, b.name) || cmp(a.id, b.id))
  const byId = new Map(nodes.map((node) => [node.id, node]))
  const order = (a: string, b: string) => {
    const left = byId.get(a)
    const right = byId.get(b)
    return cmp(left?.name ?? a, right?.name ?? b) || cmp(a, b)
  }

  // 语义聚簇键：沿所有权链上溯到图上最顶层的祖先。同父（同包/同块）的元素
  // 在分层排布的层内抱团成簇，簇与簇之间留出呼吸空隙，图面读起来是「组」而不是散沙。
  const resolveCluster = (id: string): string => {
    let best = id
    let cursor = byId.get(id)?.ownerId ?? null
    const guard = new Set<string>()
    while (cursor && onDiagram.has(cursor) && !guard.has(cursor)) {
      guard.add(cursor)
      best = cursor
      cursor = byId.get(cursor)?.ownerId ?? null
    }
    return best
  }
  for (const node of nodes) {
    node.clusterKey = resolveCluster(node.id)
  }

  const seen = new Set<string>()
  const edges: LayoutEdge[] = []
  for (const edge of diagramLayoutEdges(input)) {
    if (edge.from === edge.to) continue
    const key = JSON.stringify([edge.from, edge.to, edge.tier, edge.type === 'partition'])
    if (seen.has(key)) {
      continue
    }
    seen.add(key)
    edges.push(edge)
  }

  const childrenOf = new Map<string, string[]>()
  for (const element of input.elements) {
    if (!element.ownerId || !onDiagram.has(element.ownerId) || element.ownerId === element.id) {
      continue
    }
    const list = childrenOf.get(element.ownerId) ?? []
    list.push(element.id)
    childrenOf.set(element.ownerId, list)
  }
  for (const list of childrenOf.values()) {
    list.sort(order)
  }
  return { nodes, byId, edges, childrenOf, behavior: isBehaviorLayout(input.diagramKind), nameOrder: input.nameOrder ?? 'none' }
}

/** 名称次序：中文按拼音序比较，保证同一模型每次排布得到同样的图面。 */
function cmp(a: string, b: string): number {
  return a.localeCompare(b, 'zh-Hans-CN-u-co-pinyin')
}

export { cmp as compareLayoutNames }

/* ── layered：分层 + 中位数排序 + 拆段与蛇形折行 ── */

function layoutLayered(graph: Graph, ranks: string[][], axis: LayoutAxis,
  bounds: { maxX: number; maxY: number }, size: { cross: number, major: number },
  clusterGap = 0): LayoutResult {
  const sizes = new Map<string, { w: number; h: number }>(
    graph.nodes.map((node) => [node.id, { w: node.w, h: node.h }]),
  )
  const laid = placeRanks(graph, ranks, axis, size.cross, size.major, clusterGap)
  // 报钳制后的真实包围盒：候选比较必须看用户实际会看到的那张图面。
  const placements = clampToDocument(laid.placements, sizes, bounds)
  return {
    placements,
    strategy: 'layered',
    axis,
    bands: laid.bandCount,
    extent: extentOf(placements, sizes),
  }
}

/**
 * 分层：硬方向边（tier=2）按拓扑序排出先后并沿最长路径取层号；
 * 软方向边（tier=1）不参与拓扑，只在两端次序一致时把目标向后拉一层——
 * 依赖链顺势加深，方向打架（环、回边）时直接忽略，不让弱语义扭曲图面。
 * 成环的硬边不参与分层（环上节点按名字补到序列尾部）。返回按层分组的节点 id。
 */
function rankNodes(graph: Graph): string[][] {
  const outgoing = new Map<string, string[]>(graph.nodes.map((node) => [node.id, []]))
  const indegree = new Map<string, number>(graph.nodes.map((node) => [node.id, 0]))
  for (const edge of graph.edges) {
    if (edge.tier !== 2) {
      continue
    }
    outgoing.get(edge.from)?.push(edge.to)
    indegree.set(edge.to, (indegree.get(edge.to) ?? 0) + 1)
  }
  if (graph.behavior) {
    // Starting at the initial node keeps a retry loop from putting its states in name order.
    const roots = [...graph.nodes].sort((a, b) => Number(b.entry) - Number(a.entry)
      || (indegree.get(a.id) ?? 0) - (indegree.get(b.id) ?? 0))
    const visited = new Set<string>()
    const active = new Set<string>()
    for (const { id } of roots) {
      if (visited.has(id)) continue
      const stack = [{ id, index: 0 }]
      visited.add(id)
      active.add(id)
      while (stack.length) {
        const current = stack[stack.length - 1]
        const next = outgoing.get(current.id)!
        const target = next[current.index]
        if (target === undefined) {
          active.delete(current.id)
          stack.pop()
        } else if (active.has(target)) {
          next.splice(current.index, 1)
          indegree.set(target, indegree.get(target)! - 1)
        } else {
          current.index += 1
          if (visited.has(target)) continue
          visited.add(target)
          active.add(target)
          stack.push({ id: target, index: 0 })
        }
      }
    }
  }
  const order = (a: string, b: string) => cmp(graph.byId.get(a)?.name ?? a, graph.byId.get(b)?.name ?? b) || cmp(a, b)

  const sequence: string[] = []
  const placed = new Set<string>()
  let frontier = graph.nodes.map((node) => node.id).filter((id) => (indegree.get(id) ?? 0) === 0).sort(order)
  while (frontier.length > 0) {
    const next: string[] = []
    for (const id of frontier) {
      if (placed.has(id)) {
        continue
      }
      placed.add(id)
      sequence.push(id)
      for (const target of outgoing.get(id) ?? []) {
        const left = (indegree.get(target) ?? 0) - 1
        indegree.set(target, left)
        if (left === 0 && !placed.has(target)) {
          next.push(target)
        }
      }
    }
    frontier = next.sort(order)
  }
  // 环上的节点入度永远清不完：按名字补到序列尾部，指向已排前面的边就不参与分层。
  for (const node of graph.nodes) {
    if (!placed.has(node.id)) {
      sequence.push(node.id)
    }
  }

  const position = new Map(sequence.map((id, index) => [id, index]))
  const rank = new Map<string, number>(sequence.map((id) => [id, 0]))
  for (const id of sequence) {
    for (const target of outgoing.get(id) ?? []) {
      if ((position.get(target) ?? 0) <= (position.get(id) ?? 0)) {
        continue
      }
      rank.set(target, Math.max(rank.get(target) ?? 0, (rank.get(id) ?? 0) + 1))
    }
  }
  // 软方向后处理：依赖/使用这类弱顺序只在「目标本来就在下游」时顺势加深一层，
  // 方向冲突（回边、环）一律忽略——弱语义不该决定图面骨架。
  for (const edge of graph.edges) {
    if (edge.tier !== 1) {
      continue
    }
    if ((position.get(edge.to) ?? 0) <= (position.get(edge.from) ?? 0)) {
      continue
    }
    rank.set(edge.to, Math.max(rank.get(edge.to) ?? 0, (rank.get(edge.from) ?? 0) + 1))
  }
  const groups: string[][] = Array.from({ length: Math.max(0, ...rank.values()) + 1 }, () => [])
  for (const id of sequence) {
    groups[rank.get(id) ?? 0].push(id)
  }
  return groups
}

/**
 * 层内次序：以拓扑序列起手，正反交替扫四轮，按相邻层的中位数位置排序以减少交叉。
 * clusterFirst 时把「同一聚簇（同父）的节点排在连续位置」放在中位数之前——
 * 视觉上同包/同块的元素抱成簇，簇间的连线自然少而直；交叉代价交给打分兜底。
 */
function orderRanks(graph: Graph, groups: string[][], clusterFirst = false): string[][] {
  const neighbours = new Map<string, string[]>(graph.nodes.map((node) => [node.id, []]))
  for (const edge of graph.edges) {
    neighbours.get(edge.from)?.push(edge.to)
    neighbours.get(edge.to)?.push(edge.from)
  }
  // 簇次序 = 聚簇键在原始层序里首次出现的次序，保证排序稳定且跟拓扑走。
  const clusterOrder = new Map<string, number>()
  if (clusterFirst) {
    for (const group of groups) {
      for (const id of group) {
        const key = graph.byId.get(id)?.clusterKey ?? id
        if (!clusterOrder.has(key)) {
          clusterOrder.set(key, clusterOrder.size)
        }
      }
    }
  }
  const result = groups.map((group) => [...group])
  for (let sweep = 0; sweep < 4; sweep++) {
    const forward = sweep % 2 === 0
    const indexes = forward
      ? Array.from(result.keys()).slice(1)
      : Array.from(result.keys()).slice(1).reverse()
    for (const index of indexes) {
      const reference = result[forward ? index - 1 : index + 1]
      if (!reference || reference.length === 0) {
        continue
      }
      const positionOf = new Map(reference.map((id, position) => [id, position]))
      const keys = new Map<string, number>()
      result[index].forEach((id, position) => {
        const adjacent = (neighbours.get(id) ?? [])
          .map((other) => positionOf.get(other))
          .filter((value): value is number => value !== undefined)
          .sort((a, b) => a - b)
        keys.set(id, adjacent.length > 0 ? adjacent[Math.floor(adjacent.length / 2)] : position)
      })
      result[index] = [...result[index]].sort((a, b) => {
        const clusterGap = clusterFirst
          ? (clusterOrder.get(graph.byId.get(a)?.clusterKey ?? a) ?? 0)
            - (clusterOrder.get(graph.byId.get(b)?.clusterKey ?? b) ?? 0)
          : 0
        const byKey = (keys.get(a) ?? 0) - (keys.get(b) ?? 0)
        return clusterGap || byKey || cmp(graph.byId.get(a)?.name ?? a, graph.byId.get(b)?.name ?? b) || cmp(a, b)
      })
    }
  }
  return result
}

interface Slice {
  /** 段内节点及其跨轴偏移。 */
  items: { id: string, cross: number }[]
  crossExtent: number
  majorExtent: number
  /** 该段在本行内的主轴起点。 */
  majorStart: number
}

/**
 * 坐标：层号沿主轴推进，同层节点沿跨轴排开。
 * 一层铺过 crossLimit 拆成下一段（继续沿主轴推进，含义是「同一层的后半截」）；
 * 主轴铺过 majorLimit 折一行，且奇数行反向走 —— 首尾相接的那条线落在同一侧，
 * 不会从上一行的末端横跨整张图回到下一行的开头。
 */
function placeRanks(graph: Graph, groups: string[][], axis: LayoutAxis, crossLimit: number, majorLimit: number,
  clusterGap = 0):
  { placements: Placement[], bandCount: number } {
  const slices: Slice[] = []
  for (const group of groups) {
    let slice: Slice = { items: [], crossExtent: 0, majorExtent: 0, majorStart: 0 }
    let crossCursor = 0
    const flush = () => {
      if (slice.items.length > 0) {
        slices.push(slice)
      }
      slice = { items: [], crossExtent: 0, majorExtent: 0, majorStart: 0 }
      crossCursor = 0
    }
    for (const id of group) {
      const node = graph.byId.get(id)
      if (!node) {
        continue
      }
      const major = axis === 'right' ? node.w : node.h
      const cross = axis === 'right' ? node.h : node.w
      // 聚簇排布：相邻节点换了簇（不同父）多让一段空隙，同一簇内仍用常规间距。
      const previous = slice.items.length > 0
        ? graph.byId.get(slice.items[slice.items.length - 1].id)?.clusterKey
        : undefined
      const crowd = clusterGap > 0 && slice.items.length > 0
        && previous !== undefined && previous !== node.clusterKey ? clusterGap : 0
      const nextCross = slice.items.length === 0
        ? cross
        : slice.crossExtent + GAP_MINOR + crowd + cross
      if (slice.items.length > 0 && nextCross > crossLimit) {
        flush()
      }
      slice.items.push({ id, cross: crossCursor })
      slice.majorExtent = Math.max(slice.majorExtent, major)
      slice.crossExtent = nextCross
      crossCursor = nextCross + GAP_MINOR
    }
    flush()
  }

  const lanes: Slice[][] = []
  let lane: Slice[] = []
  let majorCursor = 0
  for (const slice of slices) {
    if (lane.length > 0 && majorCursor + slice.majorExtent > majorLimit) {
      lanes.push(lane)
      lane = []
      majorCursor = 0
    }
    slice.majorStart = majorCursor
    lane.push(slice)
    majorCursor = slice.majorStart + slice.majorExtent + GAP_MAJOR
  }
  if (lane.length > 0) {
    lanes.push(lane)
  }

  const laneMajor = lanes.map((row) => Math.max(...row.map((slice) => slice.majorStart + slice.majorExtent)))
  const laneCross = lanes.map((row) => Math.max(...row.map((slice) => slice.crossExtent)))
  const laneStart: number[] = []
  let crossBase = 0
  for (const extent of laneCross) {
    laneStart.push(crossBase)
    crossBase += extent + GAP_MAJOR
  }

  const placements: Placement[] = []
  lanes.forEach((row, index) => {
    const reverse = index % 2 === 1
    for (const slice of row) {
      const offset = (laneCross[index] - slice.crossExtent) / 2
      for (const item of slice.items) {
        const node = graph.byId.get(item.id)!
        const majorSize = axis === 'right' ? node.w : node.h
        const major = slice.majorStart + (slice.majorExtent - majorSize) / 2
        const cross = laneStart[index] + offset + item.cross
        const along = reverse ? laneMajor[index] - major : major
        placements.push({
          elementId: item.id,
          x: Math.round(axis === 'right' ? MARGIN + along : MARGIN + cross),
          y: Math.round(axis === 'right' ? MARGIN + cross : MARGIN + along),
        })
      }
    }
  })
  return { placements, bandCount: lanes.length }
}

/* ── hubbed：中心节点贴边，其余按「主要中心」聚成分块网格 ── */

/** 度数达到均值这个倍数才算中心节点；倍数太低会把半张图都当成中心，退化成普通网格。 */
const HUB_DEGREE_FACTOR = 1.5
const HUB_MIN_DEGREE = 3
/** 中心节点占比高过这个数说明图里没有真正的中心，这种排法不采纳。 */
const HUB_MAX_SHARE = 0.5

/**
 * 用例图这类「几个参与者连一大片用例」的星形结构，分层和分组都只能把它铺成一张网：
 * 参与者混在字段里，二十条线从一个点射出去，穿过别人家的连线。这里把高度数节点摘出来
 * 贴到跨轴起点的一列（行），剩下的按「连到哪个中心最多」成簇排布，每簇占一段，
 * 中心再对齐到自己那簇的中位位置——同一个中心的线聚成一个扇形，彼此不再穿插。
 */
function layoutHubbed(
  graph: Graph,
  axis: LayoutAxis,
  bounds: { maxX: number; maxY: number },
  crossLimit: number,
): LayoutResult {
  const degree = new Map<string, number>(graph.nodes.map((node) => [node.id, 0]))
  const neighbours = new Map<string, string[]>(graph.nodes.map((node) => [node.id, []]))
  for (const edge of graph.edges) {
    degree.set(edge.from, (degree.get(edge.from) ?? 0) + 1)
    degree.set(edge.to, (degree.get(edge.to) ?? 0) + 1)
    neighbours.get(edge.from)?.push(edge.to)
    neighbours.get(edge.to)?.push(edge.from)
  }
  const nodeCount = graph.nodes.length
  if (nodeCount === 0 || graph.edges.length === 0) {
    return emptyResult('hubbed', axis)
  }
  const minDegree = Math.max(HUB_MIN_DEGREE,
    Math.ceil(HUB_DEGREE_FACTOR * (2 * graph.edges.length / nodeCount)))
  const hubs = graph.nodes
    .filter((node) => (degree.get(node.id) ?? 0) >= minDegree)
    .sort(byDegree(degree))
  if (hubs.length === 0 || hubs.length > Math.ceil(nodeCount * HUB_MAX_SHARE)) {
    return emptyResult('hubbed', axis)
  }
  const hubIds = new Set(hubs.map((node) => node.id))

  // 每个非中心节点归到连它的那个中心里度数最大的那一簇；一个中心都不连的自成一组，排在最后。
  const clusters = new Map<string, string[]>()
  for (const node of graph.nodes) {
    if (hubIds.has(node.id)) {
      continue
    }
    const mine = (neighbours.get(node.id) ?? [])
      .filter((id) => hubIds.has(id))
      .sort((a, b) => (degree.get(b) ?? 0) - (degree.get(a) ?? 0) || cmp(a, b))
    const key = mine.length > 0 ? mine[0] : ''
    const list = clusters.get(key) ?? []
    list.push(node.id)
    clusters.set(key, list)
  }
  const keys = [...clusters.keys()].sort((a, b) => {
    if (a === '') return 1
    if (b === '') return -1
    return (degree.get(b) ?? 0) - (degree.get(a) ?? 0) || cmp(a, b)
  })
  const groups = keys.map((key) =>
    (clusters.get(key) ?? []).slice().sort((a, b) =>
      cmp(graph.byId.get(a)?.name ?? a, graph.byId.get(b)?.name ?? b) || cmp(a, b)))

  const sizes = new Map(graph.nodes.map((node) => [node.id, { w: node.w, h: node.h }]))
  // 簇内是紧凑网格：沿跨轴铺到 crossLimit 换一行，行距只留一点；簇之间再沿主轴堆叠。
  // 这里不走 placeRanks：那套蛇形折行是给「层」用的，段距按层间通道算，用在簇上会把图面拉成一条走廊。
  const cells: { id: string, cross: number, major: number }[] = []
  let clusterStart = 0
  for (const group of groups) {
    let cursor = 0
    let rowMajor = 0
    for (const id of group) {
      const node = graph.byId.get(id)!
      const crossSize = axis === 'right' ? node.h : node.w
      const majorSize = axis === 'right' ? node.w : node.h
      if (cursor > 0 && cursor + crossSize > crossLimit) {
        clusterStart += rowMajor + GAP_MINOR
        cursor = 0
        rowMajor = 0
      }
      cells.push({ id, cross: cursor, major: clusterStart })
      cursor += crossSize + GAP_MINOR
      rowMajor = Math.max(rowMajor, majorSize)
    }
    clusterStart += rowMajor + GROUP_GAP
  }

  // 字段整体让出中心节点那一列（行）的宽度，中心贴在最外侧。
  const laneSize = Math.max(...hubs.map((node) => (axis === 'right' ? node.h : node.w)))
  const base = MARGIN + laneSize + GAP_MAJOR
  const field: Placement[] = cells.map((cell) => ({
    elementId: cell.id,
    x: Math.round(axis === 'right' ? MARGIN + cell.major : base + cell.cross),
    y: Math.round(axis === 'right' ? base + cell.cross : MARGIN + cell.major),
  }))
  const fieldById = new Map(field.map((placement) => [placement.elementId, placement]))

  // 中心沿主轴对齐到自己邻居的中位位置，再顺序紧凑摆放，避免两个中心叠在一起。
  const wanted = hubs.map((hub) => {
    const adjacent = (neighbours.get(hub.id) ?? [])
      .map((id) => fieldById.get(id))
      .filter((placement): placement is Placement => placement !== undefined)
      .map((placement) => {
        const node = graph.byId.get(placement.elementId)!
        return axis === 'right'
          ? placement.x + node.w / 2
          : placement.y + node.h / 2
      })
      .sort((a, b) => a - b)
    return { hub, want: adjacent.length > 0 ? adjacent[Math.floor(adjacent.length / 2)] : MARGIN }
  }).sort((a, b) => a.want - b.want || (degree.get(b.hub.id) ?? 0) - (degree.get(a.hub.id) ?? 0))

  const hubPlacements: Placement[] = []
  let laneCursor = MARGIN
  for (const entry of wanted) {
    const majorSize = axis === 'right' ? entry.hub.w : entry.hub.h
    const along = Math.max(entry.want - majorSize / 2, laneCursor)
    hubPlacements.push({
      elementId: entry.hub.id,
      x: Math.round(axis === 'right' ? MARGIN + along : MARGIN),
      y: Math.round(axis === 'right' ? MARGIN : MARGIN + along),
    })
    laneCursor = along + majorSize + GAP_MINOR
  }

  const clamped = clampToDocument([...field, ...hubPlacements], sizes, bounds)
  return {
    placements: clamped,
    strategy: 'hubbed',
    axis,
    bands: groups.length,
    extent: extentOf(clamped, sizes),
  }
}

/** 枢纽布局的跨轴宽度候选：按节点总面积开成接近视口比例的方形，再给两档松紧。 */
const HUB_SPREADS = [0.75, 1, 1.35]

function hubCrossLimits(graph: Graph, bounds: { maxX: number; maxY: number }): number[] {
  const area = graph.nodes
    .reduce((sum, node) => sum + (node.w + GAP_MINOR) * (node.h + GAP_MINOR), 0)
  const widest = Math.max(...graph.nodes.map((node) => node.w)) + GAP_MINOR
  const ideal = Math.sqrt(Math.max(area, 1) * TARGET_ASPECT)
  const cap = Math.max(widest, bounds.maxX - MARGIN * 2 - widest)
  return HUB_SPREADS.map((factor) => Math.min(Math.max(ideal * factor, widest), cap))
}

function byDegree(degree: Map<string, number>) {
  return (a: LayoutNode, b: LayoutNode) =>
    (degree.get(b.id) ?? 0) - (degree.get(a.id) ?? 0)
    || cmp(a.name, b.name) || cmp(a.id, b.id)
}

/* ── grouped：按父子归属分块，父在上、子在下成排 ── */

function layoutGrouped(graph: Graph, bounds: { maxX: number; maxY: number }): LayoutResult {
  const parentOf = new Map<string, string>()
  for (const [owner, children] of graph.childrenOf) {
    for (const child of children) {
      parentOf.set(child, owner)
    }
  }
  const roots = graph.nodes.filter((node) => !parentOf.has(node.id)).map((node) => node.id)

  const blocks = new Map<string, Slot>()
  const measuring = new Set<string>()
  const measure = (id: string): Slot => {
    const cached = blocks.get(id)
    if (cached) {
      return cached
    }
    const node = graph.byId.get(id)!
    // 父链成环（脏数据）时把这一支当叶子，递归靠 measuring 集合断掉。
    const children = measuring.has(id) ? [] : (graph.childrenOf.get(id) ?? [])
    measuring.add(id)
    const childSlots = children.map(measure)
    const shelves = childSlots.length === 0
      ? []
      : shelfSlots(childSlots, targetWidth(childSlots, GROUP_GAP, bounds), GROUP_GAP)
    measuring.delete(id)
    if (shelves.length === 0) {
      const leaf = { id, width: node.w, height: node.h }
      blocks.set(id, leaf)
      return leaf
    }
    const width = Math.max(...shelves.map((shelf) => shelfWidth(shelf, GROUP_GAP)))
    const height = shelves.reduce((sum, shelf) => sum + Math.max(...shelf.map((slot) => slot.height)), 0)
      + (shelves.length - 1) * GAP_MAJOR
    const block = { id, width: Math.max(node.w, width), height: node.h + GAP_MAJOR + height }
    blocks.set(id, block)
    return block
  }

  for (const root of roots) {
    measure(root)
  }
  // 顶层块 = 无父的元素 + 因成环父链而没被任何顶层块罩住的元素。
  const covered = new Set<string>()
  const collect = (id: string) => {
    if (covered.has(id)) {
      return
    }
    covered.add(id)
    for (const child of graph.childrenOf.get(id) ?? []) {
      collect(child)
    }
  }
  const topLevel = [...roots]
  roots.forEach(collect)
  for (const node of graph.nodes) {
    if (!covered.has(node.id)) {
      measure(node.id)
      topLevel.push(node.id)
      collect(node.id)
    }
  }

  // 顶层块成排的宽度上限：宁可多折几排，也不要铺成一条四十块宽、只能横向拖的长带。
  const topSlots = topLevel.map((id) => blocks.get(id)!)
  const shelves = shelfSlots(topSlots, targetWidth(topSlots, GROUP_GAP * 2, bounds), GROUP_GAP * 2)

  const placements: Placement[] = []
  const sizes = new Map<string, { w: number; h: number }>()
  const placed = new Set<string>()
  const place = (id: string, x: number, y: number) => {
    if (placed.has(id)) {
      return
    }
    placed.add(id)
    const node = graph.byId.get(id)!
    sizes.set(id, { w: node.w, h: node.h })
    placements.push({ elementId: id, x: Math.round(x), y: Math.round(y) })
    const children = (graph.childrenOf.get(id) ?? []).filter((child) => !placed.has(child))
    if (children.length === 0) {
      return
    }
    let rowY = y + node.h + GAP_MAJOR
    const childSlots = children.map(measure)
    for (const shelf of shelfSlots(childSlots, targetWidth(childSlots, GROUP_GAP, bounds), GROUP_GAP)) {
      const width = shelfWidth(shelf, GROUP_GAP)
      let cursor = x + (Math.max(width, node.w) - width) / 2
      for (const slot of shelf) {
        place(slot.id, cursor, rowY)
        cursor += slot.width + GROUP_GAP
      }
      rowY += Math.max(...shelf.map((slot) => slot.height)) + GAP_MAJOR
    }
  }

  let shelfY = MARGIN
  for (const shelf of shelves) {
    let cursor = MARGIN
    for (const slot of shelf) {
      place(slot.id, cursor, shelfY)
      cursor += slot.width + GROUP_GAP * 2
    }
    shelfY += Math.max(...shelf.map((slot) => slot.height)) + GAP_MAJOR
  }
  // 兜底：递归没落位的元素（只可能是成环父链）按顺序补在下方，元素一个都不能丢。
  for (const node of graph.nodes) {
    if (!placed.has(node.id)) {
      place(node.id, MARGIN, shelfY)
      shelfY += node.h + GAP_MAJOR
    }
  }
  const clamped = clampToDocument(placements, sizes, bounds)
  return {
    placements: clamped,
    strategy: 'grouped',
    axis: 'down',
    bands: shelves.length,
    extent: extentOf(clamped, sizes),
  }
}

/**
 * 成排的宽度目标：总面积 S 下取宽 = √(S·目标比例)，让每一块自然铺成接近视口的形状，
 * 而不是固定 1080 宽——四十个节点的包会被拉成一条只能横向拖的长带。
 */
function targetWidth(slots: { width: number, height: number }[], gap: number, bounds: { maxX: number; maxY: number }): number {
  if (slots.length === 0) {
    return 1
  }
  const area = slots.reduce((sum, slot) => sum + (slot.width + gap) * (slot.height + gap), 0)
  const widest = Math.max(...slots.map((slot) => slot.width)) + gap
  const ideal = Math.sqrt(Math.max(area, 1) * TARGET_ASPECT)
  return Math.min(Math.max(ideal, widest), Math.max(1, bounds.maxX - MARGIN * 2))
}

/** 把分块塞进不超过 limit 宽的几排。 */
function shelfSlots<T extends { width: number }>(slots: T[], limit: number, gap: number): T[][] {
  const rows: T[][] = []
  let row: T[] = []
  let width = 0
  for (const slot of slots) {
    const next = row.length === 0 ? slot.width : width + gap + slot.width
    if (row.length > 0 && next > limit) {
      rows.push(row)
      row = [slot]
      width = slot.width
    } else {
      row.push(slot)
      width = next
    }
  }
  if (row.length > 0) {
    rows.push(row)
  }
  return rows
}

function shelfWidth<T extends { width: number }>(slots: T[], gap: number): number {
  return slots.reduce((sum, slot) => sum + slot.width, 0) + Math.max(0, slots.length - 1) * gap
}

/* ── swimlane：活动分区并排成竖直泳道，动作归位到所属泳道内部 ── */

const LANE_PAD_X = 18
const LANE_PAD_TOP = 16
const LANE_PAD_BOTTOM = 22
// 泳道连体成一张表：列间零间隙，相邻泳道的边框重合即共享竖线，
// 标题栏底边连成整行横线，外框由最左/最右/顶/底边拼成（UML 泳道标准画法）。
const LANE_GAP = 0
const LANE_MEMBER_GAP = 30
const LANE_MIN_WIDTH = 200
const LANE_MIN_HEIGHT = 240
const RESIDUAL_GAP = 36

function swimlaneMemberships(graph: Graph) {
  const partitionIds = new Set(graph.nodes.filter((node) => isPartitionType(node.type)).map((node) => node.id))
  // 顶层泳道：所有者不是图上另一个分区的分区。嵌套分区收进祖先泳道当成员。
  const lanes = graph.nodes.filter((node) =>
    isPartitionType(node.type) && !(node.ownerId && partitionIds.has(node.ownerId)))
  const laneIds = new Set(lanes.map((node) => node.id))

  // 把一个分区解析到它所属的顶层泳道（自身即泳道则返回自身）。
  const laneForPartition = (partitionId: string): string | null => {
    let cur: string | null = partitionId
    const guard = new Set<string>()
    while (cur && !guard.has(cur)) {
      guard.add(cur)
      if (laneIds.has(cur)) {
        return cur
      }
      cur = graph.byId.get(cur)?.ownerId ?? null
    }
    return null
  }

  // 归属优先看所有权链（动作建在分区下），沿父链找到顶层泳道。
  const laneOf = new Map<string, string>()
  for (const node of graph.nodes) {
    if (laneIds.has(node.id)) {
      continue
    }
    let cur = node.ownerId
    const guard = new Set<string>()
    while (cur && !guard.has(cur)) {
      guard.add(cur)
      if (laneIds.has(cur)) {
        laneOf.set(node.id, cur)
        break
      }
      cur = graph.byId.get(cur)?.ownerId ?? null
    }
  }
  const memberships = new Map<string, string[]>()
  for (const [id, lane] of laneOf) memberships.set(id, [lane])
  // 所有权优先。网格另外保留关系声明的归属，以便同一动作同时落在行与列。
  for (const edge of graph.edges) {
    if (edge.type !== 'partition') {
      continue
    }
    const fromPart = partitionIds.has(edge.from)
    const toPart = partitionIds.has(edge.to)
    if (fromPart === toPart) continue
    const memberId = fromPart ? edge.to : edge.from
    const lane = laneForPartition(fromPart ? edge.from : edge.to)
    if (!lane) continue
    const values = memberships.get(memberId) ?? []
    if (!values.includes(lane)) memberships.set(memberId, [...values, lane])
  }

  return { lanes, laneIds, memberships }
}

/** Reuse the whole activity's ranks while keeping partition frames and fixed symbols in place. */
export function layoutSelectedSwimlanes(
  input: LayoutInput, original: ReadonlyMap<string, LayoutRect>, moving: ReadonlySet<string>,
): Placement[] | null {
  const graph = prepare(input)
  const { laneIds, memberships } = swimlaneMemberships(graph)
  const grid = input.swimlaneLayout === 'grid'
  const horizontal = input.swimlaneLayout === 'horizontal'
  const columns = grid ? input.swimlaneColumns ?? new Set<string>() : new Set<string>()
  const rankOf = new Map(rankNodes(graph).flatMap((nodes, rank) => nodes.map(id => [id, rank] as const)))
  const ids = orderMembers(graph, [...moving].filter(id => graph.byId.has(id) && !isPartitionType(graph.byId.get(id)!.type)), rankOf)
  const movingIds = new Set(ids)
  const fixed = [...original].filter(([id]) => !movingIds.has(id))
  const partitionBoundary = Math.max(0, ...[...laneIds].map(id => {
    const rect = original.get(id)
    return rect ? (horizontal ? rect.y + rect.h : rect.x + rect.w) : 0
  }))
  const results: Placement[] = []
  const occupied = fixed.filter(([id]) => !laneIds.has(id)).map(([, rect]) => rect)
  const overlaps = (a: LayoutRect, b: LayoutRect, gap = 8) =>
    a.x + a.w + gap > b.x && b.x + b.w + gap > a.x && a.y + a.h + gap > b.y && b.y + b.h + gap > a.y
  const flowOf = (rect: LayoutRect) => horizontal ? rect.x + rect.w / 2 : rect.y + rect.h / 2
  const trackEnd = (rect: LayoutRect) => horizontal ? rect.x + rect.w : rect.y + rect.h
  const comparison = [...original].filter(([id]) => !laneIds.has(id) && rankOf.has(id))
  const flowStart = Math.min(Infinity, ...comparison.map(([, rect]) => flowOf(rect)))
  const flowEnd = Math.max(0, ...comparison.map(([, rect]) => flowOf(rect)))
  const lastRank = Math.max(1, ...rankOf.values())
  let progressed = -Infinity
  let previousRank = -1
  let currentTrackEnd = -Infinity

  for (const id of ids) {
    const size = graph.byId.get(id)!
    const membership = memberships.get(id) ?? []
    const rowId = membership.find(lane => !columns.has(lane))
    const colId = membership.find(lane => columns.has(lane))
    const lane = rowId ? original.get(rowId) : undefined
    const col = colId ? original.get(colId) : undefined
    const start = original.get(id)
    const rank = rankOf.get(id) ?? 0
    if (rank > previousRank) {
      progressed = Math.max(progressed, currentTrackEnd)
      previousRank = rank
    }
    const columnEnd = grid && lane ? Math.max(lane.x + SWIMLANE_SIDE_HEADER, ...[...columns].map(columnId => {
      const rect = original.get(columnId)
      return rect ? rect.x + rect.w : 0
    })) : 0
    const left = lane ? (horizontal ? lane.x + SWIMLANE_SIDE_HEADER : grid ? col?.x ?? columnEnd : lane.x) + 8
      : horizontal ? 0 : partitionBoundary + 12
    const right = lane ? Math.min(lane.x + lane.w, col ? col.x + col.w : Infinity) - 8 : input.bounds.maxX
    const top = lane ? lane.y + (horizontal || grid ? 8 : SWIMLANE_HEADER + 8) : horizontal ? partitionBoundary + 12 : 0
    const bottom = lane ? lane.y + lane.h - 8 : input.bounds.maxY
    if (right - left < size.w || bottom - top < size.h) return null

    const preferredFlow = Number.isFinite(flowStart) ? flowStart + (flowEnd - flowStart) * rank / lastRank
      : horizontal ? left + size.w / 2 : top + size.h / 2
    const preferredX = horizontal ? preferredFlow - size.w / 2 : lane ? (left + right - size.w) / 2 : start?.x ?? left
    const preferredY = horizontal ? lane ? (top + bottom - size.h) / 2 : start?.y ?? top : preferredFlow - size.h / 2
    const clampValue = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value))
    const inCell = occupied.filter(rect => overlaps({ x: left, y: top, w: right - left, h: bottom - top }, rect, 0))
    const candidates = (desired: number, lo: number, hi: number, coordinates: number[]) => [...new Set(
      [desired, lo, hi, ...coordinates].map(value => clampValue(value, lo, hi)),
    )].sort((a, b) => Math.abs(a - desired) - Math.abs(b - desired)).slice(0, 32)
    const xs = candidates(preferredX, left, right - size.w, inCell.flatMap(rect => [rect.x + rect.w + 10, rect.x - size.w - 10]))
    const ys = candidates(preferredY, top, bottom - size.h, inCell.flatMap(rect => [rect.y + rect.h + 10, rect.y - size.h - 10]))
    let best: LayoutRect | undefined
    let cost = Infinity
    for (const x of xs) for (const y of ys) {
      const rect = { x, y, w: size.w, h: size.h }
      if (inCell.some(other => overlaps(rect, other))) continue
      const progression = horizontal ? x : y
      const backward = !grid && Number.isFinite(progressed) ? Math.max(0, progressed + 10 - progression) : 0
      const score = Math.abs(x - preferredX) + Math.abs(y - preferredY) + 5 * backward
      if (score < cost) { best = rect; cost = score }
    }
    if (!best) return null
    occupied.push(best)
    currentTrackEnd = Math.max(currentTrackEnd, trackEnd(best))
    results.push({ elementId: id, x: best.x, y: best.y })
  }
  return results
}

/**
 * 泳道排布：顶层活动分区一人一条竖直泳道，自左向右并排、顶端对齐；
 * 属于某泳道的动作（所有权落在该分区，或经 partition 关系挂到该分区）自上而下
 * 排进泳道内部，泳道宽高随内容撑大。没有归属的节点收进最右侧一列，一个都不丢。
 * 泳道尺寸随记法一并写入（Placement.w/h），渲染才能把动作真正罩在泳道里。
 */
function layoutSwimlane(
  graph: Graph, bounds: { maxX: number; maxY: number }, header = SWIMLANE_HEADER, columns?: ReadonlySet<string>,
): LayoutResult {
  const { lanes, laneIds, memberships } = swimlaneMemberships(graph)

  const membersOf = new Map<string, string[]>(lanes.map((lane) => [lane.id, []]))
  const residual: string[] = []
  for (const node of graph.nodes) {
    if (laneIds.has(node.id)) {
      continue
    }
    const lane = memberships.get(node.id)?.[0]
    if (lane) {
      membersOf.get(lane)?.push(node.id)
    } else {
      residual.push(node.id)
    }
  }

  const nameOrder = (a: string, b: string) =>
    (graph.nameOrder === 'desc' ? -1 : 1) * cmp(graph.byId.get(a)?.name ?? a, graph.byId.get(b)?.name ?? b) || cmp(a, b)
  const orderedLanes = [...lanes].sort((a, b) => nameOrder(a.id, b.id))

  // 泳道内的先后需要看「整张图」的控制流：泳道图的控制流恰恰在泳道之间来回穿梭，
  // 只看泳道内部会一条边都没有。先对全图分层取层号，泳道内按全局层号自上而下排。
  const rankOf = new Map<string, number>()
  rankNodes(graph).forEach((group, rank) => {
    for (const id of group) {
      rankOf.set(id, rank)
    }
  })

  if (columns) return layoutSwimlaneGrid(graph, bounds, orderedLanes, columns, memberships, rankOf)
  if (graph.nameOrder === 'none') {
    const firstRanks = new Map(orderedLanes.map(lane =>
      [lane.id, Math.min(Infinity, ...(membersOf.get(lane.id) ?? []).map(id => rankOf.get(id) ?? 0))]))
    orderedLanes.sort((a, b) => (firstRanks.get(a.id)! - firstRanks.get(b.id)!) || nameOrder(a.id, b.id))
  }

  // Every lane shares the same flow ranks. An empty slot keeps a cross-lane step from jumping backward.
  const slotsByLane = new Map<string, Map<number, string[]>>()
  const maxHeightByRank = new Map<number, number>()
  for (const [laneId, ids] of [...membersOf, ['', residual] as const]) {
    const slots = new Map<number, string[]>()
    for (const id of orderMembers(graph, ids, rankOf)) {
      const rank = rankOf.get(id) ?? 0
      const slot = slots.get(rank) ?? []
      slot.push(id)
      slots.set(rank, slot)
    }
    slotsByLane.set(laneId, slots)
    for (const [rank, ids] of slots) {
      const height = ids.reduce((sum, id) => sum + graph.byId.get(id)!.h, 0) + (ids.length - 1) * LANE_MEMBER_GAP
      maxHeightByRank.set(rank, Math.max(maxHeightByRank.get(rank) ?? 0, height))
    }
  }
  let contentEnd = MARGIN + header + LANE_PAD_TOP
  const rankY = new Map<number, number>()
  for (const [rank, height] of [...maxHeightByRank].sort(([a], [b]) => a - b)) {
    rankY.set(rank, contentEnd)
    contentEnd += height + LANE_MEMBER_GAP + 12
  }
  const laneHeight = Math.max(LANE_MIN_HEIGHT, contentEnd - MARGIN + LANE_PAD_BOTTOM)
  const laneWidth = new Map<string, number>()
  for (const lane of orderedLanes) {
    const members = membersOf.get(lane.id) ?? []
    const widest = members.reduce((max, id) => Math.max(max, graph.byId.get(id)?.w ?? 0), 0)
    laneWidth.set(lane.id, Math.max(LANE_MIN_WIDTH, widest + LANE_PAD_X * 2))
  }

  const placements: Placement[] = []
  const sizes = new Map<string, { w: number; h: number }>()
  let cursorX = MARGIN
  const placeMembers = (laneId: string, x: number, width?: number) => {
    for (const [rank, ids] of slotsByLane.get(laneId) ?? []) {
      let y = rankY.get(rank)!
      for (const id of ids) {
        const { w, h } = graph.byId.get(id)!
        placements.push({ elementId: id, x: width === undefined ? x : x + (width - w) / 2, y })
        sizes.set(id, { w, h })
        y += h + LANE_MEMBER_GAP
      }
    }
  }
  for (const lane of orderedLanes) {
    const width = laneWidth.get(lane.id) ?? LANE_MIN_WIDTH
    placements.push({ elementId: lane.id, x: cursorX, y: MARGIN, w: width, h: laneHeight })
    sizes.set(lane.id, { w: width, h: laneHeight })
    placeMembers(lane.id, cursorX, width)
    cursorX += width + LANE_GAP
  }

  // 无归属节点：表框右侧另起一列自上而下，不与泳道重叠。
  placeMembers('', cursorX + RESIDUAL_GAP)

  const clamped = clampToDocument(placements, sizes, bounds)
  return {
    placements: clamped,
    strategy: 'swimlane',
    axis: 'down',
    bands: orderedLanes.length,
    extent: extentOf(clamped, sizes),
  }
}

function layoutSwimlaneGrid(
  graph: Graph, bounds: LayoutInput['bounds'], lanes: LayoutNode[], columns: ReadonlySet<string>,
  memberships: ReadonlyMap<string, string[]>, rankOf: Map<string, number>,
): LayoutResult {
  const rowLanes = lanes.filter(lane => !columns.has(lane.id))
  // Imported or stale settings can leave every lane designated as a column.
  if (!rowLanes.length && lanes.length) rowLanes.push(lanes[0])
  const rowIds = new Set(rowLanes.map(lane => lane.id))
  const columnLanes = lanes.filter(lane => !rowIds.has(lane.id))
  const columnIds = columnLanes.map(lane => lane.id)
  const laneIds = new Set(lanes.map(lane => lane.id))
  const cells = new Map<string, Map<string, string[]>>()
  const residual: string[] = []
  let unassignedColumn = !columnIds.length
  for (const { id } of graph.nodes) {
    if (laneIds.has(id)) continue
    const assigned = memberships.get(id) ?? []
    const row = assigned.find(lane => rowIds.has(lane))
    if (!row) {
      residual.push(id)
      continue
    }
    const col = assigned.find(lane => columnIds.includes(lane)) ?? ''
    if (!col) unassignedColumn = true
    const rowCells = cells.get(row) ?? new Map<string, string[]>()
    cells.set(row, rowCells)
    const members = rowCells.get(col) ?? []
    members.push(id)
    rowCells.set(col, members)
  }

  const placements: Placement[] = []
  const sizes = new Map<string, { w: number; h: number }>()
  const add = (id: string, x: number, y: number, size: { w: number; h: number }, lane = false) => {
    placements.push({ elementId: id, x, y, ...(lane ? { w: size.w, h: size.h } : {}) })
    sizes.set(id, size)
  }
  let right = MARGIN + SWIMLANE_SIDE_HEADER
  const slots = (unassignedColumn ? [...columnIds, ''] : columnIds).map(id => {
    const w = rowLanes.reduce((width, row) => (cells.get(row.id)?.get(id) ?? [])
      .reduce((max, member) => Math.max(max, graph.byId.get(member)!.w + 2 * LANE_PAD_X), width), LANE_MIN_WIDTH)
    const slot = { id, x: right, w }
    right += w
    if (id) add(id, slot.x, MARGIN, { w, h: SWIMLANE_HEADER }, true)
    return slot
  })
  let y = MARGIN + SWIMLANE_HEADER
  for (const row of rowLanes) {
    let height = 120
    for (const { id, x, w } of slots) {
      let memberY = y + LANE_PAD_TOP
      for (const member of orderMembers(graph, cells.get(row.id)?.get(id) ?? [], rankOf)) {
        const size = graph.byId.get(member)!
        add(member, x + (w - size.w) / 2, memberY, size)
        memberY += size.h + LANE_MEMBER_GAP
      }
      height = Math.max(height, memberY - y - LANE_MEMBER_GAP + LANE_PAD_BOTTOM)
    }
    add(row.id, MARGIN, y, { w: right - MARGIN, h: height }, true)
    y += height
  }
  let residualY = MARGIN
  for (const id of orderMembers(graph, residual, rankOf)) {
    const size = graph.byId.get(id)!
    add(id, right + RESIDUAL_GAP, residualY, size)
    residualY += size.h + LANE_MEMBER_GAP
  }
  const clamped = clampToDocument(placements, sizes, bounds)
  return { placements: clamped, strategy: 'swimlane', axis: 'down', bands: rowLanes.length, extent: extentOf(clamped, sizes) }
}

/** 泳道内成员次序：按全图控制流层号自上而下；同层（并行分支）按名字定序，保证稳定。 */
function orderMembers(graph: Graph, ids: string[], rankOf: Map<string, number>): string[] {
  const nameOrder = (a: string, b: string) =>
    (graph.nameOrder === 'desc' ? -1 : 1) * cmp(graph.byId.get(a)?.name ?? a, graph.byId.get(b)?.name ?? b) || cmp(a, b)
  return [...ids].sort((a, b) => (rankOf.get(a) ?? 0) - (rankOf.get(b) ?? 0) || nameOrder(a, b))
}

/* ── 收尾：范围钳制 ── */

function extentOf(placements: Placement[], sizes: Map<string, { w: number; h: number }>):
  { width: number; height: number } {
  let maxX = 0
  let maxY = 0
  for (const placement of placements) {
    const size = sizes.get(placement.elementId) ?? { w: 0, h: 0 }
    maxX = Math.max(maxX, placement.x + size.w)
    maxY = Math.max(maxY, placement.y + size.h)
  }
  return { width: maxX + MARGIN, height: maxY + MARGIN }
}

/**
 * 钳进文档范围：服务端按同一组边界校验，超范围整条命令会被拒。
 * 极端密集的图宁可压一点间距，也不能让一次排布失败。
 */
function clampToDocument(
  placements: Placement[],
  sizes: Map<string, { w: number; h: number }>,
  bounds: { maxX: number; maxY: number },
): Placement[] {
  return placements.map((placement) => {
    const size = sizes.get(placement.elementId) ?? { w: 0, h: 0 }
    const clamped: Placement = {
      elementId: placement.elementId,
      x: Math.round(Math.min(Math.max(placement.x, 0), Math.max(0, bounds.maxX - size.w))),
      y: Math.round(Math.min(Math.max(placement.y, 0), Math.max(0, bounds.maxY - size.h))),
    }
    // 泳道等携带尺寸的排布结果，钳制后仍要把宽高带回去。
    if (placement.w !== undefined) {
      clamped.w = placement.w
    }
    if (placement.h !== undefined) {
      clamped.h = placement.h
    }
    return clamped
  })
}
