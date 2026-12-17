import type { CanvasPosition } from './diagramGeometry'
import type { ModelElement } from './types'
import { numberValue, shapeVariantOf } from './diagramStyle'
import { packageMemberRows } from './fieldStacks'
import { shapeOf, textWidth, wrapLabel } from './notation'
import { METRICS } from './shapeStyle'

/** Shared by the package outline and the point where a connector reaches its tab. */
export function packageTab(w: number, h: number, name: string, fontSize: number, members?: PackageMemberLayout) {
  return {
    tabWidth: Math.min(Math.max(w * METRICS.packageTabW, textWidth(name, fontSize) + 16), w * 0.72, w - 6),
    tabHeight: members?.tabHeight ?? Math.max(6, h * METRICS.packageTabH, fontSize + 8),
  }
}

export interface PackageMemberLayout {
  tabHeight: number
  fontSize: number
  lineHeight: number
  rows: { id: string; lines: string[]; baseline: number }[]
}

export function fitPackageMembers(
  kind: string,
  position: CanvasPosition,
  childrenByOwner: ReadonlyMap<string, ModelElement[]>,
  elements: ReadonlyMap<string, ModelElement>,
): CanvasPosition {
  const { element, style, w, h } = position
  if (kind !== 'pkg' || shapeOf(element.type) !== 'package' || shapeVariantOf(element.type, style)) return position

  const members = packageMemberRows(element, childrenByOwner, elements, style.compartments)
  if (!members.length) return position

  const nameFont = numberValue(style, 'fontSize', 12)
  const fontSize = Math.max(8, nameFont - 2)
  const tabHeight = Math.ceil(nameFont + 16)
  const lineHeight = Math.ceil(fontSize + 3)
  const padding = 6
  const availableWidth = Math.max(1, w - 28)
  const latinWidth = 1
  let baseline = tabHeight + padding + fontSize
  const rows = members.map(member => {
    const lines = member.text.split(/\r\n|[\r\n]/).flatMap(line =>
      wrapLabel(line, availableWidth, fontSize, Infinity, latinWidth))
    const row = { id: member.id, lines, baseline }
    baseline += lines.length * lineHeight
    return row
  })
  return {
    ...position,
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
  if (kind !== 'pkg') return positions
  const fitted = positions.map(position => fitPackageMembers(kind, position, childrenByOwner, elements))
  if (!fitted.some((position, index) => position.h > positions[index].h)) return fitted
  const affected: number[] = []
  const indices = positions.map((_, index) => index).sort((a, b) => positions[a].y - positions[b].y)
  for (const index of indices) {
    const original = positions[index]
    let top = original.y
    for (const previous of affected) {
      const source = positions[previous]
      if (source.x + source.w <= original.x || original.x + original.w <= source.x) continue
      const display = fitted[previous]
      const gap = original.y - source.y - source.h
      if (gap >= 0) {
        top = Math.max(top, display.y + display.h + Math.min(16, gap))
      } else if (original.element.ownerId === source.element.id &&
        original.x >= source.x && original.x + original.w <= source.x + source.w &&
        original.y + original.h <= source.y + source.h) {
        top = Math.max(top, original.y + display.y - source.y)
      }
    }
    if (top !== original.y) fitted[index] = { ...fitted[index], y: top }
    if (top !== original.y || fitted[index].h !== original.h) affected.push(index)
  }
  return fitted
}
