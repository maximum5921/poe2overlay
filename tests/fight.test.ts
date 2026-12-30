import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import { hitStats, whatIf } from '../src/shared/damage'
import { attackerSource, expectedDps, fromBuild, fromWeapon, killTimes, lifeAt, monsterLife, simulate, type Attacker } from '../src/shared/fight'
import { parseBuild } from '../src/shared/pob'

const build = () => parseBuild(readFileSync(new URL('./build.xml', import.meta.url), 'utf8'))
const plain: Attacker = { hit: 100, speed: 2, critChance: 0, critMultiplier: 2, hitChance: 1, dot: 0 }
function seeded(seed = 1) {
  return () => (seed = (seed * 16807) % 2147483647) / 2147483647
}

it('เลือดมอนตรงกับ poe2db', () => {
  expect(monsterLife(74, 9.9, 0)).toBe(147381)
  expect(monsterLife(68, 9.9, 0)).toBe(81744)
  expect(monsterLife(82, 1, 50)).toBe(49434)
  expect(monsterLife(999, 1, 0)).toBe(56106)
  expect(monsterLife(NaN, 1, 0)).toBe(15)
})
it('ค่าเฉลี่ยตรงกับ DPS ของ PoB ทั้งก่อนและหลังปรับ', () => {
  const b = build()
  expect(expectedDps(fromBuild(b, null))).toBeCloseTo(50000)
  const w = { more: 20, speed: 10, critChance: 60, critDamage: 400, hitChance: 80 }
  expect(expectedDps(fromBuild(b, w))).toBeCloseTo(whatIf(hitStats(b)!, w))
  b.stats.TotalDotDPS = 1000
  expect(expectedDps(fromBuild(b, null))).toBeCloseTo(51000)
})
it('ฮิตตายตัว: 450 เลือด ฮิตละ 100 ตี 5 ครั้งใน 2.5 วิ', () => {
  const f = simulate(plain, 450)
  expect(f.killedAt).toBeCloseTo(2.5)
  expect(f.events).toHaveLength(5)
  expect(lifeAt(f, 0, 450, 1.1)).toBe(250)
  expect(lifeAt(f, 0, 450, 2.5)).toBe(0)
})
it('DoT ฆ่าระหว่างฮิตได้ และสกิลที่ไม่มีฮิต', () => {
  expect(simulate({ ...plain, dot: 1000 }, 250).killedAt).toBeCloseTo(0.25)
  expect(simulate({ ...plain, speed: 0, dot: 100 }, 250).killedAt).toBeCloseTo(2.5)
  const b = build()
  b.stats.TotalDPS = 0
  expect(fromBuild(b, null)).toMatchObject({ speed: 0, dot: 60000 })
})
it('พลาดตลอดหรือดาเมจ 0 ต้องจบ ไม่ค้าง', () => {
  expect(simulate({ ...plain, hitChance: 0 }, 100).killedAt).toBeNull()
  expect(simulate({ ...plain, speed: 0 }, 100).killedAt).toBeNull()
  expect(simulate({ ...plain, hit: 0, speed: 1e9 }, 100).events.length).toBeLessThanOrEqual(20000)
  expect(killTimes(attackerSource({ ...plain, hitChance: 0 }), 100)).toBeNull()
})
it('จำลองหลายรอบได้เวลาใกล้ค่าที่ควรเป็น', () => {
  const a = { ...plain, critChance: 0.5, hitChance: 0.8 }
  const t = killTimes(attackerSource(a), 24000, seeded())!
  expect(t.typical).toBeGreaterThan(95)
  expect(t.typical).toBeLessThan(105)
  expect(t.fast).toBeLessThan(t.slow)
})
it('อาวุธเปล่า', () => {
  expect(expectedDps(fromWeapon({ name: 'x', physical: 180, elemental: 0, chaos: 0, total: 180, withCrit: 189, attacks: 1.2, crit: 5 }))).toBeCloseTo(189)
})
