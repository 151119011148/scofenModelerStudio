import { useId } from 'react'
import type { ModelElement } from './types'
import type { QueryDefinition, QueryExpression, QuerySpec } from './engineering'

const OPERATORS: [string, string][] = [['eq', '等于'], ['ne', '不等于'], ['contains', '包含'], ['exists', '有值'], ['missing', '无值'],
  ['gt', '大于'], ['gte', '大于等于'], ['lt', '小于'], ['lte', '小于等于'], ['in', '属于列表']]
const stringify = (value: unknown) => value == null ? '' : typeof value === 'string' ? value : JSON.stringify(value)

export function ExpressionEditor({ value, onChange, disabled = false }: {
  value?: QueryExpression | null; onChange: (value: QueryExpression | null) => void; disabled?: boolean
}) {
  if (value?.op === 'not') return <fieldset disabled={disabled}><legend>不满足以下条件</legend>
    <ExpressionEditor value={value.args?.[0]} disabled={disabled} onChange={condition => onChange(condition ? { op: 'not', args: [condition] } : null)} />
    <button type="button" onClick={() => onChange(value.args?.[0] ?? null)}>取消取反</button>
  </fieldset>
  const list = value?.op === 'and' || value?.op === 'or' ? value.args ?? [] : value ? [value] : []
  const mode = value?.op === 'or' ? 'or' : 'and'
  const write = (rows: QueryExpression[], operation = mode) => onChange(rows.length ? rows.length === 1 ? rows[0] : { op: operation, args: rows } : null)
  const update = (index: number, row: QueryExpression) => write(list.map((previous, i) => index === i ? row : previous))
  return <fieldset className="engineering-condition" disabled={disabled}>
    <legend>属性条件</legend>
    <label>条件组合<select aria-label="条件组合" value={mode} onChange={event => write(list, event.target.value)}>
      <option value="and">全部满足</option><option value="or">任一满足</option>
    </select></label>
    {list.map((row, index) => row.args ? <div key={index}>
      <ExpressionEditor value={row} disabled={disabled} onChange={nested => write(list.flatMap((entry, i) => index === i ? nested ? [nested] : [] : [entry]))} />
    </div> : <div key={index} className="engineering-condition-row">
      <input aria-label={`条件 ${index + 1} 属性`} placeholder="属性，如 name / properties.priority" value={row.field ?? ''}
        onChange={event => update(index, { ...row, field: event.target.value })} />
      <select aria-label={`条件 ${index + 1} 运算`} value={row.op} onChange={event => update(index, { ...row, op: event.target.value })}>
        {OPERATORS.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
      </select>
      {!['exists', 'missing'].includes(row.op) && <>
        <select aria-label={`条件 ${index + 1} 值类型`} value={Array.isArray(row.value) ? 'list' : typeof row.value === 'boolean' ? 'boolean' : typeof row.value === 'number' ? 'number' : 'string'}
          onChange={event => update(index, { ...row, value: event.target.value === 'number' ? 0 : event.target.value === 'boolean' ? true : event.target.value === 'list' ? [] : '' })}>
          <option value="string">文字</option><option value="number">数字</option><option value="boolean">布尔</option><option value="list">列表</option>
        </select>
        {typeof row.value === 'boolean' ? <select aria-label={`条件 ${index + 1} 值`} value={String(row.value)}
          onChange={event => update(index, { ...row, value: event.target.value === 'true' })}><option value="true">是</option><option value="false">否</option></select>
          : <input aria-label={`条件 ${index + 1} 值`} type={typeof row.value === 'number' ? 'number' : 'text'} value={Array.isArray(row.value) ? row.value.join(', ') : stringify(row.value)}
            placeholder={Array.isArray(row.value) ? '以逗号分隔' : '条件值'} onChange={event => update(index, { ...row,
              value: Array.isArray(row.value) ? event.target.value.split(',').map(item => item.trim()).filter(Boolean)
                : typeof row.value === 'number' ? event.target.value === '' ? 0 : Number(event.target.value) : event.target.value })} />}
      </>}
      <button type="button" aria-label={`删除条件 ${index + 1}`} onClick={() => write(list.filter((_, i) => i !== index))}>移除</button>
    </div>)}
    <button type="button" onClick={() => write([...list, { op: 'contains', field: 'name', value: '' }])}>添加条件</button>
  </fieldset>
}

export function QueryBuilder({ value, onChange, elements, definitions = [], disabled = false }: {
  value: QuerySpec; onChange: (spec: QuerySpec) => void; elements: ModelElement[]; definitions?: QueryDefinition[]; disabled?: boolean
}) {
  const listId = useId()
  const update = (part: Partial<QuerySpec>) => onChange({ ...value, ...part })
  const packages = elements.filter(element => ['package', 'model'].includes(element.type.replace(/_/g, '').toLowerCase()) && !element.id.startsWith('ext-'))
  return <div className="engineering-query-builder">
    <div className="project-fields">
      <label>元素类型<input aria-label="查询元素类型" list={listId} disabled={disabled} placeholder="全部类型，多个用逗号分隔" value={value.types?.join(', ') ?? ''}
        onChange={event => update({ types: event.target.value.split(',').map(item => item.trim()).filter(Boolean) })} /></label>
      <datalist id={listId}>{[...new Set(elements.map(element => element.type))].sort().map(type => <option key={type}>{type}</option>)}</datalist>
      <label>包范围<select aria-label="查询包范围" disabled={disabled} value={value.scopeIds?.[0] ?? ''}
        onChange={event => update({ scopeIds: event.target.value ? [event.target.value] : [] })}>
        <option value="">整个项目</option>{packages.map(element => <option key={element.id} value={element.id}>{element.name}</option>)}
      </select></label>
    </div>
    <ExpressionEditor value={value.where} disabled={disabled} onChange={where => update({ where })} />
    <details><summary>关系遍历与集合运算</summary>
      <label><input type="checkbox" disabled={disabled} checked={!!value.traverse} onChange={event => update({ traverse: event.target.checked
        ? { direction: 'out', types: [], depth: 1, includeSeeds: true } : null })} />沿关系查找相关对象</label>
      {value.traverse && <div className="project-fields">
        <label>方向<select disabled={disabled} value={value.traverse.direction} onChange={event => update({ traverse: { ...value.traverse!, direction: event.target.value } })}>
          <option value="out">下游</option><option value="in">上游</option><option value="both">双向</option></select></label>
        <label>关系类型<input disabled={disabled} placeholder="全部关系，多个用逗号分隔" value={value.traverse.types?.join(', ') ?? ''}
          onChange={event => update({ traverse: { ...value.traverse!, types: event.target.value.split(',').map(item => item.trim()).filter(Boolean) } })} /></label>
        <label>深度<input disabled={disabled} type="number" min={1} max={12} value={value.traverse.depth}
          onChange={event => update({ traverse: { ...value.traverse!, depth: Number(event.target.value) } })} /></label>
        <label><input disabled={disabled} type="checkbox" checked={value.traverse.includeSeeds}
          onChange={event => update({ traverse: { ...value.traverse!, includeSeeds: event.target.checked } })} />包含起始对象</label>
      </div>}
      <label>与其他查询组合<select disabled={disabled} value={value.setOperation ?? ''}
        onChange={event => update({ setOperation: event.target.value || null, operands: event.target.value ? value.operands ?? [] : [] })}>
        <option value="">不组合</option><option value="union">并集</option><option value="intersect">交集</option><option value="difference">差集</option>
      </select></label>
      {value.setOperation && <div className="project-actions">
        {definitions.map(definition => <button key={definition.id} disabled={disabled} type="button"
          onClick={() => update({ operands: [...value.operands ?? [], structuredClone(definition.spec)] })}>加入「{definition.name}」</button>)}
        <span>已加入 {value.operands?.length ?? 0} 个子查询</span>
        <button type="button" disabled={disabled} onClick={() => update({ operands: [] })}>清空子查询</button>
      </div>}
    </details>
  </div>
}
