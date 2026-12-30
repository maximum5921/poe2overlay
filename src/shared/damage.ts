import type { ParsedItem } from './item'
import type { Build } from './pob'

export interface WeaponDps {
  name: string
  physical: number
  elemental: number
  chaos: number
  total: number
  /** รวมผลคริตจากโบนัสพื้นฐาน +100% */
  withCrit: number
  attacks: number
  crit: number
}

const average = (text: string) =>
  [...text.matchAll(/([\d.]+)\s*[-–]\s*([\d.]+)/g)].reduce((sum, m) => sum + (Number(m[1]) + Number(m[2])) / 2, 0)

/** DPS ของตัวอาวุธเองจากค่าที่เกมแสดง คืน null ถ้าไม่ใช่อาวุธโจมตี */
export function weaponDps(item: ParsedItem): WeaponDps | null {
  const props = new Map(item.properties.map((p) => {
    const at = p.indexOf(': ')
    return [p.slice(0, at), p.slice(at + 2)] as const
  }))
  const attacks = parseFloat(props.get('Attacks per Second') ?? '')
  if (!(attacks > 0)) return null
  const dps = (...names: string[]) => names.reduce((s, n) => s + average(props.get(`${n} Damage`) ?? ''), 0) * attacks
  const physical = dps('Physical')
  const elemental = dps('Elemental', 'Fire', 'Cold', 'Lightning')
  const chaos = dps('Chaos')
  const total = physical + elemental + chaos
  if (!total) return null
  const crit = parseFloat(props.get('Critical Hit Chance') ?? '') || 0
  return { name: item.name, physical, elemental, chaos, total, withCrit: total * (1 + crit / 100), attacks, crit }
}

export const percentChange = (now: number, before: number) => (before > 0 ? (now / before - 1) * 100 : 0)

export interface HitStats {
  dps: number
  average: number
  speed: number
  critChance: number
  /** ดาเมจตอนคริตเป็น % ของปกติ เช่น 250 = 2.5 เท่า */
  critDamage: number
  hitChance: number
}

/** ค่าฮิตของสกิลหลัก คืน null ถ้าสกิลนั้นไม่ได้ทำดาเมจด้วยฮิต */
export function hitStats(b: Build): HitStats | null {
  const s = b.stats
  if (!(s.TotalDPS > 0) || !Number.isFinite(s.TotalDPS)) return null
  return {
    dps: s.TotalDPS,
    average: s.AverageDamage ?? s.AverageHit ?? 0,
    speed: s.HitSpeed ?? s.Speed ?? 0,
    critChance: s.CritChance ?? 0,
    critDamage: (s.CritMultiplier || 1) * 100,
    hitChance: s.HitChance ?? 100
  }
}

export interface WhatIf { more: number; speed: number; critChance: number; critDamage: number; hitChance: number }

const clamp = (n: number, min: number, max: number) => (Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : min)
const critFactor = (chance: number, damage: number) => 1 + (clamp(chance, 0, 100) / 100) * (Math.max(0, damage) / 100 - 1)

/** ค่าฮิตหลังปรับ */
export const scaleHit = (base: HitStats, w: WhatIf) => ({ ...w, speed: base.speed * Math.max(0, 1 + w.speed / 100) })

/** ปรับ DPS ของ PoB ด้วยอัตราส่วน: ตัวคูณดาเมจ x ความเร็ว x คริต x โอกาสโดน */
export function whatIf(base: HitStats, w: WhatIf): number {
  const hit = base.hitChance > 0 ? clamp(w.hitChance, 0, 100) / base.hitChance : 1
  return base.dps * Math.max(0, 1 + w.more / 100) * Math.max(0, 1 + w.speed / 100) * hit *
    (critFactor(w.critChance, w.critDamage) / critFactor(base.critChance, base.critDamage))
}

/** DPS ที่ใช้เป็นตัวเลขหลัก */
export function headline(b: Build): { label: string; dps: number } {
  const { FullDPS = 0, CombinedDPS = 0, TotalDPS = 0 } = b.stats
  if (FullDPS > 0) return { label: 'DPS รวมทุกสกิลที่เลือกใน PoB', dps: FullDPS }
  const own = Math.max(CombinedDPS, TotalDPS)
  const minion = b.minion.CombinedDPS ?? b.minion.TotalDPS ?? 0
  if (minion > own) return { label: 'DPS ของมินเนียน', dps: minion }
  return { label: 'DPS สกิลหลัก', dps: own }
}

export function formatDps(n: number): string {
  if (n === Infinity) return '∞'
  if (!Number.isFinite(n)) return '–'
  if (n >= 1e6) return `${(n / 1e6).toFixed(2)}M`
  return Math.round(n).toLocaleString('en-US')
}
