// Loaded only by the packaged Android build.
(() => {
  const nav = document.createElement('nav')
  nav.id = 'mobile-panes'
  const language = localStorage.getItem('scofen.modeler.locale') || navigator.language
  document.documentElement.lang = language.startsWith('zh') ? 'zh-CN' : 'en'
  const panes = [['model', '模型', 'Model'], ['canvas', '画布', 'Canvas'], ['tools', '工具箱', 'Tools']]
  function show(pane) {
    document.body.dataset.pane = pane
    for (const button of nav.children) button.setAttribute('aria-pressed', String(button.dataset.pane === pane))
  }
  for (const [id, zh, en] of panes) {
    const button = document.createElement('button')
    button.dataset.pane = id
    button.onclick = () => show(id)
    button.innerHTML = '<span lang="zh">' + zh + '</span><span lang="en">' + en + '</span>'
    nav.appendChild(button)
  }
  show('canvas')
  document.body.appendChild(nav)
  document.addEventListener('click', e => {
    if (e.target.closest('.chart-item, .tree-row.diagram, .tb-item.relation, .pp-project')) show('canvas')
  })
  window.modelerBack = () => {
    const close = document.querySelector('.mb-btn.open, .project-switch.open')
    if (close) { close.click(); return true }
    if (document.querySelector('.app.presenting, .search-overlay, .context-menu, .report-overlay, .canvas > svg.linking')) {
      window.dispatchEvent(new KeyboardEvent('keydown', {key: 'Escape', bubbles: true}))
      return true
    }
    if (nav.offsetWidth && document.body.dataset.pane !== 'canvas') { show('canvas'); return true }
    return false
  }

  // WebView's DownloadListener cannot read blob URLs. A channel from the activity
  // streams each export into a document explicitly selected by the user.
  let port, pending, offset
  window.addEventListener('message', event => {
    if (event.data !== 'modeler.documents' || event.ports.length !== 1 || event.source) return
    port = event.ports[0]
    port.onmessage = async ({data}) => {
      if (!pending) return
      if (data !== 'next') { pending = null; return }
      try {
        const file = await pending
        if (offset >= file.size) { port.postMessage('done'); return }
        const chunk = new Uint8Array(await file.slice(offset, offset + 65536).arrayBuffer())
        let bytes = ''
        for (let i = 0; i < chunk.length; i += 8192) bytes += String.fromCharCode(...chunk.subarray(i, i + 8192))
        offset += chunk.length
        port.postMessage(btoa(bytes))
      } catch { port.postMessage('abort') }
    }
  })
  function save(link) {
    if (pending || !port) { alert('请稍后再试 / Please try again'); return }
    // Begin reading now, before the application revokes its temporary object URL.
    pending = fetch(link.href).then(response => {
      if (!response.ok) throw Error('Download failed')
      return response.blob()
    }).catch(() => null)
    offset = 0
    port.postMessage('save:' + (link.download || link.pathname.split('/').pop()))
  }
  // The existing exporters call click() on detached anchors.
  const click = HTMLAnchorElement.prototype.click
  HTMLAnchorElement.prototype.click = function () {
    if (this.hasAttribute('download') && this.protocol === 'blob:') return save(this)
    return click.call(this)
  }
  document.addEventListener('click', event => {
    const link = event.target.closest('a[download]')
    if (!link || link.origin !== location.origin) return
    event.preventDefault()
    save(link)
  }, true)
})()
