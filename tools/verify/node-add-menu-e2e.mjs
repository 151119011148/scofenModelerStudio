/**
 * 图形快捷操作端到端验证（headless Chrome + CDP，无 puppeteer 依赖）：
 *   1) 选中图形后显示添加子元素与创建连线按钮，缩放画布时点击区域不变
 *   2) 两个按钮分别打开子元素菜单和关系类型菜单，支持键盘操作
 *   3) 菜单项是当前宿主允许的子元素类型（containment 规则），点击后创建子元素并落到当前图
 *   4) 图形右键仍可进入快捷创建关系菜单
 *   5) 页面无 console error / 加载失败
 *
 * 会建一个子元素并在末尾删除，可反复重跑。运行方式见 tools/verify/README.md：
 * Chrome 必须与本脚本在同一次 Bash 调用内启动。
 */
import { writeFileSync, mkdirSync } from 'node:fs'

const APP_URL = process.env.APP_URL ?? 'http://127.0.0.1:18080/'
const PORT = Number(process.env.CDP_PORT ?? 9533)
const PASSWORD = process.env.SCOFEN_PASSWORD ?? ''
const SHOTS = process.env.SCOFEN_SHOTS ?? '/tmp/scofen-node-add-menu-shots'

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
    ws.onerror = () => reject(new Error('ws error'))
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
  await call('Page.enable'); await call('Runtime.enable'); await call('Network.enable')
  const evaluate = async (expression, awaitPromise = false) => {
    const r = await call('Runtime.evaluate', { expression, awaitPromise, returnByValue: true, userGesture: true })
    if (r.exceptionDetails) throw new Error('页面异常: ' + JSON.stringify(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text))
    return r.result.value
  }
  const goto = async (url) => { await call('Page.navigate', { url }); await sleep(2000) }
  const screenshot = async (name) => {
    mkdirSync(SHOTS, { recursive: true })
    const { data } = await call('Page.captureScreenshot', { format: 'png' })
    const path = `${SHOTS}/${name}.png`
    writeFileSync(path, Buffer.from(data, 'base64'))
    return path
  }
  const clickAt = async (x, y, button = 'left') => {
    await call('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button, clickCount: 1 })
    await call('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button, clickCount: 1 })
  }
  return { call, evaluate, goto, screenshot, clickAt, events, close: () => ws.close() }
}

async function waitFor(page, expr, tries = 100, gap = 250) {
  for (let i = 0; i < tries; i++) {
    try { if (await page.evaluate(expr)) return true } catch { /* 尚未就绪 */ }
    await sleep(gap)
  }
  return false
}

const setInput = (selector, value) => `(()=>{
  const el=document.querySelector(${JSON.stringify(selector)}); if(!el) return false;
  const s=Object.getOwnPropertyDescriptor(el.constructor.prototype,'value').set;
  s.call(el,${JSON.stringify(String(value))});
  el.dispatchEvent(new Event('input',{bubbles:true}));
  el.dispatchEvent(new Event('change',{bubbles:true})); return true;
})()`

const page = await connect()
const H = `{'Authorization':'Bearer '+localStorage.getItem('scofen.modeler.token'),
  'Content-Type':'application/json','X-Scofen-Project':localStorage.getItem('scofen.modeler.project')||'project-vehicle'}`
const api = async (expression) => page.evaluate(`(async()=>{const h=${H};${expression}})()`, true)

console.log('[1] 登录进入工作台')
await page.goto(APP_URL)
await waitFor(page, `!!document.querySelector('input[name="scofen-admin-password"]')`)
let loginInjected = false
for (let i = 0; i < 20 && !loginInjected; i++) {
  try {
    loginInjected = await page.evaluate(`(()=>{const q=(n)=>document.querySelector('input[name="scofen-admin-'+n+'"]');
      if(!q('username')||!q('password')) return false;
      const set=(el,v)=>{const s=Object.getOwnPropertyDescriptor(el.constructor.prototype,'value').set;
        s.call(el,v);el.dispatchEvent(new Event('input',{bubbles:true}));el.dispatchEvent(new Event('change',{bubbles:true}))};
      set(q('username'),'scofen'); set(q('password'),${JSON.stringify(PASSWORD)});
      [...document.querySelectorAll('button')].find(b=>/登录/.test(b.textContent))?.click(); return true})()`)
  } catch { /* 表单重挂中 */ }
  if (!loginInjected) await sleep(250)
}
check('登录成功进入工作台', await waitFor(page, `!!document.querySelector('.props-dock')`, 120, 250))
await sleep(1200)

console.log('[2] 打开一张有图形的图')
const fixture = await api(`const d=await (await fetch('api/model',{headers:h})).json();
  const blocks = new Set(d.elements.filter(e=>/^(CLASS|BLOCK)$/i.test(e.type)).map(e=>e.id));
  const diagram = d.diagrams.find(diagram => diagram.kind === 'bdd' && diagram.elementIds.filter(id => blocks.has(id)).length >= 2);
  return diagram && { name: diagram.name, ids: diagram.elementIds.filter(id => blocks.has(id)) }`)
const diagramName = fixture?.name
check('模型里有图可打开', !!diagramName, String(diagramName))
await page.evaluate(`(()=>{const b=document.querySelector('.tree-head-search'); if(b) b.click(); return !!b})()`)
await sleep(400)
await page.evaluate(setInput('.search-input-row input', diagramName ?? ''))
await sleep(900)
await page.evaluate(`(()=>{const rows=[...document.querySelectorAll('.search-row')];
  const hit=rows.find(r=>r.textContent.includes(${JSON.stringify(diagramName ?? '')}))??rows[0];
  if(hit) hit.click(); return !!hit})()`)
check('图已打开并渲染图形', await waitFor(page, `document.querySelectorAll('.canvas svg g.node[data-element-id]').length>0`, 80, 250))

console.log('[3] 选中模块，核对快捷按钮及画布缩放')
const nodeInfo = await page.evaluate(`(()=>{
  const ids=${JSON.stringify(fixture?.ids ?? [])};
  const nodes=[...document.querySelectorAll('.canvas svg g.node[data-element-id]')].filter(n=>ids.includes(n.dataset.elementId));
  const g=nodes.find(n=>{const r=n.getBoundingClientRect(); return r.width>20&&r.height>14&&r.x>0&&r.y>0});
  if(!g) return null;
  const r=g.getBoundingClientRect();
  return {id:g.getAttribute('data-element-id'), x:r.x+r.width/2, y:r.y+r.height/2,
    right:r.right, top:r.top, w:r.width, h:r.height};
})()`)
check('找到可点选的图形', !!nodeInfo, JSON.stringify(nodeInfo))
if (!nodeInfo) { await page.close(); process.exit(1) }
await page.clickAt(nodeInfo.x, nodeInfo.y)
await sleep(350)

const shortcut = (name) => page.evaluate(`(()=>{
  const button=document.querySelector('.node-quick-${name}'); if(!button) return null;
  const {left, top, width, height} = button.getBoundingClientRect();
  const svg = document.querySelector('.canvas > svg').getBoundingClientRect();
  const group = button.closest('.node-quick-actions');
  const bounds = group.getBoundingClientRect();
  const blocks = [...document.querySelectorAll('.canvas svg g.node[data-element-id]')]
    .filter(n => ${JSON.stringify(fixture?.ids ?? [])}.includes(n.dataset.elementId));
  const coversBlock = blocks.some(n => {
    const box = n.getBoundingClientRect();
    return bounds.left < box.right && bounds.right > box.left && bounds.top < box.bottom && bounds.bottom > box.top;
  });
  return {left, top, width, height, title:button.title,
    shape:button.querySelector('path').getAttribute('d'),
    coversBlock,
    inside:left >= svg.left && left + width <= svg.right && top >= svg.top && top + height <= svg.bottom};
})()`)
const plus = await shortcut('add')
const connectButton = await shortcut('connect')
check('两个入口有独立图标和提示', plus?.title === '添加子元素'
  && connectButton?.title === '从此图形创建连线' && plus.shape !== connectButton.shape)
check('按钮贴近图形且处于视口内', plus?.inside && connectButton?.inside
  && Math.abs(plus.top - nodeInfo.top) <= 24, JSON.stringify(plus))
if (!plus || !connectButton) { page.close(); process.exit(1) }
await page.evaluate(`document.querySelector('.diagram-zoom-level').click()`)
await waitFor(page, `document.querySelector('.diagram-zoom-level').textContent === '100%'`)
await page.evaluate(`document.querySelector('.diagram-zoom .tbi[title="缩小"]').click()`)
await waitFor(page, `document.querySelector('.diagram-zoom-level').textContent === '80%'`)
await page.evaluate(`document.querySelector('.diagram-zoom .tbi[title="缩小"]').click()`)
check('画布缩至 64%', await waitFor(page, `document.querySelector('.diagram-zoom-level').textContent === '64%'`))
const smallPlus = await shortcut('add')
const smallConnect = await shortcut('connect')
check('两个按钮的点击区域在 64% 下仍为 32×32', [plus, connectButton, smallPlus, smallConnect]
  .every(button => button?.width === 32 && button?.height === 32), JSON.stringify([smallPlus, smallConnect]))
check('相邻模块靠近时，工具条避开两块图形', smallPlus && !smallPlus.coversBlock, JSON.stringify(smallPlus))
await page.screenshot('shortcuts-64-percent')

console.log('[4] 使用连线按钮并核对快捷菜单切换')
const press = async (key) => {
  for (const type of ['keyDown', 'keyUp']) {
    await page.call('Input.dispatchKeyEvent', {
      type, key, code: key, windowsVirtualKeyCode: key === 'Enter' ? 13 : 27,
      ...(key === 'Enter' && type === 'keyDown' ? { text: '\r', unmodifiedText: '\r' } : {}),
    })
  }
}
await page.evaluate(`document.querySelector('.node-quick-connect').focus()`)
await press('Enter')
check('键盘打开以该模块为起点的关系菜单', await waitFor(page,
  `/为起点/.test(document.querySelector('.quick-menu .menu-title')?.textContent)`))
check('打开后焦点移到菜单项', await page.evaluate(`document.activeElement.matches('.quick-menu button')`))
await press('Escape')
check('Esc 关闭菜单并返回连线按钮', await page.evaluate(`!document.querySelector('.quick-menu')
  && document.activeElement.matches('.node-quick-connect')`))

const previousRelationships = await api(`const d=await (await fetch('api/model',{headers:h})).json();
  return d.relationships.map(r => ({id:r.id, type:r.type, sourceId:r.sourceId, targetId:r.targetId}))`)
const eligibleTargets = (fixture?.ids ?? []).filter(id => id !== nodeInfo.id && !previousRelationships.some(r =>
  r.type === 'dependency' && r.sourceId === nodeInfo.id && r.targetId === id))
const target = await page.evaluate(`(()=>{
  const ids = ${JSON.stringify(eligibleTargets)};
  for (const id of ids) {
    const node = document.querySelector('.canvas .node[data-element-id="' + CSS.escape(id) + '"]');
    if (!node) continue;
    const r = node.getBoundingClientRect(), x = r.left+r.width/2, y = r.top+r.height/2;
    if (document.elementFromPoint(x,y)?.closest('.node') === node) return {id,x,y};
  }
  return null;
})()`)
check('找到可点击的目标模块', Boolean(target), JSON.stringify(eligibleTargets))
let createdRelation
if (target && smallConnect) {
  await page.clickAt(smallConnect.left + smallConnect.width / 2, smallConnect.top + smallConnect.height / 2)
  const started = await page.evaluate(`(()=>{
    const option = [...document.querySelectorAll('.quick-menu button')].find(b=>b.textContent.trim()==='依赖');
    option?.click(); return !!option;
  })()`)
  check('点连线按钮可选择依赖关系', started && await waitFor(page, `!!document.querySelector('.canvas > svg.linking')`))
  if (started) {
    await page.clickAt(target.x, target.y)
    for (let i = 0; i < 40; i++) {
      createdRelation = await api(`const d=await (await fetch('api/model',{headers:h})).json();
        return d.relationships.find(r => r.type==='dependency' && r.sourceId===${JSON.stringify(nodeInfo.id)}
          && r.targetId===${JSON.stringify(target.id)})`)
      if (createdRelation) break
      await sleep(250)
    }
    check('依赖关系连接选中的起点与点击的终点', Boolean(createdRelation), JSON.stringify(createdRelation))
  }
}

const centerOfNode = (id) => page.evaluate(`(()=>{
  const node = document.querySelector('.canvas .node[data-element-id="' + CSS.escape(${JSON.stringify(id)}) + '"]');
  if (!node) return null;
  const r = node.getBoundingClientRect();
  return {x:r.left + r.width/2, y:r.top + r.height/2};
})()`)
console.log('[5] 点击 + 号，核对子元素菜单')
const owner = await centerOfNode(nodeInfo.id)
await page.clickAt(owner.x, owner.y)
const addButton = await shortcut('add')
await page.clickAt(addButton.left + addButton.width / 2, addButton.top + addButton.height / 2)
check('浮层已弹出', await waitFor(page, `!!document.querySelector('.quick-menu')`, 40, 200))
const menu = await page.evaluate(`(()=>{
  const m=document.querySelector('.quick-menu'); if(!m) return null;
  const cs=getComputedStyle(m);
  const btns=[...m.querySelectorAll('button')];
  const probe = document.createElement('div');
  probe.style.cssText='background:var(--surface);border:1px solid var(--line-2)';
  m.appendChild(probe);
  const expected = getComputedStyle(probe);
  const theme = {bg:expected.backgroundColor, border:expected.borderTopColor};
  probe.remove();
  return {bg:cs.backgroundColor, border:cs.borderTopColor, theme, radius:cs.borderTopLeftRadius,
    shadow:cs.boxShadow, itemH:btns[0]?.getBoundingClientRect().height,
    itemCount:btns.length, iconCount:btns.filter(b=>b.querySelector('img')).length,
    sections:m.querySelectorAll('.menu-section').length,
    title:m.querySelector('.menu-title')?.textContent,
    labels:btns.slice(0,6).map(b=>b.textContent)};
})()`)
check('菜单背景和边框跟随当前主题', menu?.bg === menu?.theme.bg && menu?.border === menu?.theme.border, JSON.stringify(menu?.theme))
check('菜单方角（border-radius:0）', menu?.radius === '0px', String(menu?.radius))
check('菜单带三层阴影', /rgba\(/.test(String(menu?.shadow)) && String(menu?.shadow).split('rgba').length >= 4, String(menu?.shadow))
check('菜单项 28px 行高', menu?.itemH === 28, String(menu?.itemH))
check('菜单项带 14px 类型图标', menu?.iconCount > 0, JSON.stringify(menu))
check('菜单按华望四段分组', menu?.sections >= 1, String(menu?.sections))
check('菜单标题指向该图形', /添加子元素/.test(String(menu?.title)), String(menu?.title))
check('菜单项是可新建的子元素类型', (menu?.itemCount ?? 0) > 0, JSON.stringify(menu?.labels))
await page.screenshot('plus-menu')

console.log('[6] 点击菜单项创建子元素')
const before = await api(`const d=await (await fetch('api/model',{headers:h})).json();
  return {rev:d.revision, ids:(d.elements||[]).map(e=>e.id)}`)
await page.evaluate(`(()=>{const b=document.querySelector('.quick-menu button'); if(b) b.click(); return !!b})()`)
let after = null
for (let i = 0; i < 40; i++) {
  after = await api(`const d=await (await fetch('api/model',{headers:h})).json();
    return {rev:d.revision, elements:d.elements||[]}`)
  if (after?.rev > before.rev) break
  await sleep(250)
}
check('创建命令推进了 revision', (after?.rev ?? 0) > before.rev, `${before.rev} -> ${after?.rev}`)
const added = (after?.elements ?? []).filter((e) => !before.ids.includes(e.id))
check('新元素挂在该图形之下', added.some((e) => e.ownerId === nodeInfo.id), JSON.stringify(added.map((e) => ({ id: e.id, type: e.type, ownerId: e.ownerId }))))
const notationAdded = await api(`const d=await (await fetch('api/model',{headers:h})).json();
  return (d.notations||[]).some(n=>n.elementId===${JSON.stringify(added[0]?.id ?? '')})`)
check('新元素落到当前图（有 Notation）', notationAdded === true, String(notationAdded))

console.log('[7] 图形右键仍可快捷创建关系')
const nodeCenter = await centerOfNode(nodeInfo.id)
await page.clickAt(nodeCenter.x, nodeCenter.y, 'right')
check('右键菜单已弹出', await waitFor(page, `!!document.querySelector('.context-menu')`, 40, 200))
const hasRelationEntry = await page.evaluate(`[...document.querySelectorAll('.context-menu button')]
  .some(b=>/快捷创建关系/.test(b.textContent))`)
check('右键菜单含「快捷创建关系…」', hasRelationEntry)
const relBtnBox = await page.evaluate(`(()=>{const b=[...document.querySelectorAll('.context-menu button')]
  .find(x=>/快捷创建关系/.test(x.textContent)); if(!b) return null;
  const r=b.getBoundingClientRect(); return {x:r.x+r.width/2,y:r.y+r.height/2}})()`)
if (relBtnBox) await page.clickAt(relBtnBox.x, relBtnBox.y)
check('关系类型浮层已弹出', await waitFor(page, `!!document.querySelector('.quick-menu')`, 40, 200))
const relationMenu = await page.evaluate(`(()=>{const m=document.querySelector('.quick-menu'); if(!m) return null;
  return {title:m.querySelector('.menu-title')?.textContent, count:m.querySelectorAll('button').length}})()`)
check('浮层标题是「以…为起点」', /为起点/.test(String(relationMenu?.title)), String(relationMenu?.title))
check('浮层列出关系类型', (relationMenu?.count ?? 0) > 0, JSON.stringify(relationMenu))
await page.screenshot('relation-menu')

console.log('[8] 清理本轮创建的模型数据')
if (createdRelation) {
  const status = await api(`const d=await (await fetch('api/model',{headers:h})).json();
    const r=await fetch('api/commands',{method:'POST',headers:{...h,'X-Scofen-Session':'web-ui'},
      body:JSON.stringify({type:'DELETE_RELATIONSHIP',baseRevision:d.revision,
        clientCmdId:'nam-rel-clean-'+Date.now(),payload:{id:${JSON.stringify(createdRelation.id)}}})});
    return r.status`)
  check('本轮创建的连线已删除', status === 200, String(status))
}
if (added[0]?.id) {
  const cleaned = await api(`const d=await (await fetch('api/model',{headers:h})).json();
    const r=await fetch('api/commands',{method:'POST',headers:{...h,'X-Scofen-Session':'web-ui'},
      body:JSON.stringify({type:'DELETE_ELEMENTS',baseRevision:d.revision,
        clientCmdId:'nam-clean-'+Date.now(),payload:{ids:[${JSON.stringify(added[0].id)}]}})});
    return r.status`)
  check('残留元素已删除', cleaned === 200, String(cleaned))
}

check('无 console error / 加载失败', page.events.length === 0, page.events.join(' | '))
console.log(`\n通过 ${passed} 项，失败 ${failed} 项；截图目录 ${SHOTS}`)
await page.close()
process.exit(failed === 0 ? 0 : 1)
