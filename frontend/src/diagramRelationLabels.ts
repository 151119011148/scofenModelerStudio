import type { Relationship, StyleMap } from './types'
import { associationEnds, layoutAssociationEnds } from './AssociationEndLabels'
import { numberValue, relationStyleOf } from './diagramStyle'
import { placeRelationshipLabels, type RelationshipLabel } from './diagramSpacing'
import { layoutRelationshipLabel, relationshipCaption, type RoutePoint, type RouteRect } from './notation'

export const associationLabelKey = (id: string, end: 'source' | 'target') => `${id}\0${end}`

export function layoutDiagramRelationLabels(relations: Relationship[], paths: Map<string, RoutePoint[]>,
  obstacles: RouteRect[], diagramId: string | null, kind: string, sharedStyles: Record<string, StyleMap> = {}) {
  const endpointLabels: RelationshipLabel[] = []
  const middleLabels: RelationshipLabel[] = []
  const offsets = new Map<string, RoutePoint>()
  for (const relation of relations) {
    const route = paths.get(relation.id)
    if (!route?.length) continue
    const style = { ...sharedStyles[relation.id], ...relationStyleOf(relation, diagramId) }
    const fontSize = numberValue(style, 'labelFontSize', 10.5)
    const name = relationshipCaption(relation.type, relation.name, kind)
    if (name) {
      const label = layoutRelationshipLabel(name, fontSize)
      middleLabels.push({ id: relation.id, route, width: label.width, height: label.height })
      offsets.set(relation.id, { x: numberValue(style, 'labelOffsetX', 0), y: numberValue(style, 'labelOffsetY', 0) })
    }
    for (const { end, label, x, y } of layoutAssociationEnds(associationEnds(relation), route, fontSize)) {
      endpointLabels.push({
        id: associationLabelKey(relation.id, end), edgeId: relation.id, route,
        width: label.width, height: label.height, preferred: { x: x + label.width / 2, y: y + label.height / 2 },
      })
    }
  }
  const labels = [...endpointLabels, ...middleLabels]
  const positions = placeRelationshipLabels(labels, obstacles, paths)
  for (const [id, offset] of offsets) {
    const point = positions.get(id)
    if (point) positions.set(id, { x: point.x + offset.x, y: point.y + offset.y })
  }
  return { positions, labels }
}
