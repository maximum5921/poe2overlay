export type Rarity = 'Normal' | 'Magic' | 'Rare' | 'Unique' | 'Currency' | 'Gem' | 'Other'
export type ModKind = 'implicit' | 'explicit' | 'rune' | 'enchant' | 'crafted' | 'fractured' | 'desecrated'

export interface ItemMod {
  text: string
  /** ข้อความที่แทนตัวเลขด้วย # ใช้เทียบ mod ชนิดเดียวกัน */
  template: string
  /** ค่าเฉลี่ยของตัวเลขใน mod, null ถ้าไม่มีตัวเลข */
  value: number | null
  kind: ModKind
}

export interface ParsedItem {
  itemClass: string
  rarity: Rarity
  name: string
  baseType: string
  itemLevel: number | null
  quality: number | null
  stackSize: number | null
  gemLevel: number | null
  corrupted: boolean
  identified: boolean
  properties: string[]
  mods: ItemMod[]
}

export const MAX_ITEM_TEXT = 10_000

const KINDS: ModKind[] = ['implicit', 'rune', 'enchant', 'crafted', 'fractured', 'desecrated']
const RARITIES: Rarity[] = ['Normal', 'Magic', 'Rare', 'Unique', 'Currency', 'Gem']
const SUFFIX = new RegExp(`\\s*\\((${KINDS.join('|')})\\)$`)
const NUM = /[+-]?\d+(?:\.\d+)?/g
/** section ที่ขึ้นต้นด้วยบรรทัดเหล่านี้ไม่ใช่ mod */
const NOT_MODS = /^(Requirements?:|Requires:?|Sockets:|Item Level:|Stack Size:|Note:|Level:)/
const FLAG = /^(Corrupted|Unidentified|Mirrored|Sanctified|Twice Corrupted)$/
const HELP = /^(Right click|Shift click|Place into|Can be used|Travel to|Used when|This is a|Can only be)/

export function toMod(raw: string, header?: ModKind): ItemMod {
  const suffix = raw.match(SUFFIX)
  const kind = (suffix?.[1] as ModKind | undefined) ?? header ?? 'explicit'
  // โหมด Ctrl+Alt+C แสดงช่วง roll ต่อท้ายเลข เช่น +150(140-159)
  const text = raw.replace(SUFFIX, '').replace(/(\d)\(-?[\d.]+(?:-+[\d.]+)?\)/g, '$1').trim()
  const nums = text.match(NUM)?.map(Number) ?? []
  return {
    text,
    template: text.replace(NUM, '#'),
    value: nums.length ? nums.reduce((a, b) => a + b, 0) / nums.length : null,
    kind
  }
}

/** แยกข้อความที่เกมคัดลอกลง clipboard คืน null ถ้าไม่ใช่ไอเทม */
export function parseItem(input: string): ParsedItem | null {
  if (typeof input !== 'string' || input.length > MAX_ITEM_TEXT) return null
  const sections = input
    .replace(/\r/g, '')
    .split(/^-{4,}$/m)
    .map((s) => s.split('\n').map((l) => l.trim()).filter(Boolean))
    .filter((s) => s.length)
  const head = sections.shift()
  if (!head) return null
  const itemClass = head.find((l) => l.startsWith('Item Class: '))?.slice(12)
  const rarityText = head.find((l) => l.startsWith('Rarity: '))?.slice(8)
  if (!itemClass || !rarityText) return null

  const rarity = RARITIES.find((r) => r === rarityText) ?? 'Other'
  const names = head.filter((l) => !/^(Item Class|Rarity): /.test(l))
  if (!names.length) return null

  const item: ParsedItem = {
    itemClass, rarity,
    name: names[0], baseType: names[1] ?? names[0],
    itemLevel: null, quality: null, stackSize: null, gemLevel: null,
    corrupted: false, identified: true, properties: [], mods: []
  }

  const isStack = sections.some((s) => s.some((l) => l.startsWith('Stack Size:')))
  let seenItemLevel = false
  sections.forEach((lines, index) => {
    for (const l of lines) {
      if (l === 'Corrupted' || l === 'Twice Corrupted') item.corrupted = true
      if (l === 'Unidentified') item.identified = false
      const ilvl = l.match(/^Item Level: (\d+)/)
      if (ilvl) { item.itemLevel = Number(ilvl[1]); seenItemLevel = true }
      const q = l.match(/^Quality(?: \([^)]*\))?: \+?(\d+)%/)
      if (q) item.quality = Number(q[1])
      const lv = l.match(/^Level: (\d+)/)
      if (lv && index === 0) item.gemLevel = Number(lv[1])
      const st = l.match(/^Stack Size: ([\d.,]+)\//)
      if (st) item.stackSize = Number(st[1].replace(/[.,]/g, ''))
    }
    if (isStack || rarity === 'Gem' || NOT_MODS.test(lines[0])) return
    // ก่อนถึง Item Level: section แรกคือ property (ถ้าไม่มี suffix ของ mod)
    if (!seenItemLevel && !lines.some((l) => SUFFIX.test(l))) {
      if (index === 0) item.properties.push(...lines.map((l) => l.replace(/ \(augmented\)/g, '')))
      return
    }
    let header: ModKind | undefined
    // flavour text ของ Unique ไม่มีตัวเลขและอยู่หลัง section mod หลัก
    const flavour = rarity === 'Unique' && item.mods.some((m) => m.kind === 'explicit') &&
      !lines.some((l) => /\d/.test(l) || l.startsWith('{'))
    if (flavour) return
    for (const l of lines) {
      if (l.startsWith('{')) {
        header = KINDS.find((k) => l.toLowerCase().includes(k))
        continue
      }
      if (FLAG.test(l) || HELP.test(l) || /^\(.*\)$/.test(l)) continue
      item.mods.push(toMod(l, header))
    }
  })
  return item
}
