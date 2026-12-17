import type { ModelSnapshot, ValidationReport } from './types'

export interface ProjectGrant {
  role: string
  canView: boolean
  canEdit: boolean
  canImport: boolean
  canExport: boolean
  canReview: boolean
  canManage: boolean
}

export interface ObjectTarget {
  type: 'element' | 'relationship' | 'diagram'
  id: string
  label?: string
}

export interface ObjectLink {
  project: string
  target?: ObjectTarget
  baseline?: string
}

export interface ViewSettings {
  queryId?: string
  scopeId: string
  query: string
  mode: string
  sort: string
  columns: string[]
  rowType: string
  columnType: string
  relationType: string
  swapped: boolean
  missing: string
}

export interface SavedView {
  id: string
  name: string
  kind: string
  settings: ViewSettings
}

export interface Review {
  id: string
  target: ObjectTarget
  revision: number
  status: 'open' | 'resolved'
  messages: { author: string; authorName: string; text: string; at: string }[]
  updatedBy: string
  updatedAt: string
  assignee?: string
  decision?: string
  phase?: string
  dueDate?: string
  priority?: string
  version?: number
  events?: { actor: string; at: string; operation: string; phase: string; modelRevision: number }[]
}

export interface Evidence {
  revision: number
  requirementId: string
  testId: string
  result: 'pass' | 'fail'
  source: string
  actor?: string
  at?: string
}

export interface BaselineInfo {
  id: string
  name: string
  revision: number
  author: string
  at: string
  notes: string
  comparedTo: string
}

export interface Difference {
  type: ObjectTarget['type'] | 'notation'
  id: string
  label: string
  action: 'add' | 'remove' | 'update'
  field: string
  before: unknown
  after: unknown
}

export interface Baseline {
  styles?: import('./projectStyles').ResolvedStyles
  info: BaselineInfo
  snapshot: ModelSnapshot
  validation: ValidationReport
  changes: Difference[]
  reviews: Review[]
  evidence: Evidence[]
  configuration?: Record<string, unknown>
}

export interface BranchPlan {
  targetRevision: number
  branchRevision: number
  changes: Difference[]
  conflicts: { key: string; type: string; id: string; field: string; base: unknown; target: unknown; branch: unknown;
    basePresent: boolean; targetPresent: boolean; branchPresent: boolean }[]
}

export interface ProjectOverview {
  branches?: { id: string; name: string; baseline: string }[]
  grant: ProjectGrant
  packagePolicies?: { packageId: string; mode: string; holder: string }[]
  views: SavedView[]
  members: { username: string; role: string; inherited: boolean }[]
  reviews: Review[]
  baselines: BaselineInfo[]
  restorations: { id: string; baselineId: string; fromRevision: number; revision: number; author: string; at: string }[]
}

export interface TraceResult {
  nodes: { target: ObjectTarget; depth: number; path: { sourceId: string; targetId: string; type: string; inferred: boolean }[] }[]
  truncated: boolean
}

export interface LibraryLink { id?: string; source: string; baseline: string; packageId: string }
export interface LibraryElementTrace {
  trace: { id: string; source: string; baseline: string; localElementId: string; libraryElementId: string }
  localName?: string
  libraryName: string
  versionName: string
  localMissing: boolean
}
export interface LibraryCatalog { sources: { id: string; name: string; versions: BaselineInfo[] }[]; links: LibraryLink[] }
export interface LibraryContent { link: LibraryLink; name: string; version: string; elements: import('./types').ModelElement[] }

export interface RuleSettings {
  structure: boolean
  coverage: boolean
  untypedPort: 'warning' | 'error' | 'info' | 'off'
}

export interface RequirementImpact {
  changes: Difference[]
  trace: TraceResult
  evidence: Evidence[]
  revision: number
}

export interface ImportInput {
  baseRevision: number
  source: string
  preferIncoming?: boolean
  ownerId: string
  rows: { line: number; externalId: string; parentId: string | null; name: string; text: string | null; status: string | null }[]
}

export interface ImportPreview {
  revision: number
  rows: { line: number; externalId: string; action: 'create' | 'update' | 'unchanged' | 'error'; message: string }[]
  creates: number
  updates: number
  unchanged: number
  errors: number
}

export interface MatrixLink { type?: string; sourceId?: string; targetId?: string; removeId?: string }

export function readObjectLink(): ObjectLink | undefined {
  const params = new URLSearchParams(window.location.search)
  const project = params.get('project')
  const type = params.get('kind')
  const id = params.get('object')
  if (!project || !/^[a-zA-Z0-9_-]{1,64}$/.test(project)) return undefined
  return { project, baseline: params.get('baseline') || undefined,
    target: id && (type === 'element' || type === 'diagram' || type === 'relationship') ? { id, type } : undefined }
}

/** 切换项目时只替换当前历史记录，保留部署路径、其他查询参数和锚点。 */
export function replaceProjectUrl(project: string) {
  const url = new URL(window.location.href)
  if (project) url.searchParams.set('project', project)
  else url.searchParams.delete('project')
  for (const key of ['kind', 'object', 'baseline']) url.searchParams.delete(key)
  window.history.replaceState(window.history.state, '', url)
}

export function projectLink(project: string, target?: ObjectTarget, baseline?: string): string {
  const url = new URL(window.location.pathname, window.location.origin)
  url.searchParams.set('project', project)
  if (target) {
    url.searchParams.set('kind', target.type)
    url.searchParams.set('object', target.id)
  }
  if (baseline) url.searchParams.set('baseline', baseline)
  return url.toString()
}

export function requestId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16))
  bytes[6] = (bytes[6] & 15) | 64
  bytes[8] = (bytes[8] & 63) | 128
  const hex = [...bytes].map(byte => byte.toString(16).padStart(2, '0')).join('')
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
}
