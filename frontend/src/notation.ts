// 十图记法层（SysML 九图 + UML 扩展图）：关系连线样式、元素形状分类、边框相交几何。
// 渲染器禁止按图类型硬编码，形状/样式集中在此，新增图类型只改这里。

export type ShapeKind =
  | 'block'
  | 'classifier'
  | 'component'
  | 'node'
  | 'interface'
  | 'enumeration'
  | 'datatype'
  | 'artifact'
  | 'requirement'
  | 'usecase'
  | 'state'
  | 'pseudostate'
  | 'action'
  | 'control'
  | 'object'
  | 'actor'
  | 'package'
  | 'port'
  | 'flowport'
  | 'comment'
  | 'frame'
  | 'swimlane'
  | 'lifeline'
  | 'default'

export interface RelStyle {
  color: string
  dashed: boolean
  arrow: 'filled' | 'hollow' | 'open' | 'none'
  label: string
  width?: number
}

// 关系类型 → 记法样式。键统一小写，匹配时忽略大小写与连字符。
const RELATIONSHIP_STYLES: Record<string, RelStyle> = {
  satisfy: { color: '#2b6cb0', dashed: false, arrow: 'filled', label: 'satisfy' },
  verify: { color: '#2c7a7b', dashed: false, arrow: 'filled', label: 'verify' },
  refine: { color: '#6b46c1', dashed: true, arrow: 'open', label: 'refine' },
  derive: { color: '#6b46c1', dashed: true, arrow: 'open', label: 'derive' },
  devereq: { color: '#6b46c1', dashed: true, arrow: 'open', label: 'derive' },
  derivereqt: { color: '#6b46c1', dashed: true, arrow: 'open', label: 'deriveReqt' },
  allocate: { color: '#805ad5', dashed: true, arrow: 'open', label: 'allocate' },
  constraintparameter: { color: '#805ad5', dashed: true, arrow: 'open', label: 'constraintParameter' },
  trace: { color: '#718096', dashed: true, arrow: 'open', label: 'trace' },
  copy: { color: '#718096', dashed: true, arrow: 'open', label: 'copy' },
  association: { color: '#2d3748', dashed: false, arrow: 'none', label: '' },
  generalization: { color: '#2d3748', dashed: false, arrow: 'hollow', label: '' },
  dependency: { color: '#a0522d', dashed: true, arrow: 'open', label: 'depend' },
  include: { color: '#2f855a', dashed: true, arrow: 'open', label: 'include' },
  extend: { color: '#c05621', dashed: true, arrow: 'open', label: 'extend' },
  flow: { color: '#3182ce', dashed: false, arrow: 'filled', label: '' },
  itemflow: { color: '#3182ce', dashed: false, arrow: 'filled', label: 'item' },
  objectflow: { color: '#3182ce', dashed: true, arrow: 'filled', label: '' },
  controlflow: { color: '#dd6b20', dashed: false, arrow: 'filled', label: '' },
  connector: { color: '#4a5568', dashed: false, arrow: 'filled', label: '' },
  delegation: { color: '#4a5568', dashed: true, arrow: 'filled', label: 'delegate' },
  binding: { color: '#805ad5', dashed: false, arrow: 'filled', label: 'binding' },
  containment: { color: '#a0aec0', dashed: false, arrow: 'none', label: '' },
  import: { color: '#a0aec0', dashed: false, arrow: 'none', label: '' },
  access: { color: '#a0aec0', dashed: false, arrow: 'none', label: '' },
  transition: { color: '#dd6b20', dashed: false, arrow: 'open', label: '' },
  guard: { color: '#dd6b20', dashed: true, arrow: 'open', label: '' },
  region: { color: '#dd6b20', dashed: false, arrow: 'open', label: '' },
  orderedfragment: { color: '#dd6b20', dashed: true, arrow: 'open', label: '' },
  partition: { color: '#dd6b20', dashed: true, arrow: 'open', label: '' },
  message: { color: '#3182ce', dashed: false, arrow: 'filled', label: '' },
  // 依赖家族的扩充：抽象 / 实现 / 接口实现 / 替换 / 使用 / 包合并 / 剖面应用 / 信息流 / 体现
  abstraction: { color: '#a0522d', dashed: true, arrow: 'open', label: 'abstract' },
  realization: { color: '#a0522d', dashed: true, arrow: 'hollow', label: 'realize' },
  interfacerealization: { color: '#2b6cb0', dashed: true, arrow: 'hollow', label: 'implement' },
  substitution: { color: '#a0522d', dashed: true, arrow: 'hollow', label: 'substitute' },
  usage: { color: '#a0522d', dashed: true, arrow: 'open', label: 'use' },
  packagemerge: { color: '#a0aec0', dashed: true, arrow: 'hollow', label: 'merge' },
  profileapplication: { color: '#a16207', dashed: true, arrow: 'open', label: 'apply' },
  informationflow: { color: '#3182ce', dashed: false, arrow: 'open', label: 'info' },
  manifestation: { color: '#4a5568', dashed: true, arrow: 'hollow', label: 'manifest' },
}

