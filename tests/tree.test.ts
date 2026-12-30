import { expect, it } from 'vitest'
import { contributions, idle, pathText, suggestions, toTree } from '../src/shared/tree'

const t = toTree({
  used: 100,
  owned: [{ name: 'A', dps: 0.1, ehp: 0 }, { name: 'B', dps: 0.2, ehp: 0 }, { name: 'C', dps: 0, ehp: 0.3 }, { name: 'D', dps: 0, ehp: 0, kind: 'Keystone', set: 2 }],
  next: [{ name: 'Far', points: 8, dps: 0.16, ehp: 0 }, { name: 'Near', points: 2, dps: 0.1, ehp: 0 }, { name: 'Bad', points: 1, dps: -0.1, ehp: 0.1 }]
})
it('จุดน่าอัพ: เรียงตามผลต่อจุด ตัดจุดที่ไม่ช่วย', () => {
  expect(suggestions(t, 'dps').map((n) => n.name)).toEqual(['Near', 'Far'])
  expect(suggestions(t, 'ehp').map((n) => n.name)).toEqual(['Bad'])
})
it('จุดที่มีอยู่: เรียงตามผล และแยกจุดที่ไม่มีผล', () => {
  expect(contributions(t, 'dps').map((n) => n.name)).toEqual(['B', 'A'])
  expect(idle(t)).toMatchObject([{ name: 'D', keystone: true, set: 2 }])
})
it('ข้อมูลผิดรูปแบบไม่ทำให้พัง', () => {
  expect(toTree(null)).toEqual({ used: 0, owned: [], next: [] })
  expect(toTree({ next: [null, 1, { name: 'x', points: 0, dps: 'a', path: 'y' }] }).next).toMatchObject([{ points: 1, dps: 0, path: [] }])
})
it('รวมชื่อซ้ำในเส้นทาง', () => {
  expect(pathText(['A', 'A', 'B', 'A'])).toBe('A ×2 → B → A')
})
