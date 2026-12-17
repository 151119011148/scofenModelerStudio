/**
 * 换肤 + 成品图标资源的视觉回归（headless Chrome + CDP，无 puppeteer 依赖）：
 *   1) :root 主色与外壳语义变量是华望色（--accent=#1890ff、标题栏 #e8eef9…）
 *   2) 模型树 / 工具箱的元模型图标以成品 SVG <img> 渲染（icon-tile-asset）
 *   3) 成品 SVG 资源 HTTP 200（子路径前缀拼接正确），且确实有绘图内容
 *   4) 未命中映射的类型回退内联 Glyph，图标零缺失
 *   5) 浅色和深色主题的菜单、工作区控件文字对比度
 *   6) 工作台字号随窗口宽度调整，工具栏保持可用
 *   7) 深色主题的编辑画布与白底导出，页面无 console error / 无失败请求
 *
 * 运行方式见 tools/verify/README.md：Chrome 必须与本脚本在同一次 Bash 调用内启动。
 * 本脚本只读，不写任何数据。
 */
import { writeFileSync, mkdirSync } from 'node:fs'

const APP_URL = process.env.APP_URL ?? 'http://127.0.0.1:18080/'
const PORT = Number(process.env.CDP_PORT ?? 9461)
const PASSWORD = process.env.SCOFEN_PASSWORD ?? ''
const SHOTS = '/tmp/scofen-visual-shots'

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
let passed = 0
let failed = 0
function check(label, cond, extra = '') {
  if (cond) { passed++; console.log(`    PASS — ${label}`) }
  else { failed++; console.log(`    FAIL — ${label}${extra ? ' :: ' + extra : ''}`) }
  return cond
}

async function connect() {
  const res = await fetch(`http://127.0.0.1:${PORT}/json/version`)
  const info = await res.json()
  const ws = new WebSocket(info.webSocketDebuggerUrl)
  await new Promise((resolve, reject) => {
    ws.onopen = resolve
    ws.onerror = (e) => reject(new Error('ws error: ' + e.message))
  })
  let seq = 0
  const pending = new Map()
  const events = []
  ws.onmessage = (ev) => {
    const msg = JSON.parse(ev.data)
    if (msg.id && pending.has(msg.id)) {
      const { resolve, reject } = pending.get(msg.id)
      pending.delete(msg.id)
      if (msg.error) reject(new Error(msg.error.message))
      else resolve(msg.result)
    } else if (msg.method === 'Runtime.consoleAPICalled' && msg.params?.type === 'error') {
      events.push('console.error: ' + (msg.params.args?.[0]?.value ?? ''))
    } else if (msg.method === 'Runtime.exceptionThrown') {
      events.push('exception: ' + (msg.params?.exceptionDetails?.text ?? ''))
    } else if (msg.method === 'Network.loadingFailed') {
      events.push('loadingFailed: ' + (msg.params?.errorText ?? ''))
    }
  }
  const send = (method, params = {}, sessionId) =>
    new Promise((resolve, reject) => {
      const id = ++seq
      pending.set(id, { resolve, reject })
      ws.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }))
      setTimeout(() => { if (pending.has(id)) { pending.delete(id); reject(new Error('CDP timeout: ' + method)) } }, 30000)
    })
  const { targetId } = await send('Target.createTarget', { url: 'about:blank' })
  const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true })
  const call = (method, params = {}) => send(method, params, sessionId)
  await call('Page.enable'); await call('Runtime.enable'); await call('DOM.enable'); await call('Network.enable')
  const evaluate = async (expression, awaitPromise = false) => {
    const r = await call('Runtime.evaluate', { expression, awaitPromise, returnByValue: true, userGesture: true })
    if (r.exceptionDetails) throw new Error('页面异常: ' + JSON.stringify(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text))
    return r.result.value
  }
  const goto = async (url) => { await call('Page.navigate', { url }); await sleep(1800) }
  const screenshot = async (name) => {
    mkdirSync(SHOTS, { recursive: true })
    const { data } = await call('Page.captureScreenshot', { format: 'png' })
    const path = `${SHOTS}/${name}.png`
    writeFileSync(path, Buffer.from(data, 'base64'))
    return path
  }
  return { call, evaluate, goto, screenshot, events, close: () => ws.close() }
}

async function waitFor(page, expr, tries = 100, gap = 250) {
  for (let i = 0; i < tries; i++) {
    try { if (await page.evaluate(expr)) return true } catch { /* 尚未就绪 */ }
    await sleep(gap)
  }
  return false
}

