<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { MAX_ITEM_TEXT, parseItem, type ItemMod, type ParsedItem } from '../../../shared/item'
import { SAMPLE_ITEMS } from '../../../shared/mock'
import { formatAmount, isStackable, toQuery, type PriceProvider, type PriceResult } from '../../../shared/prices'
import { errorText } from '../provider'
import CompareBox from './CompareBox.vue'
import SourceNote from './SourceNote.vue'
import WeaponBox from './WeaponBox.vue'
import { weaponDps } from '../../../shared/damage'

const props = defineProps<{ provider: PriceProvider; request: { id: number; text: string }; league: string; hotkey: string; demo: boolean }>()

interface Row { mod: ItemMod; on: boolean; min: number | '' }
const KIND: Record<string, string> = {
  implicit: 'ติดฐาน', rune: 'รูน', enchant: 'enchant', crafted: 'คราฟต์', fractured: 'fractured', desecrated: 'desecrated'
}
const SAMPLES = [
  { label: 'แหวน', text: SAMPLE_ITEMS.ring },
  { label: 'เกราะ', text: SAMPLE_ITEMS.armour },
  { label: 'Divine Orb', text: SAMPLE_ITEMS.currency }
]
const WEARABLE = ['Normal', 'Magic', 'Rare', 'Unique']
const UNIT = { divine: 'Divine', exalted: 'Exalted', chaos: 'Chaos' }

const item = ref<ParsedItem | null>(null)
const rows = ref<Row[]>([])
const result = ref<PriceResult | null>(null)
const pasted = ref('')
const message = ref('')
/** ข้อความดิบของไอเทมที่เปิดอยู่ */
const raw = ref('')
const loading = ref(false)
const stale = ref(false)
let ticket = 0

const listings = computed(() => (result.value?.kind === 'listings' ? result.value : null))
const reference = computed(() => (result.value?.kind === 'reference' ? result.value : null))
const weapon = computed(() => (item.value ? weaponDps(item.value) : null))
const matches = computed(() => [...(reference.value?.matches ?? [])].sort((a, b) => a.exalted - b.exalted))
const divine = computed(() => (result.value && result.value.kind !== 'unsupported' ? result.value.divine : Infinity))

function price(exalted: number): string {
  return exalted >= divine.value ? `${formatAmount(exalted / divine.value)} Divine` : `${formatAmount(exalted)} Exalted`
}
const range = computed(() => {
  const low = listings.value ? listings.value.low : matches.value[0]?.exalted ?? null
  const high = listings.value ? listings.value.high : matches.value.at(-1)?.exalted ?? null
  if (low === null || high === null) return ''
  // Divine เองต้องแสดงเป็น Exalted ไม่ใช่ "1 Divine"
  const useDivine = low >= divine.value && item.value?.name !== 'Divine Orb'
  const [a, b] = [low, high].map((v) => formatAmount(useDivine ? v / divine.value : v))
  return `${a === b ? a : `${a} – ${b}`} ${useDivine ? 'Divine' : 'Exalted'}`
})

function age(min: number): string {
  if (min < 60) return `${min} นาที`
  return min < 1440 ? `${Math.floor(min / 60)} ชม.` : `${Math.floor(min / 1440)} วัน`
}

function load(text: string) {
  const parsed = parseItem(text)
  if (!parsed) {
    message.value = text.trim()
      ? 'อ่านข้อความนี้ไม่ได้ ต้องเป็นข้อความที่คัดลอกจากไอเทมในเกม (ภาษาอังกฤษ)'
      : 'ไม่พบไอเทม ชี้เมาส์ที่ไอเทมให้เห็นรายละเอียดก่อน แล้วกดอีกครั้ง'
    item.value = null
    return
  }
  message.value = ''
  result.value = null
  item.value = parsed
  raw.value = text
  rows.value = parsed.mods.map((mod) => ({
    mod,
    on: mod.kind !== 'implicit' && mod.kind !== 'rune',
    min: mod.value === null ? '' : Math.round(mod.value * 0.8 * 10) / 10
  }))
  void search()
}