export function isRequirementHierarchyRelation(type: string): boolean {
  return ['containment', 'derivereqt', 'generalization', 'refine', 'copy'].includes(normalizeRelKey(type))
}

export function normalizeRelKey(type: string): string {
  return type.toLowerCase().replace(/[^a-z]/g, '')
}

export function relationshipStyle(type: string, diagramKind?: string): RelStyle {
  const base = RELATIONSHIP_STYLES[normalizeRelKey(type)]
  if (base) {
    const arrow = diagramKind === 'uc' && normalizeRelKey(type) === 'association' ? 'none' : base.arrow
    return { ...base, arrow, width: base.width ?? 1 }
  }
  return { color: '#8a95a3', dashed: false, arrow: 'open', label: '', width: 1 }
}

/** Preserve user captions and omit imported generic association captions in use-case diagrams. */
export function relationshipCaption(type: string, name: string | undefined, diagramKind: string): string {
  const label = relationshipStyle(type).label
  if (label) return `«${label}»`
  const caption = name?.trim() ?? ''
  return diagramKind === 'uc' && normalizeRelKey(type) === 'association'
    && /^(association|关联)$/i.test(caption) ? '' : caption
}

// 元素类型（uml 名或枚举 code，忽略大小写） → 形状
//
// 键必须是 normalizeTypeKey 之后的形态（纯小写字母）：早先写成驼峰的 `valueType`
// 永远匹配不上，值类型实际上落到了 default 分支。
const SHAPE_MAP: Record<string, ShapeKind> = {
  block: 'block',
  partproperty: 'block',
  valuetype: 'block',
  constraintblock: 'block',
  constraintproperty: 'block',
  interaction: 'frame',
  activity: 'frame',
  statemachine: 'frame',
  package: 'package',
  modellibrary: 'package',
  model: 'package',
  profile: 'package',
  // 扩展图三件套：构造型与元类按 UML 画成带隔间的类框，标签定义用小类框。
  stereotype: 'classifier',
  metaclass: 'classifier',
  tagdefinition: 'classifier',
  diagramtype: 'classifier',
  requirement: 'requirement',
  testcase: 'requirement',
  usecase: 'usecase',
  actor: 'actor',
  lifeline: 'lifeline',
  state: 'state',
  pseudostate: 'pseudostate',
  transition: 'pseudostate',
  action: 'action',
  controlnode: 'control',
  objectnode: 'object',
  port: 'port',
  flowport: 'flowport',
  connector: 'port',
  comment: 'comment',

  // 扩充类型：分类器 / 特征 / 部署。
  // UML 记法各有各的形：类三栏、组件双缺口、部署立方体、接口圆销、
  // 枚举圆角隔间、数据类型双斜线、制品文档折角——不再一律塌缩成普通矩形。
  class: 'classifier',
  interface: 'interface',
  signal: 'classifier',
  datatype: 'datatype',
  primitivetype: 'datatype',
  enumeration: 'enumeration',
  associationclass: 'classifier',
  component: 'component',
  collaboration: 'block',
  informationitem: 'block',
  instancespecification: 'block',
  operation: 'default',
  parameter: 'default',
  reception: 'default',
  node: 'node',
  device: 'node',
  executionenvironment: 'node',
  artifact: 'artifact',
  deploymentspecification: 'artifact',
  valueproperty: 'block',
  referenceproperty: 'block',
  flowproperty: 'block',
  flowspecification: 'default',
  view: 'package',
  viewpoint: 'package',
  rationale: 'comment',
  problem: 'comment',

  // 扩充类型：活动控制节点与结构化节点
  initialnode: 'control',
  activityfinalnode: 'control',
  flowfinalnode: 'control',
  decisionnode: 'control',
  mergenode: 'control',
  forknode: 'control',
  joinnode: 'control',
  datastorenode: 'object',
  centralbuffernode: 'object',
  activityparameternode: 'object',
  structuredactivitynode: 'frame',
  expansionregion: 'frame',
  interruptibleactivityregion: 'frame',
  activitypartition: 'swimlane',
  allocateactivitypartition: 'swimlane',
  valuepin: 'default',
  actioninputpin: 'default',

  // 扩充类型：交互片段与状态机细节
  interactionuse: 'frame',
  stateinvariant: 'frame',
  continuation: 'frame',
  gate: 'default',
  considerignorefragment: 'frame',
  actionexecutionspecification: 'default',
  behaviorexecutionspecification: 'default',
  destructionoccurrencespecification: 'default',
  protocolstatemachine: 'frame',
  finalstate: 'state',
  connectionpointreference: 'pseudostate',

  // 扩充类型：§7 模板 / §8 值规格与观察 / §13 事件 / §15-§17 细节
  templatesignature: 'default',
  redefinabletemplatesignature: 'default',
  templateparameter: 'default',
  classifiertemplateparameter: 'default',
  templatebinding: 'default',
  templateparametersubstitution: 'default',
  opaqueexpression: 'default',
  instancevalue: 'default',
  durationobservation: 'default',
  timeobservation: 'default',
  durationinterval: 'default',
  timeinterval: 'default',
  intervalconstraint: 'frame',
  durationconstraint: 'frame',
  timeconstraint: 'frame',
  opaqueaction: 'action',
  outputpin: 'default',
  variable: 'object',
  exceptionhandler: 'control',
  property: 'block',
  slot: 'default',
  messageoccurrencespecification: 'default',
  executionoccurrencespecification: 'default',
  interactionoperand: 'frame',
  partdecomposition: 'frame',
  interactionconstraint: 'frame',
  generalordering: 'default',
  region: 'frame',
  trigger: 'default',
  signalevent: 'default',
  callevent: 'default',
  timeevent: 'default',
  changeevent: 'default',
  anyreceiveevent: 'default',
}

