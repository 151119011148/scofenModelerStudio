import { useMemo, useState } from 'react'
import { useI18n } from './i18n'
import type { Diagram, ModelElement, Relationship } from './types'

type Input = string | number | boolean | null

function evaluateGuard(guard: string, inputs: Record<string, Input>): boolean | undefined {
  const expression = guard.trim().replace(/^\[(.*)\]$/, '$1').trim()
  if (!expression || expression === 'true' || expression === 'else') return true
  if (expression === 'false') return false
  const predicate = /^([\w.]+)\s*(==|!=|>=|<=|>|<)\s*(.+)$/.exec(expression)
  if (!predicate) return typeof inputs[expression] === 'boolean' ? inputs[expression] : undefined
  const [, name, operator, literal] = predicate
  if (!Object.hasOwn(inputs, name)) return undefined
  let right: Input
  try { right = JSON.parse(literal) as Input } catch { return undefined }
  const left = inputs[name]
  if (operator === '==') return left === right
  if (operator === '!=') return left !== right
  if (typeof left !== 'number' || typeof right !== 'number') return undefined
  if (operator === '>=') return left >= right
  if (operator === '<=') return left <= right
  if (operator === '>') return left > right
  return left < right
}

const typeKey = (type: string) => type.toLowerCase().replace(/[^a-z]/g, '')

export function DiagramSimulation({ diagram, elements, relations, onLocate, onClose }: {
  diagram: Diagram; elements: ModelElement[]; relations: Relationship[]
  onLocate: (id: string) => void; onClose: () => void
}) {
  const { pick } = useI18n()
  const byId = useMemo(() => new Map(elements.map(element => [element.id, element])), [elements])
  const membership = new Set(diagram.elementIds)
  const graph = relations.filter(relation => membership.has(relation.sourceId) && membership.has(relation.targetId)
    && (diagram.kind === 'stm' ? relation.type.toLowerCase() === 'transition' : relation.type.toLowerCase() === 'controlflow'))
  const starts = elements.filter(element => membership.has(element.id) && (typeKey(element.type) === 'initialnode'
    || (typeKey(element.type) === 'pseudostate' && (!element.properties?.kind || element.properties.kind === 'initial'))))
  const [start, setStart] = useState(starts[0]?.id ?? '')
  const [active, setActive] = useState('')
  const [event, setEvent] = useState('')
  const [variables, setVariables] = useState('{}')
  const [history, setHistory] = useState<{ id: string; detail: string }[]>([])
  let inputs: Record<string, Input> | undefined
  try {
    const parsed: unknown = JSON.parse(variables)
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      && Object.values(parsed).every(value => value === null || ['boolean', 'string', 'number'].includes(typeof value))) {
      inputs = Object.assign(Object.create(null), parsed)
    }
  } catch { /* Invalid input is reported below. */ }
  const nameOf = (id: string) => byId.get(id)?.name ?? id
  const activeType = typeKey(byId.get(active)?.type ?? '')
  const complete = ['activityfinalnode', 'flowfinalnode', 'finalstate'].includes(activeType)
  const concurrent = /fork|join/.test(activeType) || ['fork', 'join'].includes(String(byId.get(active)?.properties?.kind))
  const options = graph.filter(relation => relation.sourceId === active).map(relation => {
    const guard = String(relation.properties?.guard ?? '')
    const trigger = relation.properties?.trigger
    const triggers = Array.isArray(trigger) ? trigger.map(item => nameOf(String(item))) : []
    const value = inputs ? evaluateGuard(guard, inputs) : undefined
    return { relation, guard, triggers, value, enabled: value === true && (!triggers.length || triggers.includes(event.trim())) }
  })
  const advance = (id: string, detail: string) => {
    setActive(id)
    setHistory(previous => [...previous, { id, detail }])
    onLocate(id)
  }
  const title = pick('图模型单步运行', 'Step through diagram')
  return <div className="modal-overlay" onPointerDown={onClose}>
    <section className="modal" role="dialog" aria-label={title} onPointerDown={event => event.stopPropagation()}>
      <h2 className="modal-title">{title}</h2>
      <label className="field">{pick('初始节点', 'Initial node')}
        <select value={start} disabled={!!active} onChange={event => setStart(event.target.value)}>
          {!starts.length && <option value="">{pick('图中没有初始节点', 'No initial node on the diagram')}</option>}
          {starts.map(element => <option key={element.id} value={element.id}>{element.name}</option>)}
        </select>
      </label>
      <label className="field">{pick('输入变量 JSON', 'Input variables (JSON)')}
        <textarea value={variables} onChange={event => setVariables(event.target.value)} spellCheck={false} />
      </label>
      {diagram.kind === 'stm' && <label className="field">{pick('事件名', 'Event name')}
        <input value={event} onChange={input => setEvent(input.target.value)} /></label>}
      {!inputs && <p role="alert">{pick('请输入由数字、文字或布尔值组成的 JSON 对象。', 'Enter a JSON object with scalar values.')}</p>}
      {active && <p role="status">{nameOf(active)} · {complete ? pick('已完成', 'Completed') : concurrent
        ? pick('需要并行执行语义，单步运行已暂停', 'Paused at a concurrent node') : pick('等待选择下一条路径', 'Waiting for a path')}</p>}
      {!complete && !concurrent && <div className="project-actions">
        {options.map(({ relation, value, triggers, guard, enabled }) => <button type="button" key={relation.id}
          disabled={!enabled || history.length >= 500 || (guard.trim() === 'else' && options.some(item => item.guard.trim() !== 'else' && item.enabled))}
          onClick={() => advance(relation.targetId, relation.name || relation.type)} title={triggers.join(', ')}>
          {nameOf(relation.targetId)}{guard ? ' [' + guard + ']' : ''}{value === undefined ? ' · ?' : ''}
        </button>)}
      </div>}
      {history.length > 0 && <details open><summary>{pick('运行日志', 'Execution log')} ({history.length})</summary>
        <ol>{history.slice(-40).map(({ id, detail }, index) =>
          <li key={index}><button type="button" onClick={() => onLocate(id)}>{nameOf(id)}</button> · {detail}</li>)}</ol>
      </details>}
      <div className="modal-actions">
        <button type="button" onClick={onClose}>{pick('关闭', 'Close')}</button>
        {!!active && <button type="button" onClick={() => { setActive(''); setHistory([]) }}>{pick('重置', 'Reset')}</button>}
        {!active && <button type="button" className="primary" disabled={!start || !inputs}
          onClick={() => advance(start, pick('开始', 'Started'))}>{pick('开始运行', 'Run')}</button>}
      </div>
    </section>
  </div>
}
