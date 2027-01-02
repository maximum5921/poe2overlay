<script setup lang="ts">
import { computed, reactive, ref } from 'vue'
import { parseRatio, routes, type Market, type Route } from '../../../shared/exchange'
import { percent } from '../../../shared/gear'
import { formatAmount, type Reference } from '../../../shared/prices'

/** units: สกุลที่ใช้ซื้อขายของชิ้นนี้ได้ */
const props = defineProps<{ units: Reference[]; price: (exalted: number) => string }>()
const typed = reactive<Record<string, { ask: string; bid: string; value: string }>>(
  Object.fromEntries(['exalted', 'divine', 'chaos'].map((id) => [id, { ask: '', bid: '', value: '' }])))
const amount = ref<number | ''>(1)
const mode = ref<'wait' | 'now'>('wait')
const SHOWN = 5

const short = (name: string) => name.replace(/ Orb$/, '')
const count = computed(() => (Number(amount.value) > 0 ? Number(amount.value) : 1))
const markets = computed(() => props.units.map((u): Market => ({
  id: u.id, name: short(u.name),
  exalted: u.id === 'exalted' ? 1 : parseRatio(typed[u.id].value, 'currency') ?? u.exalted,
  ask: parseRatio(typed[u.id].ask, 'item'), bid: parseRatio(typed[u.id].bid, 'currency')
})))
const invalid = computed(() => props.units.some((u) => {
  const t = typed[u.id]
  return [parseRatio(t.ask, 'item'), parseRatio(t.bid, 'currency'), parseRatio(t.value, 'currency')].some((n, i) => n === null && [t.ask, t.bid, t.value][i].trim() !== '')
}))
/** ปกติราคาซื้อทันทีต้องไม่ต่ำกว่าราคาขายทันที */
const swapped = computed(() => markets.value.filter((m) => m.ask !== null && m.bid !== null && m.ask < m.bid))
const list = computed(() => routes(markets.value, mode.value))
const best = computed<Route | undefined>(() => list.value[0])
const other = computed(() => routes(markets.value, mode.value === 'wait' ? 'now' : 'wait')[0])
const signed = (ex: number) => `${ex < 0 ? '-' : '+'}${props.price(Math.abs(ex))}`
const tone = (n: number) => (n > 0 ? 'good' : n < 0 ? 'bad' : '')
</script>

<template>
  <h2>หาทางที่ได้กำไรสุด</h2>
  <p class="dim source">พิมพ์ "อัตราตลาด" ตามที่เห็นในเกม เช่น 1:370 หรือใส่ราคาต่อชิ้นเลยก็ได้ เว้นสกุลที่ไม่ใช้ได้</p>
  <div class="flip">
    <span></span>
    <span class="dim">ต้องการของ<br />(ซื้อ)</span>
    <span class="dim">ต้องการเงิน<br />(ขาย)</span>
    <span class="dim">1 หน่วย<br />= กี่ Exalted</span>
    <template v-for="u in units" :key="u.id">
      <b>{{ short(u.name) }}</b>
      <input :id="`flip-ask-${u.id}`" v-model="typed[u.id].ask" type="text" maxlength="24" :placeholder="u.id === 'exalted' ? '1:370' : ''" :aria-label="`อัตราซื้อด้วย ${short(u.name)}`" />
      <input :id="`flip-bid-${u.id}`" v-model="typed[u.id].bid" type="text" maxlength="24" :placeholder="u.id === 'exalted' ? '300:1' : ''" :aria-label="`อัตราขายเป็น ${short(u.name)}`" />
      <span v-if="u.id === 'exalted'" class="num">1</span>
      <input v-else :id="`flip-value-${u.id}`" v-model="typed[u.id].value" type="text" maxlength="24" :placeholder="formatAmount(u.exalted)" :aria-label="`1 ${short(u.name)} เท่ากับกี่ Exalted`" />
    </template>
    <label for="flip-amount">จำนวน</label>
    <input id="flip-amount" v-model.number="amount" type="number" min="1" step="1" />
    <span class="dim">ชิ้น</span>
  </div>
  <div class="switch" role="group" aria-label="วิธีแลก">
    <button :aria-pressed="mode === 'wait'" @click="mode = 'wait'">ตั้งออเดอร์รอ</button>
    <button :aria-pressed="mode === 'now'" @click="mode = 'now'">แลกทันที</button>
  </div>
  <p v-if="invalid" class="bad">มีช่องที่อ่านไม่ได้ ใส่เป็นตัวเลข หรืออัตราแบบ 1:370</p>
  <p v-if="swapped.length" class="bad">{{ swapped.map((m) => m.name).join(', ') }}: ราคาซื้อต่ำกว่าราคาขาย อาจกรอกสลับช่อง</p>
  <template v-if="best">
    <div class="estimate" aria-live="polite">
      <span class="dim">{{ best.gain > 0 ? 'ทางที่ได้กำไรสุด' : 'ไม่มีทางที่ได้กำไร ทางที่เสียน้อยสุด' }}</span>
      <strong :class="tone(best.gain)">{{ signed(best.gain) }}/ชิ้น ({{ percent(best.percent) }})</strong>
      <span>ซื้อด้วย <b>{{ best.buy.name }}</b> ชิ้นละ {{ formatAmount(best.pay) }} แล้วขายเป็น <b>{{ best.sell.name }}</b> ชิ้นละ {{ formatAmount(best.get) }}</span>
      <span v-if="count > 1">{{ count.toLocaleString('en-US') }} ชิ้น: จ่าย {{ price(best.cost * count) }} ได้ {{ price(best.income * count) }} รวม {{ signed(best.gain * count) }}</span>
      <span v-if="mode === 'wait'" class="dim">ต้องตั้งราคานี้เองแล้วรอคนมาแลก อาจไม่มีคนรับหรือราคาเปลี่ยนก่อน<template v-if="other"> · ถ้าแลกทันทีทั้งสองขา ดีสุดคือ <b :class="tone(other.gain)">{{ signed(other.gain) }}/ชิ้น</b></template></span>
      <span v-else class="dim">ซื้อและขายที่อัตราตลาดตอนนี้ทั้งสองขา</span>
    </div>
    <table v-if="list.length > 1">
      <thead><tr><th>ซื้อด้วย → ขายเป็น</th><th class="num">กำไร/ชิ้น</th><th class="num">%</th></tr></thead>
      <tbody><tr v-for="r in list.slice(0, SHOWN)" :key="r.buy.id + r.sell.id"><td>{{ r.buy.name }} → {{ r.sell.name }}</td><td class="num" :class="tone(r.gain)">{{ signed(r.gain) }}</td><td class="num">{{ percent(r.percent) }}</td></tr></tbody>
    </table>
  </template>
  <p v-else class="dim">ใส่อัตราซื้ออย่างน้อย 1 ช่อง และอัตราขายอย่างน้อย 1 ช่อง</p>
  <p class="dim source">ยังไม่หักค่า gold ซึ่งแต่ละสกุลไม่เท่ากัน ดูได้เหนือปุ่มตั้งออเดอร์ในเกม · ค่า Divine/Chaos ที่เว้นไว้ใช้ราคาเฉลี่ย ใส่อัตราในเกมเองจะแม่นกว่า</p>
</template>
