/** ผลของจุดใน passive tree ต่อสกิลหนึ่ง วัดโดยตัวคำนวณ PoB (engine/glue.lua) */
export interface TreeNode {
  name: string
  keystone: boolean
  ascendancy: string
  /** 1/2 = จุดของชุดอาวุธนั้น, 0 = ทั้งสองชุด */
  set: number
  /** จุดที่ต้องใช้รวมทางไป (เฉพาะจุดที่ยังไม่มี) */
  points: number
  path: string[]
  stats: string[]
  /** มีบรรทัดที่ PoB ยังไม่รองรับ */
  partial: boolean
  /** 0.1 = +10% */
  dps: number
  ehp: number
}
export interface TreeResult { used: number; owned: TreeNode[]; next: TreeNode[] }
export type Goal = 'dps' | 'ehp'

const obj = (v: unknown) => (v && typeof v === 'object' ? v : {}) as Record<string, unknown>
const text = (v: unknown) => (typeof v === 'string' ? v.slice(0, 300) : '')
const list = (v: unknown) => (Array.isArray(v) ? v.slice(0, 40).map(text).filter(Boolean) : [])
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : 0)

function nodes(v: unknown): TreeNode[] {
  return (Array.isArray(v) ? v : []).map(obj).filter((n) => text(n.name)).map((n) => ({
    name: text(n.name), keystone: n.kind === 'Keystone', ascendancy: text(n.ascendancy), set: num(n.set),
    points: Math.max(1, num(n.points)), path: list(n.path), stats: list(n.stats), partial: list(n.unread).length > 0, dps: num(n.dps), ehp: num(n.ehp)
  }))
}
export const toTree = (raw: unknown): TreeResult => ({ used: num(obj(raw).used), owned: nodes(obj(raw).owned), next: nodes(obj(raw).next) })

/** น้อยกว่านี้ถือว่าไม่มีผล */
const SMALL = 0.0005
/** จุดที่ยังไม่มี เรียงตามผลต่อ 1 จุดที่ใช้ */
export const suggestions = (t: TreeResult, goal: Goal): TreeNode[] =>
  t.next.filter((n) => n[goal] > SMALL).sort((a, b) => b[goal] / b.points - a[goal] / a.points)
export const contributions = (t: TreeResult, goal: Goal): TreeNode[] =>
  t.owned.filter((n) => Math.abs(n[goal]) > SMALL).sort((a, b) => b[goal] - a[goal])
/** จุดที่ถอนแล้วทั้ง DPS และ EHP ไม่เปลี่ยน */
export const idle = (t: TreeResult): TreeNode[] => t.owned.filter((n) => Math.abs(n.dps) <= SMALL && Math.abs(n.ehp) <= SMALL)

/** รวมชื่อซ้ำที่ติดกัน: A, A, B -> A ×2 → B */
export function pathText(path: string[]): string {
  const out: { name: string; n: number }[] = []
  for (const name of path) {
    const last = out.at(-1)
    if (last?.name === name) last.n++
    else out.push({ name, n: 1 })
  }
  return out.map((p) => (p.n > 1 ? `${p.name} ×${p.n}` : p.name)).join(' → ')
}
