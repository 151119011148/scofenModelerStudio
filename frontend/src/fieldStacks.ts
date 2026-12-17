import type { LayoutInput, Placement } from './layout'
import { normalizeTypeKey, textWidth, type RouteRect } from './notation'
import type { ModelElement, StyleMap } from './types'
import { numberValue } from './diagramStyle'
import { METRICS } from './shapeStyle'

type PositionedElement = RouteRect & { element: Pick<ModelElement, 'id' | 'type' | 'ownerId'> }
export type FieldStack = { header: PositionedElement; rows: PositionedElement[]; bounds: RouteRect }

const COMPARTMENT_BY_TYPE: Record<string, string> = {
  property: '属性',
  part: '部件属性',
  partproperty: '部件属性',
  referenceproperty: '引用属性',
  valueproperty: '值属性',
  flowproperty: '流属性',
  constraintproperty: '约束属性',
  constraintparameter: '约束参数',
  port: '端口',
  flowport: '流端口',
  operation: '操作',
  reception: '信号接收',
}

export function bddCompartmentOf(type: string): string | undefined {
  return COMPARTMENT_BY_TYPE[normalizeTypeKey(type)]
}

export function compartmentAllows(mode: string | undefined, type: string): boolean {
  if (!mode || mode === 'all') return true
  const field = normalizeTypeKey(type)
  const category = ['port', 'flowport'].includes(field) ? 'ports'
    : ['operation', 'reception'].includes(field) ? 'operations' : 'properties'
  return mode === category
}

function fieldValue(element: ModelElement, key: string): string {
  const input = element.properties?.[key]
  return typeof input === 'number' || typeof input === 'boolean' || typeof input === 'string'
    ? String(input).trim() : ''
}

function ownedMembers(
  owner: ModelElement,
  keys: readonly string[],
  childrenByOwner: ReadonlyMap<string, ModelElement[]>,
  elements: ReadonlyMap<string, ModelElement>,
): ModelElement[] {
  const members = new Map((childrenByOwner.get(owner.id) ?? []).map(child => [child.id, child]))
  for (const key of keys) {
    const stored = owner.properties?.[key]
    const ids = Array.isArray(stored) ? stored : [stored]
    for (const id of ids) {
      const member = typeof id === 'string' ? elements.get(id) : undefined
      if (member) members.set(member.id, member)
    }
  }
  return [...members.values()]
}

function fieldTypeAndMultiplicity(element: ModelElement, elements: ReadonlyMap<string, ModelElement>): string {
  const value = (key: string) => fieldValue(element, key)
  const type = value('type')
  const typeName = elements.get(type)?.name ?? type
  const lower = value('lowerValue') || value('lower')
  const upper = value('upperValue') || value('upper')
  const multiplicity = lower || upper ? (lower || '1') === (upper || '1')
    ? ` [${lower || upper}]` : ` [${lower || '1'}..${upper || '1'}]` : ''
  return (typeName ? ' : ' + typeName : '') + multiplicity
}

export function bddFieldText(
  element: ModelElement,
  elements: ReadonlyMap<string, ModelElement>,
  childrenByOwner?: ReadonlyMap<string, ModelElement[]>,
): string {
  const value = (key: string) => fieldValue(element, key)
  const markers: Record<string, string> = { public: '+ ', private: '− ', protected: '# ', package: '~ ' }
  const visibility = markers[value('visibility')]
  const direction = value('direction')
  const prefix = (visibility ?? '') + (direction ? direction + ' ' : '') + (element.properties?.isDerived === true ? '/' : '')
  const typeAndMultiplicity = fieldTypeAndMultiplicity(element, elements)
  if (normalizeTypeKey(element.type ?? '') === 'operation') {
    const parameters = childrenByOwner
      ? ownedMembers(element, ['ownedParameter'], childrenByOwner, elements)
        .filter(parameter => normalizeTypeKey(parameter.type) === 'parameter')
      : []
    // Imported operation names can already contain the complete source signature.
    if (element.name.includes('(')) return prefix + element.name
    const result = parameters.find(parameter => fieldValue(parameter, 'direction') === 'return')
    const signature = parameters.filter(parameter => fieldValue(parameter, 'direction') !== 'return')
      .map(parameter => bddFieldText(parameter, elements)).join(', ')
    const returnType = result ? fieldTypeAndMultiplicity(result, elements) : ''
    return prefix + element.name + '(' + signature + ')' + (returnType || typeAndMultiplicity)
  }
  const initial = value('defaultValue')
  return prefix + element.name + typeAndMultiplicity + (initial ? ' = ' + initial : '')
}

export function blockMemberRows(
  block: ModelElement,
  childrenByOwner: ReadonlyMap<string, ModelElement[]>,
  elements: ReadonlyMap<string, ModelElement>,
  mode?: string,
): { id: string; text: string }[] {
  return ownedMembers(block, ['ownedAttribute', 'ownedPort', 'ownedOperation', 'ownedReception',
    'ownedPart', 'ownedReference', 'ownedValue', 'ownedConstraint', 'ownedParameter'], childrenByOwner, elements)
    .filter(member => bddCompartmentOf(member.type) && compartmentAllows(mode, member.type))
    .map(member => ({ id: member.id, text: bddFieldText(member, elements, childrenByOwner) }))
}

