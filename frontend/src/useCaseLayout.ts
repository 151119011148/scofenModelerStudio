import { compareLayoutNames, type LayoutDirection, type LayoutInput, type Placement } from './layout'
import { actorBodyBox, actorParts, normalizeRelKey, shapeOf } from './notation'

const MARGIN = 36
const TOP = 76
const ROW_GAP = 30
const COLUMN_GAP = 132

/** Keep participants and use cases in distinct ranks even for undirected associations. */
export function layoutUseCases(input: Omit<LayoutInput, 'direction'> & { direction?: LayoutDirection | 'left' | 'up' }): Placement[] | null {
  const actors = input.elements.filter(element => shapeOf(element.type) === 'actor')
  const cases = input.elements.filter(element => shapeOf(element.type) === 'usecase')
  const notes = input.elements.filter(element => shapeOf(element.type) === 'comment')
  if (!actors.length || !cases.length || actors.length + cases.length + notes.length !== input.elements.length) return null

  const actorLinks = new Map(actors.map(({ id }) => [id, new Set<string>()]))
  const caseLinks = new Map(cases.map(({ id }) => [id, new Set<string>()]))
  for (const relation of input.relationships) {
    if (normalizeRelKey(relation.type) !== 'association') continue
    const forward = actorLinks.has(relation.sourceId)
    const actor = forward ? relation.sourceId : relation.targetId
    const useCase = forward ? relation.targetId : relation.sourceId
    if (!actorLinks.has(actor) || !caseLinks.has(useCase)) continue
    actorLinks.get(actor)!.add(useCase)
    caseLinks.get(useCase)!.add(actor)
  }

  // A participant connected solely to a shared use case can approach it from the other side.
  const outside = actors.filter(({ id }) => {
    const links = actorLinks.get(id)!
    if (links.size !== 1) return false
    const [useCase] = links
    return [...caseLinks.get(useCase)!].some(peer => actorLinks.get(peer)!.size > 1)
  })
  const outsideIds = new Set(outside.map(({ id }) => id))
  let primary = actors.filter(({ id }) => !outsideIds.has(id))
  const primaryRank = new Map(primary.map(({ id }, index) => [id, index]))
  const useCaseRank = new Map(cases.map(({ id }) => {
    const ranks = [...caseLinks.get(id)!].flatMap(actor => primaryRank.get(actor) ?? [])
    return [id, ranks.length ? ranks.reduce((sum, rank) => sum + rank, 0) / ranks.length : primary.length]
  }))
  type Element = LayoutInput['elements'][number]
  const byName = (a: Element, b: Element) =>
    (input.nameOrder === 'desc' ? -1 : 1) * compareLayoutNames(a.name, b.name)
  const orderedByName = !!input.nameOrder && input.nameOrder !== 'none'
  if (orderedByName) {
    primary.sort(byName)
    cases.sort(byName)
    outside.sort(byName)
    notes.sort(byName)
  } else {
    cases.sort((a, b) => useCaseRank.get(a.id)! - useCaseRank.get(b.id)!)
  }

  const actorRows = (order: Element[]) => {
    const ranks = new Map(order.map(({ id }, index) => [id, index]))
    return new Map(actors.map(({ id }) => [id, [...actorLinks.get(id)!].map(link => ranks.get(link)!)]))
  }
  const crossings = (rows: Map<string, number[]>, before: Element, after: Element) => {
    let count = 0
    for (const row of rows.get(before.id)!) {
      for (const other of rows.get(after.id)!) {
        if (row > other) count += 1
      }
    }
    return count
  }
  const byNeighbor = (rows: Map<string, number[]>) => (a: Element, b: Element) =>
    average(rows.get(a.id)!) - average(rows.get(b.id)!)

  // Split heavily shared associations across the two sides when this removes crossings.
  if (!orderedByName && input.relationships.length <= 160 && input.elements.length <= 100) {
    const rows = actorRows(cases)
    const neighborOrder = byNeighbor(rows)
    for (const actor of primary.slice(1)) {
      const links = actorLinks.get(actor.id)!
      if (links.size < 2 || ![...links].some(useCase => caseLinks.get(useCase)!.size > 1)) continue
      const actorIndex = primary.indexOf(actor)
      const left = primary.reduce((count, peer, index) => count + (index === actorIndex ? 0
        : index < actorIndex ? crossings(rows, peer, actor) : crossings(rows, actor, peer)), 0)
      const right = outside.reduce((count, peer) => count + (neighborOrder(peer, actor) <= 0
        ? crossings(rows, peer, actor) : crossings(rows, actor, peer)), 0)
      if (right + 1 < left) {
        outside.push(actor)
        primary = primary.filter(peer => peer !== actor)
      }
    }
    if (outside.length) {
      const score = () => {
        const rows = actorRows(cases)
        let total = 0
        for (const rank of [primary, [...outside].sort(byNeighbor(rows))]) {
          for (let i = 0; i < rank.length; i += 1) {
            for (let j = i + 1; j < rank.length; j += 1) total += crossings(rows, rank[i], rank[j])
          }
        }
        return total
      }
      let current = score()
      for (let i = 1; i < cases.length && current > 0; i += 1) {
        const previous = cases[i - 1]
        cases[i - 1] = cases[i]
        cases[i] = previous
        const next = score()
        if (next < current) current = next
        else {
          cases[i] = cases[i - 1]
          cases[i - 1] = previous
        }
      }
    }
  }

  const vertical = input.direction === 'down' || input.direction === 'up'
  const reverse = input.direction === 'left' || input.direction === 'up'
  const size = (id: string) => input.sizeOf?.(id) ?? { w: input.nodeSize.width, h: input.nodeSize.height }
  const major = (id: string) => vertical ? size(id).h : size(id).w
  const cross = (id: string) => vertical ? size(id).w : size(id).h
  const placements: Placement[] = []
  const crossStart = vertical ? MARGIN : TOP
  const majorStart = vertical ? TOP : MARGIN
  const preferredCenters = new Map<string, number>()
  let majorOffset = majorStart
  let crossEnd = crossStart

  function placeRank(elements: Element[], centers?: Map<string, number>) {
    if (!elements.length) return
    const extent = Math.max(...elements.map(({ id }) => major(id)))
    let next = crossStart
    for (const { id } of elements) {
      const pos = Math.round(Math.max(next, (centers?.get(id) ?? next + cross(id) / 2) - cross(id) / 2))
      const offset = Math.round(majorOffset + (extent - major(id)) / 2)
      placements.push(vertical ? { elementId: id, x: pos, y: offset } : { elementId: id, x: offset, y: pos })
      next = pos + cross(id) + ROW_GAP
      preferredCenters.set(id, pos + cross(id) / 2)
      crossEnd = Math.max(crossEnd, pos + cross(id))
    }
    majorOffset += extent + COLUMN_GAP
  }

  // Lay out use cases first to align participants with the middle of the use cases they reach.
  const primaryExtent = Math.max(...primary.map(({ id }) => major(id)))
  majorOffset = majorStart + primaryExtent + COLUMN_GAP
  placeRank(cases)
  const afterCases = majorOffset
  const caseCenter = (actor: string) => {
    const centers = [...actorLinks.get(actor)!].map(id => preferredCenters.get(id)!)
    if (!centers.length) return crossEnd + ROW_GAP + cross(actor) / 2
    const dimensions = size(actor)
    const body = actorBodyBox({ x: 0, y: 0, ...dimensions })
    const armOffset = vertical ? 0 : dimensions.h / 2 - actorParts(body).segments[1][0].y
    return average(centers) + armOffset
  }
  const anchors = new Map(actors.map(({ id }) => [id, caseCenter(id)]))
  if (!orderedByName) outside.sort((a, b) => anchors.get(a.id)! - anchors.get(b.id)!)
  majorOffset = majorStart
  placeRank(primary, anchors)
  majorOffset = afterCases
  placeRank(outside, anchors)
  placeRank(notes)

  const majorEnd = majorOffset - COLUMN_GAP
  if (majorEnd + MARGIN > (vertical ? input.bounds.maxY : input.bounds.maxX) ||
    crossEnd + MARGIN > (vertical ? input.bounds.maxX : input.bounds.maxY)) return null
  if (reverse) for (const placement of placements) {
    const axis = vertical ? 'y' : 'x'
    placement[axis] = majorStart + majorEnd - placement[axis] - major(placement.elementId)
  }
  return placements
}

function average(values: number[]) {
  return values.reduce((sum, value) => sum + value, 0) / values.length
}
