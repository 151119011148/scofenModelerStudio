import { routeDiagramEdges, type DiagramEdge, type RoutingNode } from './edgeRouting'
import { arrowGeometry, layoutLabel, type RoutePoint } from './notation'
import { SvgTextLines } from './SvgTextLines'
import type { LibraryElementTrace } from './projectWorkflow'
import { projectLink } from './projectWorkflow'

const WIDTH = 230

export function layoutLibraryTraceTargets(traces: LibraryElementTrace[], nodes: RoutingNode[]) {
  const byId = new Map(nodes.map(node => [node.id, node.rect]))
  const items = traces.flatMap(item => {
    const source = byId.get(item.trace.localElementId)
    return source && !item.localMissing ? [{ item, y: source.y + source.h / 2 }] : []
  }).sort((a, b) => a.y - b.y || a.item.trace.id.localeCompare(b.item.trace.id))
  if (!items.length) return []
  const x = Math.max(...nodes.map(({ rect, footprint }) => (footprint ?? rect).x + (footprint ?? rect).w)) + 108
  let bottom = -Infinity
  const targets = items.map(({ item, y }) => {
    const library = layoutLabel(item.libraryName, WIDTH - 20, 13)
    const version = layoutLabel(item.versionName, WIDTH - 20, 10.5)
    const height = Math.max(50, library.height + version.height + 20)
    const top = Math.max(y - height / 2, bottom + 18)
    bottom = top + height
    return { ...item, library, version, id: '\0library:' + item.trace.id, rect: { x, y: top, w: WIDTH, h: height } }
  })
  const edges: DiagramEdge[] = targets.map(target =>
    ({ id: target.id, sourceId: target.trace.localElementId, targetId: target.id }))
  const projected = targets.map(({ id, rect }) => ({ id, rect, avoid: true }))
  const routes = routeDiagramEdges([...nodes, ...projected], edges)
  return targets.map(target => ({ ...target, route: routes.get(target.id) ?? [] }))
}

function TraceLine({ route }: { route: RoutePoint[] }) {
  const end = route.at(-1)
  const previous = route.at(-2)
  if (!end || !previous) return null
  const arrow = arrowGeometry(previous.x, previous.y, end.x, end.y)
  return <g fill="none" stroke="var(--library-trace-color, #4859a7)" strokeWidth="1.3" pointerEvents="none">
    <polyline points={route.map(({ x, y }) => x + ',' + y).join(' ')} strokeDasharray="5 4" />
    <polyline points={arrow.v1 + ' ' + end.x + ',' + end.y + ' ' + arrow.v2} />
  </g>
}

export function LibraryTraceOverlay({ targets, label }: {
  targets: ReturnType<typeof layoutLibraryTraceTargets>
  label: string
}) {
  return <g aria-label={label}>
    {targets.map(({ id, rect, route, trace, libraryName, versionName, library, version }) => {
      const { x, y, w, h } = rect
      const href = projectLink(trace.source, { type: 'element', id: trace.libraryElementId }, trace.baseline)
      return <g key={id} data-library-trace={trace.id}>
        <TraceLine route={route} />
        <a href={href} target="_blank" rel="noreferrer" aria-label={label + ' · ' + libraryName + ' · ' + versionName}
          onPointerDown={event => event.stopPropagation()} onClick={event => event.stopPropagation()}>
          <rect {...{ x, y }} width={w} height={h} rx="5" fill="var(--canvas-paper, #fff)"
            stroke="var(--library-trace-color, #4859a7)" strokeWidth="1.2" strokeDasharray="5 3" />
          <SvgTextLines lines={library.lines} step={library.step} x={x + 10} y={y + 8 + library.step / 2}
            dominantBaseline="central" fontSize="13" fill="var(--library-trace-color, #4859a7)" />
          <SvgTextLines lines={version.lines} step={version.step} x={x + 10} y={y + 12 + library.height + version.step / 2}
            dominantBaseline="central" fontSize="10.5" fill="var(--library-trace-color, #4859a7)" />
          <title>{libraryName} · {versionName}</title>
        </a>
      </g>
    })}
  </g>
}