const page = await connect()
const openLogin = async () => {
  await page.goto(APP_URL)
  if (!await waitFor(page, '!!document.querySelector(".auth .theme-switch")')) {
    throw new Error("登录页的主题开关未加载")
  }
}
await openLogin()

const theme = () => page.evaluate('document.documentElement.dataset.theme')
check('Dark theme is the default', await theme() === 'dark')
await page.evaluate('document.querySelector(".auth .theme-switch").click()')
check('Theme switch selects light mode', await theme() === 'light')
await openLogin()
check('Light theme survives reload', await theme() === 'light')
await page.evaluate('document.querySelector(".auth .locale-switch button:first-child").click()')

console.log('[1] 登录进入工作台')
await waitFor(page, `!!document.querySelector('input[name="scofen-admin-username"]')`)
const loginOnce = `(()=>{const u=document.querySelector('input[name="scofen-admin-username"]')
 const p=document.querySelector('input[name="scofen-admin-password"]')
 if(!u||!p)return false
 const set=(el,v)=>{const s=Object.getOwnPropertyDescriptor(el.constructor.prototype,'value').set;s.call(el,v);el.dispatchEvent(new Event('input',{bubbles:true}))}
 set(u,'scofen'); set(p,${JSON.stringify(PASSWORD)})
 const b=[...document.querySelectorAll('button')].find(x=>/登录/.test(x.textContent))
 if(!b)return false
 b.click();return true})()`
let loggedIn = false
for (let i = 0; i < 20 && !loggedIn; i++) {
  loggedIn = await page.evaluate(loginOnce).catch(() => false)
  if (!loggedIn) await sleep(300)
}
check('登录成功', await waitFor(page, `!!document.querySelector('.props-dock')`, 120, 250))
await sleep(1500)

console.log('[2] 华望换肤变量')
const vars = await page.evaluate(`(()=>{const cs=getComputedStyle(document.documentElement);
 return {accent:cs.getPropertyValue('--accent').trim(),titlebar:cs.getPropertyValue('--titlebar-bg').trim(),
 soft:cs.getPropertyValue('--accent-soft').trim(),sider:cs.getPropertyValue('--sider-bg').trim(),
 radius:cs.getPropertyValue('--radius').trim(),font:getComputedStyle(document.body).fontSize}})()`)
check('主色 --accent = #1890ff', vars.accent === '#1890ff', vars.accent)
check('标题栏 --titlebar-bg = #e8eef9', vars.titlebar === '#e8eef9', vars.titlebar)
check('页签 --accent-soft = #e6f0ff', vars.soft === '#e6f0ff', vars.soft)
check('侧栏 --sider-bg = #f4f8ff', vars.sider === '#f4f8ff', vars.sider)
check('无圆角基调 --radius = 0px', vars.radius === '0px', vars.radius)
check('工作台正文使用可读的自适应字号', parseFloat(vars.font) >= 14 && parseFloat(vars.font) <= 18, vars.font)
// 成品 v4.6.0.1 的顶栏是深蓝渐变 #3561a8 → #4a76c0；源码档的变量 --titlebar-bg 仍保留浅蓝语义。
const topbarBg = await page.evaluate(`(()=>{const s=getComputedStyle(document.querySelector('.topbar'));return s.backgroundImage+'|'+s.backgroundColor})()`)
check('顶栏实际背景为华望成品深蓝渐变 #3561a8',
  /linear-gradient/.test(topbarBg) && topbarBg.includes('rgb(53, 97, 168)'), topbarBg)
const menubar = await page.evaluate(`(()=>{const bar=document.querySelector('.menubar');const brand=document.querySelector('.mb-brand strong');
 return {bg:bar?getComputedStyle(bar).backgroundColor:'',brand:brand?getComputedStyle(brand).color:''}})()`)
check('菜单栏透明且不遮挡深蓝顶栏', menubar.bg === 'rgba(0, 0, 0, 0)', JSON.stringify(menubar))
check('品牌文字反白', menubar.brand === 'rgb(255, 255, 255)', JSON.stringify(menubar))

// 浅蓝工具条不能被菜单行的反白规则带跑：白字画在 #ecf4ff 上几乎不可见。
const readable = await page.evaluate(`(()=>{const c=(s)=>{const e=document.querySelector(s);return e?getComputedStyle(e).color:null};
 return {tbi:c('.topbar .tbi'),project:c('.project-switch'),treeTab:c('.tree-head-tab:not(.active)'),toolTab:c('.tb-tabs button:not(.active)')}})()`)