export function normalizeTypeKey(type: string): string {
  return type.toLowerCase().replace(/[^a-z]/g, '')
}

export function shapeOf(type: string): ShapeKind {
  return SHAPE_MAP[normalizeTypeKey(type)] ?? 'default'
}

/** 泳道顶部标题栏高度：渲染与自动排布共用，保证动作不会压进标题栏。 */
export const SWIMLANE_HEADER = 34

/** 是否活动分区（泳道）：含 SysML 的分配活动分区。 */
export function isPartitionType(type: string): boolean {
  const key = normalizeTypeKey(type)
  return key === 'activitypartition' || key === 'allocateactivitypartition'
}

/** 活动图里分区归属以「动作落在泳道内」表达，不画连线；其它图种保留虚线记法。 */
export function isLaneMembershipRelation(type: string, diagramKind: string): boolean {
  return diagramKind === 'act' && normalizeRelKey(type) === 'partition'
}

/** UML 活动控制节点的标准图形种类；普通 controlnode 返回 null 仍画圆角框。 */
export type ControlGlyph = 'initial' | 'final' | 'flowfinal' | 'decision' | 'merge' | 'fork' | 'join'

const CONTROL_GLYPHS: Record<string, ControlGlyph> = {
  initialnode: 'initial',
  activityfinalnode: 'final',
  flowfinalnode: 'flowfinal',
  decisionnode: 'decision',
  mergenode: 'merge',
  forknode: 'fork',
  joinnode: 'join',
}

export function controlGlyph(type: string): ControlGlyph | null {
  return CONTROL_GLYPHS[normalizeTypeKey(type)] ?? null
}

/** 控制节点图形的规范尺寸：连线贴到图形边界而非旧的大方框，记法宽高也按它落库。 */
export const CONTROL_SIZE: Record<ControlGlyph, { w: number; h: number }> = {
  initial: { w: 24, h: 24 },
  final: { w: 30, h: 30 },
  flowfinal: { w: 28, h: 28 },
  decision: { w: 88, h: 56 },
  merge: { w: 88, h: 56 },
  fork: { w: 88, h: 10 },
  join: { w: 88, h: 10 },
}

export function controlSizeOf(type: string): { w: number; h: number } | undefined {
  const glyph = controlGlyph(type)
  return glyph ? CONTROL_SIZE[glyph] : undefined
}

const clampNum = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value))

/** 读取按图持久化的手动走线（关系 properties 的 route:<diagramId>），非法数据退回自动路由。 */
export function readRoute(
  properties: Record<string, unknown> | undefined,
  diagramId: string,
): RoutePoint[] | null {
  return readRoutePoints(properties?.[`route:${diagramId}`])
}

export function readLayoutRoute(properties: Record<string, unknown> | undefined, diagramId: string): RoutePoint[] | null {
  return readRoutePoints(properties?.[`autoRoute:${diagramId}`])
}

