import type { Diagram, ModelElement, Notation, Relationship, StyleMap } from './types'
import { controlSizeOf, ellipseRoutePoint, interfaceCircleBox, interfaceRoutePoint, isBackdropShape, nearestRouteAnchor,
  readLayoutRoute, readRoute, reattachRoute, routeAnchored, shapeOf, type RoutePoint, type RouteRect } from './notation'
import type { DiagramEdge, RoutingNode } from './edgeRouting'
import { relationStyleOf, shapeVariantOf } from './diagramStyle'
import { fieldStackObstacles, fieldStacks } from './fieldStacks'
import { METRICS } from './shapeStyle'

export type CanvasPosition = RouteRect & { element: ModelElement; style: StyleMap }
const INTERFACE_NAME_CORNERS = ['lowerRight', 'upperRight', 'lowerLeft', 'upperLeft'] as const
type InterfaceNameCorner = (typeof INTERFACE_NAME_CORNERS)[number]
export type InterfaceNamePlacement = 'above' | 'below' | InterfaceNameCorner

export function diagramRelationshipMembership(diagrams: readonly Diagram[]) {
  const byDiagram = new Map<string, Set<string>>()
  const assigned = new Set<string>()
  for (const { id, relationshipIds } of diagrams) {
    if (!relationshipIds?.length) continue
    byDiagram.set(id, new Set(relationshipIds))
    for (const relationshipId of relationshipIds) assigned.add(relationshipId)
  }

  return (diagramId: string, relationshipId: string): boolean => {
    const listed = byDiagram.get(diagramId)
    // 没有显式引用的旧图按端点推导。新建关系尚无图引用，也继续按端点显示。
    return !listed || listed.has(relationshipId) || !assigned.has(relationshipId)
  }
}

export function diagramRouteRect(position: RouteRect & { element: ModelElement }): RouteRect {
  const shape = shapeOf(position.element.type)
  if (shape === 'interface') return interfaceCircleBox(position)
  if (shape !== 'port' && shape !== 'flowport') return position
  const size = METRICS.portSize
  return { x: position.x + (position.w - size) / 2, y: position.y + (position.h - size) / 2, w: size, h: size }
}

export function diagramRoutingNodes(
  kind: string,
  positions: CanvasPosition[],
): RoutingNode[] {
  const stacks = fieldStacks(kind, positions)
  const footprints = fieldStackObstacles(stacks)
  const headers = new Map(stacks.map(({ header, bounds }) => [header.element.id, bounds]))
  return positions.map((position) => {
    const shape = shapeOf(position.element.type)
    const variant = shapeVariantOf(position.element.type, position.style)
    const { x, y, w, h } = diagramRouteRect(position)
    return {
      id: position.element.id,
      rect: headers.get(position.element.id) ?? { x, y, w, h },
      footprint: footprints.get(position.element.id),
      avoid: !isBackdropShape(shape) && shape !== 'package' && shape !== 'frame' && variant !== 'layer' && variant !== 'container',
    }
  })
}

export function ownershipLinksFor(positions: ReadonlyMap<string, CanvasPosition>, relationships: Relationship[]) {
  const links = new Set<string>()
  for (const { sourceId, targetId } of relationships) {
    if (positions.get(sourceId)?.element.ownerId === targetId) links.add(sourceId)
    if (positions.get(targetId)?.element.ownerId === sourceId) links.add(targetId)
  }
  return links
}

export function detachedDiagramPorts(items: CanvasPosition[], byId: ReadonlyMap<string, CanvasPosition>, ownershipLinks: ReadonlySet<string>): DiagramEdge[] {
  return items.flatMap((position): DiagramEdge[] => {
    const { element } = position
    const shape = shapeOf(element.type)
    if ((shape !== 'port' && shape !== 'flowport') || !element.ownerId || ownershipLinks.has(element.id)) return []
    const owner = byId.get(element.ownerId)
    if (!owner) return []
    const port = diagramRouteRect(position)
    const detached = port.x > owner.x + owner.w || port.x + port.w < owner.x
      || port.y > owner.y + owner.h || port.y + port.h < owner.y
    return detached ? [{ id: '\u0000port:' + element.id, sourceId: element.ownerId, targetId: element.id }] : []
  })
}

