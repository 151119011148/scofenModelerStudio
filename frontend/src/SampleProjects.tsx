import { useEffect, useRef, useState } from 'react'
import { getSampleProjects, previewSample, type SampleProject } from './api'
import { ExportDiagram, type DiagramViewContext } from './DiagramComparison'
import { DiagramIcon } from './icons'
import { pick, t } from './i18n'
import type { Diagram, ModelSnapshot } from './types'
import './sampleProjects.css'

interface Props {
  context: DiagramViewContext
  initialId?: string
  onCopy?: (sample: SampleProject, diagramId: string) => void
  onBlank?: () => void
  onClose?: () => void
}

const isTemplate = (diagram: Diagram) => !diagram.elementIds.length && !diagram.relationshipIds.length

function SamplePreview({ sample, context, onCopy }: Pick<Props, 'context' | 'onCopy'> & { sample: SampleProject }) {
  const [model, setModel] = useState<ModelSnapshot>()
  const [failed, setFailed] = useState(false)
  const [retry, setRetry] = useState(0)
  const [index, setIndex] = useState(0)
  const [zoom, setZoom] = useState(1)
  const paper = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const controller = new AbortController()
    setFailed(false)
    previewSample(sample.id, controller.signal).then(value => {
      if (!controller.signal.aborted) setModel(value)
    }).catch(() => { if (!controller.signal.aborted) setFailed(true) })
    return () => controller.abort()
  }, [sample.id, retry])

  const diagram = model?.diagrams[index]
  const select = (value: number) => { setIndex(value); setZoom(1) }
  useEffect(() => {
    const el = paper.current
    if (el) el.scrollTo((el.scrollWidth - el.clientWidth) / 2, (el.scrollHeight - el.clientHeight) / 2)
  }, [zoom, index])

  return <section className="sample-preview">
    <div className="sample-intro">
      <h3>{sample.name}</h3>
      <span>{pick('只读预览', 'Read-only preview')}</span>
      <p>{sample.description}</p>
    </div>
    {failed ? <div className="sample-notice" role="alert">{pick('示例加载失败', 'Could not load example')}
      <button type="button" onClick={() => setRetry(value => value + 1)}>{pick('重试', 'Retry')}</button></div>
    : !model || !diagram ? <p className="sample-notice" role="status">{pick('正在加载图表…', 'Loading diagrams…')}</p>
    : <>
      <div className="sample-tools">
        <DiagramIcon code={diagram.kind} size={18} />
        <select aria-label={pick('示例图表', 'Example diagram')} value={index} onChange={event => select(Number(event.target.value))}>
          {model.diagrams.map((item, i) => <option key={item.id} value={i}>
            {item.name}{isTemplate(item) && pick('（空白模板）', ' (blank template)')}
          </option>)}
        </select>
        <button type="button" aria-label={pick('上一张图', 'Previous diagram')} disabled={index === 0} onClick={() => select(index - 1)}>‹</button>
        <span>{index + 1} / {model.diagrams.length}</span>
        <button type="button" aria-label={pick('下一张图', 'Next diagram')} disabled={index === model.diagrams.length - 1} onClick={() => select(index + 1)}>›</button>
        {!isTemplate(diagram) && <div className="sample-zoom">
          <button type="button" aria-label={pick('缩小预览', 'Zoom out')} disabled={zoom <= 1} onClick={() => setZoom(zoom - .25)}>−</button>
          <button type="button" title={pick('适应窗口', 'Fit to window')} onClick={() => setZoom(1)}>{zoom === 1 ? pick('适应', 'Fit') : Math.round(zoom * 100) + '%'}</button>
          <button type="button" aria-label={pick('放大预览', 'Zoom in')} disabled={zoom >= 3} onClick={() => setZoom(zoom + .25)}>＋</button>
        </div>}
      </div>
      {isTemplate(diagram) ? <div className="sample-notice sample-template" role="status">
        <DiagramIcon code={diagram.kind} size={28} />
        <strong>{diagram.name}</strong>
        <span>{pick('这是空白模板图，创建副本后可添加图元和连线。', 'This diagram is a blank template. Create a copy to add symbols and connections.')}</span>
      </div> : <div className="sample-paper" ref={paper}>
        <div style={{ width: zoom * 100 + '%', height: zoom * 100 + '%' }}>
          <ExportDiagram snapshot={model} id={diagram.id} context={context} />
        </div>
      </div>}
    </>}
    <footer className="sample-actions">
      {onCopy ? <>
        <span>{pick('创建副本后可编辑，原示例保持不变。', 'Edit your own copy without changing the example.')}</span>
        <button type="button" className="primary" data-sample-copy={sample.id} disabled={!diagram}
          onClick={() => diagram && onCopy(sample, diagram.id)}>{pick('创建副本…', 'Create copy…')}</button>
      </> : <span>{pick('当前账号可查看示例，创建副本需要新建项目权限。', 'Project creation permission is required to save a copy.')}</span>}
    </footer>
  </section>
}

