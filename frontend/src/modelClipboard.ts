import { requestId } from './projectWorkflow'
import type { Diagram, ModelElement, ModelSnapshot, Notation, Relationship } from './types'
import { controlSizeOf } from './notation'

export interface ModelClipboard {
  projectId: string
  source: 'tree' | 'canvas' | 'diagram'
  sourceDiagramId?: string
  rootIds: string[]
  elements: ModelElement[]
  relationships: Relationship[]
  diagrams: Diagram[]
  notations: Notation[]
  symbols: Notation[]
  literalPropertyKeys?: Record<string, string[]>
}

export interface PasteOperation { type: string; payload: Record<string, unknown> }

export function clipboardSymbols(snapshot: ModelClipboard): Notation[] {
  const roots = new Set(snapshot.rootIds)
  const symbols = snapshot.symbols.filter(n =>
    (snapshot.source !== 'tree' || roots.has(n.elementId)))
  const shown = new Set(symbols.map(n => n.elementId))
  for (const [index, id] of snapshot.rootIds.entries()) if (!shown.has(id)) symbols.push({
    id: '', diagramId: snapshot.sourceDiagramId ?? '', elementId: id,
    x: 36 + index % 3 * 220, y: 36 + Math.floor(index / 3) * 140,
    width: controlSizeOf(snapshot.elements.find(e => e.id === id)?.type ?? '')?.w ?? 168,
    height: controlSizeOf(snapshot.elements.find(e => e.id === id)?.type ?? '')?.h ?? 84, style: {},
  })
  return symbols
}

/** Freeze ownership, model references and presentation at copy time, rather than reading the source on paste. */
export function captureModelClipboard(model: ModelSnapshot, options: {
  projectId: string; source: ModelClipboard['source']; elementIds: string[]
  diagramId?: string; notationIds?: string[]; excludedIds?: string[]
}): ModelClipboard | null {
  const byId = new Map(model.elements.map(element => [element.id, element]))
  const children = new Map<string, string[]>()
  for (const element of model.elements) if (element.ownerId) {
    const ids = children.get(element.ownerId) ?? []
    ids.push(element.id); children.set(element.ownerId, ids)
  }
  const selectedDiagram = options.source === 'diagram' ? model.diagrams.find(d => d.id === options.diagramId) : undefined
  const requested = new Set(selectedDiagram?.elementIds ?? options.elementIds)
  options.excludedIds?.forEach(id => requested.delete(id))
  const rootIds = [...requested].filter(id => {
    const seen = new Set<string>()
    let parent = byId.get(id)?.ownerId
    while (parent && !seen.has(parent)) {
      if (requested.has(parent)) return false
      seen.add(parent); parent = byId.get(parent)?.ownerId
    }
    return byId.has(id)
  })
  const full = new Set<string>(), queue = [...rootIds]
  for (let i = 0; i < queue.length; i++) if (!full.has(queue[i])) {
    full.add(queue[i]); queue.push(...(children.get(queue[i]) ?? []))
  }
  if (!full.size && !selectedDiagram) return null
  const diagrams = model.diagrams.filter(d => d.id === selectedDiagram?.id || !!d.ownerId && full.has(d.ownerId))
  const diagramIds = new Set(diagrams.map(d => d.id))
  const visibleNotationIds = options.notationIds ? new Set(options.notationIds) : null
  const symbols = model.notations.filter(n => n.diagramId === options.diagramId && full.has(n.elementId) &&
    (visibleNotationIds ? visibleNotationIds.has(n.id) || !requested.has(n.elementId) && !n.id.startsWith('instance-')
      : !n.id.startsWith('instance-')))
  if (options.source === 'tree') for (const id of rootIds) if (!symbols.some(n => n.elementId === id)) {
    const existing = model.notations.find(n => n.elementId === id && !n.id.startsWith('instance-'))
    if (existing) symbols.push(existing)
  }
  return structuredClone({
    projectId: options.projectId, source: options.source, sourceDiagramId: options.diagramId, rootIds,
    elements: [...full].map(id => byId.get(id)!),
    relationships: model.relationships.filter(r => full.has(r.sourceId) && full.has(r.targetId)),
    diagrams,
    notations: model.notations.filter(n => diagramIds.has(n.diagramId)), symbols,
  })
}

