import { PARTS } from './parts'
import type { Rarity } from './item'

/** ข้อความที่แสดงให้ผู้ใช้เห็นได้ */
export class PobError extends Error {}

export const MAX_CODE = 500_000
const MAX_XML = 8_000_000

export interface BuildItem { slot: string; name: string; base: string; rarity: Rarity; mods: string[] }
export interface BuildSkill { name: string; dps: number }
export interface Build {
  className: string
  ascendancy: string
  level: number
  mainSkill: string
  /** ส่วนของสกิลหลักที่ PoB คำนวณมา และส่วนอื่นที่ไม่ได้รวม, null ถ้าสกิลมีส่วนเดียว */
  part: { name: string; others: string[] } | null
  /** ชื่อสกิลที่เปิดใช้ ไม่รวม support */
  actives: string[]
  stats: Record<string, number>
  minion: Record<string, number>
  skills: BuildSkill[]
  items: BuildItem[]
}

/** โค้ด PoB = XML บีบอัดแบบ zlib แล้วเข้ารหัส base64url */
export async function decodeCode(code: string): Promise<string> {
  const text = code.replace(/\s+/g, '')
  if (/^https?:/i.test(text)) throw new PobError('นี่เป็นลิงก์ ให้คัดลอกตัวโค้ดยาวๆ จาก Path of Building มาวางแทน')
  if (!text || text.length > MAX_CODE || !/^[\w+/-]+=*$/.test(text)) throw new PobError('นี่ไม่ใช่โค้ดจาก Path of Building')
  try {
    const raw = atob(text.replace(/-/g, '+').replace(/_/g, '/').replace(/=+$/, ''))
    const bytes = Uint8Array.from(raw, (c) => c.charCodeAt(0))
    const reader = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate')).getReader()
    const decoder = new TextDecoder()
    let xml = ''
    for (;;) {
      const { done, value } = await reader.read()
      if (done) return xml + decoder.decode()
      xml += decoder.decode(value, { stream: true })
      // กันไฟล์บีบอัดที่ขยายใหญ่ผิดปกติ
      if (xml.length > MAX_XML) { await reader.cancel(); throw new Error('too large') }
    }
  } catch {
    throw new PobError('อ่านโค้ดไม่ได้ อาจคัดลอกมาไม่ครบ')
  }
}

interface Node { tag: string; attrs: Record<string, string>; children: Node[]; text: string }

