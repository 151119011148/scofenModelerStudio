/** Dependency-free client for Node.js 22+ and modern browsers. Never logs credentials. */
export class ModelerClient {
  constructor({ baseUrl, project, token, session = globalThis.crypto.randomUUID(), fetch: fetcher = globalThis.fetch }) {
    this.baseUrl = baseUrl.replace(/\/?$/, '/'); this.project = project; this.token = token; this.session = session; this.fetch = fetcher
  }
  async request(path, body, method = body === undefined ? 'GET' : 'POST') {
    const response = await this.fetch(this.baseUrl + path, { method, headers: { Authorization: 'Bearer ' + this.token,
      'Content-Type': 'application/json', 'X-Scofen-Project': this.project, 'X-Scofen-Session': this.session },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }) })
    const text = await response.text(); let result
    try { result = text ? JSON.parse(text) : undefined } catch { result = { message: 'Invalid server response' } }
    if (!response.ok) { const error = new Error(result?.message ?? 'HTTP ' + response.status); error.status = response.status; throw error }
    return result
  }
  model() { return this.request('api/v1/model') }
  query(spec, limit = 20000) { return this.request('api/v1/query?limit=' + limit, spec) }
  transaction(revision, commands, reason = '', requestId = globalThis.crypto.randomUUID()) { return { revision, commands, reason, requestId } }
  preview(transaction) { return this.request('api/v1/transactions/preview', transaction) }
  commit(transaction) { return this.request('api/v1/transactions', transaction) }
  receipt(requestId, session = this.session) { return this.request('api/v1/receipts?' + new URLSearchParams({ session, requestId })) }
  macros() { return this.request('api/v1/macros') }
  previewMacro(id, execution) { return this.request('api/v1/macros/' + encodeURIComponent(id) + '/preview', execution) }
  executeMacro(id, execution) { return this.request('api/v1/macros/' + encodeURIComponent(id) + '/execute', execution) }
  watch(callback, { onReconnect, WebSocket: Socket = globalThis.WebSocket } = {}) {
    let socket, timer, stopped = false, connected = false, delay = 250
    const open = () => {
      const url = new URL('ws/patches', this.baseUrl); url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:'
      url.search = new URLSearchParams({ project: this.project, token: this.token }).toString()
      socket = new Socket(url)
      socket.onopen = async () => { delay = 250; if (connected && onReconnect) await onReconnect(); connected = true }
      socket.onmessage = event => { try { callback(JSON.parse(event.data)) } catch { /* malformed event or consumer error */ } }
      socket.onclose = event => { if (stopped || event.code === 1008) return; timer = setTimeout(open, delay); delay = Math.min(10000, delay * 2) }
    }
    open(); return () => { stopped = true; clearTimeout(timer); socket?.close() }
  }
}
