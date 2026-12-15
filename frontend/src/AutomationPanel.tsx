import { useEffect, useMemo, useState } from 'react'
import { engineeringApi, publicModelApi } from './api'
import { QueryBuilder } from './QueryBuilder'
import { EMPTY_QUERY } from './engineering'
import { DraftRecoveryPanel } from './DraftRecoveryPanel'
import type { QuerySpec } from './engineering'
import type { ModelSnapshot } from './types'
import { requestId } from './projectWorkflow'
import type { Difference } from './projectWorkflow'
interface Macro { id: string; name: string; scope: QuerySpec; steps: { action: string; key: string; value: unknown }[]; version: number }
interface Account { id: string; name: string; username: string; permissions: string[]; expires: string }
const newMacro = (): Macro => ({ id: '', name: '', scope: structuredClone(EMPTY_QUERY), steps: [{ action: 'tag', key: 'team', value: '' }], version: 0 })
export function AutomationPanel({ project, model, user, canEdit, canManage, onRefresh }: { project: string; model: ModelSnapshot; user: string; canEdit: boolean; canManage: boolean; onRefresh: (model?: boolean) => Promise<unknown> }) {
  const api = useMemo(() => engineeringApi(project), [project])
  const [macros, setMacros] = useState<Macro[]>([]), [macro, setMacro] = useState<Macro>(newMacro), [accounts, setAccounts] = useState<Account[]>([])
  const [name, setName] = useState(''), [permissions, setPermissions] = useState(['model.view']), [days, setDays] = useState(30), [secret, setSecret] = useState(''), [reason, setReason] = useState('')
  const [preview, setPreview] = useState<{ revision: number; requestId: string; version: number; changes: Difference[] } | null>(null)
  const [busy, setBusy] = useState(false), [error, setError] = useState('')
  useEffect(() => { let active = true; void api.get<Macro[]>('macros').then(value => { if (active) setMacros(value) }).catch(reason => { if (active) setError(String(reason)) }); if (canManage) void api.get<Account[]>('service-accounts').then(value => { if (active) setAccounts(value) }).catch(reason => { if (active) setError(String(reason)) }); return () => { active = false } }, [api, canManage])
  const run = async (action: () => Promise<void>) => { setBusy(true); setError(''); try { await action() } catch (reason) { setError(String(reason)) } finally { setBusy(false) } }
  return <div>
    {error && <p role="alert" className="project-error">{error}</p>}
    <DraftRecoveryPanel project={project} user={user} revision={model.revision} canEdit={canEdit} onRefresh={onRefresh} />
    <fieldset><legend>公共 API 与 SDK</legend><p>v1 提供模型、统一查询、事务预览/提交、提交回执和变更事件。所有修改使用项目权限、版本校验和撤销历史。</p>
      <button type="button" onClick={() => void run(async () => { const value = await publicModelApi(project).specification(); const url = URL.createObjectURL(new Blob([JSON.stringify(value, null, 2)], { type: 'application/json' })); const a = document.createElement('a'); a.href = url; a.download = 'scofen-openapi-v1.json'; a.click(); URL.revokeObjectURL(url) })}>下载 API 定义</button>
      <a href={import.meta.env.BASE_URL + 'sdk/modeler-client.mjs'} download>下载 JavaScript SDK</a>
    </fieldset>
    <fieldset><legend>受限模型转换</legend><p>按统一查询选中对象，再逐步设置元属性或标签。可使用 {'{{name}}'}、{'{{id}}'}、{'{{index}}'} 和 {'{{tag:键}}'} 变量。转换最多包含20000个修改。</p>
      <label>保存的转换<select aria-label="选择模型转换" value={macro.id} onChange={event => { setMacro(structuredClone(macros.find(m => m.id === event.target.value) ?? newMacro())); setPreview(null) }}><option value="">新建转换</option>{macros.map(m => <option key={m.id} value={m.id}>{m.name} v{m.version}</option>)}</select></label>
      <label>转换名称<input aria-label="模型转换名称" disabled={!canManage} value={macro.name} onChange={event => setMacro({ ...macro, name: event.target.value })} /></label>
      <QueryBuilder value={macro.scope} elements={model.elements} disabled={!canManage || busy} onChange={scope => { setMacro({ ...macro, scope }); setPreview(null) }} />
      {macro.steps.map((step, index) => <div key={index}><label>步骤 {index + 1}<select disabled={!canManage} value={step.action} onChange={event => setMacro({ ...macro, steps: macro.steps.map((s, i) => i === index ? { ...s, action: event.target.value } : s) })}><option value="tag">设置标签</option><option value="set">设置元属性</option></select></label>
        <label>属性 / 标签键<input aria-label={`转换属性 ${index + 1}`} disabled={!canManage} value={step.key} onChange={event => setMacro({ ...macro, steps: macro.steps.map((s, i) => i === index ? { ...s, key: event.target.value } : s) })} /></label>
        <label>值<input aria-label={`转换值 ${index + 1}`} disabled={!canManage} value={typeof step.value === 'object' ? JSON.stringify(step.value) : String(step.value ?? '')} onChange={event => setMacro({ ...macro, steps: macro.steps.map((s, i) => i === index ? { ...s, value: event.target.value } : s) })} /></label><button type="button" disabled={!canManage || macro.steps.length <= 1} onClick={() => setMacro({ ...macro, steps: macro.steps.filter((_, i) => i !== index) })}>移除此步骤</button></div>)}
      <button type="button" disabled={!canManage || macro.steps.length >= 25} onClick={() => setMacro({ ...macro, steps: [...macro.steps, { action: 'tag', key: '', value: '' }] })}>添加转换步骤</button>
      <button type="button" disabled={!canManage || busy || !macro.name} onClick={() => void run(async () => { setMacro(await api.send('macros', macro, 'PUT')); setMacros(await api.get('macros')); setPreview(null) })}>保存模型转换</button>
      <button type="button" disabled={!canManage || busy || !macro.id} onClick={() => void run(async () => { await api.remove('macros/' + macro.id); setMacros(await api.get('macros')); setMacro(newMacro()); setPreview(null) })}>删除模型转换</button>
      <label>变更原因<input aria-label="转换变更原因" value={reason} onChange={event => setReason(event.target.value)} /></label>
      <button type="button" disabled={!canEdit || busy || !macro.id} onClick={() => void run(async () => { const payload = { revision: model.revision, requestId: requestId(), version: macro.version }; const result = await api.send<{ changes: Difference[] }>('macros/' + macro.id + '/preview', payload); setPreview({ ...payload, changes: result.changes }) })}>预览模型转换</button>
      {preview && <section aria-label="模型转换预览"><p>rev {preview.revision} · {preview.changes.length} 项差异</p><table className="project-grid"><thead><tr><th>对象</th><th>字段</th><th>原值</th><th>新值</th></tr></thead><tbody>{preview.changes.slice(0, 200).map((c, i) => <tr key={i}><td>{c.label}</td><td>{c.field}</td><td>{JSON.stringify(c.before)}</td><td>{JSON.stringify(c.after)}</td></tr>)}</tbody></table>
        <button type="button" disabled={!canEdit || busy || preview.revision !== model.revision || preview.version !== macro.version || !preview.changes.length} onClick={() => void run(async () => { await api.send('macros/' + macro.id + '/execute', { ...preview, reason }); setPreview(null); await onRefresh(true) })}>提交模型转换</button><button type="button" onClick={() => setPreview(null)}>取消预览</button></section>}
    </fieldset>
    {canManage && <fieldset><legend>项目服务账号</legend><p>凭据仅能访问当前项目，可随时撤销。账号不能管理成员、创建凭据或审签评审。新凭据仅显示一次。</p>
      <label>服务账号名称<input aria-label="服务账号名称" value={name} onChange={event => setName(event.target.value)} /></label><label>有效天数<input type="number" min={1} max={365} value={days} onChange={event => setDays(Number(event.target.value))} /></label>
      {['model.view', 'model.edit', 'model.export', 'model.delete'].map((p, i) => <label key={p}><input type="checkbox" disabled={p === 'model.view'} checked={permissions.includes(p)} onChange={event => setPermissions(event.target.checked ? [...permissions, p] : permissions.filter(v => v !== p))} />{['查看', '编辑', '导出', '删除'][i]}</label>)}
      <button type="button" disabled={busy || !name.trim()} onClick={() => void run(async () => { setSecret(''); const issued = await api.send<{ token: string }>('service-accounts', { name, permissions, days }); setSecret(issued.token); setAccounts(await api.get('service-accounts')) })}>创建服务凭据</button>
      {secret && <div><label>新凭据<input aria-label="新服务凭据" type="password" readOnly value={secret} /></label><button type="button" onClick={() => void run(async () => { if (navigator.clipboard) await navigator.clipboard.writeText(secret); else { const field = document.createElement("textarea"); field.value = secret; document.body.append(field); field.select(); const copied = document.execCommand("copy"); field.remove(); if (!copied) throw Error("请选中新凭据并使用系统复制快捷键") } })}>复制新凭据</button><button type="button" onClick={() => setSecret('')}>关闭凭据显示</button></div>}
      <table className="project-grid"><thead><tr><th>账号</th><th>权限</th><th>到期</th><th>处理</th></tr></thead><tbody>{accounts.map(a => <tr key={a.id}><td>{a.name}</td><td>{a.permissions.join('、')}</td><td>{new Date(a.expires).toLocaleString()}</td><td><button type="button" disabled={busy} onClick={() => void run(async () => { await api.remove('service-accounts/' + a.id); setAccounts(await api.get('service-accounts')) })}>撤销凭据</button></td></tr>)}</tbody></table>
    </fieldset>}
  </div>
}