const TEXT2 = 'rgb(71, 90, 115)'
check('工具图标按钮是深色而非隐形白字', readable.tbi === TEXT2, JSON.stringify(readable))
check('项目选择器文字是深色而非隐形白字', readable.project === TEXT2, JSON.stringify(readable))
check('左栏页签文字对比度提至 --text-2（约 5:1）', readable.treeTab === TEXT2, JSON.stringify(readable))
check('工具箱页签文字对比度提至 --text-2（约 5:1）', readable.toolTab === TEXT2, JSON.stringify(readable))

console.log('[3] 成品 SVG 图标渲染')
const icons = await page.evaluate(`(()=>{const all=[...document.querySelectorAll('.icon-tile')];
 const assets=all.filter(e=>e.classList.contains('icon-tile-asset'));
 const imgs=assets.map(e=>e.querySelector('img')).filter(Boolean);
 const inline=all.filter(e=>e.querySelector(':scope > svg'));
 const sample=imgs.slice(0,4).map(i=>i.getAttribute('src'));
 return {total:all.length,assets:assets.length,imgCount:imgs.length,inline:inline.length,sample}})()`)
check('存在成品图标 tile', icons.assets > 0, JSON.stringify(icons))
check('成品图标以 <img> 渲染', icons.imgCount === icons.assets, JSON.stringify(icons))
check('存在回退内联 Glyph（未命中映射的兜底）', icons.inline > 0, JSON.stringify(icons))
check('图标 src 带子路径/根前缀且指向 sysml', icons.sample.every(s => /icons\/sysml\/[^\/]+\.svg$/.test(s ?? '')), JSON.stringify(icons.sample))
// APP_URL 带 /scofen/modelerStudio/ 时，图标 src 必须同样带前缀——否则子路径部署下 404。
if (APP_URL.includes('/scofen/modelerStudio/')) {
  check('子路径部署下图标 src 带 /scofen/modelerStudio/ 前缀',
    icons.sample.every(s => (s ?? '').includes('/scofen/modelerStudio/icons/sysml/')), JSON.stringify(icons.sample))
}

console.log('[4] SVG 资源可访问且有内容')
// 图片解码成功（naturalWidth>0）即证明资源 200 且是合法 SVG——比 fetch 探针更贴近真实渲染。
const decoded = await page.evaluate(`(()=>{const imgs=[...document.querySelectorAll('.icon-tile-asset img')];
 const ok=imgs.filter(i=>i.complete && i.naturalWidth>0).length;
 return {total:imgs.length,decoded:ok}})()`)
check('成品 SVG 全部成功解码（HTTP 200 且合法）', decoded.total > 0 && decoded.decoded === decoded.total, JSON.stringify(decoded))

const luminance = (color) => color.match(/[\d.]+/g).slice(0, 3).map((channel) => {
  const value = Number(channel) / 255
  return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4
}).reduce((sum, value, index) => sum + value * [0.2126, 0.7152, 0.0722][index], 0)

async function checkTextContrast(label, selector) {
  const controls = await page.evaluate(`(() => [...document.querySelectorAll(${JSON.stringify(selector)})]
    .filter(control => control.getClientRects().length > 0)
    .map(control => {
      let surface = control
      while (surface && getComputedStyle(surface).backgroundColor === 'rgba(0, 0, 0, 0)') surface = surface.parentElement
      return { label: control.textContent.trim() || control.tagName,
        foreground: getComputedStyle(control).color, background: surface ? getComputedStyle(surface).backgroundColor : 'rgb(255, 255, 255)' }
    }))()`)
  const unreadable = controls.filter(({ foreground, background }) => {
    const a = luminance(foreground) + 0.05
    const b = luminance(background) + 0.05
    return Math.max(a, b) / Math.min(a, b) < 4.5
  })
  check(label, controls.length > 0 && unreadable.length === 0, JSON.stringify(unreadable))
}

async function checkMenusAndWorkspace(themeName) {
  await page.evaluate('document.querySelector(".mb-btn").click()')
  await checkTextContrast(`${themeName}顶部菜单文字`, '.mb-entry, .mb-hint')
  await page.evaluate('document.querySelector(".mb-btn").click()')
  await page.evaluate('document.querySelector(".project-menu-button").click()')
  const workspace = '.project-dialog'
  check(`${themeName}项目工作区打开`, await waitFor(page, `!!document.querySelector('${workspace} nav button')`))
  await checkTextContrast(`${themeName}项目工作区标签与关闭按钮`, `${workspace} nav button, ${workspace} header button`)
  await checkTextContrast(`${themeName}项目工作区对象链接`, `${workspace} input[readonly]`)
  await checkTextContrast(`${themeName}项目工作区批注控件`, `${workspace} textarea, ${workspace} .project-primary`)
  await checkTextContrast(`${themeName}项目工作区筛选框`, `${workspace} select`)
  await page.evaluate(`document.querySelector('${workspace} > header button').click()`)
}

