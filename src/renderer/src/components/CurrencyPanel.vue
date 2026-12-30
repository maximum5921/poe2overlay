<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { EXCHANGE_LABELS, EXCHANGE_TYPES, isUniqueType, UNIQUE_LABELS, UNIQUE_TYPES, type Category } from '../../../shared/ninja'
import { convert, formatAmount, type PriceProvider, type Reference } from '../../../shared/prices'
import { errorText } from '../provider'
import ExchangeBox from './ExchangeBox.vue'
import SourceNote from './SourceNote.vue'

const props = defineProps<{ provider: PriceProvider; league: string }>()
/** Currency ของ league นี้ ใช้เป็นหน่วยเสมอ */
const rates = ref<Reference[]>([])
/** ของในหมวดที่เลือก */
const items = ref<Reference[]>([])
const VAAL = /\bVaal\b|^Core Destabiliser$|^Crystallised Corruption$|^Architect's Orb$/
/** Vaal เป็นหมวดของแอปเอง poe.ninja รวมไว้ใน Currency */
const type = ref<Category | 'Vaal'>('Currency')
const source = computed<Category>(() => (type.value === 'Vaal' ? 'Currency' : type.value))
const at = ref(0)
const old = ref(false)
const loading = ref(false)
const failed = ref('')
let ticket = 0
const amount = ref<number | ''>(1)
const from = ref('divine')
const to = ref('exalted')
const base = ref('exalted')
const query = ref('')
const view = ref<'price' | 'trade'>('price')
/** currency ที่กำลังเทียบซื้อขาย */
const picked = ref('')
const BASES = [['exalted', 'Exalted'], ['divine', 'Divine'], ['chaos', 'Chaos']]

/** Unique ชื่อเดียวกันมีหลายฐาน ต้องบอกฐานด้วย */
const label = (r: Reference) => (r.base ? `${r.name} · ${r.base}` : r.name)
const units = computed(() => (source.value === 'Currency' ? rates.value : [...items.value, ...rates.value]))
const byId = (id: string) => units.value.find((r) => r.id === id)
const converted = computed(() => {
  const [a, b] = [byId(from.value), byId(to.value)]
  return a && b && typeof amount.value === 'number' && amount.value >= 0 ? formatAmount(convert(amount.value, a, b)) : '–'
})
const shown = computed(() => {
  const b = byId(base.value)
  if (!b) return []
  const q = query.value.trim().toLowerCase()
  return items.value
    .filter((r) => r.id !== base.value && label(r).toLowerCase().includes(q))
    .sort((x, y) => y.exalted - x.exalted)
    .map((r) => ({ ...r, price: formatAmount(convert(1, r, b)) }))
})

function open(id: string) {
  picked.value = id
  view.value = 'trade'
}

function swap() {
  ;[from.value, to.value] = [to.value, from.value]
}

async function load() {
  const mine = ++ticket
  failed.value = ''
  loading.value = true
  try {
    const currency = await props.provider.getRates(props.league)
    const t = source.value === 'Currency' ? currency : await props.provider.getRates(props.league, source.value)
    if (mine !== ticket) return
    rates.value = currency.rates
    // หมวดอื่นมี Exalted แถมมาเป็นหน่วยอ้างอิง ไม่ใช่ของในหมวด
    items.value = type.value === 'Vaal' ? t.rates.filter((r) => VAAL.test(r.name)) : type.value === 'Currency' ? t.rates : t.rates.filter((r) => !rates.value.some((c) => c.id === r.id))
    // บาง league มีราคาไม่ครบทุกสกุล
    for (const unit of [from, to, base]) if (!byId(unit.value)) unit.value = 'exalted'
    // Divine/Exalted/Chaos เป็นตัวตั้งของราคาเอง เทียบแล้วเท่ากันเสมอ จึงเริ่มจากชนิดอื่น
    if (!items.value.some((r) => r.id === picked.value)) picked.value = (items.value.find((r) => !BASES.some(([id]) => id === r.id)) ?? items.value[0])?.id ?? ''
    at.value = t.at
    old.value = t.stale
  } catch (e) {
    if (mine !== ticket) return
    rates.value = items.value = []
    failed.value = errorText(e)
  } finally {
    if (mine === ticket) loading.value = false
  }
}
watch(() => props.league, load, { immediate: true })
watch(type, () => {
  query.value = ''
  void load()
})
</script>

