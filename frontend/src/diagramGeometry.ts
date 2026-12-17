import type { Diagram, ModelElement, Notation, Relationship, StyleMap } from './types'
import { actorBodyBox, actorCaption, actorRoutePoint, controlSizeOf, ellipseRoutePoint, interfaceCircleBox, interfaceRoutePoint, isBackdropShape, isRequirementHierarchyRelation, nearestRouteAnchor,
  normalizeRelKey, readLayoutRoute, readRoute, reattachRoute, routeAnchored, shapeOf, type RoutePoint, type RouteRect } from './notation'
import type { DiagramEdge, RoutingNode } from './edgeRouting'
import { diagramFanPaths } from './fanRouting'
import { nodeNotationStyle, numberValue, relationStyleOf, shapeVariantOf } from './diagramStyle'
import { bddCompartmentOf, compartmentAllows, fieldStackObstacles, fieldStacks, type FieldStack } from './fieldStacks'
import { cornerRadius, METRICS } from './shapeStyle'
import { packageTab, type PackageMemberLayout } from './packageMembers'
import { layoutFieldCaption, layoutNodeHeading, type DiagramTextContext } from './diagramText'

export type CanvasPosition = RouteRect & {
  element: ModelElement
  style: StyleMap
  compartments?: { headerHeight: number; sections: { label: string; top: number; height: number }[] }
  compartmentRow?: { ownerId: string; fontSize: number }
  packageMembers?: PackageMemberLayout
  swimlaneHeader?: { side: boolean; height: number }
}
const INTERFACE_NAME_CORNERS = ['lowerRight', 'upperRight', 'lowerLeft', 'upperLeft'] as const
type InterfaceNameCorner = (typeof INTERFACE_NAME_CORNERS)[number]
export type InterfaceNamePlacement = 'above' | 'below' | InterfaceNameCorner

export function diagramRelationshipMembership(diagrams: readonly Diagram[]) {
  const byDiagram = new Map<string, Set<string>>()
  const assigned = new Set<string>()
  const hidden = new Map(diagrams.map(diagram => [diagram.id, new Set(diagram.hiddenRelationshipIds)]))
  for (const { id, relationshipIds } of diagrams) {
    if (!relationshipIds?.length) continue
    byDiagram.set(id, new Set(relationshipIds))
    for (const relationshipId of relationshipIds) assigned.add(relationshipId)
  }

  return (diagramId: string, relationshipId: string): boolean => {
    const listed = byDiagram.get(diagramId)
    // 没有显式引用的旧图按端点推导。新建关系尚无图引用，也继续按端点显示。
    return !hidden.get(diagramId)?.has(relationshipId)
      && (!listed || listed.has(relationshipId) || !assigned.has(relationshipId))
  }
}

/** Use the original notation coordinates for writes. These compact bounds belong to the canvas only. */
export function compactBddFields(positions: CanvasPosition[], stacks: FieldStack[], context: DiagramTextContext): CanvasPosition[] {
  if (!stacks.length) return positions
  const byId = new Map(positions.map(position => [position.element.id, position]))
  const blocks = new Map<string, CanvasPosition>()
  const rows = new Map<string, CanvasPosition>()
  const suppressed = new Set<string>()
  for (const stack of stacks) {
    const block = byId.get(stack.header.element.id)
    if (!block || shapeVariantOf(block.element.type, block.style)) continue
    const fontSize = numberValue(block.style, 'fontSize', 12)
    const width = Math.max(block.w, fontSize * 2 + 28)
    const headerHeight = layoutNodeHeading({ ...block, w: width }, context).height
    const rowFont = Math.max(9, fontSize - 1)
    const headingHeight = Math.ceil(rowFont + 10)
    const sections: NonNullable<CanvasPosition['compartments']>['sections'] = []
    const grouped = new Map<string, CanvasPosition[]>()
    for (const item of stack.rows) {
      const row = byId.get(item.element.id)
      const label = row && bddCompartmentOf(row.element.type)
      if (!row || !label) continue
      if (!compartmentAllows(block.style.compartments, row.element.type)) {
        suppressed.add(row.element.id)
        continue
      }
      const group = grouped.get(label) ?? []
      group.push(row)
      grouped.set(label, group)
    }
    let top = headerHeight
    for (const [label, group] of grouped) {
      sections.push({ label, top, height: headingHeight })
      top += headingHeight
      for (const row of group) {
        const font = numberValue(row.style, 'fontSize', rowFont)
        const height = layoutFieldCaption({ ...row, w: width }, context, font).height + 6
        rows.set(row.element.id, {
          ...row, x: block.x, y: block.y + top, w: width, h: height,
          compartmentRow: { ownerId: block.element.id, fontSize: font },
        })
        top += height
      }
      top += 4
    }
    if (sections.length) blocks.set(block.element.id, {
      ...block, w: width, h: top, compartments: { headerHeight, sections },
    })
  }
  if (!blocks.size && !suppressed.size) return positions
  return [
    ...positions.filter(position => !rows.has(position.element.id) && !suppressed.has(position.element.id))
      .map(position => blocks.get(position.element.id) ?? position),
    ...rows.values(),
  ]
}

