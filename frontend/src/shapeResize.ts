import type { RoutePoint, RouteRect } from './notation'

export const RESIZE_HANDLES = [
  { key: 'nw', x: -1, y: -1, cursor: 'nwse-resize' },
  { key: 'n', x: 0, y: -1, cursor: 'ns-resize' },
  { key: 'ne', x: 1, y: -1, cursor: 'nesw-resize' },
  { key: 'e', x: 1, y: 0, cursor: 'ew-resize' },
  { key: 'se', x: 1, y: 1, cursor: 'nwse-resize' },
  { key: 's', x: 0, y: 1, cursor: 'ns-resize' },
  { key: 'sw', x: -1, y: 1, cursor: 'nesw-resize' },
  { key: 'w', x: -1, y: 0, cursor: 'ew-resize' },
] as const

export type ResizeHandle = typeof RESIZE_HANDLES[number]

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value))

export function resizeShape(origin: RouteRect, handle: ResizeHandle, delta: RoutePoint,
  bounds: { maxX: number; maxY: number }, proportional: boolean): RouteRect {
  const { x, y, w, h } = origin
  const dw = handle.x * delta.x
  const dh = handle.y * delta.y
  // Old diagrams can extend past the nominal canvas. Allow the original size,
  // while keeping a new origin and any further expansion inside its bounds.
  const maxW = Math.max(w, handle.x < 0 ? x + w : bounds.maxX - x)
  const maxH = Math.max(h, handle.y < 0 ? y + h : bounds.maxY - y)
  const minW = Math.min(w, 48)
  const minH = Math.min(h, 32)
  let width = clamp(w + dw, minW, maxW)
  let height = clamp(h + dh, minH, maxH)
  if (proportional && handle.x && handle.y) {
    const scale = clamp(1 + (dw * w + dh * h) / (w * w + h * h),
      Math.max(minW / w, minH / h), Math.min(maxW / w, maxH / h))
    width = w * scale
    height = h * scale
  }
  return {
    x: handle.x < 0 ? clamp(x + w - width, 0, bounds.maxX) : x,
    y: handle.y < 0 ? clamp(y + h - height, 0, bounds.maxY) : y,
    w: width,
    h: height,
  }
}
