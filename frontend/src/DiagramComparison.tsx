import { useId, useMemo, useRef, useState } from 'react'
import type { ElementTypeInfo, ModelElement, ModelSnapshot, Relationship } from './types'
import {
  clipDiagramEnd, compactBddFields, detachedDiagramPorts, diagramEdgesFor, diagramNotationInstances, diagramPositions, diagramRelationshipMembership,
  diagramRoutingNodes, interfaceNamePlacementsOf, ownershipLinksFor,
} from './diagramGeometry'
import type { CanvasPosition } from './diagramGeometry'
import { renderDiagramNode } from './DiagramNode'
import { fitDiagramText, layoutDiagramText, layoutOuterNodeCaption } from './diagramText'
import { fixedFrameOf, includeFrame } from './diagramFrame'
import { EdgeTextLeader, SvgTextLines } from './SvgTextLines'
import { isExtensionId } from './extensionIds'
import { SwimlaneGrid } from './SwimlaneGrid'
import { swimlaneLayoutOf } from './swimlanes'
import { fieldStacks } from './fieldStacks'
import { AssociationEndLabels, associationEnds } from './AssociationEndLabels'
import { associationLabelKey, layoutDiagramRelationLabels } from './diagramRelationLabels'
import { colorOr, dashArray, frameEnabledOf, frameStyleOf, numberValue, relationStyleOf, shapeVariantOf } from './diagramStyle'
import { arrowGeometry, isLaneMembershipRelation, layoutLabel, layoutRelationshipLabel, relationshipCaption, relationshipStyle, routeMidpoint, type RoutePoint } from './notation'
import { layoutSequence, messageSortStyle, SEQ_SELF_BUMP, SEQ_SELF_HEIGHT, type SeqMessage } from './sequenceLayout'
import { CANVAS_GRADIENTS } from './shapeStyle'
import { useDiagramRoutes } from './useDiagramRoutes'
import { routeDiagramEdges } from './edgeRouting'
import { t } from './i18n'
import type { ResolvedStyles } from './projectStyles'

export interface DiagramViewContext {
  projectStyles?: ResolvedStyles
  codeOf: (type: string) => string
  typeInfo: ReadonlyMap<string, ElementTypeInfo>
  nodeSize: { width: number; height: number }
  frameDefaultOpen: boolean
}

type Version = { label: string; snapshot: ModelSnapshot }
type Scene = ReturnType<typeof useScene>
type Change = 'added' | 'removed' | 'changed'
const PAPER = 'var(--canvas-paper, #fff)'
const CHANGE_COLORS: Record<Change, string> = { added: '#138557', removed: '#c6404c', changed: '#316de1' }

