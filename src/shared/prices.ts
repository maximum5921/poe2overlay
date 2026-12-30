import type { PairTable } from './exchange'
import type { Category, ExchangeType } from './ninja'
import type { ParsedItem, Rarity } from './item'

export type CurrencyId = 'exalted' | 'divine' | 'chaos'

/** ราคาอ้างอิงของของ 1 ชนิด */
export interface Reference {
  id: string
  name: string
  base: string
  /** มูลค่าต่อ 1 ชิ้น หน่วยเป็น Exalted */
  exalted: number
  /** % เปลี่ยนแปลงใน 7 วัน, null ถ้าไม่มีข้อมูล */
  change: number | null
  /** จำนวนที่ตั้งขาย, null ถ้าไม่มีข้อมูล */
  count: number | null
}

export interface RateTable {
  rates: Reference[]
  /** เวลาที่ดึงข้อมูล (ms) */
  at: number
  /** true เมื่อดึงใหม่ไม่ได้และใช้ของเก่า */
  stale: boolean
}

export interface Listing {
  id: string
  amount: number
  currency: CurrencyId
  exalted: number
  seller: string
  ageMinutes: number
}

export interface ModFilter { template: string; min: number | null }

export type PriceResult =
  /** รายการขายจริงที่กรองด้วย mod ได้ (ตอนนี้มีเฉพาะข้อมูลจำลอง) */
  | { kind: 'listings'; divine: number; total: number; listings: Listing[]; low: number | null; high: number | null }
  /** ราคาอ้างอิงรายชนิด: currency และ Unique */
  | { kind: 'reference'; divine: number; matches: Reference[]; at: number; stale: boolean }
  /** ไม่มีแหล่งราคาที่ใช้ได้สำหรับไอเทมประเภทนี้ */
  | { kind: 'unsupported' }

/** ข้อมูลไอเทมเท่าที่ต้องส่งไปค้นราคา */
export interface ItemQuery {
  itemClass: string
  rarity: Rarity
  name: string
  baseType: string
  identified: boolean
  stackable: boolean
  gemLevel: number | null
}

export function toQuery(i: ParsedItem): ItemQuery {
  return {
    itemClass: i.itemClass, rarity: i.rarity, name: i.name, baseType: i.baseType,
    identified: i.identified, stackable: isStackable(i), gemLevel: i.gemLevel
  }
}

export const isStackable = (i: ParsedItem) => i.rarity === 'Currency' || i.stackSize !== null

/** league เป็นค่าว่าง = ลีกปัจจุบัน */
export interface PriceProvider {
  readonly isMock: boolean
  getLeagues(): Promise<string[]>
  getRates(league: string, type?: Category): Promise<RateTable>
  /** อัตราของของชนิดหนึ่งแยกตามสกุลที่ใช้แลก */
  getPairs(id: string, league: string, type?: ExchangeType): Promise<PairTable>
  search(item: ParsedItem, filters: ModFilter[], league: string): Promise<PriceResult>
}

export function convert(amount: number, from: Reference, to: Reference): number {
  return (amount * from.exalted) / to.exalted
}

export function formatAmount(n: number): string {
  if (!Number.isFinite(n)) return '–'
  if (n > 0 && n < 0.0001) return '<0.0001'
  const digits = n >= 100 ? 0 : n >= 10 ? 1 : n >= 0.1 ? 2 : 4
  return n.toLocaleString('en-US', { maximumFractionDigits: digits })
}

/** ช่วงราคาจาก quantile 10–40% ของราคาที่ตั้งขาย เพราะราคาสูงๆ มักขายไม่ออก */
export function estimate(sortedExalted: number[]): { low: number | null; high: number | null } {
  if (!sortedExalted.length) return { low: null, high: null }
  const at = (q: number) => sortedExalted[Math.floor((sortedExalted.length - 1) * q)]
  return { low: at(0.1), high: at(0.4) }
}
