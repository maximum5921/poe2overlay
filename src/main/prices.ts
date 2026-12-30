import {
  exchangeOrder, matchExchange, matchUniques, NINJA, parseExchange, parseLeagues, parsePairs, parseUniques, uniqueType,
  isUniqueType, type Category, type ExchangeType, type PriceTable
} from '../shared/ninja'
import type { PairTable } from '../shared/exchange'
import type { ItemQuery, PriceResult, RateTable } from '../shared/prices'

/** ข้อความที่แสดงให้ผู้ใช้เห็นได้ */
export class PriceError extends Error {}

type Fetch = (url: string, init: { headers: Record<string, string>; signal: AbortSignal }) => Promise<Response>
interface Cached<T> { data: T; at: number; stale: boolean }

/** ข้อมูล PoE2 ต้นทางอัปเดตราวชั่วโมงละครั้ง */
const TTL = 30 * 60_000
const GAP = 300
const MAX_BYTES = 5_000_000
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

export class NinjaClient {
  private cache = new Map<string, Cached<unknown>>()
  private pending = new Map<string, Promise<Cached<unknown>>>()
  private queue: Promise<unknown> = Promise.resolve()
  private lastRequest = 0
  private blockedUntil = 0

  constructor(private fetch: Fetch, private userAgent: string, private now: () => number = Date.now, private gap = GAP) {}

  private async request<T>(url: string, parse: (json: unknown) => T): Promise<T> {
    if (this.now() < this.blockedUntil) {
      throw new PriceError(`poe.ninja ขอให้พักก่อน ลองใหม่ในอีก ${Math.ceil((this.blockedUntil - this.now()) / 1000)} วินาที`)
    }
    const wait = this.lastRequest + this.gap - this.now()
    if (wait > 0) await sleep(wait)
    this.lastRequest = this.now()
    let res: Response
    try {
      res = await this.fetch(url, { headers: { 'User-Agent': this.userAgent, Accept: 'application/json' }, signal: AbortSignal.timeout(10_000) })
    } catch {
      throw new PriceError('ต่อ poe.ninja ไม่ได้ เช็กอินเทอร์เน็ตแล้วลองใหม่')
    }
    if (res.status === 429 || res.status === 403 || res.status === 503) {
      const after = Number(res.headers.get('retry-after'))
      this.blockedUntil = this.now() + (after > 0 ? Math.min(after, 3600) : 60) * 1000
      throw new PriceError('poe.ninja จำกัดการเรียกใช้อยู่ รอสักครู่แล้วลองใหม่')
    }
    if (res.status === 404) throw new PriceError('poe.ninja ไม่มีข้อมูลของ league นี้ เลือก league อื่นในหน้าตั้งค่า')
    if (!res.ok) throw new PriceError(`poe.ninja ตอบกลับผิดปกติ (${res.status})`)
    try {
      const body = await res.text()
      if (body.length > MAX_BYTES) throw new Error('too large')
      return parse(JSON.parse(body))
    } catch {
      throw new PriceError('อ่านข้อมูลจาก poe.ninja ไม่ได้ รูปแบบอาจเปลี่ยนไป')
    }
  }

  /** แคช 30 นาที เรียกทีละคำขอ และใช้ของเก่าเมื่อดึงใหม่ไม่ได้ */
  private get<T>(url: string, parse: (json: unknown) => T): Promise<Cached<T>> {
    const hit = this.cache.get(url) as Cached<T> | undefined
    if (hit && this.now() - hit.at < TTL) return Promise.resolve(hit)
    const running = this.pending.get(url) as Promise<Cached<T>> | undefined
    if (running) return running
    const job = this.queue.then(async (): Promise<Cached<T>> => {
      try {
        const fresh = { data: await this.request(url, parse), at: this.now(), stale: false }
        this.cache.set(url, fresh)
        return fresh
      } catch (e) {
        if (hit) return { ...hit, stale: true }
        throw e
      }
    })
    this.queue = job.catch(() => {})
    this.pending.set(url, job)
    void job.catch(() => {}).finally(() => this.pending.delete(url))
    return job
  }

  async leagues(): Promise<string[]> {
    const { data } = await this.get(`${NINJA}/leagues`, (j) => {
      const l = parseLeagues(j)
      if (!l.length) throw new Error('empty')
      return l
    })
    return data
  }

  /** ค่าว่าง = ลีกปัจจุบัน ซึ่งเป็นรายการแรกเสมอ */
  async resolveLeague(league: string): Promise<string> {
    return league || (await this.leagues())[0]
  }

  private async table(path: 'exchange' | 'stash', type: string, league: string): Promise<Cached<PriceTable>> {
    const params = new URLSearchParams({ league: await this.resolveLeague(league), type })
    const url = `${NINJA}/${path === 'exchange' ? 'exchange/current' : 'stash/current/item'}/overview?${params}`
    return this.get(url, path === 'exchange' ? parseExchange : parseUniques)
  }

  async rates(league: string, type: Category = 'Currency'): Promise<RateTable> {
    const t = await this.table(isUniqueType(type) ? 'stash' : 'exchange', type, league)
    return { rates: t.data.entries, at: t.at, stale: t.stale }
  }

  /** id ต้องอยู่ในตารางราคา ชื่อหน้าจึงมาจาก poe.ninja เสมอ ไม่ใช่จากผู้เรียก */
  async pairs(id: string, league: string, type: ExchangeType = 'Currency'): Promise<PairTable> {
    const t = await this.table('exchange', type, league)
    const slug = Object.hasOwn(t.data.slugs, id) ? t.data.slugs[id] : null
    if (!slug) throw new PriceError('ไม่มีข้อมูลซื้อขายแยกสกุลของชนิดนี้')
    const params = new URLSearchParams({ league: await this.resolveLeague(league), type, id: slug })
    const p = await this.get(`${NINJA}/exchange/current/details?${params}`, (j) => parsePairs(j, t.data.primary))
    return { pairs: p.data, at: p.at, stale: p.stale }
  }

  async lookup(q: ItemQuery, league: string): Promise<PriceResult> {
    if (q.rarity === 'Unique') {
      const t = await this.table('stash', uniqueType(q.itemClass), league)
      return { kind: 'reference', divine: t.data.divine, matches: matchUniques(t.data, q), at: t.at, stale: t.stale }
    }
    if (!q.stackable && q.rarity !== 'Gem') return { kind: 'unsupported' }
    let last: Cached<PriceTable> | null = null
    for (const type of exchangeOrder(q)) {
      last = await this.table('exchange', type, league)
      const matches = matchExchange(last.data, q)
      if (matches.length) return { kind: 'reference', divine: last.data.divine, matches, at: last.at, stale: last.stale }
    }
    return { kind: 'reference', divine: last!.data.divine, matches: [], at: last!.at, stale: last!.stale }
  }
}
