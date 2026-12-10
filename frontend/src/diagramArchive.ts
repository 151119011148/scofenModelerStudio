import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { ExportDiagram, type DiagramViewContext } from './DiagramComparison'
import { isScheduleDiagram } from './GanttView'
import type { ModelSnapshot } from './types'

const encoder = new TextEncoder()

function crc32(data: Uint8Array): number {
  let crc = 0xffffffff
  for (const byte of data) {
    crc ^= byte
    for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0)
  }
  return (crc ^ 0xffffffff) >>> 0
}

function zip(files: { name: string; content: string }[]) {
  const chunks: BlobPart[] = []
  const directory: BlobPart[] = []
  let offset = 0, directorySize = 0
  for (const file of files) {
    const name = encoder.encode(file.name)
    const data = encoder.encode(file.content)
    const crc = crc32(data)
    const header = new Uint8Array(30 + name.length)
    const view = new DataView(header.buffer)
    view.setUint32(0, 0x04034b50, true)
    view.setUint16(4, 20, true)
    view.setUint16(6, 0x0800, true)
    view.setUint32(14, crc, true)
    view.setUint32(18, data.length, true)
    view.setUint32(22, data.length, true)
    view.setUint16(26, name.length, true)
    header.set(name, 30)
    chunks.push(header, data)

    const entry = new Uint8Array(46 + name.length)
    const metadata = new DataView(entry.buffer)
    metadata.setUint32(0, 0x02014b50, true)
    metadata.setUint16(4, 20, true)
    metadata.setUint16(6, 20, true)
    metadata.setUint16(8, 0x0800, true)
    metadata.setUint32(16, crc, true)
    metadata.setUint32(20, data.length, true)
    metadata.setUint32(24, data.length, true)
    metadata.setUint16(28, name.length, true)
    metadata.setUint32(42, offset, true)
    entry.set(name, 46)
    directory.push(entry)
    directorySize += entry.length
    offset += header.length + data.length
  }
  const end = new Uint8Array(22)
  const footer = new DataView(end.buffer)
  footer.setUint32(0, 0x06054b50, true)
  footer.setUint16(8, files.length, true)
  footer.setUint16(10, files.length, true)
  footer.setUint32(12, directorySize, true)
  footer.setUint32(16, offset, true)
  return new Blob([...chunks, ...directory, end], { type: 'application/zip' })
}

const safeName = (name: string) => name.replace(/[<>:"/\\|?*\u0000-\u001f]+/g, '-').slice(0, 95) || 'diagram'

export function downloadDiagramArchive(snapshot: ModelSnapshot, context: DiagramViewContext, scope: string, name: string) {
  const children = new Map<string, string[]>()
  for (const item of snapshot.elements) {
    if (!item.ownerId) continue
    const siblings = children.get(item.ownerId) ?? []
    siblings.push(item.id)
    children.set(item.ownerId, siblings)
  }
  const scopeIds = new Set<string>()
  const queue = scope ? [scope] : []
  while (queue.length) {
    const id = queue.pop()!
    if (scopeIds.has(id)) continue
    scopeIds.add(id)
    queue.push(...children.get(id) ?? [])
  }
  const diagrams = snapshot.diagrams.filter(diagram => !scope || scopeIds.has(diagram.ownerId ?? ''))
  if (diagrams.length > 150) throw new Error('一次最多导出 150 张图，请缩小包范围。')
  const files: { name: string; content: string }[] = []
  const skipped: string[] = []
  for (const diagram of diagrams) {
    const markup = isScheduleDiagram(diagram) ? '' : renderToStaticMarkup(createElement(ExportDiagram, { snapshot, id: diagram.id, context }))
    if (!markup.startsWith('<svg')) {
      skipped.push(diagram.name)
      continue
    }
    const style = '<style>svg{background:#fff;--canvas-paper:#fff;--canvas-ink:#172538;font:13px sans-serif}text{fill:#172538}</style>'
    const content = markup.replace('<svg', '<svg xmlns="http://www.w3.org/2000/svg"').replace('>', '>' + style)
    files.push({ name: String(files.length + 1).padStart(3, '0') + '-' + safeName(diagram.name) + '.svg', content })
  }
  if (!files.length) throw new Error('当前范围没有可导出的画布图。')
  const count = files.length
  if (skipped.length) files.push({ name: 'skipped.txt', content: '不含画布图元或使用专用视图的图表：\n' + skipped.join('\n') })
  const url = URL.createObjectURL(zip(files))
  const link = document.createElement('a')
  link.href = url
  link.download = safeName(name) + '-rev' + snapshot.revision + '.zip'
  link.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
  return count
}