export function planModelPaste(snapshot: ModelClipboard, model: ModelSnapshot, options: {
  ownerId: string | null; diagramId?: string; reference?: boolean; suffix: string
  rootOwners?: Record<string, string | null>
  offset?: { x: number; y: number }; uuid?: () => string
}) {
  const uuid = options.uuid ?? (() => requestId())
  const offset = options.offset ?? { x: 24, y: 24 }
  const operations: PasteOperation[] = []
  const add = (type: string, payload: Record<string, unknown>) => operations.push({ type, payload })
  const ids = new Map<string, string>()
  const copiedDiagramIds = new Map<string, string>()
  if (!options.reference) {
    snapshot.elements.forEach(e => ids.set(e.id, 'e-' + uuid()))
    snapshot.relationships.forEach(r => ids.set(r.id, 'rel-' + uuid()))
    snapshot.diagrams.forEach(d => { const id = 'd-' + uuid(); ids.set(d.id, id); copiedDiagramIds.set(d.id, id) })
  }
  const remap = (value: unknown): unknown => {
    if (typeof value === 'string') return ids.get(value) ?? value
    if (Array.isArray(value)) return value.map(remap)
    if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([key, item]) =>
      [ids.get(key) ?? key, remap(item)]))
    return value
  }
  const shift = (value: unknown): unknown => Array.isArray(value) ? value.map(point =>
    point && typeof point === 'object' && typeof point.x === 'number' && typeof point.y === 'number'
      ? { ...point, x: point.x + offset.x, y: point.y + offset.y } : point) : value
  const properties = (original: Record<string, unknown> = {}, objectId: string) => {
    const result: Record<string, unknown> = {}
    const literals = new Set(['defaultValue', 'initialValue', 'body', 'language', 'text',
      ...(snapshot.literalPropertyKeys?.[objectId] ?? [])])
    for (const [key, value] of Object.entries(original)) {
      const scoped = key.match(/^(route|autoRoute|style):(.+)$/)
      if (!scoped) { result[key] = literals.has(key) || key.startsWith('custom:') ? value : remap(value); continue }
      const copied = copiedDiagramIds.get(scoped[2])
      if (copied) result[scoped[1] + ':' + copied] = value
      if (scoped[2] === snapshot.sourceDiagramId && options.diagramId) {
        result[scoped[1] + ':' + options.diagramId] = scoped[1] === 'style' ? value : shift(value)
      }
    }
    return result
  }
  const rootSet = new Set(snapshot.rootIds)
  const usedNames = new Set(model.elements.map(e => (e.ownerId ?? '') + '\0' + e.name))
  const uniqueName = (name: string, owner: string | null) => {
    const key = (name: string) => (owner ?? '') + '\0' + name
    let candidate = name, index = 1
    while (usedNames.has(key(candidate))) candidate = name + ' ' + options.suffix + (index++ > 1 ? ' ' + (index - 1) : '')
    usedNames.add(key(candidate))
    return candidate
  }
  if (!options.reference && snapshot.elements.length) add('CREATE_ELEMENTS', { elements: snapshot.elements.map(e => {
    const ownerId = rootSet.has(e.id) ? options.rootOwners?.[e.id] ?? options.ownerId : (remap(e.ownerId) as string | null)
    return {
      ...e, id: ids.get(e.id), ownerId: ownerId ?? '', xmiId: '',
      name: uniqueName(e.name, ownerId),
      stereotypes: e.stereotypes, taggedValues: e.taggedValues, properties: properties(e.properties, e.id),
    }
  }) })
  if (!options.reference) for (const relation of snapshot.relationships) add('CREATE_RELATIONSHIP', {
    ...relation, id: ids.get(relation.id), sourceId: remap(relation.sourceId), targetId: remap(relation.targetId),
    ownerId: relation.ownerId && ids.has(relation.ownerId) ? remap(relation.ownerId) : options.ownerId ?? '',
    stereotypes: relation.stereotypes,
    taggedValues: relation.taggedValues, properties: properties(relation.properties, relation.id),
  })
  const diagramNames = new Set(model.diagrams.map(d => (d.ownerId ?? '') + '\0' + d.name))
  if (!options.reference) for (const diagram of snapshot.diagrams) {
    const ownerId = diagram.ownerId && ids.get(diagram.ownerId) || options.ownerId || ''
    let name = diagram.name, index = 1
    while (diagramNames.has(ownerId + '\0' + name)) name = diagram.name + ' ' + options.suffix + (index++ > 1 ? ' ' + (index - 1) : '')
    diagramNames.add(ownerId + '\0' + name)
    add('CREATE_DIAGRAM', {
      id: ids.get(diagram.id), kind: diagram.kind, name, ownerId, elementIds: [],
      relationshipIds: remap(diagram.relationshipIds), hiddenRelationshipIds: remap(diagram.hiddenRelationshipIds ?? []),
      customTypeId: remap(diagram.customTypeId) ?? '',
    })
    const notations = snapshot.notations.filter(n => n.diagramId === diagram.id).map(n => ({
      ...n, id: n.id.startsWith('instance-') ? 'instance-' + uuid() : 'n-' + ids.get(diagram.id) + '-' + remap(n.elementId),
      diagramId: ids.get(diagram.id), elementId: remap(n.elementId), style: n.style,
    }))
    add('SET_DIAGRAM_CONTENT', { diagramId: ids.get(diagram.id), elementIds: remap(diagram.elementIds),
      hiddenRelationshipIds: remap(diagram.hiddenRelationshipIds ?? []), notations })
    if (Object.keys(diagram.style ?? {}).length) add('SET_DIAGRAM_STYLE', { diagramId: ids.get(diagram.id), style: diagram.style })
  }
  const placed: string[] = []
  if (options.diagramId) {
    const target = model.diagrams.find(d => d.id === options.diagramId)
    if (!target) throw new Error('目标图不存在 / Target diagram does not exist')
    const source = clipboardSymbols(snapshot)
    const refs = new Set(target.elementIds), rows: Record<string, unknown>[] = [], instances: PasteOperation[] = []
    for (const notation of source) {
      const elementId = remap(notation.elementId) as string
      if (options.reference && !model.elements.some(e => e.id === elementId)) throw new Error('原模型不存在 / The original model no longer exists')
      const row = { ...notation, elementId, x: notation.x + offset.x, y: notation.y + offset.y,
        diagramId: target.id, style: notation.style }
      if (refs.has(elementId)) {
        instances.push({ type: 'CREATE_NOTATION_INSTANCE', payload: { ...row, id: 'instance-' + uuid() } })
      } else {
        rows.push({ ...row, id: 'n-' + target.id + '-' + elementId })
        refs.add(elementId)
      }
      placed.push(elementId)
    }
    if (rows.length) add('SET_DIAGRAM_CONTENT', { diagramId: target.id, elementIds: [...refs],
      hiddenRelationshipIds: target.hiddenRelationshipIds ?? [], notations: rows,
      expectedElementIds: target.elementIds, expectedHiddenRelationshipIds: target.hiddenRelationshipIds ?? [] })
    operations.push(...instances)
    if (options.reference && target.id !== snapshot.sourceDiagramId) for (const relation of snapshot.relationships) {
      if (!placed.includes(relation.sourceId) || !placed.includes(relation.targetId)
          || target.elementIds.includes(relation.sourceId) || target.elementIds.includes(relation.targetId)) continue
      for (const prefix of ['style', 'route']) {
        const value = relation.properties?.[prefix + ':' + snapshot.sourceDiagramId]
        if (value !== undefined) add('UPDATE_PROPERTY', { id: relation.id, key: prefix + ':' + target.id,
          value: prefix === 'route' ? shift(value) : value })
      }
    }
  }
  return { operations, rootIds: snapshot.rootIds.map(id => ids.get(id) ?? id), placedIds: [...new Set(placed)],
    diagramIds: snapshot.diagrams.map(d => ids.get(d.id) ?? d.id), elementCount: options.reference ? 0 : snapshot.elements.length,
    relationshipCount: options.reference ? 0 : snapshot.relationships.length }
}