function buildScene(snapshot: ModelSnapshot | undefined, id: string, context: DiagramViewContext) {
    const diagram = snapshot?.diagrams.find(item => item.id === id)
    const elements = snapshot?.elements ?? []
    const diagramShowsRelationship = diagramRelationshipMembership(snapshot?.diagrams ?? [])
    const relationships = snapshot?.relationships.filter(relation => diagramShowsRelationship(id, relation.id)) ?? []
    const elementById = new Map(elements.map(element => [element.id, element]))
    const childrenByOwner = new Map<string, ModelElement[]>()
    for (const element of elements) {
      if (!element.ownerId || (diagram?.kind === 'pkg' && isExtensionId(element.id))) continue
      const children = childrenByOwner.get(element.ownerId) ?? []
      children.push(element)
      childrenByOwner.set(element.ownerId, children)
    }
    const ids = new Set(diagram?.elementIds)
    const visible = elements.filter(element => ids.has(element.id))
    const rawPositions = diagramPositions(visible, snapshot?.notations ?? [], id, context.nodeSize)
    const kind = diagram?.kind ?? ''
    const symbolStyle = (position: CanvasPosition) => context.projectStyles?.nodes[position.element.id]
      ? { ...position, style: { ...context.projectStyles.nodes[position.element.id], ...position.style } } : position
    const textContext = { ...context, childrenByOwner, elementById,
      swimlaneLayout: kind === 'act' ? swimlaneLayoutOf(diagram?.style) : undefined }
    const styled = rawPositions.map(symbolStyle)
    const instances = diagramNotationInstances(visible, snapshot?.notations ?? [], id).map(item => ({
      ...item, position: fitDiagramText(kind, symbolStyle(item.position), textContext),
    }))
    const stacks = fieldStacks(kind, styled.filter(position =>
      !shapeVariantOf(position.element.type, position.style)))
    const positions = layoutDiagramText(kind, compactBddFields(styled, stacks, textContext), textContext, styled)
    const byId = new Map(positions.map(position => [position.element.id, position]))
    const frameStyle = { ...context.projectStyles?.frames[id], ...frameStyleOf(diagram) }
    const sequence = diagram?.kind === 'seq'
      ? layoutSequence(positions, relationships, { elements, interactionId: diagram.ownerId, diagramId: id,
        frameStyle, edgeStyles: context.projectStyles?.edges }) : null
    const seqLifelineById = new Map(sequence?.lifelines.map(lifeline => [lifeline.element.id, lifeline]))
    const messageIds = new Set(sequence?.messages.map(message => message.relation.id))
    const relations = relationships.filter(relation => byId.has(relation.sourceId) && byId.has(relation.targetId)
      && !messageIds.has(relation.id) && !isLaneMembershipRelation(relation.type, diagram?.kind ?? ''))
    const nodes = diagramRoutingNodes(diagram?.kind ?? '', positions)
    const ports = detachedDiagramPorts(positions, byId, ownershipLinksFor(byId, relationships))
    const routing = { nodes, edges: [...diagramEdgesFor(relations, id, nodes, diagram?.kind), ...ports] }
    return { diagram, positions, instances, byId, sequence, seqLifelineById, relations, routing, ports, elementById, childrenByOwner,
      frameStyle, edgeStyles: context.projectStyles?.edges }
}

function useScene(snapshot: ModelSnapshot | undefined, id: string, side: string, context: DiagramViewContext) {
  const data = useMemo(() => buildScene(snapshot, id, context), [snapshot, id, context.nodeSize, context.projectStyles, context.typeInfo, context.codeOf])
  const { routes } = useDiagramRoutes(JSON.stringify([side, snapshot?.revision, id]), data.routing)
  return useMemo(() => withRoutes(data, routes), [data, routes])
}

function withRoutes(data: ReturnType<typeof buildScene>, routes: Map<string, RoutePoint[]>) {
  const obstacles = data.routing.nodes.filter(node => node.avoid)
    .flatMap(node => [node.footprint ?? node.rect, ...(node.caption ? [node.caption] : [])])
  const { positions: labelPositions, labels } = layoutDiagramRelationLabels(data.relations, routes, obstacles,
    data.diagram?.id ?? null, data.diagram?.kind ?? '', data.edgeStyles)
  return { ...data, routes, labels, labelPositions }
}

function pathForMessage(message: SeqMessage): RoutePoint[] {
  const { fromX, toX, y, endY = y } = message
  return message.self
    ? [{ x: fromX, y }, { x: fromX + SEQ_SELF_BUMP, y },
        { x: fromX + SEQ_SELF_BUMP, y: y + SEQ_SELF_HEIGHT }, { x: toX, y: y + SEQ_SELF_HEIGHT }]
    : [{ x: fromX, y }, { x: toX, y: endY }]
}

const styleKey = (style: Record<string, string>) => JSON.stringify(Object.entries(style).sort(([a], [b]) => a.localeCompare(b)))
const pathKey = (path?: RoutePoint[]) => path?.map(({ x, y }) => `${Math.round(x * 10)},${Math.round(y * 10)}`).join(' ')

