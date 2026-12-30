import type { Pair } from './exchange'
import type { ItemQuery, Reference } from './prices'

/** อ่านข้อมูลจาก endpoint economy ที่ poe.ninja เปิดให้ใช้: https://poe.ninja/docs/api */
export const NINJA = 'https://poe.ninja/poe2/api/economy'

export const EXCHANGE_TYPES = [
  'Currency', 'Fragments', 'Abyss', 'UncutGems', 'LineageSupportGems', 'Essences', 'SoulCores',
  'Idols', 'Runes', 'Ritual', 'Expedition', 'Delirium', 'Breach', 'Verisium', 'Forgemarks'
] as const
export type ExchangeType = (typeof EXCHANGE_TYPES)[number]
export const EXCHANGE_LABELS: Record<ExchangeType, string> = {
  Currency: 'Currency', Fragments: 'Fragment', Abyss: 'Abyss', UncutGems: 'Uncut Gem', LineageSupportGems: 'Lineage Support Gem',
  Essences: 'Essence', SoulCores: 'Soul Core', Idols: 'Idol', Runes: 'Rune', Ritual: 'Omen (Ritual)', Expedition: 'Expedition',
  Delirium: 'Delirium', Breach: 'Breach', Verisium: 'Verisium', Forgemarks: 'Forgemark'
}
/** หมวดมาจากหน้าจอ ค่าที่ไม่รู้จักใช้ Currency */
export const toExchangeType = (v: unknown): ExchangeType => EXCHANGE_TYPES.find((t) => t === v) ?? 'Currency'
export const UNIQUE_LABELS = {
  UniqueWeapons: 'Unique อาวุธ', UniqueArmours: 'Unique เกราะ', UniqueAccessories: 'Unique เครื่องประดับ', UniqueJewels: 'Unique Jewel',
  UniqueFlasks: 'Unique Flask', UniqueCharms: 'Unique Charm', UniqueSanctumRelics: 'Unique Relic', UniqueTablets: 'Unique Tablet'
}
export type UniqueType = keyof typeof UNIQUE_LABELS
export const UNIQUE_TYPES = Object.keys(UNIQUE_LABELS) as UniqueType[]
export type Category = ExchangeType | UniqueType
export const isUniqueType = (v: unknown): v is UniqueType => UNIQUE_TYPES.some((t) => t === v)
export const toCategory = (v: unknown): Category => (isUniqueType(v) ? v : toExchangeType(v))

export interface PriceTable {
  divine: number
  entries: Reference[]
  /** Exalted ต่อ 1 หน่วยหลักของ poe.ninja */
  primary: number
  /** id -> ชื่อหน้ารายละเอียดของ poe.ninja */
  slugs: Record<string, string>
}

type Obj = Record<string, unknown>
const obj = (v: unknown): Obj => (v && typeof v === 'object' ? (v as Obj) : {})
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : [])
const pos = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : null)
const str = (v: unknown): string => (typeof v === 'string' ? v.slice(0, 120) : '')
const change = (v: unknown): number | null => {
  const n = obj(v).totalChange
  return typeof n === 'number' && Number.isFinite(n) ? n : null
}

/** จำนวน Exalted ต่อ 1 หน่วยหลัก และต่อ 1 Divine (Infinity ถ้า league นั้นไม่มีราคา Divine) */
function units(core: Obj): { primary: number; divine: number } {
  const rates = obj(core.rates)
  const primary = core.primary === 'exalted' ? 1 : pos(rates.exalted)
  if (!primary) throw new Error('bad core')
  const perPrimary = core.primary === 'divine' ? 1 : pos(rates.divine)
  return { primary, divine: perPrimary ? primary / perPrimary : Infinity }
}

export function parseExchange(json: unknown): PriceTable {
  const root = obj(json)
  const u = units(obj(root.core))
  const names = new Map(list(root.items).map((i) => [str(obj(i).id), str(obj(i).name)]))
  const entries: Reference[] = []
  for (const raw of list(root.lines)) {
    const l = obj(raw)
    const id = str(l.id)
    const value = pos(l.primaryValue)
    const name = names.get(id)
    if (!value || !name) continue
    // เทียบกับตัวเองต้องเท่ากับ 1 พอดี ไม่ใช่ค่าปัดเศษ
    const exalted = id === 'exalted' ? 1 : id === 'divine' ? u.divine : value * u.primary
    entries.push({ id, name, base: '', exalted, change: change(l.sparkline), count: null })
  }
  // หน่วยอ้างอิงต้องมีเสมอ แม้ league นั้นไม่มีการซื้อขาย Exalted
  if (!entries.some((e) => e.id === 'exalted')) {
    entries.push({ id: 'exalted', name: 'Exalted Orb', base: '', exalted: 1, change: null, count: null })
  }
  const slugs: Record<string, string> = {}
  for (const i of [...list(obj(root.core).items), ...list(root.items)].map(obj)) {
    const slug = str(i.detailsId)
    if (/^[a-z0-9-]+$/.test(slug)) slugs[str(i.id)] = slug
  }
  return { divine: u.divine, entries, primary: u.primary, slugs }
}

