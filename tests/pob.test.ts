import { readFileSync } from 'node:fs'
import { deflateSync } from 'node:zlib'
import { describe, expect, it } from 'vitest'
import { formatDps, headline, hitStats, weaponDps, whatIf } from '../src/shared/damage'
import { parseItem } from '../src/shared/item'
import { SAMPLE_ITEMS } from '../src/shared/mock'
import { cleanMod, decodeCode, importBuild, parseBuild } from '../src/shared/pob'

const xml = readFileSync(new URL('./build.xml', import.meta.url), 'utf8')
const encode = (s: string | Buffer) => deflateSync(s).toString('base64url')

describe('โค้ด PoB', () => {
  it('อ่านตัวละคร สกิลหลัก และของจากชุดที่ใช้อยู่', async () => {
    const b = await importBuild(encode(xml))
    expect(b).toMatchObject({ className: 'Ranger', ascendancy: 'Deadeye', level: 90, mainSkill: 'Lightning Arrow' })
    expect(b.stats).toMatchObject({ TotalDPS: 50000, Speed: 2.5, ChaosMaximumHitTaken: Infinity, ChaosResist: -19 })
    expect(b.skills.map((s) => s.name)).toEqual(['Lightning Arrow', 'Tornado Shot'])
    expect(b.items).toEqual([
      { slot: 'Weapon 1', name: "Hunter's <Test> Bow", base: 'Warmonger Bow', rarity: 'Rare', mods: ['+12% to Lightning Resistance', '110% increased Physical Damage', '+1.5% to Critical Hit Chance'] },
      { slot: 'Ring 1', name: 'Old Variant Ring', base: 'Sapphire Ring', rarity: 'Unique', mods: ['+20 to Strength'] },
      { slot: 'Flask 1', name: 'Flask of Testing', base: '', rarity: 'Magic', mods: [] }
    ])
  })
  it('รับ base64 ธรรมดาและมีขึ้นบรรทัดใหม่', async () => {
    const code = deflateSync(xml).toString('base64').replace(/(.{76})/g, '$1\n')
    expect((await importBuild(code)).level).toBe(90)
  })
  it('ปฏิเสธของที่ไม่ใช่โค้ด พร้อมข้อความที่อ่านได้', async () => {
    await expect(decodeCode('https://pobb.in/x')).rejects.toThrow('ลิงก์')
    await expect(decodeCode('สวัสดี')).rejects.toThrow('ไม่ใช่โค้ด')
    await expect(decodeCode(encode(xml).slice(0, 200))).rejects.toThrow('ไม่ครบ')
    await expect(importBuild(encode('<PathOfBuilding><Build/></PathOfBuilding>'))).rejects.toThrow('PoE1')
    await expect(importBuild(encode('<x/>'))).rejects.toThrow('อ่านข้อมูล')
  })
  it('กันข้อมูลที่ขยายใหญ่ผิดปกติ', async () => {
    await expect(decodeCode(encode(Buffer.alloc(20_000_000, 97)))).rejects.toThrow()
  })
  it('ข้อมูลไม่ครบก็ไม่พัง', () => {
    expect(parseBuild('<PathOfBuilding2><Build level="1" className="Witch" ascendClassName="None"/></PathOfBuilding2>'))
      .toMatchObject({ ascendancy: '', mainSkill: '', items: [], skills: [] })
  })
  it('ช่วงค่าติดลบ', () => expect(cleanMod('{range:0}(-20--10)% to X')).toBe('-20% to X'))
})

describe('ดาเมจ', () => {
  const base = hitStats(parseBuild(xml))!
  const same = { more: 0, speed: 0, critChance: 40, critDamage: 350, hitChance: 90 }
  it('ไม่ปรับอะไรได้ค่าเดิม', () => expect(whatIf(base, same)).toBeCloseTo(50000))
  it('คูณ more, ความเร็ว, คริต, โอกาสโดน', () => {
    expect(whatIf(base, { ...same, more: 20, speed: 10 })).toBeCloseTo(66000)
    // 1 + 0.4*2.5 = 2 -> 1 + 0.6*2.5 = 2.5
    expect(whatIf(base, { ...same, critChance: 60 })).toBeCloseTo(62500)
    expect(whatIf(base, { ...same, hitChance: 45 })).toBeCloseTo(25000)
    expect(whatIf(base, { ...same, critChance: 500 })).toBeCloseTo(87500)
    expect(whatIf(base, { ...same, more: -200 })).toBe(0)
  })
  it('เลือกตัวเลขหลัก', () => {
    const b = parseBuild(xml)
    expect(headline(b).dps).toBe(60000)
    b.stats.FullDPS = 0
    expect(headline(b).dps).toBe(52000)
    b.minion = { TotalDPS: 90000 }
    expect(headline(b)).toMatchObject({ dps: 90000 })
    b.stats.TotalDPS = 0
    expect(hitStats(b)).toBeNull()
  })
  it('DPS อาวุธ', () => {
    const w = weaponDps(parseItem('Item Class: Bows\nRarity: Rare\nA\nB\n--------\nBow\nQuality: +20% (augmented)\nPhysical Damage: 100-200 (augmented)\nElemental Damage: 10-20 (augmented), 1-29 (augmented)\nCritical Hit Chance: 5.00%\nAttacks per Second: 1.20 (augmented)\n--------\nItem Level: 80')!)!
    expect(w.physical).toBeCloseTo(180)
    expect(w.elemental).toBeCloseTo(36)
    expect(w.total).toBeCloseTo(216)
    expect(w.withCrit).toBeCloseTo(226.8)
    expect(weaponDps(parseItem(SAMPLE_ITEMS.armour)!)).toBeNull()
  })
  it('รูปแบบตัวเลข', () => {
    expect([1463280, 60000, Infinity, NaN].map(formatDps)).toEqual(['1.46M', '60,000', '∞', '–'])
  })
})