function changesBetween(before: Scene, after: Scene, id: string) {
  const nodes = new Map<string, Change>()
  const lines = new Map<string, Change>()
  const counts = { added: 0, removed: 0, moved: 0, resized: 0, styled: 0, rerouted: 0, relationChanges: 0, renamed: 0 }
  const notationsOf = ({ byId, instances }: Scene) =>
    new Map([...byId, ...instances.map(({ id, position }) => [id, position] as const)])
  const beforeNotations = notationsOf(before)
  const afterNotations = notationsOf(after)
  for (const nodeId of new Set([...beforeNotations.keys(), ...afterNotations.keys()])) {
    const a = beforeNotations.get(nodeId)
    const b = afterNotations.get(nodeId)
    if (!a || !b) {
      nodes.set(nodeId, a ? 'removed' : 'added')
      counts[a ? 'removed' : 'added']++
      continue
    }
    const aBox = before.seqLifelineById.get(nodeId)
    const bBox = after.seqLifelineById.get(nodeId)
    const moved = (aBox?.x ?? a.x) !== (bBox?.x ?? b.x) || (aBox?.y ?? a.y) !== (bBox?.y ?? b.y)
    const resized = (aBox?.width ?? a.w) !== (bBox?.width ?? b.w) || (aBox?.height ?? a.h) !== (bBox?.height ?? b.h)
    const styled = styleKey(a.style) !== styleKey(b.style)
    const renamed = a.element.name !== b.element.name || a.element.type !== b.element.type
    if (moved || resized || styled || renamed) nodes.set(nodeId, 'changed')
    counts.moved += Number(moved)
    counts.resized += Number(resized)
    counts.styled += Number(styled)
    counts.renamed += Number(renamed)
  }
  const linesOf = (scene: Scene) => new Map([
    ...scene.relations.map(relation => [relation.id, { relation, path: scene.routes.get(relation.id) }] as const),
    ...(scene.sequence?.messages ?? []).map(message => [message.relation.id, { relation: message.relation, path: pathForMessage(message) }] as const),
  ])
  const aLines = linesOf(before)
  const bLines = linesOf(after)
  for (const key of new Set([...aLines.keys(), ...bLines.keys()])) {
    const a = aLines.get(key)
    const b = bLines.get(key)
    if (!a || !b) {
      lines.set(key, a ? 'removed' : 'added')
      counts.relationChanges++
      continue
    }
    const rerouted = pathKey(a.path) !== pathKey(b.path)
    const restyled = styleKey(relationStyleOf(a.relation, id)) !== styleKey(relationStyleOf(b.relation, id))
      || a.relation.type !== b.relation.type || a.relation.name !== b.relation.name
      || a.relation.properties?.messageSort !== b.relation.properties?.messageSort
      || JSON.stringify(associationEnds(a.relation)) !== JSON.stringify(associationEnds(b.relation))
    if (rerouted || restyled) lines.set(key, 'changed')
    counts.rerouted += Number(rerouted)
    counts.relationChanges += Number(restyled)
  }
  const frame = before.diagram?.name !== after.diagram?.name
    || styleKey(before.diagram?.style ?? {}) !== styleKey(after.diagram?.style ?? {})
  return { nodes, lines, counts, frame }
}

function boundsOf(scene: Scene, defaultFrame: boolean) {
  let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity
  const point = (x: number, y: number) => {
    left = Math.min(left, x)
    top = Math.min(top, y)
    right = Math.max(right, x)
    bottom = Math.max(bottom, y)
  }
  const placements = interfaceNamePlacementsOf(scene.byId, scene.routes, scene.relations)
  for (const position of [...scene.positions, ...scene.instances.map(item => item.position)]) {
    const { x, y, w, h } = position
    point(x, y)
    point(x + w, y + h)
    const caption = layoutOuterNodeCaption(position, placements.get(position.element.id))
    if (caption) {
      const bounds = caption.bounds
      point(bounds.x, bounds.y)
      point(bounds.x + bounds.w, bounds.y + bounds.h)
    }
  }
  scene.routes.forEach(path => path.forEach(({ x, y }) => point(x, y)))
  for (const { id, width, height } of scene.labels) {
    const center = scene.labelPositions.get(id)
    if (!center) continue
    point(center.x - width / 2, center.y - height / 2)
    point(center.x + width / 2, center.y + height / 2)
  }
  const sequence = scene.sequence
  if (sequence) {
    point(sequence.box.left, sequence.box.top)
    point(sequence.box.right, sequence.box.bottom)
    sequence.messages.forEach(message => pathForMessage(message).forEach(({ x, y }) => point(x, y)))
  }
  const fixedFrame = frameEnabledOf(scene.diagram, defaultFrame) && !sequence?.frame
    ? fixedFrameOf(scene.frameStyle) : undefined
  const hasContent = Number.isFinite(left)
  if (fixedFrame) {
    const title = snapshotTitle(scene, fixedFrame.w)
    const box = includeFrame(hasContent ? { left, top, right, bottom } : null, fixedFrame, title.label.height + 34)
    return { left: box.left - 6, top: box.top - 6, right: box.right + 6, bottom: box.bottom + 6 }
  }
  if (!hasContent) return null
  const title = snapshotTitle(scene)
  return { left: left - 32, top: top - Math.max(55, title.label.height + 42),
    right: Math.max(right + 32, left + title.label.width + 6), bottom: bottom + 42 }
}

