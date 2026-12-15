import { useEffect, useMemo, useState } from 'react'
import { engineeringApi, getProperties } from './api'
import type { AuthoringCatalog, DefaultPolicy, NumberingScheme } from './authoring'
import { DEFAULT_AUTHORING } from './authoring'
import { EMPTY_QUERY } from './engineering'
import { QueryBuilder } from './QueryBuilder'
import { typedCell } from './modelSheet'
import { requestId } from './projectWorkflow'
import type { Difference } from './projectWorkflow'
import type { ModelSnapshot, PropertyCatalogInfo } from './types'
import { TemplatesPanel } from './TemplatesPanel'
const numbering = (): NumberingScheme => ({ id: '', name: '', scope: structuredClone(EMPTY_QUERY), property: 'tag:code', prefix: 'M-', start: 1, padding: 3, automatic: false })
const defaults = (): DefaultPolicy => ({ id: '', name: '', scope: structuredClone(EMPTY_QUERY), properties: {}, tags: {} })
export function AuthoringPanel({ project, model, canManage, canEdit, onRefresh }: { project: string; model: ModelSnapshot; canManage: boolean; canEdit: boolean; onRefresh: (model?: boolean) => Promise<unknown> }) {
  const api = useMemo(() => engineeringApi(project), [project])
  const [catalog, setCatalog] = useState<AuthoringCatalog>({ options: DEFAULT_AUTHORING, numbering: [], defaults: [] })
  const [properties, setProperties] = useState<PropertyCatalogInfo | null>(null)
  const [scheme, setScheme] = useState<NumberingScheme>(numbering)
  const [policy, setPolicy] = useState<DefaultPolicy>(defaults)
  const [values, setValues] = useState<{ key: string; value: string }[]>([])
  const [tags, setTags] = useState<{ key: string; value: string }[]>([])
  const [overwrite, setOverwrite] = useState(false)
  const [preview, setPreview] = useState<{ revision: number; requestId: string; schemeId: string; overwrite: boolean; changes: Difference[] } | null>(null)
  const [working, setBusy] = useState(false), [error, setError] = useState(''), [notice, setNotice] = useState(''), [loaded, setLoaded] = useState(false)
  const busy = working || !loaded
  useEffect(() => { let active = true; void Promise.all([api.get<AuthoringCatalog>('authoring'), getProperties()]).then(([config, props]) => { if (active) { setCatalog(config); setProperties(props); setLoaded(true) } }).catch(reason => { if (active) setError(String(reason)) }); return () => { active = false } }, [api])
  const run = async (action: () => Promise<void>) => { setBusy(true); setError(''); setNotice(''); try { await action(); setCatalog(await api.get('authoring')) } catch (reason) { setError(String(reason)) } finally { setBusy(false) } }
  const candidates = [...new Map(Object.entries(properties?.types ?? {}).filter(([key]) => policy.scope.types?.some(type => type.replace(/_/g, '').toLowerCase() === key.replace(/_/g, '').toLowerCase())).flatMap(([, entry]) => entry.properties)
    .filter(p => p.editable && !['id', 'name', 'ownerId', 'type', 'stereotypes', 'xmiId'].includes(p.key)).map(p => [p.key, p])).values()]
  return <div>
    {error && <p role="alert" className="project-error">{error}</p>}{notice && <p role="status">{notice}</p>}
    <fieldset disabled={!canManage || busy}><legend>项目画布选项</legend>
      {(['gridVisible', 'snapToGrid', 'showGuides'] as const).map((key, index) => <label key={key}><input aria-label={['显示网格', '网格吸附', '对齐参考线'][index]} type="checkbox" checked={catalog.options[key]} onChange={event => setCatalog({ ...catalog, options: { ...catalog.options, [key]: event.target.checked } })} />{['显示网格', '网格吸附', '对齐参考线'][index]}</label>)}
      {(['gridSize', 'nudge', 'nudgeFast'] as const).map((key, index) => <label key={key}>{['网格间距', '方向键步长', 'Shift方向键步长'][index]}<input aria-label={key} type="number" value={catalog.options[key]} onChange={event => setCatalog({ ...catalog, options: { ...catalog.options, [key]: Number(event.target.value) } })} /></label>)}
      <button type="button" onClick={() => void run(async () => { await api.send('authoring/options', catalog.options, 'PUT'); await onRefresh(); setNotice('项目画布选项已更新') })}>保存画布选项</button>
    </fieldset>
    <fieldset><legend>编号方案</legend>
      <label>方案<select aria-label="编号方案" value={scheme.id} onChange={event => setScheme(structuredClone(catalog.numbering.find(s => s.id === event.target.value) ?? numbering()))}><option value="">新建方案</option>{catalog.numbering.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
      <label>方案名称<input aria-label="编号方案名称" disabled={!canManage} value={scheme.name} onChange={event => setScheme({ ...scheme, name: event.target.value })} /></label>
      <QueryBuilder value={scheme.scope} elements={model.elements} disabled={!canManage || busy} onChange={scope => setScheme({ ...scheme, scope })} />
      <label>编号字段<select disabled={!canManage} value={scheme.property.startsWith('tag:') ? 'tag' : scheme.property} onChange={event => setScheme({ ...scheme, property: event.target.value === 'tag' ? 'tag:code' : event.target.value })}><option value="tag">业务标签</option><option value="id">需求 ID</option><option value="name">名称（仅批量重编号）</option></select></label>
      {scheme.property.startsWith('tag:') && <label>标签键<input disabled={!canManage} value={scheme.property.substring(4)} onChange={event => setScheme({ ...scheme, property: 'tag:' + event.target.value })} /></label>}
      <label>前缀<input aria-label="编号前缀" disabled={!canManage} value={scheme.prefix} onChange={event => setScheme({ ...scheme, prefix: event.target.value })} /></label>
      <label>起始值<input type="number" disabled={!canManage} value={scheme.start} onChange={event => setScheme({ ...scheme, start: Number(event.target.value) })} /></label>
      <label>数字位数<input type="number" disabled={!canManage} value={scheme.padding} onChange={event => setScheme({ ...scheme, padding: Number(event.target.value) })} /></label>
      <label><input aria-label="创建时自动编号" type="checkbox" disabled={!canManage} checked={scheme.automatic} onChange={event => setScheme({ ...scheme, automatic: event.target.checked })} />创建时自动编号</label>
      <p>自动编号和创建在同一事务中执行。已有编号保留；重复业务编号会拒绝提交。</p>
      <button type="button" disabled={!canManage || busy || !scheme.name} onClick={() => void run(async () => { setScheme(await api.send('authoring/numbering', scheme, 'PUT')) })}>保存编号方案</button>
      <button type="button" disabled={!canManage || busy || !scheme.id} onClick={() => void run(async () => { await api.remove('authoring/numbering/' + scheme.id); setScheme(numbering()) })}>删除编号方案</button>
      <label><input type="checkbox" checked={overwrite} onChange={event => setOverwrite(event.target.checked)} />包含已有业务编号</label>
      <button type="button" disabled={!canEdit || busy || !scheme.id} onClick={() => void run(async () => { const payload = { revision: model.revision, requestId: requestId(), schemeId: scheme.id, overwrite }; const result = await api.send<{ changes: Difference[] }>('authoring/renumber/preview', payload); setPreview({ ...payload, changes: result.changes }) })}>预览批量编号</button>
    </fieldset>
    <fieldset><legend>创建默认值</legend>
      <label>默认值策略<select value={policy.id} onChange={event => { const selected = structuredClone(catalog.defaults.find(p => p.id === event.target.value) ?? defaults()); setPolicy(selected); setValues(Object.entries(selected.properties).map(([key, value]) => ({ key, value: typeof value === 'object' ? JSON.stringify(value) : String(value) }))); setTags(Object.entries(selected.tags).map(([key, value]) => ({ key, value }))) }}><option value="">新建策略</option>{catalog.defaults.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
      <label>策略名称<input disabled={!canManage} value={policy.name} onChange={event => setPolicy({ ...policy, name: event.target.value })} /></label>
      <QueryBuilder value={policy.scope} elements={model.elements} disabled={!canManage || busy} onChange={scope => { setPolicy({ ...policy, scope }); setValues([]) }} />
      <p>先选择元素类型，再选择属性。显式填写的值优先于默认值。</p>
      {values.map((row, index) => <div key={index}><select aria-label={`默认属性 ${index + 1}`} disabled={!canManage} value={row.key} onChange={event => setValues(values.map((v, i) => i === index ? { ...v, key: event.target.value } : v))}>{candidates.map(p => <option key={p.key} value={p.key}>{p.label}</option>)}</select>
        <input aria-label={`默认属性值 ${index + 1}`} disabled={!canManage} value={row.value} onChange={event => setValues(values.map((v, i) => i === index ? { ...v, value: event.target.value } : v))} /><button type="button" onClick={() => setValues(values.filter((_, i) => i !== index))}>移除</button></div>)}
      <button type="button" disabled={!canManage || !candidates.length} onClick={() => setValues([...values, { key: candidates[0].key, value: '' }])}>添加默认属性</button>
      {tags.map((row, index) => <div key={index}><label>标签<input disabled={!canManage} value={row.key} onChange={event => setTags(tags.map((v, i) => i === index ? { ...v, key: event.target.value } : v))} /></label><label>默认值<input disabled={!canManage} value={row.value} onChange={event => setTags(tags.map((v, i) => i === index ? { ...v, value: event.target.value } : v))} /></label><button type="button" onClick={() => setTags(tags.filter((_, i) => i !== index))}>移除</button></div>)}
      <button type="button" disabled={!canManage} onClick={() => setTags([...tags, { key: '', value: '' }])}>添加默认标签</button>
      <button type="button" disabled={!canManage || busy || !policy.name} onClick={() => void run(async () => { const props = Object.fromEntries(values.map(v => [v.key, typedCell(v.value, candidates.find(p => p.key === v.key))]).filter(([, value]) => value !== null)); setPolicy(await api.send('authoring/defaults', { ...policy, properties: props, tags: Object.fromEntries(tags.filter(t => t.key).map(t => [t.key, t.value])) }, 'PUT')) })}>保存默认值策略</button>
      <button type="button" disabled={!canManage || busy || !policy.id} onClick={() => void run(async () => { await api.remove('authoring/defaults/' + policy.id); setPolicy(defaults()); setValues([]); setTags([]) })}>删除默认值策略</button>
    </fieldset>
    {preview && <section aria-label="编号差异预览"><p>rev {preview.revision} · {preview.changes.length} 项差异，可一步撤销。</p><table className="project-grid"><thead><tr><th>对象</th><th>原值</th><th>新值</th></tr></thead><tbody>{preview.changes.slice(0, 200).map((c, i) => <tr key={i}><td>{c.label}</td><td>{JSON.stringify(c.before)}</td><td>{JSON.stringify(c.after)}</td></tr>)}</tbody></table><button type="button" disabled={!canEdit || busy || preview.revision !== model.revision || !preview.changes.length} onClick={() => void run(async () => { await api.send('authoring/renumber', preview); setPreview(null); await onRefresh(true) })}>提交批量编号</button><button type="button" onClick={() => setPreview(null)}>取消预览</button></section>}
    <TemplatesPanel project={project} revision={model.revision} canManage={canManage} />
  </div>
}
