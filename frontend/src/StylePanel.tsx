import { useCallback, useEffect, useRef, useState } from 'react'
import { pick, t, useLocale } from './i18n'
import { GANTT_PALETTE, palettePatch, type Row as GanttRow } from './ganttSchedule'
import { frameBoundsPatch, MAX_FRAME_SIZE, MIN_FRAME_SIZE } from './diagramFrame'
import type { RouteRect } from './notation'
import {
  FRAME_STYLE_GROUPS,
  LINE_PRESETS,
  LINE_STYLE_GROUPS,
  NODE_PRESETS,
  NODE_STYLE_GROUPS,
  SWATCHES,
  numberRange,
  numberValue,
  patchOf,
} from './diagramStyle'
import type { StyleField } from './diagramStyle'
import type { Diagram, StyleCatalog, StyleMap } from './types'

type Scope = 'node' | 'line' | 'frame'

export interface StylePanelProps {
  catalog: StyleCatalog | null
  canEdit: boolean
  busy: boolean
  diagram: Diagram | null
  frameEnabled: boolean
  /** 序列图自带 sd 图框，「显示图框」开关对它没有意义，置灰并给出说明。 */
  frameToggleDisabled?: boolean
  gantt?: { selected?: GanttRow; onGroupColors?: () => void }
  /** 当前选中对象的说明（元素名 / 关系名 / 多选数量）。 */
  selectionLabel: string
  selectionCount: number
  numberTargetKey: string
  hasNodes: boolean
  hasLines: boolean
  nodeStyle: StyleMap
  lineStyle?: StyleMap
  lineStyleOverridden: boolean
  routing?: { mode: string | null; overridden: boolean }
  frameStyle: StyleMap
  frameSizing?: { fixed?: RouteRect; overflow: boolean; onFixed: (fixed: boolean) => void }
  onApplyNode: (patch: StyleMap, replace?: boolean, keepShape?: boolean) => void | Promise<void>
  onApplyLine: (patch: StyleMap, replace?: boolean) => void | Promise<void>
  onApplyFrame: (patch: StyleMap, replace?: boolean) => void | Promise<void>
  onToggleFrame: (enabled: boolean) => void
}

const EMPTY: StyleMap = {}

const RANGE_KEYS = new Set(['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End', 'PageUp', 'PageDown'])

function StyleRange({ id, scope, field, min, max, value, disabled, onCommit }: {
  id: string
  scope: Scope
  field: StyleField
  min: number
  max: number
  value: number
  disabled: boolean
  onCommit: (value: string) => void | Promise<void>
}) {
  const [draft, setDraft] = useState<string | null>(null)
  const pending = useRef<string | null>(null)
  const pointer = useRef<number | null>(null)
  const keyboard = useRef(false)
  const version = useRef(0)
  const timer = useRef<number | null>(null)
  const latest = useRef(onCommit)
  latest.current = onCommit

  const clearTimer = () => {
    if (timer.current !== null) window.clearTimeout(timer.current)
    timer.current = null
  }
  const commit = async () => {
    clearTimer()
    const value = pending.current
    if (value === null) return
    pending.current = null
    const submitted = ++version.current
    try {
      await latest.current(value)
    } finally {
      if (version.current === submitted && pending.current === null) setDraft(null)
    }
  }
  useEffect(() => () => {
    clearTimer()
    version.current += 1
  }, [])

  const finishPointer = (id: number) => {
    if (pointer.current !== id) return
    pointer.current = null
    void commit()
  }
  const displayed = draft ?? value
  return (
    <>
      <input
        id={id}
        className="sp-range"
        type="range"
        min={min}
        max={max}
        step={field.step ?? 1}
        value={displayed}
        data-style-key={field.key}
        data-style-scope={scope}
        disabled={disabled}
        onPointerDown={event => {
          if (event.button !== 0 || !event.isPrimary) return
          clearTimer()
          pointer.current = event.pointerId
          event.currentTarget.setPointerCapture(event.pointerId)
        }}
        onPointerUp={event => finishPointer(event.pointerId)}
        onLostPointerCapture={event => finishPointer(event.pointerId)}
        onPointerCancel={event => {
          if (pointer.current !== event.pointerId) return
          pointer.current = null
          pending.current = null
          setDraft(null)
        }}
        onKeyDown={event => {
          if (!RANGE_KEYS.has(event.key)) return
          clearTimer()
          keyboard.current = true
        }}
        onKeyUp={event => {
          if (!RANGE_KEYS.has(event.key)) return
          keyboard.current = false
          void commit()
        }}
        onBlur={() => {
          pointer.current = null
          keyboard.current = false
          void commit()
        }}
        onChange={event => {
          const next = event.currentTarget.value
          pending.current = next
          setDraft(next)
          if (pointer.current !== null || keyboard.current) return
          clearTimer()
          timer.current = window.setTimeout(() => void commit(), 220)
        }}
      />
      <output className="sp-value">{Number(displayed).toFixed(field.step && field.step < 1 ? 2 : 0)}</output>
    </>
  )
}

