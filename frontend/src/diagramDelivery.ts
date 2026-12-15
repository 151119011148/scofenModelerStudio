import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { ExportDiagram, type DiagramViewContext } from './DiagramComparison'
import type { ModelSnapshot } from './types'
export const safeDeliveryName = (name: string) => name.replace(/[<>:"/\\|?*\u0000-\u001f]+/g, '-').slice(0, 100) || 'model'
export function downloadDelivery(blob: Blob, name: string) { const url = URL.createObjectURL(blob), link = document.createElement('a'); link.href = url; link.download = safeDeliveryName(name); link.click(); window.setTimeout(() => URL.revokeObjectURL(url), 3000) }
export function diagramSvg(snapshot: ModelSnapshot, id: string, context: DiagramViewContext, link?: (id: string) => string) {
  const markup = renderToStaticMarkup(createElement(ExportDiagram, { snapshot, id, context }))
  if (!markup.startsWith('<svg')) return null
  const doc = new DOMParser().parseFromString(markup, 'image/svg+xml'), svg = doc.documentElement
  svg.setAttribute('xmlns', 'http://www.w3.org/2000/svg')
  const box = svg.getAttribute('viewBox')?.split(/[ ,]+/).map(Number)
  if (!box || box.length !== 4 || !box.every(Number.isFinite) || box[2] <= 0 || box[3] <= 0) throw new Error('图表没有有效的输出范围')
  svg.setAttribute('width', String(box[2])); svg.setAttribute('height', String(box[3]))
  const style = doc.createElementNS('http://www.w3.org/2000/svg', 'style'); style.textContent = 'svg{background:#fff;fill:#172538;--canvas-paper:#fff;--canvas-ink:#172538;--canvas-label-bg:#fff;font:13px "Microsoft YaHei","Noto Sans CJK SC",sans-serif}'
  svg.prepend(style)
  if (link) for (const node of svg.querySelectorAll('[data-element-id]')) { const a = doc.createElementNS('http://www.w3.org/2000/svg', 'a'); a.setAttribute('href', link(node.getAttribute('data-element-id')!)); node.replaceWith(a); a.append(node) }
  return { source: new XMLSerializer().serializeToString(svg), box }
}
export async function rasterizeSvg(source: string, width: number, height: number, dpi = 144): Promise<Blob> {
  if (![width, height, dpi].every(Number.isFinite) || width <= 0 || height <= 0 || dpi < 72 || dpi > 600) throw new Error('输出尺寸或 DPI 无效')
  const scale = Math.min(dpi / 96, 4000 / width, 4000 / height, Math.sqrt(16000000 / width / height)), image = new Image(), url = URL.createObjectURL(new Blob([source], { type: 'image/svg+xml' }))
  try { image.src = url; await image.decode(); const canvas = document.createElement('canvas'); canvas.width = Math.max(1, Math.round(width * scale)); canvas.height = Math.max(1, Math.round(height * scale)); const ctx = canvas.getContext('2d'); if (!ctx) throw new Error('浏览器不能生成图片'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, canvas.width, canvas.height); ctx.drawImage(image, 0, 0, canvas.width, canvas.height); return await new Promise((resolve, reject) => canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('PNG 输出失败')), 'image/png')) } finally { URL.revokeObjectURL(url) }
}
export async function base64Blob(blob: Blob) { const data = new Uint8Array(await blob.arrayBuffer()); let text = ''; for (let i = 0; i < data.length; i += 8192) text += String.fromCharCode(...data.subarray(i, i + 8192)); return btoa(text) }
export interface AtlasOptions { paper: 'A4' | 'A3'; orientation: 'portrait' | 'landscape'; mode: 'fit' | 'scale'; scale: number; overlap: number }
const escape = (text: string) => text.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)
export function atlasHtml(snapshot: ModelSnapshot, ids: string[], context: DiagramViewContext, options: AtlasOptions, title: string, url: (kind: string, id: string) => string) {
  if (!Number.isFinite(options.scale) || options.scale < 10 || options.scale > 400 || options.overlap < 0 || options.overlap > 20) throw new Error('比例应为 10% 至 400%，重叠边距为 0 至 20mm')
  let [pw, ph] = options.paper === 'A3' ? [297, 420] : [210, 297]; if (options.orientation === 'landscape') [pw, ph] = [ph, pw]
  const mmWidth = pw - 20, mmHeight = ph - 38, pixelsPerMm = 96 / 25.4, tileWidth = mmWidth * pixelsPerMm / (options.scale / 100), tileHeight = mmHeight * pixelsPerMm / (options.scale / 100), overlap = options.overlap * pixelsPerMm / (options.scale / 100)
  let pages = 0; const output: string[] = [], index: string[] = []
  for (const id of ids) {
    const diagram = snapshot.diagrams.find(d => d.id === id); if (!diagram) continue
    const value = diagramSvg(snapshot, id, context, element => url('element', element)); if (!value) continue
    const [x, y, width, height] = value.box, columns = options.mode === 'fit' ? 1 : Math.max(1, Math.ceil((width - overlap) / (tileWidth - overlap))), rows = options.mode === 'fit' ? 1 : Math.max(1, Math.ceil((height - overlap) / (tileHeight - overlap)))
    if (pages + columns * rows > 200) throw new Error('图册超过 200 页，请缩小范围或降低比例')
    index.push(`<li><a href="#page-${pages + 1}">${escape(diagram.name)}</a> · ${columns * rows} 页 · <a href="${escape(url('diagram', id))}">模型链接</a></li>`)
    for (let row = 0; row < rows; row++) for (let col = 0; col < columns; col++) {
      const doc = new DOMParser().parseFromString(value.source, 'image/svg+xml'), svg = doc.documentElement
      if (options.mode === 'scale') svg.setAttribute('viewBox', [x + col * (tileWidth - overlap), y + row * (tileHeight - overlap), tileWidth, tileHeight].join(' '))
      svg.setAttribute('width', mmWidth + 'mm'); svg.setAttribute('height', mmHeight + 'mm')
      const prefix = 'page' + (pages + 1) + '-'; const names = [...svg.querySelectorAll('[id]')].map(e => e.id)
      let source = new XMLSerializer().serializeToString(svg); for (const name of names) { source = source.replaceAll(`id="${name}"`, `id="${prefix}${name}"`).replaceAll(`url(#${name})`, `url(#${prefix}${name})`) }
      pages++; output.push(`<section class="page" id="page-${pages}"><header><strong>${escape(title)}</strong><span>rev ${snapshot.revision}</span></header><h2>${escape(diagram.name)} · ${row + 1}/${rows} 行，${col + 1}/${columns} 列</h2>${source}<footer>第 ${pages} 页 · ${options.mode === 'fit' ? '适应纸张' : options.scale + '%（打印时选择实际大小）'} · ${escape(id)}</footer></section>`)
    }
  }
  if (!pages) throw new Error('选择范围没有可输出的画布图')
  return { pages, html: `<!doctype html><html lang="zh-CN"><meta charset="utf-8"><title>${escape(title)}</title><style>@page{size:${options.paper} ${options.orientation};margin:10mm}*{box-sizing:border-box}body{margin:0;color:#172538;background:#eee;font:11pt "Microsoft YaHei","Noto Sans CJK SC",sans-serif}.index,.page{background:white;width:${mmWidth}mm;margin:8mm auto;padding:0}.page{break-after:page;page-break-after:always}.page:last-child{break-after:auto}header{display:flex;justify-content:space-between;border-bottom:1px solid #bbb;padding:2mm 0}h2{font-size:12pt;margin:2mm 0}footer{font-size:8pt;color:#556;margin:1mm 0}svg{display:block}a{color:#2368b0}@media print{body{background:white}.index{display:none}.page{margin:0}}</style><article class="index"><h1>${escape(title)}</h1><p>rev ${snapshot.revision} · ${pages} 页 · 中文及对象链接保留。使用浏览器打印 / 保存 PDF。</p><ol>${index.join('')}</ol></article>${output.join('')}</html>` }
}
