import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import { toCalc } from '../src/shared/calc'
import { calcStep, comboResult, comboSource, joinCast, mainStep, skillStep, toStep, toSteps, type Step } from '../src/shared/combo'
import { killTimes } from '../src/shared/fight'
import { parseBuild } from '../src/shared/pob'

const build = () => parseBuild(readFileSync(new URL('./build.xml', import.meta.url), 'utf8'))
const step = (p: Partial<Step>) => toStep({ name: 'x', damage: 100, time: 1, ...p })

it('สกิลหลักอย่างเดียวต้องได้ DPS เท่า PoB', () => {
  const b = build()
  expect(b.actives).toEqual(['Tornado Shot', 'Lightning Arrow'])
  expect(mainStep(b)).toMatchObject({ name: 'Lightning Arrow (Projectile)', damage: 20000, time: 0.4, check: '' })
  expect(comboResult([mainStep(b)], true).dps).toBeCloseTo(50000)
})
it('เวลาใช้ที่หาร 60 ไม่ลงตัว DPS ต้องไม่เพี้ยน', () => {
  expect(comboResult([step({ time: 0.313 })], true).dps).toBeCloseTo(100 / 0.313)
})
it('สกิลอื่น: ใช้ DPS ถ้ามี ไม่งั้นบอกให้ใส่เอง', () => {
  expect(skillStep(build(), 'Tornado Shot')).toMatchObject({ damage: 8000, time: 1 })
  expect(skillStep(build(), 'Tornado Shot').check).not.toBe('')
  expect(skillStep(build(), 'Unknown')).toMatchObject({ damage: 0 })
})
it('สกิลมีคูลดาวน์: ไม่เดาเวลาใช้เงียบๆ', () => {
  const b = build()
  b.stats = { ...b.stats, Speed: 0.2, Cooldown: 5, TotalDPS: 1000 }
  expect(mainStep(b)).toMatchObject({ damage: 5000, time: 1, cooldown: 5 })
  expect(mainStep(b).check).not.toBe('')
})
it('รอบแรก: ลำดับมีผลกับบัฟ และจำนวนฮิต', () => {
  const buff = step({ damage: 0, buff: 50, buffTime: 10 })
  expect(comboResult([buff, step({ hits: 3 })], true)).toMatchObject({ burst: 450, burstTime: 2 })
  expect(comboResult([step({ hits: 3 }), buff], true).burst).toBe(300)
})
it('บัฟหมดอายุ, คูณกันข้ามสกิล และบัฟตัวเองไม่ซ้อน', () => {
  const buff = step({ damage: 0, buff: 50, buffTime: 1 })
  expect(comboResult([buff, step({}), step({})], true).burst).toBe(250)
  const two = step({ damage: 0, buff: 100, buffTime: 10 })
  expect(comboResult([{ ...buff, buffTime: 10 }, two, step({})], true).burst).toBe(300)
  // ใช้ซ้ำแล้วต่ออายุ ไม่ใช่คูณเพิ่มเรื่อยๆ
  expect(comboResult([step({ buff: 100, buffTime: 5 })], true).dps).toBeCloseTo((100 + 59 * 200) / 60)
})
it('คูลดาวน์: ข้าม เทียบกับ รอ', () => {
  const big = step({ damage: 1000, cooldown: 10 })
  const small = step({})
  // 60 วิ: big 6 ครั้ง + small 54 ครั้ง
  expect(comboResult([big, small], true).dps).toBeCloseTo((6 * 1000 + 54 * 100) / 60)
  // รอ: วนรอบละ 10 วิ
  expect(comboResult([big, small], false).dps).toBeCloseTo((6 * 1000 + 6 * 100) / 60)
  // ทุกสกิลติดคูลดาวน์พร้อมกันต้องไม่ค้าง
  expect(comboResult([big], true).dps).toBeCloseTo(100)
})
it('ส่วนแบ่งดาเมจรวมเป็น 1', () => {
  const r = comboResult([step({ damage: 300 }), step({})], true)
  expect(r.share).toEqual([0.75, 0.25])
  expect(comboResult([], true)).toEqual({ burst: 0, burstTime: 0, dps: 0, share: [] })
})
it('ตีมอนด้วยคอมโบ: ค่าเฉลี่ยจากการสุ่มใกล้ค่าที่คำนวณ และจบเสมอ', () => {
  let seed = 7
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  const src = comboSource([step({ critChance: 0.5, critMultiplier: 3, hitChance: 0.8 }), step({ damage: 0, buff: 20, buffTime: 5 })], true)
  const t = killTimes(src, src.dps * 100, random)!
  expect(t.typical).toBeGreaterThan(90)
  expect(t.typical).toBeLessThan(110)
  expect(src.simulate(1e15, random).killedAt).toBeNull()
  expect(comboSource([], true).simulate(10, random)).toEqual({ events: [], killedAt: null })
})
it('ค่าจากที่บันทึกไว้หรือช่องว่างถูกจำกัดช่วง', () => {
  expect(toStep({ damage: '', time: 0, hits: 1e9, cooldown: -5, hitChance: 0 })).toMatchObject({ damage: 0, time: 0, hits: 50, cooldown: 0, hitChance: 0.01 })
  expect(toSteps('x')).toEqual([])
  expect(toSteps(Array(50).fill({}))).toHaveLength(12)
})
it('สกิลหลักมี Ignite: คอมโบต้องได้เท่า DPS รวมของ PoB', () => {
  const b = build()
  b.stats = { ...b.stats, TotalDPS: 9518.4, Speed: 1.9584, CombinedDPS: 11118.4, IgniteDPS: 1600, TotalDotDPS: 1600 }
  const s = mainStep(b)
  expect(s).toMatchObject({ dot: 1600, dotTime: 5 })
  const dps = comboResult([s], true).dps
  expect(dps).toBeGreaterThan(11118.4 * 0.998)
  expect(dps).toBeLessThanOrEqual(11118.4)
})
it('DoT: หมดเวลา ไม่ซ้อน และใช้ตัวที่แรงสุด', () => {
  const dot = (d: number, t: number) => step({ damage: 0, dot: d, dotTime: t })
  // กด 1 วิ แล้ว DoT 2 วิ จากนั้นว่างจนครบ 10 วิ
  expect(comboResult([{ ...dot(100, 2), cooldown: 10 }], true).dps).toBeCloseTo(100 * 2 * 5 / 51 , 0)
  expect(comboResult([dot(100, 9), dot(300, 9), step({ damage: 0, buff: 1, buffTime: 1 })], true).burst).toBeCloseTo(100 + 300)
})
it('สกิลที่ยังไม่มีดาเมจต้องไม่ทำให้ DPS ตก', () => {
  const empty = step({ damage: 0 })
  expect(comboResult([empty, step({})], true)).toMatchObject({ burst: 100, burstTime: 1, dps: 100, share: [0, 1] })
  expect(comboResult([empty, step({ cooldown: 5 })], false).dps).toBeGreaterThan(0)
  expect(comboResult([empty], true).dps).toBe(0)
})
it('เวลา 0 = ดาเมจเสริมของการกดเดิม และไม่ค้างถ้าทุกตัวเป็น 0', () => {
  expect(comboResult([step({}), step({ damage: 500, time: 0 })], true).dps).toBeCloseTo(600)
  expect(comboResult([step({ time: 0 })], true).dps).toBe(0)
})
it('บอกว่าดาเมจเป็นของส่วนไหนของสกิล', () => {
  const xml = readFileSync(new URL('./build.xml', import.meta.url), 'utf8')
  expect(parseBuild(xml).part).toEqual({ name: 'Projectile', others: ['Beam'] })
  const beam = xml.replace(/(<Gem nameSpec="Lightning Arrow"[^>]*?)\/>/, '$1><StatSetIndex grantedEffect="LightningArrowPlayer" index="2"/></Gem>')
  expect(parseBuild(beam).part).toEqual({ name: 'Beam', others: ['Projectile'] })
})
// ตัวเลขแบบเดียวกับที่ engine/glue.lua ส่งมา
const raw = { skills: [
  { group: 1, id: 'V', got: 'V', name: 'Blazing Vortex', part: 'Impact', stats: { TotalDPS: 1334.17, AverageDamage: 5547.5, Speed: 0.2405, CastRate: 2, Cooldown: 4.158, TotalDotDPS: 32, IgniteDPS: 32, IgniteDuration: 2.68 } },
  { group: 1, id: 'V', got: 'V', name: 'Blazing Vortex', part: 'Tornado', stats: { TotalDPS: 0, Speed: 0.2405, CastRate: 2, Cooldown: 4.158, TotalDot: 705, TotalDotDPS: 705, Duration: 15 } },
  { group: 2, id: 'G', got: 'G', main: true, name: 'Gas Arrow', part: 'Arrow', stats: { TotalDPS: 9518, Speed: 2, TotalDotDPS: 1600, IgniteDPS: 1600, IgniteDuration: 2.68 } },
  { group: 2, id: 'G', got: 'G', name: 'Gas Arrow', part: 'Explosion', stats: { TotalDPS: 90000, Speed: 2, TotalDotDPS: 28000, IgniteDPS: 28000, IgniteDuration: 2.68 } },
  { group: 3, id: 'M', got: 'M', name: 'Projected Mirage', stats: { TotalDPS: 0, Duration: 6, Cooldown: 5, CastRate: 1 } },
  { group: 3, id: 'G', got: 'G', name: 'Gas Arrow', part: 'Arrow', stats: { TotalDPS: 8300, Speed: 2 } },
  { group: 4, id: 'A', got: 'B', name: 'Wrong', stats: {} },
  { group: 5, id: 'E', got: 'E', name: 'Broken', error: 'x' }
] }
it('ผลตัวคำนวณ: ตัดรายการที่ใช้ไม่ได้ และชื่อไม่ซ้ำ', () => {
  expect(toCalc(raw).skills.map((s) => s.label)).toEqual(['Blazing Vortex (Impact)', 'Blazing Vortex (Tornado)', 'Gas Arrow (Arrow)', 'Gas Arrow (Explosion)', 'Projected Mirage', 'Gas Arrow (Arrow) · Projected Mirage'])
  expect(toCalc(null)).toEqual({ skills: [], buffs: [] })
  expect(toCalc({ skills: [1, null, {}], buffs: [null, 3] })).toEqual({ skills: [], buffs: [] })
})
it('คอมโบจากตัวคำนวณ: คูลดาวน์ใช้เวลาร่ายจริง, อีกส่วนไม่กินเวลา, DoT คนละแบบบวกกัน', () => {
  const s = toCalc(raw).skills
  const impact = calcStep(build(), s[0])
  expect(impact).toMatchObject({ time: 0.5, cooldown: 4.158, dotTime: 2.68, own: false, check: '' })
  expect(impact.damage).toBeCloseTo(5547.5, -1)
  const tornado = joinCast(calcStep(build(), s[1]), [impact])
  expect(tornado).toMatchObject({ damage: 0, dot: 705, dotTime: 15, own: true, time: 0, cooldown: 4.158 })
  const arrow = joinCast(calcStep(build(), s[2]), [impact, tornado])
  expect(arrow.time).toBe(0.5)
  const boom = joinCast(calcStep(build(), s[3]), [impact, tornado, arrow])
  expect(boom).toMatchObject({ time: 0, damage: 45000 })
  // กดซ้ำต้องคิดเวลา แล้วระเบิดของครั้งที่สองไม่คิด
  expect(joinCast(calcStep(build(), s[2]), [arrow, boom]).time).toBe(0.5)
  expect(joinCast(calcStep(build(), s[3]), [arrow, boom, arrow]).time).toBe(0)
  // คนละกลุ่ม (Mirage) ไม่ใช่การกดเดียวกัน
  expect(joinCast(calcStep(build(), s[5]), [arrow]).time).toBe(0.5)
  expect(calcStep(build(), s[4])).toMatchObject({ damage: 0, time: 1, cooldown: 5, buffTime: 6 })
  // Ignite แรงสุดตัวเดียว + Tornado
  const r = comboResult([tornado, arrow, boom], true).dps
  expect(r).toBeGreaterThan((9518 + 90000 + 28000 + 705) * 0.98)
  expect(r).toBeLessThan(9518 + 90000 + 28000 + 705)
})
it('บัฟอัตโนมัติ: ไม่นับซ้ำ มีผลเฉพาะช่วงที่ทำงาน และหลายตัวใช้ค่าที่วัดร่วมกัน', () => {
  const without = { 1: [0.5, 0.5], 2: [0.8, 0.8], '1,2': [0.25, 0.25] }
  const calc = toCalc({
    skills: [
      { group: 1, id: 'C', got: 'C', name: 'Curse', stats: { TotalDPS: 0, CastRate: 1 } },
      { group: 2, id: 'F', got: 'F', name: 'Bomb', stats: { TotalDPS: 0, CastRate: 1 } },
      { group: 3, id: 'H', got: 'H', name: 'Hit', stats: { TotalDPS: 100, Speed: 1 }, without },
      { group: 4, id: 'P', got: 'P', name: 'Aura', stats: { TotalDPS: 0 } }
    ],
    buffs: [
      { group: 1, name: 'Curse', effect: 1, always: false, duration: 2 }, { group: 2, name: 'Bomb', effect: 0.25, always: false },
      { group: 4, name: 'Aura', effect: 0.2, always: true }
    ]
  })
  const [curse, bomb, hit, aura] = calc.skills.map((s) => calcStep(build(), s, calc.buffs))
  const run = (steps: Step[], off: string[] = []) => comboResult(steps, true, { calc, off })
  expect(curse).toMatchObject({ damage: 0, auto: true, buffTime: 2, buff: 0, check: '' })
  expect(bomb).toMatchObject({ auto: true, buffTime: 4 })
  expect(bomb.check).not.toBe('')
  // ไม่มีบัฟในคอมโบ: เท่าเลขของ PoB เว้นแต่เลือกไม่นับ
  expect(run([hit]).dps).toBeCloseTo(100)
  expect(run([hit], ['1']).dps).toBeCloseTo(50)
  expect(run([hit], ['1', '2']).dps).toBeCloseTo(25)
  // กดก่อนได้เต็ม กดทีหลังรอบแรกยังไม่ได้
  expect(run([curse, hit]).burst).toBeCloseTo(100)
  expect(run([hit, curse]).burst).toBeCloseTo(50)
  // บัฟ 2 วิ ฮิตที่ 1 ยังอยู่ ฮิตที่ 2 และ 3 หมดแล้ว
  expect(run([curse, hit, hit, hit]).burst).toBeCloseTo(200)
  // กดบัฟซ้ำเฉพาะตอนใกล้หมด: 1 ครั้งต่อบัฟ ไม่ใช่ทุกรอบ และไม่ค้างถ้ามีแต่บัฟ
  expect(curse.once).toBe(true)
  const long = { ...curse, buffTime: 10 }
  expect(run([long, hit]).dps).toBeCloseTo(90, 0)
  expect(run([{ ...long, once: false }, hit]).dps).toBeCloseTo(50, 0)
  expect(comboResult([long, hit], false, { calc, off: [] }).dps).toBeCloseTo(90, 0)
  expect(run([long]).dps).toBe(0)
  // ไม่ใส่ Bomb แต่ปิดไว้ ใช้ค่าที่วัดร่วมกัน
  expect(run([hit, curse], ['2']).burst).toBeCloseTo(25)
  expect(aura).toMatchObject({ auto: false })
  expect(aura.check).toContain('เปิดตลอด')
  // บันทึกแล้วโหลดกลับมายังมีบัฟ
  expect(toSteps(JSON.parse(JSON.stringify([curse, hit])))).toEqual([curse, hit])
})
it('บัฟอัตโนมัติมีผลกับ DoT ระหว่างที่ทำงาน', () => {
  const calc = toCalc({
    skills: [
      { group: 1, id: 'C', got: 'C', name: 'Curse', stats: { TotalDPS: 0, CastRate: 1 } },
      { group: 2, id: 'D', got: 'D', name: 'Burn', stats: { TotalDPS: 0, CastRate: 1, TotalDot: 100, TotalDotDPS: 100, Duration: 50 }, without: { 1: [1, 0.5] } }
    ],
    buffs: [{ group: 1, name: 'Curse', effect: 1, always: false, duration: 3.1 }]
  })
  const [curse, burn] = calc.skills.map((s) => calcStep(build(), s, calc.buffs))
  // ร่ายวินาทีที่ 1 และ 2, curse หมดที่ 4.1, ช่วงว่าง 5 วิ
  const idle = step({ damage: 0, buff: 1, buffTime: 1, time: 5 })
  expect(comboResult([curse, burn, idle], true, { calc, off: [] }).burst).toBeCloseTo(210 + 2.9 * 50)
})
