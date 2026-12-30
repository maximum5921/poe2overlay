import type { Calc, CalcBuff, CalcSkill } from './calc'
import { headline, hitStats } from './damage'
import { MAX_EVENTS, MAX_TIME, type Fight, type FightEvent, type Source } from './fight'
import type { Build } from './pob'

export interface Step {
  name: string
  /** ดาเมจเฉลี่ยต่อฮิต รวมคริตและโอกาสโดนแล้ว */
  damage: number
  hits: number
  /** วินาทีที่ใช้ต่อการกด 1 ครั้ง */
  time: number
  cooldown: number
  /** หลังใช้ สกิลที่ตามมาทำดาเมจเพิ่ม (more) กี่ % นานกี่วินาที */
  buff: number
  buffTime: number
  /** ดาเมจต่อเนื่องต่อวินาทีหลังใช้ เช่น Ignite ใช้ซ้ำแล้วต่อเวลา ไม่ซ้อน */
  dot: number
  dotTime: number
  /** DoT ของตัวสกิลเอง บวกกับ DoT อื่นได้ ต่างจาก ailment ที่นับเฉพาะตัวแรงสุด */
  own: boolean
  /** ชื่อสกิลในผลตัวคำนวณ ใช้หาบัฟอัตโนมัติ */
  skill: string
  /** สกิลนี้ให้บัฟ/ดีบัฟที่ตัวคำนวณวัดไว้ */
  auto: boolean
  /** กดซ้ำเฉพาะตอนบัฟอัตโนมัติใกล้หมด */
  once: boolean
  critChance: number
  critMultiplier: number
  hitChance: number
  /** ข้อความเตือนว่าค่าไหนยังเป็นค่าประมาณ */
  check: string
}

export const MAX_STEPS = 12
/** ช่วงย่อยของ DoT (วินาที) */
const TICK = 0.25
const MAX_HITS = 50

const num = (v: unknown, min: number, max: number, fallback: number) =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : fallback

export function toStep(v: unknown): Step {
  const s = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>
  const text = (x: unknown) => (typeof x === 'string' ? x.slice(0, 80) : '')
  return {
    name: text(s.name) || 'สกิล',
    damage: num(s.damage, 0, 1e12, 0),
    hits: Math.round(num(s.hits, 1, MAX_HITS, 1)),
    time: num(s.time, 0, 60, 1),
    cooldown: num(s.cooldown, 0, 600, 0),
    buff: num(s.buff, -100, 10000, 0),
    buffTime: num(s.buffTime, 0, 600, 0),
    dot: num(s.dot, 0, 1e12, 0),
    dotTime: num(s.dotTime, 0, 600, 0),
    own: s.own === true,
    skill: text(s.skill),
    auto: s.auto === true,
    once: s.once === true,
    critChance: num(s.critChance, 0, 1, 0),
    critMultiplier: num(s.critMultiplier, 0, 1000, 1),
    hitChance: num(s.hitChance, 0.01, 1, 1),
    check: text(s.check)
  }
}

export const toSteps = (v: unknown): Step[] => (Array.isArray(v) ? v.slice(0, MAX_STEPS).map(toStep) : [])

/** ยังไม่มีดาเมจหรือบัฟ: ไม่เอาไปคิด ไม่งั้นจะกินเวลาแล้วทำให้ DPS ตกผิดๆ */
export const isEmpty = (s: Step) => !s.damage && !s.auto && !(s.dot && s.dotTime) && !(s.buff && s.buffTime)

/** DoT ของสกิล: ailment (Ignite/Poison/Bleed) หรือดาเมจต่อเนื่องของตัวสกิลเอง */
function dotOf(s: Record<string, number>): Pick<Step, 'dot' | 'dotTime' | 'own'> {
  const dot = s.TotalDotDPS > 0 && Number.isFinite(s.TotalDotDPS) ? s.TotalDotDPS : 0
  // เวลาพื้นฐานใช้เมื่อโค้ดไม่ได้บอกเวลาจริง
  const kinds = [
    { dps: s.TotalDot ?? 0, time: s.Duration || 4, own: true },
    { dps: s.IgniteDPS ?? 0, time: s.IgniteDuration || 5, own: false },
    { dps: s.PoisonDPS ?? 0, time: s.PoisonDuration || 4, own: false },
    { dps: s.BleedDPS ?? 0, time: s.BleedDuration || 5, own: false }
  ].sort((a, b) => b.dps - a.dps)
  return dot ? { dot, dotTime: kinds[0].dps > 0 ? kinds[0].time : 4, own: kinds[0].dps > 0 && kinds[0].own } : { dot: 0, dotTime: 0, own: false }
}

