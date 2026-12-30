import type { Calc } from './calc'
import type { Category, ExchangeType } from './ninja'
import type { PairTable } from './exchange'
import type { ItemQuery, PriceResult, RateTable } from './prices'
import type { Ascendancy, Jewels } from './ascend'
import type { GearItem, Swap } from './gear'
import type { RuneSocket, Supports } from './sockets'
import type { TreeResult } from './tree'
import type { Settings } from './settings'

export interface SaveResult { settings: Settings; error: string | null }
export type ShowEvent = { view: 'price'; text: string } | { view: 'toggle' }
export type Reply<T> = { ok: true; data: T } | { ok: false; error: string }

export interface OverlayBridge {
  getState(): Promise<{ settings: Settings; demo: boolean; mock: boolean; blockedHotkeys: string[] }>
  saveSettings(patch: Partial<Settings>): Promise<SaveResult>
  setInteractive(on: boolean): void
  setOpen(open: boolean): void
  quit(): void
  onShow(cb: (e: ShowEvent) => void): void
  leagues(): Promise<Reply<string[]>>
  rates(league: string, type?: Category): Promise<Reply<RateTable>>
  pairs(id: string, league: string, type?: ExchangeType): Promise<Reply<PairTable>>
  lookup(q: ItemQuery, league: string): Promise<Reply<PriceResult>>
  openTrade(q: ItemQuery, league: string): Promise<Reply<null>>
  /** ดาเมจทุกสกิลในโค้ด PoB, null ถ้าไม่มีตัวคำนวณในเครื่อง */
  skills(code: string): Promise<Reply<Calc | null>>
  /** ของแต่ละชิ้นช่วยสกิลที่เลือกเท่าไร */
  gear(code: string, key: string): Promise<Reply<GearItem[] | null>>
  /** รูนที่ใส่อยู่และตัวเลือกอื่น */
  runes(code: string, key: string): Promise<Reply<RuneSocket[] | null>>
  /** support ที่ใส่อยู่และตัวเลือกอื่น */
  supports(code: string, key: string): Promise<Reply<Supports | null>>
  /** จุด ascendancy ที่มีอยู่และจุดอื่น */
  ascendancy(code: string, key: string): Promise<Reply<Ascendancy | null>>
  /** jewel ที่ใส่อยู่ mod ที่ควรหา และช่องใหม่ */
  jewels(code: string, key: string): Promise<Reply<Jewels | null>>
  /** ใส่ไอเทมนี้แทนของที่ใส่อยู่แล้วเปลี่ยนเท่าไร */
  compare(code: string, key: string, text: string): Promise<Reply<Swap[] | null>>
  /** ผลของแต่ละจุดใน passive tree ต่อสกิลที่เลือก */
  tree(code: string, key: string): Promise<Reply<TreeResult | null>>
}
