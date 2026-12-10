import type { Diagram, ModelElement, Relationship } from './types'

type Expression =
  | { kind: 'number'; value: number }
  | { kind: 'symbol'; name: string }
  | { kind: 'unary'; sign: number; term: Expression }
  | { kind: 'binary'; operator: string; left: Expression; right: Expression }

const operators: Record<string, number> = { '+': 1, '-': 1, '*': 2, '/': 2, '^': 3 }
const nameToken = /^[\p{L}_][\p{L}\p{N}_]*$/u
const numeric = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/
const typeKey = (type: string) => type.toLowerCase().replace(/[^a-z]/g, '')

export function scalarNumber(value: unknown): number | undefined {
  if (typeof value !== 'number' && (typeof value !== 'string' || !numeric.test(value.trim()))) return undefined
  const number = Number(value)
  return Number.isFinite(number) ? number : undefined
}

function parse(text: string): Expression {
  if (text.length > 2000) throw Error()
  const token = /\s*(?:(\d+(?:\.\d*)?|\.\d+)([eE][+-]?\d+)?|[\p{L}_][\p{L}\p{N}_]*|[()+*/^-])/uy
  const tokens: string[] = []
  while (token.lastIndex < text.length) {
    const match = token.exec(text)
    if (!match || tokens.length >= 180) throw Error()
    tokens.push(match[0].trim())
  }
  let cursor = 0
  const expression = (precedence: number): Expression => {
    const first = tokens[cursor++]
    let left: Expression
    if (first === '(') {
      left = expression(0)
      if (tokens[cursor++] !== ')') throw Error()
    } else if (first === '+' || first === '-') {
      left = { kind: 'unary', sign: first === '-' ? -1 : 1, term: expression(3) }
    } else if (first && nameToken.test(first)) {
      left = { kind: 'symbol', name: first }
    } else {
      const value = scalarNumber(first)
      if (value === undefined) throw Error()
      left = { kind: 'number', value }
    }
    while (Object.hasOwn(operators, tokens[cursor]) && operators[tokens[cursor]] >= precedence) {
      const operator = tokens[cursor++]
      const right = expression(operators[operator] + Number(operator !== '^'))
      left = { kind: 'binary', operator, left, right }
    }
    return left
  }
  const result = expression(0)
  if (cursor !== tokens.length) throw Error()
  return result
}

function evaluate(expression: Expression, valueOf: (name: string) => number | undefined): number | undefined {
  if (expression.kind === 'number') return expression.value
  if (expression.kind === 'symbol') return valueOf(expression.name)
  if (expression.kind === 'unary') {
    const value = evaluate(expression.term, valueOf)
    return value === undefined ? undefined : expression.sign * value
  }
  const left = evaluate(expression.left, valueOf)
  const right = evaluate(expression.right, valueOf)
  if (left === undefined || right === undefined) return undefined
  if (expression.operator === '+') return left + right
  if (expression.operator === '-') return left - right
  if (expression.operator === '*') return left * right
  if (expression.operator === '/') return left / right
  return left ** right
}

function symbols(expression: Expression): string[] {
  if (expression.kind === 'symbol') return [expression.name]
  if (expression.kind === 'binary') return [...symbols(expression.left), ...symbols(expression.right)]
  if (expression.kind === 'unary') return symbols(expression.term)
  return []
}

type EquationState = 'solved' | 'pending' | 'invalid' | 'unknownSymbol' | 'conflict' | 'nonFinite'
type Equation = { label: string; text: string; parameters: ReadonlyMap<string, string> }
type Problem = { label: string; kind: 'constraint' | 'parameter' | 'binding' | 'units' }

