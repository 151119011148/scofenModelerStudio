import { useId } from 'react'
import type { TraceResult, ObjectTarget } from './projectWorkflow'

export function TraceGraph({ trace, root, onLocate }: {
  trace: TraceResult; root: ObjectTarget; onLocate: (target: ObjectTarget) => void
}) {
  const marker = useId()
  const width = 178, rowHeight = 56, spacing = 54
  const groups = new Map<number, ObjectTarget[]>([[0, [root]]])
  for (const node of trace.nodes) {
    const group = groups.get(node.depth) ?? []
    group.push(node.target)
    groups.set(node.depth, group)
  }
  const ordered = [...groups].sort(([a], [b]) => a - b)
  const coords = new Map(ordered.flatMap(([depth, nodes]) =>
    nodes.map((node, index) => [node.id, { node, x: 18 + depth * (width + spacing), y: 20 + index * rowHeight }] as const)))
  const edges = new Map(trace.nodes.flatMap(({ path }) =>
    path.map(edge => [JSON.stringify([edge.sourceId, edge.targetId, edge.type]), edge] as const)))
  const w = (ordered.at(-1)![0] + 1) * (width + spacing)
  const h = Math.max(...ordered.map(([, nodes]) => nodes.length)) * rowHeight + 15
  return <div className="project-grid-scroll" tabIndex={0} aria-label="追溯关系图">
    <svg width={w} height={Math.min(h, 7000)} role="group" aria-label="追溯关系图">
      <defs><marker id={marker} markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto">
        <path d="M 0 0 L 8 4 L 0 8 Z" fill="var(--accent-text)" />
      </marker></defs>
      {[...edges.values()].map((edge, index) => {
        const a = coords.get(edge.sourceId), b = coords.get(edge.targetId)
        if (!a || !b || a.y >= 6960 || b.y >= 6960) return null
        const forwards = a.x < b.x
        const x1 = forwards ? a.x + width : a.x, x2 = forwards ? b.x : b.x + width
        return <g key={index}>
          <path d={'M ' + x1 + ' ' + (a.y + 16) + ' L ' + x2 + ' ' + (b.y + 16)} stroke="var(--accent-text)"
            strokeDasharray={edge.inferred ? '4 3' : undefined} fill="none" markerEnd={'url(#' + marker + ')'} />
          <title>{a.node.label} · {edge.type} → {b.node.label}</title>
        </g>
      })}
      {[...coords.values()].filter(({ y }) => y < 6960).map(({ node, x, y }) =>
        <g key={node.id} role="button" tabIndex={0} aria-label={node.label ?? node.id}
          onClick={() => onLocate(node)} onKeyDown={event => { if (event.key === 'Enter') onLocate(node) }}>
          <rect x={x} y={y} width={width} height={32} rx={5} fill="var(--surface-2)" stroke="var(--accent-text)" />
          <title>{node.label}</title>
          <text x={x + 8} y={y + 20} fill="currentColor" fontSize="12">{(node.label ?? node.id).slice(0, 19)}</text>
        </g>)}
    </svg>
  </div>
}