export function diagramRouteRect(position: RouteRect & { element: ModelElement; compartmentRow?: CanvasPosition['compartmentRow'] }): RouteRect {
  if (position.compartmentRow) return position
  const shape = shapeOf(position.element.type)
  if (shape === 'interface') return interfaceCircleBox(position)
  if (shape === 'actor') return actorBodyBox(position)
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
  const blocks = new Map(positions.filter(position => position.compartments).map(position => [position.element.id, position]))
  const packages = new Map(positions.filter(position => shapeOf(position.element.type) === 'package')
    .map(position => [position.element.id, position]))
  const fitsInside = (child: CanvasPosition, owner: CanvasPosition) =>
    (child.w < owner.w || child.h < owner.h) && child.x >= owner.x && child.y >= owner.y
      && child.x + child.w <= owner.x + owner.w && child.y + child.h <= owner.y + owner.h
  const containingPackages = new Set<string>()
  for (const child of positions) {
    const owner = child.element.ownerId && packages.get(child.element.ownerId)
    if (owner && fitsInside(child, owner)) containingPackages.add(owner.element.id)
  }
  for (const [id, owner] of packages) {
    if (containingPackages.has(id)) continue
    const variant = shapeVariantOf(owner.element.type, owner.style)
    if ((variant === 'layer' || variant === 'container') && positions.some(child => fitsInside(child, owner))) containingPackages.add(id)
  }
  return positions.map((position) => {
    const shape = shapeOf(position.element.type)
    const variant = shapeVariantOf(position.element.type, position.style)
    const rect = diagramRouteRect(position)
    // A package drawn as a standalone symbol is opaque to relationships between other nodes.
    const standalonePackage = shape === 'package' && !containingPackages.has(position.element.id)
    const caption = shape === 'actor'
      ? actorCaption(position, rect, position.element.name, numberValue(position.style, 'fontSize', 12)).bounds : undefined
    return {
      id: position.element.id,
      rect: headers.get(position.element.id) ?? rect,
      caption,
      footprint: position.compartmentRow ? blocks.get(position.compartmentRow.ownerId)
        : standalonePackage ? rect : footprints.get(position.element.id),
      avoid: !position.compartmentRow && (shape === 'package' ? standalonePackage
        : !isBackdropShape(shape) && shape !== 'frame' && variant !== 'layer' && variant !== 'container'),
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
    if (position.compartmentRow) return []
    if ((shape !== 'port' && shape !== 'flowport') || !element.ownerId || ownershipLinks.has(element.id)) return []
    const owner = byId.get(element.ownerId)
    if (!owner) return []
    const port = diagramRouteRect(position)
    const detached = port.x > owner.x + owner.w || port.x + port.w < owner.x
      || port.y > owner.y + owner.h || port.y + port.h < owner.y
    return detached ? [{ id: '\u0000port:' + element.id, sourceId: element.ownerId, targetId: element.id }] : []
  })
}

export function isNotationInstance(id: string): boolean {
  return /^instance-[0-9a-f-]{36}$/i.test(id)
}

export function diagramNotationInstances(elements: readonly ModelElement[], notations: readonly Notation[], diagramId: string) {
  const byId = new Map(elements.map(element => [element.id, element]))
  return notations.flatMap(({ id, elementId, diagramId: owner, x, y, width, height, style }) => {
    const element = byId.get(elementId)
    if (owner !== diagramId || !element || !isNotationInstance(id)) return []
    const position: CanvasPosition = { element, x, y, w: width, h: height, style: nodeNotationStyle(element.type, style ?? {}) }
    return [{ id, position }]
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
      .filter((notation) => notation.diagramId === activeDiagramId && !isNotationInstance(notation.id))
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
      style: nodeNotationStyle(element.type, notation?.style ?? {}),
    }
  // 垫底形状（泳道、生命线）先画：SVG 后画的盖在先画的上面，不透明底必须垫在动作/消息之下。
  }).sort((a, b) => paintOrder(a.element, a.style) - paintOrder(b.element, b.style))
}

export function usesDirectUseCaseDefault(kind: string, type: string) {
  return kind === 'uc' && ['association', 'include', 'extend'].includes(normalizeRelKey(type))
}

