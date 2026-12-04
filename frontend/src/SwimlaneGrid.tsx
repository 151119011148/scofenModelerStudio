import type { CanvasPosition } from './diagramGeometry'
import { pick } from './i18n'
import { isPartitionType, SWIMLANE_HEADER } from './notation'
import { isGridColumn, SWIMLANE_SIDE_HEADER } from './swimlanes'

export function SwimlaneGrid({ positions }: { positions: readonly CanvasPosition[] }) {
  const partitions = positions.filter(item => isPartitionType(item.element.type))
  const ids = new Set(partitions.map(item => item.element.id))
  const topLevel = partitions.filter(({ element }) => !element.ownerId || !ids.has(element.ownerId))
  const rows = topLevel.filter(item => !isGridColumn(item.style, item.h))
  const columns = topLevel.filter(item => isGridColumn(item.style, item.h))
  if (rows.length === 0) return null

  const left = Math.min(...rows.map(row => row.x))
  const right = Math.max(...rows.map(row => row.x + row.w))
  const top = Math.min(...rows.map(row => row.y))
  const columnEnd = Math.max(left + SWIMLANE_SIDE_HEADER, ...columns.map(col => col.x + col.w))
  return <g data-swimlane-grid="true" pointerEvents="none" stroke="#8b9bb2" strokeWidth={1}>
    <rect x={left} y={top - SWIMLANE_HEADER} width={SWIMLANE_SIDE_HEADER} height={SWIMLANE_HEADER} fill="#e8eef9" />
    {right > columnEnd + 1 && <>
      <rect x={columnEnd} y={top - SWIMLANE_HEADER} width={right - columnEnd} height={SWIMLANE_HEADER} fill="#e8eef9" />
      <text x={(columnEnd + right) / 2} y={top - SWIMLANE_HEADER / 2} textAnchor="middle" dominantBaseline="central"
        stroke="none" fill="#233b53" fontSize={12}>{pick('未指定列', 'Unassigned')}</text>
    </>}
    {columns.map(col => rows.map(row => col.x + col.w < row.x + row.w - 1 &&
      <line key={`${col.element.id}:${row.element.id}`} x1={col.x + col.w} x2={col.x + col.w}
        y1={row.y} y2={row.y + row.h} />))}
  </g>
}
