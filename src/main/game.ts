import koffi from 'koffi'

/** ใช้เฉพาะ API หน้าต่าง/คีย์บอร์ดของ Windows ไม่แตะ memory หรือไฟล์ของเกม */
const user32 = koffi.load('user32.dll')
const RECT = koffi.struct('RECT', { left: 'long', top: 'long', right: 'long', bottom: 'long' })
const GetForegroundWindow = user32.func('intptr_t __stdcall GetForegroundWindow()')
const SetForegroundWindow = user32.func('bool __stdcall SetForegroundWindow(intptr_t hwnd)')
const GetWindowTextW = user32.func('int __stdcall GetWindowTextW(intptr_t hwnd, _Out_ uint16_t *text, int max)')
const GetWindowRect = user32.func('GetWindowRect', 'bool', ['intptr_t', koffi.out(koffi.pointer(RECT))])
const GetAsyncKeyState = user32.func('short __stdcall GetAsyncKeyState(int key)')
const GetClipboardSequenceNumber = user32.func('uint32_t __stdcall GetClipboardSequenceNumber()')
const keybd_event = user32.func('void __stdcall keybd_event(uint8_t key, uint8_t scan, uint32_t flags, uintptr_t extra)')

const GAME_TITLE = 'Path of Exile 2'
const KEYUP = 2
const CTRL = [0x11, 0x1d] as const
const SHIFT = [0x10, 0x2a] as const
const ALT = [0x12, 0x38] as const
const C = [0x43, 0x2e] as const

export interface GameWindow { hwnd: number | bigint; x: number; y: number; width: number; height: number }

export function foregroundWindow(): (GameWindow & { title: string }) | null {
  const hwnd = GetForegroundWindow()
  if (!hwnd) return null
  const buf = new Uint16Array(256)
  const len = GetWindowTextW(hwnd, buf, buf.length)
  const r = { left: 0, top: 0, right: 0, bottom: 0 }
  if (!GetWindowRect(hwnd, r)) return null
  return { title: String.fromCharCode(...buf.subarray(0, len)), hwnd, x: r.left, y: r.top, width: r.right - r.left, height: r.bottom - r.top }
}

/** คืนหน้าต่างเกมเฉพาะเมื่อเกมอยู่หน้าสุด */
export function focusedGame(): GameWindow | null {
  const w = foregroundWindow()
  return w?.title === GAME_TITLE ? w : null
}

export function focusWindow(hwnd: number | bigint): void {
  SetForegroundWindow(hwnd)
}

const isDown = (k: number) => (GetAsyncKeyState(k) & 0x8000) !== 0
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))

/** กด Ctrl+C หนึ่งครั้งในเกม แล้วรอ clipboard เปลี่ยน คืน false ถ้าไม่เปลี่ยน */
export async function copyHoveredItem(): Promise<boolean> {
  const before = GetClipboardSequenceNumber()
  for (const [k, s] of [SHIFT, ALT]) if (isDown(k)) keybd_event(k, s, KEYUP, 0)
  const ctrlHeld = isDown(CTRL[0])
  if (!ctrlHeld) keybd_event(CTRL[0], CTRL[1], 0, 0)
  keybd_event(C[0], C[1], 0, 0)
  await wait(20)
  keybd_event(C[0], C[1], KEYUP, 0)
  if (!ctrlHeld) keybd_event(CTRL[0], CTRL[1], KEYUP, 0)
  for (let i = 0; i < 20; i++) {
    if (GetClipboardSequenceNumber() !== before) return true
    await wait(25)
  }
  return false
}