console.log('[5] 深浅主题的菜单与项目工作区')
await checkMenusAndWorkspace('浅色主题')

console.log('[6] 工作台自适应字号')
const workbenchSizes = []
for (const width of [1024, 1440, 2560, 3840]) {
  await page.call('Emulation.setDeviceMetricsOverride', { width, height: 960, deviceScaleFactor: 1, mobile: false })
  const sizes = await page.evaluate(`(async () => {
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
    const menu = document.querySelector('.mb-btn')
    const tool = document.querySelector('.tbi.wide')
    const palette = document.querySelector('.tb-group-head')
    const paletteTitle = document.querySelector('.tb-current-diagram')
    const paletteSearch = document.querySelector('.tb-search input')
    const font = element => parseFloat(getComputedStyle(element).fontSize)
    const clipped = [...document.querySelectorAll('.mb-btn, .toolbar .tbi, .project-menu-button, .theme-switch')]
      .some(element => element.getBoundingClientRect().right > innerWidth + 1)
    const label = document.querySelector('.canvas > svg g.node text')
    return { menu: font(menu), tool: font(tool), palette: font(palette), hitHeight: tool.offsetHeight,
      paletteTitle: paletteTitle ? font(paletteTitle) : null, paletteSearch: font(paletteSearch),
      clipped, label: label ? font(label) : null }
  })()`, true)
  check(`${width}px 下常用工具文字可读且按钮完整`, sizes.menu >= 14 && sizes.tool >= 14 && sizes.palette >= 14
    && sizes.paletteTitle === sizes.palette && sizes.paletteSearch === sizes.palette
    && sizes.hitHeight >= 30 && !sizes.clipped, JSON.stringify(sizes))
  workbenchSizes.push(sizes)
}
check('4K 下工具文字和按钮随窗口增大', workbenchSizes[3].menu >= 17
  && workbenchSizes[3].tool > workbenchSizes[2].tool && workbenchSizes[3].hitHeight > workbenchSizes[1].hitHeight)
check('工作台字号随窗口变化时图内标注字号保持独立',
  workbenchSizes[0].label !== null && workbenchSizes.every(size => size.label === workbenchSizes[0].label))
await page.call('Emulation.setDeviceMetricsOverride', { width: 768, height: 800, deviceScaleFactor: 1, mobile: false })
const diagramToolbarFit = await page.evaluate(`(async () => {
  const nextFrame = () => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
  await nextFrame()
  const canvas = document.querySelector('.canvas').getBoundingClientRect()
  const dock = document.querySelector('.diagram-selection-tools').getBoundingClientRect()
  const svg = document.querySelector('.canvas > svg').getBoundingClientRect()
  const menus = {}
  for (const name of ['layout', 'display', 'export']) {
    const dropdown = document.querySelector('[data-toolbar-menu="' + name + '"]')
    const summary = dropdown.querySelector('summary')
    summary.click()
    await nextFrame()
    const panel = dropdown.querySelector('.toolbar-dropdown-panel').getBoundingClientRect()
    menus[name] = panel.width > 0 && panel.left >= canvas.left - 1 && panel.right <= canvas.right + 1
    summary.click()
  }
  return { docked: dock.bottom <= svg.top + 1, menus }
})()`, true)
check('窄窗口的选区工具栏停靠在画布上方，菜单在画布边界内',
  diagramToolbarFit.docked && Object.values(diagramToolbarFit.menus).every(Boolean), JSON.stringify(diagramToolbarFit))
await page.call('Emulation.clearDeviceMetricsOverride')

console.log('[7] 主题画布和导出')
// 触发一次工具箱切换，确保图标密集区域都已渲染
await page.evaluate(`(()=>{const t=[...document.querySelectorAll('.tb-tabs button')];if(t[1])t[1].click();return 1})()`)
await sleep(600)
const shot = await page.screenshot('workbench-with-hw-icons')
console.log(`    截图：${shot}`)