export function SampleProjects({ context, initialId, onCopy, onBlank, onClose }: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [catalog, setCatalog] = useState<SampleProject[]>()
  const [failed, setFailed] = useState(false)
  const [retry, setRetry] = useState(0)
  const [selected, setSelected] = useState(initialId)
  const [query, setQuery] = useState('')
  useEffect(() => {
    const el = dialog.current
    el?.showModal()
    return () => el?.close()
  }, [])
  useEffect(() => {
    let active = true
    setFailed(false)
    getSampleProjects().then(list => { if (active) setCatalog(list) })
      .catch(() => { if (active) setFailed(true) })
    return () => { active = false }
  }, [retry])
  const items = catalog?.filter(s => [s.name, s.description, s.language, ...s.diagrams].join(' ').toLowerCase().includes(query.trim().toLowerCase()))
  const sample = items?.find(item => item.id === selected) ?? items?.[0]
  const title = pick('示例项目', 'Example projects')
  const content = <>
    <header className="sample-heading">
      <h2>{title}</h2>
      {onBlank && <button type="button" onClick={onBlank}>＋ {pick('新建空白项目', 'New blank project')}</button>}
      {onClose && <button type="button" aria-label={t('关闭')} onClick={onClose}>×</button>}
    </header>
    <div className="sample-body">
      <aside className="sample-list">
        <input type="search" autoFocus={!!onClose} value={query} onChange={event => setQuery(event.target.value)}
          aria-label={pick('搜索示例', 'Search examples')} placeholder={pick('搜索示例或建模语言', 'Search examples or languages')} />
        <div>{items?.map(item =>
          <button key={item.id} type="button" className="sample-item" data-sample-id={item.id}
            aria-pressed={sample?.id === item.id} onClick={() => setSelected(item.id)}>
            <DiagramIcon code={item.diagrams[0]} size={20} />
            <strong>{item.name}</strong>
            <span className="sample-meta">{item.language} · {item.diagrams.length} {pick('张图', 'diagrams')}</span>
          </button>)}</div>
      </aside>
      {sample ? <SamplePreview key={sample.id} sample={sample} context={context} onCopy={onCopy} />
        : <div className="sample-notice" role="status">
          {failed ? <>{pick('无法加载示例目录', 'Could not load examples')}
            <button type="button" onClick={() => setRetry(v => v + 1)}>{pick('重试', 'Retry')}</button></>
            : !catalog ? pick('正在加载示例…', 'Loading examples…') : <>
              {pick('没有匹配的示例', 'No matching examples')}
              <button type="button" onClick={() => setQuery('')}>{pick('清空搜索', 'Clear search')}</button>
            </>}
        </div>}
    </div>
  </>
  return onClose
    ? <dialog className="samples" ref={dialog} aria-label={title} onCancel={onClose}
        onKeyDown={event => event.stopPropagation()} onPointerDown={event => event.stopPropagation()}>{content}</dialog>
    : <section className="samples samples-home" aria-label={title}>{content}</section>
}