const DAYS = 7
export function parsePairs(json: unknown, primary: number): Pair[] {
  const root = obj(json)
  if (!Array.isArray(root.pairs)) throw new Error('bad pairs')
  return root.pairs.map(obj).flatMap((p): Pair[] => {
    const [id, rate] = [str(p.id), pos(p.rate)]
    if (!id || !rate) return []
    const week = list(p.history).map(obj).sort((a, b) => str(b.timestamp).localeCompare(str(a.timestamp))).slice(0, DAYS)
      .map((h) => pos(h.rate)).filter((v): v is number => v !== null)
    return [{ id, rate, volume: (pos(p.volumePrimaryValue) ?? 0) * primary, low: week.length ? Math.min(...week) : null, high: week.length ? Math.max(...week) : null }]
  })
}

export function parseUniques(json: unknown): PriceTable {
  const root = obj(json)
  const u = units(obj(root.core))
  const entries: Reference[] = []
  for (const raw of list(root.lines)) {
    const l = obj(raw)
    const value = pos(l.primaryValue)
    const name = str(l.name)
    if (!value || !name) continue
    const variant = [str(l.variant), l.corrupted === true ? 'Corrupted' : ''].filter(Boolean).join(', ')
    entries.push({
      id: String(l.id), name, base: str(l.baseType) + (variant ? ` (${variant})` : ''),
      exalted: value * u.primary, change: change(l.sparkLine), count: pos(l.listingCount)
    })
  }
  return { divine: u.divine, entries, primary: u.primary, slugs: {} }
}

export function parseLeagues(json: unknown): string[] {
  return list(json).map((l) => str(obj(l).id)).filter(Boolean)
}

const GUESS: [RegExp, ExchangeType][] = [
  [/^Omen /, 'Ritual'], [/Soul Core/, 'SoulCores'], [/Idol/, 'Idols'], [/Rune\b/, 'Runes'],
  [/Essence/, 'Essences'], [/Catalyst/, 'Breach'], [/^Uncut /, 'UncutGems'],
  [/Liquid|Emotion/, 'Delirium'], [/Splinter|Fragment/, 'Fragments']
]

/** ลำดับหมวดที่จะค้น เริ่มจากหมวดที่น่าจะใช่ เพื่อเรียก API ให้น้อยที่สุด */
export function exchangeOrder(q: ItemQuery): ExchangeType[] {
  if (q.rarity === 'Gem') return ['LineageSupportGems', 'UncutGems']
  const first = GUESS.find(([re]) => re.test(q.name))?.[1] ?? 'Currency'
  return [first, ...EXCHANGE_TYPES.filter((t) => t !== first)]
}

export function uniqueType(itemClass: string): UniqueType {
  if (/^(Rings|Amulets|Belts)$/.test(itemClass)) return 'UniqueAccessories'
  if (/Armours|Helmets|Gloves|Boots|Shields|Bucklers|Foci|Targes|Quivers/.test(itemClass)) return 'UniqueArmours'
  if (/Jewels/.test(itemClass)) return 'UniqueJewels'
  if (/Charms/.test(itemClass)) return 'UniqueCharms'
  if (/Flasks/.test(itemClass)) return 'UniqueFlasks'
  if (/Relics/.test(itemClass)) return 'UniqueSanctumRelics'
  if (/Tablet/.test(itemClass)) return 'UniqueTablets'
  return 'UniqueWeapons'
}

export function matchExchange(t: PriceTable, q: ItemQuery): Reference[] {
  const names = [q.name, ...(q.gemLevel ? [`${q.name} (Level ${q.gemLevel})`] : [])]
  return t.entries.filter((e) => names.includes(e.name))
}

/** Unique ที่ยังไม่ identify จะคืนทุกชิ้นที่ใช้ฐานเดียวกัน */
export function matchUniques(t: PriceTable, q: ItemQuery): Reference[] {
  const base = q.baseType.replace(/^Superior /, '')
  const sameBase = (e: Reference) => e.base === base || e.base.startsWith(`${base} (`)
  if (!q.identified) return t.entries.filter(sameBase)
  const named = t.entries.filter((e) => e.name === q.name)
  const exact = named.filter(sameBase)
  return exact.length ? exact : named
}

/** หน้าเว็บ trade ทางการ ให้ผู้ใช้ค้นเองในเบราว์เซอร์ */
export function tradeUrl(q: ItemQuery, league: string): string {
  const url = new URL(`https://www.pathofexile.com/trade2/search/poe2/${encodeURIComponent(league)}`)
  // ชื่อไอเทม Magic มี affix ปนอยู่ แยกฐานออกมาไม่ได้แน่นอน
  if (q.rarity !== 'Magic') {
    const query: Obj = { type: q.baseType.replace(/^Superior /, ''), stats: [{ type: 'and', filters: [] }] }
    if (q.rarity === 'Unique' && q.identified) query.name = q.name
    url.searchParams.set('q', JSON.stringify({ query, sort: { price: 'asc' } }))
  }
  return url.href
}
