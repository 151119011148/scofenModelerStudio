/** Run via tools/verify/run-engineering-suite.cjs with the unpacked APK's web/ assets. */
import assert from 'node:assert/strict'
import {connect, waitFor, sleep} from '../tools/verify/cdp-client.mjs'

const url = process.env.APP_URL
assert.equal(new URL(url).hostname, '127.0.0.1')
const page = await connect()
const run = (fn, arg) => page.evaluate('(' + fn.toString() + ')(' + JSON.stringify(arg ?? null) + ')', true)
async function size(width, height) {
  await page.call('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: true })
  await sleep(300)
}
async function tap(selector) {
  const point = await run(selector => {
    const el = document.querySelector(selector)
    if (!el) return
    el.scrollIntoView({block: 'nearest', inline: 'nearest'})
    const r = el.getBoundingClientRect()
    const x = r.x + r.width/2, y = r.y + r.height/2
    return el.contains(document.elementFromPoint(x,y)) ? {x,y} : null
  }, selector)
  assert(point, 'not tappable: ' + selector)
  await page.call('Input.dispatchTouchEvent', {type:'touchStart',touchPoints:[point]})
  await page.call('Input.dispatchTouchEvent', {type:'touchEnd',touchPoints:[]})
  await sleep(200)
}
async function canvas(name) {
  const metrics = await run(() => {
    const el = document.querySelector('.canvas > svg'), r = el.getBoundingClientRect()
    return { width:r.width, height:r.height, visible:getComputedStyle(el).visibility,
      pageWidth:document.documentElement.scrollWidth, viewport:innerWidth, bottom:r.bottom, screen:innerHeight }
  })
  console.log(name, metrics)
  await page.screenshot(name)
  assert(metrics.visible === 'visible' && metrics.width > 250 && metrics.height > 120)
  assert(metrics.pageWidth <= metrics.viewport + 1 && metrics.bottom <= metrics.screen + 1)
}
try {
  await page.call('Emulation.setTouchEmulationEnabled', {enabled:true})
  await page.call('Page.addScriptToEvaluateOnNewDocument', {source:`
    localStorage.setItem('scofen.modeler.locale', 'zh')
    window.WebSocket = class extends WebSocket {
      constructor(...args) {
        super(...args)
        this.addEventListener('open', () => { window.patchConnected = new URL(this.url).pathname.endsWith('/ws/patches') })
      }
    }`})
  await size(390,844)
  await page.goto(url)
  assert(await page.evaluate("!!document.querySelector('script[src$=\"android.js\"]')"))
  await page.screenshot('android-login')
  await run(password => {
    for (const [name,value] of [['username','scofen'],['password', password]]) {
      const el = document.querySelector('[name="scofen-admin-' + name + '"]')
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(el,value)
      el.dispatchEvent(new Event('input',{bubbles:true}))
    }
  }, process.env.SCOFEN_PASSWORD)
  await tap('.auth-submit')
  assert(await waitFor(page, '!!document.querySelector(".canvas > svg .node")', 70, 150), 'Login / diagram')
  await canvas('android-portrait')
  await tap('#mobile-panes [data-pane=model]')
  await tap('.tree-head-tab:nth-child(2)')
  await page.screenshot('android-model')
  await tap('.chart-item[data-diagram-id]:not(.active)')
  await canvas('android-diagram')
  await tap('#mobile-panes [data-pane=tools]')
  assert(await page.evaluate("getComputedStyle(document.querySelector('.toolbox')).visibility === 'visible'"))
  assert(await page.evaluate('modelerBack()'))
  await tap('.mb-btn')
  assert(await page.evaluate("!!document.querySelector('.mb-entry')"))
  await page.screenshot('android-menu')
  assert(await page.evaluate('modelerBack()'))
  // Emulate the native end of the document picker channel. Export through the real SVG button.
  await run(() => {
    const pair = new MessageChannel()
    pair.port1.onmessage = ({data}) => {
      if (data.startsWith('save:')) { window.filename = data.slice(5); window.payload = '' }
      else if (data === 'done') { window.saved = true; pair.port1.postMessage('saved'); return }
      else if (data === 'abort') { window.saved = false; return }
      else window.payload += atob(data)
      pair.port1.postMessage('next')
    }
    window.dispatchEvent(new MessageEvent('message', {data:'modeler.documents',ports:[pair.port2]}))
  })
  await tap('.tb-icons button:last-child')
  assert(await waitFor(page,"window.saved && filename.endsWith('.svg') && payload.includes('<svg')", 40, 100), 'SVG download')
  await size(844,390)
  await canvas('android-landscape')
  await tap('.project-switch')
  await page.screenshot('android-picker')
  assert(await page.evaluate('modelerBack()'))
  await size(1280,800)
  await canvas('android-tablet')
  assert(await page.evaluate("!document.querySelector('#mobile-panes').offsetWidth && !!document.querySelector('.sb-online.up')"))
  assert(await page.evaluate("window.patchConnected"), 'WebSocket handshake')
  assert.deepEqual(page.events.filter(e=>e.startsWith('exception:')), [])
  console.log('PASS mobile login, models, tools, menu, export, rotation, tablet, ws')
} finally { page.close() }
