import type { PointerEventHandler } from 'react'
import type { SeqFrame } from './sequenceLayout'

export function SequenceFrameHeading({ frame, border, kindColor, titleColor, onPointerDown }: {
  frame: SeqFrame
  border: string
  kindColor: string
  titleColor: string
  onPointerDown?: PointerEventHandler<SVGPathElement>
}) {
  const { x, y, title, titleSize, tabHeight } = frame
  const width = Math.max(84, title.width + 34)
  const left = x + 9
  const top = y + (tabHeight - title.height + title.step) / 2
  return <g data-frame-kind="sd" data-frame-title={frame.label}>
    <path d={`M${x},${y} h${width} v${tabHeight - 10} l-10,10 h-${width - 10} z`}
      fill="var(--canvas-label-bg, #edf3fa)" stroke={border} strokeWidth={1}
      pointerEvents={onPointerDown ? 'auto' : undefined}
      style={onPointerDown ? { cursor: 'pointer' } : undefined}
      data-element-id={onPointerDown ? frame.element.id : undefined}
      onPointerDown={onPointerDown} />
    <text className="seq-frame-label" x={left} y={top} dominantBaseline="central"
      style={{ fill: titleColor, fontSize: titleSize }} xmlSpace="preserve">
      {title.lines.map((line, index) => <tspan key={index} x={left} y={top + index * title.step}>
        {index === 0 ? <><tspan fill={kindColor} data-seq-frame-keyword="true">sd</tspan>{line.slice(2)}</> : line}
      </tspan>)}
    </text>
  </g>
}