/** สกิลหลักในโค้ด PoB */
export function mainStep(b: Build): Step {
  const name = (b.mainSkill || 'สกิลหลัก') + (b.part ? ` (${b.part.name})` : '')
  const h = hitStats(b)
  const dot = dotOf(b.stats)
  const cooldown = b.stats.Cooldown > 0 ? b.stats.Cooldown : 0
  const cast = b.stats.CastRate > 0 ? 1 / b.stats.CastRate : 0
  if (!h || !(h.speed > 0)) {
    if (dot.dot) return toStep({ name, ...dot, cooldown, time: cast || 1, check: cast ? '' : 'ตรวจเวลาที่ใช้ เพราะโค้ดไม่ได้บอก' })
    return toStep({ name, damage: headline(b).dps, time: 1, check: 'ประมาณจาก DPS × 1 วินาที' })
  }
  const interval = 1 / h.speed
  // PoB จำกัดความเร็วไว้ที่คูลดาวน์ จึงต้องใช้ความเร็วก่อนจำกัด (มีเฉพาะจากตัวคำนวณ)
  const capped = cooldown > 0 && interval >= cooldown * 0.98
  return toStep({
    name, damage: h.dps / h.speed, time: capped ? cast || Math.min(1, interval) : interval, cooldown, ...dot,
    critChance: h.critChance / 100, critMultiplier: h.critDamage / 100, hitChance: h.hitChance / 100,
    check: capped && !cast && interval > 1 ? 'ตรวจเวลาที่ใช้ เพราะ PoB บอกเฉพาะคูลดาวน์' : ''
  })
}

/** สกิลจากตัวคำนวณ PoB */
export function calcStep(b: Build, s: CalcSkill, buffs: CalcBuff[] = []): Step {
  const c = { ...b, stats: s.stats, minion: s.minion }
  const buff = buffs.find((x) => x.group === s.group)
  const auto = !!buff && !buff.always
  // เวลาของดีบัฟที่ PoB ไม่ได้บอก
  // สกิลที่ใช้เพื่อบัฟเป็นหลัก ไม่ใช่เพื่อดาเมจ
  const once = auto && headline(c).dps < headline(b).dps * 0.25
  const link = { skill: s.label, auto, once, ...(auto ? { buffTime: buff.duration || 4 } : {}) }
  const guess = auto && !buff.duration ? 'ตรวจเวลาของบัฟ เพราะ PoB ไม่ได้บอก' : ''
  if (headline(c).dps > 0 || s.stats.TotalDotDPS > 0) {
    const step = mainStep(c)
    return { ...step, name: s.label, ...link, check: step.check || guess }
  }
  return toStep({
    name: s.label, time: s.stats.CastRate > 0 ? 1 / s.stats.CastRate : 1, cooldown: s.stats.Cooldown,
    buffTime: s.stats.Duration, ...link,
    check: buff?.always ? 'บัฟนี้เปิดตลอดและรวมในดาเมจแล้ว ไม่ต้องใส่ในคอมโบ'
      : auto ? guess : 'PoB วัดแล้วไม่เพิ่มดาเมจให้สกิลอื่น ถ้าในเกมเพิ่มให้ใส่ % เอง'
  })
}

const cast = (name: string) => name.replace(/ \([^)]*\)/, '')
/** เป็นอีกส่วนของสกิลที่อยู่ในคอมโบแล้ว เช่น ระเบิดของ Gas Arrow: เกิดจากการกดครั้งเดิม จึงไม่กินเวลา */
export function joinCast(step: Step, steps: { name: string }[]): Step {
  if (cast(step.name) === step.name) return step
  // กดไปแล้วกี่ครั้ง เทียบกับส่วนนี้ใส่ไปแล้วกี่ครั้ง: ใส่ลูกธนูซ้ำ = กดเพิ่ม, ใส่ระเบิดตาม = การกดเดิม
  const parts = steps.filter((s) => s.name !== cast(s.name) && cast(s.name) === cast(step.name))
  const count = (name: string) => parts.filter((s) => s.name === name).length
  if (!parts.some((s) => count(s.name) > count(step.name))) return step
  return { ...step, time: 0, check: 'ไม่คิดเวลา เพราะเป็นอีกส่วนของสกิลที่กดไปแล้ว' }
}

