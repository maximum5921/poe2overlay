import { app, BrowserWindow, clipboard, globalShortcut, ipcMain, Menu, nativeImage, net, screen, session, shell, Tray, type IpcMainEvent, type IpcMainInvokeEvent } from 'electron'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Reply, SaveResult, ShowEvent } from '../shared/bridge'
import { MAX_ITEM_TEXT } from '../shared/item'
import { toCategory, toExchangeType, tradeUrl } from '../shared/ninja'
import type { ItemQuery } from '../shared/prices'
import { DEFAULTS, isLeague, sanitize, type Settings } from '../shared/settings'
import { PobError } from '../shared/pob'
import { calculateSkills, calculateAscendancy, calculateGear, calculateJewels, calculateRunes, calculateSupports, calculateTree, compareItem, stopEngine } from './engine'
import { copyHoveredItem, focusedGame, focusWindow, type GameWindow } from './game'
import { NinjaClient, PriceError } from './prices'

/** demo: ใช้ได้โดยไม่ต้องเปิดเกม และไม่ส่งปุ่มใดๆ */
const demo = process.argv.includes('--demo')
/** headless: สำหรับสคริปต์แคปหน้าจอ ไม่แสดงหน้าต่าง */
const headless = process.argv.includes('--headless')
/** mock: ใช้ราคาจำลอง ไม่ต่ออินเทอร์เน็ต */
const mock = process.argv.includes('--mock')
/** ตัวคำนวณ PoB ปิดไว้ในโหมด mock เว้นแต่สั่งเปิด */
const engine = !mock || process.argv.includes('--engine')

const prices = new NinjaClient((url, init) => net.fetch(url, init), `poe2overlay/${app.getVersion()} (personal desktop overlay)`)

let win: BrowserWindow
let tray: Tray | null = null
let settings: Settings = DEFAULTS
let active = false
let open = false
let busy = false
/** เปิดแผงจากไอคอนข้างนาฬิกา แสดงได้แม้เกมไม่อยู่หน้าสุด จนกว่าจะปิดแผง */
let pinned = false
let game: GameWindow | null = null
let blockedHotkeys: string[] = []

const settingsFile = () => join(app.getPath('userData'), 'settings.json')

function loadSettings(): Settings {
  try {
    return sanitize(JSON.parse(readFileSync(settingsFile(), 'utf8')))
  } catch {
    return DEFAULTS
  }
}

function send(e: ShowEvent): void {
  win.webContents.send('show', e)
}

async function priceCheck(): Promise<void> {
  if (busy) return
  busy = true
  try {
    const ok = demo || (focusedGame() !== null && (await copyHoveredItem()))
    const text = ok ? await clipboard.readText() : ''
    send({ view: 'price', text: text.slice(0, MAX_ITEM_TEXT) })
  } catch (e) {
    console.error('อ่านไอเทมไม่สำเร็จ:', e)
    send({ view: 'price', text: '' })
  } finally {
    busy = false
  }
}

/** คืนรายชื่อ hotkey ที่จองไม่ได้ */
function registerHotkeys(s: Settings): string[] {
  globalShortcut.unregisterAll()
  const keys: [string, () => void][] = [
    [s.hotkeyPrice, () => void priceCheck()],
    [s.hotkeyToggle, () => send({ view: 'toggle' })]
  ]
  return keys.filter(([k, fn]) => !globalShortcut.register(k, fn)).map(([k]) => k)
}

function setActive(on: boolean): void {
  if (on === active) return
  active = on
  if (on) {
    if (!headless) win.showInactive()
    win.setAlwaysOnTop(true, 'screen-saver')
    blockedHotkeys = registerHotkeys(settings)
    if (blockedHotkeys.length) console.warn('จอง hotkey ไม่ได้:', blockedHotkeys.join(', '))
  } else {
    globalShortcut.unregisterAll()
    win.hide()
  }
}

/** แสดง overlay และจอง hotkey เฉพาะตอนเกม (หรือ overlay เอง) อยู่หน้าสุด */
function followGame(): void {
  const found = focusedGame()
  if (found) {
    game = found
    const area = screen.getDisplayMatching(screen.screenToDipRect(null, found)).bounds
    const now = win.getBounds()
    if (now.x !== area.x || now.y !== area.y || now.width !== area.width || now.height !== area.height) win.setBounds(area)
  }
  setActive(found !== null || pinned || (win.isVisible() && win.isFocused()))
}

