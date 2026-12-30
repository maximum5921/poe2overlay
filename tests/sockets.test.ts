import { expect, it } from 'vitest'
import { runeOptions, supportOptions, toRunes, toSupports } from '../src/shared/sockets'

it('รูน: เรียงตามเป้าหมาย เอา tier ดีสุดของแต่ละตระกูล และซ่อน Bonded', () => {
  const [s] = toRunes({ sockets: [{ slot: 'Helmet', item: 'H', rune: 'X', dps: 0.1, ehp: 0, stats: ['a', 'Bonded: b'], options: [
    { name: 'Greater Desert Rune', dps: 0.07, ehp: 0 }, { name: 'Perfect Desert Rune', dps: 0.08, ehp: 0 }, { name: 'Desert Rune', dps: 0.06, ehp: 0 },
    { name: 'Perfect Body Rune', dps: -0.02, ehp: 0.03 }
  ] }] })
  expect(s).toMatchObject({ slot: 'หมวก', stats: ['a'], gain: { dps: 0.1, ehp: 0 } })
  expect(runeOptions(s, 'dps').map((o) => o.name)).toEqual(['Perfect Desert Rune'])
  expect(runeOptions(s, 'ehp').map((o) => o.name)).toEqual(['Perfect Body Rune'])
})
it('ช่องว่างและช่องที่วัดไม่ได้', () => {
  expect(toRunes({ sockets: [{ slot: 'Boots', item: 'B' }] })[0]).toMatchObject({ rune: '', gain: null, options: [] })
})

const owned = (n: number) => Array.from({ length: n }, (_, i) => ({ name: `S${i}`, dps: 0.1, ehp: 0 }))
const options = [
  { name: 'Ignite I', add: { dps: 0.2, ehp: 0 }, swaps: [{ replaces: 'S0', dps: 0.1, ehp: 0 }, { replaces: 'S1', dps: 0.15, ehp: 0 }] },
  { name: 'Ignite II', swaps: [{ replaces: 'S0', dps: 0.18, ehp: 0 }] },
  { name: 'Bad', add: { dps: 0.01, ehp: 0 }, swaps: [{ replaces: 'S0', dps: -0.1, ehp: 0 }] }
]
it('support: ช่องเต็มต้องแทนตัวเดิม เลือกช่องที่ได้มากสุด', () => {
  expect(supportOptions(toSupports({ owned: owned(5), options }), 'dps').map((p) => [p.name, p.replaces])).toEqual([['Ignite II', 'S0']])
})
it('support: ยังมีช่องว่าง ใส่เพิ่มได้ ยกเว้นตัวที่ชนกับของเดิม', () => {
  expect(supportOptions(toSupports({ owned: owned(2), options }), 'dps').map((p) => [p.name, p.replaces])).toEqual([['Ignite I', ''], ['Bad', '']])
})
it('ข้อมูลผิดรูปแบบไม่ทำให้พัง', () => {
  expect(toRunes(null)).toEqual([])
  expect(toSupports({ options: 1 })).toEqual({ owned: [], options: [] })
})
it('support: แยกตัวที่จำกัดการใช้สกิล', () => {
  const swaps = [{ replaces: 'S0', dps: 0.3, ehp: 0 }]
  const list = supportOptions(toSupports({ owned: owned(5), options: [
    { name: 'A', swaps, stats: ['Supported Skills can only be used after you have moved.'] },
    { name: 'B', swaps, stats: ['Supported Skills gain a Glory requirement, and build Glory.'] },
    { name: 'C', swaps, stats: ['Deal more damage. Cannot Support Skills which have a Cooldown or an existing Usage Condition.'] }
  ] }), 'dps')
  expect(Object.fromEntries(list.map((p) => [p.name, p.restricted]))).toEqual({ A: true, B: true, C: false })
})
