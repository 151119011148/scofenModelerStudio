import type { CanvasPosition, InterfaceNamePlacement } from './diagramGeometry'
import type { ElementTypeInfo, ModelElement } from './types'
import { actorBodyBox, actorCaption, controlGlyph, interfaceCircleBox, layoutLabel, normalizeTypeKey, shapeOf, SWIMLANE_HEADER } from './notation'
import { numberValue, shapeVariantOf } from './diagramStyle'
import { bddFieldText, blockMemberRows, compartmentAllows } from './fieldStacks'
import { fitPackageMembers, reserveTextSpace } from './packageMembers'
import { METRICS } from './shapeStyle'
import { isGridColumn, SWIMLANE_SIDE_HEADER, type SwimlaneLayout } from './swimlanes'

export type DiagramTextContext = {
  typeInfo: ReadonlyMap<string, ElementTypeInfo>
  codeOf: (type: string) => string
  childrenByOwner: ReadonlyMap<string, ModelElement[]>
  elementById: ReadonlyMap<string, ModelElement>
  swimlaneLayout?: SwimlaneLayout
}

export const nodeFontSize = (position: CanvasPosition) => numberValue(position.style, 'fontSize', 12)

export const headingFontSize = (font: number) => Math.max(8, font - 2)

const authoredProperty = (element: ModelElement, key: string) => {
  const value = element.properties?.[key] ?? element.taggedValues?.[key]
  return typeof value === 'string' && value.trim() ? value : ''
}

export function layoutNodeHeading(position: CanvasPosition, context: DiagramTextContext) {
  const { element, w } = position
  const font = nodeFontSize(position)
  const smallFont = headingFontSize(font)
  const width = Math.max(font, w - 28)
  const uml = context.typeInfo.get(context.codeOf(element.type))?.uml ?? element.type
  const type = layoutLabel(`«${uml}»`, width, smallFont, 0.68)
  const name = layoutLabel(element.name, width, font)
  return { type, name, font, smallFont, height: Math.max(42, 18 + type.height + name.height) }
}

export function layoutNodeDetails(position: CanvasPosition, context: DiagramTextContext) {
  const { element, style, w } = position
  const shape = shapeOf(element.type)
  const { childrenByOwner, elementById } = context
  const font = headingFontSize(nodeFontSize(position))
  const width = Math.max(font, w - 28)
  const groups: { id: string; text: string }[][] = []
  if (!position.compartments && (shape === 'classifier' || shape === 'block')) {
    const rows = blockMemberRows(element, childrenByOwner, elementById, style.compartments)
    if (shape === 'classifier') {
      const attributes: typeof rows = []
      const operations: typeof rows = []
      for (const row of rows) {
        const kind = normalizeTypeKey(elementById.get(row.id)?.type ?? '')
        const section = kind === 'operation' || kind === 'reception' ? operations : attributes
        section.push(row)
      }
      groups.push(attributes, operations)
    } else if (rows.length) {
      groups.push(rows)
    }
  } else if (shape === 'enumeration' && style.compartments !== 'none') {
    const members = new Map((childrenByOwner.get(element.id) ?? [])
      .filter(child => normalizeTypeKey(child.type) === 'enumerationliteral').map(child => [child.id, child]))
    const ids = element.properties?.ownedLiteral
    if (Array.isArray(ids)) for (const id of ids) {
      const member = typeof id === 'string' ? elementById.get(id) : undefined
      if (member) members.set(member.id, member)
    }
    if (members.size) groups.push([...members.values()].map(member => ({ id: member.id, text: member.name })))
  } else if (shape === 'requirement' || shape === 'comment') {
    const id = shape === 'requirement' ? authoredProperty(element, 'id') : ''
    const body = authoredProperty(element, shape === 'comment' ? 'body' : 'text')
      || (shape === 'comment' ? element.documentation ?? '' : '')
    const rows = [
      ...(id ? [{ id: 'requirement-id', text: `ID = ${id}` }] : []),
      ...(body ? [{ id: 'body', text: body }] : []),
    ]
    if (rows.length) groups.push(rows)
  }
  return groups.map(group => {
    const rows = group.map(row => ({ id: row.id, ...layoutLabel(row.text, width, font) }))
    return { font, rows, height: Math.max(12, rows.reduce((height, row) => height + row.height, 12)) }
  })
}

export function layoutFieldCaption(position: CanvasPosition, context: Pick<DiagramTextContext, 'childrenByOwner' | 'elementById'>, font: number) {
  const text = bddFieldText(position.element, context.elementById, context.childrenByOwner)
  return layoutLabel(text, Math.max(font, position.w - 18), font)
}

export function layoutNodeName(position: CanvasPosition, fraction = 1, inset = 24, font = nodeFontSize(position)) {
  return layoutLabel(position.element.name, Math.max(font, position.w * fraction - inset), font)
}