function readRoutePoints(raw: unknown): RoutePoint[] | null {
  if (!Array.isArray(raw) || raw.length < 2) {
    return null
  }
  const points: RoutePoint[] = []
  for (const item of raw) {
    if (typeof item !== 'object' || item === null) return null
    const x = (item as Record<string, unknown>).x
    const y = (item as Record<string, unknown>).y
    if (typeof x !== 'number' || typeof y !== 'number' || !Number.isFinite(x) || !Number.isFinite(y)) {
      return null
    }
    const rawAnchor = (item as Record<string, unknown>).anchor
    const anchor = rawAnchor && typeof rawAnchor === 'object' ? rawAnchor as Record<string, unknown> : null
    const side = anchor?.side
    const ratio = anchor?.ratio
    if ((side === 'top' || side === 'right' || side === 'bottom' || side === 'left')
      && typeof ratio === 'number' && Number.isFinite(ratio) && ratio >= 0 && ratio <= 1) {
      points.push({ x, y, anchor: { side, ratio } })
    } else {
      points.push({ x, y })
    }
  }
  return points
}

/** 去掉重合点与共线中间点，拖拽后不留零长度段。 */
export function simplifyRoute(points: RoutePoint[], tolerance = 0.5): RoutePoint[] {
  const same = (a: number, b: number) => a === b || Math.abs(a - b) < tolerance
  const out: RoutePoint[] = []
  for (const point of points) {
    const last = out[out.length - 1]
    if (last && same(last.x, point.x) && same(last.y, point.y)) continue
    out.push(point)
  }
  for (let i = 1; i < out.length - 1; i++) {
    const a = out[i - 1]
    const b = out[i]
    const c = out[i + 1]
    const collinear = (same(a.x, b.x) && same(b.x, c.x)) || (same(a.y, b.y) && same(b.y, c.y))
    if (collinear) {
      out.splice(i, 1)
      i--
    }
  }
  return out
}

/** 端点重挂：节点被移动后把首尾段重新贴到图形边界，必要时补一个直角肘。 */
function anchorEnd(rect: RouteRect, neighbor: RoutePoint): RoutePoint[] {
  const cx = rect.x + rect.w / 2
  const cy = rect.y + rect.h / 2
  if (Math.abs(neighbor.x - cx) >= Math.abs(neighbor.y - cy)) {
    const sideX = neighbor.x >= cx ? rect.x + rect.w : rect.x
    const y = clampNum(neighbor.y, rect.y, rect.y + rect.h)
    const edge = { x: sideX, y }
    return Math.abs(y - neighbor.y) < 0.5 ? [edge] : [edge, { x: sideX, y: neighbor.y }]
  }
  const sideY = neighbor.y >= cy ? rect.y + rect.h : rect.y
  const x = clampNum(neighbor.x, rect.x, rect.x + rect.w)
  const edge = { x, y: sideY }
  return Math.abs(x - neighbor.x) < 0.5 ? [edge] : [edge, { x: neighbor.x, y: sideY }]
}

export function reattachRoute(points: RoutePoint[], source: RouteRect, target: RouteRect): RoutePoint[] {
  if (points.length < 3) {
    return points
  }
  const head = anchorEnd(source, points[1])
  const tail = anchorEnd(target, points[points.length - 2]).reverse()
  return simplifyRoute([...head, ...points.slice(1, -1), ...tail])
}

export function nearestRouteSegment(points: RoutePoint[], point: RoutePoint): number {
  let best = 0
  let distance = Infinity
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i], b = points[i + 1]
    const x = b.x - a.x, y = b.y - a.y
    const lengthSquared = x * x + y * y
    const ratio = lengthSquared ? clampNum(((point.x - a.x) * x + (point.y - a.y) * y) / lengthSquared, 0, 1) : 0
    const gap = Math.hypot(point.x - a.x - ratio * x, point.y - a.y - ratio * y)
    if (gap < distance) {
      distance = gap
      best = i
    }
  }
  return best
}

/** Translate the picked segment and reattach nearby ends from the direction of the new run. */
export function moveRouteSegment(
  points: RoutePoint[], index: number, delta: RoutePoint,
  source: { rect: RouteRect; footprint?: RouteRect }, target: { rect: RouteRect; footprint?: RouteRect },
  straight = false,
): RoutePoint[] {
  const a = points[index]
  const b = points[index + 1]
  if (!a || !b) return points
  const length = Math.hypot(b.x - a.x, b.y - a.y)
  if (!length) return points
  const nx = (a.y - b.y) / length, ny = (b.x - a.x) / length
  const distance = delta.x * nx + delta.y * ny
  if (Math.abs(distance) < 0.001) return points
  const shift = (point: RoutePoint): RoutePoint => ({ x: point.x + distance * nx, y: point.y + distance * ny })
  const attach = (point: RoutePoint, node: typeof source): RoutePoint =>
    routeAnchorPoint(nearestRouteAnchor(point, node.rect, node.footprint), node.rect)
  const shiftedA = shift(a), shiftedB = shift(b)
  if (straight) return [attach(shiftedA, source), attach(shiftedB, target)]

  const before = index <= 1 ? attachMovedRun(shiftedA, shiftedB, source) : [...points.slice(0, index), shiftedA]
  const after = index >= points.length - 3 ? attachMovedRun(shiftedB, shiftedA, target).reverse()
    : [shiftedB, ...points.slice(index + 2)]
  return simplifyRoute([...before, ...after], 0)
}

