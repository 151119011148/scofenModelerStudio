import type { RouteRect } from './notation'
import type { ModelElement } from './types'

type PositionedElement = RouteRect & { element: Pick<ModelElement, 'id' | 'type' | 'ownerId'> }
type FieldStack = { header: PositionedElement; rows: PositionedElement[]; bounds: RouteRect }

/** BDD 中紧贴分类器且等宽排列的属性记法，按一个带字段的图形处理。 */
export function fieldStacks(kind: string, positions: PositionedElement[]): FieldStack[] {
  if (kind !== 'bdd') return []
  const fieldsByOwner = new Map<string, PositionedElement[]>()
  for (const position of positions) {
    const { type, ownerId } = position.element
    if (!ownerId || !['property', 'valueproperty'].includes(type.toLowerCase())) continue
    const fields = fieldsByOwner.get(ownerId) ?? []
    fields.push(position)
    fieldsByOwner.set(ownerId, fields)
  }
  return positions.flatMap((header) => {
    if (!['block', 'class', 'datatype', 'associationclass'].includes(header.element.type.toLowerCase())) return []
    const fields = fieldsByOwner.get(header.element.id)
    if (!fields) return []
    const rows: PositionedElement[] = []
    let bottom = header.y + header.h
    for (const field of fields.filter((row) => Math.abs(row.x - header.x) <= 0.1 && Math.abs(row.w - header.w) <= 0.1)
      .sort((a, b) => a.y - b.y)) {
      if (field.y < bottom - 0.1) continue
      if (field.y > bottom + 0.1) break
      rows.push(field)
      bottom = field.y + field.h
    }
    return rows.length ? [{ header, rows, bounds: { x: header.x, y: header.y, w: header.w, h: bottom - header.y } }] : []
  })
}

export function fieldStackObstacles(stacks: FieldStack[]): Map<string, RouteRect> {
  const boundsById = new Map<string, RouteRect>()
  for (const { header, rows, bounds } of stacks) {
    for (const { element } of [header, ...rows]) boundsById.set(element.id, bounds)
  }
  return boundsById
}
