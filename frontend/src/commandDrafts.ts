import type { CommandRequest } from './types'
import { requestId } from './projectWorkflow'
export interface CommandDraft { id: string; project: string; user: string; session: string; at: string; error: string; command: CommandRequest }
export const recoverableEngineeringPath = (path: string) => /^(edits|structure(?:\/create)?|reqif\/edit|authoring\/renumber|modules|checks\/rules\/repair|macros\/[0-9a-f-]{36}\/execute)$/.test(path)
export function engineeringDraft(draft: CommandDraft, revision: number, id: string) {
  if (draft.command.type !== 'ENGINEERING_REQUEST') return null
  const { path, body } = draft.command.payload
  if (typeof path !== 'string' || !recoverableEngineeringPath(path) || !body || typeof body !== 'object') throw Error('草稿中的工程操作无效，请下载检查')
  return { path, previewPath: path.endsWith('/execute') ? path.replace(/\/execute$/, '/preview') : path === 'checks/rules/repair' ? path : path + '/preview', body: { ...body, revision, requestId: id }, previewBody: { ...body, revision, requestId: id, ...(path === 'checks/rules/repair' ? { preview: true } : {}) } }
}
const key = (project: string, user: string) => 'scofen.modeler.drafts.' + encodeURIComponent(user.toLowerCase()) + '.' + project
export function readCommandDrafts(project: string, user: string): CommandDraft[] {
  try { const raw: unknown = JSON.parse(localStorage.getItem(key(project, user)) ?? '[]'); return Array.isArray(raw) ? raw.filter((v): v is CommandDraft => v && v.project === project && v.user === user && typeof v.id === 'string' && typeof v.command?.type === 'string' && v.command?.payload && typeof v.command.payload === 'object').slice(0, 50) : [] } catch { return [] }
}
export function saveCommandDraft(project: string, user: string, session: string, command: CommandRequest, error: string) {
  const previous = readCommandDrafts(project, user)
  if (previous.some(draft => draft.command.clientCmdId === command.clientCmdId)) return
  const drafts = [{ id: requestId(), project, user, session, at: new Date().toISOString(), error, command }, ...previous]
  const json = JSON.stringify(drafts)
  if (drafts.length > 50 || json.length > 2_000_000) throw Error('本地草稿容量已满，请先处理或下载已有草稿')
  localStorage.setItem(key(project, user), json)
  window.dispatchEvent(new CustomEvent('scofen-command-drafts'))
}
export function removeCommandDraft(project: string, user: string, id: string) { localStorage.setItem(key(project, user), JSON.stringify(readCommandDrafts(project, user).filter(d => d.id !== id))); window.dispatchEvent(new CustomEvent('scofen-command-drafts')) }
export function draftOperations(draft: CommandDraft): { type: string; payload: Record<string, unknown> }[] {
  const { type, payload } = draft.command
  if (type === 'PASTE_MODEL' && Array.isArray(payload.operations)) return payload.operations as { type: string; payload: Record<string, unknown> }[]
  if (type === 'SET_COMMON_PROPERTY' && Array.isArray(payload.ids)) return payload.ids.map(id => ({ type: 'UPDATE_PROPERTY', payload: { id, key: payload.key, value: payload.value } }))
  if (type === 'SET_ASSOCIATION_ENDS' && Array.isArray(payload.items)) return payload.items.flatMap((item: Record<string, unknown>) => ['sourceMultiplicity', 'targetMultiplicity', 'sourceRole', 'targetRole', 'name'].filter(key => key in item).map(key => ({ type: 'UPDATE_PROPERTY', payload: { id: item.id, key, ...(String(item[key]).trim() === '' && key.endsWith('Role') ? { remove: true } : { value: item[key] }) } })))
  return [{ type, payload }]
}
