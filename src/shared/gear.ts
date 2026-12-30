/** ผลของของสวมใส่ต่อสกิลหนึ่ง วัดโดยตัวคำนวณ PoB (engine/glue.lua) */
export interface GearMod { text: string; dps: number | null; ehp: number | null; unread: boolean }
export interface GearItem {
  slot: string
  name: string
  base: string
  rarity: string
  /** ชุดอาวุธที่สกิลนี้ไม่ได้ใช้ */
  unused: boolean
  /** ถอดแล้วสกิลนี้ใช้ไม่ได้หรือไม่มีดาเมจ */
  needed: boolean
  /** 0.1 = ชิ้นนี้เพิ่มให้ 10% เทียบกับไม่ใส่ */
  dps: number
  ehp: number
  mods: GearMod[]
}
export interface Swap {
  slot: string
  replaces: string
  /** null = ใส่แล้วสกิลนี้ใช้ไม่ได้ */
  dps: number | null
  ehp: number | null
  stats: { label: string; value: number; good: boolean }[]
  short: { name: string; need: number; have: number }[]
}

const obj = (v: unknown) => (v && typeof v === 'object' ? v : {}) as Record<string, unknown>
const text = (v: unknown) => (typeof v === 'string' ? v.slice(0, 300) : '')
const rows = (v: unknown) => (Array.isArray(v) ? v.slice(0, 100).map(obj) : [])
const maybe = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null)
const num = (v: unknown) => maybe(v) ?? 0

const SLOTS: [RegExp, string][] = [
  [/^Weapon 1/, 'อาวุธหลัก'], [/^Weapon 2/, 'มือรอง'], [/^Helmet/, 'หมวก'], [/^Body Armour/, 'เกราะตัว'], [/^Gloves/, 'ถุงมือ'], [/^Boots/, 'รองเท้า'],
  [/^Amulet/, 'สร้อยคอ'], [/^Belt/, 'เข็มขัด'], [/^Ring (\d)/, 'แหวน $1'], [/^Charm (\d)/, 'Charm $1'], [/^Flask (\d)/, 'Flask $1'], [/^Jewel/, 'Jewel']
]
export function slotName(slot: string): string {
  const hit = SLOTS.find(([re]) => re.test(slot))
  if (!hit) return slot
  const name = hit[1].replace('$1', slot.match(hit[0])?.[1] ?? '')
  return slot.startsWith('Weapon') ? `${name} ชุด ${slot.includes('Swap') ? 2 : 1}` : name
}

const STATS: [string, string, string][] = [
  ['Life', 'Life', ''], ['EnergyShield', 'Energy Shield', ''], ['Armour', 'Armour', ''], ['Evasion', 'Evasion', ''], ['Spirit', 'Spirit', ''],
  ['FireResist', 'ต้านไฟ', '%'], ['ColdResist', 'ต้านเย็น', '%'], ['LightningResist', 'ต้านสายฟ้า', '%'], ['ChaosResist', 'ต้าน Chaos', '%']
]

export const toGear = (raw: unknown): GearItem[] => rows(obj(raw).items).filter((r) => text(r.name)).map((r) => ({
  slot: slotName(text(r.slot)), name: text(r.name), base: text(r.base), rarity: text(r.rarity), unused: r.unused === true, needed: r.needed === true,
  dps: num(r.dps), ehp: num(r.ehp), mods: rows(r.mods).filter((m) => text(m.text)).map((m) => ({ text: text(m.text), dps: maybe(m.dps), ehp: maybe(m.ehp), unread: m.unread === true }))
}))

export const toSwaps = (raw: unknown): Swap[] => rows(obj(raw).slots).map((r) => {
  const speed = num(obj(r.stats).EffectiveMovementSpeedMod)
  const stats = STATS.flatMap(([key, label, unit]) => {
    const v = Math.round(num(obj(r.stats)[key]))
    return v ? [{ label: `${label} ${v > 0 ? '+' : ''}${v}${unit}`, value: v, good: v > 0 }] : []
  })
  const move = Math.round(speed * 100)
  if (move) stats.push({ label: `ความเร็วเดิน ${move > 0 ? '+' : ''}${move}%`, value: move, good: move > 0 })
  return {
    slot: slotName(text(r.slot)), replaces: text(r.replaces), dps: r.needed === true ? null : maybe(r.dps), ehp: r.needed === true ? null : maybe(r.ehp), stats,
    short: rows(r.short).map((s) => ({ name: text(s.name), need: num(s.need), have: num(s.have) }))
  }
})

const SMALL = 0.0005
export const changed = (v: number | null): v is number => v !== null && Math.abs(v) >= SMALL
export const percent = (v: number) => `${v > 0 ? '+' : ''}${(v * 100).toFixed(1)}%`
