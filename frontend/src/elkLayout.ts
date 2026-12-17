import Elk, { type ElkNode } from 'elkjs/lib/elk-api'
import ElkWorker from 'elkjs/lib/elk-worker.min.js?worker'
import { ROUTE_SHAPE_CLEARANCE } from './edgeRouting'
import { compareLayoutNames, diagramLayoutEdges, isBehaviorLayout, isLayoutEntry, type LayoutInput, type Placement } from './layout'
import { isRequirementHierarchyRelation, relationshipCaption, shapeOf, simplifyRoute, textWidth, wrapLabel, type RoutePoint } from './notation'

interface LayeredResult {
  placements: Placement[]
  routes: Map<string, RoutePoint[]>
}

export function createLayeredLayout() {
  const worker = new ElkWorker()
  const elk = new Elk({ algorithms: ['layered'], workerFactory: () => worker })
  const run = async (graph: ElkNode, direction: string) => {
    let interrupt: (error: Error) => void = () => {}
    const interrupted = new Promise<never>((_, reject) => { interrupt = reject })
    const failed = (event: ErrorEvent) => interrupt(new Error(event.message || 'ELK worker failed'))
    worker.addEventListener('error', failed, { once: true })
    const deadline = setTimeout(() => interrupt(new Error('ELK layout timed out')), 45000)
    try {
      return await Promise.race([
        elk.layout(graph, { layoutOptions: { 'elk.direction': direction.toUpperCase() } }),
        interrupted,
      ])
    } finally {
      clearTimeout(deadline)
      worker.removeEventListener('error', failed)
    }
  }
  return {
    close: () => elk.terminateWorker(),
    async layout(input: LayoutInput): Promise<LayeredResult | null> {
      const order = input.nameOrder === 'desc' ? -1 : 1
      const kind = input.diagramKind ?? ''
      const behavior = isBehaviorLayout(kind)
      const semanticSpacing = behavior || kind === 'pkg' || kind === 'req'
      const children = [...input.elements]
        .sort((a, b) => (behavior ? Number(isLayoutEntry(b)) - Number(isLayoutEntry(a)) : 0)
          || order * compareLayoutNames(a.name, b.name) || compareLayoutNames(a.id, b.id))
        .map((element) => {
          const measured = input.sizeOf?.(element.id)
          return {
            id: `node:${element.id}`,
            width: measured?.w ?? input.nodeSize.width,
            height: measured?.h ?? input.nodeSize.height,
          }
        })
      const reversed = new Set<string>()
      const layoutEdges = diagramLayoutEdges(input)
      const requirements = new Set(input.elements.filter(element => shapeOf(element.type) === 'requirement').map(element => element.id))
      const preferTopDown = kind === 'req' && layoutEdges.some(({ from, to, type }) =>
        from !== to && requirements.has(from) && requirements.has(to) && isRequirementHierarchyRelation(type))
      const edges = layoutEdges
        .sort((a, b) => (a.relation?.id ?? a.to).localeCompare(b.relation?.id ?? b.to))
        .map(({ from, to, type, tier, relation }) => {
          if (relation && from !== relation.sourceId) reversed.add(relation.id)
          const label = relation ? wrapLabel(relationshipCaption(relation.type, relation.name, kind), 164, 10.5, 1)[0] : ''
          const priority = type === 'containment' ? 8 : ['controlflow', 'transition'].includes(type) ? 6 : tier
          return {
            id: relation ? `edge:${relation.id}` : `owner:${to}`,
            sources: [`node:${from}`],
            targets: [`node:${to}`],
            ...(semanticSpacing ? { layoutOptions: { 'elk.layered.priority.direction': String(priority) } } : {}),
            ...(label && relation ? { labels: [{ id: `label:${relation.id}`, text: label, width: textWidth(label, 10.5) + 12, height: 17 }] } : {}),
          }
        })
      const graph: ElkNode = {
        id: 'diagram-layout',
        children,
        edges,
        layoutOptions: {
          'elk.algorithm': 'layered',
          'elk.edgeRouting': 'ORTHOGONAL',
          'elk.padding': '[top=76,left=36,bottom=36,right=36]',
          'elk.spacing.nodeNode': semanticSpacing ? '44' : '24',
          'elk.layered.spacing.nodeNodeBetweenLayers': semanticSpacing ? '84' : '50',
          'elk.spacing.componentComponent': '44',
          'elk.spacing.edgeNode': String(ROUTE_SHAPE_CLEARANCE),
          'elk.layered.spacing.edgeNodeBetweenLayers': String(ROUTE_SHAPE_CLEARANCE),
          'elk.layered.spacing.edgeEdgeBetweenLayers': semanticSpacing ? '16' : '12',
          'elk.layered.cycleBreaking.strategy': behavior ? 'DFS_NODE_ORDER' : 'GREEDY_MODEL_ORDER',
          ...(behavior ? { 'elk.layered.feedbackEdges': 'true' } : {}),
          ...(input.nameOrder && input.nameOrder !== 'none' ? {
            'elk.layered.considerModelOrder.strategy': 'NODES_AND_EDGES',
            'elk.layered.crossingMinimization.forceNodeModelOrder': 'true',
          } : {}),
        },
      }
      const directions = input.direction && input.direction !== 'auto' ? [input.direction]
        : behavior || kind === 'req' ? ['down', 'right'] : ['right', 'down']
      let best: LayeredResult | null = null
      let bestScore = Number.POSITIVE_INFINITY
      for (const direction of directions) {
        const result = await run(graph, direction)
        if (!result.children || result.children.length !== children.length) continue
        const placements: Placement[] = []
        for (const child of result.children) {
          const { x, y, width, height } = child
          if (x === undefined || y === undefined || width === undefined || height === undefined
            || !Number.isFinite(x) || !Number.isFinite(y) || x < 0 || y < 0
            || x + width > input.bounds.maxX || y + height > input.bounds.maxY) continue
          placements.push({ elementId: child.id.slice('node:'.length), x, y })
        }
        if (placements.length !== children.length) continue
        const routes = new Map<string, RoutePoint[]>()
        for (const edge of result.edges ?? []) {
          if (!edge.id.startsWith('edge:')) continue
          const section = edge.sections?.[0]
          if (!section || edge.sections?.length !== 1) continue
          const route = simplifyRoute([section.startPoint, ...(section.bendPoints ?? []), section.endPoint])
          if (route.length < 2 || route.length > 256 || route.some(({ x, y }) =>
            !Number.isFinite(x) || !Number.isFinite(y) || x < 0 || y < 0
            || x > input.bounds.maxX || y > input.bounds.maxY)) continue
          const id = edge.id.slice('edge:'.length)
          routes.set(id, reversed.has(id) ? route.reverse() : route)
        }
        if (preferTopDown && direction === 'down') return { placements, routes }
        const width = Math.max(result.width ?? 1, 1)
        const height = Math.max(result.height ?? 1, 1)
        const score = routeConflictCost(routes) + Math.abs(Math.log(width / height)) * 2
          + Math.sqrt(width * height) / 1000 + (direction === 'right' && (behavior || kind === 'req') ? 0.75 : 0)
        if (score < bestScore) {
          best = { placements, routes }
          bestScore = score
        }
      }
      return best
    },
  }
}

