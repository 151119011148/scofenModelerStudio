import { useEffect, useMemo, useState } from 'react'
import { engineeringApi } from './api'
import { requestId } from './projectWorkflow'
import type { ObjectTarget } from './projectWorkflow'
import type { ModelSnapshot } from './types'
import type { QueryCatalog, QueryDefinition, QueryResult, QuerySpec, SmartCollection, UserRule, UserRuleReport, ModelMetric, MetricValue } from './engineering'
import { EMPTY_QUERY } from './engineering'
import { ExpressionEditor, QueryBuilder } from './QueryBuilder'
import './engineering.css'
import { SharedStylesPanel } from './SharedStylesPanel'
import { StructurePanel } from './StructurePanel'
import { AuthoringPanel } from './AuthoringPanel'
import { MetricTrend } from './MetricTrend'
import { ChangeReviewPanel } from './ChangeReviewPanel'
import { AutomationPanel } from './AutomationPanel'

const newRule = (): UserRule => ({ id: '', name: '', scope: structuredClone(EMPTY_QUERY), assertion: { op: 'exists', field: 'name' }, severity: 'warning', message: '', enabled: true })
const newMetric = (): ModelMetric => ({ id: '', name: '', scope: structuredClone(EMPTY_QUERY), operation: 'count', field: '', minimum: null, maximum: null })

