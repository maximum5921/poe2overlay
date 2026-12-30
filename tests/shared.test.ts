import { describe, expect, it } from 'vitest'
import { parseItem, toMod } from '../src/shared/item'
import { MOCK_RATES, MockPriceProvider, SAMPLE_ITEMS } from '../src/shared/mock'
import { convert, estimate, formatAmount, type ModFilter } from '../src/shared/prices'
import { DEFAULTS, sanitize } from '../src/shared/settings'

const rate = (id: string) => MOCK_RATES.find((r) => r.id === id)!

describe('parseItem', () => {
  it('แยกแหวน rare', () => {
    const i = parseItem(SAMPLE_ITEMS.ring)!
    expect(i).toMatchObject({ rarity: 'Rare', name: 'Dread Turn', baseType: 'Sapphire Ring', itemLevel: 79 })
    expect(i.mods.map((m) => m.kind)).toEqual(['implicit', 'explicit', 'explicit', 'explicit', 'explicit', 'explicit'])
    expect(i.mods[1]).toMatchObject({ template: 'Adds # to # Fire damage to Attacks', value: 12 })
  })
  it('แยกเกราะ corrupted, rune, property และ CRLF', () => {
    const i = parseItem(SAMPLE_ITEMS.armour.replace(/\n/g, '\r\n'))!
    expect(i).toMatchObject({ corrupted: true, quality: 20, itemLevel: 81 })
    expect(i.properties).toContain('Armour: 1284')
    expect(i.mods).toHaveLength(5)
    expect(i.mods[0].kind).toBe('rune')
  })
  it('currency ไม่มี mod และอ่านจำนวน stack', () => {
    expect(parseItem(SAMPLE_ITEMS.currency)).toMatchObject({ rarity: 'Currency', stackSize: 7, mods: [] })
  })
  it('Unique ตัด flavour text', () => {
    const i = parseItem('Item Class: Belts\nRarity: Unique\nTest Belt\nLeather Belt\n--------\nItem Level: 70\n--------\n+50 to maximum Life\nCannot be Frozen\n--------\nSome old words')!
    expect(i.mods.map((m) => m.text)).toEqual(['+50 to maximum Life', 'Cannot be Frozen'])
  })
  it('รองรับข้อความแบบละเอียด', () => {
    const i = parseItem('Item Class: Rings\nRarity: Rare\nA\nB\n--------\nItem Level: 70\n--------\n{ Prefix Modifier "Athlete\'s" (Tier: 2) — Life }\n+150(140-159) to maximum Life')!
    expect(i.mods).toEqual([{ text: '+150 to maximum Life', template: '# to maximum Life', value: 150, kind: 'explicit' }])
  })
  it('ค่าติดลบ', () => expect(toMod('-12% to Fire Resistance').value).toBe(-12))
  it('ปฏิเสธข้อความอื่นและข้อความยาวเกิน', () => {
    expect(parseItem('')).toBeNull()
    expect(parseItem('hello')).toBeNull()
    expect(parseItem(SAMPLE_ITEMS.ring + 'x'.repeat(10_000))).toBeNull()
  })
})

describe('ราคา', () => {
  it('แปลงหน่วยไปกลับ', () => {
    expect(convert(2, rate('divine'), rate('exalted'))).toBe(360)
    expect(convert(360, rate('exalted'), rate('divine'))).toBe(2)
  })
  it('จัดรูปแบบและประเมินช่วง', () => {
    expect(formatAmount(12345.6)).toBe('12,346')
    expect(formatAmount(NaN)).toBe('–')
    expect(estimate([])).toEqual({ low: null, high: null })
    expect(estimate([5])).toEqual({ low: 5, high: 5 })
  })
  it('ผลจำลองคงที่ เรียงราคา และตัวกรองมีผล', async () => {
    const p = new MockPriceProvider()
    const item = parseItem(SAMPLE_ITEMS.ring)!
    const search = async (filters: ModFilter[]) => {
      const r = await p.search(item, filters, 'Standard')
      if (r.kind !== 'listings') throw new Error(r.kind)
      return r
    }
    const all = await search([])
    expect(await search([])).toEqual(all)
    const prices = all.listings.map((l) => l.exalted)
    expect(prices).toEqual([...prices].sort((a, b) => a - b))
    const life = item.mods[2]
    const some = await search([{ template: life.template, min: life.value }])
    expect(some.total).toBeGreaterThan(0)
    expect(some.total).toBeLessThan(all.total)
    const none = await search([{ template: life.template, min: 9999 }])
    expect(none).toMatchObject({ total: 0, listings: [], low: null, high: null })
  })
})

describe('sanitize', () => {
  it('ทิ้งฟิลด์แปลกและค่าผิด', () => {
    const s = sanitize({ league: '<x>', scale: 99, hotkeyPrice: 'rm -rf', evil: 1, position: { x: -5, y: 'a' } })
    expect(s).toEqual({ ...DEFAULTS, scale: 1.5, position: { x: 0, y: 80 } })
  })
  it('รับชื่อ league จริง และล้างค่าจำลองเดิม', () => {
    expect(sanitize({ league: 'HC Conquerors of Wraeclast' }).league).toBe('HC Conquerors of Wraeclast')
    expect(sanitize({ league: 'Mock League' }).league).toBe('')
  })
  it('ไม่ยอมให้ hotkey ซ้ำหรือเป็นตัวอักษรเดี่ยว', () => {
    expect(sanitize({ hotkeyPrice: 'Ctrl+Space' })).toEqual(DEFAULTS)
    expect(sanitize({ hotkeyPrice: 'D' })).toEqual(DEFAULTS)
    expect(sanitize(null)).toEqual(DEFAULTS)
  })
})
