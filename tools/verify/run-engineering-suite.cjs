/** Isolated, reproducible engineering acceptance runner. Never connects to production. */
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { pathToFileURL } = require('node:url')
const { randomBytes } = require('node:crypto')
const { spawn } = require('node:child_process')
const root = path.resolve(__dirname, '../..')
const work = process.env.SCOFEN_SHOTS || fs.mkdtempSync(path.join(os.tmpdir(), 'scofen-engineering-'))
const port = Number(process.env.SCOFEN_TEST_PORT || 18315), debugPort = Number(process.env.CDP_PORT || 9548)
const app = `http://127.0.0.1:${port}/scofen/modelerStudio/`
const password = randomBytes(20).toString('hex')
fs.mkdirSync(work, { recursive: true })
const jar = process.env.SCOFEN_AUDIT_JAR || path.join(root, 'scofen-web/target/scofen-server.jar')
const chromePath = process.env.SCOFEN_CHROME || path.join(process.env.ProgramFiles || 'C:/Program Files', 'Google/Chrome/Application/chrome.exe')
if (!fs.existsSync(jar) || !fs.existsSync(chromePath)) throw Error('Build the server JAR and set SCOFEN_CHROME to the Chrome executable before running.')
function launch(bin, args, log, env) {
  if (!log) return spawn(bin, args, { cwd: root, windowsHide: true, stdio: 'inherit', env })
  const fd = fs.openSync(path.join(work, log), 'w')
  try { return spawn(bin, args, { cwd: root, windowsHide: true, stdio: ['ignore', fd, fd], env }) } finally { fs.closeSync(fd) }
}
let java, chrome
const cleanup = () => { java?.kill(); chrome?.kill() }
process.on('SIGINT', () => { cleanup(); process.exitCode = 130 })
process.on('SIGTERM', () => { cleanup(); process.exitCode = 143 })
async function ready(url) {
  for (let i = 0; i < 150; i++) { if(java && java.exitCode!==null)throw Error("Local Java process exited; inspect java.log"); if (await fetch(url).then(r => r.ok).catch(() => false)) return; await new Promise(resolve => setTimeout(resolve, 300)) }
  throw Error('Local acceptance service did not start; inspect logs in ' + work)
}
async function run() {
  // Refuse to reuse another running service: fixtures must belong to this isolated process.
  for (const url of [app + 'actuator/health', `http://127.0.0.1:${debugPort}/json/version`]) if (await fetch(url).then(() => true).catch(() => false)) throw Error('The local acceptance port is already in use: ' + new URL(url).port)
  const database=process.env.SCOFEN_USE_TEST_MYSQL==='1'
  if(database&&!/^jdbc:mysql:\/\/127\.0\.0\.1:\d+\/scofen\?/.test(process.env.SCOFEN_TEST_MYSQL_URL||''))throw Error('Database acceptance requires the isolated local database runner.')
  const args = ['-jar', jar, '--server.port=' + port, '--server.servlet.context-path=/scofen/modelerStudio', '--scofen.persistence.mode='+(database?'mysql':'memory'), '--scofen.auth.admin-password=' + password]
  if (!database && process.env.SCOFEN_TEST_SEED_DEMO !== '0') args.push('--scofen.workspace.seed-demo=true')
  if (process.env.SCOFEN_TEST_STATIC) args.push('--spring.web.resources.static-locations=' + pathToFileURL(path.resolve(process.env.SCOFEN_TEST_STATIC) + path.sep).href + ',classpath:/static/')
  const databaseEnv=database?{...process.env,SPRING_DATASOURCE_URL:process.env.SCOFEN_TEST_MYSQL_URL,SPRING_DATASOURCE_USERNAME:process.env.SCOFEN_TEST_MYSQL_USERNAME,SPRING_DATASOURCE_PASSWORD:process.env.SCOFEN_TEST_MYSQL_PASSWORD}:process.env
  java = launch(process.env.SCOFEN_JAVA || 'java', args, 'java.log',databaseEnv)
  chrome = launch(chromePath, ['--headless=new', '--disable-gpu', '--remote-debugging-port=' + debugPort, '--window-size=1550,1080', '--user-data-dir=' + path.join(work, 'chrome-' + randomBytes(6).toString('hex')), 'about:blank'], 'chrome.log')
  await Promise.all([ready(app + 'actuator/health'), ready(`http://127.0.0.1:${debugPort}/json/version`)])
  const scripts = process.argv.slice(2)
  if (!scripts.length) scripts.push(...['analysis', 'structure', 'workflow', 'library', 'delivery', 'exchange', 'uml', 'lifecycle'].map(name => 'tools/verify/engineering-' + name + '-e2e.mjs'), 'tools/verify/model-clipboard-e2e.mjs')
  for (const script of scripts) {
    const child = launch(process.execPath, [script], null, { ...process.env, APP_URL: app, CDP_PORT: String(debugPort), SCOFEN_PASSWORD: password, SCOFEN_SHOTS: work })
    const code = await new Promise((resolve, reject) => { child.on('error', reject); child.on('exit', resolve) })
    if (code !== 0) throw Error('Acceptance failed: ' + path.basename(script))
  }
  console.log('Acceptance evidence: ' + work)
}
run().catch(error => { console.error(error.message); process.exitCode = 1 }).finally(cleanup)
