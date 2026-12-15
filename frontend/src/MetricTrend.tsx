import { useMemo, useState } from 'react'
import { engineeringApi } from './api'
import type { MetricValue } from './engineering'
interface Point { id: string; name: string; revision: number; at: string; values: MetricValue[]; coverage: { total: number; satisfied: number; verified: number; complete: number }; evidence: { pass: number; fail: number } }
export function MetricTrend({ project }: { project: string }) {
  const api = useMemo(() => engineeringApi(project), [project])
  const [points, setPoints] = useState<Point[]>([]), [selected, setSelected] = useState('coverage'), [busy, setBusy] = useState(false), [error, setError] = useState('')
  const definitions = [...new Map(points.flatMap(p => p.values).map(v => [v.id, v.name])).entries()]
  const value = (p: Point): number | null => selected === 'coverage' ? p.coverage.complete : selected === 'evidence' ? p.evidence.pass : p.values.find(v => v.id === selected)?.value ?? null
  const numbers = points.map(value).filter((v): v is number => v !== null)
  const minimum = numbers.length ? Math.min(0, ...numbers) : 0, maximum = numbers.length ? Math.max(1, ...numbers) : 1
  const x = (i: number) => 50 + i * 640 / Math.max(1, points.length - 1), y = (v: number) => 210 - 170 * (v - minimum) / (maximum - minimum)
  const segments: string[][] = [[]]
  points.forEach((p, i) => { const v = value(p); if (v === null) { if (segments.at(-1)!.length) segments.push([]) } else segments.at(-1)!.push(x(i) + ',' + y(v)) })
  return <section aria-label="固定基线指标趋势"><h3>固定基线趋势</h3><p>最多显示最近50个基线，按发布顺序排列。每点使用该基线冻结的指标定义；空值处断开。</p>
    <button type="button" disabled={busy} onClick={async () => { setBusy(true); setError(''); try { setPoints(await api.get('metrics/trend')) } catch (reason) { setError(String(reason)) } finally { setBusy(false) } }}>加载基线趋势</button>
    <select aria-label="趋势指标" value={selected} onChange={event => setSelected(event.target.value)}><option value="coverage">完整覆盖需求数</option><option value="evidence">通过的测试证据数</option>{definitions.map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select>
    {error && <p role="alert">{error}</p>}
    {points.length > 0 && <><svg viewBox="0 0 740 260" role="img" aria-label="基线指标折线图" style={{ maxWidth: 900, width: '100%' }}>
      <path d="M50 20V210H710" fill="none" stroke="currentColor" /><text x={4} y={40} fill="currentColor" fontSize={14}>{maximum}</text><text x={4} y={212} fill="currentColor" fontSize={14}>{minimum}</text>
      {segments.filter(s => s.length > 1).map((s, i) => <polyline key={i} points={s.join(' ')} fill="none" stroke="#488de5" strokeWidth={2} />)}
      {points.map((p, i) => { const v = value(p); return <g key={p.id}>{v !== null && <circle cx={x(i)} cy={y(v)} r={5} fill="#488de5"><title>{p.name} · rev {p.revision} · {v}</title></circle>}{(points.length < 12 || i % Math.ceil(points.length / 10) === 0) && <text x={x(i)} y={235} textAnchor="middle" fill="currentColor" fontSize={13}>rev {p.revision}</text>}</g> })}
    </svg><table className="project-grid"><thead><tr><th>基线</th><th>版本</th><th>指标值</th><th>完整覆盖 / 总需求</th><th>通过 / 失败证据</th></tr></thead><tbody>{points.map(p => <tr key={p.id}><td>{p.name}</td><td>{p.revision}</td><td>{value(p) ?? '未定义/缺值'}</td><td>{p.coverage.complete} / {p.coverage.total}</td><td>{p.evidence.pass} / {p.evidence.fail}</td></tr>)}</tbody></table></>}
  </section>
}
