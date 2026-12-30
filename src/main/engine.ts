import { utilityProcess, type UtilityProcess } from 'electron'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { toCalc, type Calc } from '../shared/calc'
import { toAscendancy, toJewels, type Ascendancy, type Jewels } from '../shared/ascend'
import { toGear, toSwaps, type GearItem, type Swap } from '../shared/gear'
import { MAX_ITEM_TEXT } from '../shared/item'
import { toRunes, toSupports, type RuneSocket, type Supports } from '../shared/sockets'
import { toTree, type TreeResult } from '../shared/tree'
import { decodeCode, PobError } from '../shared/pob'

const root = join(__dirname, '../..')
const pob = join(root, 'vendor/pob')
const TIMEOUT = 60_000
/** ปิดตัวคำนวณเมื่อไม่ได้ใช้ เพื่อคืนหน่วยความจำ */
const IDLE = 60_000
const FAILED = 'คำนวณด้วย Path of Building ไม่สำเร็จ'

let child: UtilityProcess | null = null
let idle: NodeJS.Timeout | undefined
let queue: Promise<unknown> = Promise.resolve()
let last: { code: string; skills: Calc } | null = null

export function stopEngine(): void {
  clearTimeout(idle)
  child?.kill()
  child = null
}

interface Job { op: 'skills' | 'tree' | 'gear' | 'compare' | 'runes' | 'supports' | 'ascendancy' | 'jewels'; key?: string; text?: string }

function run(xml: string, job: Job): Promise<unknown> {
  return new Promise((resolve, reject) => {
    clearTimeout(idle)
    const fresh = !child
    const c = (child ??= utilityProcess.fork(join(root, 'engine/worker.cjs'), [pob], { serviceName: 'PoE2 Overlay PoB', stdio: 'ignore' }))
    const finish = (fn: () => void) => {
      clearTimeout(timer)
      c.off('message', onMessage)
      c.off('exit', onExit)
      fn()
    }
    const fail = (why: string) => finish(() => {
      console.error('PoB engine:', why)
      if (child === c) stopEngine()
      reject(new PobError(FAILED))
    })
    const onExit = () => fail('หยุดทำงาน')
    const onMessage = (m: { ready?: boolean; error?: string; result?: { error?: string } }) => {
      if (m.ready === false) return fail(m.error ?? '')
      if (m.ready) return c.postMessage({ id: 1, xml, ...job })
      if (!m.result || m.result.error) return fail(m.result?.error ?? '')
      finish(() => resolve(m.result))
      idle = setTimeout(stopEngine, IDLE)
    }
    const timer = setTimeout(() => fail('นานเกินไป'), TIMEOUT)
    c.on('message', onMessage)
    c.on('exit', onExit)
    if (!fresh) c.postMessage({ id: 1, xml, ...job })
  })
}

/** งานทีละชิ้น เพราะตัวคำนวณมีตัวเดียว, null ถ้าไม่ได้ติดตั้ง */
async function enqueue(code: unknown, job: Job): Promise<unknown> {
  if (typeof code !== 'string') throw new PobError(FAILED)
  if (!existsSync(join(pob, 'lua51.dll'))) return null
  const xml = await decodeCode(code)
  const result = queue.then(() => run(xml, job))
  queue = result.catch(() => undefined)
  return result
}

/** ดาเมจของทุกสกิลในโค้ด */
export async function calculateSkills(code: unknown): Promise<Calc | null> {
  if (last && last.code === code) return last.skills
  const raw = await enqueue(code, { op: 'skills' })
  if (!raw) return null
  last = { code: code as string, skills: toCalc(raw) }
  return last.skills
}

function skillKey(key: unknown): string {
  if (typeof key !== 'string' || !/^\d{1,3}:\d{1,3}:\d{1,3}$/.test(key)) throw new PobError(FAILED)
  return key
}

/** ของแต่ละชิ้นและแต่ละ mod ช่วยสกิล key เท่าไร */
export async function calculateGear(code: unknown, key: unknown): Promise<GearItem[] | null> {
  const raw = await enqueue(code, { op: 'gear', key: skillKey(key) })
  return raw ? toGear(raw) : null
}

/** รูนที่ใส่อยู่และตัวเลือกอื่นของแต่ละช่อง */
export async function calculateRunes(code: unknown, key: unknown): Promise<RuneSocket[] | null> {
  const raw = await enqueue(code, { op: 'runes', key: skillKey(key) })
  return raw ? toRunes(raw) : null
}

/** support ที่ใส่อยู่และตัวเลือกอื่น */
export async function calculateSupports(code: unknown, key: unknown): Promise<Supports | null> {
  const raw = await enqueue(code, { op: 'supports', key: skillKey(key) })
  return raw ? toSupports(raw) : null
}

/** จุด ascendancy ที่มีอยู่และจุดอื่นถ้าย้ายแต้ม */
export async function calculateAscendancy(code: unknown, key: unknown): Promise<Ascendancy | null> {
  const raw = await enqueue(code, { op: 'ascendancy', key: skillKey(key) })
  return raw ? toAscendancy(raw) : null
}

/** jewel ที่ใส่อยู่ mod ที่ควรหา และช่องที่น่าไปเพิ่ม */
export async function calculateJewels(code: unknown, key: unknown): Promise<Jewels | null> {
  const raw = await enqueue(code, { op: 'jewels', key: skillKey(key) })
  return raw ? toJewels(raw) : null
}

/** ใส่ไอเทมจากข้อความในเกมแทนของที่ใส่อยู่ */
export async function compareItem(code: unknown, key: unknown, text: unknown): Promise<Swap[] | null> {
  if (typeof text !== 'string' || text.length > MAX_ITEM_TEXT) throw new PobError(FAILED)
  const raw = await enqueue(code, { op: 'compare', key: skillKey(key), text })
  return raw ? toSwaps(raw) : null
}

/** ผลของแต่ละจุดใน passive tree ต่อสกิล key */
export async function calculateTree(code: unknown, key: unknown): Promise<TreeResult | null> {
  const raw = await enqueue(code, { op: 'tree', key: skillKey(key) })
  return raw ? toTree(raw) : null
}
