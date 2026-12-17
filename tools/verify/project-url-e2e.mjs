/** Run via run-engineering-suite.cjs against its disposable local server. */
import assert from 'node:assert/strict'
import { connect, waitFor } from './cdp-client.mjs'

const app = new URL(process.env.APP_URL)
assert.equal(app.hostname, '127.0.0.1')
let token
async function api(path, body, project) {
  const response = await fetch(new URL('api/' + path, app), {
    method: body ? 'POST' : 'GET',
    headers: {
      'Content-Type': 'application/json',
      ...(token && { Authorization: 'Bearer ' + token }),
      ...(project && { 'X-Scofen-Project': project }),
    },
    body: JSON.stringify(body),
  })
  assert.ok(response.ok, path + ' ' + response.status)
  return response.json()
}

const session = await api('auth/login', { username: 'scofen', password: process.env.SCOFEN_PASSWORD })
token = session.token
const spaceCode = (await api('workspaces')).spaces.find(s => s.kind === 'personal').code
const first = await api('workspaces/projects', { spaceCode, name: '来源项目' })
const second = await api('workspaces/projects', { spaceCode, name: '目标项目' })
const model = await api('model', undefined, first.id)
await api('commands', {
  type: 'CREATE_DIAGRAM', baseRevision: model.revision, clientCmdId: crypto.randomUUID(),
  payload: { id: 'source-view', name: '来源图', kind: 'req', ownerId: model.elements.find(e => !e.ownerId).id, elementIds: [] },
}, first.id)

const page = await connect()
const run = (fn, arg) => page.evaluate('(' + fn + ')(' + JSON.stringify(arg ?? null) + ')')
const current = () => page.evaluate('localStorage.getItem("scofen.modeler.project")')
const url = async () => new URL(await page.evaluate('location.href'))
const opened = async name => assert.ok(await waitFor(page,
  'document.querySelector(".project-switch strong")?.textContent === ' + JSON.stringify(name), 100, 100), name)
async function click(selector) {
  const node = 'document.querySelector(' + JSON.stringify(selector) + ')'
  assert.ok(await waitFor(page, node + ' && !' + node + '.disabled', 60, 100), selector)
  await page.evaluate(node + '.click()')
}
async function checkProject(id) {
  const link = await url()
  assert.equal(link.pathname, app.pathname)
  assert.deepEqual(link.searchParams.getAll('project'), [id])
  for (const key of ['object', 'kind', 'baseline']) assert.ok(!link.searchParams.has(key), key)
  assert.equal(link.searchParams.get('source'), '测试')
  assert.equal(link.hash, '#workspace')
  assert.equal(await current(), id)
}

try {
  await page.goto(app.href)
  await run(auth => {
    localStorage.setItem('scofen.modeler.token', auth.token)
    localStorage.setItem('scofen.modeler.user', JSON.stringify(auth.user))
    localStorage.setItem('scofen.modeler.locale', 'zh')
  }, session)
  const deep = new URL(app)
  deep.search = new URLSearchParams({ project: first.id, kind: 'diagram', object: 'source-view', source: '测试' })
  deep.hash = 'workspace'
  await page.goto(deep.href)
  await opened(first.name)
  assert.ok(await waitFor(page, '!!document.querySelector(".doc-tab.active[data-tab-id=source-view]")'))
  await click('.project-dialog > header button')
  assert.equal((await url()).href, deep.href, 'Opening the shared diagram must preserve its link')
  const length = await page.evaluate('history.length')
  await click('.project-switch')
  await click('.pp-project-row:has([data-project-delete="' + second.id + '"]) .pp-project')
  await opened(second.name)
  await checkProject(second.id)
  assert.equal(await page.evaluate('history.length'), length)
  // A second tab can change the shared localStorage value before this tab reloads.
  await run(id => localStorage.setItem('scofen.modeler.project', id), first.id)
  await page.call('Page.reload', { ignoreCache: true })
  assert.ok(await waitFor(page, 'performance.getEntriesByType("navigation")[0]?.type === "reload"'))
  await opened(second.name)
  await checkProject(second.id)
  assert.ok(!await page.evaluate('!!document.querySelector(".project-dialog")'))
  console.log('PASS — project switch and hard reload keep the target project without a stale object or review panel')

  await click('.project-switch')
  await click('.pp-head button')
  await click('.space-project-row:has([data-project-delete="' + first.id + '"]) .space-project')
  await opened(first.name)
  await checkProject(first.id)
  console.log('PASS — the workspace drawer also synchronizes the address')

  const revision = (await api('model', undefined, first.id)).revision
  const baseline = await api('project/baselines', { name: '来源版本', notes: '', revision }, first.id)
  deep.searchParams.set('baseline', baseline.id)
  await page.goto(deep.href)
  assert.ok(await waitFor(page, 'document.querySelector(\'[aria-label="已发布基线"]\')?.value === ' + JSON.stringify(baseline.id)))
  assert.equal((await url()).href, deep.href)
  await click('.project-dialog > header button')
  console.log('PASS — opening a valid baseline link preserves and loads that version')

  await click('.project-switch')
  await click('.pp-space-group:has(.space-glyph.personal) .pp-space-title button')
  const input = 'input[placeholder*="制动系统模型"]'
  assert.ok(await waitFor(page, '!!document.querySelector(' + JSON.stringify(input) + ')'))
  await run(selector => {
    const el = document.querySelector(selector)
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, '新建项目验证')
    el.dispatchEvent(new Event('input', { bubbles: true }))
  }, input)
  await click('.modal:has(' + input + ') .modal-actions button.primary')
  await opened('新建项目验证')
  const created = await current()
  assert.notEqual(created, first.id)
  await checkProject(created)
  await click('.project-switch')
  await click('.pp-project-del[data-project-delete="' + created + '"]')
  await click('[data-confirm="delete-project"]')
  assert.ok(await waitFor(page, 'localStorage.getItem("scofen.modeler.project") !== ' + JSON.stringify(created)))
  await checkProject(await current())
  console.log('PASS — create and delete update the address')

  deep.searchParams.set('project', created)
  deep.searchParams.set('baseline', 'old-version')
  await page.goto(deep.href)
  assert.ok(await waitFor(page, '!!document.querySelector(".project-switch strong") && localStorage.getItem("scofen.modeler.project") !== ' + JSON.stringify(created)))
  await checkProject(await current())
  assert.ok(!await page.evaluate('!!document.querySelector(".project-dialog")'))
  assert.ok(!page.events.some(event => event.startsWith('exception:')), page.events.join('\n'))
  console.log('PASS — an unavailable project falls back without carrying its baseline or diagram')
} catch (error) {
  await page.screenshot('project-url-failure')
  throw error
} finally {
  page.close()
}