export function layoutOuterNodeCaption(position: CanvasPosition, placement: InterfaceNamePlacement = 'below') {
  if (position.compartmentRow || !position.element.name) return null
  const { x, y, w, h, element } = position
  const shape = shapeOf(element.type)
  const font = nodeFontSize(position)
  if (shape === 'actor') {
    const label = actorCaption(position, actorBodyBox(position), element.name, font)
    return { ...label, x: x + w / 2, y: label.bounds.y + font / 2, anchor: 'middle' as const }
  }
  let textX = x + w / 2
  let top = y + h + 6
  let anchor: 'start' | 'middle' | 'end' = 'middle'
  let size = headingFontSize(font)
  let width = Math.max(150, w - 12)
  if (shape === 'interface') {
    const circle = interfaceCircleBox(position)
    const room = (w - circle.w) / 2
    if (room >= 45 && placement.endsWith('Right')) {
      textX = circle.x + circle.w + 5
      anchor = 'start'
    } else if (room >= 45 && placement.endsWith('Left')) {
      textX = circle.x - 5
      anchor = 'end'
    }
    width = Math.max(font, anchor === 'middle' ? w - 12 : room - 5)
    size = font
    const label = layoutLabel(element.name, width, size)
    top = placement === 'above' || placement.startsWith('upper')
      ? circle.y - 4 - label.height : circle.y + circle.h + 4
  } else if (shape === 'port' || shape === 'flowport') {
    top = y + (h + METRICS.portSize) / 2 + 6
    width = 150
  } else if (shape !== 'pseudostate' && (shape !== 'control' || !controlGlyph(element.type))) {
    return null
  }
  const label = layoutLabel(element.name, width, size)
  return { ...label, fontSize: size, x: textX, y: top + label.step / 2, anchor,
    bounds: { x: textX - label.width * (anchor === 'middle' ? 0.5 : anchor === 'end' ? 1 : 0),
      y: top, w: label.width, h: label.height } }
}

export function fitDiagramText(kind: string, position: CanvasPosition, context: DiagramTextContext): CanvasPosition {
  const { element, style, w, h } = position
  if (position.compartmentRow) return position
  const shape = shapeOf(element.type)
  const variant = shapeVariantOf(context.codeOf(element.type), style)
  if (shape === 'package' && !variant) return fitPackageMembers(kind, position, context.childrenByOwner, context.elementById)
  if (shape === 'lifeline' && kind === 'seq') return position
  const font = nodeFontSize(position)
  let width = w
  let minHeight = h
  if (shape === 'port' || shape === 'flowport' || shape === 'pseudostate') {
    // Keep the port or pseudostate glyph small. Its label is outside the glyph.
    return position
  }
  if (shape === 'actor') {
    const caption = actorCaption(position, actorBodyBox(position), element.name, font)
    const extra = caption.bounds.y + caption.height - position.y - h
    minHeight = h + 2 * Math.max(0, extra)
  } else if (shape === 'swimlane') {
    if (position.swimlaneHeader) return position
    const side = context.swimlaneLayout === 'horizontal' || (context.swimlaneLayout === 'grid' && !isGridColumn(style, h))
    if (side) {
      minHeight = layoutNodeName({ ...position, w: Math.min(w, SWIMLANE_SIDE_HEADER) }, 1, 12).height + 10
      return { ...position, h: Math.max(h, minHeight), swimlaneHeader: { side, height: minHeight } }
    }
    minHeight = Math.max(SWIMLANE_HEADER, layoutNodeName(position, 1, 12).height + 10)
    const column = context.swimlaneLayout === 'grid'
    const extra = Math.max(0, minHeight - (column ? h : SWIMLANE_HEADER))
    return { ...position, h: Math.max(h + extra, minHeight), y: column ? position.y - extra : position.y,
      swimlaneHeader: { side, height: minHeight } }
  } else if (shape === 'control' && controlGlyph(element.type)) {
    return position
  } else if (shape === 'interface') {
    return position
  } else {
    width = Math.max(w, 2 * font + 28)
    const fitted = width === w ? position : { ...position, w: width }
    if (shape === 'lifeline') {
      minHeight = layoutNodeHeading(fitted, context).height + 2
    } else if (shape === 'frame' && !variant) {
      minHeight = layoutNodeName(fitted, 0.85, 18, headingFontSize(font)).height + 22
    } else if (variant) {
      minHeight = layoutNodeName(fitted, 1, variant === 'database' ? 32 : 20).height + (variant === 'database' ? 34 : 16)
    } else if (shape === 'usecase' || shape === 'action' || shape === 'object') {
      const name = layoutNodeName(fitted, shape === 'usecase' ? 0.74 : 1)
      minHeight = shape === 'usecase' ? name.height * 1.55 + 12 : name.height + 20
    } else if (!position.compartments) {
      const heading = layoutNodeHeading(fitted, context)
      minHeight = heading.height + layoutNodeDetails(fitted, context).reduce((height, group) => height + group.height, 0)
    }
  }
  const height = Math.max(h, Math.ceil(minHeight))
  return width === w && height === h ? position : { ...position, w: width, h: height }
}

export function layoutDiagramText(kind: string, positions: CanvasPosition[], context: DiagramTextContext,
  notations?: CanvasPosition[]): CanvasPosition[] {
  const base = notations && new Map(notations.map(position => [position.element.id, position]))
  const original = base ? positions.map(position => position.compartmentRow
    ? position : base.get(position.element.id) ?? position) : positions
  return reserveTextSpace(original, positions.map(position => fitDiagramText(kind, position, context)))
}
