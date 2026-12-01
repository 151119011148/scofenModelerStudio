import type { Relationship } from './types'
import { normalizeRelKey, textWidth, wrapLabel, type RoutePoint } from './notation'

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

export function AssociationEndLabels({ ends, path, fontSize, color, paper }: {
  ends: ReturnType<typeof associationEnds>
  path: RoutePoint[]
  fontSize: number
  color: string
  paper: string
}) {
  return ends.map(({ end, multiplicity, role }) => {
    const atSource = end === 'source'
    const point = atSource ? path[0] : path.at(-1)
    if (!point) return null
    const interior = atSource ? path.slice(1) : path.slice(0, -1).reverse()
    const neighbor = interior.find(next => next.x !== point.x || next.y !== point.y)
    if (!neighbor) return null
    const dx = neighbor.x - point.x, dy = neighbor.y - point.y
    const distance = Math.hypot(dx, dy)
    const horizontal = Math.abs(dx) >= Math.abs(dy)
    const text = wrapLabel([multiplicity, role].filter(Boolean).join(' '), 126, fontSize, 1)[0]
    const width = textWidth(text, fontSize)
    const inset = Math.min(fontSize, distance / 3)
    const x = point.x + (horizontal ? (dx > 0 ? inset : -inset - width) : atSource ? 6 : -6 - width)
    const y = point.y + (horizontal ? (atSource ? -7 : fontSize + 7) : Math.sign(dy) * (inset + fontSize / 2))
    return (
      <g key={end} data-association-end={end} pointerEvents="none">
        <rect x={x - 3} y={y - fontSize} width={width + 6} height={fontSize + 4}
          rx={2} fill={paper} opacity={0.95} />
        <text x={x} y={y} fontSize={fontSize} fontWeight={600} fill={color}>{text}</text>
      </g>
    )
  })
}