/** If the translated run enters the node, stop at its first boundary instead of keeping the old elbow. */
function attachMovedRun(point: RoutePoint, neighbor: RoutePoint, { rect, footprint }: { rect: RouteRect; footprint?: RouteRect }): RoutePoint[] {
  const horizontal = point.y === neighbor.y
  const axis = horizontal ? 'x' : 'y'
  const cross = horizontal ? 'y' : 'x'
  const direction = Math.sign(point[axis] - neighbor[axis])
  const side = horizontal ? (direction > 0 ? 'left' : 'right') : (direction > 0 ? 'top' : 'bottom')
  const low = rect[cross]
  const high = low + (horizontal ? rect.h : rect.w)
  const face = rect[axis] + (direction < 0 ? (horizontal ? rect.w : rect.h) : 0)
  if (point[cross] >= low && point[cross] <= high && routeSideExposed(side, rect, footprint)
    && (face - neighbor[axis]) * direction >= 0 && (point[axis] - face) * direction >= 0) {
    return [horizontal ? { x: face, y: point.y } : { x: point.x, y: face }]
  }

  // At a corner, use the side facing the translated point so the final leg enters from outside.
  const preferred = point.x < rect.x ? 'left' : point.x > rect.x + rect.w ? 'right'
    : point.y < rect.y ? 'top' : point.y > rect.y + rect.h ? 'bottom' : side
  const anchor = nearestRouteAnchor(point, rect, footprint, preferred)
  const end = routeAnchorPoint(anchor, rect)
  const corner = anchor.side === 'left' || anchor.side === 'right'
    ? { x: point.x, y: end.y } : { x: end.x, y: point.y }
  return [end, corner, point]
}

/** 估算文本像素宽：CJK 全角按字号计，拉丁/数字按比例计。 */
export function textWidth(text: string, fontSize: number, latinWidth = 0.62): number {
  let width = 0
  for (const ch of text) {
    width += (ch.codePointAt(0) ?? 0) > 0x2e7f ? fontSize : fontSize * latinWidth
  }
  return width
}

/** Preserve authored line breaks and all characters, including long identifiers without spaces. */
export function wrapLabel(text: string, maxWidth: number, fontSize: number, latinWidth = 0.95): string[] {
  const lines: string[] = []
  for (const paragraph of text.split(/\r\n|[\n\r]/)) {
    let current = ''
    let width = 0
    for (const token of paragraph.match(/\s+|[^\s/]+\/?|\/+?/gu) ?? []) {
      const tokenWidth = textWidth(token, fontSize, latinWidth)
      if (current && width + tokenWidth > maxWidth && tokenWidth <= maxWidth && token.trim()) {
        lines.push(current)
        current = ''
        width = 0
      }
      for (const ch of token) {
        const glyphWidth = textWidth(ch, fontSize, latinWidth)
        if (current && width + glyphWidth > maxWidth) {
          lines.push(current)
          current = ''
          width = 0
        }
        current += ch
        width += glyphWidth
      }
    }
    lines.push(current)
  }
  return lines
}

export function layoutLabel(text: string, maxWidth: number, fontSize: number, latinWidth = 0.95) {
  const lines = wrapLabel(text, maxWidth, fontSize, latinWidth)
  const step = Math.ceil(fontSize * 1.25)
  return {
    lines, step, height: lines.length * step,
    width: lines.reduce((width, line) => Math.max(width, textWidth(line, fontSize, latinWidth)), 0),
  }
}

export function layoutRelationshipLabel(text: string, fontSize: number, maxWidth = 220) {
  const layout = layoutLabel(text, maxWidth, fontSize, 0.7)
  return { ...layout, width: layout.width + 10, height: layout.height + 6 }
}

/**
 * 是否「垫底」形状：自带不透明底，必须比同图其它元素先画，否则后画的元素会被它盖住。
 * 泳道如此，序列图的生命线表头 + 竖线也如此（消息线要压在虚线之上）。
 */
export function isBackdropShape(shape: ShapeKind): boolean {
  return shape === 'swimlane' || shape === 'lifeline'
}

