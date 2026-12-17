import type { CSSProperties, MouseEvent as ReactMouseEvent, PointerEvent as ReactPointerEvent, ReactNode } from 'react'
import type { ElementTypeInfo, ModelElement } from './types'
import type { CanvasPosition, InterfaceNamePlacement } from './diagramGeometry'
import type { SeqLifeline } from './sequenceLayout'
import { actorBodyBox, actorCaption, controlGlyph, interfaceCircleBox, shapeOf, SWIMLANE_HEADER, textWidth, wrapLabel } from './notation'
import { alignAnchor, alignX, colorOr, dashArray, numberValue, shapeVariantOf } from './diagramStyle'
import { appearanceOf, INTERACTIVE, INK, METRICS, nodeCaptionLayout } from './shapeStyle'
import { classifierGlyph, databaseGlyph, glyphFor, packageGlyph, packageTabHeight, swimlaneGlyph } from './shapeGlyphs'
import { t } from './i18n'
import { bddFieldText, blockMemberRows, compartmentAllows } from './fieldStacks'
import { isGridColumn, SWIMLANE_SIDE_HEADER, type SwimlaneLayout } from './swimlanes'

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

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value))

export function renderDiagramNode(
  { element, x, y, w, h, style: localStyle, compartments, compartmentRow, packageMembers }: CanvasPosition,
  { codeOf, typeInfo, seqLifelineById, childrenByOwner, elementById, paint, swimlaneLayout, sharedStyles }: NodeContext,
  interfaceNamePlacement: InterfaceNamePlacement,
  { selected, multiSelected, isLinkSource, pickingSequenceEndpoint, dragging, onDown, onMenu }: NodeInteraction = {},
) {
  const style = { ...sharedStyles?.[element.id], ...localStyle }
  const shape = shapeOf(element.type)
  const code = codeOf(element.type)
  const info = typeInfo.get(code)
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
  const children = (childrenByOwner.get(element.id) ?? []).filter(child => compartmentAllows(style.compartments, child.type))
  // 默认外观来自统一字典（shapeStyle.ts），用户样式只覆盖差异项。
  const look = appearanceOf(shape)
  // 用户样式覆盖默认值；连线起点 / 选中态是临时交互色，优先级更高。
  const defaultFill = paint ? paint(look.fill) : look.fill
  const fill = isLinkSource ? INTERACTIVE.linkSourceFill : selected ? INTERACTIVE.selectedFill : colorOr(style, 'fill', defaultFill)
  const stroke = isLinkSource ? INTERACTIVE.linkSourceStroke : selected ? INTERACTIVE.selectedStroke : colorOr(style, 'stroke', look.stroke)
  const strokeW = isLinkSource || selected ? 2 : numberValue(style, 'strokeWidth', look.strokeWidth)
  const isClass = shape === 'classifier' && !compartments
  const requestedFontSize = numberValue(style, 'fontSize', 12)
  const fontSize = isClass ? Math.min(requestedFontSize, bh * 0.21) : requestedFontSize
  const actorName = actorBox && actorCaption({ x: bx, y: by, w: bw, h: bh }, actorBox, element.name, fontSize)
  const smallFontSize = isClass ? fontSize * 0.82 : Math.max(8, fontSize - 2)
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

  const classMembers = (key: string, types: string[]) => {
    if (!isClass) return []
    const stored = element.properties?.[key]
    const ids = Array.isArray(stored) ? stored.filter((id): id is string => typeof id === 'string') : []
    for (const child of children) if (types.includes(codeOf(child.type).toUpperCase())) ids.push(child.id)
    return [...new Set(ids)].flatMap((id) => {
      const member = elementById.get(id)
      return member && compartmentAllows(style.compartments, member.type) ? [member.name] : []
    })
  }
  const attributes = classMembers('ownedAttribute', ['PROPERTY', 'PART', 'VALUE_PROPERTY', 'REFERENCE_PROPERTY', 'FLOW_PROPERTY', 'PORT', 'FLOW_PORT'])
  const operations = classMembers('ownedOperation', ['OPERATION'])
  const nameStep = fontSize + Math.min(2, bh * 0.05)
  const maxHeader = bh * 0.68
  const headerPadding = Math.min(6, bh * 0.06)
  const classNames = isClass ? wrapLabel(element.name, Math.max(1, bw - 16), fontSize,
    clamp(Math.floor((maxHeader - smallFontSize - 2 * headerPadding) / nameStep), 1, 3)) : []
  const headerTextHeight = smallFontSize + classNames.length * nameStep
  const header = Math.max(Math.min(bh * 0.49, 42), headerTextHeight + 2 * headerPadding)
  const headerTop = by + (header - headerTextHeight) / 2
  const body = bh - header
  const attrWeight = clamp(attributes.length, 1, 4)
  const opWeight = clamp(operations.length, 1, 4)
  const attributeHeight = body * attrWeight / (attrWeight + opWeight)
  const renderMembers = (names: string[], top: number, height: number) => {
    if (!names.length || height < 5) return null
    const padding = Math.min(2, height * 0.1)
    const fontSize = Math.min(smallFontSize, (height - 2 * padding) / 1.18 - 0.01)
    const memberStep = fontSize * 1.18
    const count = Math.min(4, Math.floor((height - 2 * padding) / memberStep))
    const hidden = names.length > count ? names.slice(count - 1) : []
    const lines = hidden.length ? [...names.slice(0, count - 1), `… ${hidden.length}`] : names
    return lines.map((name, index) => (
      <text key={index} x={bx + METRICS.classPadX} y={top + padding + (index + 0.5) * memberStep}
        dominantBaseline="central" className="node-child" style={{ ...smallTextStyle, fontSize }} fillOpacity={1}>
        {hidden.length > 0 && index === lines.length - 1 && <title>{hidden.join('\n')}</title>}
        {wrapLabel(name, Math.max(1, bw - 2 * METRICS.classPadX), fontSize, 1)[0]}
      </text>
    ))
  }

  // 包标签页：名字写进标签页（UML 规范），标签页高度跟着字号走。
  const pkgTabH = packageMembers?.tabHeight ?? Math.max(packageTabHeight(bh), fontSize + 8)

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
      // 包名按 UML 规范写在标签页里：标签页宽度跟着名字长度走，
      // 否则「«Package»」标签会从标签页里溢出来。
      // 名字用主字号（跟随样式面板的字号设置），标签页高度随之长高。
      const tabW = Math.min(Math.max(bw * 0.28, textWidth(element.name, fontSize) + 16), bw * 0.72)
      shapeSvg = packageGlyph({ x: bx, y: by, w: bw, h: bh },
        { fill, stroke, strokeWidth: strokeW }, { tabWidth: tabW, tabHeight: pkgTabH })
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
      shapeSvg = glyphFor('frame', { x: bx, y: by, w: bw, h: bh }, { fill, stroke, strokeWidth: strokeW })
      break
    case 'swimlane': {
      const headerFill = isLinkSource ? '#d8efe9' : selected ? '#dbe7fb' : '#e8eef9'
      const bodyFill = isLinkSource ? '#f2fbf8' : selected ? '#f3f7fe' : colorOr(style, 'fill', '#fafdff')
      const side = swimlaneLayout === 'horizontal' || (swimlaneLayout === 'grid' && !isGridColumn(style, bh))
      const headerWidth = side ? Math.min(bw, SWIMLANE_SIDE_HEADER) : bw
      const headerHeight = side ? bh : Math.min(bh, SWIMLANE_HEADER)
      const labelSize = Math.min(fontSize, headerHeight * 0.66)
      const lines = wrapLabel(element.name, Math.max(1, headerWidth - 12), labelSize, side ? 3 : 1)
      shapeSvg = <g data-swimlane-header={side ? 'side' : 'top'}>
        <title>{element.name}</title>
        {swimlaneGlyph({ x: bx, y: by, w: bw, h: bh }, { fill: bodyFill, stroke, strokeWidth: strokeW },
          { headerFill, bodyFill, headerHeight: side ? SWIMLANE_SIDE_HEADER : SWIMLANE_HEADER, side })}
        {lines.map((line, index) => <text key={index} x={bx + headerWidth / 2}
          y={by + headerHeight / 2 + (index - (lines.length - 1) / 2) * (labelSize + 2)}
          dominantBaseline="central" textAnchor="middle" className="node-name"
          style={{ ...nameTextStyle, fontSize: labelSize }} pointerEvents="none">{line}</text>)}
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
          <text x={axisX} y={by + 17} textAnchor="middle" className="node-type" style={smallTextStyle}>«{info?.uml ?? 'Lifeline'}»</text>
          <text x={axisX} y={by + 34} textAnchor="middle" className="node-name" style={nameTextStyle}>{wrapLabel(element.name, bw - 10, fontSize, 1)[0]}</text>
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
        { fill, stroke, strokeWidth: strokeW, divider: look.dividerColor }, { header, attributes: header + attributeHeight })
      break
    default:
      shapeSvg = glyphFor(shape, { x: bx, y: by, w: bw, h: bh }, { fill, stroke, strokeWidth: strokeW })
  }

  const glyphKind = shape === 'control' ? controlGlyph(element.type) : null
  const isContainer = shape === 'frame'
  const isUsecase = shape === 'usecase'
  const isEnum = shape === 'enumeration'
  const isCentredShape = isUsecase || shape === 'action' || shape === 'object'
  const showText =
    !compartments && !compartmentRow && !isClass && !interfaceBox && !shapeVariant && !isPort && shape !== 'pseudostate' && shape !== 'actor' && shape !== 'swimlane' && shape !== 'lifeline' && !glyphKind && !isContainer && shape !== 'package'
  const showLabel = shape === 'pseudostate'
  // 有隔间的形状：SysML 块（子元素）与包（成员）；枚举的字面量单独按隔间线排布。
  const members = shape === 'block' && !compartments && !shapeVariant
    ? blockMemberRows(element, childrenByOwner, elementById, style.compartments)
    : shape === 'package' && !packageMembers ? children.map(child => ({ id: child.id, text: child.name })) : []
  const showCompartment =
    !compartments && !compartmentRow && !shapeVariant && members.length > 0
  const memberDivider = Math.min(Math.max(METRICS.dividerOffset, fontSize * 2 + 16), bh * 0.7)
  const memberStep = smallFontSize + 2
  const memberY = memberDivider + memberStep + 2
  const fittingRows = Math.max(0, 1 + Math.floor((bh - 5 - memberY) / memberStep))
  const memberCapacity = shape === 'package' ? Math.min(4, fittingRows) : fittingRows
  const memberCount = members.length > memberCapacity ? Math.max(0, memberCapacity - 1) : members.length
  const enumDividerY = by + bh * 0.55
  const captionHeight = compartments?.headerHeight ?? (showCompartment ? memberDivider : isEnum ? enumDividerY - by : bh)
  const caption = compartments || (showText && !isCentredShape) ? nodeCaptionLayout(captionHeight, fontSize) : null
  const captionWidth = Math.max(1, bw - (compartments ? 18 : 24))
  const nameLines = showText || compartments ? wrapLabel(
    element.name,
    isUsecase ? Math.max(1, bw * 0.78) : captionWidth,
    caption?.fontSize ?? fontSize,
    showCompartment || compartments ? 1 : caption?.maxLines ?? Math.max(1, Math.floor((bh - 50) / (fontSize + 2)) + 1),
    caption ? 0.95 : undefined,
  ) : []
  const nameBaseline = by + bh / 2 + fontSize / 3 - (isUsecase ? (nameLines.length - 1) * (fontSize + 2) / 2 : 0)
  const variantLines = shapeVariant
    ? wrapLabel(element.name, Math.max(1, bw - (shapeVariant === 'database' ? 32 : 20)), fontSize,
      shapeVariant === 'container' || shapeVariant === 'layer' ? 1 : Math.max(1, Math.floor((bh - 6) / (fontSize + 2))))
    : []
  const interfaceLabelSize = interfaceBox ? Math.min(fontSize, Math.max(3, (bh - interfaceBox.h) / 2 - 3)) : fontSize
  const interfaceSideRoom = interfaceBox ? (bw - interfaceBox.w) / 2 : 0
  const interfaceNameOnRight = interfaceSideRoom >= 45 && interfaceNamePlacement.endsWith('Right')
  const interfaceNameOnLeft = interfaceSideRoom >= 45 && interfaceNamePlacement.endsWith('Left')
  const interfaceNameAbove = interfaceNamePlacement === 'above' || interfaceNamePlacement.startsWith('upper')

  const fieldText = compartmentRow ? bddFieldText(element, elementById, childrenByOwner) : ''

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
      {compartmentRow && <>
        <title>{fieldText}</title>
        <text x={bx + 9} y={by + bh / 2} dominantBaseline="central" className="node-child"
          data-bdd-field={element.id} style={{ ...nameTextStyle, fontSize: compartmentRow.fontSize }} fillOpacity={1}
          pointerEvents="none">
          {wrapLabel(fieldText, Math.max(1, bw - 18), compartmentRow.fontSize, 1)[0]}
        </text>
      </>}
      {interfaceBox && (
        <>
          <title>{element.name}</title>
          <text
            x={interfaceNameOnRight ? interfaceBox.x + interfaceBox.w + 5
              : interfaceNameOnLeft ? interfaceBox.x - 5 : interfaceBox.x + interfaceBox.w / 2}
            y={interfaceNameAbove ? interfaceBox.y - 3 - interfaceLabelSize / 2
              : interfaceBox.y + interfaceBox.h + 3 + interfaceLabelSize / 2}
            textAnchor={interfaceNameOnRight ? 'start' : interfaceNameOnLeft ? 'end' : 'middle'}
            dominantBaseline="central"
            className="node-name"
            style={{ ...nameTextStyle, fontSize: interfaceLabelSize }}
            fillOpacity={1}
          >{wrapLabel(element.name, Math.max(1, interfaceNameOnRight || interfaceNameOnLeft ? interfaceSideRoom - 5 : bw - 12),
            interfaceLabelSize, 1)[0]}</text>
        </>
      )}
      {isClass && (
        <>
          <title>{element.name}</title>
          <text x={labelX} y={headerTop + smallFontSize / 2} dominantBaseline="central" textAnchor={labelAnchor}
            className="node-type" style={smallTextStyle} fillOpacity={1}>
            {wrapLabel(`«${info?.uml ?? element.type}»`, Math.max(1, bw - 16), smallFontSize, 1)[0]}
          </text>
          {classNames.map((line, index) => (
            <text key={index} x={labelX} y={headerTop + smallFontSize + (index + 0.5) * nameStep}
              dominantBaseline="central" textAnchor={labelAnchor} className="node-name" style={nameTextStyle} fillOpacity={1}>{line}</text>
          ))}
          {renderMembers(attributes, by + header, attributeHeight)}
          {renderMembers(operations, by + header + attributeHeight, body - attributeHeight)}
        </>
      )}
      {variantLines.length > 0 && (
        <text x={labelX}
          y={shapeVariant === 'container' ? by + Math.min(bh / 2, fontSize + 6)
            : by + bh / 2 - ((variantLines.length - 1) * (fontSize + 2)) / 2}
          dominantBaseline="central" textAnchor={labelAnchor}
          className="node-name" style={nameTextStyle} fillOpacity={1}>
          {variantLines.map((line, index) => (
            <tspan key={index} x={labelX} dy={index === 0 ? 0 : fontSize + 2}>{line}</tspan>
          ))}
        </text>
      )}
      {glyphKind && (
        <text x={labelX} y={by + bh + 15} textAnchor={labelAnchor} className="control-label"
          style={{ ...smallTextStyle, fill: colorOr(style, 'fontColor', 'var(--canvas-ink)') }} fillOpacity={1}>
          {wrapLabel(element.name, 150, smallFontSize, 2).map((line, index) => (
            <tspan key={index} x={labelX} dy={index === 0 ? 0 : smallFontSize + 1}>{line}</tspan>
          ))}
        </text>
      )}
      {caption && <>
        {!compartments && nameLines.at(-1)?.endsWith('…') && <title>{element.name}</title>}
        <text x={labelX} y={by + caption.typeY} textAnchor={labelAnchor} dominantBaseline="central"
          className="node-type" style={{ ...smallTextStyle, fontSize: caption.typeFontSize }} fillOpacity={1}>
          {wrapLabel(`«${info?.uml ?? element.type}»`, captionWidth, caption.typeFontSize, 1, 0.95)[0]}
        </text>
        <text x={labelX} y={by + caption.nameY} textAnchor={labelAnchor} dominantBaseline="central"
          className="node-name" style={{ ...nameTextStyle, fontSize: caption.fontSize }} fillOpacity={1}>
          {nameLines.map((line, index) => (
            <tspan key={index} x={labelX} dy={index === 0 ? 0 : caption.lineHeight}>{line}</tspan>
          ))}
        </text>
      </>}
      {showText && isCentredShape && (
        <text x={labelX} y={nameBaseline} textAnchor={labelAnchor} className="node-name" style={nameTextStyle} fillOpacity={1}>
          {nameLines.map((line, index) => (
            <tspan key={index} x={labelX} dy={index === 0 ? 0 : fontSize + 2}>{line}</tspan>
          ))}
        </text>
      )}
      {isContainer && (
        <text x={bx + 7} y={by + METRICS.frameTabH - 4} className="node-name" style={smallTextStyle} fillOpacity={1}>
          {wrapLabel(element.name, METRICS.frameTabW - 10, smallFontSize, 1)[0]}
        </text>
      )}
      {/* 包：名字写在文件夹的标签页里（UML 规范），用主字号（跟随样式面板设置）。 */}
      {shape === 'package' && !shapeVariant && (
        <text x={bx + METRICS.packageTabPadX} y={by + pkgTabH - 6} className="node-name" style={nameTextStyle} fillOpacity={1}>
          {wrapLabel(element.name, Math.max(20, bw * 0.72 - 12), fontSize, 1)[0]}
        </text>
      )}
      {actorName && <>
        <title>{element.name}</title>
        <text x={bx + bw / 2} y={actorName.bounds.y + actorName.fontSize / 2}
          textAnchor="middle" dominantBaseline="central" className="node-name"
          style={{ ...nameTextStyle, fontSize: actorName.fontSize, fill: colorOr(style, 'fontColor', 'var(--canvas-ink)') }}
          fillOpacity={1}>{actorName.text}</text>
      </>}
      {showLabel && (
        <text x={labelX} y={by + bh - 4} textAnchor={labelAnchor}
          className="node-name" style={{ ...nameTextStyle, fill: colorOr(style, 'fontColor', 'var(--canvas-ink)') }} fillOpacity={1}>{element.name}</text>
      )}
      {packageMembers?.rows.map(({ id, lines, baseline }) => (
        <text key={id} x={labelX} y={by + baseline} textAnchor={labelAnchor}
          data-package-member={id} className="node-child" style={{ ...smallTextStyle, fontSize: packageMembers.fontSize }}
          fillOpacity={1} xmlSpace="preserve">
          {lines.map((line, index) => (
            <tspan key={index} x={labelX} dy={index === 0 ? 0 : packageMembers.lineHeight}>{line}</tspan>
          ))}
        </text>
      ))}
      {showCompartment && (
        <>
          <line x1={bx + 6} y1={by + memberDivider} x2={bx + bw - 6} y2={by + memberDivider} stroke={look.dividerColor} strokeWidth={1} />
          {members.slice(0, memberCount).map((member, index) => (
            <text key={member.id} x={labelX} y={by + memberY + index * memberStep} textAnchor={labelAnchor} className="node-child" style={smallTextStyle} fillOpacity={1}>
              <title>{member.text}</title>
              {wrapLabel(member.text, Math.max(1, bw - 24), smallFontSize, 1)[0]}
            </text>
          ))}
          {members.length > memberCount && (memberCapacity > 0 ? (
            <text x={labelX} y={by + memberY + memberCount * memberStep} textAnchor={labelAnchor} className="node-child" style={smallTextStyle} fillOpacity={1}>
              <title>{members.slice(memberCount).map(member => member.text).join('\n')}</title>
              … {members.length - memberCount}
            </text>
          ) : <title>{members.map(member => member.text).join('\n')}</title>)}
        </>
      )}
      {/* 枚举：字面量列在隔间线下方。 */}
      {isEnum && children.length > 0 && (
        <>
          {children.slice(0, 4).map((child, index) => (
            <text key={child.id} x={bx + METRICS.classPadX} y={enumDividerY + 16 + index * METRICS.classLineH}
              className="node-child" style={smallTextStyle} fillOpacity={1}>{child.name}</text>
          ))}
          {children.length > 4 && (
            <text x={bx + METRICS.classPadX} y={enumDividerY + 16 + 4 * METRICS.classLineH}
              className="node-child" style={smallTextStyle} fillOpacity={1}>
              <title>{children.slice(4).map(child => child.name).join('\n')}</title>
              … {children.length - 4}
            </text>
          )}
        </>
      )}
    </g>
  )
}
