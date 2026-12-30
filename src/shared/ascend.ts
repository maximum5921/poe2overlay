import type { Gain, Goal } from './sockets'

/** ผลของจุด ascendancy และ jewel ต่อสกิลหนึ่ง วัดโดยตัวคำนวณ PoB (engine/glue.lua), 0.1 = +10% */
export interface AscNode extends Gain {
  name: string
  /** จุดเล็กบนทาง */
  small: boolean
  needed: boolean
  stats: string[]
  /** บรรทัดที่ PoB ยังไม่รองรับ จึงไม่อยู่ในตัวเลข */
  unread: string[]
}
export interface AscOption {
  name: string
  points: number
  path: string[]
  /** จุดที่ต้องเลือกตัวเลือกย่อย */
  choice: boolean
  stats: string[]
  unread: string[]
  /** replaces ว่าง = ใช้แต้มที่เหลือ */
  swaps: (Gain & { replaces: string })[]
}
export interface Ascendancy { name: string; used: number; max: number; owned: AscNode[]; options: AscOption[] }

export interface JewelMod extends Gain { text: string[]; type: string; jewels: string[] }
export interface JewelIdea extends Gain { goal: Goal; base: string; stats: string[] }
export interface JewelSocket {
  /** '' = ช่องว่าง */
  name: string
  base: string
  /** จุดที่ต้องใช้ไปถึง, 0 = มีช่องแล้ว */
  points: number
  path: string[]
  needed: boolean
  gain: Gain | null
  unread: string[]
  /** notable ที่ jewel นี้ให้ */
  grants: string[]
  ideas: JewelIdea[]
}
export interface Jewels { mods: JewelMod[]; sockets: JewelSocket[] }

const obj = (v: unknown) => (v && typeof v === 'object' ? v : {}) as Record<string, unknown>
const text = (v: unknown) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').slice(0, 300) : '')
const rows = (v: unknown) => (Array.isArray(v) ? v.slice(0, 300).map(obj) : [])
const list = (v: unknown) => (Array.isArray(v) ? v.slice(0, 40).map(text).filter(Boolean) : [])
const maybe = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null)
const num = (v: unknown) => maybe(v) ?? 0
const gain = (r: Record<string, unknown>): Gain => ({ dps: num(r.dps), ehp: num(r.ehp) })

export const toAscendancy = (raw: unknown): Ascendancy => ({
  name: text(obj(raw).class), used: num(obj(raw).used), max: num(obj(raw).max),
  owned: rows(obj(raw).owned).filter((r) => text(r.name)).map((r) => ({ name: text(r.name), small: r.small === true, needed: r.needed === true, stats: list(r.stats), unread: list(r.unread), ...gain(r) })),
  options: rows(obj(raw).options).filter((r) => text(r.name)).map((r) => ({
    name: text(r.name), points: num(r.points), path: list(r.path), choice: r.choice === true, stats: list(r.stats), unread: list(r.unread),
    swaps: rows(r.swaps).map((s) => ({ replaces: text(s.replaces), ...gain(s) }))
  }))
})

export const toJewels = (raw: unknown): Jewels => ({
  mods: rows(obj(raw).mods).filter((r) => list(r.text).length).map((r) => ({ text: list(r.text), type: text(r.type), jewels: list(r.jewels), ...gain(r) })),
  sockets: rows(obj(raw).sockets).map((r) => ({
    name: text(r.name), base: text(r.base), points: num(r.points), path: list(r.path), needed: r.needed === true, unread: list(r.unread), grants: list(r.grants),
    gain: maybe(r.dps) === null ? null : gain(r),
    ideas: rows(r.ideas).map((i) => ({ goal: i.goal === 'ehp' ? 'ehp' as const : 'dps' as const, base: text(i.base), stats: list(i.stats), ...gain(i) }))
  }))
})

const SMALL = 0.0005
const better = (goal: Goal) => (a: Gain, b: Gain) => b[goal] - a[goal] || b.dps + b.ehp - a.dps - a.ehp

export type AscPick = AscOption & { best: Gain & { replaces: string } }
/** จุดอื่นพร้อมสายที่ถอนแล้วเสียน้อยสุด แยกตัวที่วัดได้กับตัวที่ PoB อ่านไม่ครบ */
export function ascOptions(a: Ascendancy, goal: Goal): { good: AscPick[]; unknown: AscPick[]; none: AscPick[] } {
  const all = a.options.filter((o) => o.swaps.length)
    .map((o): AscPick => ({ ...o, best: [...o.swaps].sort(better(goal))[0] }))
    .sort((x, y) => better(goal)(x.best, y.best))
  const good = all.filter((o) => o.best[goal] > SMALL)
  const rest = all.filter((o) => !good.includes(o))
  return { good, unknown: rest.filter((o) => o.unread.length || o.choice), none: rest.filter((o) => !o.unread.length && !o.choice) }
}

export const jewelMods = (j: Jewels, goal: Goal): JewelMod[] => j.mods.filter((m) => m[goal] > SMALL).sort(better(goal))

export type JewelPick = JewelSocket & { idea: JewelIdea | null }
const withIdea = (s: JewelSocket, goal: Goal): JewelPick => ({ ...s, idea: s.ideas.filter((i) => i.goal === goal && i[goal] > SMALL).sort(better(goal))[0] ?? null })
/** jewel ที่ใส่อยู่ เรียงจากเม็ดที่เปลี่ยนแล้วได้มากสุด */
export const ownedJewels = (j: Jewels, goal: Goal): JewelPick[] =>
  j.sockets.filter((s) => !s.points).map((s) => withIdea(s, goal)).sort((a, b) => (b.idea?.[goal] ?? 0) - (a.idea?.[goal] ?? 0))
/** มี mod ที่ทำงานเมื่อมี jewel สีอื่นอยู่ด้วย เปลี่ยนสีเม็ดหนึ่งแล้วเม็ดอื่นเสียผล */
export const colourSet = (j: Jewels): boolean => j.sockets.some((s) => s.unread.some((u) => /while you have an? .*socketed in your tree/i.test(u)))
/** ช่องที่ยังไม่มี เรียงตามผลต่อจุดที่ใช้ */
export const newSockets = (j: Jewels, goal: Goal): JewelPick[] =>
  j.sockets.filter((s) => s.points).map((s) => withIdea(s, goal)).filter((s) => s.idea)
    .sort((a, b) => b.idea![goal] / b.points - a.idea![goal] / a.points)