<template>
  <div class="stack">
    <label class="field"><span>หมวด</span>
      <select v-model="type" class="category">
        <optgroup label="แลกใน Currency Exchange"><option v-for="t in EXCHANGE_TYPES" :key="t" :value="t">{{ EXCHANGE_LABELS[t] }}</option><option value="Vaal">Vaal</option></optgroup>
        <optgroup label="ซื้อขายกับผู้เล่น"><option v-for="t in UNIQUE_TYPES" :key="t" :value="t">{{ UNIQUE_LABELS[t] }}</option></optgroup>
      </select>
    </label>
    <template v-if="failed">
      <p class="alert" role="alert">{{ failed }}</p>
      <button class="ghost" @click="load">ลองใหม่</button>
    </template>
    <p v-else-if="loading" class="dim">กำลังโหลดราคา…</p>
    <template v-else>
    <div class="switch" role="group" aria-label="มุมมอง">
      <button :aria-pressed="view === 'price'" @click="view = 'price'">ราคา</button>
      <button :aria-pressed="view === 'trade'" @click="view = 'trade'">เทียบซื้อขาย</button>
    </div>
    <p v-if="view === 'trade' && !picked" class="dim">league นี้ยังไม่มีราคาในหมวดนี้</p>
    <ExchangeBox v-else-if="view === 'trade'" :key="type" v-model="picked" :type="source" :items="items" :provider="provider" :league="league" :rates="rates" />
    <template v-else>
    <div class="convert">
      <input v-model.number="amount" type="number" min="0" step="any" aria-label="จำนวน" />
      <select v-model="from" aria-label="จาก"><option v-for="r in units" :key="r.id" :value="r.id">{{ label(r) }}</option></select>
      <button class="ghost" aria-label="สลับหน่วย" title="สลับหน่วย" @click="swap">⇅</button>
      <output aria-live="polite">{{ converted }}</output>
      <select v-model="to" aria-label="เป็น"><option v-for="r in units" :key="r.id" :value="r.id">{{ label(r) }}</option></select>
    </div>
    <div class="tools">
      <input v-model="query" type="search" placeholder="ค้นหาชื่อ" aria-label="ค้นหาชื่อ" />
      <div class="seg" role="group" aria-label="แสดงราคาเป็น">
        <button v-for="[id, label] in BASES" :key="id" :disabled="!byId(id)" :aria-pressed="base === id" @click="base = id">{{ label }}</button>
      </div>
    </div>
    <table v-if="shown.length">
      <thead><tr><th>ชื่อ</th><th class="num">ราคาต่อชิ้น</th><th class="num">7 วัน</th></tr></thead>
      <tbody>
        <tr v-for="r in shown" :key="r.id">
          <td><button class="link" title="เทียบซื้อขาย" @click="open(r.id)">{{ r.name }}</button><template v-if="r.base"><br /><span class="dim source">{{ r.base }}</span></template></td>
          <td class="num"><b>{{ r.price }}</b></td>
          <td class="num" :class="!r.change ? 'dim' : r.change > 0 ? 'good' : 'bad'">{{ r.change === null ? '–' : `${r.change > 0 ? '▲' : r.change < 0 ? '▼' : ''} ${Math.abs(r.change).toFixed(1)}%` }}</td>
        </tr>
      </tbody>
    </table>
    <p v-else class="dim">{{ query ? 'ไม่พบชื่อที่ค้นหา' : 'league นี้ยังไม่มีราคาในหมวดนี้' }}</p>
    <p v-if="!provider.isMock && !isUniqueType(type)" class="source dim">% 7 วัน เทียบกับสกุลที่ซื้อขายคู่กับชนิดนั้นมากที่สุด ไม่ใช่หน่วยที่เลือกด้านบน</p>
    <SourceNote v-if="!provider.isMock" :at="at" :stale="old" />
    </template>
    </template>
  </div>
</template>
