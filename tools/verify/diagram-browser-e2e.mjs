/** Run with run-engineering-suite.cjs. Uses only a disposable local project. */
import assert from 'node:assert/strict'
import { connect, waitFor, sleep } from './cdp-client.mjs'
const url = process.env.APP_URL
assert.equal(new URL(url).hostname, '127.0.0.1')
const page = await connect()
const run = (fn, arg) => page.evaluate('(' + fn.toString() + ')(' + JSON.stringify(arg ?? null) + ')', true)
let token, project
async function api(path, body) {
  const res = await fetch(url + 'api/' + path, {
    method: body ? 'POST' : 'GET',
    headers: { 'Content-Type': 'application/json', 'X-Scofen-Session': 'diagram-browser-test',
      ...(token && { Authorization: 'Bearer ' + token }), ...(project && { 'X-Scofen-Project': project }) },
    body: JSON.stringify(body),
  })
  if (!res.ok) throw Error(path + ' ' + res.status + ' ' + (await res.text()).slice(0,180))
  return res.json()
}
async function click(css) {
  const hit = await run(s => {
    const el = document.querySelector(s)
    if (!el || el.disabled) return null
    el.scrollIntoView({block:'nearest', inline:'nearest'})
    const r = el.getBoundingClientRect()
    const x = r.left + r.width/2, y = r.top + r.height/2
    return el.contains(document.elementFromPoint(x,y)) ? {x,y} : null
  }, css)
  assert(hit, 'Button not reachable: ' + css)
  for (const type of ['mouseMoved','mousePressed','mouseReleased']) {
    await page.call('Input.dispatchMouseEvent', {type, ...hit, button:'left', clickCount:1})
  }
  await sleep(80)
}
async function change(selector, value) {
  await run(([css,text]) => {
    const el = document.querySelector(css)
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), 'value').set.call(el, text)
    el.dispatchEvent(new Event(el.tagName === 'SELECT' ? 'change' : 'input', {bubbles:true}))
  }, [selector, value])
  await sleep(80)
}
const charts = '.tree-head-tab:nth-child(2)'
const search = '.dc-search input'
const view = '.dc-toolbar select'
const rows = () => page.evaluate('document.querySelectorAll(".dc-list .chart-item").length')
const selected = () => page.evaluate('document.querySelector(".dc-list .chart-item.active")?.dataset.diagramId')
async function shot(name) {
  const clip = await run(() => {
    const {x,y,width,height} = document.querySelector('.tree').getBoundingClientRect()
    return {x,y,width,height,scale:1}
  })
  const {data} = await page.call('Page.captureScreenshot', {format:'png',clip})
  const {writeFileSync} = await import('node:fs')
  writeFileSync(process.env.SCOFEN_SHOTS + '/catalog-' + name + '.png', Buffer.from(data,'base64'))
}
try {
  const auth = await api('auth/login', {username:'scofen', password:process.env.SCOFEN_PASSWORD})
  token = auth.token
  const spaceCode = (await api('workspaces')).spaces.find(s => s.kind === 'personal').code
  project = (await api('workspaces/projects', {spaceCode, name:'模型浏览器测试'})).id
  const model = await api('model')
  const root = model.elements.find(e => !e.ownerId).id
  let revision = model.revision
  const command = async (type, payload) => {
    const patch = await api('commands', {type, payload, baseRevision:revision, clientCmdId:crypto.randomUUID()})
    revision = patch.revision
  }
  // Only this newly created local fixture. Drop the starter views for an exact 91-diagram set.
  for (const {id} of model.diagrams) await command('DELETE_DIAGRAM', {id})
  await command('CREATE_ELEMENTS', {elements:[
    {id:'core', type:'Package', ownerId:root, name:'核心能力'},
    {id:'delivery', type:'Package', ownerId:root, name:'交付与验证'},
  ]})
  const groups = [['pkg','软件包结构',7],['req','需求设计与追溯',15],['uc','平台交互用例',6],
    ['bdd','系统架构与核心能力',40],['act','业务协同活动',14],['stm','生命周期状态',9]]
  for (const [kind,title,n] of groups) {
    for (let i=1; i<=n; i++) {
      const chapter = String(groups.findIndex(g => g[0] === kind)).padStart(2,'0')
      const feature = ['平台与插件','工程数据与上下文','场景与可视化','计算与文档服务','性能与质量'][i%5]
      await command('CREATE_DIAGRAM', {id:kind+i, kind, name:chapter+'.'+i+' '+title+'｜'+feature,
        ownerId:i%2 ? 'core' : 'delivery', elementIds:[]})
    }
  }
  await page.call('Emulation.setDeviceMetricsOverride', {width:1920,height:1200,deviceScaleFactor:1,mobile:false})
  await page.goto(url)
  await run(s => {
    localStorage.setItem('scofen.modeler.token',s.token)
    localStorage.setItem('scofen.modeler.user',JSON.stringify(s.user))
    localStorage.setItem('scofen.modeler.locale','zh')
    localStorage.setItem('scofen.modeler.dock.left','382')
  }, auth)
  await page.goto(url + '?project=' + project + '&kind=diagram&object=req2')
  assert(await waitFor(page, '!!document.querySelector(".doc-tab.active[data-tab-id=req2]")'), 'open initial diagram')
  await click('.project-dialog > header > button')
  await click(charts)
  assert.equal(await rows(),15)
  assert.equal(await selected(),'req2')
  await shot('dark')
  await click('.dc-toolbar button[title=折叠全部]')
  assert.equal(await rows(),0)
  await change(search, '03.29 核心能力')
  assert.equal(await rows(),1)
  await click('.dc-row .dc-star')
  assert.equal(await page.evaluate('document.querySelector(".doc-tab.active").dataset.tabId'),'req2')
  await run(() => document.querySelector('.dc-search input').dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true})))
  await sleep(120)
  assert.equal(await selected(),'bdd29')
  await change(search, '')
  assert.equal(await rows(),0, 'search must not change saved expansion')
  await click('.dc-toolbar button[title=定位当前图]')
  assert.equal(await selected(),'bdd29')
  assert(await run(() => {
    const parent = document.querySelector('.dc-list').getBoundingClientRect()
    const row = document.querySelector('.chart-item.active').getBoundingClientRect()
    return row.top >= parent.top && row.bottom <= parent.bottom
  }), 'current row in viewport')
  await shot('located')
  await click('.dc-toolbar button[title=只看收藏]')
  assert.equal(await rows(),1)
  await change(search,'no-match')
  await click('.dc-empty button')
  await change(view,'name')
  assert(await page.evaluate('[...document.querySelectorAll(".chart-group-label")].some(n=>n.textContent==="03")'))
  await change(view,'package')
  assert.equal(await page.evaluate('document.querySelectorAll(".chart-group-head").length'),2)
  await change(view,'list')
  assert.equal(await rows(),91)
  await change(view,'type')
  await click('.dc-toolbar button[title=展开全部]')
  assert.equal(await rows(),91)
  await click('.dc-toolbar button[title=折叠全部]')
  await click('.doc-tab[data-tab-id=req2]')
  assert.equal(await selected(),'req2')
  await click('.theme-switch')
  await run(() => document.querySelector('.workspace').style.setProperty('--dock-left','200px'))
  await sleep(150)
  assert(await run(() => ['.dc-toolbar','.dc-list','.dc-search'].every(s => {
    const e = document.querySelector(s)
    return e.scrollWidth <= e.clientWidth + 1
  })), '200px dock overflow')
  await shot('light')
  await run(() => document.querySelector('.workspace').style.setProperty('--dock-left','382px'))
  await shot('wide-light')
  await run(() => document.querySelector('.chart-item.active').dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,clientX:120,clientY:300})))
  await sleep(100)
  await run(() => [...document.querySelectorAll('.context-menu button')].find(b => b.textContent === '树上高亮').click())
  assert(await waitFor(page,'!!document.querySelector(".tree-row.diagram.selected[data-tree-id=req2]")'))
  await click(charts)
  await click('.dc-toolbar button[title=只看收藏]')
  assert.equal(await rows(),1)
  await click('.locale-switch button:last-child')
  assert.equal(await page.evaluate('document.querySelector(".dc-search input").placeholder'),'Find diagrams…')
  assert.equal((await api('model')).revision,revision)
  assert.deepEqual(page.events.filter(e => e.startsWith('exception:')), [])
  console.log('PASS diagram browser: 91 diagrams, grouping, search, favorites, navigation, themes, 200px, English, revision')
} finally { page.close() }
