import { expect, it } from 'vitest'
import { NinjaClient } from '../src/main/prices'
import { compare, profit, type Pair } from '../src/shared/exchange'
import { parseExchange, parsePairs, toCategory, toExchangeType } from '../src/shared/ninja'
import type { Reference } from '../src/shared/prices'

const ref = (id: string, exalted: number): Reference => ({ id, name: `${id} Orb`, base: '', exalted, change: null, count: null })
const rates = [ref('exalted', 1), ref('divine', 40), ref('chaos', 4)]
const pair = (id: string, rate: number, volume = 1000): Pair => ({ id, rate, volume, low: null, high: null })

it('เลือกสกุลที่ซื้อถูกสุดและขายได้มากสุด', () => {
  const c = compare([pair('divine', 0.25), pair('exalted', 8), pair('chaos', 2.25)], rates)!
  expect([c.buy.id, c.sell.id, c.gap]).toEqual(['exalted', 'divine', 2])
  expect(c.spread).toBeCloseTo(0.25)
  expect(c.thin).toBe(false)
})
it('คู่ที่ซื้อขายน้อยไม่ใช้ตัดสินถ้ามีคู่อื่นให้เทียบ', () => {
  const c = compare([pair('divine', 1, 5), pair('exalted', 8), pair('chaos', 2.25)], rates)!
  expect([c.buy.id, c.sell.id, c.thin]).toEqual(['exalted', 'chaos', false])
  expect(compare([pair('divine', 1, 5), pair('exalted', 8)], rates)).toMatchObject({ thin: true, sell: { id: 'divine' } })
  expect(compare([], rates)).toBeNull()
})
it('ต่างกันไม่ถึง 1% ไม่ตัดสินว่าสกุลไหนคุ้มกว่า', () => {
  expect(compare([pair('exalted', 8), pair('chaos', 2.01)], rates)!.even).toBe(true)
  expect(compare([pair('exalted', 8), pair('chaos', 2.03)], rates)!.even).toBe(false)
})
it('ซื้อขายไม่ถึง 10 Divine ถือว่าน้อย', () => {
  const c = compare([pair('exalted', 8, 399), pair('chaos', 2.5, 400)], rates)!
  expect(c.quotes.map((q) => q.thin)).toEqual([true, false])
})
it('กำไรจากราคาในเกม', () => {
  expect(profit(10, 8, 10)).toEqual({ cost: 80, income: 100, gain: 20, percent: 0.25 })
  expect(profit(10, 8, 0)).toBeNull()
  expect(profit(10, NaN, 5)).toBeNull()
})

const json = { pairs: [
  { id: 'exalted', rate: 8, volumePrimaryValue: 2, history: [...Array(9)].map((_, i) => ({ timestamp: `2026-01-0${9 - i}T00:00:00Z`, rate: i < 7 ? 5 + i : 99 })) },
  { id: 'bad', rate: 'x' }, null
] }
it('อ่านคู่ซื้อขาย: ข้ามแถวเสีย และช่วงราคาใช้ 7 วันล่าสุด', () => {
  expect(parsePairs(json, 40)).toEqual([{ id: 'exalted', rate: 8, volume: 80, low: 5, high: 11 }])
  expect(() => parsePairs({}, 1)).toThrow()
})

const overview = { core: { primary: 'divine', rates: { exalted: 40 }, items: [{ id: 'divine', name: 'Divine Orb', detailsId: 'divine-orb' }] }, items: [{ id: 'evil', name: 'Evil', detailsId: '../x?y' }], lines: [] }
it('หมวดอื่นถามต้นทางด้วยหมวดนั้น และหมวดที่ไม่รู้จักกลับเป็น Currency', async () => {
  const calls: string[] = []
  const client = new NinjaClient(async (u) => { calls.push(u); return Response.json(u.includes('/details') ? json : overview) }, 'test', () => 1e9, 0)
  await client.pairs('divine', 'Standard', 'Runes')
  expect(calls.map((u) => new URL(u).searchParams.get('type'))).toEqual(['Runes', 'Runes'])
  expect(['Runes', '../x', null, '__proto__'].map(toExchangeType)).toEqual(['Runes', 'Currency', 'Currency', 'Currency'])
})
it('หมวด Unique อ่านจากตารางตั้งขาย', async () => {
  const calls: string[] = []
  const table = { core: overview.core, lines: [{ id: 7, name: 'A', baseType: 'B', primaryValue: 2, listingCount: 3 }] }
  const client = new NinjaClient(async (u) => { calls.push(u); return Response.json(table) }, 'test', () => 1e9, 0)
  expect((await client.rates('Standard', 'UniqueWeapons')).rates).toEqual([{ id: '7', name: 'A', base: 'B', exalted: 80, change: null, count: 3 }])
  expect(new URL(calls[0]).pathname).toBe('/poe2/api/economy/stash/current/item/overview')
  expect(['UniqueWeapons', 'Runes', 'toString', null].map(toCategory)).toEqual(['UniqueWeapons', 'Runes', 'Currency', 'Currency'])
})
it('ชื่อหน้ารายละเอียดมาจากตารางราคาเท่านั้น', async () => {
  expect(parseExchange(overview).slugs).toEqual({ divine: 'divine-orb' })
  const calls: string[] = []
  const client = new NinjaClient(async (u) => { calls.push(u); return Response.json(u.includes('/details') ? json : overview) }, 'test', () => 1e9, 0)
  expect((await client.pairs('divine', 'Standard')).pairs[0].volume).toBe(80)
  expect(new URL(calls[1]).searchParams.get('id')).toBe('divine-orb')
  for (const id of ['evil', '__proto__', 'constructor', '../leagues']) await expect(client.pairs(id, 'Standard')).rejects.toThrow('ไม่มีข้อมูล')
  expect(calls).toHaveLength(2)
})
