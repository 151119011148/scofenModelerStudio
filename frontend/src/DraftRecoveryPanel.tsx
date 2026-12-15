import { useEffect, useMemo, useState } from 'react'
import { engineeringApi, publicModelApi } from './api'
import { draftOperations, engineeringDraft, readCommandDrafts, removeCommandDraft, type CommandDraft } from './commandDrafts'
import { requestId } from './projectWorkflow'
import type { Difference } from './projectWorkflow'
export function DraftRecoveryPanel({ project, user, canEdit, revision, onRefresh }: { project: string; user: string; canEdit: boolean; revision: number; onRefresh: (model?: boolean) => Promise<unknown> }) {
  const api = useMemo(() => publicModelApi(project), [project])
  const engineering = useMemo(() => engineeringApi(project), [project])
  const [drafts, setDrafts] = useState<CommandDraft[]>(() => readCommandDrafts(project, user)), [busy, setBusy] = useState(false), [error, setError] = useState(''), [notice, setNotice] = useState('')
  const [preview, setPreview] = useState<{ draft: CommandDraft; revision: number; requestId: string; commands: ReturnType<typeof draftOperations>; changes: Difference[]; engineering?: ReturnType<typeof engineeringDraft> } | null>(null)
  useEffect(() => { const load = () => setDrafts(readCommandDrafts(project, user)); load(); window.addEventListener('scofen-command-drafts', load); window.addEventListener('storage', load); return () => { window.removeEventListener('scofen-command-drafts', load); window.removeEventListener('storage', load) } }, [project, user])
  const run = async (action: () => Promise<void>) => { setBusy(true); setError(''); setNotice(''); try { await action() } catch (reason) { setError(String(reason)) } finally { setBusy(false) } }
  return <fieldset><legend>未提交草稿 · {drafts.length}</legend><p>版本冲突、断线或权限拒绝时，待提交命令会保存在当前账号的本地草稿中。先检查服务器回执，再按最新模型预览。</p>
    {error && <p role="alert" className="project-error">{error}</p>}{notice && <p role="status">{notice}</p>}
    {drafts.map(draft => <div key={draft.id}><strong>{draft.command.type}</strong> · {new Date(draft.at).toLocaleString()} · 基于 rev {draft.command.baseRevision}<p>{draft.error}</p>
      <button type="button" disabled={busy} onClick={() => void run(async () => { const receipt = await api.receipt(draft.session, draft.command.clientCmdId); if (receipt.committed) { removeCommandDraft(project, user, draft.id); setNotice('服务器已提交 rev ' + receipt.revision + '，已移除这份重复草稿'); await onRefresh(true) } else setNotice('未查到已提交回执，可以预览草稿与当前模型的差异') })}>检查提交回执</button>
      <button type="button" disabled={!canEdit || busy} onClick={() => void run(async () => { const receipt = await api.receipt(draft.session, draft.command.clientCmdId); if (receipt.committed) { setNotice('该命令已提交，请检查回执后移除草稿'); return } const model = await api.model(); const id = requestId(), planned = engineeringDraft(draft, model.revision, id), payload = { revision: model.revision, requestId: id, commands: planned ? [] : draftOperations(draft) }; const result = planned ? await engineering.send<{ changes: Difference[]; blocked?: string[] }>(planned.previewPath, planned.previewBody) : await api.preview(payload); if ('blocked' in result && result.blocked?.length) throw Error(result.blocked.join('；')); setPreview({ ...payload, draft, changes: result.changes, engineering: planned }) })}>按最新版本预览草稿</button>
      <button type="button" onClick={() => { const url = URL.createObjectURL(new Blob([JSON.stringify(draft, null, 2)], { type: 'application/json' })); const a = document.createElement('a'); a.href = url; a.download = 'model-draft-' + draft.id + '.json'; a.click(); URL.revokeObjectURL(url) }}>下载草稿</button><button type="button" onClick={() => removeCommandDraft(project, user, draft.id)}>移除草稿</button>
    </div>)}
    {preview && <section aria-label="恢复草稿预览"><p>rev {preview.revision} · {preview.changes.length} 项差异</p><table className="project-grid"><thead><tr><th>对象</th><th>字段</th><th>原值</th><th>新值</th></tr></thead><tbody>{preview.changes.slice(0, 200).map((c, i) => <tr key={i}><td>{c.label}</td><td>{c.field}</td><td>{JSON.stringify(c.before)}</td><td>{JSON.stringify(c.after)}</td></tr>)}</tbody></table>
      <button type="button" disabled={!canEdit || busy || preview.revision !== revision || !preview.changes.length} onClick={() => void run(async () => { if (preview.engineering) await engineering.send(preview.engineering.path, preview.engineering.body); else await api.commit({ revision: preview.revision, requestId: preview.requestId, commands: preview.commands, reason: '恢复本地草稿 ' + preview.draft.id }); removeCommandDraft(project, user, preview.draft.id); setPreview(null); await onRefresh(true) })}>提交恢复草稿</button><button type="button" onClick={() => setPreview(null)}>取消预览</button>{preview.revision !== revision && <p>模型又有变化，请重新预览；草稿已保留。</p>}
    </section>}
  </fieldset>
}
