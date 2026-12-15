import { useEffect, useMemo, useState } from 'react'
import { engineeringApi } from './api'
import type { ModelElement } from './types'
import type { QueryCatalog, QueryResult } from './engineering'
export function CollectionsNav({ project, revision, catalog, elements, onSelect }: { project: string; revision: number; catalog: QueryCatalog; elements: ModelElement[]; onSelect: (id: string) => void }) {
  const api = useMemo(() => engineeringApi(project), [project])
  const [id, setId] = useState(''), [members, setMembers] = useState<QueryResult | null>(null), [error, setError] = useState('')
  useEffect(() => { let active = true; setMembers(null); setError(''); if (id) void api.get<{ result: QueryResult }>('collections/' + id + '/members?limit=20000').then(value => { if (active) setMembers(value.result) }).catch(reason => { if (active) setError(String(reason)) }); return () => { active = false } }, [api, id, revision, catalog])
  if (!catalog.collections.length) return null
  const byId = new Map(elements.map(e => [e.id, e]))
  return <details className="smart-packages"><summary>智能包 · {catalog.collections.length}</summary>
    <select aria-label="导航智能包" value={id} onChange={event => setId(event.target.value)}><option value="">选择智能包</option>{catalog.collections.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
    {error && <p role="alert">{error}</p>}{members && <><small>{members.total} 个成员 · rev {members.revision}</small><ul>{members.ids.slice(0, 200).map(key => <li key={key}><button type="button" onClick={() => onSelect(key)}>{byId.get(key)?.name ?? key}</button></li>)}</ul>{members.total > 200 && <small>显示前200项，可在工程工具查询完整集合。</small>}</>}
  </details>
}
