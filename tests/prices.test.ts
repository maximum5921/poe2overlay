import { describe, expect, it } from 'vitest'
import { NinjaClient, PriceError } from '../src/main/prices'
import { exchangeOrder, matchExchange, matchUniques, parseExchange, parseUniques, tradeUrl, uniqueType } from '../src/shared/ninja'
import type { ItemQuery } from '../src/shared/prices'

const core = { primary: 'divine', secondary: 'chaos', rates: { exalted: 400, chaos: 20 } }
const exchange = {
  core,
  items: [{ id: 'divine', name: 'Divine Orb' }, { id: 'exalted', name: 'Exalted Orb' }, { id: 'uncut-skill-gem-12', name: 'Uncut Skill Gem (Level 12)' }],
  lines: [
    { id: 'divine', primaryValue: 1, sparkline: { totalChange: 5 } },
    { id: 'exalted', primaryValue: 0.0024, sparkline: { totalChange: null } },
    { id: 'uncut-skill-gem-12', primaryValue: 0.01 },
    { id: 'no-name', primaryValue: 3 }, { id: 'divine', primaryValue: 'x' }, null
  ]
}
const uniques = {
  core,
  lines: [
    { id: 1, name: 'Pragmatism', baseType: 'Maji Platemail', primaryValue: 1.5, listingCount: 9, corrupted: false },
    { id: 2, name: 'Pragmatism', baseType: 'Runemastered Maji Platemail', primaryValue: 5, listingCount: 2, corrupted: true },
    { id: 3, name: 'Other', baseType: 'Maji Platemail', primaryValue: 2, listingCount: 1 }
  ]
}
const leagues = [{ id: 'New League' }, { id: 'Standard' }]
const q = (p: Partial<ItemQuery>): ItemQuery => ({
  itemClass: 'Body Armours', rarity: 'Unique', name: 'Pragmatism', baseType: 'Maji Platemail',
  identified: true, stackable: false, gemLevel: null, ...p
})

describe('อ่านข้อมูล poe.ninja', () => {
  it('แปลงเป็น Exalted และข้ามแถวเสีย', () => {
    const t = parseExchange(exchange)
    expect(t.divine).toBe(400)
    expect(t.entries.map((e) => [e.name, e.exalted, e.change])).toEqual([
      ['Divine Orb', 400, 5], ['Exalted Orb', 1, null], ['Uncut Skill Gem (Level 12)', 4, null]
    ])
  })
  it('หน่วยหลักเป็น Exalted ก็ได้', () => {
    const t = parseExchange({ ...exchange, core: { primary: 'exalted', rates: { divine: 0.0025 } } })
    expect(t.divine).toBe(400)
  })
  it('league ที่ไม่มีราคา Divine (เช่น Hardcore) ยังอ่านได้', () => {
    const t = parseExchange({ core: { primary: 'exalted', rates: {} }, items: exchange.items, lines: [{ id: 'uncut-skill-gem-12', primaryValue: 0.5 }] })
    expect(t.divine).toBe(Infinity)
    expect(t.entries.map((e) => [e.id, e.exalted])).toEqual([['uncut-skill-gem-12', 0.5], ['exalted', 1]])
  })
  it('โครงสร้างผิดต้อง throw ไม่คืนราคามั่ว', () => {
    expect(() => parseExchange({})).toThrow()
    expect(() => parseUniques({ core: { primary: 'chaos', rates: {} } })).toThrow()
  })
  it('จับคู่ Unique ตามฐาน, ตามชื่อ และแบบยังไม่ identify', () => {
    const t = parseUniques(uniques)
    expect(matchUniques(t, q({})).map((m) => m.id)).toEqual(['1'])
    expect(matchUniques(t, q({ baseType: 'Runemastered Maji Platemail' })).map((m) => m.exalted)).toEqual([2000])
    expect(matchUniques(t, q({ baseType: 'Unknown' }))).toHaveLength(2)
    expect(matchUniques(t, q({ identified: false, baseType: 'Superior Maji Platemail' })).map((m) => m.id)).toEqual(['1', '3'])
  })
  it('จับคู่ uncut gem ด้วยเลเวล', () => {
    expect(matchExchange(parseExchange(exchange), q({ name: 'Uncut Skill Gem', gemLevel: 12 }))).toHaveLength(1)
  })
  it('เลือกหมวด', () => {
    expect(exchangeOrder(q({ rarity: 'Currency', name: 'Omen of Chance' }))[0]).toBe('Ritual')
    expect(exchangeOrder(q({ rarity: 'Currency', name: 'Divine Orb' }))[0]).toBe('Currency')
    expect(uniqueType('Quivers')).toBe('UniqueArmours')
    expect(uniqueType('Two Hand Maces')).toBe('UniqueWeapons')
  })
  it('ลิงก์ trade อยู่บน pathofexile.com เสมอ', () => {
    const u = new URL(tradeUrl(q({}), '../../evil?x=1#'))
    expect(u.host).toBe('www.pathofexile.com')
    expect(u.pathname.startsWith('/trade2/search/poe2/')).toBe(true)
    expect(JSON.parse(u.searchParams.get('q')!).query).toMatchObject({ name: 'Pragmatism', type: 'Maji Platemail' })
    expect(new URL(tradeUrl(q({ rarity: 'Magic' }), 'Standard')).search).toBe('')
  })
})

