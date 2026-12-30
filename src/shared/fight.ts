import { headline, hitStats, scaleHit, type WeaponDps, type WhatIf } from './damage'
import type { Build } from './pob'

/** เลือดพื้นฐานของมอนเลเวล 1–100 จาก Path of Building PoE2 (src/Data/Misc.lua: monsterLifeTable) */
const LIFE = [ 15, 20, 24, 28, 33, 38, 45, 50, 58, 67, 78, 89, 103, 118, 134, 158, 178, 200, 224, 249, 276, 305, 335, 366, 400, 434, 472, 510, 551, 593, 637, 683, 731, 790, 853, 921, 995, 1074, 1160, 1253, 1353, 1462, 1578, 1705, 1841, 1967, 2101, 2244, 2395, 2556, 2726, 2909, 3102, 3307, 3525, 3756, 4002, 4264, 4540, 4834, 5147, 5478, 5829, 6203, 6555, 7079, 7646, 8257, 8918, 11148, 11984, 12882, 13849, 14887, 18609, 20005, 21505, 23118, 24852, 31065, 31997, 32956, 33945, 34963, 36012, 37093, 38206, 39352, 40532, 41748, 43001, 44291, 45619, 46988, 48398, 49850, 51345, 52885, 54472, 56106]

export const MAX_LEVEL = LIFE.length

export const MONSTERS = [
  { id: 'normal', name: 'มอนธรรมดา', life: 1 },
  // poe2db: Life 990% (เลเวล 74 = 147,381)
  { id: 'arbiter', name: 'บอส Arbiter of Ash', life: 9.9 }
] as const

/** เลือดก่อนรวมบัฟมอนและ mod แมพ ซึ่งใส่เพิ่มเป็น % ได้ */
export function monsterLife(level: number, multiplier: number, extraPercent: number): number {
  const l = Math.min(MAX_LEVEL, Math.max(1, Math.round(level) || 1))
  return Math.max(1, Math.floor(LIFE[l - 1] * multiplier * Math.max(0, 1 + extraPercent / 100)))
}

export interface Attacker {
  /** ดาเมจต่อครั้งเมื่อโดนและไม่คริต */
  hit: number
  /** ครั้งต่อวินาที, 0 = ทำดาเมจต่อเนื่องอย่างเดียว */
  speed: number
  /** 0–1 */
  critChance: number
  critMultiplier: number
  /** 0–1 */
  hitChance: number
  /** ดาเมจต่อเนื่องต่อวินาที */
  dot: number
}

const ratio = (percent: number) => Math.min(1, Math.max(0, percent / 100))

export function fromBuild(b: Build, w: WhatIf | null): Attacker {
  const base = hitStats(b)
  if (!base || !(base.speed > 0) || !(base.hitChance > 0)) {
    return { hit: 0, speed: 0, critChance: 0, critMultiplier: 1, hitChance: 1, dot: headline(b).dps }
  }
  const s = scaleHit(base, w ?? { more: 0, speed: 0, critChance: base.critChance, critDamage: base.critDamage, hitChance: base.hitChance })
  const critChance = ratio(s.critChance)
  const critMultiplier = Math.max(0, s.critDamage / 100)
  // ย้อนจาก DPS ของ PoB เพื่อให้ค่าเฉลี่ยของการจำลองตรงกับ DPS ที่แสดง
  const perHit = base.dps / base.speed / ratio(base.hitChance) /
    (1 + ratio(base.critChance) * (base.critDamage / 100 - 1))
  const dot = b.stats.TotalDotDPS
  return {
    hit: perHit * Math.max(0, 1 + s.more / 100), speed: s.speed, critChance, critMultiplier,
    hitChance: ratio(s.hitChance), dot: dot > 0 && Number.isFinite(dot) ? dot : 0
  }
}

/** ตีธรรมดาด้วยอาวุธเปล่า ไม่มีสกิลหรือ passive */
export function fromWeapon(w: WeaponDps): Attacker {
  return { hit: w.total / w.attacks, speed: w.attacks, critChance: ratio(w.crit), critMultiplier: 2, hitChance: 1, dot: 0 }
}

export const expectedDps = (a: Attacker) =>
  a.hit * a.speed * a.hitChance * (1 + a.critChance * (a.critMultiplier - 1)) + a.dot

export interface FightEvent { time: number; damage: number; kind: 'hit' | 'crit' | 'miss' | 'buff' | 'cast' | 'dot'; name?: string }
export interface Fight { events: FightEvent[]; /** วินาทีที่มอนตาย, null ถ้าไม่ตายในเวลาที่กำหนด */ killedAt: number | null }

/** แหล่งดาเมจที่เอาไปตีมอนได้: สกิลเดียวหรือคอมโบ */
export interface Source {
  dot: number
  /** DPS เฉลี่ย */
  dps: number
  simulate(life: number, random: () => number): Fight
}

export const attackerSource = (a: Attacker): Source => ({ dot: a.dot, dps: expectedDps(a), simulate: (life, random) => simulate(a, life, random) })

/** นานสุดที่จำลอง (วินาที) */
export const MAX_TIME = 300
export const MAX_EVENTS = 20_000

export function simulate(a: Attacker, life: number, random: () => number = Math.random): Fight {
  const events: FightEvent[] = []
  let left = life
  let now = 0
  if (a.speed > 0) {
    const step = 1 / a.speed
    for (let i = 1; i * step <= MAX_TIME && i <= MAX_EVENTS; i++) {
      const next = i * step
      const tick = a.dot * (next - now)
      if (tick >= left) return { events, killedAt: now + left / a.dot }
      left -= tick
      now = next
      const kind = random() >= a.hitChance ? 'miss' : random() < a.critChance ? 'crit' : 'hit'
      const damage = kind === 'miss' ? 0 : kind === 'crit' ? a.hit * a.critMultiplier : a.hit
      events.push({ time: now, damage, kind })
      left -= damage
      if (left <= 0) return { events, killedAt: now }
    }
    return { events, killedAt: null }
  }
  const time = a.dot > 0 ? life / a.dot : Infinity
  return { events, killedAt: time <= MAX_TIME ? time : null }
}

/** เลือดที่เหลือ ณ เวลาหนึ่งของการตีที่จำลองไว้ */
export function lifeAt(f: Fight, dot: number, life: number, time: number): number {
  if (f.killedAt !== null && time >= f.killedAt) return 0
  let left = life - dot * time
  for (const e of f.events) {
    if (e.time > time) break
    left -= e.damage
  }
  return Math.max(0, left)
}

/** เวลาฆ่าจากการจำลองหลายรอบ, null ถ้าโดยเฉลี่ยนานเกินที่จำลอง */
export function killTimes(s: Source, life: number, random: () => number = Math.random, runs = 300) {
  if (!(s.dps > 0) || life / s.dps > MAX_TIME * 0.8) return null
  const times: number[] = []
  for (let i = 0; i < runs; i++) times.push(s.simulate(life, random).killedAt ?? Infinity)
  times.sort((x, y) => x - y)
  const at = (q: number) => times[Math.floor((runs - 1) * q)]
  return { fast: at(0.1), typical: at(0.5), slow: at(0.9) }
}
