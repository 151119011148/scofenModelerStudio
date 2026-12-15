import { useEffect, useMemo, useState } from 'react'
import { engineeringApi } from './api'
import type { ModelSnapshot } from './types'
import type { ObjectTarget, Review } from './projectWorkflow'
interface Audit { revision: number; baseRevision: number; actor: string; at: string; command: string; requestId: string; reason: string; changes: { objectType: string; id: string; before: unknown; after: unknown }[] }
interface Suspect { link: { id: string; revision: number; relationId: string; relationName: string; relationType: string; sourceName: string; targetName: string; requirementId: string; reason: string }; confirmation: { actor: string; reason: string; at: string } | null }
interface Inbox { reviews: { review: Review; mine: boolean; unread: boolean; overdue: boolean }[]; policy: { requireApproval: boolean } }
const phases: Record<string, string> = { submitted: '已提交', assigned: '已指派', 'in-review': '评审中', 'changes-requested': '待修订', approved: '已通过', rejected: '已退回', closed: '已关闭' }
function differences(before: unknown, after: unknown, path = '', depth = 0): { path: string; before: unknown; after: unknown }[] {
  if (JSON.stringify(before) === JSON.stringify(after)) return []
  if (depth < 5 && before && after && typeof before === 'object' && typeof after === 'object' && !Array.isArray(before) && !Array.isArray(after)) {
    const a = before as Record<string, unknown>, b = after as Record<string, unknown>
    return [...new Set([...Object.keys(a), ...Object.keys(b)])].sort().flatMap(key => differences(a[key], b[key], path ? path + '.' + key : key, depth + 1))
  }
  return [{ path: path || '对象', before, after }]
}
export function ChangeReviewPanel({ project, model, canReview, canManage, onLocate, onRefresh, metadataToken }: {
  project: string; model: ModelSnapshot; canReview: boolean; canManage: boolean; onLocate: (target: ObjectTarget) => void; onRefresh: (model?: boolean) => Promise<unknown>
  metadataToken?: unknown
}) {
  const api = useMemo(() => engineeringApi(project), [project])
  const [history, setHistory] = useState<Audit[]>([]), [objectId, setObjectId] = useState(''), [suspects, setSuspects] = useState<Suspect[]>([])
  const [inbox, setInbox] = useState<Inbox>({ reviews: [], policy: { requireApproval: false } })
  const [reason, setReason] = useState(''), [pendingOnly, setPendingOnly] = useState(true), [myOnly, setMyOnly] = useState(true)
  const [selectedReview, setSelectedReview] = useState(''), [dueDate, setDueDate] = useState(''), [priority, setPriority] = useState('normal')
  const [busy, setBusy] = useState(false), [error, setError] = useState('')
  const load = async () => { const [links, reviews] = await Promise.all([api.get<Suspect[]>('history/suspects'), api.get<Inbox>('reviews')]); setSuspects(links); setInbox(reviews) }
  useEffect(() => { let active = true; void Promise.all([api.get<Suspect[]>('history/suspects'), api.get<Inbox>('reviews')]).then(([links, reviews]) => { if (active) { setSuspects(links); setInbox(reviews) } }).catch(reason => { if (active) setError(String(reason)) }); return () => { active = false } }, [api, model.revision, metadataToken])
  const run = async (action: () => Promise<void>) => { setBusy(true); setError(''); try { await action(); await load() } catch (reason) { setError(String(reason)) } finally { setBusy(false) } }
  const readHistory = async (id = objectId, before?: number) => { const values = await api.get<Audit[]>('history?' + new URLSearchParams({ objectId: id, limit: '25', ...(before === undefined ? {} : { before: String(before) }) })); setHistory(before === undefined ? values : [...history, ...values]) }
  const thread = inbox.reviews.find(item => item.review.id === selectedReview)?.review
  return <div>
    {error && <p role="alert" className="project-error">{error}</p>}
    <h3>评审待办与消息 · {inbox.reviews.filter(item => item.unread).length} 条未读</h3>
    <label><input type="checkbox" checked={myOnly} onChange={event => setMyOnly(event.target.checked)} />仅我的待办 / 未读消息</label><button type="button" disabled={busy} onClick={() => void run(load)}>刷新待办</button>
    {canManage && <label><input type="checkbox" checked={inbox.policy.requireApproval} onChange={event => void run(async () => { await api.send('reviews/policy', { requireApproval: event.target.checked }, 'PUT'); await onRefresh() })} />发布时要求当前版本的所有已指派评审通过</label>}
    <table className="project-grid"><thead><tr><th>评审对象</th><th>版本与阶段</th><th>评审人</th><th>期限 / 优先级</th><th>消息</th></tr></thead><tbody>{inbox.reviews.filter(item => !myOnly || item.mine || item.unread).map(({ review, unread, overdue }) => <tr key={review.id}>
      <td><button type="button" onClick={() => onLocate(review.target)}>{review.target.label ?? review.target.id}</button><button type="button" onClick={() => { setSelectedReview(review.id); setDueDate(review.dueDate ?? ''); setPriority(review.priority ?? 'normal') }}>处理</button></td>
      <td>rev {review.revision} · {phases[review.phase ?? 'submitted']}</td><td>{review.assignee || '未指派'}</td><td>{review.dueDate || '未设期限'} · {review.priority}{overdue && <strong> · 已逾期</strong>}</td><td>{unread ? '未读' : '已读'}<button type="button" disabled={busy} onClick={() => void run(async () => { await api.send('reviews/' + review.id + '/read', { version: review.version ?? 0 }) })}>标记已读</button></td>
    </tr>)}</tbody></table>
    {thread && <fieldset><legend>处理评审 · {thread.target.label}</legend><p>评审版本 rev {thread.revision}，当前模型 rev {model.revision}。模型变更后须重新提交才可审签。</p>
      <label>期限（北京时间）<input type="date" disabled={!canManage || busy} value={dueDate} onChange={event => setDueDate(event.target.value)} /></label><label>优先级<select disabled={!canManage || busy} value={priority} onChange={event => setPriority(event.target.value)}><option value="low">低</option><option value="normal">普通</option><option value="high">高</option></select></label>
      <button type="button" disabled={!canManage || busy} onClick={() => void run(async () => { await api.send('reviews/' + thread.id + '/schedule', { version: thread.version ?? 0, dueDate, priority }, 'PUT'); await onRefresh() })}>保存期限与优先级</button>
      <label>处理说明<textarea aria-label="变更复核说明" value={reason} onChange={event => setReason(event.target.value)} /></label>
      <div className="project-actions">{[['startReview', '开始评审'], ['requestChanges', '要求修订'], ['resubmit', '按当前版本重新提交'], ['approve', '审签通过'], ['reject', '退回']].map(([operation, label]) => <button type="button" key={operation} disabled={!canReview || busy || reason.trim().length < 3} onClick={() => void run(async () => { await api.send('reviews/' + thread.id, { version: thread.version ?? 0, operation, text: reason }); await onRefresh() })}>{label}</button>)}</div>
      <ol>{thread.events?.map((event, index) => <li key={index}>{new Date(event.at).toLocaleString()} · {event.actor} · {event.operation} → {phases[event.phase]} · rev {event.modelRevision}</li>)}</ol>
    </fieldset>}
    <h3>追踪关系变更复核</h3><p>需求名称、正文、编号、状态、所有权或标签改变，以及追踪关系端点/类型改变或删除，都会产生待复核项。再次变化会使旧确认失效。</p>
    <label><input type="checkbox" checked={pendingOnly} onChange={event => setPendingOnly(event.target.checked)} />仅待复核</label>
    <label>复核结论<input aria-label="关系复核结论" value={reason} onChange={event => setReason(event.target.value)} /></label>
    <table className="project-grid"><thead><tr><th>关系</th><th>变化</th><th>处理</th></tr></thead><tbody>{suspects.filter(item => !pendingOnly || !item.confirmation).map(({ link, confirmation }) => <tr key={link.id}>
      <td>{link.sourceName} → {link.relationType} → {link.targetName}<button type="button" onClick={() => { setObjectId(link.relationId); void run(() => readHistory(link.relationId)) }}>查看变更链</button></td><td>{link.reason} · rev {link.revision}</td>
      <td>{confirmation ? <span>{confirmation.actor} · {confirmation.reason}</span> : <button type="button" disabled={!canReview || busy || reason.trim().length < 3} onClick={() => void run(async () => { await api.send('history/suspects/confirm', { id: link.id, revision: link.revision, reason }) })}>确认已复核</button>}</td>
    </tr>)}</tbody></table>
    <h3>对象变更历史</h3><label>对象<select aria-label="变更历史对象" value={objectId} onChange={event => setObjectId(event.target.value)}><option value="">整个项目</option>{model.elements.filter(e => !e.id.startsWith('ext-')).map(e => <option key={e.id} value={e.id}>{e.name}</option>)}{model.relationships.map(r => <option key={r.id} value={r.id}>{r.name || r.type} · {r.id}</option>)}</select></label>
    <button type="button" disabled={busy} onClick={() => void run(() => readHistory())}>读取历史</button>
    <p>历史包含操作者、时间、字段差异和来源请求。删除的对象也能从待复核项查看旧记录。</p>
    {history.map(entry => <details key={entry.revision}><summary>rev {entry.revision} · {entry.actor} · {new Date(entry.at).toLocaleString()} · {entry.command} · {entry.changes.length} 项</summary>
      {entry.reason && <p>{entry.reason}</p>}<small>请求 {entry.requestId} · 基于 rev {entry.baseRevision}</small>
      <table className="project-grid"><thead><tr><th>对象</th><th>字段</th><th>原值</th><th>新值</th></tr></thead><tbody>{entry.changes.slice(0, 200).flatMap((change, index) => differences(change.before, change.after).map((diff, j) => <tr key={index + ':' + j}><td>{change.objectType} · {change.id}</td><td>{diff.path}</td><td>{JSON.stringify(diff.before)}</td><td>{JSON.stringify(diff.after)}</td></tr>))}</tbody></table>{entry.changes.length > 200 && <p>本次操作共{entry.changes.length}项，此处显示前200项。</p>}
    </details>)}
    {history.length > 0 && <button type="button" disabled={busy} onClick={() => void run(() => readHistory(objectId, history.at(-1)!.revision))}>加载更早的25项</button>}
  </div>
}