/**
 * 工具箱「样式」页签：图形样式编辑器。
 *
 * 面板只产生「样式补丁」，写入一律走 App 里的命令通道（服务端权威、可撤销、
 * 随 WS Patch 广播）。滑块拖动时只改显示值，松手后写入；连续取色按 220ms 合并成一次命令，避免把一次调整
 * 炸成几十个 revision。
 *
 * <p>关于 busy：命令在飞行时面板**不**把控件置灰。浏览器不会向 disabled 按钮派发
 * click，置灰等于把用户这一步调整静默吞掉——「改完字号马上点虚线」就会丢掉虚线那一步。
 * 真正的硬性禁用只有两种：只读角色、当前选中对象与该分区不匹配。命令在飞行期间的
 * 调整会由 App 的写队列排队执行，不会丢也不会并发。</p>
 */
export function StylePanel(props: StylePanelProps) {
  const {
    catalog, canEdit, busy, diagram, frameEnabled, frameToggleDisabled = false,
    selectionLabel, selectionCount, numberTargetKey, hasNodes, hasLines, gantt,
    nodeStyle, lineStyle = EMPTY, lineStyleOverridden, routing, frameStyle, frameSizing, onApplyNode, onApplyLine, onApplyFrame, onToggleFrame,
  } = props
  const locale = useLocale()
  void locale
  /** 硬禁用：只读角色。与 busy 无关——busy 只是「正在写」，不是「不能写」。 */
  const readonly = !canEdit
  const fixedFrame = frameSizing?.fixed
  /** 该分区与当前选中对象不匹配时不可调（选了连线却在调图形样式）。 */
  const scopeMismatch = (scope: Scope): boolean =>
    (scope === 'node' && !hasNodes) || (scope === 'line' && !hasLines)
  const scopeDisabled = (scope: Scope): boolean => readonly || scopeMismatch(scope)
  const stylesByScope: Record<Scope, StyleMap> = { node: nodeStyle, line: lineStyle, frame: frameStyle }
  const applyByScope: Record<Scope, (patch: StyleMap, replace?: boolean) => void | Promise<void>> = {
    node: onApplyNode, line: onApplyLine, frame: onApplyFrame,
  }

  const pending = useRef<Record<Scope, StyleMap>>({ node: {}, line: {}, frame: {} })
  const timer = useRef<number | null>(null)
  const [textDraft, setTextDraft] = useState(frameStyle.frameTitle ?? '')

  useEffect(() => {
    setTextDraft(frameStyle.frameTitle ?? '')
  }, [frameStyle.frameTitle, diagram?.id])

  const flush = useCallback(() => {
    if (timer.current !== null) {
      window.clearTimeout(timer.current)
      timer.current = null
    }
    const batch = pending.current
    pending.current = { node: {}, line: {}, frame: {} }
    for (const scope of ['node', 'line', 'frame'] as Scope[]) {
      const patch = batch[scope]
      if (Object.keys(patch).length > 0) {
        applyByScope[scope](patch, false)
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [onApplyNode, onApplyLine, onApplyFrame])

  useEffect(() => () => {
    if (timer.current !== null) window.clearTimeout(timer.current)
  }, [])

  const schedule = (scope: Scope, patch: StyleMap) => {
    if (scopeDisabled(scope)) return
    Object.assign(pending.current[scope], patch)
    if (timer.current !== null) window.clearTimeout(timer.current)
    timer.current = window.setTimeout(flush, 220)
  }

  /** 预设 / 重置替换本分区样式，有待提交的其他分区样式先写入。 */
  const replaceAll = (scope: Scope, style: StyleMap, keepShape = false) => {
    if (scopeDisabled(scope)) return
    pending.current[scope] = {}
    if (timer.current !== null) flush()
    if (scope === 'node') onApplyNode(style, true, keepShape)
    else applyByScope[scope](style, true)
  }

  const renderField = (scope: Scope, field: StyleField) => {
    const style = stylesByScope[scope] ?? EMPTY
    const current = style[field.key] ?? ''
    const displayed = gantt?.selected?.style[field.key] ?? current
    const fieldDisabled = scopeDisabled(scope)
    const keyId = `sp-${scope}-${field.key}`
    if (field.kind === 'number') {
      const [min, max] = numberRange(catalog, field)
      const value = numberValue(gantt?.selected?.style ?? style, field.key, field.fallback ?? min)
      return (
        <div className="sp-row sp-number-row" key={field.key}>
          <label className="sp-label" htmlFor={keyId}>{t(field.label)}</label>
          <div className="sp-control">
            <StyleRange key={numberTargetKey} id={keyId} scope={scope} field={field}
              min={min} max={max} value={value} disabled={fieldDisabled}
              onCommit={next => { if (!fieldDisabled) return applyByScope[scope](patchOf(field.key, next)) }} />
            <button
              type="button"
              className="sp-clear"
              title={t('恢复默认')}
              disabled={fieldDisabled || current === ''}
              data-style-clear={field.key}
              onClick={() => schedule(scope, patchOf(field.key, ''))}
            >×</button>
          </div>
        </div>
      )
    }
    if (field.kind === 'color') {
      const hex = /^#[0-9a-f]{3}$/i.test(displayed) ? displayed.replace(/[0-9a-f]/gi, '$&$&')
        : /^#[0-9a-f]{6}([0-9a-f]{2})?$/i.test(displayed) ? displayed.slice(0, 7) : '#ffffff'
      return (
        <div className="sp-row" key={field.key}>
          <label className="sp-label" htmlFor={keyId}>{t(field.label)}</label>
          <div className="sp-control sp-color-control">
            <input
              id={keyId}
              className="sp-color"
              type="color"
              value={hex}
              data-style-key={field.key}
              data-style-scope={scope}
              disabled={fieldDisabled}
              onChange={(event) => schedule(scope, patchOf(field.key, event.target.value))}
            />
            <div className="sp-swatches">
              {SWATCHES.slice(0, 8).map((color) => (
                <button
                  key={color}
                  type="button"
                  className={`sp-swatch${displayed === color ? ' active' : ''}`}
                  style={{ background: color }}
                  title={color}
                  data-style-swatch={color}
                  data-style-scope={scope}
                  disabled={fieldDisabled}
                  onClick={() => gantt ? onApplyNode(patchOf(field.key, color)) : schedule(scope, patchOf(field.key, color))}
                />
              ))}
            </div>
            <button
              type="button"
              className="sp-clear"
              title={t('恢复默认')}
              disabled={fieldDisabled || current === ''}
              data-style-clear={field.key}
              onClick={() => schedule(scope, patchOf(field.key, ''))}
            >×</button>
          </div>
        </div>
      )
    }
    if (field.kind === 'enum') {
      const isRouting = field.key === 'lineRouting'
      if (isRouting && !routing) return null
      const active = isRouting ? routing?.mode : current
      const options = field.options ?? []
      const apply = (value: string) => {
        const patch = patchOf(field.key, value)
        if (isRouting) void onApplyLine(patch)
        else schedule(scope, patch)
      }
      return (
        <div className="sp-row" key={field.key}>
          <span className="sp-label">{t(field.label)}</span>
          <div className="sp-enum" role="group" aria-label={t(field.label)}
            title={isRouting && active === null ? pick('所选连线的走线方式不同', 'Selected connectors use different routing modes') : undefined}>
            {options.map((option) => (
              <button
                key={option.value}
                type="button"
                className={`sp-enum-btn${active === option.value ? ' active' : ''}`}
                aria-pressed={active === option.value}
                data-style-value={option.value}
                data-style-key={field.key}
                data-style-scope={scope}
                disabled={fieldDisabled}
                onClick={() => apply(option.value)}
              >{t(option.label)}</button>
            ))}
            {(isRouting ? routing?.overridden : current !== '') && (
              <button
                type="button"
                className="sp-clear"
                title={t('恢复默认')}
                disabled={fieldDisabled}
                data-style-clear={field.key}
                onClick={() => apply('')}
              >×</button>
            )}
          </div>
        </div>
      )
    }
    return (
      <div className="sp-row" key={field.key}>
        <label className="sp-label" htmlFor={keyId}>{t(field.label)}</label>
        <div className="sp-control">
          <input
            id={keyId}
            className="sp-text"
            type="text"
            value={textDraft}
            maxLength={catalog?.maxTitle ?? 160}
            placeholder={t('留空使用规范标签')}
            data-style-key={field.key}
            data-style-scope={scope}
            disabled={fieldDisabled}
            onChange={(event) => setTextDraft(event.target.value)}
            onBlur={() => schedule(scope, patchOf(field.key, textDraft))}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.currentTarget.blur()
              }
            }}
          />
          <button
            type="button"
            className="sp-clear"
            title={t('恢复默认')}
            disabled={fieldDisabled || !(frameStyle.frameTitle ?? '')}
            data-style-clear={field.key}
            onClick={() => {
              setTextDraft('')
              schedule(scope, patchOf(field.key, ''))
            }}
          >×</button>
        </div>
      </div>
    )
  }

  if (gantt) {
    const row = gantt.selected
    const fields = NODE_STYLE_GROUPS.flatMap(group => group.fields)
      .filter(field => ['fill', 'stroke', 'fillOpacity'].includes(field.key) || (!row?.milestone && field.key === 'fontColor'))
    const labels = [pick('蓝', 'Blue'), pick('绿', 'Teal'), pick('橙', 'Orange'), pick('紫', 'Purple')]
    return (
      <div className="style-panel" data-testid="style-panel" onBlur={() => { if (timer.current !== null) flush() }}>
        <section className="sp-section">
          <div className="sp-section-head">
            <h3>{pick('甘特图配色', 'Gantt colors')}</h3>
            <button type="button" className="sp-preset" data-gantt-palette
              disabled={readonly || !gantt.onGroupColors} onClick={gantt.onGroupColors}>
              {pick('按组配色', 'Apply group colors')}
            </button>
          </div>
          <p className="sp-note">{pick('按上级任务分组，替换本图任务条和里程碑的配色，可一步撤销。',
            'Color by parent task. Replaces bar and milestone colors in this diagram in one undoable step.')}</p>
        </section>
        {row ? <section className="sp-section sp-node" data-style-section="node">
          <div className="sp-target" data-style-target="selection">
            <strong title={row.element.name}>{row.element.name}</strong>
            {busy && <span className="sp-writing">{t('写入中…')}</span>}
          </div>
          <div className="sp-presets">
            {GANTT_PALETTE.map((palette, index) => (
              <button type="button" key={palette.fill} className="sp-preset"
                data-gantt-color={palette.fill} disabled={scopeDisabled('node')}
                style={{ backgroundColor: palette.fill, color: palette.fontColor, borderColor: palette.stroke }}
                onClick={() => onApplyNode(palettePatch(palette))}>
                {labels[index]}
              </button>
            ))}
            <button type="button" className="sp-reset" data-style-reset="node"
              disabled={scopeDisabled('node') || !fields.some(field => nodeStyle[field.key])}
              onClick={() => onApplyNode({ fill: '', stroke: '', fontColor: '', fillOpacity: '' })}>{t('恢复默认')}</button>
          </div>
          <div className="sp-group">{fields.map(field => renderField('node', field))}</div>
        </section> : <p className="sp-hint">{pick('选中任务条或里程碑后，可单独调整颜色。', 'Select a task or milestone to customize its colors.')}</p>}
        {readonly && <p className="sp-hint">{t('当前角色为只读，样式不可修改。')}</p>}
      </div>
    )
  }

  const renderSection = (
    scope: Scope,
    title: string,
    groups: Array<{ label: string; fields: StyleField[] }>,
    presets: Array<{ label: string; style: StyleMap }>,
    note?: string,
  ) => (
    <section className={`sp-section sp-${scope}`} data-style-section={scope}>
      <div className="sp-section-head">
        <h3>{t(title)}</h3>
        <button
          type="button"
          className="sp-reset"
          data-style-reset={scope}
          disabled={scopeDisabled(scope) || (scope === 'line' ? !lineStyleOverridden : !Object.keys(stylesByScope[scope]).length)}
          onClick={() => replaceAll(scope, {})}
        >{t('重置全部')}</button>
      </div>
      {scopeMismatch(scope) && !readonly && (
        <p className="sp-note">{scope === 'line' ? t('选中一条连线后可调整颜色、粗细与线型。') : t('选中图形后可调整字号与颜色。')}</p>
      )}
      {note && !scopeDisabled(scope) && <p className="sp-note">{t(note)}</p>}
      {scope === 'line' && <button type="button" disabled={scopeDisabled(scope)} onClick={() => schedule('line', { labelOffsetX: '', labelOffsetY: '' })}>标签位置复位</button>}
      <div className="sp-presets">
        {presets.map((preset) => (
          <button
            key={preset.label}
            type="button"
            className="sp-preset"
            data-style-preset={preset.label}
            data-style-scope={scope}
            disabled={scopeDisabled(scope)}
            onClick={() => replaceAll(scope, preset.style, true)}
          >{t(preset.label)}</button>
        ))}
      </div>
      {groups.map((group) => (
        <div className="sp-group" key={group.label}>
          <div className="sp-group-title">{t(group.label)}</div>
          {group.fields.map((field) => renderField(scope, field))}
        </div>
      ))}
    </section>
  )

  return (
    <div className="style-panel" data-testid="style-panel">
      <div className="sp-target" data-style-target={selectionCount > 0 ? 'selection' : 'none'}>
        <strong>{selectionLabel || t('未选择对象')}</strong>
        {selectionCount > 1 && <span>{t('{count} 个对象', { count: selectionCount })}</span>}
        {busy && <span className="sp-writing" data-style-writing="true">{t('写入中…')}</span>}
      </div>

      {hasNodes && renderSection('node', '图形样式', NODE_STYLE_GROUPS, NODE_PRESETS,
        '样式保存在服务端记法对象上，可撤销、随图导出。')}
      {!hasNodes && !hasLines && (
        <p className="sp-hint">{t('在画布上选中一个图形或一条连线，即可调整字号、颜色与线型；图框样式始终可编辑。')}</p>
      )}

      {renderSection('line', '连线样式', LINE_STYLE_GROUPS, LINE_PRESETS,
        '连线样式按图挂在关系属性上，随模型一起保存。')}

      <section className="sp-section sp-frame" data-style-section="frame">
        <div className="sp-section-head">
          <h3>{t('SysML 图框')}</h3>
          <label className="sp-switch">
            <input
              type="checkbox"
              checked={frameToggleDisabled ? true : frameEnabled}
              data-style-toggle="frame"
              disabled={readonly || !diagram || frameToggleDisabled}
              onChange={(event) => onToggleFrame(event.target.checked)}
            />
            <span>{t('显示图框')}</span>
          </label>
        </div>
        <p className="sp-note">{t(frameToggleDisabled
          ? '序列图使用自带的 sd 图框。'
          : '图框按每张图单独保存，标题默认按「图种 [宿主 [图名]]」生成。')}</p>
        {frameSizing && <div className="sp-group">
          <label className="sp-switch">
            <input type="checkbox" data-style-toggle="fixed-frame" checked={!!fixedFrame} disabled={readonly}
              onChange={event => frameSizing.onFixed(event.target.checked)} />
            <span>{t('固定图框')}</span>
          </label>
          {fixedFrame && <form className="sp-frame-size" key={diagram?.id + ':' + frameStyle.frameBounds}
            onSubmit={event => {
              event.preventDefault()
              const fields = new FormData(event.currentTarget)
              const w = Number(fields.get('width'))
              const h = Number(fields.get('height'))
              if (readonly || ![w, h].every(size => Number.isInteger(size) && size >= MIN_FRAME_SIZE && size <= MAX_FRAME_SIZE)) return
              void onApplyFrame(frameBoundsPatch({ ...fixedFrame, w, h }))
            }}>
            <label>{t('宽度')} <input type="number" name="width" className="sp-text" min={MIN_FRAME_SIZE} max={MAX_FRAME_SIZE}
              required defaultValue={fixedFrame.w} disabled={readonly} /></label>
            <label>{t('高度')} <input type="number" name="height" className="sp-text" min={MIN_FRAME_SIZE} max={MAX_FRAME_SIZE}
              required defaultValue={fixedFrame.h} disabled={readonly} /></label>
            {frameSizing.overflow && <p className="sp-note" role="status">{t('部分内容超出图框')}</p>}
            <div className="sp-frame-size-actions">
              <button type="submit" className="sp-reset" disabled={readonly}>{t('保存尺寸')}</button>
              <button type="button" className="sp-reset" disabled={readonly}
                onClick={() => frameSizing.onFixed(true)}>{t('按内容重新定框')}</button>
            </div>
          </form>}
        </div>}
        {FRAME_STYLE_GROUPS.map((group) => (
          <div className="sp-group" key={group.label}>
            <div className="sp-group-title">{t(group.label)}</div>
            {group.fields.map((field) => renderField('frame', field))}
          </div>
        ))}
        <div className="sp-section-head sp-frame-foot">
          <button
            type="button"
            className="sp-reset"
            data-style-reset="frame"
            disabled={readonly || !Object.keys(frameStyle).some(key => key !== 'frameBounds')}
            onClick={() => replaceAll('frame', {})}
          >{t('重置全部')}</button>
        </div>
      </section>

      {!canEdit && <p className="sp-hint">{t('当前角色为只读，样式不可修改。')}</p>}
    </div>
  )
}