function constraintNetwork(diagram: Diagram, elements: ModelElement[], relations: Relationship[]) {
  const byId = new Map(elements.map(item => [item.id, item]))
  const visible = diagram.elementIds.flatMap(id => {
    const item = byId.get(id)
    return item ? [item] : []
  })
  const properties = visible.filter(item => typeKey(item.type) === 'valueproperty')
  const constraints = visible.filter(item => ['constraintblock', 'constraintproperty'].includes(typeKey(item.type)))
  const parameterType = (item: ModelElement) => typeKey(item.type) === 'constraintparameter'
  const parametersByOwner = new Map<string, ModelElement[]>()
  for (const item of elements) {
    if (!item.ownerId || !parameterType(item)) continue
    const owned = parametersByOwner.get(item.ownerId) ?? []
    owned.push(item)
    parametersByOwner.set(item.ownerId, owned)
  }
  const belongsTo = new Map<string, Set<string>>()
  const addEndpoint = (id: string, key: string) => {
    const group = belongsTo.get(id) ?? new Set()
    group.add(key)
    belongsTo.set(id, group)
  }
  const problems: Problem[] = []
  const equations: Equation[] = []
  const parameterKeys = new Set<string>()
  const units = new Map<string, string>()
  const propertyRef = (item: ModelElement, key: string) => {
    const value = item.properties?.[key]
    return typeof value === 'string' ? value : undefined
  }
  for (const property of properties) {
    addEndpoint(property.id, property.id)
    const typed = byId.get(propertyRef(property, 'type') ?? '')
    const unit = propertyRef(property, 'unit') ?? (typed && propertyRef(typed, 'unit'))
    if (unit) units.set(property.id, unit)
  }
  for (const item of constraints) {
    const block = typeKey(item.type) === 'constraintblock' ? item : byId.get(propertyRef(item, 'constraintBlock') ?? propertyRef(item, 'type') ?? '')
    const raw = block && (propertyRef(block, 'constraint') || propertyRef(block, 'specification'))
    if (!block || typeKey(block.type) !== 'constraintblock' || !raw?.trim()) {
      problems.push({ label: item.name, kind: 'constraint' })
      continue
    }
    const declared = block.properties?.ownedParameter
    const refs = Array.isArray(declared) ? declared.flatMap(id => {
      const param = byId.get(String(id))
      return param && parameterType(param) ? [param] : []
    }) : []
    const names = new Map<string, string>()
    const candidates = new Map([...refs, ...(parametersByOwner.get(block.id) ?? []),
      ...(block.id === item.id ? [] : parametersByOwner.get(item.id) ?? [])].map(parameter => [parameter.id, parameter]))
    for (const parameter of candidates.values()) {
      const key = item.id + '\0' + parameter.name
      const own = parameter.ownerId === item.id
      if (!nameToken.test(parameter.name)) {
        problems.push({ label: item.name + '.' + parameter.name, kind: 'parameter' })
        continue
      }
      names.set(parameter.name, key)
      parameterKeys.add(key)
      // An occurrence endpoint identifies its scope. A definition endpoint is usable only when unique.
      if (own || parameter.ownerId === block.id || refs.includes(parameter)) addEndpoint(parameter.id, key)
      const unit = propertyRef(parameter, 'unit')
      if (unit) units.set(key, unit)
    }
    for (const line of raw.split(/[;\r\n]+/).map(part => part.trim()).filter(Boolean)) {
      equations.push({ label: item.name, text: line, parameters: names })
    }
  }

  const parent = new Map([...properties.map(item => item.id), ...parameterKeys].map(key => [key, key]))
  const root = (value: string) => {
    let key = value
    while (parent.get(key) !== key) key = parent.get(key)!
    parent.set(value, key)
    return key
  }
  for (const relation of relations) {
    if (typeKey(relation.type) !== 'binding') continue
    const source = belongsTo.get(relation.sourceId)
    const target = belongsTo.get(relation.targetId)
    if (!source && !target) continue
    const label = relation.name || [relation.sourceId, relation.targetId].map(id => byId.get(id)?.name ?? id).join(' ↔ ')
    if (source?.size !== 1 || target?.size !== 1) {
      problems.push({ label, kind: 'binding' })
      continue
    }
    const a = root([...source][0])
    const b = root([...target][0])
    const aUnit = units.get(a)
    const bUnit = units.get(b)
    if (aUnit && bUnit && aUnit !== bUnit) {
      problems.push({ label, kind: 'units' })
      continue
    }
    if (bUnit) units.set(a, bUnit)
    parent.set(b, a)
  }
  const defaults = new Map(properties.map(property => {
    const rawDefault = property.properties?.defaultValue
    const literal = typeof rawDefault === 'string' ? byId.get(rawDefault) : undefined
    return [property.id, scalarNumber(literal?.properties?.value ?? rawDefault)]
  }))
  return { properties, equations, problems, root, defaults }
}

