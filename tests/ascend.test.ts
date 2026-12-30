import { expect, it } from 'vitest'
import { ascOptions, colourSet, jewelMods, newSockets, ownedJewels, toAscendancy, toJewels } from '../src/shared/ascend'

it('ascendancy: เลือกสายที่ถอนแล้วเสียน้อยสุด และแยกจุดที่วัดไม่ได้ออกจาก 0%', () => {
  const a = toAscendancy({ class: 'X', used: 8, max: 8, options: [
    { name: 'Good', points: 2, swaps: [{ replaces: 'A', dps: 0.1, ehp: 0 }, { replaces: 'B', dps: 0.2, ehp: 0 }] },
    { name: 'Unread', points: 2, unread: ['20% more'], swaps: [{ replaces: 'A', dps: 0, ehp: 0 }] },
    { name: 'Zero', points: 2, swaps: [{ replaces: 'A', dps: 0, ehp: 0 }] }
  ] })
  const o = ascOptions(a, 'dps')
  expect(o.good.map((x) => [x.name, x.best.replaces])).toEqual([['Good', 'B']])
  expect(o.unknown.map((x) => x.name)).toEqual(['Unread'])
  expect(o.none.map((x) => x.name)).toEqual(['Zero'])
})
const j = toJewels({
  mods: [{ text: ['a'], type: 'Prefix', jewels: ['Ruby'], dps: 0.01, ehp: 0 }, { text: ['b'], type: 'Suffix', jewels: ['Ruby'], dps: 0.03, ehp: 0 }, { text: ['c'], dps: 0, ehp: 0.1 }],
  sockets: [
    { name: 'Weak', base: 'Ruby', dps: 0, ehp: 0, unread: ['x'], ideas: [{ goal: 'dps', base: 'Ruby', dps: 0.05, ehp: 0 }, { goal: 'dps', base: 'Emerald', dps: 0.1, ehp: 0 }] },
    { name: 'Strong', base: 'Ruby', dps: 0.2, ehp: 0, ideas: [{ goal: 'dps', base: 'Ruby', dps: -0.05, ehp: 0 }] },
    { points: 8, ideas: [{ goal: 'dps', base: 'Ruby', dps: 0.16, ehp: 0 }] },
    { points: 5, ideas: [{ goal: 'dps', base: 'Ruby', dps: 0.15, ehp: 0 }] },
    { points: 5, ideas: [{ goal: 'ehp', base: 'Ruby', dps: 0, ehp: 0.1 }] }
  ]
})
it('jewel: mod เรียงตามเป้าหมาย', () => {
  expect(jewelMods(j, 'dps').map((m) => m.text[0])).toEqual(['b', 'a'])
})
it('jewel: เม็ดที่ใส่อยู่แนะนำเฉพาะที่ดีขึ้น ช่องใหม่เรียงตามผลต่อจุด', () => {
  expect(ownedJewels(j, 'dps').map((s) => [s.name, s.idea?.base ?? null])).toEqual([['Weak', 'Emerald'], ['Strong', null]])
  expect(newSockets(j, 'dps').map((s) => s.points)).toEqual([5, 8])
})
it('ข้อมูลผิดรูปแบบไม่ทำให้พัง', () => {
  expect(toAscendancy(null)).toMatchObject({ name: '', owned: [], options: [] })
  expect(toJewels({ mods: 1 })).toEqual({ mods: [], sockets: [] })
})
it('jewel: เตือนเมื่อมี mod ที่ขึ้นกับสีอื่น', () => {
  expect(colourSet(j)).toBe(false)
  expect(colourSet(toJewels({ sockets: [{ name: 'A', unread: ['Blind Enemies on Hit while you have a Ruby and a Sapphire socketed in your tree'] }] }))).toBe(true)
})
