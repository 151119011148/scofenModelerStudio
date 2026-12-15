import { useEffect, useMemo, useState } from 'react'
import type { ModelSnapshot } from './types'
import type { SharedStyle } from './projectStyles'
import { engineeringApi } from './api'
import { QueryBuilder } from './QueryBuilder'
import { EMPTY_QUERY } from './engineering'

const properties: Record<SharedStyle['target'], [string, string, string, string[]?][]> = {
  node: [['fill', '填充色', '#e6f0ff'], ['stroke', '边框色', '#245996'], ['fontColor', '文字色', '#183857'],
    ['fontSize', '字号', '16'], ['strokeWidth', '边框粗细', '1'], ['fillOpacity', '填充透明度', '1'],
    ['fontWeight', '字重', 'normal', ['normal', 'bold']], ['strokeDash', '边框线型', 'solid', ['solid', 'dashed', 'dotted']], ['textAlign', '文字对齐', 'left', ['left', 'center', 'right']]],
  edge: [['lineColor', '连线色', '#245996'], ['lineWidth', '线宽', '1'], ['labelFontSize', '标签字号', '14'],
    ['fontColor', '标签文字色', '#183857'], ['lineDash', '线型', 'solid', ['solid', 'dashed', 'dotted']]],
  frame: [['frameBorder', '图框边框', '#245996'], ['frameKindColor', '图种文字', '#245996'], ['frameText', '图框文字', '#183857'],
    ['frameFontSize', '图框字号', '14'], ['frameBorderWidth', '图框粗细', '1']],
}
const empty = (): SharedStyle => ({ id: '', name: '', target: 'node', parentId: '', scope: structuredClone(EMPTY_QUERY), style: {}, priority: 0, enabled: true })
export function SharedStylesPanel({ project, model, canManage }: { project: string; model: ModelSnapshot; canManage: boolean }) {
  const api = useMemo(() => engineeringApi(project), [project])
  const [definitions, setDefinitions] = useState<SharedStyle[]>([])
  const [definition, setDefinition] = useState<SharedStyle>(empty)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  useEffect(() => { let active = true
    void api.get<SharedStyle[]>('styles').then(value => { if (active) setDefinitions(value) }).catch(reason => { if (active) setError(String(reason)) })
    return () => { active = false }
  }, [api])
  const run = async (action: () => Promise<void>) => {
    if (busy) return
    setBusy(true); setError(''); setNotice('')
    try { await action(); setDefinitions(await api.get('styles')) } catch (reason) { setError(reason instanceof Error ? reason.message : String(reason)) } finally { setBusy(false) }
  }
  return <div>
    <p>共享样式按优先级从低到高应用。子样式继承父样式，图形上的局部设置最后覆盖。条件修改后画布和表格会重新计算。</p>
    {error && <p role="alert" className="project-error">{error}</p>}{notice && <p role="status">{notice}</p>}
    <div className="project-fields"><label>共享样式<select aria-label="选择共享样式" value={definition.id}
      onChange={event => setDefinition(structuredClone(definitions.find(item => item.id === event.target.value) ?? empty()))}>
      <option value="">新建样式</option>{definitions.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
      <label>名称<input aria-label="共享样式名称" disabled={!canManage} value={definition.name} onChange={event => setDefinition({ ...definition, name: event.target.value })} /></label>
      <label>应用对象<select disabled={!canManage} value={definition.target} onChange={event => setDefinition({ ...definition,
        target: event.target.value as SharedStyle['target'], parentId: '', style: {}, scope: structuredClone(EMPTY_QUERY) })}>
        <option value="node">图形与表格行</option><option value="edge">连线</option><option value="frame">图框</option></select></label>
      <label>继承<select disabled={!canManage} value={definition.parentId} onChange={event => setDefinition({ ...definition, parentId: event.target.value })}>
        <option value="">不继承</option>{definitions.filter(item => item.id !== definition.id && item.target === definition.target).map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
      <label>优先级<input type="number" min={-1000} max={1000} disabled={!canManage} value={definition.priority} onChange={event => setDefinition({ ...definition, priority: Number(event.target.value) })} /></label>
      <label><input type="checkbox" disabled={!canManage} checked={definition.enabled} onChange={event => setDefinition({ ...definition, enabled: event.target.checked })} />启用</label>
    </div>
    <QueryBuilder value={definition.scope} onChange={scope => setDefinition({ ...definition, scope })} elements={model.elements} disabled={!canManage || busy} />
    {definition.target !== 'node' && <p>连线类型填写 dependency、satisfy 等关系代码；图框类型填写 bdd、act 等图代码。连线和图框使用属性条件及包范围。</p>}
    <fieldset disabled={!canManage || busy}><legend>覆盖以下外观；未勾选的属性继续继承</legend>
      {properties[definition.target].map(([key, label, initial, options]) => <label key={key}>
        <input type="checkbox" aria-label={`启用${label}`} checked={key in definition.style} onChange={event => {
          const style = { ...definition.style }; if (event.target.checked) style[key] = initial; else delete style[key]
          setDefinition({ ...definition, style })
        }} />{label}
        {options ? <select aria-label={label} disabled={!(key in definition.style)} value={definition.style[key] ?? initial}
          onChange={event => setDefinition({ ...definition, style: { ...definition.style, [key]: event.target.value } })}>
          {options.map(value => <option key={value}>{value}</option>)}</select>
          : <input aria-label={label} disabled={!(key in definition.style)} type={initial.startsWith('#') ? 'color' : 'number'} value={definition.style[key] ?? initial}
            step={key === 'fillOpacity' ? '.1' : 'any'} onChange={event => setDefinition({ ...definition, style: { ...definition.style, [key]: event.target.value } })} />}
      </label>)}
    </fieldset>
    <div className="project-actions"><button type="button" disabled={!canManage || busy || !definition.name.trim()} onClick={() => void run(async () => {
      setDefinition(await api.send<SharedStyle>('styles', definition, 'PUT')); setNotice('共享样式已保存，画布与表格将更新')
    })}>保存共享样式</button><button type="button" disabled={!canManage || busy || !definition.id} onClick={() => void run(async () => {
      await api.remove('styles/' + definition.id); setDefinition(empty())
    })}>删除共享样式</button></div>
  </div>
}
