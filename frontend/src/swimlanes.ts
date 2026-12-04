import type { StyleMap } from './types'
import { SWIMLANE_HEADER } from './notation'

export const SWIMLANE_LAYOUTS = ['vertical', 'horizontal', 'grid'] as const
export type SwimlaneLayout = typeof SWIMLANE_LAYOUTS[number]
export const SWIMLANE_SIDE_HEADER = 112

export function swimlaneLayoutOf(style?: StyleMap): SwimlaneLayout {
  const mode = style?.swimlaneLayout
  return mode === 'horizontal' || mode === 'grid' ? mode : 'vertical'
}

export function isGridColumn(style: StyleMap, height: number): boolean {
  return style.swimlaneAxis === 'column' && height <= SWIMLANE_HEADER
}