/** 计算箭头多边形（filled / hollow）或 V 形（open）的路径点。 */
export function arrowGeometry(
  sx: number,
  sy: number,
  tx: number,
  ty: number,
  size = 9,
): { points: string; v1: string; v2: string } {
  const angle = Math.atan2(ty - sy, tx - sx)
  const spread = Math.PI / 7
  const a1 = { x: tx - size * Math.cos(angle - spread), y: ty - size * Math.sin(angle - spread) }
  const a2 = { x: tx - size * Math.cos(angle + spread), y: ty - size * Math.sin(angle + spread) }
  return {
    points: `${tx},${ty} ${a1.x},${a1.y} ${a2.x},${a2.y}`,
    v1: `${a1.x},${a1.y}`,
    v2: `${a2.x},${a2.y}`,
  }
}

export type RouteAnchor = { side: 'left' | 'right' | 'top' | 'bottom'; ratio: number }

export interface RoutePoint {
  x: number
  y: number
  anchor?: RouteAnchor
}

function routeSideExposed(side: RouteAnchor['side'], box: RouteRect, footprint?: RouteRect): boolean {
  return !footprint || (side !== 'top' && side !== 'bottom')
    || (side === 'top' ? box.y <= footprint.y + 0.1 : box.y + box.h >= footprint.y + footprint.h - 0.1)
}

/** Project a pointer onto the closest point of the node perimeter. */
export function nearestRouteAnchor(point: RoutePoint, box: RouteRect, footprint?: RouteRect, preferred?: RouteAnchor['side']): RouteAnchor {
  const fx = clampNum((point.x - box.x) / Math.max(box.w, 0.001), 0, 1)
  const fy = clampNum((point.y - box.y) / Math.max(box.h, 0.001), 0, 1)
  const candidates: RouteAnchor[] = [
    { side: 'left', ratio: fy }, { side: 'right', ratio: fy },
    { side: 'top', ratio: fx }, { side: 'bottom', ratio: fx },
  ]
  const distance = (anchor: RouteAnchor) => {
    const projected = routeAnchorPoint(anchor, box)
    return Math.hypot(projected.x - point.x, projected.y - point.y)
  }
  const exposed = candidates.filter(({ side }) => routeSideExposed(side, box, footprint))
  return exposed.reduce((best, candidate) => {
    const gap = distance(candidate) - distance(best)
    return gap < 0 || (gap === 0 && candidate.side === preferred) ? candidate : best
  })
}

/** Keep the side of the actual lead when the same corner belongs to two sides. */
export function routeEndAnchor(point: RoutePoint, neighbor: RoutePoint, box: RouteRect, footprint?: RouteRect): RouteAnchor {
  const dx = neighbor.x - point.x, dy = neighbor.y - point.y
  const side = Math.abs(dx) >= Math.abs(dy) ? (dx < 0 ? 'left' : 'right') : (dy < 0 ? 'top' : 'bottom')
  return point.anchor ?? nearestRouteAnchor(point, box, footprint, side)
}

export function routeAnchorPoint({ side, ratio }: RouteAnchor, box: RouteRect): RoutePoint {
  if (side === 'left' || side === 'right') return { x: box.x + (side === 'right' ? box.w : 0), y: box.y + ratio * box.h }
  return { x: box.x + ratio * box.w, y: box.y + (side === 'bottom' ? box.h : 0) }
}

/** Geometry shared by the participant glyph and its connection endpoints. */
export function actorBodyBox({ x, y, w, h }: RouteRect): RouteRect {
  const height = Math.min(54, Math.max(h * 0.42, h - 18))
  const width = Math.min(w, height * 0.96)
  return { x: x + (w - width) / 2, y: y + Math.max(0, (h - height - 18) / 2), w: width, h: height }
}

export function actorCaption(box: RouteRect, body: RouteRect, name: string, requestedSize: number) {
  const top = body.y + body.h + 4
  const fontSize = requestedSize
  const label = layoutLabel(name, Math.max(fontSize, box.w - 6), fontSize, 0.62)
  const w = label.width
  const visibleHeight = label.height - label.step + fontSize
  return { ...label, fontSize, bounds: { x: box.x + (box.w - w) / 2, y: top, w, h: visibleHeight } }
}

export function actorParts({ x, y, w, h }: RouteRect) {
  const cx = x + w / 2
  const headR = Math.min(h * 0.137, w * 0.22)
  const headCy = y + headR
  const arms = y + h * 0.53
  const hips = y + h * 0.66
  return { head: { x: cx, y: headCy }, headR, segments: [
    [{ x: cx, y: headCy + headR }, { x: cx, y: hips }],
    [{ x, y: arms }, { x: x + w, y: arms }],
    [{ x: cx, y: hips }, { x, y: y + h }],
    [{ x: cx, y: hips }, { x: x + w, y: y + h }],
  ] as const }
}

