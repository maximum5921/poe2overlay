/** ผลจากตัวคำนวณของ Path of Building ที่รันเบื้องหลัง (engine/glue.lua) */
export interface CalcSkill {
  /** รหัสในตัวคำนวณ */
  key: string
  /** ชื่อที่แสดง ไม่ซ้ำกัน */
  label: string
  name: string
  part: string
  /** สกิลหลักที่เลือกไว้ในโค้ด */
  main: boolean
  stats: Record<string, number>
  minion: Record<string, number>
  /** กลุ่มสกิล ใช้จับคู่กับบัฟ */
  group: string
  /** สัดส่วน [ฮิต, DoT] ที่เหลือเมื่อไม่มีบัฟของกลุ่มเหล่านั้น เช่น "10,12" */
  without: Record<string, [number, number]>
}

export interface CalcBuff {
  group: string
  name: string
  /** ดาเมจที่เพิ่มให้สกิลหลัก 0.4 = +40% */
  effect: number
  /** เปิดตลอด เช่น ออร่า ไม่ต้องกดในคอมโบ */
  always: boolean
  /** วินาที, 0 = PoB ไม่ได้บอก */
  duration: number
}

export interface Calc { skills: CalcSkill[]; buffs: CalcBuff[] }

const obj = (v: unknown) => (v && typeof v === 'object' ? v : {}) as Record<string, unknown>
const text = (v: unknown) => (typeof v === 'string' ? v.slice(0, 80) : '')
const numbers = (v: unknown) => Object.fromEntries(Object.entries(obj(v)).filter((e): e is [string, number] => Number.isFinite(e[1])))

const pairs = (v: unknown) => Object.fromEntries(Object.entries(obj(v)).flatMap(([k, r]): [string, [number, number]][] =>
  Array.isArray(r) && r.length === 2 && r.every((n) => Number.isFinite(n) && n >= 0) ? [[k, [r[0], r[1]]]] : []))

export function toCalc(raw: unknown): Calc {
  const buffs = obj(raw).buffs
  return { skills: toSkills(raw), buffs: (Array.isArray(buffs) ? buffs : []).map(obj).filter((b) => text(b.name) && Number.isFinite(b.effect)).map((b) => ({
    group: String(b.group), name: text(b.name), effect: b.effect as number, always: b.always === true, duration: Number(b.duration) > 0 ? Number(b.duration) : 0
  })) }
}

function toSkills(raw: unknown): CalcSkill[] {
  const list = obj(raw).skills
  if (!Array.isArray(list)) return []
  // got ต่างจาก id = PoB คำนวณสกิลอื่นแทน เช่น ใช้กับอาวุธที่ถือไม่ได้
  const rows = list.map(obj).filter((r) => r.stats && !r.error && !r.disabled && r.got === r.id && text(r.name))
  const first = new Map<unknown, string>()
  for (const r of list.map(obj)) if (!first.has(r.group)) first.set(r.group, text(r.name))
  const title = (r: Record<string, unknown>) => text(r.name) + (r.part ? ` (${text(r.part)})` : '')
  const used = new Set<string>()
  return rows.map((r) => {
    // สกิลเดียวกันหลายกลุ่ม เช่น Gas Arrow ที่ Projected Mirage ยิงให้
    const parent = first.get(r.group)
    const base = parent && parent !== r.name && rows.some((x) => x.group !== r.group && title(x) === title(r)) ? `${title(r)} · ${parent}` : title(r)
    let label = base
    for (let i = 2; used.has(label); i++) label = `${base} #${i}`
    used.add(label)
    return { key: text(r.key), label, name: text(r.name), part: text(r.part), main: r.main === true, stats: numbers(r.stats), minion: numbers(r.minion), group: String(r.group), without: pairs(r.without) }
  })
}

export const totalDps = (s: CalcSkill) => Math.max(s.stats.CombinedDPS ?? 0, s.stats.TotalDotDPS ?? 0, s.minion.CombinedDPS ?? 0)
/** สกิลที่มีดาเมจ เรียงจากมากไปน้อย */
export const damagingSkills = (calc: Calc | null) =>
  (calc?.skills ?? []).filter((s) => totalDps(s) > 0).sort((a, b) => totalDps(b) - totalDps(a))