export function solveParametricDiagram(diagram: Diagram, elements: ModelElement[], relations: Relationship[],
  inputs: ReadonlyMap<string, number>) {
  const { properties, equations, problems, root, defaults } = constraintNetwork(diagram, elements, relations)
  const values = new Map<string, number>()
  const conflicts = new Set<string>()
  const equal = (a: number, b: number) => Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a), Math.abs(b))
  const assign = (key: string, value: number) => {
    const previous = values.get(key)
    if (previous === undefined) values.set(key, value)
    else if (!equal(previous, value)) conflicts.add(key)
  }
  const supplied = new Set([...inputs.keys()].filter(id => defaults.has(id)).map(root))
  for (const property of properties) {
    const key = root(property.id)
    const value = inputs.get(property.id) ?? (supplied.has(key) ? undefined : defaults.get(property.id))
    if (value !== undefined && Number.isFinite(value)) assign(key, value)
  }
  const parsed = equations.map(({ label, text, parameters }) => {
    try {
      const parts = text.split('=')
      if (parts.length !== 2 || parts.some(part => !part.trim())) throw Error()
      const left = parse(parts[0].trim())
      const right = parse(parts[1].trim())
      const names = [...symbols(left), ...symbols(right)]
      if (names.some(name => !parameters.has(name))) return { label, text, state: 'unknownSymbol' as const }
      const keyOf = (name: string) => root(parameters.get(name)!)
      return { label, text, left, right, keys: names.map(keyOf), keyOf, state: 'pending' as EquationState }
    } catch {
      return { label, text, state: 'invalid' as const }
    }
  })
  const arithmetic = parsed.filter(item => item.left !== undefined)
  const valueOf = (key: string) => conflicts.has(key) ? undefined : values.get(key)
  // Each pass can add at most one value per equation; no scripting or numeric iteration.
  for (let pass = 0; pass < arithmetic.length; pass++) {
    const originalSize = values.size
    for (const item of arithmetic) {
      const lookup = (name: string) => valueOf(item.keyOf(name))
      const a = evaluate(item.left, lookup)
      const b = evaluate(item.right, lookup)
      if (a === undefined && b !== undefined && Number.isFinite(b) && item.left.kind === 'symbol') assign(item.keyOf(item.left.name), b)
      if (b === undefined && a !== undefined && Number.isFinite(a) && item.right.kind === 'symbol') assign(item.keyOf(item.right.name), a)
    }
    if (values.size === originalSize) break
  }
  const results = parsed.map(item => {
    if (!item.left) return { label: item.label, text: item.text, state: item.state }
    const lookup = (name: string) => valueOf(item.keyOf(name))
    const a = evaluate(item.left, lookup)
    const b = evaluate(item.right, lookup)
    const invalid = (value: number | undefined) => value !== undefined && !Number.isFinite(value)
    const state: EquationState = item.keys.some(key => conflicts.has(key)) ? 'conflict'
      : invalid(a) || invalid(b) ? 'nonFinite' : a === undefined || b === undefined ? 'pending'
        : equal(a, b) ? 'solved' : 'conflict'
    return { label: item.label, text: item.text, state }
  })
  return {
    properties: properties.map(({ id, name }) => ({ id, name, initial: defaults.get(id), value: valueOf(root(id)),
      conflict: conflicts.has(root(id)) })),
    equations: results,
    problems,
  }
}
