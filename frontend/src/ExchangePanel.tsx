import { useMemo, useState } from 'react'
import { engineeringApi } from './api'
import { downloadDelivery } from './diagramDelivery'
import ReqIfPanel from './ReqIfPanel'
import { requestId } from './projectWorkflow'
import type { ModelSnapshot } from './types'

type SourceFile = { name: string; content: string }
type Ledger = { format: string; sources: { name: string; exporter: string; version: string; sha256: string }[]; items: { status: string; source: string; id: string; feature: string; detail: string }[] }
type Input = { revision: number; requestId: string; source: { main: string; files: SourceFile[]; aliases: Record<string, string> }; sidecar: string; editableSubset: boolean; acknowledge: boolean }
type Preview = { revision: number; archiveId: string; audit: Ledger; summary: Record<string, number>; blocked: string[]; elements: number; relationships: number; diagrams: number }
type Output = { revision: number; semantic: string; sidecar: string; audit: Ledger; summary: Record<string, number> }
const json = (value: unknown, name: string) => downloadDelivery(new Blob([JSON.stringify(value, null, 2)], { type: 'application/json' }), name)
function Fidelity({ audit, summary }: { audit: Ledger; summary: Record<string, number> }) {
  const [filter, setFilter] = useState('differences'), [limit, setLimit] = useState(100)
  const rows = audit.items.filter(i => filter === 'all' || filter === 'differences' && i.status !== 'preserved' || i.status === filter)
  return <section><h3>转换差异报告</h3><p>{Object.entries(summary).map(([key, count]) => `${({ preserved: '保留', degraded: '转换/降级', unsupported: '未转换' } as Record<string, string>)[key] ?? key} ${count}`).join(' · ')}</p>
    {audit.sources.map(s => <p key={s.name}><strong>{s.name}</strong> · {s.exporter} {s.version} <small>SHA256 {s.sha256}</small></p>)}
    <label>显示<select value={filter} onChange={e => { setFilter(e.target.value); setLimit(100) }}><option value="differences">转换及未转换项</option><option value="preserved">保留项</option><option value="all">全部</option></select></label>
    <button onClick={() => json({ audit, summary }, 'exchange-audit.json')}>下载完整报告</button>
    <div className="exchange-ledger"><table><thead><tr><th>状态</th><th>对象 / 特征</th><th>处理说明</th></tr></thead><tbody>{rows.slice(0, limit).map((row, i) => <tr key={i}><td>{row.status}</td><td>{row.id}<br />{row.feature}</td><td>{row.detail}</td></tr>)}</tbody></table></div>
    {rows.length > limit && <button onClick={() => setLimit(v => v + 200)}>继续显示（共 {rows.length} 项）</button>}</section>
}
export default function ExchangePanel({ project, model, canImport, canExport, canEdit, onChanged, onClose }: { project: string; model: ModelSnapshot; canImport: boolean; canExport: boolean; canEdit: boolean; onChanged: () => Promise<void>; onClose: () => void }) {
  const api = useMemo(() => engineeringApi(project), [project]), [files, setFiles] = useState<SourceFile[]>([]), [main, setMain] = useState(''), [sidecar, setSidecar] = useState(''), [subset, setSubset] = useState(false), [aliases, setAliases] = useState('')
  const [preview, setPreview] = useState<Preview | null>(null), [prepared, setPrepared] = useState<Input | null>(null), [acknowledge, setAcknowledge] = useState(false), [output, setOutput] = useState<Output | null>(null), [busy, setBusy] = useState(false), [error, setError] = useState(''), [note, setNote] = useState('')
  const [sources, setSources] = useState<{ id: string; at: string; actor: string; sources: Ledger['sources'] }[]>([])
  const reset = () => { setPreview(null); setPrepared(null); setAcknowledge(false) }
  const run = async (action: () => Promise<void>) => { setBusy(true); setError(''); setNote(''); try { await action() } catch (e) { setError(String(e)) } finally { setBusy(false) } }
  const readFiles = async (list: FileList | null) => {
    reset(); if (!list?.length) return
    if (list.length > 32 || [...list].reduce((n, f) => n + f.size, 0) > 16_000_000) throw new Error('最多32个文件，总量16MB')
    const values = await Promise.all([...list].map(async f => ({ name: f.name, content: await f.text() }))); setFiles(values); setMain(values[0].name)
  }
  const prepare = async () => {
    const mapping: Record<string, string> = {}; for (const line of aliases.split('\n').filter(v => v.trim())) { const at = line.lastIndexOf('='); if (at <= 0) throw new Error('依赖别名请按 URI=文件名 逐行填写'); mapping[line.slice(0, at).trim()] = line.slice(at + 1).trim() }
    const body: Input = { revision: model.revision, requestId: requestId(), source: { main, files, aliases: mapping }, sidecar, editableSubset: subset, acknowledge: false }
    const result = await api.send<Preview>('exchange/xmi/preview', body); setPrepared(body); setPreview(result); setAcknowledge(false)
  }
  return <div className="modal-overlay"><div className="modal engineering-workbench exchange-panel" role="dialog" aria-modal="true" aria-label="标准交换与转换报告">
    <div className="exchange-heading"><h2>标准交换与同步</h2><button onClick={onClose} disabled={busy}>关闭</button></div>
    <details><summary>ReqIF / ReqIFz 需求交换与增量同步</summary><ReqIfPanel project={project} model={model} canImport={canImport} canExport={canExport} canEdit={canEdit} onChanged={onChanged} /></details>
    <h3>XMI / Profile</h3><p>导入将替换当前工程的模型、关系及图形，保留系统扩展包，可一步撤销。厂商私有布局与未支持语义会在报告中逐项说明。</p>
    {error && <p role="alert">{error}</p>}{note && <p role="status">{note}</p>}
    <fieldset disabled={busy || !canImport}><legend>导入与预览</legend>
      <label>主文件及依赖<input aria-label="XMI交换文件" type="file" multiple accept=".xmi,.uml,.xml,.mdxml" onChange={e => void run(() => readFiles(e.target.files))} /></label>
      {files.length > 0 && <label>主文件<select aria-label="XMI主文件" value={main} onChange={e => { setMain(e.target.value); reset() }}>{files.map(f => <option key={f.name}>{f.name}</option>)}</select></label>}
      <label>布局侧车<input type="file" accept=".json" onChange={e => { const file = e.target.files?.[0]; reset(); if (file) void run(async () => { if (file.size > 8_000_000) throw new Error('侧车超过8MB'); setSidecar(await file.text()) }) }} /></label>
      <details><summary>跨文件 URI 别名</summary><textarea aria-label="XMI依赖别名" placeholder="pathmap://LIBRARY/types.uml=types.uml" value={aliases} onChange={e => { setAliases(e.target.value); reset() }} /></details>
      <label><input type="checkbox" checked={subset} onChange={e => { setSubset(e.target.checked); reset() }} />转换为可编辑子集（命名及不支持的引用均列入报告，保留原件）</label>
      <button disabled={!files.length} onClick={() => void run(prepare)}>预览XMI导入</button>
    </fieldset>
    {preview && <><p>{preview.elements} 个元素 · {preview.relationships} 条关系 · {preview.diagrams} 张图 · 目标 rev {prepared?.revision}</p><Fidelity audit={preview.audit} summary={preview.summary} />
      {preview.blocked.length > 0 && <section role="alert"><h3>阻断问题</h3><ul>{preview.blocked.slice(0, 100).map((value, i) => <li key={i}>{value}</li>)}</ul></section>}
      <label><input type="checkbox" checked={acknowledge} onChange={e => setAcknowledge(e.target.checked)} />我已检查转换差异，确认替换当前工程</label>
      <button className="primary" disabled={busy || !canImport || !acknowledge || !!preview.blocked.length} onClick={() => void run(async () => { await api.send('exchange/xmi', { ...prepared, acknowledge }); await onChanged(); setNote('已导入，可撤销；原始交换包已保存。'); reset() })}>确认导入XMI</button></>}
    <fieldset disabled={busy || !canExport}><legend>导出当前工程</legend><button onClick={() => void run(async () => setOutput(await api.get<Output>('exchange/xmi')))}>生成标准XMI与报告</button>
      {output && <><p>导出 rev {output.revision}</p><button onClick={() => downloadDelivery(new Blob([output.semantic], { type: 'application/xml' }), 'model.xmi')}>下载 model.xmi</button><button onClick={() => downloadDelivery(new Blob([output.sidecar], { type: 'application/json' }), 'model.di.json')}>下载布局侧车</button><Fidelity audit={output.audit} summary={output.summary} /></>}
    </fieldset>
    <details><summary>已保存的原始交换包</summary><button disabled={busy} onClick={() => void run(async () => setSources(await api.get('exchange/sources')))}>读取原件记录</button>{sources.map(s => <p key={s.id}>{s.at} · {s.actor} · {s.sources.map(f => f.name).join('、')} <button disabled={busy || !canExport} onClick={() => void run(async () => json(await api.get('exchange/sources/' + s.id), 'original-' + s.id.slice(0, 12) + '.json'))}>下载原件与报告</button></p>)}</details>
  </div></div>
}
