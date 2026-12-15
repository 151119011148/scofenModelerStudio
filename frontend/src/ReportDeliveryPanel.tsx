import { useEffect, useMemo, useRef, useState } from 'react'
import { engineeringApi } from './api'
import { projectLink } from './projectWorkflow'
import type { Baseline } from './projectWorkflow'
import type { ModelSnapshot } from './types'
import type { QueryCatalog } from './engineering'
import type { DiagramViewContext } from './DiagramComparison'
import { stylePreview } from './projectStyles'
import { atlasHtml, base64Blob, diagramSvg, downloadDelivery, rasterizeSvg, type AtlasOptions } from './diagramDelivery'
type Template = { id: string; name: string; title: string; queryId: string; columns: string[]; sections: string[]; diagrams: string[]; orientation: string }
type Preview = { total: number; template: Template; baseline: { name: string; revision: number }; diagrams: { id: string; name: string }[]; rows: { id: string; name: string; values: unknown[] }[]; relationships: number }
const parts = [['elements', '对象与属性'], ['trace', '关系与追溯'], ['quality', '规则与度量'], ['reviews', '评审结论'], ['evidence', '测试证据'], ['diagrams', '模型图册'], ['changes', '基线差异']]
const empty = (): Template => ({ id: '', name: '', title: '', queryId: '', columns: ['name', 'type', 'documentation'], sections: parts.map(p => p[0]), diagrams: [], orientation: 'portrait' })
export function ReportDeliveryPanel({ project, model, baseline, context, canManage, canExport }: { project: string; model: ModelSnapshot; baseline: Baseline | null; context: DiagramViewContext; canManage: boolean; canExport: boolean }) {
  const api = useMemo(() => engineeringApi(project), [project]), [draft, setDraft] = useState(empty), [templates, setTemplates] = useState<Template[]>([]), [frozen, setFrozen] = useState<Template[]>([]), [queries, setQueries] = useState<QueryCatalog>({ queries: [], collections: [] })
  const [selected, setSelected] = useState('acceptance'), [preview, setPreview] = useState<Preview | null>(null), [busy, setBusy] = useState(false), [error, setError] = useState(''), [note, setNote] = useState('')
  const [atlas, setAtlas] = useState<AtlasOptions>({ paper: 'A4', orientation: 'landscape', mode: 'fit', scale: 100, overlap: 5 }), [diagramIds, setDiagramIds] = useState<string[]>([]), [html, setHtml] = useState(''), frame = useRef<HTMLIFrameElement>(null)
  const snapshot = useMemo(() => stylePreview(baseline?.snapshot ?? model, baseline?.styles ?? context.projectStyles), [baseline, model, context.projectStyles])
  useEffect(() => { let live = true; setPreview(null); setHtml(''); setDiagramIds([]); void Promise.all([api.get<Template[]>('reports'), api.get<QueryCatalog>('queries'), baseline ? api.get<Template[]>('reports?baseline=' + encodeURIComponent(baseline.info.id)) : Promise.resolve([])]).then(([t, q, f]) => { if (live) { setTemplates(t); setQueries(q); setFrozen(f); setSelected(f[0]?.id ?? '') } }).catch(e => { if (live) setError(String(e)) }); return () => { live = false } }, [api, baseline?.info.id])
  const run = async (fn: () => Promise<void>) => { setBusy(true); setError(''); setNote(''); try { await fn() } catch (reason) { setError(String(reason)) } finally { setBusy(false) } }
  const body = () => ({ baseline: baseline!.info.id, template: selected, images: [] })
  const view = () => api.send<Preview>('reports/preview', body())
  const exportFile = async (format: string) => {
    const value = await view(); setPreview(value)
    const images: { diagramId: string; png: string }[] = []
    if (format === 'docx' && value.template.sections.includes('diagrams')) for (const diagram of value.diagrams) {
      setNote('正在生成固定基线图：' + diagram.name)
      const scene = diagramSvg(snapshot, diagram.id, context); if (scene) images.push({ diagramId: diagram.id, png: await base64Blob(await rasterizeSvg(scene.source, scene.box[2], scene.box[3])) })
    }
    const blob = await api.blob('reports/' + format, { ...body(), images }); downloadDelivery(blob, value.template.title + '-rev' + value.baseline.revision + '.' + format); setNote('已生成 ' + format.toUpperCase() + ' · ' + value.total + ' 个对象 · rev ' + value.baseline.revision)
  }
  return <section aria-label="工程交付模板"><h3>固定基线 DOCX / XLSX 与分页图册</h3>
    {error && <p role="alert" className="project-error">{error}</p>}{note && <p role="status">{note}</p>}
    {canManage && <details><summary>配置并保存项目交付模板</summary><p>保存模板后再发布基线。交付时使用该基线冻结的模板、查询、规则、度量和样式。</p><fieldset disabled={busy}>
      <label>已有模板<select aria-label="项目交付模板" value={draft.id} onChange={e => setDraft(templates.find(t => t.id === e.target.value) ?? empty())}><option value="">新模板</option>{templates.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}</select></label>
      <div className="project-fields"><label>模板名称<input aria-label="交付模板名称" value={draft.name} onChange={e => setDraft({ ...draft, name: e.target.value })} /></label><label>文档标题<input aria-label="交付文档标题" value={draft.title} onChange={e => setDraft({ ...draft, title: e.target.value })} /></label>
        <label>统一查询<select aria-label="交付查询范围" value={draft.queryId} onChange={e => setDraft({ ...draft, queryId: e.target.value })}><option value="">全部业务模型</option>{queries.queries.map(q => <option key={q.id} value={q.id}>{q.name}</option>)}</select></label>
        <label>方向<select value={draft.orientation} onChange={e => setDraft({ ...draft, orientation: e.target.value })}><option value="portrait">纵向</option><option value="landscape">横向</option></select></label></div>
      <label>属性列（逗号分隔，支持 properties.属性 和 taggedValues.标签）<input aria-label="交付属性列" value={draft.columns.join(',')} onChange={e => setDraft({ ...draft, columns: e.target.value.split(',').map(s => s.trim()) })} /></label>
      <div className="project-actions">{parts.map(([key, label]) => <label key={key}><input type="checkbox" checked={draft.sections.includes(key)} onChange={e => setDraft({ ...draft, sections: e.target.checked ? [...draft.sections, key] : draft.sections.filter(v => v !== key) })} />{label}</label>)}</div>
      <label>指定报告图表（不选时按查询成员关联，最多40张）<select aria-label="交付模板图表" multiple value={draft.diagrams} onChange={e => setDraft({ ...draft, diagrams: [...e.target.selectedOptions].map(o => o.value) })}>{model.diagrams.map(d => <option key={d.id} value={d.id}>{d.name}</option>)}</select></label>
      <button type="button" disabled={!draft.name || !draft.title} onClick={() => void run(async () => { const saved = await api.send<Template>('reports', draft); setDraft(saved); setTemplates(await api.get('reports')); setNote('模板已保存；请发布新基线以冻结本次配置。') })}>保存交付模板</button></fieldset></details>}
    <div className="project-fields"><label>冻结模板<select aria-label="基线交付模板" disabled={!baseline || busy} value={selected} onChange={e => { setSelected(e.target.value); setPreview(null) }}>{frozen.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}</select></label>
      <button type="button" disabled={!canExport || busy || !baseline || !selected} onClick={() => void run(async () => setPreview(await view()))}>预览固定基线交付</button>
      <button type="button" disabled={!canExport || busy || !baseline || !selected} onClick={() => void run(() => exportFile('docx'))}>下载基线 DOCX</button>
      <button type="button" disabled={!canExport || busy || !baseline || !selected} onClick={() => void run(() => exportFile('xlsx'))}>下载基线 XLSX</button></div>
    {!baseline && <p>请在上方选择已发布基线后生成 Office 交付件。</p>}
    {preview && <details open><summary>{preview.baseline.name} · rev {preview.baseline.revision} · {preview.total} 个对象 / {preview.relationships} 条关系</summary><table className="project-grid" aria-label="交付预览"><thead><tr>{preview.template.columns.map((c, i) => <th key={i}>{c}</th>)}</tr></thead><tbody>{preview.rows.map(row => <tr key={row.id}>{row.values.map((v, i) => <td key={i}>{typeof v === 'object' ? JSON.stringify(v) : String(v ?? '')}</td>)}</tr>)}</tbody></table></details>}
    <details><summary>分页图册 / PDF（{baseline ? '所选固定基线' : '当前模型'}）</summary><div className="project-fields"><label>纸张<select value={atlas.paper} onChange={e => setAtlas({ ...atlas, paper: e.target.value as 'A4' | 'A3' })}><option>A4</option><option>A3</option></select></label>
      <label>方向<select value={atlas.orientation} onChange={e => setAtlas({ ...atlas, orientation: e.target.value as AtlasOptions['orientation'] })}><option value="landscape">横向</option><option value="portrait">纵向</option></select></label>
      <label>分页<select aria-label="图册分页方式" value={atlas.mode} onChange={e => setAtlas({ ...atlas, mode: e.target.value as AtlasOptions['mode'] })}><option value="fit">每图适应一页</option><option value="scale">按比例分幅</option></select></label>
      <label>比例 %<input aria-label="图册比例" type="number" min={10} max={400} value={atlas.scale} onChange={e => setAtlas({ ...atlas, scale: Number(e.target.value) })} /></label><label>分幅重叠 mm<input type="number" min={0} max={20} value={atlas.overlap} onChange={e => setAtlas({ ...atlas, overlap: Number(e.target.value) })} /></label></div>
      <label>图表范围<select aria-label="分页图册图表" multiple value={diagramIds} onChange={e => setDiagramIds([...e.target.selectedOptions].map(o => o.value))}>{snapshot.diagrams.map(d => <option key={d.id} value={d.id}>{d.name}</option>)}</select></label>
      <button type="button" disabled={!canExport || busy || !diagramIds.length} onClick={() => void run(async () => { const value = atlasHtml(snapshot, diagramIds, context, atlas, baseline?.info.name ?? '模型图册', (kind, id) => projectLink(project, { type: kind as 'element' | 'diagram', id }, baseline?.info.id)); setHtml(value.html); setNote('分页图册已生成 · ' + value.pages + ' 页') })}>生成分页图册</button>
      {html && <><button type="button" onClick={() => downloadDelivery(new Blob([html], { type: 'text/html;charset=utf-8' }), '模型图册-rev' + snapshot.revision + '.html')}>下载分页图册</button><button type="button" onClick={() => frame.current?.contentWindow?.print()}>打印图册 / PDF</button><iframe ref={frame} title="分页图册预览" srcDoc={html} style={{ width: '100%', height: 500, background: '#fff' }} /></>}</details>
  </section>
}
