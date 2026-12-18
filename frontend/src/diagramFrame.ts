import type { RouteRect } from './notation'
import type { StyleMap } from './types'

export const MIN_FRAME_SIZE = 120
export const MAX_FRAME_SIZE = 1_000_000

export type FrameBox = { left: number; top: number; right: number; bottom: number }

export function fixedFrameOf(style: StyleMap): RouteRect | undefined {
  const saved = style.frameBounds
  if (!saved || !/^-?\d{1,7},-?\d{1,7},\d{1,7},\d{1,7}$/.test(saved)) return
  const [x, y, w, h] = saved.split(',').map(Number)
  if (Math.abs(x) > MAX_FRAME_SIZE || Math.abs(y) > MAX_FRAME_SIZE
      || w < MIN_FRAME_SIZE || h < MIN_FRAME_SIZE || w > MAX_FRAME_SIZE || h > MAX_FRAME_SIZE) return
  return { x, y, w, h }
}

export function frameBoundsPatch({ x, y, w, h }: RouteRect): StyleMap {
  const left = Math.floor(x), top = Math.floor(y)
  return { frameBounds: [left, top, Math.max(MIN_FRAME_SIZE, Math.ceil(x + w) - left),
    Math.max(MIN_FRAME_SIZE, Math.ceil(y + h) - top)].join(',') }
}

export function includeFrame(content: FrameBox | null, { x, y, w, h }: RouteRect,
  headerHeight = 0): FrameBox {
  return {
    left: Math.min(content?.left ?? x, x),
    top: Math.min(content?.top ?? y, y),
    right: Math.max(content?.right ?? x + w, x + w),
    bottom: Math.max(content?.bottom ?? y + h, y + Math.max(h, headerHeight)),
  }
}

export function contentOutsideFrame(content: FrameBox, { x, y, w, h }: RouteRect): boolean {
  return content.left < x || content.top < y || content.right > x + w || content.bottom > y + h
}
