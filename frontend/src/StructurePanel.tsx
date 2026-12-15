import { useEffect, useMemo, useState } from 'react'
import { engineeringApi, getProperties } from './api'
import type { ModelElement, ModelSnapshot, PropertyCatalogInfo } from './types'
import type { Difference, ObjectTarget } from './projectWorkflow'
import { requestId } from './projectWorkflow'

export function StructurePanel({ project, model, canEdit, onRefresh, onLocate }: {
  project: string; model: ModelSnapshot; canEdit: boolean; onRefresh: (model?: boolean) => Promise<unknown>; onLocate: (target: ObjectTarget) => void
}) {
  const api = useMemo(() => engineeringApi(project), [project])
  const [catalog, setCatalog] = useState<PropertyCatalogInfo | null>(null)
  const [operation, setOperation] = useState('move')
  const [ids, setIds] = useState<string[]>([])
  const [filter, setFilter] = useState('')
  const [target, setTarget] = useState('')
  const [type, setType] = useState('BLOCK')
  const [name, setName] = useState('')
  const [mode, setMode] = useState('child')
  const [diagram, setDiagram] = useState('')
  const [relation, setRelation] = useState('dependency')
  const [members, setMembers] = useState<{ element: ModelElement; declaredBy: string; inherited: boolean }[] | null>(null)
  const [preview, setPreview] = useState<{ revision: number; path: string; payload: object; changes: Difference[] } | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const elements = model.elements.filter(e => !e.id.startsWith('ext-'))
  const byId = new Map(model.elements.map(e => [e.id, e]))
  const options = Object.entries(catalog?.types ?? {})
  useEffect(() => { let active = true; void getProperties().then(value => { if (active) setCatalog(value) }).catch(reason => { if (active) setError(String(reason)) }); return () => { active = false } }, [])
  const run = async (action: () => Promise<void>) => { setBusy(true); setError(''); try { await action() } catch (reason) { setError(String(reason)) } finally { setBusy(false) } }
  const plan = async (path: string, payload: object) => {
    const result = await api.send<{ revision: number; changes: Difference[] }>(path + '/preview', payload)
    setPreview({ ...result, payload, path })
  }
  return <div>
    <p>转换、替换、移动和提取都会检查所有权、类型、关系和图形。先查看差异，再一次提交；可一步撤销。转换时不适用于新类型的属性会列入删除差异。</p>
    {error && <p role="alert" className="project-error">{error}</p>}
    <label>筛选对象<input aria-label="重构对象筛选" value={filter} onChange={event => setFilter(event.target.value)} /></label>
    <ul className="engineering-results">{[...elements, ...(operation === 'split-flow' ? model.relationships.filter(r => ['controlFlow', 'objectFlow'].includes(r.type)) : [])]
      .filter(e => (e.name ?? e.id).toLowerCase().includes(filter.toLowerCase())).slice(0, 200).map(e => <li key={e.id}><label>
        <input aria-label={`重构选择 ${e.name}`} type="checkbox" checked={ids.includes(e.id)} onChange={event => { setIds(event.target.checked ? [...ids, e.id] : ids.filter(id => id !== e.id)); setMembers(null) }} />{e.name} · {e.type}</label></li>)}</ul>
    <p>已选 {ids.length} 项；列表最多显示 200 项，请用名称筛选。</p>
    <div className="project-actions"><button disabled={ids.length !== 1 || busy} type="button" onClick={() => void run(async () => { setMembers(await api.get('structure/members/' + ids[0])) })}>查看有效成员（含继承）</button></div>
    {members && <table className="project-grid"><thead><tr><th>成员</th><th>声明于</th><th>来源</th></tr></thead><tbody>{members.map(member => <tr key={member.element.id}><td><button type="button" onClick={() => onLocate({ type: 'element', id: member.element.id })}>{member.element.name}</button></td><td>{byId.get(member.declaredBy)?.name}</td><td>{member.inherited ? '继承（修改定义即更新）' : '直接拥有'}</td></tr>)}</tbody></table>}
    <div className="project-fields"><label>重构操作<select aria-label="重构操作" value={operation} onChange={event => { setOperation(event.target.value); setPreview(null); setIds([]) }}>
      {[['move', '移动到容器'], ['convert', '转换元素类型'], ['replace', '用另一元素替换'], ['extract', '提取为新容器'], ['split-flow', '拆分活动流']].map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
      <label>目标容器 / 替换目标<select aria-label="重构目标" value={target} onChange={event => setTarget(event.target.value)}><option value="">选择目标</option>{elements.map(e => <option key={e.id} value={e.id}>{e.name} · {e.type}</option>)}</select></label>
      <label>新类型<select aria-label="新元素类型" value={type} onChange={event => setType(event.target.value)}>{options.map(([key]) => <option key={key} value={key}>{key}</option>)}</select></label>
      <label>新名称<input aria-label="新元素名称" value={name} onChange={event => setName(event.target.value)} /></label></div>
    <button type="button" disabled={!canEdit || busy || !ids.length} onClick={() => void run(() => plan('structure', { revision: model.revision, requestId: requestId(), operation: { operation, ids, targetId: target, type, name, newId: requestId() } }))}>预览重构</button>
    <fieldset disabled={!canEdit || busy}><legend>智能创建 · 选择一个上下文元素</legend>
      <label>方式<select value={mode} onChange={event => setMode(event.target.value)}><option value="child">创建子元素</option><option value="related">创建关联元素并连线</option></select></label>
      <label>放入图<select value={diagram} onChange={event => setDiagram(event.target.value)}><option value="">仅创建模型</option>{model.diagrams.map(d => <option key={d.id} value={d.id}>{d.name}</option>)}</select></label>
      {mode === 'related' && <label>关系类型<select value={relation} onChange={event => setRelation(event.target.value)}>{['dependency', 'association', 'generalization', 'controlFlow', 'objectFlow', 'connector', 'satisfy', 'verify'].map(r => <option key={r}>{r}</option>)}</select></label>}
      <p>使用上方的新类型和新名称。创建会校验上下文的包含规则和图允许的类型。</p>
      <button type="button" disabled={ids.length !== 1 || !name} onClick={() => void run(() => plan('structure/create', { revision: model.revision, requestId: requestId(), id: requestId(), parentId: ids[0], type, name, mode, diagramId: diagram, relationType: relation }))}>预览智能创建</button>
    </fieldset>
    {preview && <section aria-label="结构修改预览"><p>rev {preview.revision} · {preview.changes.length} 项差异</p><table className="project-grid"><thead><tr><th>对象</th><th>字段</th><th>原值</th><th>新值</th></tr></thead><tbody>{preview.changes.slice(0, 200).map((change, i) => <tr key={i}><td>{change.label}</td><td>{change.field}</td><td>{JSON.stringify(change.before)}</td><td>{JSON.stringify(change.after)}</td></tr>)}</tbody></table>
      <button type="button" disabled={!canEdit || busy || preview.revision !== model.revision || !preview.changes.length} onClick={() => void run(async () => { await api.send(preview.path, preview.payload); setPreview(null); await onRefresh(true) })}>提交结构修改</button>
      <button type="button" onClick={() => setPreview(null)}>取消预览</button>{preview.revision !== model.revision && <p role="alert">模型版本已有变化，保留当前输入，请重新预览。</p>}</section>}
  </div>
}