/** สกิลอื่นในตัวละคร: PoB ให้แค่ DPS หรือไม่มีดาเมจมาเลย */
export function skillStep(b: Build, name: string): Step {
  if (name === b.mainSkill) return mainStep(b)
  const dps = b.skills.find((s) => s.name === name)?.dps
  return toStep(dps
    ? { name, damage: dps, time: 1, check: 'ประมาณจาก DPS × 1 วินาที' }
    : { name, check: 'PoB ไม่ได้ส่งดาเมจสกิลนี้มา' })
}

export interface Use extends FightEvent { step: number }

/** บัฟที่ตัวคำนวณวัดไว้ ซึ่งรวมอยู่ในดาเมจของทุกสกิลแล้ว จึงหักออกตอนที่บัฟไม่ได้ทำงาน */
export interface Auto {
  calc: Calc
  /** กลุ่มที่ไม่อยู่ในคอมโบและผู้ใช้เลือกไม่นับ */
  off: string[]
}

/** กลุ่มบัฟที่มีในคอมโบ */
export const buffsUsed = (steps: Step[], calc: Calc): Set<string> =>
  new Set(steps.filter((s) => s.auto).map((s) => calc.skills.find((c) => c.label === s.skill)?.group ?? ''))

/**
 * เล่นคอมโบวนตามลำดับ ดาเมจลงตอนใช้เสร็จ สกิลที่ติดคูลดาวน์จะรอหรือข้ามตามที่เลือก
 * random = null ใช้ค่าเฉลี่ยแทนการสุ่ม, คืน true จาก visit เพื่อหยุด
 */
