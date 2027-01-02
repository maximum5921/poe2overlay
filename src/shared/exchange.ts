import type { Reference } from './prices'

/** อัตราแลกเปลี่ยนเฉลี่ยของ currency หนึ่งกับอีกสกุล (ไม่ใช่ราคาตั้งซื้อ/ตั้งขาย) */
export interface Pair {
  /** สกุลที่ใช้จ่าย */
  id: string
  /** จำนวนสกุลนั้นต่อ 1 ชิ้น */
  rate: number
  /** มูลค่าที่ซื้อขาย หน่วยเป็น Exalted */
  volume: number
  /** ต่ำสุด/สูงสุดใน 7 วันล่าสุด */
  low: number | null
  high: number | null
}
export interface PairTable { pairs: Pair[]; at: number; stale: boolean }

export interface Quote extends Pair {
  name: string
  /** ราคาต่อชิ้นเมื่อแปลงเป็น Exalted */
  exalted: number
  /** ซื้อขายน้อย ราคาไม่น่าเชื่อถือ */
  thin: boolean
}
export interface Comparison {
  quotes: Quote[]
  /** จ่ายด้วยสกุลนี้ถูกสุด / ขายเป็นสกุลนี้ได้มากสุด */
  buy: Quote
  sell: Quote
  /** กำไรถ้าซื้อทางถูกสุดแล้วขายทางแพงสุด, 0.1 = 10% */
  spread: number
  /** ส่วนต่างต่อชิ้น หน่วยเป็น Exalted */
  gap: number
  /** ต่างกันน้อยกว่าความละเอียดของข้อมูล ถือว่าเท่ากัน */
  even: boolean
  thin: boolean
}

/** มูลค่าซื้อขายต่ำกว่านี้ (เทียบเป็น Divine) ถือว่าน้อย */
const THIN_DIVINE = 10
/** อัตราจากต้นทางถูกปัดเศษ ต่างกันไม่ถึง 1% จึงบอกไม่ได้ว่าสกุลไหนคุ้มกว่า */
const EVEN = 0.01

export function compare(pairs: Pair[], rates: Reference[]): Comparison | null {
  const divine = rates.find((r) => r.id === 'divine')?.exalted ?? 0
  const quotes = pairs.flatMap((p): Quote[] => {
    const unit = rates.find((r) => r.id === p.id)
    return unit ? [{ ...p, name: unit.name, exalted: p.rate * unit.exalted, thin: p.volume < THIN_DIVINE * divine }] : []
  }).sort((a, b) => a.exalted - b.exalted)
  if (!quotes.length) return null
  // คู่ที่แทบไม่มีคนซื้อขายราคาเพี้ยนง่าย ใช้ตัดสินเฉพาะเมื่อไม่มีคู่อื่นให้เทียบ
  const liquid = quotes.filter((q) => !q.thin)
  const pool = liquid.length > 1 ? liquid : quotes
  const [buy, sell] = [pool[0], pool[pool.length - 1]]
  return { quotes, buy, sell, spread: sell.exalted / buy.exalted - 1, gap: sell.exalted - buy.exalted, even: sell.exalted / buy.exalted - 1 < EVEN, thin: buy.thin || sell.thin }
}

/** กำไรจากราคาที่ผู้ใช้เห็นในเกม: ซื้อชิ้นละ buy หน่วย ขายชิ้นละ sell หน่วย (หน่วยเป็น Exalted แล้ว) */
export function profit(amount: number, buy: number, sell: number): { cost: number; income: number; gain: number; percent: number } | null {
  if (![amount, buy, sell].every((n) => Number.isFinite(n) && n > 0)) return null
  return { cost: amount * buy, income: amount * sell, gain: amount * (sell - buy), percent: sell / buy - 1 }
}

/**
 * อ่านอัตราที่พิมพ์ตามหน้า Currency Exchange ของเกม ซึ่งแสดงเป็น "ต้องการ : มี"
 * คืนจำนวนสกุลเงินต่อ 1 ชิ้น, พิมพ์เลขเดียวถือว่าเป็นราคาต่อชิ้นแล้ว
 * want: 'item' = ต้องการของ (1:370), 'currency' = ต้องการเงิน (300:1)
 */
export function parseRatio(text: string, want: 'item' | 'currency'): number | null {
  const m = /^(\d+(?:\.\d+)?|\.\d+)(?:[:/](\d+(?:\.\d+)?|\.\d+))?$/.exec(text.replace(/[\s,]/g, ''))
  if (!m) return null
  const [a, b] = [Number(m[1]), m[2] === undefined ? null : Number(m[2])]
  const n = b === null ? a : want === 'item' ? b / a : a / b
  return Number.isFinite(n) && n > 0 ? n : null
}

/** อัตราตลาดของของชิ้นหนึ่งในสกุลหนึ่ง */
export interface Market {
  id: string
  name: string
  /** 1 หน่วยของสกุลนี้เท่ากับกี่ Exalted */
  exalted: number
  /** กดซื้อทันทีจ่ายต่อชิ้น */
  ask: number | null
  /** กดขายทันทีได้ต่อชิ้น */
  bid: number | null
}
/** จ่าย/รับต่อชิ้นเป็นหน่วยของสกุลนั้น ส่วน cost, income, gain เป็น Exalted */
export interface Route { buy: Market; sell: Market; pay: number; get: number; cost: number; income: number; gain: number; percent: number }

/**
 * ทุกทางที่ซื้อด้วยสกุลหนึ่งแล้วขายเป็นอีกสกุล เรียงจากกำไรมากสุด
 * wait: ตั้งออเดอร์รอ จึงซื้อได้ที่ราคาฝั่งขายและขายได้ที่ราคาฝั่งซื้อ, now: แลกทันทีทั้งสองขา
 */
export function routes(markets: Market[], mode: 'wait' | 'now'): Route[] {
  const [payAt, getAt] = mode === 'wait' ? (['bid', 'ask'] as const) : (['ask', 'bid'] as const)
  return markets.flatMap((buy) => markets.flatMap((sell): Route[] => {
    const [pay, get] = [buy[payAt], sell[getAt]]
    if (pay === null || get === null) return []
    const p = profit(1, pay * buy.exalted, get * sell.exalted)
    return p ? [{ buy, sell, pay, get, ...p }] : []
  })).sort((a, b) => b.gain - a.gain)
}