describe('NinjaClient', () => {
  function setup(reply: (url: URL) => Response) {
    const calls: string[] = []
    const clock = { t: 1e12 }
    const client = new NinjaClient(async (u) => { calls.push(u); return reply(new URL(u)) }, 'test', () => clock.t, 0)
    return { calls, clock, client }
  }
  const good = (u: URL) => Response.json(u.pathname.endsWith('/leagues') ? leagues : u.pathname.includes('/stash/') ? uniques : exchange)

  it('ใช้ลีกปัจจุบัน และแคช/รวมคำขอซ้ำ', async () => {
    const { calls, clock, client } = setup(good)
    await Promise.all([client.rates(''), client.rates('')])
    await client.rates('New League')
    expect(calls).toHaveLength(2)
    expect(new URL(calls[1]).searchParams.get('league')).toBe('New League')
    clock.t += 31 * 60_000
    await client.rates('New League')
    expect(calls).toHaveLength(3)
  })
  it('429: หยุดเรียกจนครบ Retry-After', async () => {
    const { calls, clock, client } = setup(() => new Response('', { status: 429, headers: { 'retry-after': '120' } }))
    await expect(client.rates('Standard')).rejects.toThrow(PriceError)
    await expect(client.rates('Standard')).rejects.toThrow('120 วินาที')
    expect(calls).toHaveLength(1)
    clock.t += 121_000
    await expect(client.rates('Standard')).rejects.toThrow(PriceError)
    expect(calls).toHaveLength(2)
  })
  it('ดึงใหม่ไม่ได้: ใช้ของเก่าพร้อมบอกว่าเก่า', async () => {
    let down = false
    const { clock, client } = setup((u) => { if (down) throw new Error('offline'); return good(u) })
    const first = await client.rates('Standard')
    down = true
    clock.t += 31 * 60_000
    expect(await client.rates('Standard')).toEqual({ ...first, stale: true })
  })
  it('404, JSON เสีย และข้อมูลผิดรูป เป็นข้อความที่อ่านได้', async () => {
    await expect(setup(() => new Response('', { status: 404 })).client.rates('X')).rejects.toThrow('league')
    await expect(setup(() => new Response('<html>')).client.rates('X')).rejects.toThrow('รูปแบบ')
    await expect(setup(() => Response.json({})).client.rates('X')).rejects.toThrow('รูปแบบ')
  })
  it('Rare ไม่เรียก API เลย', async () => {
    const { calls, client } = setup(good)
    expect(await client.lookup(q({ rarity: 'Rare' }), 'Standard')).toEqual({ kind: 'unsupported' })
    expect(calls).toHaveLength(0)
  })
  it('ของที่ไม่รู้จัก: ค้นครบทุกหมวดครั้งเดียว แล้วใช้แคช', async () => {
    const { calls, client } = setup(good)
    const odd = q({ rarity: 'Currency', name: 'Nope', stackable: true })
    expect(await client.lookup(odd, 'Standard')).toMatchObject({ kind: 'reference', matches: [] })
    const n = calls.length
    await client.lookup(odd, 'Standard')
    expect(calls).toHaveLength(n)
  })
})
