import { useEffect, useMemo, useState } from 'react'
import { engineeringApi, projectApi } from './api'
import { requestId } from './projectWorkflow'
import type { Difference, LibraryCatalog } from './projectWorkflow'
import type { ModelSnapshot } from './types'
type Module = { id: string; source: string; baseline: string; packageId: string; version: string; elements: number; relationships: number }
type Input = { revision: number; requestId: string; module: string; source: string; baseline: string; packageId: string; operation: string }
type Preview = { revision: number; changes: Difference[]; blocked: string[]; removed: string[]; affected: string[]; input: Input }
type Graph = { nodes: { key: string; label: string; readable: boolean }[]; edges: { from: string; to: string; packageId: string }[]; problems: string[] }
export function SemanticLibraryPanel({ project, model, canEdit, onRefresh }: { project: string; model: ModelSnapshot; canEdit: boolean; onRefresh: (model?: boolean) => Promise<unknown> }) {
  const api = useMemo(() => engineeringApi(project), [project]), base = useMemo(() => projectApi(project), [project])
  const [catalog, setCatalog] = useState<LibraryCatalog | null>(null), [modules, setModules] = useState<Module[]>([])
  const [source, setSource] = useState(''), [baseline, setBaseline] = useState(''), [packageId, setPackage] = useState(''), [module, setModule] = useState('')
  const [packages, setPackages] = useState<{ id: string; name: string }[]>([]), [preview, setPreview] = useState<Preview | null>(null), [graph, setGraph] = useState<Graph | null>(null)
  const [busy, setBusy] = useState(false), [error, setError] = useState('')
  const run = async (action: () => Promise<void>) => { setBusy(true); setError(''); try { await action() } catch (reason) { setError(String(reason)) } finally { setBusy(false) } }
  useEffect(() => { let live = true; void Promise.all([base.libraries(), api.get<Module[]>('modules')]).then(([c, m]) => { if (live) { setCatalog(c); setModules(m) } }).catch(e => { if (live) setError(String(e)) }); return () => { live = false } }, [api, base, model.revision])
  useEffect(() => { let live = true; setPackages([]); if (source && baseline) void base.libraryPackages(source, baseline).then(value => { if (live) setPackages(value) }).catch(e => { if (live) setError(String(e)) }); return () => { live = false } }, [base, source, baseline])
  const plan = async (operation: string, target?: Module) => {
    const input: Input = { revision: model.revision, requestId: requestId(), module: target?.id ?? (module || requestId()), source: target?.source ?? source, baseline: target?.baseline ?? baseline, packageId: target?.packageId ?? packageId, operation }
    const result = await api.send<Omit<Preview, 'input'>>('modules/preview', input); setPreview({ ...result, input })
  }
  return <section aria-label="共享语义与依赖"><h3>固定版本语义引用与 Profile</h3>
    <p>挂载后可将共享分类器用作本地属性、端口和实例的类型，也可把共享元素加入本地图。库内语义只读，图形位置和局部样式独立保存。源项目的新版本不会自动改变本项目。</p>
    {error && <p className="project-error" role="alert">{error}</p>}
    <fieldset disabled={!canEdit || busy}><legend>{module ? '升级或回退固定版本' : '挂载共享包 / Profile'}</legend><div className="project-fields">
      <label>源项目<select aria-label="共享语义源项目" disabled={!!module} value={source} onChange={e => { setSource(e.target.value); setBaseline(''); setPackage(''); setPreview(null) }}><option value="">选择项目</option>{catalog?.sources.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
      <label>固定基线<select aria-label="共享语义基线" value={baseline} onChange={e => { setBaseline(e.target.value); if (!module) setPackage(''); setPreview(null) }}><option value="">选择版本</option>{catalog?.sources.find(s => s.id === source)?.versions.map(v => <option key={v.id} value={v.id}>{v.name} · rev {v.revision}</option>)}</select></label>
      <label>包 / Profile<select aria-label="共享语义包" disabled={!!module} value={packageId} onChange={e => { setPackage(e.target.value); setPreview(null) }}><option value="">选择包</option>{packages.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label></div>
      <button type="button" disabled={!source || !baseline || !packageId} onClick={() => void run(() => plan('mount'))}>预览共享版本</button>
      {module && <button type="button" onClick={() => { setModule(''); setSource(''); setBaseline(''); setPackage(''); setPreview(null) }}>取消版本切换</button>}</fieldset>
    <table className="project-grid" aria-label="固定共享模块"><thead><tr><th>固定版本</th><th>语义闭包</th><th>操作</th></tr></thead><tbody>{modules.map(m => <tr key={m.id}><td>{m.version}<small> · {m.source} / {m.packageId}</small></td><td>{m.elements} 元素 · {m.relationships} 关系</td><td>
      <button type="button" disabled={!canEdit || busy} onClick={() => { setModule(m.id); setSource(m.source); setBaseline(m.baseline); setPackage(m.packageId); setPreview(null) }}>升级 / 回退版本</button>
      <button type="button" disabled={!canEdit || busy} onClick={() => void run(() => plan('detach', m))}>预览移除模块</button></td></tr>)}</tbody></table>
    {preview && <section aria-label="共享版本预览"><p>rev {preview.revision} · {preview.changes.length} 项差异 · {preview.affected.length} 个本地使用位置</p>
      {!!preview.blocked.length && <div role="alert"><strong>存在未解决的引用或语义问题，不能提交：</strong><ul>{preview.blocked.slice(0, 100).map((s, i) => <li key={i}>{s}</li>)}</ul></div>}
      <ul>{preview.affected.slice(0, 100).map((s, i) => <li key={i}>{s}</li>)}</ul>
      <table className="project-grid"><thead><tr><th>对象</th><th>字段</th><th>原值</th><th>新值</th></tr></thead><tbody>{preview.changes.slice(0, 200).map((d, i) => <tr key={i}><td>{d.label}</td><td>{d.field}</td><td>{JSON.stringify(d.before)}</td><td>{JSON.stringify(d.after)}</td></tr>)}</tbody></table>
      <p>本地构造型应用和标记值原样保留；删除已使用的类型、构造型或特征会阻止切换。版本回退请重新选择旧基线并预览。</p>
      <button type="button" disabled={busy || !canEdit || !!preview.blocked.length || preview.revision !== model.revision || !preview.changes.length} onClick={() => void run(async () => { await api.send('modules', preview.input); setPreview(null); setModule(''); await onRefresh(true) })}>提交共享版本</button>
      {preview.revision !== model.revision && <p role="alert">模型已有变化，请重新预览。</p>}</section>}
    <button type="button" disabled={busy} onClick={() => void run(async () => setGraph(await api.get('modules/dependencies')))}>检查依赖闭包</button>
    {graph && <section aria-label="共享依赖图"><p>{graph.nodes.length} 个固定版本 · {graph.edges.length} 条依赖</p><ul>{graph.problems.map((p, i) => <li role="alert" key={i}>{p}</li>)}</ul>
      <table className="project-grid"><thead><tr><th>使用方</th><th>固定依赖</th><th>包 / Profile</th></tr></thead><tbody>{graph.edges.map((edge, i) => <tr key={i}><td>{graph.nodes.find(n => n.key === edge.from)?.label}</td><td>{graph.nodes.find(n => n.key === edge.to)?.label} · {edge.to}</td><td>{edge.packageId}</td></tr>)}</tbody></table></section>}
  </section>
}