/** Locate the first painted part of the actor on the lead. */
export function actorRoutePoint(point: RoutePoint, next: RoutePoint, box: RouteRect): RoutePoint {
  const { head, headR, segments } = actorParts(box)
  const dx = point.x - next.x, dy = point.y - next.y
  const square = dx * dx + dy * dy
  if (!square) return point
  const sx = next.x - head.x, sy = next.y - head.y
  const dot = sx * dx + sy * dy
  const discriminant = dot * dot - square * (sx * sx + sy * sy - headR * headR)
  const circle = discriminant >= 0 ? (-dot - Math.sqrt(discriminant)) / square : -1
  let nearest = circle >= 0 ? circle : Infinity
  for (const [a, b] of segments) {
    const vx = b.x - a.x, vy = b.y - a.y
    const px = a.x - next.x, py = a.y - next.y
    const det = dx * vy - dy * vx
    if (Math.abs(det) < 0.000001) {
      if (Math.abs(px * dy - py * dx) < 0.000001) {
        const first = (px * dx + py * dy) / square
        const last = first + (vx * dx + vy * dy) / square
        if (Math.max(first, last) >= 0) nearest = Math.min(nearest, Math.max(0, Math.min(first, last)))
      }
      continue
    }
    const along = (px * dy - py * dx) / det
    const distance = (px * vy - py * vx) / det
    if (along >= 0 && along <= 1 && distance >= 0) nearest = Math.min(nearest, distance)
  }
  return Number.isFinite(nearest) ? { x: next.x + nearest * dx, y: next.y + nearest * dy }
    : { x: head.x, y: segments[1][0].y }
}

/** Clip along the actual lead to preserve straight and orthogonal segments. */
export function ellipseRoutePoint(point: RoutePoint, next: RoutePoint, box: RouteRect): RoutePoint {
  if (box.w <= 0 || box.h <= 0) return point
  const rx = box.w / 2, ry = box.h / 2
  const x = box.x + rx, y = box.y + ry
  if (next.x !== point.x && next.y !== point.y) {
    const sx = (next.x - x) / rx, sy = (next.y - y) / ry
    const dx = (point.x - next.x) / rx, dy = (point.y - next.y) / ry
    const a = dx * dx + dy * dy
    const b = sx * dx + sy * dy
    const discriminant = b * b - a * (sx * sx + sy * sy - 1)
    const contact = discriminant >= 0 ? (-b - Math.sqrt(discriminant)) / a : -1
    if (contact >= 0) return { x: next.x + contact * dx * rx, y: next.y + contact * dy * ry }
    const scale = Math.hypot((point.x - x) / rx, (point.y - y) / ry)
    return scale ? { x: x + (point.x - x) / scale, y: y + (point.y - y) / scale } : { x: x + rx, y }
  }
  const horizontalLead = next.y === point.y
  if (horizontalLead) {
    const dx = rx * Math.sqrt(Math.max(0, 1 - ((point.y - y) / ry) ** 2))
    return { x: x + (point.x < x ? -dx : dx), y: point.y }
  }
  const dy = ry * Math.sqrt(Math.max(0, 1 - ((point.x - x) / rx) ** 2))
  return { x: point.x, y: y + (point.y < y ? -dy : dy) }
}

/** Keep room for the interface name while deriving the same circle for drawing and routing. */
export function interfaceCircleBox({ x, y, w, h }: RouteRect): RouteRect {
  const diameter = Math.max(1, Math.min(w, h) * 0.6)
  return { x: x + (w - diameter) / 2, y: y + (h - diameter) / 2, w: diameter, h: diameter }
}

/** Project onto the actual circle, keeping the original axis of a straight or orthogonal lead. */
export function interfaceRoutePoint(point: RoutePoint, next: RoutePoint, box: RouteRect): RoutePoint {
  if (point.x === next.x || point.y === next.y) return ellipseRoutePoint(point, next, box)
  const r = box.w / 2
  const x = box.x + r
  const y = box.y + r
  const dx = point.x - next.x
  const dy = point.y - next.y
  const sx = next.x - x
  const sy = next.y - y
  const a = dx * dx + dy * dy
  const b = sx * dx + sy * dy
  const c = sx * sx + sy * sy - r * r
  const discriminant = b * b - a * c
  if (discriminant >= 0) {
    const root = Math.sqrt(discriminant)
    const entrance = (-b - root) / a
    const exit = (-b + root) / a
    const contact = entrance >= 0 ? entrance : exit
    if (contact >= 0) return { x: next.x + contact * dx, y: next.y + contact * dy }
  }
  // A saved diagonal may skim the bounding square. Its chosen side still maps to the circle.
  const distance = Math.hypot(point.x - x, point.y - y)
  return distance ? { x: x + r * (point.x - x) / distance, y: y + r * (point.y - y) / distance } : { x: x + r, y }
}

