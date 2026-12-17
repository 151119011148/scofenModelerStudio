import type { Relationship } from './types'
import { layoutRelationshipLabel, normalizeRelKey, type RoutePoint } from './notation'
import { EdgeTextLeader, SvgTextLines } from './SvgTextLines'

const ENDS = ['source', 'target'] as const

export function associationEnds(relation: Relationship) {
  if (normalizeRelKey(relation.type) !== 'association') return []
  const properties = relation.properties ?? {}
  return ENDS.flatMap(end => {
    const rawMultiplicity = properties[end + 'Multiplicity']
    const rawRole = properties[end + 'Role']
    const multiplicity = typeof rawMultiplicity === 'string' ? rawMultiplicity.trim() : ''
    const role = typeof rawRole === 'string' ? rawRole.trim() : ''
    return multiplicity || role ? [{ end, multiplicity, role }] : []
  })
}

export function layoutAssociationEnds(ends: ReturnType<typeof associationEnds>, path: RoutePoint[], fontSize: number) {
  return ends.flatMap(({ end, multiplicity, role }) => {
    const atSource = end === 'source'
    const point = atSource ? path[0] : path.at(-1)
    if (!point) return []
    const interior = atSource ? path.slice(1) : path.slice(0, -1).reverse()
    const neighbor = interior.find(next => next.x !== point.x || next.y !== point.y)
    if (!neighbor) return []
    const dx = neighbor.x - point.x, dy = neighbor.y - point.y
    const distance = Math.hypot(dx, dy)
    const horizontal = Math.abs(dx) >= Math.abs(dy)
    const label = layoutRelationshipLabel([multiplicity, role].filter(Boolean).join(' '), fontSize, 160)
    const inset = Math.min(fontSize, distance / 3)
    const x = point.x + (horizontal ? (dx > 0 ? inset : -inset - label.width) : atSource ? 6 : -6 - label.width)
    const y = horizontal ? point.y + (atSource ? -label.height - 5 : 5)
      : point.y + (dy < 0 ? -inset - label.height : inset)
    return [{ end, label, x, y }]
  })
}

export function AssociationEndLabels({ ends, path, fontSize, color, paper, positionOf }: {
  ends: ReturnType<typeof associationEnds>
  path: RoutePoint[]
  fontSize: number
  color: string
  paper: string
  positionOf?: (end: 'source' | 'target') => RoutePoint | undefined
}) {
  return layoutAssociationEnds(ends, path, fontSize).map(({ end, label, x, y }) => {
    const center = positionOf?.(end)
    const left = center ? center.x - label.width / 2 : x
    const top = center ? center.y - label.height / 2 : y
    return (
      <g key={end} data-association-end={end} pointerEvents="none">
        {center && <EdgeTextLeader route={path} box={{ x: left, y: top, w: label.width, h: label.height }} color={color} />}
        <rect x={left} y={top} width={label.width} height={label.height} rx={2} fill={paper} opacity={0.95} />
        <SvgTextLines lines={label.lines} step={label.step} x={left + 5} y={top + 3 + label.step / 2}
          dominantBaseline="central" fontSize={fontSize} fontWeight={600} fill={color} />
      </g>
    )
  })
}