function play(steps: Step[], skip: boolean, random: (() => number) | null, until: number, loops: number, visit: (u: Use) => boolean, auto: Auto | null = null): number {
  if (steps.every(isEmpty)) return 0
  const ready = steps.map((s) => (isEmpty(s) ? Infinity : 0))
  const dotEnd = steps.map(() => 0)
  const dotRate = steps.map(() => 0)
  const buffEnd = steps.map(() => -1)
  let now = 0
  let count = 0
  const linked = steps.map((s) => auto?.calc.skills.find((c) => c.label === s.skill))
  const used = auto ? buffsUsed(steps, auto.calc) : new Set<string>()
  const timed = auto?.calc.buffs.filter((b) => !b.always) ?? []
  const autoEnd = new Map<string, number>()
  /** สัดส่วนดาเมจ [ฮิต, DoT] ของช่อง k ตามบัฟที่ทำงานอยู่ตอนนี้ */
  const buffed = (k: number): readonly [number, number] => {
    const c = linked[k]
    if (!c) return [1, 1]
    const missing = timed.filter((b) => b.group !== c.group && (used.has(b.group) ? (autoEnd.get(b.group) ?? -1) <= now + 1e-9 : auto?.off.includes(b.group)))
    return c.without[missing.map((b) => b.group).join(',')] ?? [1, 1]
  }
  /** เดินเวลาพร้อมลงดาเมจต่อเนื่อง ailment นับเฉพาะตัวที่แรงสุดในตอนนั้น */
  const advance = (to: number): boolean => {
    while (now < to - 1e-9 && count < MAX_EVENTS) {
      let best = -1
      const on: number[] = []
      let next = Math.min(to, now + TICK)
      for (const end of autoEnd.values()) if (end > now + 1e-9) next = Math.min(next, end)
      const rate = steps.map((_, k) => (dotEnd[k] > now + 1e-9 ? dotRate[k] * buffed(k)[1] : 0))
      for (let k = 0; k < steps.length; k++) {
        if (dotEnd[k] <= now + 1e-9) continue
        next = Math.min(next, dotEnd[k])
        if (steps[k].own) on.push(k)
        else if (best < 0 || rate[k] > rate[best]) best = k
      }
      if (best >= 0) on.push(best)
      if (!on.length) break
      const length = next - now
      now = next
      for (const k of on) {
        count++
        if (visit({ step: k, time: now, damage: rate[k] * length, kind: 'dot', name: steps[k].name })) return true
      }
    }
    now = to
    return false
  }
  for (let loop = 0; loop < loops; loop++) {
    let acted = false
    for (let i = 0; i < steps.length; i++) {
      const s = steps[i]
      if (isEmpty(s)) continue
      const group = linked[i]?.group
      if (s.auto && s.once && group) {
        const again = (autoEnd.get(group) ?? 0) - s.time
        if (again > now + 1e-9) {
          ready[i] = Math.max(ready[i], again)
          continue
        }
      }
      if (ready[i] > now + 1e-9) {
        if (skip) continue
        if (ready[i] > until) return now
        if (advance(ready[i])) return now
      }
      if (now + s.time > until || count >= MAX_EVENTS) return now
      acted = true
      ready[i] = now + s.cooldown
      if (advance(now + s.time)) return now
      const more = steps.reduce((m, b, k) => (buffEnd[k] >= now - 1e-9 ? m * (1 + b.buff / 100) : m), 1)
      const share = buffed(i)[0]
      if (s.damage > 0) {
        const plain = s.damage / s.hitChance / (1 + s.critChance * (s.critMultiplier - 1))
        for (let h = 0; h < s.hits; h++) {
          count++
          let kind: FightEvent['kind'] = 'hit'
          let damage = s.damage
          if (random) {
            kind = random() >= s.hitChance ? 'miss' : random() < s.critChance ? 'crit' : 'hit'
            damage = kind === 'miss' ? 0 : kind === 'crit' ? plain * s.critMultiplier : plain
          }
          if (visit({ step: i, time: now, damage: damage * more * share, kind, name: s.name })) return now
        }
      } else {
        count++
        if (visit({ step: i, time: now, damage: 0, kind: s.buff || s.auto ? 'buff' : 'cast', name: s.name })) return now
      }
      if (s.dot && s.dotTime > 0) {
        dotEnd[i] = now + s.dotTime
        dotRate[i] = s.dot * more
      }
      if (s.buff && s.buffTime > 0) buffEnd[i] = now + s.buffTime
      if (s.auto && group) autoEnd.set(group, now + s.buffTime)
    }
    // ทุกสกิลติดคูลดาวน์: รอสกิลที่พร้อมเร็วที่สุด
    if (!acted) {
      const next = Math.min(...ready)
      if (next > until || advance(next)) return now
    }
  }
  return now
}

export interface ComboResult {
  /** รอบแรก กดครบทุกสกิลตามลำดับ */
  burst: number
  burstTime: number
  /** DPS เฉลี่ยเมื่อวนคอมโบ 60 วินาที */
  dps: number
  /** ส่วนแบ่งดาเมจของแต่ละช่อง 0–1 */
  share: number[]
}

const LONG = 60

export function comboResult(steps: Step[], skip: boolean, auto: Auto | null = null): ComboResult {
  const share = steps.map(() => 0)
  if (!steps.length) return { burst: 0, burstTime: 0, dps: 0, share }
  let burst = 0
  const burstTime = play(steps, false, null, Infinity, 1, (u) => { burst += u.damage; return false }, auto)
  let total = 0
  // หารด้วยเวลาที่ใช้จริง เพราะการใช้ครั้งสุดท้ายอาจไม่จบพอดีที่วินาทีที่ 60
  const elapsed = play(steps, skip, null, LONG, Infinity, (u) => { total += u.damage; share[u.step] += u.damage; return false }, auto)
  return { burst, burstTime, dps: elapsed > 0 ? total / elapsed : 0, share: share.map((d) => (total ? d / total : 0)) }
}

/** ใช้คอมโบกับหน้าตีมอน */
export function comboSource(steps: Step[], skip: boolean, auto: Auto | null = null): Source {
  return {
    dot: 0,
    dps: comboResult(steps, skip, auto).dps,
    simulate(life, random): Fight {
      const events: FightEvent[] = []
      let left = life
      let killedAt: number | null = null
      if (steps.length) {
        play(steps, skip, random, MAX_TIME, Infinity, (u) => {
          events.push({ time: u.time, damage: u.damage, kind: u.kind, name: u.name })
          left -= u.damage
          if (left > 0) return false
          killedAt = u.time
          return true
        }, auto)
      }
      return { events, killedAt }
    }
  }
}
