import type { ValidationIssue } from './types'

export interface QueryExpression { op: string; field?: string; value?: unknown; args?: QueryExpression[] }
export interface QuerySpec {
  types?: string[]; scopeIds?: string[]; where?: QueryExpression | null
  traverse?: { direction: string; types?: string[]; depth: number; includeSeeds: boolean } | null
  setOperation?: string | null; operands?: QuerySpec[] | null; includeSystem?: boolean
}
export interface QueryDefinition { id: string; name: string; spec: QuerySpec }
export interface QueryResult { revision: number; ids: string[]; total: number; truncated: boolean }
export interface SmartCollection { id: string; name: string; queryId: string; staticIds: string[] }
export interface QueryCatalog { queries: QueryDefinition[]; collections: SmartCollection[] }
export interface UserRule {
  id: string; name: string; scope: QuerySpec; assertion: QueryExpression; severity: string; message: string; enabled: boolean
  fix?: { property: string; value: unknown } | null
}
export interface RuleFinding {
  ruleId: string; issue: ValidationIssue; fingerprint: string
  suppression?: { reason: string; actor: string; at: string } | null
  fix?: UserRule['fix']
}
export interface UserRuleReport { revision: number; findings: RuleFinding[] }
export interface ModelMetric { id: string; name: string; scope: QuerySpec; operation: string; field: string; minimum: number | null; maximum: number | null }
export interface MetricValue { id: string; name: string; value: number | null; samples: number; missing: number; withinLimits: boolean }
export const EMPTY_QUERY: QuerySpec = { types: [], scopeIds: [], where: null }
