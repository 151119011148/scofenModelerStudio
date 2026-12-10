import { useMemo, useState } from 'react'
import { useI18n } from './i18n'
import { scalarNumber, solveParametricDiagram } from './parametricSolver'
import type { Diagram, ModelElement, Relationship } from './types'

export function ParametricSimulation({ diagram, elements, relations, onClose }: {
  diagram: Diagram
  elements: ModelElement[]
  relations: Relationship[]
  onClose: () => void
}) {
  const { pick } = useI18n()
  const [draft, setDraft] = useState<Record<string, string>>({})
  const [inputs, setInputs] = useState<ReadonlyMap<string, number> | null>(null)
  const empty = useMemo(() => new Map<string, number>(), [])
  const result = useMemo(() => solveParametricDiagram(diagram, elements, relations, inputs ?? empty),
    [diagram, elements, relations, inputs, empty])
  const invalid = Object.values(draft).some(value => value.trim() !== '' && scalarNumber(value) === undefined)
  const states = {
    solved: pick('成立', 'Satisfied'), pending: pick('缺少已知值', 'Needs more inputs'),
    invalid: pick('表达式格式不受支持', 'Unsupported expression'), unknownSymbol: pick('引用了未声明的参数', 'Undeclared parameter'),
    conflict: pick('等式或输入值冲突', 'Conflicting equation or input'), nonFinite: pick('结果超出有限数值范围', 'Non-finite result'),
  }
  const problems = {
    constraint: pick('缺少约束块或约束表达式', 'Missing constraint block or expression'),
    parameter: pick('参数名称需要为标识符', 'Parameter name must be an identifier'),
    binding: pick('绑定端指向多个作用域或未纳入计算', 'Binding endpoint is ambiguous or outside the calculation'),
    units: pick('绑定端单位不一致', 'Binding units differ'),
  }
  const title = pick('参数图约束求值', 'Evaluate parametric constraints')
  return <div className="modal-overlay" onPointerDown={onClose}>
    <form className="modal" role="dialog" aria-label={title} onPointerDown={event => event.stopPropagation()}
      onSubmit={event => {
        event.preventDefault()
        if (invalid) return
        const next = new Map<string, number>()
        for (const [id, text] of Object.entries(draft)) {
          const value = scalarNumber(text)
          if (value !== undefined) next.set(id, value)
        }
        setInputs(next)
      }}>
      <h2 className="modal-title">{title}</h2>
      <p className="modal-sub">{pick('填入已知数值，留空的属性使用模型默认值或由绑定和等式推导。', 'Enter known values. Empty fields use model defaults or are derived from bindings and equations.')}</p>
      {result.properties.length > 0 && <table className="prop-grid" aria-label={pick('属性输入和结果', 'Property inputs and results')}>
        <thead><tr><th>{pick('值属性', 'Value property')}</th><th>{pick('输入', 'Input')}</th><th>{pick('计算值', 'Calculated')}</th></tr></thead>
        <tbody>{result.properties.map(({ id, name, initial, value, conflict }) => <tr key={id}>
          <th scope="row">{name}</th>
          <td><input aria-label={name} inputMode="decimal" placeholder={initial === undefined ? undefined : String(initial)}
            value={draft[id] ?? ''} onChange={event => { setDraft(previous => ({ ...previous, [id]: event.target.value })); setInputs(null) }} /></td>
          <td>{inputs && conflict ? states.conflict : inputs && value !== undefined ? String(Number(value.toPrecision(12))) : '—'}</td>
        </tr>)}</tbody>
      </table>}
      {invalid && <p role="alert">{pick('输入必须是有限数值。', 'Inputs must be finite numbers.')}</p>}
      {!result.equations.length && !result.problems.length && <p>{pick('当前图没有可计算的约束。', 'This diagram has no calculable constraints.')}</p>}
      {!!result.problems.length && <ul>{result.problems.map(({ label, kind }, index) =>
        <li key={index}>{label} · {problems[kind]}</li>)}</ul>}
      {inputs && !!result.equations.length && <ul aria-label={pick('等式结果', 'Equation results')}>
        {result.equations.map(({ label, text, state }, index) =>
          <li key={index}>{label} · <code>{text}</code> · {states[state]}</li>)}
      </ul>}
      <div className="modal-actions">
        <button type="button" onClick={onClose}>{pick('关闭', 'Close')}</button>
        <button className="primary" disabled={invalid || !result.equations.length} type="submit">{pick('求值', 'Evaluate')}</button>
      </div>
    </form>
  </div>
}