async function search() {
  const current = item.value
  if (!current) return
  const mine = ++ticket
  loading.value = true
  try {
    const filters = rows.value.filter((x) => x.on).map((x) => ({ template: x.mod.template, min: x.min === '' ? null : x.min }))
    const found = await props.provider.search(current, filters, props.league)
    if (mine !== ticket) return
    result.value = found
    stale.value = false
    message.value = ''
  } catch (e) {
    if (mine !== ticket) return
    result.value = null
    message.value = errorText(e)
  } finally {
    if (mine === ticket) loading.value = false
  }
}

async function openTrade() {
  if (!item.value) return
  const r = await window.overlay.openTrade(toQuery(item.value), props.league)
  if (!r.ok) message.value = r.error
}

function clear() {
  ticket++
  loading.value = false
  item.value = null
  result.value = null
  message.value = ''
  pasted.value = ''
}

watch(() => props.request.id, () => load(props.request.text))
watch(() => props.league, () => void search())
</script>

<template>
  <div v-if="!item" class="stack">
    <p v-if="message" class="alert" role="alert">{{ message }}</p>
    <p v-if="demo">โหมดทดลอง: คัดลอกข้อความไอเทมแล้วกด <kbd>{{ hotkey }}</kbd> หรือวางด้านล่าง หรือเลือกตัวอย่าง</p>
    <p v-else>ชี้เมาส์ที่ไอเทมในเกมแล้วกด <kbd>{{ hotkey }}</kbd></p>
    <label class="field">
      <span>ข้อความไอเทม</span>
      <textarea v-model="pasted" rows="5" :maxlength="MAX_ITEM_TEXT" placeholder="Item Class: Rings&#10;Rarity: Rare&#10;…" />
    </label>
    <button class="primary" :disabled="!pasted.trim()" @click="load(pasted)">เช็กราคา</button>
    <div class="samples">
      <span class="dim">ตัวอย่าง</span>
      <button v-for="s in SAMPLES" :key="s.label" class="ghost" @click="load(s.text)">{{ s.label }}</button>
    </div>
  </div>

  <div v-else class="stack">
    <div class="item">
      <div>
        <h1 :class="`r-${item.rarity.toLowerCase()}`">{{ item.name }}</h1>
        <p class="dim">
          <template v-if="item.baseType !== item.name">{{ item.baseType }} · </template>{{ item.itemClass }}<template v-if="item.itemLevel"> · ilvl {{ item.itemLevel }}</template><template v-if="item.quality"> · คุณภาพ {{ item.quality }}%</template>
          <strong v-if="item.corrupted" class="bad"> · Corrupted</strong>
        </p>
      </div>
      <button class="ghost" @click="clear">ไอเทมอื่น</button>
    </div>

    <p v-if="message" class="alert" role="alert">{{ message }}</p>

    <WeaponBox v-if="weapon" :weapon="weapon" />
    <CompareBox v-if="WEARABLE.includes(item.rarity) && item.identified" :key="raw" :text="raw" />
    <p v-if="loading && !result" class="dim" aria-live="polite">กำลังค้นราคา…</p>
    <button v-else-if="!result" class="ghost" @click="search">ลองใหม่</button>

    <div v-if="reference" class="estimate" aria-live="polite">
      <span class="dim">{{ isStackable(item) ? 'ราคาต่อชิ้น' : 'ราคาอ้างอิง' }}</span>
      <strong>{{ range || 'ไม่พบราคา' }}</strong>
      <span v-if="!matches.length" class="dim">ไม่มี {{ item.name }} ในแหล่งราคานี้</span>
      <span v-else-if="matches.length === 1 && item.stackSize && item.stackSize > 1" class="dim">ทั้งกอง {{ item.stackSize }} ชิ้น ≈ {{ price(matches[0].exalted * item.stackSize) }}</span>
      <span v-else-if="matches.length === 1 && !item.identified" class="dim">ยังไม่ identify น่าจะเป็น {{ matches[0].name }}</span>
      <span v-else-if="matches.length === 1 && matches[0].count" class="dim">จาก {{ matches[0].count.toLocaleString('en-US') }} ชิ้นที่ตั้งขาย ยังไม่คิดค่า roll</span>
      <span v-else-if="matches.length > 1" class="dim">{{ item.identified ? `มี ${matches.length} แบบ` : 'ยังไม่ identify อาจเป็นชิ้นใดชิ้นหนึ่งนี้' }}</span>
    </div>
    <table v-if="matches.length > 1">
      <thead><tr><th>ไอเทม</th><th class="num">ราคา</th></tr></thead>
      <tbody>
        <tr v-for="m in matches" :key="m.id"><td>{{ m.name }} <span class="dim">{{ m.base }}</span></td><td class="num"><b>{{ price(m.exalted) }}</b></td></tr>
      </tbody>
    </table>

    <div v-if="result?.kind === 'unsupported'" class="stack">
      <p>ไอเทม {{ item.rarity }} ต้องดูราคาบนเว็บ trade เพราะ GGG ไม่อนุญาตให้โปรแกรมดึงรายการขายโดยตรง</p>
      <ul v-if="item.mods.length" class="plain"><li v-for="(m, i) in item.mods" :key="i">{{ m.text }} <small v-if="KIND[m.kind]" class="dim">{{ KIND[m.kind] }}</small></li></ul>
    </div>
    <button v-if="!provider.isMock && (result?.kind === 'unsupported' || (reference && !isStackable(item)))" :class="reference ? 'ghost' : 'primary'" @click="openTrade">เปิดเว็บ trade ในเบราว์เซอร์</button>
    <SourceNote v-if="reference && !provider.isMock" :at="reference.at" :stale="reference.stale" />

    <template v-if="listings">
      <div class="estimate" aria-live="polite">
        <span class="dim">ราคาประเมิน</span>
        <strong>{{ loading ? 'กำลังค้น…' : range || 'ไม่พบรายการ' }}</strong>
        <span class="dim">{{ listings.total ? `จาก ${listings.total} รายการที่ตรงเงื่อนไข` : 'ลองเอา mod ออกบางตัว หรือลดค่าต่ำสุด' }}</span>
      </div>

      <p v-if="!item.identified" class="dim">ไอเทมยังไม่ identify จึงค้นจากฐานอย่างเดียว</p>
      <ul v-if="rows.length" class="mods">
        <li class="mods-head dim"><span>เลือก mod ที่ใช้ค้น</span><span>ต่ำสุด</span></li>
        <li v-for="(r, i) in rows" :key="i" :class="{ off: !r.on }">
          <label>
            <input v-model="r.on" type="checkbox" @change="stale = true" />
            <span>{{ r.mod.text }} <small v-if="KIND[r.mod.kind]">{{ KIND[r.mod.kind] }}</small></span>
          </label>
          <input v-if="r.mod.value !== null" v-model.number="r.min" class="min" type="number" step="any" :disabled="!r.on" :aria-label="`ค่าต่ำสุดของ ${r.mod.text}`" @input="stale = true" @keydown.enter="search" />
        </li>
      </ul>
      <button v-if="rows.length" :class="stale ? 'primary' : 'ghost'" :disabled="loading" @click="search">ค้นใหม่</button>

      <table v-if="listings.listings.length" :class="{ stale }">
        <thead><tr><th>ราคาตั้งขาย</th><th>ผู้ขาย</th><th class="num">ลงไว้</th></tr></thead>
        <tbody>
          <tr v-for="l in listings.listings" :key="l.id">
            <td><b>{{ formatAmount(l.amount) }}</b> {{ UNIT[l.currency] }}</td>
            <td class="dim">{{ l.seller }}</td>
            <td class="num dim">{{ age(l.ageMinutes) }}</td>
          </tr>
        </tbody>
      </table>
    </template>
  </div>
</template>