const canvasColors = () => page.evaluate(`(() => {
  const canvas = document.querySelector('.canvas > svg')
  const frame = canvas.querySelector('g[data-frame] > rect, .seq-frame > rect')
  const palette = [...canvas.querySelectorAll('rect, text, path, polygon, polyline, line, circle, ellipse, stop')]
    .filter(element => element.getAttribute('fill') !== 'var(--canvas-paper)')
    .map(element => {
      const style = getComputedStyle(element)
      return [style.color, style.fill, style.stroke, style.stopColor]
    })
  return { background: getComputedStyle(canvas).backgroundColor, frame: frame ? getComputedStyle(frame).fill : null, palette }
})()`)
const lightCanvas = await canvasColors()
const toolbarColor = () => page.evaluate('getComputedStyle(document.querySelector(".topbar .toolbar")).backgroundColor')
const lightToolbar = await toolbarColor()
const toggleTheme = () => page.evaluate('document.querySelector(".topbar .theme-switch").click()')
await toggleTheme()
const darkCanvas = await canvasColors()
check('深色主题切换工作台配色', await theme() === 'dark' && await toolbarColor() !== lightToolbar)
check('画布与图框按主题使用各自底色', lightCanvas.background === 'rgb(255, 255, 255)'
  && lightCanvas.frame === 'rgb(255, 255, 255)'
  && darkCanvas.background === 'rgb(220, 226, 234)'
  && darkCanvas.frame === 'rgb(229, 233, 239)')
check('主题切换保持图形和关系线配色', lightCanvas.palette.length > 0
  && JSON.stringify(darkCanvas.palette) === JSON.stringify(lightCanvas.palette))
await checkMenusAndWorkspace('深色主题')

const exported = await page.evaluate(`(async () => {
  const createObjectURL = URL.createObjectURL
  const click = HTMLAnchorElement.prototype.click
  const objects = new Map()
  const downloads = new Map()
  URL.createObjectURL = (blob) => {
    const url = createObjectURL.call(URL, blob)
    objects.set(url, blob)
    return url
  }
  HTMLAnchorElement.prototype.click = function () {
    if (this.download && objects.has(this.href)) {
      downloads.set(this.download.split('.').pop(), objects.get(this.href))
    } else {
      click.call(this)
    }
  }
  try {
    document.querySelector('[data-toolbar-menu=export] > summary').click()
    document.querySelector('[data-toolbar-menu=export] button[title="导出当前图为 SVG"]').click()
    ;[...document.querySelectorAll('.mb-btn')].find(button => button.textContent === '文件').click()
    await new Promise(requestAnimationFrame)
    ;[...document.querySelectorAll('.mb-entry')].find(button => button.textContent.trim() === '导出当前图为 PNG').click()
    for (let i = 0; i < 100 && !downloads.has('png'); i++) await new Promise(resolve => setTimeout(resolve, 50))

    const text = await downloads.get('svg')?.text()
    const svg = new DOMParser().parseFromString(text ?? '', 'image/svg+xml').documentElement
    const frame = svg.querySelector('g[data-frame] > rect, .seq-frame > rect')
    const svgWhite = svg.firstElementChild?.getAttribute('fill') === '#ffffff' && frame?.getAttribute('fill') === '#ffffff'
    const png = downloads.get('png')
    if (!png || !frame) return { svgWhite, pngWhite: false }
    const bitmap = await createImageBitmap(png)
    const raster = document.createElement('canvas')
    raster.width = bitmap.width
    raster.height = bitmap.height
    const context = raster.getContext('2d')
    context.drawImage(bitmap, 0, 0)
    bitmap.close()
    const [viewX, viewY] = svg.getAttribute('viewBox').split(/ +/).map(Number)
    const frameX = Number(frame.getAttribute('x')) + Number(frame.getAttribute('width')) - 5
    const frameY = Number(frame.getAttribute('y')) + Number(frame.getAttribute('height')) - 5
    const isWhite = (x, y) => [...context.getImageData(x, y, 1, 1).data].every(channel => channel === 255)
    return { svgWhite, pngWhite: isWhite(0, 0) && isWhite((frameX - viewX) * 2, (frameY - viewY) * 2) }
  } finally {
    URL.createObjectURL = createObjectURL
    HTMLAnchorElement.prototype.click = click
  }
})()`, true)
check('深色主题导出的 SVG 图面和留白均为白底', exported.svgWhite)
check('深色主题导出的 PNG 图面和留白均为白底', exported.pngWhite)
await toggleTheme()

const realErrors = page.events.filter(e => !/favicon/i.test(e))
check('无控制台错误 / 异常 / 加载失败', realErrors.length === 0, realErrors.slice(0, 5).join(' | '))

console.log(`\n结果：${passed} 通过 / ${failed} 失败`)
page.close()
process.exit(failed ? 1 : 0)