function saveSettings(patch: unknown): SaveResult {
  const next = sanitize(patch, settings)
  const keysChanged = next.hotkeyPrice !== settings.hotkeyPrice || next.hotkeyToggle !== settings.hotkeyToggle
  if (keysChanged && active) {
    const failed = registerHotkeys(next)
    // ปุ่มเดิมที่ใช้ไม่ได้อยู่แล้ว ต้องไม่ขวางการเปลี่ยนอีกปุ่ม
    const rejected = failed.filter((k) => k !== settings.hotkeyPrice && k !== settings.hotkeyToggle)
    if (rejected.length) {
      blockedHotkeys = registerHotkeys(settings)
      return { settings, error: `ใช้ ${rejected.join(', ')} ไม่ได้ เพราะโปรแกรมอื่นจองไว้` }
    }
    blockedHotkeys = failed
  }
  settings = next
  try {
    writeFileSync(settingsFile(), JSON.stringify(settings, null, 2))
  } catch {
    return { settings, error: 'บันทึกไฟล์ตั้งค่าไม่สำเร็จ ค่านี้จะหายเมื่อปิดโปรแกรม' }
  }
  return { settings, error: null }
}

function trusted(e: IpcMainEvent | IpcMainInvokeEvent): boolean {
  return e.sender === win.webContents && e.senderFrame === win.webContents.mainFrame
}

const RARITY = ['Normal', 'Magic', 'Rare', 'Unique', 'Currency', 'Gem', 'Other']

function toItemQuery(v: unknown): ItemQuery {
  const q = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>
  const text = (x: unknown) => {
    if (typeof x !== 'string' || !x || x.length > 200) throw new PriceError('ข้อมูลไอเทมไม่ถูกต้อง')
    return x
  }
  if (!RARITY.includes(q.rarity as string)) throw new PriceError('ข้อมูลไอเทมไม่ถูกต้อง')
  return {
    itemClass: text(q.itemClass), name: text(q.name), baseType: text(q.baseType),
    rarity: q.rarity as ItemQuery['rarity'], identified: q.identified === true, stackable: q.stackable === true,
    gemLevel: Number.isInteger(q.gemLevel) ? (q.gemLevel as number) : null
  }
}

function toLeague(v: unknown): string {
  if (!isLeague(v)) throw new PriceError('ชื่อ league ไม่ถูกต้อง')
  return v
}

function handle<T>(channel: string, fn: (...args: unknown[]) => Promise<T>, failed = 'ดึงราคาไม่สำเร็จ'): void {
  ipcMain.handle(channel, async (e, ...args: unknown[]): Promise<Reply<T>> => {
    if (!trusted(e)) throw new Error('forbidden')
    try {
      return { ok: true, data: await fn(...args) }
    } catch (err) {
      const known = err instanceof PriceError || err instanceof PobError
      if (!known) console.error(channel, err)
      return { ok: false, error: known ? err.message : failed }
    }
  })
}

function setupIpc(): void {
  handle('leagues', () => prices.leagues())
  handle('rates', (league, type) => prices.rates(toLeague(league), toCategory(type)))
  handle('pairs', (id, league, type) => prices.pairs(typeof id === 'string' ? id : '', toLeague(league), toExchangeType(type)))
  handle('lookup', (q, league) => prices.lookup(toItemQuery(q), toLeague(league)))
  handle('trade', async (q, league) => {
    await shell.openExternal(tradeUrl(toItemQuery(q), await prices.resolveLeague(toLeague(league))))
    return null
  })
  handle('skills', async (code) => (engine ? calculateSkills(code) : null), 'คำนวณสกิลอื่นไม่สำเร็จ')
  handle('gear', async (code, key) => (engine ? calculateGear(code, key) : null), 'คำนวณของสวมใส่ไม่สำเร็จ')
  handle('runes', async (code, key) => (engine ? calculateRunes(code, key) : null), 'คำนวณรูนไม่สำเร็จ')
  handle('supports', async (code, key) => (engine ? calculateSupports(code, key) : null), 'คำนวณ support ไม่สำเร็จ')
  handle('ascendancy', async (code, key) => (engine ? calculateAscendancy(code, key) : null), 'คำนวณ ascendancy ไม่สำเร็จ')
  handle('jewels', async (code, key) => (engine ? calculateJewels(code, key) : null), 'คำนวณ jewel ไม่สำเร็จ')
  handle('compare', async (code, key, text) => (engine ? compareItem(code, key, text) : null), 'เทียบไอเทมไม่สำเร็จ')
  handle('tree', async (code, key) => (engine ? calculateTree(code, key) : null), 'คำนวณ passive tree ไม่สำเร็จ')
  ipcMain.handle('state', (e) => {
    if (!trusted(e)) throw new Error('forbidden')
    return { settings, demo, mock, blockedHotkeys }
  })
  ipcMain.handle('save', (e, patch: unknown) => {
    if (!trusted(e)) throw new Error('forbidden')
    return saveSettings(patch)
  })
  ipcMain.on('interactive', (e, on: unknown) => {
    if (trusted(e)) win.setIgnoreMouseEvents(on !== true, { forward: true })
  })
  ipcMain.on('open', (e, on: unknown) => {
    if (!trusted(e)) return
    const wasOpen = open
    open = on === true
    if (!open) pinned = false
    if (open || !wasOpen) return
    win.setIgnoreMouseEvents(true, { forward: true })
    // คืนโฟกัสให้เกมเมื่อปิดแผง
    if (win.isFocused()) {
      win.blur()
      if (game && !demo) focusWindow(game.hwnd)
    }
  })
  ipcMain.on('quit', (e) => {
    if (trusted(e)) app.quit()
  })
}

