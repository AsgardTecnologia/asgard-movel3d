// Prints do 3D do lazer (dev): precisa do `npm run dev` (porta em VISTA_PORTA, padrão 5180).
// node tools/vista/tirar.mjs <pasta-saida> nome=amb[&x=..&yaw=..] ...
import { spawn } from 'node:child_process'
import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'

const [saida, ...vistas] = process.argv.slice(2)
mkdirSync(saida, { recursive: true })
const porta = process.env.VISTA_PORTA ?? 5180
const CHROME = ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].find(existsSync)
const chrome = spawn(CHROME, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${resolve(saida, '.perfil')}`, '--enable-unsafe-swiftshader', '--use-angle=swiftshader', '--window-size=1400,900', '--hide-scrollbars', 'about:blank'])
const ws = await new Promise((ok) => chrome.stderr.on('data', (d) => { const m = /DevTools listening on (ws:\S+)/.exec(String(d)); if (m) ok(m[1]) }))
const b = new WebSocket(ws)
await new Promise((ok) => b.addEventListener('open', ok))
let id = 0
const pend = new Map()
b.addEventListener('message', (e) => {
  const m = JSON.parse(e.data)
  if (m.id && pend.has(m.id)) pend.get(m.id)(m)
  // Avisos e erros da página (ex.: algo que falhou ao montar a cena).
  if (m.method === 'Runtime.consoleAPICalled' && ['warning', 'error', 'info'].includes(m.params.type))
    console.log(`[página ${m.params.type}]`, m.params.args.map((a) => a.value ?? a.description).join(' ').slice(0, 600))
  if (m.method === 'Runtime.exceptionThrown') console.log('[página exceção]', m.params.exceptionDetails.exception?.description?.slice(0, 600))
})
const cdp = (method, params = {}, sessionId) => new Promise((ok) => { const n = ++id; pend.set(n, ok); b.send(JSON.stringify({ id: n, method, params, sessionId })) })
const { result: { targetId } } = await cdp('Target.createTarget', { url: 'about:blank' })
const { result: { sessionId } } = await cdp('Target.attachToTarget', { targetId, flatten: true })
await cdp('Emulation.setDeviceMetricsOverride', { width: 1400, height: 900, deviceScaleFactor: 1, mobile: false }, sessionId)
await cdp('Runtime.enable', {}, sessionId)
for (const v of vistas) {
  const [nome, params] = v.split('=', 2).length === 2 ? [v.slice(0, v.indexOf('=')), v.slice(v.indexOf('=') + 1)] : [v, v]
  const [amb, ...resto] = params.split('&')
  // nome=/caminho?... abre essa página (ex.: /tools/vista/glb.html?src=...); senão, a do lazer.
  if (params.startsWith('/')) await cdp('Page.navigate', { url: `http://localhost:${porta}${params}` }, sessionId)
  else await cdp('Page.navigate', { url: `http://localhost:${porta}/tools/vista/lazer.html?${amb.includes('=') ? amb : 'amb=' + amb}${resto.length ? '&' + resto.join('&') : ''}` }, sessionId)
  let ok = false
  for (let i = 0; i < 400 && !ok; i++) {
    await new Promise((r) => setTimeout(r, 250))
    const r = await cdp('Runtime.evaluate', { expression: 'document.title' }, sessionId)
    ok = r.result?.result?.value === 'pronto'
  }
  if (!ok) { console.log('falhou', nome); continue }
  const shot = await cdp('Page.captureScreenshot', { format: 'jpeg', quality: 82 }, sessionId)
  const arq = resolve(saida, `${nome}.jpg`)
  writeFileSync(arq, Buffer.from(shot.result.data, 'base64'))
  console.log('ok', arq)
}
b.close()
chrome.kill()
