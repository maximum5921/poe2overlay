import type { Reply } from '../../shared/bridge'
import { MockPriceProvider } from '../../shared/mock'
import { toQuery, type PriceProvider } from '../../shared/prices'

async function unwrap<T>(reply: Promise<Reply<T>>): Promise<T> {
  const r = await reply
  if (!r.ok) throw new Error(r.error)
  return r.data
}

const live: PriceProvider = {
  isMock: false,
  getLeagues: () => unwrap(window.overlay.leagues()),
  getRates: (league, type) => unwrap(window.overlay.rates(league, type)),
  getPairs: (id, league, type) => unwrap(window.overlay.pairs(id, league, type)),
  search: (item, _filters, league) => unwrap(window.overlay.lookup(toQuery(item), league))
}

export const createProvider = (mock: boolean): PriceProvider => (mock ? new MockPriceProvider() : live)
export const errorText = (e: unknown) => (e instanceof Error ? e.message : 'ดึงราคาไม่สำเร็จ')
