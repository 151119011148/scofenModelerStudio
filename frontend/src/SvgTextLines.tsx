import type { ComponentProps } from 'react'
import { relationshipLabelLeader } from './diagramSpacing'
import type { RoutePoint, RouteRect } from './notation'

/** SVG text with explicit baselines, shared by the canvas and exported SVG. */
export function SvgTextLines({ lines, step, x, y, ...props }: Omit<ComponentProps<'text'>, 'children' | 'x' | 'y'> & {
  lines: readonly string[]
  step: number
  x: number
  y: number
}) {
  return <text {...props} x={x} y={y} xmlSpace="preserve">
    {lines.map((line, index) => <tspan key={index} x={x} y={y + index * step}>{line}</tspan>)}
  </text>
}

export function EdgeTextLeader({ route, box, color }: { route: RoutePoint[]; box: RouteRect; color: string }) {
  const leader = relationshipLabelLeader(route, box)
  if (!leader) return null
  return <line x1={leader.from.x} y1={leader.from.y} x2={leader.to.x} y2={leader.to.y}
    stroke={color} strokeWidth={1} strokeOpacity={0.55} strokeDasharray="2 3" pointerEvents="none" />
}
