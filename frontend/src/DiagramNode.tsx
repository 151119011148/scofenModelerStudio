import type { CSSProperties, MouseEvent as ReactMouseEvent, PointerEvent as ReactPointerEvent, ReactNode } from 'react'
import type { ElementTypeInfo, ModelElement } from './types'
import type { CanvasPosition, InterfaceNamePlacement } from './diagramGeometry'
import type { SeqLifeline } from './sequenceLayout'
import { actorBodyBox, controlGlyph, interfaceCircleBox, layoutLabel, shapeOf, SWIMLANE_HEADER } from './notation'
import { alignAnchor, alignX, colorOr, dashArray, numberValue, shapeVariantOf } from './diagramStyle'
import { appearanceOf, INTERACTIVE, INK, METRICS } from './shapeStyle'
import { classifierGlyph, databaseGlyph, frameGlyph, glyphFor, packageGlyph, swimlaneGlyph } from './shapeGlyphs'
import { packageTab } from './packageMembers'
import { t } from './i18n'
import { isGridColumn, SWIMLANE_SIDE_HEADER, type SwimlaneLayout } from './swimlanes'
import { headingFontSize, layoutFieldCaption, layoutNodeDetails, layoutNodeHeading, layoutNodeName, layoutOuterNodeCaption, nodeFontSize } from './diagramText'
import { SvgTextLines } from './SvgTextLines'

interface NodeContext {
  codeOf: (type: string) => string
  typeInfo: ReadonlyMap<string, ElementTypeInfo>
  seqLifelineById: ReadonlyMap<string, SeqLifeline>
  childrenByOwner: ReadonlyMap<string, ModelElement[]>
  elementById: ReadonlyMap<string, ModelElement>
  paint?: (fill: string) => string
  swimlaneLayout?: SwimlaneLayout
  sharedStyles?: Record<string, Record<string, string>>
}

interface NodeInteraction {
  selected?: boolean
  multiSelected?: boolean
  isLinkSource?: boolean
  pickingSequenceEndpoint?: boolean
  dragging?: boolean
  onDown?: (event: ReactPointerEvent<SVGGElement>, element: ModelElement, x: number, y: number) => void
  onMenu?: (event: ReactMouseEvent, id: string) => void
}