const ENTITIES: Record<string, string> = { lt: '<', gt: '>', amp: '&', quot: '"', apos: "'" }
const unescape = (s: string) => s.replace(/&(lt|gt|amp|quot|apos);/g, (_, e: string) => ENTITIES[e])
const TOKEN = /<(\/?)([\w:]+)((?:\s+[\w:]+\s*=\s*"[^"]*")*)\s*(\/?)>|<[?!][^>]*>|([^<]+)/g

/** XML เฉพาะรูปแบบที่ PoB สร้าง ไม่รองรับ DTD/entity ภายนอก */
function parseXml(xml: string): Node {
  const root: Node = { tag: '', attrs: {}, children: [], text: '' }
  const stack = [root]
  for (const m of xml.matchAll(TOKEN)) {
    const top = stack[stack.length - 1]
    if (m[5] !== undefined) { top.text += unescape(m[5]); continue }
    if (!m[2]) continue
    if (m[1]) { if (stack.length > 1 && top.tag === m[2]) stack.pop(); continue }
    const node: Node = { tag: m[2], attrs: {}, children: [], text: '' }
    for (const a of m[3].matchAll(/([\w:]+)\s*=\s*"([^"]*)"/g)) node.attrs[a[1]] = unescape(a[2])
    top.children.push(node)
    if (!m[4]) stack.push(node)
  }
  return root
}

const all = (n: Node | undefined, tag: string) => n?.children.filter((c) => c.tag === tag) ?? []
const one = (n: Node | undefined, tag: string) => n?.children.find((c) => c.tag === tag)
const num = (s: string | undefined) => (/^-?inf/i.test(s ?? '') ? Infinity * (s![0] === '-' ? -1 : 1) : Number(s))

function toStats(nodes: Node[]): Record<string, number> {
  const out: Record<string, number> = {}
  for (const { attrs } of nodes) {
    const v = num(attrs.value || undefined)
    if (attrs.stat && !Number.isNaN(v)) out[attrs.stat] = v
  }
  return out
}

/** PoB เก็บค่าที่ roll เป็นช่วงพร้อมตำแหน่ง เช่น {range:0.5}+(10-20)% */
export function cleanMod(line: string, variant?: string): string | null {
  const only = line.match(/\{variant:([\d,]+)\}/)
  if (only && variant && !only[1].split(',').includes(variant)) return null
  if (line.includes('{disabled}')) return null
  const range = Number(line.match(/\{range:([\d.]+)/)?.[1] ?? 0.5)
  return line
    .replace(/\{[^}]*\}/g, '')
    .replace(/\((-?[\d.]+)-(-?[\d.]+)\)/g, (_, a: string, b: string) => {
      const v = Number(a) + range * (Number(b) - Number(a))
      return String(/\./.test(a + b) ? Math.round(v * 100) / 100 : Math.round(v))
    })
    .trim()
}

const RARITY: Record<string, Rarity> = { NORMAL: 'Normal', MAGIC: 'Magic', RARE: 'Rare', UNIQUE: 'Unique', RELIC: 'Unique' }

function toItem(slot: string, node: Node): BuildItem | null {
  const lines = node.text.split('\n').map((l) => l.trim()).filter(Boolean)
  const rarityAt = lines.findIndex((l) => l.startsWith('Rarity: '))
  if (rarityAt < 0 || !lines[rarityAt + 1]) return null
  const rarity = RARITY[lines[rarityAt].slice(8).toUpperCase()] ?? 'Other'
  const named = rarity === 'Rare' || rarity === 'Unique'
  const name = lines[rarityAt + 1]
  const modsAt = lines.findIndex((l) => /^Implicits: \d+$/.test(l))
  const mods = modsAt < 0 ? [] : lines.slice(modsAt + 1).map((l) => cleanMod(l, node.attrs.variant)).filter((l): l is string => !!l)
  return { slot, name, base: named ? lines[rarityAt + 2] ?? '' : '', rarity, mods }
}

const SLOTS = ['Weapon 1', 'Weapon 2', 'Weapon 1 Swap', 'Weapon 2 Swap', 'Helmet', 'Body Armour', 'Gloves', 'Boots', 'Amulet', 'Ring 1', 'Ring 2', 'Ring 3', 'Belt', 'Flask 1', 'Flask 2', 'Charm 1', 'Charm 2', 'Charm 3']

const isActive = (g: Node) => g.attrs.enabled !== 'false' && !/^Support/.test(g.attrs.skillId ?? '')

function socketGroups(root: Node): Node[] {
  const skills = one(root, 'Skills')
  const sets = all(skills, 'SkillSet')
  const set = sets.find((s) => s.attrs.id === skills?.attrs.activeSkillSet) ?? sets[0] ?? skills
  return all(set, 'Skill').filter((s) => s.attrs.removed !== 'true')
}

function mainSkill(root: Node, index: number): Pick<Build, 'mainSkill' | 'part'> {
  const group = socketGroups(root)[index - 1]
  const active = all(group, 'Gem').filter(isActive)
  const gem = active[Number(group?.attrs.mainActiveSkill) - 1] ?? active[0]
  const id = gem?.attrs.skillId ?? ''
  const parts = Object.hasOwn(PARTS, id) ? PARTS[id] : []
  // PoB ไม่เขียนค่านี้ลงโค้ดเมื่อเป็นส่วนแรก
  const chosen = Number(all(gem, 'StatSetIndex').find((s) => s.attrs.grantedEffect === id)?.attrs.index ?? gem?.attrs.statSetIndex) || 1
  const part = parts[chosen - 1]
  return {
    mainSkill: gem?.attrs.nameSpec ?? group?.attrs.label ?? '',
    part: part ? { name: part, others: parts.filter((p) => p !== part) } : null
  }
}

export function parseBuild(xml: string): Build {
  const doc = parseXml(xml)
  if (one(doc, 'PathOfBuilding')) throw new PobError('โค้ดนี้เป็นของ PoE1 ต้องใช้ Path of Building เวอร์ชัน PoE2')
  const root = one(doc, 'PathOfBuilding2')
  const build = one(root, 'Build')
  if (!root || !build) throw new PobError('อ่านข้อมูลตัวละครในโค้ดนี้ไม่ได้')

  const items = one(root, 'Items')
  const byId = new Map(all(items, 'Item').map((i) => [i.attrs.id, i]))
  const sets = all(items, 'ItemSet')
  const set = sets.find((s) => s.attrs.id === items?.attrs.activeItemSet) ?? sets[0]
  const worn = all(set, 'Slot').flatMap((s) => {
    const node = byId.get(s.attrs.itemId)
    const item = node && SLOTS.includes(s.attrs.name) ? toItem(s.attrs.name, node) : null
    return item ? [item] : []
  })
  worn.sort((a, b) => SLOTS.indexOf(a.slot) - SLOTS.indexOf(b.slot))

  const none = (s: string | undefined) => (!s || s === 'None' ? '' : s)
  return {
    className: build.attrs.className ?? '',
    ascendancy: none(build.attrs.ascendClassName),
    level: Number(build.attrs.level) || 0,
    ...mainSkill(root, Number(build.attrs.mainSocketGroup) || 1),
    actives: [...new Set(socketGroups(root).filter((g) => g.attrs.enabled !== 'false')
      .flatMap((g) => all(g, 'Gem').filter(isActive).map((x) => x.attrs.nameSpec ?? '')))].filter(Boolean),
    stats: toStats(all(build, 'PlayerStat')),
    minion: toStats(all(build, 'MinionStat')),
    skills: all(build, 'FullDPSSkill')
      .map((s) => ({ name: s.attrs.stat ?? '', dps: num(s.attrs.value || undefined) }))
      .filter((s) => s.name && s.dps > 0)
      .sort((a, b) => b.dps - a.dps),
    items: worn
  }
}

export const importBuild = async (code: string) => parseBuild(await decodeCode(code))