export function diagramPositions(visibleElements: ModelElement[], notations: Notation[], activeDiagramId: string, nodeSize: { width: number; height: number }): CanvasPosition[] {
  const paintOrder = (element: ModelElement, style: StyleMap) => {
    const variant = shapeVariantOf(element.type, style)
    if (variant === 'layer' || isBackdropShape(shapeOf(element.type))) return 0
    return variant === 'container' ? 1 : 2
  }
  const byElement = new Map(
    notations
      .filter((notation) => notation.diagramId === activeDiagramId)
      .map((notation) => [notation.elementId, notation]),
  )
  return visibleElements.map((element, index) => {
    const notation = byElement.get(element.id)
    const glyph = controlSizeOf(element.type)
    const oldW = notation?.width ?? nodeSize.width
    const oldH = notation?.height ?? nodeSize.height
    // 控制节点图形用规范尺寸；旧的大框记法按中心居中收缩，图形不会漂到旧框角落。
    const baseX = (notation?.x ?? 36 + (index % 3) * 196) + (glyph && notation ? (oldW - glyph.w) / 2 : 0)
    const baseY = (notation?.y ?? 36 + Math.floor(index / 3) * 128) + (glyph && notation ? (oldH - glyph.h) / 2 : 0)
    return { element, x: baseX, y: baseY,
      w: glyph?.w ?? oldW,
      h: glyph?.h ?? oldH,
      // 记法样式（字号 / 颜色 / 线型）由服务端保存，渲染时逐节点取出。
      style: notation?.style ?? {},
    }
  // 垫底形状（泳道、生命线）先画：SVG 后画的盖在先画的上面，不透明底必须垫在动作/消息之下。
  }).sort((a, b) => paintOrder(a.element, a.style) - paintOrder(b.element, b.style))
}

export function diagramEdgesFor(visibleRelations: Relationship[], activeDiagramId: string, baseRoutingNodes: RoutingNode[]): DiagramEdge[] {
  const byId = new Map(baseRoutingNodes.map(node => [node.id, node.rect]))
  return visibleRelations.flatMap((relation): DiagramEdge[] => {
    const source = byId.get(relation.sourceId)
    const target = byId.get(relation.targetId)
    if (!source || !target) return []
    const stored = readRoute(relation.properties, activeDiagramId)
    const sourceAnchor = stored?.[0].anchor
    const targetAnchor = stored?.at(-1)?.anchor
    const adjusted = stored && !sourceAnchor && !targetAnchor && !routeAnchored(stored, source, target)
      ? reattachRoute(stored, source, target) : stored
    return [{
      id: relation.id, sourceId: relation.sourceId, targetId: relation.targetId,
      straight: relationStyleOf(relation, activeDiagramId).lineRouting === 'straight',
      manual: adjusted ?? undefined,
      cached: readLayoutRoute(relation.properties, activeDiagramId) ?? undefined,
      sourceAnchor, targetAnchor,
    }]
  })
}

export function interfaceNamePlacementsOf(basePositionById: ReadonlyMap<string, CanvasPosition>, routes: ReadonlyMap<string, RoutePoint[]>, visibleRelations: Relationship[]) {
  const above = new Set<string>()
  const below = new Set<string>()
  const usedCorners = new Map<string, Set<InterfaceNameCorner>>()
  const addEnd = (id: string, point: RoutePoint, next: RoutePoint) => {
    const position = basePositionById.get(id)
    if (!position || shapeOf(position.element.type) !== 'interface') return
    const box = interfaceCircleBox(position)
    const side = nearestRouteAnchor(point, box).side
    if (side === 'top') above.add(id)
    if (side === 'bottom') below.add(id)
    const radius = box.w / 2
    const dx = next.x - (box.x + radius)
    const dy = next.y - (box.y + radius)
    if (Math.abs(dx) > radius && Math.abs(dy) > radius) {
      const corner = dx > 0 ? (dy > 0 ? 'lowerRight' : 'upperRight') : (dy > 0 ? 'lowerLeft' : 'upperLeft')
      const occupied = usedCorners.get(id) ?? new Set<InterfaceNameCorner>()
      occupied.add(corner)
      usedCorners.set(id, occupied)
    }
  }
  for (const relation of visibleRelations) {
    const route = routes.get(relation.id)
    if (!route || route.length < 2) continue
    addEnd(relation.sourceId, route[0], route[1])
    addEnd(relation.targetId, route[route.length - 1], route[route.length - 2])
  }
  return new Map<string, InterfaceNamePlacement>([...below].map(id => [id, above.has(id)
    ? INTERFACE_NAME_CORNERS.find(corner => !usedCorners.get(id)?.has(corner)) ?? 'below'
    : 'above']))
}

export function clipDiagramEnd(type: string, point: RoutePoint, next: RoutePoint, rect: RouteRect) {
  const shape = shapeOf(type)
  if (shape === 'interface') return interfaceRoutePoint(point, next, rect)
  return shape === 'usecase' ? ellipseRoutePoint(point, next, rect) : point
}