export function diagramEdgesFor(visibleRelations: Relationship[], activeDiagramId: string, baseRoutingNodes: RoutingNode[], kind = ''): DiagramEdge[] {
  const byId = new Map(baseRoutingNodes.map(node => [node.id, node.rect]))
  const fanPaths = diagramFanPaths(kind, visibleRelations, byId)
  const neighbors = new Map<string, Set<string>>()
  const structural = (type: string) => ['association', 'containment', 'composition', 'aggregation', 'generalization'].includes(normalizeRelKey(type))
  const rankRelation = (type: string) => kind === 'bdd' ? structural(type)
    : kind === 'uc' ? normalizeRelKey(type) === 'association' : isRequirementHierarchyRelation(type)
  const hasRanks = kind === 'bdd' || kind === 'req' || kind === 'uc'
  if (hasRanks) for (const { sourceId, targetId, type } of visibleRelations) {
    if (sourceId === targetId || !rankRelation(type)) continue
    for (const [id, peer] of [[sourceId, targetId], [targetId, sourceId]]) {
      const peers = neighbors.get(id) ?? new Set<string>()
      peers.add(peer)
      neighbors.set(id, peers)
    }
  }
  const hasAlignedPeer = (id: string, peerId: string, peer: RouteRect, axis: 'x' | 'y', span: 'w' | 'h') =>
    [...(neighbors.get(id) ?? [])].some(otherId => {
      if (peerId === otherId) return false
      const other = byId.get(otherId)
      return !!other && Math.abs(other[axis] + other[span] / 2 - peer[axis] - peer[span] / 2) <= Math.min(other[span], peer[span]) / 2
    })
  return visibleRelations.flatMap((relation): DiagramEdge[] => {
    const source = byId.get(relation.sourceId)
    const target = byId.get(relation.targetId)
    if (!source || !target) return []
    const stored = readRoute(relation.properties, activeDiagramId)
    const sourceAnchor = stored?.[0].anchor
    const targetAnchor = stored?.at(-1)?.anchor
    const adjusted = stored && !sourceAnchor && !targetAnchor && !routeAnchored(stored, source, target)
      ? reattachRoute(stored, source, target) : stored
    const lineRouting = relationStyleOf(relation, activeDiagramId).lineRouting
    let preferredAxis: DiagramEdge['preferredAxis']
    if (hasRanks && rankRelation(relation.type) && relation.sourceId !== relation.targetId) {
      const sameRank = (axis: 'x' | 'y', span: 'w' | 'h') =>
        (target[axis] >= source[axis] + source[span] + 12 || source[axis] >= target[axis] + target[span] + 12)
        && (hasAlignedPeer(relation.sourceId, relation.targetId, target, axis, span)
          || hasAlignedPeer(relation.targetId, relation.sourceId, source, axis, span))
      if (sameRank('y', 'h')) preferredAxis = 'vertical'
      else if (sameRank('x', 'w')) preferredAxis = 'horizontal'
    }
    return [{
      id: relation.id, sourceId: relation.sourceId, targetId: relation.targetId,
      straight: lineRouting === 'straight',
      preferStraight: !lineRouting && usesDirectUseCaseDefault(kind, relation.type),
      preferredAxis,
      branch: fanPaths.get(relation.id),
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

/** Project orthogonal leads onto the painted outline without changing the stored anchors. */
export function clipDiagramEnd(type: string, point: RoutePoint, next: RoutePoint,
  rect: RouteRect & Partial<Pick<CanvasPosition, 'element' | 'style' | 'packageMembers'>>) {
  const shape = shapeOf(type)
  if (shape === 'interface') return interfaceRoutePoint(point, next, rect)
  if (shape === 'actor') return actorRoutePoint(point, next, rect)
  if (shape === 'usecase') return ellipseRoutePoint(point, next, rect)
  const vertical = point.x === next.x
  if (!vertical && point.y !== next.y) return point
  const { x, y, w, h } = rect
  if (shape === 'package' && rect.element && !shapeVariantOf(type, rect.style ?? {})) {
    const { tabWidth, tabHeight } = packageTab(w, h, rect.element.name, numberValue(rect.style ?? {}, 'fontSize', 12), rect.packageMembers)
    // The tab ends in a four-unit slope, followed by the lower top edge.
    if (vertical && point.y === y && next.y < y) {
      const fraction = Math.max(0, Math.min(1, (point.x - x - tabWidth) / 4))
      return { x: point.x, y: y + tabHeight * fraction }
    }
    if (!vertical && point.x === x + w && next.x > point.x && point.y < y + tabHeight) {
      return { x: x + tabWidth + 4 * (point.y - y) / tabHeight, y: point.y }
    }
  }
  if (shape === 'action' || shape === 'state') {
    const radius = cornerRadius(shape, h)
    const rx = Math.min(w / 2, radius), ry = Math.min(h / 2, radius)
    const cx = x + w / 2, cy = y + h / 2
    const offset = vertical ? Math.abs(point.x - cx) - w / 2 + rx : Math.abs(point.y - cy) - h / 2 + ry
    if (offset <= 0 || !rx || !ry) return point
    const inset = 1 - Math.sqrt(Math.max(0, 1 - (offset / (vertical ? rx : ry)) ** 2))
    return vertical ? { x: point.x, y: point.y + Math.sign(cy - point.y) * ry * inset }
      : { x: point.x + Math.sign(cx - point.x) * rx * inset, y: point.y }
  }
  return point
}

/** Use the same clipped line for painting and marquee hit testing. */
export function diagramEdgePath(route: RoutePoint[], sourceType: string, source: RouteRect, targetType: string, target: RouteRect) {
  return [clipDiagramEnd(sourceType, route[0], route[1], source), ...route.slice(1, -1),
    clipDiagramEnd(targetType, route[route.length - 1], route[route.length - 2], target)]
}
