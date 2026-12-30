import type { Category } from './ninja'
import type { PairTable } from './exchange'
import type { ParsedItem } from './item'
import { estimate, isStackable, type Listing, type ModFilter, type PriceProvider, type PriceResult, type RateTable, type Reference } from './prices'

/** ตัวเลขทั้งหมดในไฟล์นี้สมมติขึ้น ไม่ใช่ราคาตลาดจริง */
export const MOCK_RATES: Reference[] = [
  { id: 'divine', name: 'Divine Orb', base: '', exalted: 180, change: 4.2, count: null },
  { id: 'exalted', name: 'Exalted Orb', base: '', exalted: 1, change: 0, count: null },
  { id: 'chaos', name: 'Chaos Orb', base: '', exalted: 8, change: -2.1, count: null },
  { id: 'annulment', name: 'Orb of Annulment', base: '', exalted: 62, change: 6.8, count: null },
  { id: 'mirror', name: 'Mirror of Kalandra', base: '', exalted: 98000, change: 1.3, count: null },
  { id: 'chance', name: 'Orb of Chance', base: '', exalted: 3.4, change: -8.5, count: null },
  { id: 'vaal', name: 'Vaal Orb', base: '', exalted: 1.2, change: 0.7, count: null },
  { id: 'regal', name: 'Regal Orb', base: '', exalted: 0.35, change: -1.4, count: null },
  { id: 'alchemy', name: 'Orb of Alchemy', base: '', exalted: 0.28, change: 3.1, count: null },
  { id: 'gcp', name: "Gemcutter's Prism", base: '', exalted: 1.8, change: -0.6, count: null },
  { id: 'jeweller', name: "Greater Jeweller's Orb", base: '', exalted: 2.6, change: 2.4, count: null },
  { id: 'augmentation', name: 'Orb of Augmentation', base: '', exalted: 0.04, change: -3.3, count: null }
]

/** หมวดอื่นที่แลกได้ หมวดที่ไม่มีในนี้คืนตารางว่าง */
const MOCK_OTHERS: Partial<Record<Category, Reference[]>> = {
  Ritual: [
    { id: 'omen-a', name: 'Omen of Whittling', base: '', exalted: 540, change: 3.5, count: null },
    { id: 'omen-b', name: 'Omen of Sinistral Annulment', base: '', exalted: 95, change: -4.1, count: null }
  ],
  UniqueWeapons: [
    { id: '101', name: 'Mock Reaver', base: 'Runed Bow', exalted: 900, change: 2, count: 41 },
    { id: '102', name: 'Mock Reaver', base: 'Runed Bow (Corrupted)', exalted: 360, change: null, count: 2 }
  ],
  Runes: [{ id: 'rune-a', name: 'Greater Iron Rune', base: '', exalted: 2.2, change: 0.4, count: null }]
}

export const MOCK_LEAGUES = ['Mock League', 'Mock League HC', 'Standard', 'Hardcore']

export const SAMPLE_ITEMS = {
  ring: `Item Class: Rings
Rarity: Rare
Dread Turn
Sapphire Ring
--------
Requires: Level 60
--------
Item Level: 79
--------
+27% to Cold Resistance (implicit)
--------
Adds 9 to 15 Fire damage to Attacks
+96 to maximum Life
+34% to Fire Resistance
+29% to Lightning Resistance
14% increased Rarity of Items found`,
  armour: `Item Class: Body Armours
Rarity: Rare
Grim Shelter
Expert Full Plate
--------
Quality: +20% (augmented)
Armour: 1284 (augmented)
--------
Requires: Level 65, 121 Str
--------
Sockets: S S
--------
Item Level: 81
--------
40% increased Armour (rune)
--------
+148 to maximum Life
92% increased Armour
+38% to Cold Resistance
+41% to Chaos Resistance
--------
Corrupted`,
  currency: `Item Class: Stackable Currency
Rarity: Currency
Divine Orb
--------
Stack Size: 7/10
--------
Randomises the numeric values of modifiers on an item`
} as const

function hash(s: string): number {
  let h = 2166136261
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619)
  return h >>> 0
}

function rng(seed: number): () => number {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const rate = (id: string) => [...MOCK_RATES, ...Object.values(MOCK_OTHERS).flat()].find((r) => r.id === id)!.exalted

/** สร้างรายการขายจำลองแบบคงที่ต่อไอเทม: ยิ่ง roll สูงยิ่งแพง และตัวกรองมีผลจริง */
export class MockPriceProvider implements PriceProvider {
  readonly isMock = true

  async getLeagues(): Promise<string[]> {
    return MOCK_LEAGUES
  }

  async getRates(_league: string, type: Category = 'Currency'): Promise<RateTable> {
    return { rates: type === 'Currency' ? MOCK_RATES : MOCK_OTHERS[type] ?? [], at: Date.now(), stale: false }
  }

  async getPairs(id: string): Promise<PairTable> {
    const spread: Record<string, number> = { exalted: 0.97, divine: 1.06, chaos: 1.01 }
    const pairs = ['exalted', 'divine', 'chaos'].filter((u) => u !== id).map((u) => {
      const r = (rate(id) / rate(u)) * spread[u]
      return { id: u, rate: r, volume: u === 'chaos' ? 90 : 40_000, low: r * 0.9, high: r * 1.1 }
    })
    return { pairs, at: Date.now(), stale: false }
  }

  async search(item: ParsedItem, filters: ModFilter[], league: string): Promise<PriceResult> {
    if (isStackable(item)) {
      return { kind: 'reference', divine: rate('divine'), matches: MOCK_RATES.filter((r) => r.name === item.name), at: Date.now(), stale: false }
    }
    const rand = rng(hash([league, item.name, item.baseType, ...item.mods.map((m) => m.text)].join('|')))
    const base = 2 + rand() * 30 * Math.max(1, item.mods.length)
    const found: Listing[] = []
    for (let i = 0; i < 80; i++) {
      let quality = 0
      const rolls = new Map<string, number | null>()
      for (const m of item.mods) {
        const roll = 0.6 + rand() * 0.6
        // mod บางตัวไม่มีในรายการขายนั้น
        if (rand() < 0.9) rolls.set(m.template, m.value === null ? null : m.value * roll)
        quality += roll
      }
      const spread = 0.6 + rand() * 0.9
      const seller = `mock_seller_${String(Math.floor(rand() * 900) + 100)}`
      const ageMinutes = Math.floor(rand() * rand() * 4000) + 1
      const match = filters.every((f) => {
        if (!rolls.has(f.template)) return false
        const v = rolls.get(f.template)
        return f.min === null || (v != null && (f.min < 0 ? v <= f.min : v >= f.min))
      })
      if (!match) continue
      const avg = item.mods.length ? quality / item.mods.length : 1
      const raw = base * Math.pow(avg / 0.9, 4) * spread
      const currency = raw >= rate('divine') ? 'divine' : raw >= rate('chaos') * 6 && i % 3 === 0 ? 'chaos' : 'exalted'
      const amount = Math.max(1, Math.round((raw / rate(currency)) * (currency === 'divine' ? 10 : 1)) / (currency === 'divine' ? 10 : 1))
      found.push({ id: String(i), amount, currency, exalted: amount * rate(currency), seller, ageMinutes })
    }
    found.sort((a, b) => a.exalted - b.exalted)
    return { kind: 'listings', divine: rate('divine'), total: found.length, listings: found.slice(0, 10), ...estimate(found.map((l) => l.exalted)) }
  }
}
