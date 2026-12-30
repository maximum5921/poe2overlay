export interface Settings {
  /** ค่าว่าง = ลีกปัจจุบัน */
  league: string
  scale: number
  hotkeyPrice: string
  hotkeyToggle: string
  position: { x: number; y: number }
}

export const DEFAULTS: Settings = {
  league: '',
  scale: 1,
  hotkeyPrice: 'Ctrl+D',
  hotkeyToggle: 'Ctrl+Space',
  position: { x: 24, y: 80 }
}

const HOTKEY = /^(?:(?:Ctrl|Alt|Shift)\+){1,3}(?:[A-Z]|[0-9]|Space|F(?:[1-9]|1[0-2]))$|^F(?:[1-9]|1[0-2])$/
const LEAGUE = /^[\p{L}\p{N} '():.,-]{0,60}$/u
export const isLeague = (v: unknown): v is string => typeof v === 'string' && LEAGUE.test(v) && !v.startsWith('Mock League')
const num = (v: unknown, min: number, max: number, fallback: number) =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : fallback

export const isHotkey = (v: unknown): v is string => typeof v === 'string' && HOTKEY.test(v)

/** รับเฉพาะฟิลด์ที่รู้จัก ค่าที่ผิดใช้ค่าเดิมแทน */
export function sanitize(input: unknown, prev: Settings = DEFAULTS): Settings {
  const i = (input && typeof input === 'object' ? input : {}) as Record<string, unknown>
  const pos = (i.position && typeof i.position === 'object' ? i.position : {}) as Record<string, unknown>
  const out: Settings = {
    league: isLeague(i.league) ? i.league : prev.league,
    scale: num(i.scale, 0.8, 1.5, prev.scale),
    hotkeyPrice: isHotkey(i.hotkeyPrice) ? i.hotkeyPrice : prev.hotkeyPrice,
    hotkeyToggle: isHotkey(i.hotkeyToggle) ? i.hotkeyToggle : prev.hotkeyToggle,
    position: { x: num(pos.x, 0, 10000, prev.position.x), y: num(pos.y, 0, 10000, prev.position.y) }
  }
  if (out.hotkeyPrice === out.hotkeyToggle) {
    out.hotkeyPrice = prev.hotkeyPrice
    out.hotkeyToggle = prev.hotkeyToggle
  }
  return out
}