function snapshotTitle(scene: Scene, frameWidth = 640) {
  const name = scene.frameStyle.frameTitle?.trim() || scene.diagram?.name || ''
  const fontSize = Math.min(18, numberValue(scene.frameStyle, 'frameFontSize', 12.5))
  return { label: layoutLabel(name, Math.min(600, frameWidth - 40), fontSize), fontSize }
}

function Stroke({ relation, path, diagramId, diagramKind, change, message, sharedStyle, labelPositions }: {
  relation: Relationship; path: RoutePoint[]; diagramId: string; diagramKind?: string; change?: Change; message?: SeqMessage
  sharedStyle?: Record<string, string>
  labelPositions?: ReadonlyMap<string, RoutePoint>
}) {
  const style = { ...sharedStyle, ...relationStyleOf(relation, diagramId) }
  const messageStyle = message ? messageSortStyle(message.sort) : null
  const spec = relationshipStyle(relation.type, diagramKind)
  const color = colorOr(style, 'lineColor', messageStyle?.color ?? spec.color)
  const width = numberValue(style, 'lineWidth', spec.width ?? 1)
  const dash = style.lineDash ? dashArray(style, 'lineDash') : (messageStyle ? messageStyle.dash : spec.dashed ? '5 4' : undefined)
  const tip = path.at(-1)!
  const previous = path.at(-2)!
  const arrow = arrowGeometry(previous.x, previous.y, tip.x, tip.y)
  const ends = associationEnds(relation)
  const arrowStyle = messageStyle?.arrow ?? (ends.length ? 'none' : spec.arrow)
  const points = path.map(({ x, y }) => `${x},${y}`).join(' ')
  const center = routeMidpoint(path)
  const mid = labelPositions?.get(relation.id) ?? center
  const size = numberValue(style, 'labelFontSize', 10.5)
  const name = message ? '' : relationshipCaption(relation.type, relation.name, diagramKind ?? '')
  const label = message?.caption ?? layoutRelationshipLabel(name, size)
  const labelX = message?.caption?.x ?? mid.x - label.width / 2
  const labelY = message?.caption?.y ?? mid.y - label.height / 2
  return <g data-preview-relation={relation.id} data-change={change}>
    {change && <polyline points={points} fill="none" stroke={CHANGE_COLORS[change]} strokeWidth={width + 5} opacity=".26" />}
    <polyline points={points} fill="none" stroke={color} strokeWidth={width} strokeDasharray={dash || undefined} />
    {arrowStyle === 'open' && <polyline points={`${arrow.v1} ${tip.x},${tip.y} ${arrow.v2}`} fill="none" stroke={color} strokeWidth={width} />}
    {(arrowStyle === 'filled' || arrowStyle === 'hollow') && <polygon points={arrow.points} fill={arrowStyle === 'filled' ? color : PAPER} stroke={color} strokeWidth={width} />}
    <AssociationEndLabels ends={ends} path={path} fontSize={size} color={color} paper={PAPER}
      positionOf={end => labelPositions?.get(associationLabelKey(relation.id, end))} />
    {(name || message?.caption) && <g>
      {!message && <EdgeTextLeader route={path} color={color}
        box={{ x: labelX, y: labelY, w: label.width, h: label.height }} />}
      <rect x={labelX} y={labelY} width={label.width} height={label.height} rx="2" fill={PAPER} />
      <SvgTextLines lines={label.lines} step={label.step} x={message?.caption?.textX ?? mid.x} y={labelY + 3 + label.step / 2}
        textAnchor={message?.self ? 'start' : 'middle'} dominantBaseline="central"
        fontFamily="monospace" fontSize={message?.caption?.fontSize ?? size} fill={color} />
    </g>}
    <title>{message?.label || relation.name || relation.type}</title>
  </g>
}

