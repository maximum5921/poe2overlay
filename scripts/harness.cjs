// เปิดโปรแกรมที่ build แล้วแบบไม่แสดงหน้าต่าง ใช้โฟลเดอร์ตั้งค่าชั่วคราว
const { app, BrowserWindow, globalShortcut } = require('electron')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')

const out = process.env.SHOTS_DIR || path.join(__dirname, '..', 'shots')
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

module.exports = function start(args, test) {
  const data = fs.mkdtempSync(path.join(os.tmpdir(), 'poe2overlay-'))
  app.setPath('userData', data)
  process.argv.push('--demo', '--headless', ...args)
  fs.mkdirSync(out, { recursive: true })
  const guard = setTimeout(() => { console.error('หมดเวลา'); app.exit(1) }, 55_000)
  // ไม่จอง hotkey จริงของเครื่อง: taken คือปุ่มที่จำลองว่าโปรแกรมอื่นจองไว้
  const taken = new Set()
  globalShortcut.register = (k) => !taken.has(k)
  const errors = []
  let fails = 0
  const check = (name, ok) => { console.log(ok ? 'ok  ' : 'FAIL', name); if (!ok) fails++ }

  async function run() {
    await app.whenReady()
    let win
    while (!(win = BrowserWindow.getAllWindows()[0])) await sleep(20)
    const wc = win.webContents
    wc.on('console-message', (e) => { if (e.level === 'error' || e.level === 'warning') errors.push(e.message) })
    if (wc.isLoading()) await new Promise((r) => wc.once('did-finish-load', r))
    const js = (code) => wc.executeJavaScript(code)
    const click = (text) => js(`(() => { const b = [...document.querySelectorAll('button')].find(b => b.textContent.trim() === ${JSON.stringify(text)} && b.offsetParent); if (!b) throw new Error('no button'); b.focus(); b.click() })()`)
    const text = () => js(`document.querySelector('.panel').innerText`)
    const shot = async (name) => {
      await sleep(250)
      const r = await js(`(() => { const p = document.querySelector('.panel'); const r = p.getBoundingClientRect(); return { over: [...p.querySelectorAll('*')].filter(e => { const q = e.getBoundingClientRect(); return q.width && (q.right > r.right + 1 || q.left < r.left - 1) }).length, bottom: r.bottom <= innerHeight } })()`)
      check(`${name}: ไม่มีอะไรล้นแผง`, r.over === 0 && r.bottom)
      fs.writeFileSync(path.join(out, `${name}.png`), (await wc.capturePage({ x: 0, y: 0, width: 760, height: 900 })).toPNG())
    }
    await sleep(300)
    // พื้นหลังแทนฉากในเกม เฉพาะตอนแคป
    await wc.insertCSS('html { background: linear-gradient(150deg, #44524a, #20262b 60%, #5a4634) !important }')

    const until = async (code, ms = 15_000) => {
      const end = Date.now() + ms
      while (Date.now() < end) { if (await js(code)) return true; await sleep(100) }
      return false
    }
    const show = (t) => wc.send('show', { view: 'price', text: t })
    await test({ wc, js, click, text, shot, show, until, check, sleep, data, fs, path, taken })
    check('ไม่มี error ใน console' + (errors.length ? ': ' + errors.join(' | ') : ''), errors.length === 0)
  }

  import('../out/main/index.js').then(run).catch((e) => { console.error(e); fails++ }).finally(() => {
    clearTimeout(guard)
    app.exit(fails ? 1 : 0)
  })
}
