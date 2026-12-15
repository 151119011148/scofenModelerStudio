import type { QuerySpec } from './engineering'
export interface AuthoringOptions { gridVisible: boolean; snapToGrid: boolean; gridSize: number; showGuides: boolean; nudge: number; nudgeFast: number }
export const DEFAULT_AUTHORING: AuthoringOptions = { gridVisible: false, snapToGrid: false, gridSize: 20, showGuides: true, nudge: 1, nudgeFast: 10 }
export interface NumberingScheme { id: string; name: string; scope: QuerySpec; property: string; prefix: string; start: number; padding: number; automatic: boolean }
export interface DefaultPolicy { id: string; name: string; scope: QuerySpec; properties: Record<string, unknown>; tags: Record<string, string> }
export interface AuthoringCatalog { options: AuthoringOptions; numbering: NumberingScheme[]; defaults: DefaultPolicy[] }