function DiagramSnapshot({ scene, context, viewBox, changes, side, onPan }: {
  scene: Scene
  context: DiagramViewContext
  viewBox: string
  changes?: ReturnType<typeof changesBetween>
  side: 'before' | 'after'
  onPan: (dx: number, dy: number) => void
}) {
  const gradientPrefix = 'snapshot-' + useId().replace(/[^a-zA-Z0-9_-]/g, '')
  const gesture = useRef<{ x: number; y: number; scale: number } | null>(null)
  const bounds = boundsOf(scene, context.frameDefaultOpen)
  const placements = useMemo(() => interfaceNamePlacementsOf(scene.byId, scene.routes, scene.relations), [scene])
  const routingById = new Map(scene.routing.nodes.map(node => [node.id, node.rect]))
  const { diagram, sequence } = scene
  if (!diagram) return <div className="project-diagram-empty">{t('此版本没有这张图')}</div>
  if (!bounds) return <div className="project-diagram-empty">{t('当前图暂无元素')}</div>
  const frame = frameEnabledOf(diagram, context.frameDefaultOpen)
  const fixedFrame = frame ? fixedFrameOf(scene.frameStyle) : undefined
  const frameRect = fixedFrame ?? { x: bounds.left, y: bounds.top, w: bounds.right - bounds.left, h: bounds.bottom - bounds.top }
  const { label: frameTitle, fontSize: frameSize } = snapshotTitle(scene, fixedFrame?.w)
  const frameBorder = colorOr(scene.frameStyle, 'frameBorder', '#727f8d')
  const changeOnSide = (map: ReadonlyMap<string, Change> | undefined, id: string) => {
    const change = map?.get(id)
    return (side === 'before' && change === 'added') || (side === 'after' && change === 'removed') ? undefined : change
  }
  const swimlaneLayout = diagram.kind === 'act' ? swimlaneLayoutOf(diagram.style) : undefined
  const nodeContext = { ...context, ...scene, swimlaneLayout,
    paint: (fill: string) => fill.replace(/^url\(#/, `url(#${gradientPrefix}-`) }
  const marks = new Set(sequence?.fragments.map(fragment => fragment.element.id))
  const nodeOutline = (position: CanvasPosition, change: Change) => {
    const lifeline = scene.seqLifelineById.get(position.element.id)
    return <rect x={(lifeline?.x ?? position.x) - 4} y={(lifeline?.y ?? position.y) - 4}
      width={(lifeline?.width ?? position.w) + 8} height={(lifeline?.height ?? position.h) + 8}
      fill="none" stroke={CHANGE_COLORS[change]} strokeWidth="2" strokeDasharray="6 4" />
  }
  return <svg className="project-diagram-preview" role="img" aria-label={diagram.name} viewBox={viewBox}
    onPointerDown={event => {
      if (event.button !== 0) return
      const scale = event.currentTarget.getScreenCTM()?.a
      if (!scale) return
      gesture.current = { x: event.clientX, y: event.clientY, scale }
      event.currentTarget.setPointerCapture(event.pointerId)
    }}
    onPointerMove={event => {
      const start = gesture.current
      if (!start) return
      onPan((start.x - event.clientX) / start.scale, (start.y - event.clientY) / start.scale)
      gesture.current = { ...start, x: event.clientX, y: event.clientY }
    }}
    onLostPointerCapture={() => { gesture.current = null }}>
    <defs>{CANVAS_GRADIENTS.map(g => <linearGradient key={g.id} id={`${gradientPrefix}-${g.id}`}
      x1="0" y1="0" x2={g.vertical ? '0' : '1'} y2={g.vertical ? '1' : '0'}>
      <stop offset="0%" stopColor={g.from} /><stop offset="100%" stopColor={g.to} />
    </linearGradient>)}</defs>
    {frame && !sequence?.frame && <g data-frame="true" data-frame-fixed={fixedFrame ? 'true' : undefined}>
      <rect x={frameRect.x} y={frameRect.y} width={frameRect.w} height={frameRect.h}
        fill={PAPER} stroke={frameBorder} strokeWidth={numberValue(scene.frameStyle, 'frameBorderWidth', 1)} />
      <text x={frameRect.x + 10} y={frameRect.y + 16} fontSize={frameSize} fill={colorOr(scene.frameStyle, 'frameKindColor', '#2c7a7b')}>{diagram.kind}</text>
      <SvgTextLines lines={frameTitle.lines} step={frameTitle.step} x={frameRect.x + 10} y={frameRect.y + 34}
        fontSize={frameSize} fill={colorOr(scene.frameStyle, 'frameText', '#27364c')} />
    </g>}
    {sequence?.frame && <g>
      <rect x={sequence.frame.x} y={sequence.frame.y} width={sequence.frame.width} height={sequence.frame.height} fill="none" stroke={frameBorder} />
      <SvgTextLines lines={sequence.frame.title.lines} step={sequence.frame.title.step}
        x={sequence.frame.x + 9} y={sequence.frame.y + 5 + sequence.frame.title.step / 2}
        dominantBaseline="central" fontSize={sequence.frame.titleSize} />
    </g>}
    {sequence?.fragments.map(fragment => <g key={fragment.element.id}>
      <rect x={fragment.x} y={fragment.y} width={fragment.width} height={fragment.height} fill="none" stroke={frameBorder} />
      <SvgTextLines lines={fragment.title.lines} step={fragment.title.step} x={fragment.x + 8}
        y={fragment.y + 3 + fragment.title.step / 2} dominantBaseline="central" fontSize={11} />
      {fragment.operandLines.map((y, index) => <g key={y}>
        <line x1={fragment.x} x2={fragment.x + fragment.width} y1={y} y2={y} stroke={frameBorder} strokeDasharray="4 3" />
        <SvgTextLines lines={fragment.guardLabels[index].lines} step={fragment.guardLabels[index].step}
          x={fragment.x + 10} y={y + 4 + fragment.guardLabels[index].step / 2} dominantBaseline="central" fontSize={11} />
      </g>)}
    </g>)}
    {scene.ports.map(port => {
      const route = scene.routes.get(port.id)
      return route && <polyline key={port.id} points={route.map(({ x, y }) => `${x},${y}`).join(' ')}
        fill="none" stroke="#9aa5b1" strokeWidth="1.2" strokeDasharray="2 2" />
    })}
    {scene.positions.map(position => {
      const id = position.element.id
      if (id === sequence?.frame?.element.id || marks.has(id)) return null
      const change = changeOnSide(changes?.nodes, id)
      return <g key={id} data-preview-node={id} data-change={change}>
        {renderDiagramNode(position, nodeContext, placements.get(id) ?? 'below')}
        {change && nodeOutline(position, change)}
      </g>
    })}
    {scene.instances.map(({ id, position }) => {
      const change = changeOnSide(changes?.nodes, id)
      return <g key={id} data-preview-instance={id} data-change={change}>
        {change && nodeOutline(position, change)}
        {renderDiagramNode(position, nodeContext, 'below')}
      </g>
    })}
    {swimlaneLayout === 'grid' && <SwimlaneGrid positions={scene.positions} />}
    {sequence?.activations.map(a => <rect key={`${a.lifelineId}/${a.y}/${a.depth}`} x={a.x} y={a.y}
      width={a.width} height={a.height} fill="#ecf3fd" stroke={frameBorder} />)}
    {sequence?.messages.map(message => <Stroke key={message.relation.id} relation={message.relation} message={message}
      path={pathForMessage(message)} diagramId={diagram.id} sharedStyle={scene.edgeStyles?.[message.relation.id]}
      change={changeOnSide(changes?.lines, message.relation.id)} />)}
    {scene.relations.map(relation => {
      const route = scene.routes.get(relation.id)
      const source = routingById.get(relation.sourceId)
      const target = routingById.get(relation.targetId)
      const from = scene.byId.get(relation.sourceId)
      const to = scene.byId.get(relation.targetId)
      if (!route || route.length < 2 || !source || !target || !from || !to) return null
      const path = [clipDiagramEnd(from.element.type, route[0], route[1], source),
        ...route.slice(1, -1), clipDiagramEnd(to.element.type, route.at(-1)!, route.at(-2)!, target)]
      return <Stroke key={relation.id} relation={relation} path={path} diagramId={diagram.id} diagramKind={diagram.kind}
        sharedStyle={scene.edgeStyles?.[relation.id]} labelPositions={scene.labelPositions}
        change={changeOnSide(changes?.lines, relation.id)} />
    })}
  </svg>
}

export function ExportDiagram({ snapshot, id, context }: {
  snapshot: ModelSnapshot; id: string; context: DiagramViewContext
}) {
  const data = buildScene(snapshot, id, context)
  const { nodes, edges } = data.routing
  const scene = withRoutes(data, routeDiagramEdges(nodes, edges))
  const box = boundsOf(scene, context.frameDefaultOpen)
  if (!box) return null
  const viewBox = [box.left, box.top, box.right - box.left, box.bottom - box.top].join(' ')
  return <DiagramSnapshot scene={scene}
    context={context} viewBox={viewBox} side="after" onPan={() => {}} />
}

export function DiagramComparison({ id, before, after, context }: { id: string; before?: Version; after: Version; context: DiagramViewContext }) {
  const previous = useScene(before?.snapshot, id, 'before', context)
  const current = useScene(after.snapshot, id, 'after', context)
  const changes = useMemo(() => before ? changesBetween(previous, current, id) : undefined, [before, previous, current, id])
  const [zoom, setZoom] = useState(1)
  const [pan, setPan] = useState({ x: 0, y: 0 })
  const frames = [boundsOf(previous, context.frameDefaultOpen), boundsOf(current, context.frameDefaultOpen)].filter(frame => frame !== null)
  const left = Math.min(...frames.map(frame => frame.left), frames.length ? Infinity : 0)
  const top = Math.min(...frames.map(frame => frame.top), frames.length ? Infinity : 0)
  const width = Math.max(...frames.map(frame => frame.right), frames.length ? -Infinity : 640) - left
  const height = Math.max(...frames.map(frame => frame.bottom), frames.length ? -Infinity : 400) - top
  const viewBox = `${left + pan.x + width * (1 - 1 / zoom) / 2} ${top + pan.y + height * (1 - 1 / zoom) / 2} ${width / zoom} ${height / zoom}`
  const onPan = (dx: number, dy: number) => setPan(point => ({
    x: Math.min(width, Math.max(-width, point.x + dx)), y: Math.min(height, Math.max(-height, point.y + dy)),
  }))
  const entries = changes && [
    ['新增图形 {count}', changes.counts.added], ['移除图形 {count}', changes.counts.removed],
    ['位置变化 {count}', changes.counts.moved], ['尺寸变化 {count}', changes.counts.resized],
    ['图形样式变化 {count}', changes.counts.styled], ['图形名称或类型变化 {count}', changes.counts.renamed],
    ['走线变化 {count}', changes.counts.rerouted], ['其他连线变化 {count}', changes.counts.relationChanges],
  ] as const
  return <div className="project-diagram-comparison">
    <div className="project-actions">
      <button type="button" aria-label={t('缩小')} disabled={zoom <= 0.5} onClick={() => setZoom(value => Math.max(0.5, value / 1.25))}>−</button>
      <button type="button" onClick={() => { setZoom(1); setPan({ x: 0, y: 0 }) }}>{t('适应窗口')}</button>
      <button type="button" aria-label={t('放大')} disabled={zoom >= 6} onClick={() => setZoom(value => Math.min(6, value * 1.25))}>＋</button>
      {before && <span>{t('两图同步缩放和平移')}</span>}
    </div>
    <div className={`project-diagram-pair${before ? ' paired' : ''}`}>
      {before && <figure><figcaption>{before.label}</figcaption>
        <DiagramSnapshot scene={previous} side="before" changes={changes} context={context} viewBox={viewBox} onPan={onPan} />
      </figure>}
      <figure><figcaption>{after.label}</figcaption>
        <DiagramSnapshot scene={current} side="after" changes={changes} context={context} viewBox={viewBox} onPan={onPan} />
      </figure>
    </div>
    {changes && entries && <div className="project-diagram-summary" role="status">
      {entries.filter(([, count]) => count > 0).map(([label, count]) => <span key={label}>{t(label, { count })}</span>)}
      {changes.frame && <span>{t('图名或图框变化')}</span>}
      {!changes.frame && entries.every(([, count]) => count === 0) && <span>{t('图纸布局和样式一致')}</span>}
    </div>}
  </div>
}