export function packageMemberRows(
  owner: ModelElement,
  childrenByOwner: ReadonlyMap<string, ModelElement[]>,
  elements: ReadonlyMap<string, ModelElement>,
  mode?: string,
): { id: string; text: string }[] {
  return ownedMembers(owner, ['packagedElement'], childrenByOwner, elements)
    .filter(member => compartmentAllows(mode, member.type))
    .map(member => ({ id: member.id, text: member.name }))
}

export function blockMemberSize(
  name: string, rows: readonly { text: string }[], style: StyleMap,
): { w: number; h: number } {
  const fontSize = numberValue(style, 'fontSize', 12)
  const rowFont = Math.max(8, fontSize - 2)
  const width = rows.reduce((max, row) => Math.max(max, textWidth(row.text, rowFont)), textWidth(name, fontSize))
  return {
    w: Math.min(1800, Math.max(100, Math.ceil(width + 36))),
    h: Math.min(1800, Math.max(60, Math.ceil(METRICS.dividerOffset + (rowFont + 2) * rows.length + 7))),
  }
}

export function isBddFieldOwner(type: string): boolean {
  return ['block', 'constraintblock', 'class', 'datatype', 'associationclass', 'component', 'interface'].includes(normalizeTypeKey(type))
}

/** BDD 中紧贴分类器且等宽排列的属性记法，按一个带字段的图形处理。 */
export function fieldStacks(kind: string, positions: PositionedElement[]): FieldStack[] {
  if (!['bdd', 'class', 'component'].includes(kind)) return []
  const fieldsByOwner = new Map<string, PositionedElement[]>()
  for (const position of positions) {
    const { type, ownerId } = position.element
    if (!ownerId || !bddCompartmentOf(type)) continue
    const fields = fieldsByOwner.get(ownerId) ?? []
    fields.push(position)
    fieldsByOwner.set(ownerId, fields)
  }
  return positions.flatMap((header) => {
    if (!isBddFieldOwner(header.element.type)) return []
    const fields = fieldsByOwner.get(header.element.id)
    if (!fields) return []
    const rows: PositionedElement[] = []
    let bottom = header.y + header.h
    for (const field of fields.filter((row) => Math.abs(row.x - header.x) <= 0.1 && Math.abs(row.w - header.w) <= 0.1)
      .sort((a, b) => a.y - b.y)) {
      if (field.y < bottom - 0.1) continue
      if (field.y > bottom + 0.1) break
      rows.push(field)
      bottom = field.y + field.h
    }
    return rows.length ? [{ header, rows, bounds: { x: header.x, y: header.y, w: header.w, h: bottom - header.y } }] : []
  })
}

/** Move an attached row with its owning block and leave row-only selections in place. */
export function movableFieldSelection(selected: ReadonlySet<string>, stacks: FieldStack[]): ReadonlySet<string> {
  if (!stacks.length) return selected
  const ids = new Set(selected)
  for (const { header, rows } of stacks) {
    if (ids.has(header.element.id)) rows.forEach(row => ids.add(row.element.id))
    else rows.forEach(row => ids.delete(row.element.id))
  }
  return ids
}

export function fieldStackObstacles(stacks: FieldStack[]): Map<string, RouteRect> {
  const boundsById = new Map<string, RouteRect>()
  for (const { header, rows, bounds } of stacks) {
    for (const { element } of [header, ...rows]) boundsById.set(element.id, bounds)
  }
  return boundsById
}

/** 将字段折叠进表头参与排布，再按原相对坐标展开。 */
export function fieldStackLayout(input: LayoutInput, stacks: FieldStack[]) {
  const stackByHeader = new Map(stacks.map((stack) => [stack.header.element.id, stack]))
  const headerByRow = new Map(stacks.flatMap(({ header, rows }) => rows.map((row) => [row.element.id, header.element.id] as const)))
  const layoutInput: LayoutInput = stacks.length === 0 ? input : {
    ...input,
    elements: input.elements.filter((element) => !headerByRow.has(element.id)),
    relationships: input.relationships.map((relation) => ({
      ...relation,
      sourceId: headerByRow.get(relation.sourceId) ?? relation.sourceId,
      targetId: headerByRow.get(relation.targetId) ?? relation.targetId,
    })),
    sizeOf: (id) => stackByHeader.get(id)?.bounds ?? input.sizeOf?.(id),
  }
  return {
    input: layoutInput,
    expand: (placements: Placement[]): Placement[] => placements.flatMap((placement) => {
      const stack = stackByHeader.get(placement.elementId)
      if (!stack) return [placement]
      const { header, rows } = stack
      return [
        { ...placement, w: header.w, h: header.h },
        ...rows.map((row) => ({ elementId: row.element.id, x: placement.x + (row.x - header.x), y: placement.y + (row.y - header.y) })),
      ]
    }),
  }
}
