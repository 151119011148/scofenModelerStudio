import type { CanvasPosition } from './diagramGeometry'
import type { ModelElement } from './types'
import { numberValue, shapeVariantOf } from './diagramStyle'
import { packageMemberRows } from './fieldStacks'
import { layoutLabel, shapeOf, SWIMLANE_HEADER } from './notation'
import { METRICS } from './shapeStyle'

/** Shared by the package outline and the point where a connector reaches its tab. */
export function packageTab(w: number, h: number, name: string, fontSize: number, members?: PackageMemberLayout) {
  const padding = METRICS.packageTabPadX
  const label = layoutLabel(name, Math.max(fontSize, w * 0.9 - 2 * padding), fontSize, 1)
  return {
    label,
    tabWidth: Math.min(Math.max(w * METRICS.packageTabW, label.width + 2 * padding), w - 6),
    tabHeight: members?.tabHeight ?? Math.max(h * METRICS.packageTabH, label.height + 8),
  }
}

export interface PackageMemberLayout {
  tabHeight: number
  fontSize: number
  lineHeight: number
  rows: { id: string; lines: string[]; baseline: number }[]
}

export function fitPackageMembers(
  _kind: string,
  position: CanvasPosition,
  childrenByOwner: ReadonlyMap<string, ModelElement[]>,
  elements: ReadonlyMap<string, ModelElement>,
): CanvasPosition {
  const { element, style, w, h } = position
  if (shapeOf(element.type) !== 'package' || shapeVariantOf(element.type, style)) return position

  const members = packageMemberRows(element, childrenByOwner, elements, style.compartments)
  const nameFont = numberValue(style, 'fontSize', 12)
  const width = Math.max(w, nameFont * 2 + 20)
  const tab = packageTab(width, h, element.name, nameFont)
  if (!members.length) {
    const height = Math.max(h, Math.ceil(tab.tabHeight + 10))
    return width === w && height === h ? position : { ...position, w: width, h: height }
  }
  const fontSize = Math.max(8, nameFont - 2)
  const tabHeight = Math.max(nameFont + 16, tab.label.height + 12)
  const lineHeight = Math.ceil(fontSize + 3)
  const padding = 6
  const availableWidth = Math.max(fontSize, width - 28)
  let baseline = tabHeight + padding + fontSize
  const rows = members.map(member => {
    const { lines } = layoutLabel(member.text, availableWidth, fontSize, 1)
    const row = { id: member.id, lines, baseline }
    baseline += lines.length * lineHeight
    return row
  })
  return {
    ...position,
    w: width,
    h: Math.max(h, Math.ceil(baseline - lineHeight + padding)),
    packageMembers: { tabHeight, fontSize, lineHeight, rows },
  }
}

/** Reserve room introduced by member text without writing positions or disturbing existing overlaps. */
export function layoutPackageMembers(
  kind: string,
  positions: CanvasPosition[],
  childrenByOwner: ReadonlyMap<string, ModelElement[]>,
  elements: ReadonlyMap<string, ModelElement>,
): CanvasPosition[] {
  return reserveTextSpace(positions, positions.map(position => fitPackageMembers(kind, position, childrenByOwner, elements)))
}

/** Leave authored positions intact. Shift originally separate shapes just enough to clear expanded symbols. */
export function reserveTextSpace(positions: CanvasPosition[], fitted: CanvasPosition[]): CanvasPosition[] {
  if (!fitted.some((position, index) => position.h > positions[index].h || position.w > positions[index].w)) return fitted
  const affected: number[] = []
  const indices = positions.map((_, index) => index).sort((a, b) =>
    positions[a].y - positions[b].y || positions[a].x - positions[b].x)
  for (const index of indices) {
    const original = positions[index]
    if (original.compartmentRow) continue
    let { x, y } = fitted[index]
    for (const previous of affected) {
      const source = positions[previous]
      const display = fitted[previous]
      const horizontalGap = original.x - source.x - source.w
      const verticalGap = original.y - source.y - source.h
      const inside = original.x >= source.x && original.x + original.w <= source.x + source.w &&
        original.y >= source.y && original.y + original.h <= source.y + source.h
      const header = display.swimlaneHeader
      const headerGrowth = header && !header.side && source.h > SWIMLANE_HEADER
        ? Math.max(0, header.height - SWIMLANE_HEADER) : 0
      if (inside && (original.element.ownerId === source.element.id || headerGrowth > 0)) {
        x = Math.max(x, original.x + display.x - source.x)
        y = Math.max(y, original.y + display.y - source.y + headerGrowth)
      } else if (verticalGap >= 0 && display.x + display.w > x && x + fitted[index].w > display.x) {
        y = Math.max(y, display.y + display.h + Math.min(16, verticalGap))
      } else if (horizontalGap >= 0 && display.y + display.h > y && y + fitted[index].h > display.y) {
        x = Math.max(x, display.x + display.w + Math.min(16, horizontalGap))
      }
    }
    if (x !== original.x || y !== original.y) fitted[index] = { ...fitted[index], x, y }
    if (x !== original.x || y !== original.y || fitted[index].h !== original.h || fitted[index].w !== original.w) affected.push(index)
  }
  const offsets = new Map(fitted.filter(item => item.compartments).map(item => {
    const source = positions.find(position => position.element.id === item.element.id)!
    return [item.element.id, { x: item.x - source.x, y: item.y - source.y }] as const
  }))
  return fitted.map(item => {
    const delta = item.compartmentRow && offsets.get(item.compartmentRow.ownerId)
    return delta && (delta.x || delta.y) ? { ...item, x: item.x + delta.x, y: item.y + delta.y } : item
  })
}