export function matchesRouteAnchor(point: RoutePoint, box: RouteRect, anchor: RouteAnchor): boolean {
  const expected = routeAnchorPoint(anchor, box)
  return Math.hypot(expected.x - point.x, expected.y - point.y) < 0.01
}

export interface RouteRect {
  x: number
  y: number
  w: number
  h: number
}

/** 已排布的折线仅在两个端点仍贴住图形时使用。移动或调整图形后回到实时路由。 */
export function routeAnchored(route: RoutePoint[], source: RouteRect, target: RouteRect): boolean {
  function onBorder({ x, y }: RoutePoint, box: RouteRect) {
    const { x: left, y: top, w, h } = box
    const right = left + w
    const bottom = top + h
    const tolerance = 0.1
    return ((Math.abs(x - left) <= tolerance || Math.abs(x - right) <= tolerance)
      && y >= top - tolerance && y <= bottom + tolerance)
      || ((Math.abs(y - top) <= tolerance || Math.abs(y - bottom) <= tolerance)
      && x >= left - tolerance && x <= right + tolerance)
  }
  return onBorder(route[0], source) && onBorder(route[route.length - 1], target)
}

/**
 * 直角折线（曼哈顿）路由：锚点取边框中点，拐段只走水平/垂直，参照标准 UML 泳道图画法。
 * 竖直跨度重叠 → 从左右边中点出入（同高直连，否则在中缝走竖直拐段）；
 * 水平跨度重叠 → 从上下边中点出入（同列直连，否则在中缝走水平拐段）；
 * 完全错开时目标在上方走左右出入的 Z 形、在下方走底边出→目标行高→对边入的 L 形。
 */
export function orthogonalRoute(s: RouteRect, t: RouteRect): RoutePoint[] {
  const scx = s.x + s.w / 2
  const scy = s.y + s.h / 2
  const tcx = t.x + t.w / 2
  const tcy = t.y + t.h / 2
  const yOverlap = s.y < t.y + t.h && t.y < s.y + s.h
  const xOverlap = s.x < t.x + t.w && t.x < s.x + s.w

  const horizontal = (): RoutePoint[] => {
    const right = tcx >= scx
    const a = { x: right ? s.x + s.w : s.x, y: scy }
    const b = { x: right ? t.x : t.x + t.w, y: tcy }
    if (a.y === b.y) {
      return [a, b]
    }
    const midX = (a.x + b.x) / 2
    return [a, { x: midX, y: a.y }, { x: midX, y: b.y }, b]
  }
  const vertical = (): RoutePoint[] => {
    const down = tcy >= scy
    const a = { x: scx, y: down ? s.y + s.h : s.y }
    const b = { x: tcx, y: down ? t.y : t.y + t.h }
    if (a.x === b.x) {
      return [a, b]
    }
    const midY = (a.y + b.y) / 2
    return [a, { x: a.x, y: midY }, { x: b.x, y: midY }, b]
  }

  let route: RoutePoint[]
  if (yOverlap && !xOverlap) {
    route = horizontal()
  } else if (xOverlap && !yOverlap) {
    route = vertical()
  } else if (yOverlap && xOverlap) {
    route = Math.abs(tcx - scx) >= Math.abs(tcy - scy) ? horizontal() : vertical()
  } else if (tcy < scy) {
    route = horizontal()
  } else {
    const a = { x: scx, y: s.y + s.h }
    const b = { x: tcx >= scx ? t.x : t.x + t.w, y: tcy }
    route = [a, { x: scx, y: tcy }, b]
  }

  const dedup: RoutePoint[] = []
  for (const point of route) {
    const last = dedup[dedup.length - 1]
    if (!last || last.x !== point.x || last.y !== point.y) {
      dedup.push(point)
    }
  }
  return dedup.filter((point, i) => {
    if (i === 0 || i === dedup.length - 1) {
      return true
    }
    const prev = dedup[i - 1]
    const next = dedup[i + 1]
    return !((prev.x === point.x && point.x === next.x) || (prev.y === point.y && point.y === next.y))
  })
}

/** 折线按弧长取中点，供关系标签贴线居中。 */
export function routeMidpoint(route: RoutePoint[]): RoutePoint {
  let total = 0
  for (let i = 1; i < route.length; i++) {
    total += Math.abs(route[i].x - route[i - 1].x) + Math.abs(route[i].y - route[i - 1].y)
  }
  let walk = total / 2
  for (let i = 1; i < route.length; i++) {
    const a = route[i - 1]
    const b = route[i]
    const len = Math.abs(b.x - a.x) + Math.abs(b.y - a.y)
    if (walk <= len && len > 0) {
      const k = walk / len
      return { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k }
    }
    walk -= len
  }
  return route[route.length - 1] ?? { x: 0, y: 0 }
}