export function EngineeringPanel({ project, model, canEdit, canManage, canReview, baselines, onLocate, onRefresh, metadataToken, user }: {
  project: string; model: ModelSnapshot; canEdit: boolean; canManage: boolean; canReview: boolean; baselines: { id: string; name: string }[]
  onLocate: (target: ObjectTarget) => void; onRefresh: (model?: boolean) => Promise<unknown>
  metadataToken?: unknown
  user: string
}) {
  const api = useMemo(() => engineeringApi(project), [project])
  const [tab, setTab] = useState('queries')
  const [catalog, setCatalog] = useState<QueryCatalog>({ queries: [], collections: [] })
  const [checks, setChecks] = useState<{ rules: UserRule[]; metrics: ModelMetric[] }>({ rules: [], metrics: [] })
  const [query, setQuery] = useState<QueryDefinition>({ id: '', name: '', spec: structuredClone(EMPTY_QUERY) })
  const [result, setResult] = useState<QueryResult | null>(null)
  const [collection, setCollection] = useState<SmartCollection>({ id: '', name: '', queryId: '', staticIds: [] })
  const [selected, setSelected] = useState<string[]>([])
  const [rule, setRule] = useState<UserRule>(newRule)
  const [ruleReport, setRuleReport] = useState<UserRuleReport | null>(null)
  const [suppressionReason, setSuppressionReason] = useState('')
  const [metric, setMetric] = useState<ModelMetric>(newMetric)
  const [metricResults, setMetricResults] = useState<{ revision: number; values: MetricValue[] } | null>(null)
  const [baseline, setBaseline] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [repair, setRepair] = useState<{ ruleId: string; elementId: string; revision: number; requestId: string; changes: { label: string; field: string; before: unknown; after: unknown }[] } | null>(null)
  const byId = useMemo(() => new Map(model.elements.map(element => [element.id, element])), [model.elements])
  const load = async () => {
    const [queries, definitions] = await Promise.all([api.get<QueryCatalog>('queries'), api.get<typeof checks>('checks')])
    setCatalog(queries); setChecks(definitions)
  }
  useEffect(() => { let active = true
    void Promise.all([api.get<QueryCatalog>('queries'), api.get<typeof checks>('checks')]).then(([queries, definitions]) => {
      if (active) { setCatalog(queries); setChecks(definitions) }
    }).catch(reason => { if (active) setError(String(reason)) })
    return () => { active = false }
  }, [api, metadataToken])
  const run = async (action: () => Promise<void>) => {
    if (busy) return
    setBusy(true); setError(''); setNotice('')
    try { await action() } catch (reason) { setError(reason instanceof Error ? reason.message : String(reason)) } finally { setBusy(false) }
  }
  const builder = (spec: QuerySpec, update: (value: QuerySpec) => void, disabled = false) =>
    <QueryBuilder value={spec} onChange={update} elements={model.elements} definitions={catalog.queries} disabled={busy || disabled} />
  return <div className="engineering-workbench">
    <nav className="engineering-tabs" aria-label="工程工具栏目">{[['queries', '查询与智能包'], ['rules', '自定义规则'], ['metrics', '指标与基线趋势'], ['styles', '共享样式与图例'], ['structure', '结构与受控重构'], ['authoring', '画布、编号与默认值'], ['history', '变更、复核与待办'], ['automation', '自动化与草稿恢复']].map(([id, label]) =>
      <button key={id} type="button" aria-pressed={tab === id} onClick={() => { setTab(id); setError('') }}>{label}</button>)}</nav>
    {error && <p role="alert" className="project-error">{error}</p>}
    {notice && <p role="status">{notice}</p>}
    {tab === 'styles' && <SharedStylesPanel project={project} model={model} canManage={canManage} />}
    {tab === 'structure' && <StructurePanel project={project} model={model} canEdit={canEdit} onRefresh={onRefresh} onLocate={onLocate} />}
    {tab === 'authoring' && <AuthoringPanel project={project} model={model} canEdit={canEdit} canManage={canManage} onRefresh={onRefresh} />}
    {tab === 'history' && <ChangeReviewPanel project={project} model={model} canReview={canReview} canManage={canManage} onLocate={onLocate} onRefresh={onRefresh} metadataToken={metadataToken} />}
    {tab === 'automation' && <AutomationPanel project={project} model={model} user={user} canEdit={canEdit} canManage={canManage} onRefresh={onRefresh} />}
    {tab === 'queries' && <>
      <div className="project-fields"><label>保存的查询<select aria-label="保存的查询" value={query.id} onChange={event => {
        const definition = catalog.queries.find(item => item.id === event.target.value)
        setQuery(definition ? structuredClone(definition) : { id: '', name: '', spec: structuredClone(EMPTY_QUERY) }); setResult(null)
      }}><option value="">新建查询</option>{catalog.queries.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
        <label>查询名称<input aria-label="查询名称" value={query.name} onChange={event => setQuery({ ...query, name: event.target.value })} maxLength={120} /></label></div>
      {builder(query.spec, spec => { setQuery({ ...query, spec }); setResult(null) })}
      <div className="project-actions">
        <button type="button" disabled={busy} onClick={() => void run(async () => { setResult(await api.send<QueryResult>('query?limit=20000', query.spec)); setSelected([]) })}>运行查询</button>
        <button type="button" disabled={busy || !canEdit || !query.name.trim()} onClick={() => void run(async () => {
          setQuery(await api.send<QueryDefinition>('queries', query, 'PUT')); await load(); setNotice('查询已保存，可在表格和矩阵中复用')
        })}>保存查询</button>
        <button type="button" disabled={busy || !canEdit || !query.id} onClick={() => void run(async () => {
          await api.remove('queries/' + query.id); setQuery({ id: '', name: '', spec: structuredClone(EMPTY_QUERY) }); await load()
        })}>删除查询</button>
      </div>
      {result && <><p role="status">rev {result.revision} · 共 {result.total} 个对象{result.truncated ? '（返回条数达到上限）' : ''}。下方显示前 200 项。</p>
        <div className="project-actions"><button type="button" onClick={() => setSelected(result.ids)}>选择全部结果</button><button type="button" onClick={() => setSelected([])}>取消选择</button></div>
        <ul className="engineering-results">{result.ids.slice(0, 200).map(id => <li key={id}>
          <input type="checkbox" aria-label={`选择 ${byId.get(id)?.name ?? id}`} checked={selected.includes(id)} onChange={event => setSelected(previous => event.target.checked ? [...previous, id] : previous.filter(item => item !== id))} />
          <button type="button" onClick={() => onLocate({ type: 'element', id })}>{byId.get(id)?.name ?? id}</button> · {byId.get(id)?.type}
        </li>)}</ul></>}
      <h3>智能包</h3><p>智能包组合手动选择的对象和保存的查询，不改变元素所属包。成员在打开时按当前模型重新计算。</p>
      <div className="project-fields">
        <label>保存的智能包<select value={collection.id} onChange={event => setCollection(structuredClone(catalog.collections.find(item => item.id === event.target.value)
          ?? { id: '', name: '', queryId: '', staticIds: [] }))}><option value="">新建智能包</option>{catalog.collections.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
        <label>智能包名称<input value={collection.name} onChange={event => setCollection({ ...collection, name: event.target.value })} /></label>
        <label>动态查询<select value={collection.queryId} onChange={event => setCollection({ ...collection, queryId: event.target.value })}>
          <option value="">仅使用手动成员</option>{catalog.queries.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
      </div>
      <p>手动成员 {collection.staticIds.length} 项</p>
      <div className="project-actions">
        <button type="button" disabled={!canEdit || busy || !selected.length} onClick={() => setCollection({ ...collection, staticIds: [...new Set([...collection.staticIds, ...selected])] })}>加入选中查询结果</button>
        <button type="button" disabled={!canEdit || busy} onClick={() => setCollection({ ...collection, staticIds: [] })}>清空手动成员</button>
        <button type="button" disabled={!canEdit || busy || !collection.name.trim()} onClick={() => void run(async () => {
          setCollection(await api.send<SmartCollection>('collections', collection, 'PUT')); await load(); setNotice('智能包已保存')
        })}>保存智能包</button>
        <button type="button" disabled={busy || !collection.id} onClick={() => void run(async () => {
          const data = await api.get<{ result: QueryResult; missingStaticIds: string[] }>('collections/' + collection.id + '/members?limit=20000')
          setResult(data.result); if (data.missingStaticIds.length) setNotice(`${data.missingStaticIds.length} 个手动成员已从模型删除`)
        })}>查看成员</button>
        <button type="button" disabled={busy || !canEdit || !collection.id} onClick={() => void run(async () => {
          await api.remove('collections/' + collection.id); setCollection({ id: '', name: '', queryId: '', staticIds: [] }); await load()
        })}>删除智能包</button>
      </div>
    </>}
    {tab === 'rules' && <>
      <div className="project-fields"><label>规则<select aria-label="选择自定义规则" value={rule.id} onChange={event => setRule(structuredClone(checks.rules.find(item => item.id === event.target.value) ?? newRule()))}>
        <option value="">新建规则</option>{checks.rules.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
        <label>规则名称<input aria-label="规则名称" disabled={!canManage} value={rule.name} onChange={event => setRule({ ...rule, name: event.target.value })} /></label>
        <label>严重度<select disabled={!canManage} value={rule.severity} onChange={event => setRule({ ...rule, severity: event.target.value })}>
          <option value="info">提示</option><option value="warning">警告</option><option value="error">错误（阻止基线发布）</option></select></label></div>
      <h4>应用范围</h4>{builder(rule.scope, scope => setRule({ ...rule, scope }), !canManage)}
      <h4>对象必须满足</h4><ExpressionEditor disabled={!canManage || busy} value={rule.assertion}
        onChange={assertion => { if (assertion) setRule({ ...rule, assertion }) }} />
      <label>问题说明<input aria-label="规则问题说明" disabled={!canManage} value={rule.message} maxLength={1000} onChange={event => setRule({ ...rule, message: event.target.value })} /></label>
      <label><input type="checkbox" disabled={!canManage} checked={rule.enabled} onChange={event => setRule({ ...rule, enabled: event.target.checked })} />启用规则</label>
      <details><summary>自动修复</summary><label><input type="checkbox" disabled={!canManage} checked={!!rule.fix}
        onChange={event => setRule({ ...rule, fix: event.target.checked ? { property: '', value: '' } : null })} />允许预览并设置一个属性</label>
        {rule.fix && <div className="project-fields"><label>属性<input disabled={!canManage} value={rule.fix.property}
          onChange={event => setRule({ ...rule, fix: { ...rule.fix!, property: event.target.value } })} /></label>
          <label>设置值<input disabled={!canManage} value={typeof rule.fix.value === 'string' ? rule.fix.value : JSON.stringify(rule.fix.value)}
            onChange={event => { const text = event.target.value; let value: unknown = text; try { value = JSON.parse(text) } catch { /* ordinary text */ }
              setRule({ ...rule, fix: { ...rule.fix!, value } }) }} /></label></div>}
      </details>
      <div className="project-actions"><button type="button" disabled={busy || !canManage || !rule.name || !rule.message} onClick={() => void run(async () => {
        setRule(await api.send<UserRule>('rules', rule, 'PUT')); await load(); setNotice('规则已保存')
      })}>保存规则</button><button type="button" disabled={busy || !canManage || !rule.id} onClick={() => void run(async () => {
        await api.remove('rules/' + rule.id); setRule(newRule()); await load()
      })}>删除规则</button><button type="button" disabled={busy} onClick={() => void run(async () => { setRuleReport(await api.get<UserRuleReport>('rules/check')); setRepair(null) })}>执行自定义规则</button></div>
      {ruleReport && <><p>rev {ruleReport.revision} · {ruleReport.findings.length} 项问题</p>
        {canManage && <label>抑制理由<input aria-label="规则抑制理由" value={suppressionReason} onChange={event => setSuppressionReason(event.target.value)} placeholder="说明接受此问题的理由" /></label>}
        <ul>{ruleReport.findings.slice(0, 200).map(finding => <li key={finding.ruleId + ':' + finding.issue.targetId}>
          <button type="button" onClick={() => onLocate({ type: 'element', id: finding.issue.targetId })}>{byId.get(finding.issue.targetId)?.name}</button>
          {' · '}{finding.issue.severity} · {finding.issue.message}{finding.suppression && ` · 已抑制：${finding.suppression.reason}`}
          {canManage && <button type="button" disabled={busy || !finding.suppression && suppressionReason.trim().length < 3} onClick={() => void run(async () => {
            if (finding.suppression) await api.remove('suppressions?' + new URLSearchParams({ ruleId: finding.ruleId, elementId: finding.issue.targetId }))
            else await api.send('suppressions', { ruleId: finding.ruleId, elementId: finding.issue.targetId, reason: suppressionReason }, 'PUT')
            setRuleReport(await api.get<UserRuleReport>('rules/check'))
          })}>{finding.suppression ? '取消抑制' : '记录抑制理由'}</button>}
          {canEdit && finding.fix && <button type="button" disabled={busy} onClick={() => void run(async () => {
            const data = await api.send<{ changes: NonNullable<typeof repair>['changes'] }>('rules/repair', {
              ruleId: finding.ruleId, elementIds: [finding.issue.targetId], revision: model.revision, requestId: requestId(), preview: true })
            setRepair({ ruleId: finding.ruleId, elementId: finding.issue.targetId, revision: model.revision, requestId: requestId(), changes: data.changes })
          })}>预览修复</button>}
        </li>)}</ul>
      </>}
      {repair && <section><h4>修复预览</h4><ul>{repair.changes.map((change, index) => <li key={index}>{change.label} · {change.field}：{JSON.stringify(change.before)} → {JSON.stringify(change.after)}</li>)}</ul>
        <button type="button" disabled={busy || !canEdit || model.revision !== repair.revision} onClick={() => void run(async () => {
          await api.send('rules/repair', { ruleId: repair.ruleId, elementIds: [repair.elementId], revision: repair.revision, requestId: repair.requestId, preview: false })
          setRepair(null); await onRefresh(true); setRuleReport(await api.get<UserRuleReport>('rules/check'))
        })}>应用修复（可撤销）</button></section>}
    </>}
    {tab === 'metrics' && <>
      <MetricTrend project={project} />
      <div className="project-fields"><label>指标<select value={metric.id} onChange={event => setMetric(structuredClone(checks.metrics.find(item => item.id === event.target.value) ?? newMetric()))}>
        <option value="">新建指标</option>{checks.metrics.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
        <label>指标名称<input disabled={!canEdit} value={metric.name} onChange={event => setMetric({ ...metric, name: event.target.value })} /></label></div>
      {builder(metric.scope, scope => setMetric({ ...metric, scope }), !canEdit)}
      <div className="project-fields"><label>统计方式<select disabled={!canEdit} value={metric.operation} onChange={event => setMetric({ ...metric, operation: event.target.value })}>
        {[['count', '数量'], ['sum', '求和'], ['avg', '平均值'], ['min', '最小值'], ['max', '最大值']].map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select></label>
        {metric.operation !== 'count' && <label>数值属性<input disabled={!canEdit} value={metric.field} onChange={event => setMetric({ ...metric, field: event.target.value })} /></label>}
        <label>最小阈值<input type="number" disabled={!canEdit} value={metric.minimum ?? ''} onChange={event => setMetric({ ...metric, minimum: event.target.value === '' ? null : Number(event.target.value) })} /></label>
        <label>最大阈值<input type="number" disabled={!canEdit} value={metric.maximum ?? ''} onChange={event => setMetric({ ...metric, maximum: event.target.value === '' ? null : Number(event.target.value) })} /></label></div>
      <div className="project-actions"><button type="button" disabled={busy || !canEdit || !metric.name} onClick={() => void run(async () => {
        setMetric(await api.send<ModelMetric>('metrics', metric, 'PUT')); await load()
      })}>保存指标</button><button type="button" disabled={busy || !canEdit || !metric.id} onClick={() => void run(async () => { await api.remove('metrics/' + metric.id); setMetric(newMetric()); await load() })}>删除指标</button></div>
      <label>计算版本<select value={baseline} onChange={event => setBaseline(event.target.value)}><option value="">当前模型</option>{baselines.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
      <button type="button" disabled={busy} onClick={() => void run(async () => { setMetricResults(await api.get('metrics/result?' + new URLSearchParams({ baseline }))) })}>计算指标</button>
      {metricResults && <><p>rev {metricResults.revision} · 基线计算使用发布时冻结的指标定义</p>
        <table className="project-grid"><thead><tr><th>指标</th><th>值</th><th>范围对象数</th><th>缺数值</th><th>阈值</th></tr></thead><tbody>{metricResults.values.map(value => <tr key={value.id}>
          <td>{value.name}</td><td>{value.value ?? '无有效数据'}</td><td>{value.samples}</td><td>{value.missing}</td><td>{value.withinLimits ? '通过' : '待检查'}</td></tr>)}</tbody></table></>}
    </>}
  </div>
}
