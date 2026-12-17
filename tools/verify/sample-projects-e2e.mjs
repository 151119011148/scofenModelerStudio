/** Run against an isolated memory workspace with SCOFEN_TEST_SEED_DEMO=0. */
import assert from 'node:assert/strict'
import { connect, waitFor, sleep } from './cdp-client.mjs'

const app = new URL(process.env.APP_URL)
assert.ok(['localhost', '127.0.0.1'].includes(app.hostname))
const session = await fetch(new URL('api/auth/login', app), {
  method: 'POST', headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ username: 'scofen', password: process.env.SCOFEN_PASSWORD }),
}).then(r => r.json())
const api = async (path, project = '') => {
  const response = await fetch(new URL('api/' + path, app), {
    headers: { Authorization: 'Bearer ' + session.token, 'X-Scofen-Project': project },
  })
  assert.ok(response.ok, path + ' ' + response.status)
  return response.json()
}
const list = async () => (await api('workspaces')).spaces.flatMap(space => space.projects)
assert.equal((await list()).length, 0, 'Run with SCOFEN_TEST_SEED_DEMO=0')
const page = await connect()
const el = selector => 'document.querySelector(' + JSON.stringify(selector) + ')'
const until = async exp => assert.ok(await waitFor(page, '!!(' + exp + ')', 80, 100), exp)
const click = async selector => {
  const target = el(selector)
  await until(target + ' && !' + target + '.disabled')
  await page.evaluate(target + '.click()')
}
const change = async (selector, value) => {
  await page.evaluate(`(() => {
    const field = ${el(selector)}
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(field), 'value').set.call(field, ${JSON.stringify(value)})
    field.dispatchEvent(new Event(field.tagName==='SELECT'?'change':'input',{bubbles:true}))
  })()`)
}
const openPicker = async () => { if (!await page.evaluate('!!' + el('.project-popover'))) await click('.project-switch') }
try {
  await page.call('Emulation.setDeviceMetricsOverride', { width: 1380, height: 900, deviceScaleFactor: 1, mobile: false })
  await page.goto(app.href)
  await page.evaluate(`localStorage.setItem('scofen.modeler.token', ${JSON.stringify(session.token)});
    localStorage.setItem('scofen.modeler.user', ${JSON.stringify(JSON.stringify(session.user))});`)
  await page.goto(app.href + '?project=project-vehicle&kind=diagram&object=d-req')
  await until(el('.samples-home .sample-paper svg'))
  await page.screenshot('home')
  await click('.sample-zoom button:last-child')
  await until(el('.sample-paper') + '.scrollWidth > ' + el('.sample-paper') + '.clientWidth')
  await click('.sample-zoom button:nth-child(2)')
  await until(el('.sample-paper') + '.scrollWidth === ' + el('.sample-paper') + '.clientWidth')
  await until('!location.search.includes("project=")')
  const catalog = await api('workspaces/examples')
  assert.deepEqual(catalog.map(item => [item.id, item.diagrams.length]), [['saas', 69], ['civil615', 11]])
  assert.equal(await page.evaluate('document.querySelectorAll(".sample-item").length'), 2)
  await change('.sample-list input', '615')
  await until('document.querySelectorAll(".sample-item").length===1 && ' + el('[data-sample-copy=civil615]:not(:disabled)'))
  await change('.sample-list input', '')
  let drawn = 0, templates = 0
  for (const item of catalog) {
    await click('[data-sample-id=' + item.id + ']')
    await until(el('[data-sample-copy=' + item.id + ']:not(:disabled)'))
    const preview = await api('workspaces/examples/' + item.id)
    assert.equal(preview.diagrams.length, item.diagrams.length)
    for (const [i, diagram] of preview.diagrams.entries()) {
      await change('.sample-tools select', String(i))
      const selected = el('.sample-tools select') + '.selectedIndex === ' + i
      if (diagram.elementIds.length || diagram.relationshipIds.length) {
        const svg = el('.sample-paper svg.project-diagram-preview')
        await until(selected + ' && ' + svg + '?.getAttribute("aria-label") === ' + JSON.stringify(diagram.name)
          + ' && ' + svg + '.getBoundingClientRect().width > 100')
        drawn++
      } else {
        await until(selected + ' && ' + el('.sample-template strong') + '?.textContent === ' + JSON.stringify(diagram.name))
        templates++
      }
      if (i === 0) await page.screenshot(item.id)
    }
  }
  assert.deepEqual([drawn, templates], [70, 10])
  assert.equal((await list()).length, 0)
  console.log('PASS 2 examples, 70 previews, 10 blank templates, search and no writes')
  await change('.sample-tools select', '0')
  await until(el('.sample-paper svg'))
  await click('[data-sample-copy=civil615]')
  await until(el('.project-create'))
  await change('.project-create select', 'team')
  await change('.project-create input', '民机架构练习')
  await page.screenshot('copy')
  await click('.project-create [type=submit]')
  await until(el('.project-switch strong') + '?.textContent==="民机架构练习" && ' + el('.doc-tab.active[data-tab-id=d-615-architecture]'))
  const projects = await list()
  assert.equal(projects.length, 1)
  const id = projects[0].id
  assert.equal(projects[0].spaceCode, 'team')
  assert.ok(projects[0].deletable && projects[0].grant.canEdit)
  const civil = await api('model', id)
  assert.equal(civil.diagrams.length, 11)
  assert.equal(civil.diagrams.filter(d => !d.elementIds.length).length, 10)
  assert.equal(civil.notations.length, 73)
  assert.equal(await page.evaluate("new URL(location.href).searchParams.get('project')"), id)
  await openPicker()
  await click('[data-open-samples=picker]')
  await until(el('dialog.samples .sample-paper svg'))
  await click('dialog.samples [data-sample-id=saas]')
  await until(el('dialog.samples [data-sample-copy=saas]:not(:disabled)'))
  await page.screenshot('gallery')
  await page.call('Emulation.setDeviceMetricsOverride', { width: 690, height: 760, deviceScaleFactor: 1, mobile: false })
  await sleep(150)
  assert.ok(await page.evaluate(el('dialog.samples') + '.scrollWidth <= ' + el('dialog.samples') + '.clientWidth'))
  await page.screenshot('compact')
  await page.call('Emulation.setDeviceMetricsOverride', { width: 1380, height: 900, deviceScaleFactor: 1, mobile: false })
  await page.call('Input.dispatchKeyEvent', {type: 'keyDown', key:'Escape', code:'Escape', windowsVirtualKeyCode:27})
  await page.call('Input.dispatchKeyEvent', {type: 'keyUp', key:'Escape', code:'Escape', windowsVirtualKeyCode:27})
  await until('!' + el('dialog.samples'))
  await click('[data-open-samples=toolbar]')
  await until(el('dialog.samples .sample-paper svg'))
  await click('dialog.samples .sample-heading button')
  await click('.mb-item .mb-btn')
  await click('.mb-drop .mb-entry:nth-child(2)')
  await until(el('dialog.samples .sample-paper svg'))
  await click('dialog.samples .sample-heading button')
  assert.equal((await list()).length, 1)
  await page.goto(app.href + '?project=' + id)
  await until(el('.project-switch strong') + '?.textContent==="民机架构练习"')
  await openPicker()
  await click('[data-project-delete="' + id + '"]')
  await click('[data-confirm=delete-project]')
  await until(el('.samples-home .sample-paper svg'))
  assert.equal((await list()).length, 0)
  await click('.samples-home .sample-heading button')
  await until(el('.project-create'))
  await change('.project-create input', '空白练习')
  await click('.project-source button')
  await click('dialog.samples [data-sample-copy=saas]')
  assert.equal(await page.evaluate(el('.project-create input') + '.value'), '空白练习')
  await click('.project-source button:last-child')
  await click('.project-create [type=submit]')
  await until(el('.project-switch strong') + '?.textContent==="空白练习"')
  const blank = (await list())[0]
  assert.equal(blank.spaceCode, 'personal')
  assert.ok((await api('model', blank.id)).diagrams.every(d => d.elementIds.length === 0))
  await click('[data-open-samples=toolbar]')
  await until(el('dialog.samples [data-sample-copy=saas]:not(:disabled)'))
  await change('dialog.samples .sample-tools select', '1')
  await until(el('dialog.samples .sample-tools select') + '.selectedIndex === 1')
  await click('dialog.samples [data-sample-copy=saas]')
  await until(el('.project-create'))
  await change('.project-create input', '商业化平台练习')
  await click('.project-create [type=submit]')
  await until(el('.doc-tab.active[data-tab-id=md-d1]'))
  const saasCopy = (await list()).find(project => project.name === '商业化平台练习')
  const saas = await api('model', saasCopy.id)
  assert.equal(saas.diagrams.length, 69)
  assert.equal(saas.elements.length, 3238)
  assert.equal(saas.relationships.length, 1259)
  assert.equal(saas.notations.length, 1016)
  await sleep(200)
  assert.ok(!page.events.some(event => event.startsWith('exception:')), page.events.join('\n'))
  console.log('PASS copy, team ownership, cancel, reload, delete last project and blank creation')
} catch (error) {
  await page.screenshot('failure')
  console.log(page.events.slice(-5))
  throw error
} finally { page.close() }
