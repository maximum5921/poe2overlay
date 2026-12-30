import { expect, it } from 'vitest'
import { changed, percent, slotName, toGear, toSwaps } from '../src/shared/gear'

it('ชื่อช่อง', () => {
  expect(['Weapon 1', 'Weapon 2 Swap', 'Ring 2', 'Jewel 15438', 'Other'].map(slotName)).toEqual(['อาวุธหลัก ชุด 1', 'มือรอง ชุด 2', 'แหวน 2', 'Jewel', 'Other'])
})
it('ของสวมใส่: mod ที่วัดไม่ได้เป็น null ไม่ใช่ 0', () => {
  const [g] = toGear({ items: [{ slot: 'Ring 1', name: 'A', dps: 0.1, mods: [{ text: 'x', dps: 0.05, ehp: 0 }, { text: 'y' }] }] })
  expect(g).toMatchObject({ slot: 'แหวน 1', dps: 0.1, ehp: 0, needed: false, mods: [{ dps: 0.05 }, { dps: null }] })
})
it('เทียบของ: ค่าที่เปลี่ยน attribute ไม่พอ และใส่แล้วใช้สกิลไม่ได้', () => {
  const [a, b] = toSwaps({ slots: [
    { slot: 'Ring 1', replaces: 'Old', dps: -0.08, ehp: 0.03, stats: { Life: 95, ColdResist: -23.4, EffectiveMovementSpeedMod: 0.1 }, short: [{ name: 'Dex', need: 163, have: 153 }] },
    { slot: 'Weapon 1', needed: true, stats: [] }
  ] })
  expect(a.stats.map((s) => s.label)).toEqual(['Life +95', 'ต้านเย็น -23%', 'ความเร็วเดิน +10%'])
  expect(a.short).toEqual([{ name: 'Dex', need: 163, have: 153 }])
  expect(b).toMatchObject({ dps: null, ehp: null, stats: [], replaces: '' })
})
it('ข้อมูลผิดรูปแบบไม่ทำให้พัง', () => {
  expect(toGear(null)).toEqual([])
  expect(toSwaps({ slots: 'x' })).toEqual([])
  expect(changed(null)).toBe(false)
  expect(percent(-0.0853)).toBe('-8.5%')
})
