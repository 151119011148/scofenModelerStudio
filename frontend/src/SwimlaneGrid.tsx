import type { CanvasPosition } from './diagramGeometry'
import { pick } from './i18n'
import { isPartitionType, SWIMLANE_HEADER } from './notation'
import { isGridColumn, SWIMLANE_SIDE_HEADER } from './swimlanes'

export function SwimlaneGrid({ positions }: { positions: readonly CanvasPosition[] }) {
  const partitions = positions.filter(item => isPartitionType(item.element.type))
  const ids = new Set(partitions.map(item => item.element.id))
  const topLevel = partitions.filter(({ element }) => !element.ownerId || !ids.has(element.ownerId))
  const column = (item: CanvasPosition) => item.swimlaneHeader ? !item.swimlaneHeader.side : isGridColumn(item.style, item.h)
  const rows = topLevel.filter(item => !column(item))
  const columns = topLevel.filter(column)
  if (rows.length === 0) return null

  const left = Math.min(...rows.map(row => row.x))
  const right = Math.max(...rows.map(row => row.x + row.w))
  const top = Math.min(...rows.map(row => row.y))
  const headerTop = Math.min(top - SWIMLANE_HEADER, ...columns.map(col => col.y))
  const headerHeight = top - headerTop
  const columnEnd = Math.max(left + SWIMLANE_SIDE_HEADER, ...columns.map(col => col.x + col.w))
  return <g data-swimlane-grid="true" pointerEvents="none" stroke="#8b9bb2" strokeWidth={1}>
    <rect x={left} y={headerTop} width={SWIMLANE_SIDE_HEADER} height={headerHeight} fill="#e8eef9" />
    {right > columnEnd + 1 && <>
      <rect x={columnEnd} y={headerTop} width={right - columnEnd} height={headerHeight} fill="#e8eef9" />
      <text x={(columnEnd + right) / 2} y={headerTop + headerHeight / 2} textAnchor="middle" dominantBaseline="central"
        stroke="none" fill="#233b53" fontSize={12}>{pick('未指定列', 'Unassigned')}</text>
    </>}
    {columns.map(col => rows.map(row => col.x + col.w < row.x + row.w - 1 &&
      <line key={`${col.element.id}:${row.element.id}`} x1={col.x + col.w} x2={col.x + col.w}
        y1={row.y} y2={row.y + row.h} />))}
  </g>
}
