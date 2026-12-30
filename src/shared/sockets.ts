import { slotName } from './gear'

/** ผลของรูนและ support gem ต่อสกิลหนึ่ง วัดโดยตัวคำนวณ PoB (engine/glue.lua), 0.1 = +10% */
export type Goal = 'dps' | 'ehp'
export interface Gain { dps: number; ehp: number }
export interface RuneOption extends Gain { name: string; stats: string[]; limited: boolean }
export interface RuneSocket {
  slot: string
  item: string
  /** '' = ช่องว่าง */
  rune: string
  stats: string[]
  /** null = วัดไม่ได้ */
  gain: Gain | null
  /** ถอดหรือเปลี่ยนไม่ได้ */
  bound: boolean
  options: RuneOption[]
}
export interface SupportOwned extends Gain { name: string; stats: string[]; needed: boolean }
export interface SupportOption {
  name: string
  stats: string[]
  lineage: boolean
  /** ใส่เพิ่มโดยไม่ถอดตัวเดิม, null = ชนกับตัวที่ใส่อยู่ */
  add: Gain | null
  swaps: (Gain & { replaces: string })[]
}
export interface Supports { owned: SupportOwned[]; options: SupportOption[] }

/** support สูงสุดต่อสกิล */
export const MAX_SUPPORTS = 5
const SMALL = 0.0005

const obj = (v: unknown) => (v && typeof v === 'object' ? v : {}) as Record<string, unknown>
const text = (v: unknown) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').slice(0, 400) : '')
const rows = (v: unknown) => (Array.isArray(v) ? v.slice(0, 300).map(obj) : [])
const maybe = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null)
const num = (v: unknown) => maybe(v) ?? 0
/** บรรทัด Bonded มีผลเฉพาะตัวละครที่ปลดล็อกแล้ว ไม่แสดงเพื่อไม่ให้เข้าใจผิด */
const lines = (v: unknown) => (Array.isArray(v) ? v.slice(0, 20).map(text).filter((s) => s && !s.startsWith('Bonded:')) : [])
const gain = (r: Record<string, unknown>): Gain => ({ dps: num(r.dps), ehp: num(r.ehp) })

export const toRunes = (raw: unknown): RuneSocket[] => rows(obj(raw).sockets).map((r) => ({
  slot: slotName(text(r.slot)), item: text(r.item), rune: text(r.rune), stats: lines(r.stats), bound: r.bound === true,
  gain: maybe(r.dps) === null ? null : gain(r),
  options: rows(r.options).filter((o) => text(o.name)).map((o) => ({ name: text(o.name), stats: lines(o.stats), limited: o.limited === true, ...gain(o) }))
}))

export const toSupports = (raw: unknown): Supports => ({
  owned: rows(obj(raw).owned).filter((r) => text(r.name)).map((r) => ({ name: text(r.name), stats: lines(r.stats), needed: r.needed === true, ...gain(r) })),
  options: rows(obj(raw).options).filter((r) => text(r.name)).map((r) => ({
    name: text(r.name), stats: lines(r.stats), lineage: r.lineage === true, add: r.add ? gain(obj(r.add)) : null,
    swaps: rows(r.swaps).map((s) => ({ replaces: text(s.replaces), ...gain(s) }))
  }))
})

/** เอาเฉพาะตัวแรก (ดีสุด) ของแต่ละตระกูล เช่น Greater/Lesser Iron Rune, Ignite I/II */
const family = (name: string) => name.replace(/^(Perfect|Greater|Lesser) /, '').replace(/ (I|II|III|IV|V)$/, '')
function bestOfFamily<T extends { name: string }>(list: T[]): T[] {
  const seen = new Set<string>()
  return list.filter((x) => !seen.has(family(x.name)) && seen.add(family(x.name)))
}
const better = (goal: Goal) => (a: Gain, b: Gain) => b[goal] - a[goal] || b.dps + b.ehp - a.dps - a.ehp

export const runeOptions = (s: RuneSocket, goal: Goal): RuneOption[] =>
  bestOfFamily(s.options.filter((o) => o[goal] > SMALL).sort(better(goal)))

/** ทำให้ใช้สกิลต่อเนื่องไม่ได้ เช่น ต้องเดินก่อนหรือสะสม Glory ซึ่ง PoB ไม่ได้หักออกจาก DPS */
const RESTRICTS = /Supported Skills (?:can only be used|cannot be used|[^.]*become unusable)|gain a \w+ requirement/i
export interface Pick extends Gain { name: string; stats: string[]; lineage: boolean; replaces: string; restricted: boolean }
/** support ที่น่าใส่ พร้อมช่องที่แทนแล้วได้มากสุด (replaces ว่าง = ใส่เพิ่มในช่องว่าง) */
export function supportOptions(s: Supports, goal: Goal): Pick[] {
  const room = s.owned.length < MAX_SUPPORTS
  return bestOfFamily(s.options.flatMap((o): Pick[] => {
    const choices = [...(room && o.add ? [{ replaces: '', ...o.add }] : []), ...o.swaps].sort(better(goal))
    return choices[0] && choices[0][goal] > SMALL ? [{ name: o.name, stats: o.stats, lineage: o.lineage, restricted: o.stats.some((t) => RESTRICTS.test(t)), ...choices[0] }] : []
  }).sort(better(goal)))
}
