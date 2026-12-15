import { useEffect, useMemo, useState } from 'react'
import { engineeringApi } from './api'
interface Template { id: string; name: string; version: number; sourceRevision: number; sourceProject: string; at: string; elements: number; diagrams: number }
export function TemplatesPanel({ project, revision, canManage }: { project: string; revision: number; canManage: boolean }) {
  const api = useMemo(() => engineeringApi(project), [project])
  const [templates, setTemplates] = useState<Template[]>([]), [origin, setOrigin] = useState<Record<string, unknown>>({})
  const [name, setName] = useState(''), [projectName, setProjectName] = useState(''), [selected, setSelected] = useState('')
  const [busy, setBusy] = useState(false), [error, setError] = useState('')
  useEffect(() => { let active = true; void Promise.all([api.get<Template[]>('templates'), api.get<Record<string, unknown>>('templates/origin')]).then(([list, source]) => { if (active) { setTemplates(list); setOrigin(source) } }).catch(reason => { if (active) setError(String(reason)) }); return () => { active = false } }, [api])
  const run = async (action: () => Promise<void>) => { setBusy(true); setError(''); try { await action() } catch (reason) { setError(String(reason)) } finally { setBusy(false) } }
  return <fieldset><legend>项目模板与来源</legend>
    <p>模板版本冻结目录、图表、视图、查询、规则、样式、编号、默认值和库版本。新项目拥有独立的模型和配置。</p>
    {Object.keys(origin).length > 0 && <p>来源：{String(origin.name)} v{String(origin.version)} · {String(origin.sourceProject)} rev {String(origin.sourceRevision)}</p>}
    {error && <p role="alert" className="project-error">{error}</p>}
    <label>模板名称<input aria-label="项目模板名称" value={name} onChange={event => setName(event.target.value)} /></label>
    <button type="button" disabled={!canManage || busy || !name.trim()} onClick={() => void run(async () => { const saved = await api.send<Template>('templates', { name, revision }); setTemplates(await api.get('templates')); setSelected(saved.id) })}>保存模板新版本</button>
    <label>模板版本<select aria-label="项目模板版本" value={selected} onChange={event => setSelected(event.target.value)}><option value="">选择模板</option>{templates.map(t => <option key={t.id} value={t.id}>{t.name} v{t.version} · rev {t.sourceRevision} · {t.elements} 元素 / {t.diagrams} 图</option>)}</select></label>
    <button type="button" disabled={busy || !selected} onClick={() => void run(async () => { const value = await api.get('templates/' + selected); const url = URL.createObjectURL(new Blob([JSON.stringify(value, null, 2)], { type: 'application/json' })); const a = document.createElement('a'); a.href = url; a.download = (templates.find(t => t.id === selected)?.name ?? 'template') + '.scofen-template.json'; a.click(); URL.revokeObjectURL(url) })}>下载模板包</button>
    <label>新项目名称<input aria-label="模板创建项目名称" value={projectName} maxLength={80} onChange={event => setProjectName(event.target.value)} /></label>
    <button type="button" disabled={busy || !selected || !projectName.trim()} onClick={() => void run(async () => { const created = await api.send<{ id: string }>('templates/' + selected + '/projects', { name: projectName }); location.assign(import.meta.env.BASE_URL + '?project=' + encodeURIComponent(created.id)) })}>从模板创建独立项目</button>
  </fieldset>
}