function createWindow(): void {
  win = new BrowserWindow({
    ...(headless ? { x: 0, y: 0, width: 1280, height: 900 } : screen.getPrimaryDisplay().bounds),
    show: false, frame: false, transparent: true, resizable: false, movable: false,
    skipTaskbar: true, alwaysOnTop: true, hasShadow: false, title: 'PoE2 Overlay',
    webPreferences: {
      preload: join(__dirname, '../preload/index.cjs'),
      sandbox: true, contextIsolation: true, nodeIntegration: false,
      offscreen: headless, devTools: !app.isPackaged
    }
  })
  win.setIgnoreMouseEvents(true, { forward: true })
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  win.webContents.on('will-navigate', (e) => e.preventDefault())
  win.webContents.once('did-finish-load', () => {
    if (demo) {
      setActive(true)
      send({ view: 'toggle' })
    } else {
      setInterval(followGame, 250)
    }
  })
  const devUrl = process.env.ELECTRON_RENDERER_URL
  if (!app.isPackaged && devUrl) void win.loadURL(devUrl)
  else void win.loadFile(join(__dirname, '../renderer/index.html'))
}

function togglePanel(): void {
  pinned = !open
  if (pinned) setActive(true)
  send({ view: 'toggle' })
}

function createTray(): void {
  const size = 16
  const px = Buffer.alloc(size * size * 4)
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    // สี่เหลี่ยมข้าวหลามตัดสีทอง (BGRA)
    if (Math.abs(x - 7.5) + Math.abs(y - 7.5) <= 7.5) px.set([0x5c, 0xa8, 0xd4, 0xff], (y * size + x) * 4)
  }
  tray = new Tray(nativeImage.createFromBitmap(px, { width: size, height: size }))
  tray.setToolTip(demo ? 'PoE2 Overlay (demo)' : 'PoE2 Overlay')
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: 'เปิด/ปิดแผง', click: togglePanel },
    { type: 'separator' },
    { label: 'ออกจากโปรแกรม', click: () => app.quit() }
  ]))
}

if (!app.requestSingleInstanceLock()) {
  console.log('PoE2 Overlay เปิดอยู่แล้ว (ไอคอนข้าวหลามตัดสีทองข้างนาฬิกา) ถ้าต้องการเปิดใหม่ ให้ออกจากตัวเดิมก่อนที่ ตั้งค่า > ออกจากโปรแกรม')
  // exit ทันที ไม่ให้ Chromium แตะแคชของตัวที่เปิดอยู่
  app.exit(0)
} else {
  app.on('second-instance', () => {
    if (win && !open) togglePanel()
  })
  void app.whenReady().then(() => {
    session.defaultSession.setPermissionRequestHandler((_w, _p, cb) => cb(false))
    settings = loadSettings()
    setupIpc()
    createWindow()
    if (!headless) createTray()
  })
  app.on('will-quit', () => {
    globalShortcut.unregisterAll()
    stopEngine()
    tray?.destroy()
  })
  app.on('window-all-closed', () => app.quit())
}
