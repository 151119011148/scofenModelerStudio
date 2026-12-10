import { useEffect, useMemo, useState } from 'react'
import { projectApi } from './api'
import { projectLink } from './projectWorkflow'
import type { Difference, LibraryCatalog, LibraryContent, LibraryElementTrace, LibraryLink } from './projectWorkflow'
import type { ModelElement } from './types'

export function LibraryPanel({ project, canEdit, elements }: { project: string; canEdit: boolean; elements: ModelElement[] }) {
  const api = useMemo(() => projectApi(project), [project])
  const [catalog, setCatalog] = useState<LibraryCatalog | null>(null)
  const [draft, setDraft] = useState<LibraryLink>({ source: '', baseline: '', packageId: '' })
  const [packages, setPackages] = useState<{ id: string; name: string }[]>([])
  const [content, setContent] = useState<LibraryContent | null>(null)
  const [traces, setTraces] = useState<LibraryElementTrace[]>([])
  const [localElementId, setLocalElementId] = useState('')
  const [libraryElementId, setLibraryElementId] = useState('')
  const [compare, setCompare] = useState<Difference[] | null>(null)
  const [usedPackage, setUsedPackage] = useState('')
  const [usages, setUsages] = useState<{ projectId: string; name: string; baseline: string }[] | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const source = catalog?.sources.find(item => item.id === draft.source)
  useEffect(() => {
    let active = true
    void Promise.all([api.libraries(), api.libraryTraces()]).then(([result, traces]) => {
      if (active) { setCatalog(result); setTraces(traces) }
    },
      reason => { if (active) setError(String(reason)) })
    return () => { active = false }
  }, [api])
  useEffect(() => {
    if (!draft.source || !draft.baseline) return
    let active = true
    void api.libraryPackages(draft.source, draft.baseline).then(result => { if (active) setPackages(result) },
      reason => { if (active) setError(String(reason)) })
    return () => { active = false }
  }, [api, draft.source, draft.baseline])
  const openContent = (value: LibraryContent | null) => {
    setContent(value)
    setLibraryElementId('')
  }
  const operate = async (action: () => Promise<void>) => {
    setBusy(true)
    setError('')
    try { await action() } catch (reason) { setError(String(reason)) } finally { setBusy(false) }
  }
  return <>
    {error && <p role="alert">{error}</p>}
    {!catalog && !error && <p>正在读取可引用的模型库…</p>}
    {canEdit && <div className="project-fields">
      <label>源项目<select disabled={!!draft.id} value={draft.source} onChange={event => {
        setPackages([]); setDraft({ ...draft, source: event.target.value, baseline: '', packageId: '' })
      }}><option value="">选择项目</option>{catalog?.sources.map(item =>
        <option value={item.id} key={item.id}>{item.name}</option>)}</select></label>
      <label>发布版本<select value={draft.baseline} onChange={event => {
        setPackages([]); setCompare(null); setDraft({ ...draft, baseline: event.target.value, packageId: draft.id ? draft.packageId : '' })
      }}><option value="">选择源基线</option>{source?.versions.map(item =>
        <option value={item.id} key={item.id}>{item.name} · rev {item.revision}</option>)}</select></label>
      <label>共享包<select disabled={!!draft.id} value={draft.packageId} onChange={event => setDraft({ ...draft, packageId: event.target.value })}>
        <option value="">选择模型包</option>{packages.map(item => <option value={item.id} key={item.id}>{item.name}</option>)}
      </select></label>
      {draft.id && draft.baseline && <button type="button" disabled={busy}
        onClick={() => void operate(async () => setCompare(await api.previewLibrary(draft.id!, draft.baseline)))}>预览版本影响</button>}
      <button type="button" disabled={busy || !draft.packageId || (!!draft.id && !compare)} onClick={() => void operate(async () => {
        const saved = await api.saveLibrary(draft)
        setCatalog(await api.libraries())
        if (saved.id) openContent(await api.openLibrary(saved.id))
        setDraft({ source: '', baseline: '', packageId: '' }); setCompare(null)
      })}>{draft.id ? '更新引用版本' : '添加版本引用'}</button>
    </div>}
    {compare && <details open><summary>版本差异 {compare.length} 项</summary><ul>
      {compare.slice(0, 60).map((item, index) => <li key={index}>{item.label} · {item.action} · {item.field}</li>)}
    </ul></details>}
    <ul>{catalog?.links.map(link => <li key={link.id} className="project-actions">
      <button type="button" disabled={busy} onClick={() => void operate(async () => openContent(await api.openLibrary(link.id!)))}>
        {catalog.sources.find(item => item.id === link.source)?.name ?? link.source} · {link.packageId}
      </button>
      {canEdit && <button type="button" disabled={busy} onClick={() => { setDraft(link); setCompare(null) }}>切换版本</button>}
      {canEdit && <button type="button" disabled={busy} onClick={() => void operate(async () => {
        await api.detachLibrary(link.id!); setCatalog(await api.libraries())
        if (content?.link.id === link.id) openContent(null)
      })}>移除引用</button>}
    </li>)}</ul>
    <div className="project-fields"><label>查看本项目模型包的使用方<select value={usedPackage} onChange={event => {
      setUsedPackage(event.target.value); setUsages(null)
    }}><option value="">选择模型包</option>{elements.filter(item => item.type.toLowerCase() === 'package' && !item.id.startsWith('ext-'))
      .map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
      <button type="button" disabled={busy || !usedPackage}
        onClick={() => void operate(async () => setUsages(await api.libraryUsages(usedPackage)))}>查询使用方</button></div>
    {usages && <ul>{usages.length ? usages.map(item => <li key={item.projectId + item.baseline}>
      <a href={projectLink(item.projectId)} target="_blank" rel="noreferrer">{item.name}</a></li>) : <li>可见项目中暂无使用方</li>}</ul>}
    {traces.length > 0 && <details open><summary>跨项目元素追溯 · {traces.length} 条</summary>
      <table className="project-grid" aria-label="跨项目元素追溯">
        <thead><tr><th>本项目元素</th><th>共享库元素</th><th>源基线</th>{canEdit && <th>操作</th>}</tr></thead>
        <tbody>{traces.map(({ trace, localName, libraryName, versionName, localMissing }) =>
          <tr key={trace.id}>
            <td>{localMissing ? '本项目元素已移除' : <a href={projectLink(project, { type: 'element', id: trace.localElementId })}
              target="_blank" rel="noreferrer">{localName}</a>}</td>
            <td><a href={projectLink(trace.source, { type: 'element', id: trace.libraryElementId }, trace.baseline)}
              target="_blank" rel="noreferrer">{libraryName}</a></td>
            <td>{versionName}</td>
            {canEdit && <td><button type="button" disabled={busy} onClick={() => void operate(async () => {
              await api.removeLibraryTrace(trace.id)
              setTraces(await api.libraryTraces())
            })}>移除追溯</button></td>}
          </tr>)}
        </tbody>
      </table>
    </details>}
    {content && <details open><summary>{content.name} · {content.version} · 只读</summary>
      {canEdit && content.link.id && <div className="project-fields">
        <label>本项目元素<select value={localElementId} onChange={event => setLocalElementId(event.target.value)}>
          <option value="">选择追溯源</option>
          {elements.filter(item => item.ownerId && !item.id.startsWith('ext-')).map(item =>
            <option value={item.id} key={item.id}>{item.name} · {item.type}</option>)}
        </select></label>
        <label>共享库元素<select value={libraryElementId} onChange={event => setLibraryElementId(event.target.value)}>
          <option value="">选择追溯目标</option>
          {content.elements.map(item => <option value={item.id} key={item.id}>{item.name} · {item.type}</option>)}
        </select></label>
        <button type="button" disabled={busy || !localElementId || !libraryElementId} onClick={() => void operate(async () => {
          await api.traceLibraryElement({ linkId: content.link.id!, expectedBaseline: content.link.baseline,
            localElementId, libraryElementId })
          setTraces(await api.libraryTraces())
          setLibraryElementId('')
        })}>添加跨项目追溯</button>
      </div>}
      <table className="project-grid"><thead><tr><th>名称</th><th>类型</th><th>说明</th></tr></thead>
        <tbody>{content.elements.slice(0, 200).map(element =>
          <tr key={element.id}><td>{element.name}</td><td>{element.type}</td><td>{element.documentation}</td></tr>)}</tbody></table>
      {content.elements.length > 200 && <p>当前预览前 200 项，共 {content.elements.length} 项。</p>}
    </details>}
  </>
}