/** 对实际折线评分。线路相交比图面比例重要，共线重叠也会降低可读性。 */
function routeConflictCost(routes: Map<string, RoutePoint[]>): number {
  if (routes.size > 320) return 0
  const segments = [...routes.values()].flatMap((route, edge) => route.slice(1).map((b, index) => {
    const a = route[index]
    const horizontal = Math.abs(a.y - b.y) < 0.01
    const start = horizontal ? Math.min(a.x, b.x) : Math.min(a.y, b.y)
    const end = horizontal ? Math.max(a.x, b.x) : Math.max(a.y, b.y)
    return { edge, horizontal, start, end, fixed: horizontal ? a.y : a.x }
  }))
  let cost = 0
  for (let i = 0; i < segments.length; i += 1) {
    for (let j = i + 1; j < segments.length; j += 1) {
      const a = segments[i]
      const b = segments[j]
      if (a.edge === b.edge) continue
      if (a.horizontal === b.horizontal) {
        const overlap = Math.min(a.end, b.end) - Math.max(a.start, b.start)
        if (Math.abs(a.fixed - b.fixed) < 0.01 && overlap > 0) cost += 2 + overlap / 100
      } else if (a.start < b.fixed && b.fixed < a.end && b.start < a.fixed && a.fixed < b.end) {
        cost += 10
      }
    }
  }
  return cost
}
