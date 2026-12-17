import { useRef, useState } from 'react'
import type { PointerEvent, ReactNode } from 'react'
import type { CanvasPosition } from './diagramGeometry'

type Point = { x: number; y: number }
type Gesture = { pointerId: number; start: Point; original: CanvasPosition; resize: boolean }

export function DiagramNotationInstance({ id, position, label, resizeLabel, selected, canMove, bounds, toPoint, onSelect, onCommit, layout, render }: {
  id: string
  position: CanvasPosition
  label: string
  resizeLabel: string
  selected: boolean
  canMove: boolean
  bounds: { maxX: number; maxY: number }
  toPoint: (clientX: number, clientY: number) => Point
  onSelect: () => void
  onCommit: (position: CanvasPosition) => void
  layout?: (position: CanvasPosition) => CanvasPosition
  render: (position: CanvasPosition, selected: boolean) => ReactNode
}) {
  const [preview, setPreview] = useState<CanvasPosition | null>(null)
  const gesture = useRef<Gesture | null>(null)
  const raw = preview ?? position
  const shape = layout?.(raw) ?? raw
  const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, Math.round(value)))
  const dragTo = (event: PointerEvent<SVGGElement>, { start, original, resize }: Gesture): CanvasPosition => {
    const point = toPoint(event.clientX, event.clientY)
    const dx = point.x - start.x
    const dy = point.y - start.y
    return resize ? { ...original,
      w: clamp(original.w + dx, Math.min(32, original.w), bounds.maxX - original.x),
      h: clamp(original.h + dy, Math.min(24, original.h), bounds.maxY - original.y),
    } : { ...original,
      x: clamp(original.x + dx, 0, bounds.maxX - original.w),
      y: clamp(original.y + dy, 0, bounds.maxY - original.h),
    }
  }
  const cancel = () => {
    gesture.current = null
    setPreview(null)
  }

  return <g data-notation-instance-id={id} data-selected={selected || undefined} tabIndex={0} role="button"
    aria-label={label} aria-pressed={selected}
    onKeyDown={event => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault()
        event.stopPropagation()
        onSelect()
      }
    }}
    onPointerDown={event => {
      if (event.button !== 0) return
      event.stopPropagation()
      event.currentTarget.focus()
      onSelect()
      if (!canMove) return
      const resize = event.target instanceof Element && event.target.hasAttribute('data-instance-resize')
      gesture.current = { pointerId: event.pointerId, start: toPoint(event.clientX, event.clientY), original: resize && shape.packageMembers ? shape : position, resize }
      event.currentTarget.setPointerCapture(event.pointerId)
    }}
    onPointerMove={event => {
      const active = gesture.current
      if (active?.pointerId === event.pointerId) setPreview(dragTo(event, active))
    }}
    onPointerUp={event => {
      const active = gesture.current
      if (active?.pointerId !== event.pointerId) return
      const next = dragTo(event, active)
      cancel()
      const point = toPoint(event.clientX, event.clientY)
      if (Math.hypot(point.x - active.start.x, point.y - active.start.y) < 2) return
      if (next.x !== position.x || next.y !== position.y || next.w !== position.w || next.h !== position.h) onCommit(next)
    }}
    onPointerCancel={cancel} onLostPointerCapture={cancel}
    onContextMenu={event => { event.preventDefault(); event.stopPropagation(); onSelect() }}>
    {render(shape, selected)}
    {selected && canMove && <rect data-instance-resize x={shape.x + shape.w - 5} y={shape.y + shape.h - 5}
      width={10} height={10} rx={2} fill="#fff" stroke="#3379dc" vectorEffect="non-scaling-stroke" style={{ cursor: 'nwse-resize' }}>
      <title>{resizeLabel}</title>
    </rect>}
    <title>{label}</title>
  </g>
}