export function renderDiagramNode(
  position: CanvasPosition,
  { codeOf, typeInfo, seqLifelineById, childrenByOwner, elementById, paint, swimlaneLayout, sharedStyles }: NodeContext,
  interfaceNamePlacement: InterfaceNamePlacement,
  { selected, multiSelected, isLinkSource, pickingSequenceEndpoint, dragging, onDown, onMenu }: NodeInteraction = {},
) {
  const { element, x, y, w, h, style: localStyle, compartments, compartmentRow, packageMembers } = position
  const style = { ...sharedStyles?.[element.id], ...localStyle }
  const shape = shapeOf(element.type)
  const code = codeOf(element.type)
  const shapeVariant = shapeVariantOf(code, style)
  const isPort = !compartmentRow && (shape === 'port' || shape === 'flowport')
  // 生命线以图面计算为准：表头对齐到同一行，宽度取到放得下名字，竖线一直伸到共享底边。
  const lifeline = shape === 'lifeline' ? seqLifelineById.get(element.id) : undefined
  const bw = isPort ? METRICS.portSize : lifeline?.width ?? w
  const bh = isPort ? METRICS.portSize : lifeline?.height ?? h
  const bx = isPort ? x + w / 2 - bw / 2 : lifeline?.x ?? x
  const by = isPort ? y + h / 2 - bh / 2 : lifeline?.y ?? y
  const interfaceBox = shape === 'interface' ? interfaceCircleBox({ x: bx, y: by, w: bw, h: bh }) : null
  const actorBox = shape === 'actor' ? actorBodyBox({ x: bx, y: by, w: bw, h: bh }) : null
  // 默认外观来自统一字典（shapeStyle.ts），用户样式只覆盖差异项。
  const look = appearanceOf(shape)
  // 用户样式覆盖默认值；连线起点 / 选中态是临时交互色，优先级更高。
  const defaultFill = paint ? paint(look.fill) : look.fill
  const fill = isLinkSource ? INTERACTIVE.linkSourceFill : selected ? INTERACTIVE.selectedFill : colorOr(style, 'fill', defaultFill)
  const stroke = isLinkSource ? INTERACTIVE.linkSourceStroke : selected ? INTERACTIVE.selectedStroke : colorOr(style, 'stroke', look.stroke)
  const strokeW = isLinkSource || selected ? 2 : numberValue(style, 'strokeWidth', look.strokeWidth)
  const isClass = shape === 'classifier' && !compartments && !shapeVariant
  const captionPosition = { ...position, w: bw, h: bh, style }
  const textContext = { codeOf, typeInfo, childrenByOwner, elementById }
  const fontSize = nodeFontSize(captionPosition)
  const smallFontSize = headingFontSize(fontSize)
  const fontColor = shapeVariant && (selected || isLinkSource) ? look.textColor : colorOr(style, 'fontColor', look.textColor)
  const fontWeight = style.fontWeight === 'bold' ? 700 : undefined
  // CSS 类里的 fill / font-size 会盖住 SVG presentation attribute，
  // 因此样式覆盖必须用内联 style（优先级高于类选择器）。
  const baseTextStyle: CSSProperties = {
    ...(fontColor ? { fill: fontColor } : {}),
    ...(fontWeight ? { fontWeight } : {}),
  }
  const nameTextStyle: CSSProperties = { ...baseTextStyle, fontSize }
  const smallTextStyle: CSSProperties = { ...baseTextStyle, fontSize: smallFontSize }
  // 类三栏 / 枚举 / 用例按 UML 规范居中排字，其余左对齐（用户显式设 textAlign 时听用户的）。
  const centered = (!!compartments || shape === 'classifier' || shape === 'usecase' || shape === 'enumeration'
    || (!!shapeVariant && shapeVariant !== 'layer'))
    && style.textAlign === undefined
  const labelX = centered ? bx + bw / 2 : alignX(style, bx, bw)
  const labelAnchor = centered ? 'middle' : alignAnchor(style)

  const glyphKind = shape === 'control' ? controlGlyph(element.type) : null
  const plainName = ['action', 'object', 'usecase'].includes(shape)
  const outsideName = !!interfaceBox || !!actorBox || !!glyphKind || isPort || shape === 'pseudostate'
  const insideHeading = !outsideName && !compartmentRow && !shapeVariant && !plainName
    && !['frame', 'lifeline', 'package', 'swimlane'].includes(shape)
  const heading = insideHeading || shape === 'lifeline' ? layoutNodeHeading(captionPosition, textContext) : undefined
  const details = insideHeading ? layoutNodeDetails(captionPosition, textContext) : []
  const headingHeight = heading?.height ?? 0
  const classAttributesHeight = details[0]?.height ?? 12

  // 包标签页：名字写进标签页（UML 规范），标签页高度跟着字号走。
  const tab = shape === 'package' ? packageTab(bw, bh, element.name, fontSize, packageMembers) : undefined
  const frameLabel = shape === 'frame' ? layoutNodeName(captionPosition, 0.85, 18, smallFontSize) : undefined

  let shapeSvg: ReactNode = null
  if (compartmentRow) {
    shapeSvg = <rect x={bx + 2} y={by} width={Math.max(1, bw - 4)} height={bh}
      fill={selected || multiSelected || isLinkSource ? fill : 'transparent'} />
  } else if (compartments) {
    shapeSvg = <rect x={bx} y={by} width={bw} height={bh} fill={fill} stroke={stroke} strokeWidth={strokeW} />
  } else switch (shapeVariant || shape) {
    case 'database':
      shapeSvg = databaseGlyph({ x: bx, y: by, w: bw, h: bh }, { fill, stroke, strokeWidth: strokeW })
      break
    case 'layer':
    case 'container':
    case 'rectangle':
    case 'rounded':
      shapeSvg = <rect x={bx} y={by} width={bw} height={bh}
        rx={shapeVariant === 'rounded' ? Math.min(8, bh / 4) : 0}
        fill={fill} stroke={stroke} strokeWidth={strokeW} />
      break
    case 'package': {
      shapeSvg = packageGlyph({ x: bx, y: by, w: bw, h: bh },
        { fill, stroke, strokeWidth: strokeW }, tab)
      break
    }
    case 'requirement':
      shapeSvg = glyphFor('requirement', { x: bx, y: by, w: bw, h: bh }, { fill, stroke, strokeWidth: strokeW })
      break
    case 'comment':
      shapeSvg = glyphFor('comment', { x: bx, y: by, w: bw, h: bh }, { fill, stroke, strokeWidth: strokeW })
      break
    case 'usecase':
      shapeSvg = glyphFor('usecase', { x: bx, y: by, w: bw, h: bh }, { fill, stroke, strokeWidth: strokeW })
      break
    case 'state':
      shapeSvg = glyphFor('state', { x: bx, y: by, w: bw, h: bh }, { fill, stroke, strokeWidth: strokeW })
      break
    case 'pseudostate':
      shapeSvg = glyphFor('pseudostate', { x: bx, y: by, w: bw, h: bh }, { fill, stroke, strokeWidth: strokeW })
      break
    case 'actor':
      if (actorBox) {
        shapeSvg = <>
          {onDown && <rect {...{ x: actorBox.x - 3, y: actorBox.y - 3,
            width: actorBox.w + 6, height: actorBox.h + 6 }} fill="transparent" data-export="omit" />}
          {glyphFor('actor', actorBox, { fill, stroke, strokeWidth: selected || isLinkSource
            ? strokeW : numberValue(style, 'strokeWidth', 1.45) })}
        </>
      }
      break
    case 'port':
    case 'flowport':
      shapeSvg = glyphFor(shape, { x: bx, y: by, w: bw, h: bh }, { fill, stroke, strokeWidth: strokeW })
      break
    case 'frame':
      shapeSvg = frameGlyph({ x: bx, y: by, w: bw, h: bh }, { fill, stroke, strokeWidth: strokeW },
        frameLabel && { w: frameLabel.width + 14, h: frameLabel.height + 10 })
      break
    case 'swimlane': {
      const headerFill = isLinkSource ? '#d8efe9' : selected ? '#dbe7fb' : '#e8eef9'
      const bodyFill = isLinkSource ? '#f2fbf8' : selected ? '#f3f7fe' : colorOr(style, 'fill', '#fafdff')
      const side = position.swimlaneHeader?.side
        ?? (swimlaneLayout === 'horizontal' || (swimlaneLayout === 'grid' && !isGridColumn(style, bh)))
      const headerWidth = side ? Math.min(bw, SWIMLANE_SIDE_HEADER) : bw
      const label = layoutLabel(element.name, Math.max(fontSize, headerWidth - 12), fontSize)
      const headerHeight = side ? bh : position.swimlaneHeader?.height ?? Math.max(SWIMLANE_HEADER, label.height + 10)
      shapeSvg = <g data-swimlane-header={side ? 'side' : 'top'}>
        <title>{element.name}</title>
        {swimlaneGlyph({ x: bx, y: by, w: bw, h: bh }, { fill: bodyFill, stroke, strokeWidth: strokeW },
          { headerFill, bodyFill, headerHeight: side ? SWIMLANE_SIDE_HEADER : headerHeight, side })}
        <SvgTextLines lines={label.lines} step={label.step} x={bx + headerWidth / 2} y={by + (headerHeight - label.height + label.step) / 2}
          dominantBaseline="central" textAnchor="middle" className="node-name" style={nameTextStyle} pointerEvents="none" />
      </g>
      break
    }
    case 'lifeline': {
      const axisX = bx + bw / 2
      const axisEnd = lifeline?.bottom ?? by + bh
      const headerFill = isLinkSource ? '#d8efe9' : selected ? '#dbe7fb' : colorOr(style, 'fill', '#e6f0ff')
      shapeSvg = (
        <g>
          {/* 先竖线后表头：线从框底边起笔，压在矩形之下不留毛边。 */}
          <line className="lifeline-axis" x1={axisX} y1={by + bh} x2={axisX} y2={axisEnd} stroke={stroke} strokeWidth={strokeW} strokeDasharray="6 4" />
          <rect x={bx} y={by} width={bw} height={bh} fill={headerFill}
            stroke={lifeline?.created ? '#2f855a' : stroke} strokeWidth={strokeW} />
          {/* 被 createMessage 创建：表头不在公共表头行，绿色描边 + 左侧落点三角说明来由。 */}
          {lifeline?.created && (
            <path className="seq-created-mark" d={`M${bx - 8},${by + 4} l8,6 -8,6 z`}
              fill="#2f855a" stroke="none" pointerEvents="none" />
          )}
          {heading && <>
            <SvgTextLines lines={heading.type.lines} step={heading.type.step} x={axisX} y={by + 4 + heading.type.step / 2}
              className="node-type" dominantBaseline="central" textAnchor="middle" style={smallTextStyle} />
            <SvgTextLines lines={heading.name.lines} step={heading.name.step} x={axisX}
              y={by + 7 + heading.type.height + heading.name.step / 2}
              className="node-name" dominantBaseline="central" textAnchor="middle" style={nameTextStyle} />
          </>}
          {/* 销毁消息打到的那一行：虚线到此为止，按 UML 画一个大 X 作终止符。 */}
          {lifeline?.destroyedAt !== undefined && (
            <g className="seq-destroy" stroke="#c53030" strokeWidth={2}>
              <line x1={axisX - 7} y1={lifeline.destroyedAt - 7} x2={axisX + 7} y2={lifeline.destroyedAt + 7} />
              <line x1={axisX + 7} y1={lifeline.destroyedAt - 7} x2={axisX - 7} y2={lifeline.destroyedAt + 7} />
            </g>
          )}
          {axisEnd > by + bh && (pickingSequenceEndpoint ? (
            // 连线时按屏幕像素保留命中宽度，覆盖虚线空隙和缩小后的细线。
            <line x1={axisX} y1={by + bh} x2={axisX} y2={axisEnd}
              stroke="transparent" strokeWidth={18} strokeDasharray="none"
              vectorEffect="non-scaling-stroke" pointerEvents="stroke" data-export="omit" />
          ) : (
            <rect x={axisX - 7} y={by + bh} width={14} height={axisEnd - by - bh}
              fill="transparent" data-export="omit" />
          ))}
        </g>
      )
      break
    }
    case 'control': {
      const glyph = controlGlyph(element.type)
      if (!glyph) {
        shapeSvg = <rect x={bx} y={by} width={bw} height={bh} rx={8} fill={colorOr(style, 'fill', '#eef6ff')} stroke={stroke} strokeWidth={strokeW} />
        break
      }
      const cx = bx + bw / 2
      const cy = by + bh / 2
      const ink = selected ? INTERACTIVE.selectedStroke : colorOr(style, 'stroke', INK)
      const r = Math.min(bw, bh) / 2 - 1
      let glyphSvg: ReactNode
      switch (glyph) {
        case 'initial':
          glyphSvg = <circle cx={cx} cy={cy} r={r} fill={ink} />
          break
        case 'final':
          glyphSvg = (
            <g>
              <circle cx={cx} cy={cy} r={r} fill="#ffffff" stroke={ink} strokeWidth={2} />
              <circle cx={cx} cy={cy} r={Math.max(3, r - 6)} fill={ink} />
            </g>
          )
          break
        case 'flowfinal':
          glyphSvg = (
            <g stroke={ink} strokeWidth={2}>
              <circle cx={cx} cy={cy} r={r} fill="#ffffff" />
              <line x1={cx - r * 0.55} y1={cy - r * 0.55} x2={cx + r * 0.55} y2={cy + r * 0.55} />
              <line x1={cx - r * 0.55} y1={cy + r * 0.55} x2={cx + r * 0.55} y2={cy - r * 0.55} />
            </g>
          )
          break
        case 'fork':
        case 'join':
          glyphSvg = <rect x={bx} y={by} width={bw} height={bh} rx={1.5} fill={ink} />
          break
        default:
          glyphSvg = (
            <polygon
              points={`${cx},${by} ${bx + bw},${cy} ${cx},${by + bh} ${bx},${cy}`}
              fill={selected ? INTERACTIVE.selectedFill : '#ffffff'}
              stroke={ink}
              strokeWidth={1.6}
            />
          )
      }
      shapeSvg = (
        <g>
          {selected && (
            <rect x={bx - 5} y={by - 5} width={bw + 10} height={bh + 10} rx={6} fill="none" stroke={INTERACTIVE.multiSelectStroke} strokeWidth={1.2} strokeDasharray="4 3" data-export="omit" />
          )}
          {glyphSvg}
          {/* 小图形难点中：透明命中区罩住图形与下方名称。 */}
          <rect x={bx - 8} y={by - 8} width={bw + 16} height={bh + 40} fill="#000000" fillOpacity={0} />
        </g>
      )
      break
    }
    case 'classifier':
      shapeSvg = classifierGlyph({ x: bx, y: by, w: bw, h: bh },
        { fill, stroke, strokeWidth: strokeW, divider: look.dividerColor },
        { header: headingHeight, attributes: headingHeight + classAttributesHeight })
      break
    default:
      shapeSvg = glyphFor(shape, { x: bx, y: by, w: bw, h: bh }, { fill, stroke, strokeWidth: strokeW })
  }

  const variantLabel = shapeVariant
    ? layoutNodeName(captionPosition, 1, shapeVariant === 'database' ? 32 : 20) : undefined
  const plainLabel = plainName && !shapeVariant ? layoutNodeName(captionPosition, shape === 'usecase' ? 0.74 : 1) : undefined
  const fieldLabel = compartmentRow ? layoutFieldCaption(captionPosition, textContext, compartmentRow.fontSize) : undefined
  const exterior = layoutOuterNodeCaption({ ...position, style }, interfaceNamePlacement)
  let detailTop = headingHeight

  return (
    <g
      className={`node ${dragging ? 'dragging' : ''} ${isLinkSource ? 'link-source' : ''}`}
      data-element-id={element.id}
      data-bdd-field-row={compartmentRow ? 'true' : undefined}
      data-canvas-selected={selected || multiSelected || undefined}
      data-shape-variant={shapeVariant || undefined}
      fillOpacity={numberValue(style, 'fillOpacity', 1)}
      strokeDasharray={dashArray(style, 'strokeDash')}
      onPointerDown={onDown ? event => onDown(event, element, bx, by) : undefined}
      onContextMenu={onMenu ? event => onMenu(event, element.id) : undefined}
    >
      {multiSelected && !selected && !compartmentRow && (
        <rect
          x={bx - 4}
          y={by - 4}
          width={bw + 8}
          height={bh + 8}
          rx={6}
          fill="none"
          stroke="#1890ff"
          strokeWidth={1.2}
          strokeDasharray="4 3"
          data-export="omit"
        />
      )}
      {shapeSvg}
      {compartments && <>
        <title>{element.name}</title>
        {compartments.sections.map(({ label, top, height }) => <g key={label} data-bdd-compartment={label} pointerEvents="none">
          <line x1={bx} y1={by + top} x2={bx + bw} y2={by + top}
            stroke={look.dividerColor} strokeWidth={1} />
          <text x={bx + bw / 2} y={by + top + height / 2} textAnchor="middle"
            dominantBaseline="central" className="node-child" style={{ ...smallTextStyle, fontStyle: 'italic' }}
            fillOpacity={0.82}>{t(label)}</text>
        </g>)}
      </>}
      {fieldLabel && compartmentRow && (
        <SvgTextLines lines={fieldLabel.lines} step={fieldLabel.step} x={bx + 9}
          y={by + (bh - fieldLabel.height + fieldLabel.step) / 2} dominantBaseline="central"
          className="node-child" data-bdd-field={element.id}
          style={{ ...nameTextStyle, fontSize: compartmentRow.fontSize }} fillOpacity={1} pointerEvents="none" />
      )}
      {insideHeading && heading && <>
        <SvgTextLines lines={heading.type.lines} step={heading.type.step} x={labelX}
          y={by + 7 + heading.type.step / 2} textAnchor={labelAnchor} dominantBaseline="central"
          className="node-type" style={smallTextStyle} fillOpacity={1} />
        <SvgTextLines lines={heading.name.lines} step={heading.name.step} x={labelX}
          y={by + 11 + heading.type.height + heading.name.step / 2} textAnchor={labelAnchor} dominantBaseline="central"
          className="node-name" style={nameTextStyle} fillOpacity={1} />
      </>}
      {details.map(({ rows, height, font }, group) => {
        const top = by + detailTop
        detailTop += height
        let rowY = top + 6
        return <g key={group}>
          {!isClass && <line x1={bx + 6} y1={top} x2={bx + bw - 6} y2={top}
            stroke={look.dividerColor} strokeWidth={1} />}
          {rows.map(({ id, lines, step, height }) => {
            const y = rowY + step / 2
            rowY += height
            return <SvgTextLines key={id} lines={lines} step={step} x={bx + METRICS.classPadX} y={y}
              className="node-child" dominantBaseline="central" data-diagram-member={id}
              style={{ ...smallTextStyle, fontSize: font }} fillOpacity={1} />
          })}
        </g>
      })}
      {variantLabel && (
        <SvgTextLines lines={variantLabel.lines} step={variantLabel.step} x={labelX}
          y={shapeVariant === 'container' || shapeVariant === 'layer'
            ? by + 6 + variantLabel.step / 2 : by + (bh - variantLabel.height + variantLabel.step) / 2}
          dominantBaseline="central" textAnchor={labelAnchor} className="node-name" style={nameTextStyle} fillOpacity={1} />
      )}
      {plainLabel && (
        <SvgTextLines lines={plainLabel.lines} step={plainLabel.step} x={labelX}
          y={by + (bh - plainLabel.height + plainLabel.step) / 2}
          textAnchor={labelAnchor} dominantBaseline="central" className="node-name" style={nameTextStyle} fillOpacity={1} />
      )}
      {frameLabel && !shapeVariant && (
        <SvgTextLines lines={frameLabel.lines} step={frameLabel.step} x={bx + 7} y={by + 5 + frameLabel.step / 2}
          dominantBaseline="central" className="node-name" style={smallTextStyle} fillOpacity={1} />
      )}
      {tab && !shapeVariant && (
        <SvgTextLines lines={tab.label.lines} step={tab.label.step} x={bx + METRICS.packageTabPadX}
          y={by + (tab.tabHeight - tab.label.height + tab.label.step) / 2} dominantBaseline="central"
          className="node-name" style={nameTextStyle} fillOpacity={1} />
      )}
      {exterior && (
        <SvgTextLines lines={exterior.lines} step={exterior.step} x={exterior.x} y={exterior.y}
          textAnchor={exterior.anchor} dominantBaseline="central" className={glyphKind ? 'control-label' : 'node-name'}
          style={{ ...nameTextStyle, fontSize: exterior.fontSize }} fillOpacity={1} />
      )}
      {packageMembers?.rows.map(({ id, lines, baseline }) => (
        <SvgTextLines key={id} lines={lines} step={packageMembers.lineHeight} x={labelX} y={by + baseline}
          textAnchor={labelAnchor} data-package-member={id} className="node-child"
          style={{ ...smallTextStyle, fontSize: packageMembers.fontSize }} fillOpacity={1} />
      ))}
    </g>
  )
}
