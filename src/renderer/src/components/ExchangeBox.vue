<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { compare, profit, type PairTable, type Quote } from '../../../shared/exchange'
import { percent } from '../../../shared/gear'
import { isUniqueType, type Category } from '../../../shared/ninja'
import { formatAmount, type PriceProvider, type Reference } from '../../../shared/prices'
import { errorText } from '../provider'
import FlipBox from './FlipBox.vue'
import SourceNote from './SourceNote.vue'

const props = defineProps<{ provider: PriceProvider; league: string; rates: Reference[]; items: Reference[]; type: Category }>()
const id = defineModel<string>({ required: true })
const table = ref<PairTable | null>(null)
const failed = ref('')
const loading = ref(false)
const buyAt = ref<number | ''>('')
const sellAt = ref<number | ''>('')
const buyUnit = ref('exalted')
const sellUnit = ref('exalted')
const amount = ref<number | ''>(isUniqueType(props.type) ? 1 : 10)

const sorted = computed(() => [...props.items].sort((a, b) => a.name.localeCompare(b.name)))
const units = computed(() => ['exalted', 'divine', 'chaos'].flatMap((u) => props.rates.find((r) => r.id === u && u !== id.value) ?? []))
const divine = computed(() => props.rates.find((r) => r.id === 'divine')?.exalted ?? Infinity)
/** Unique ไม่ได้แลกผ่าน Currency Exchange มีแต่ราคาเดียว แปลงเป็นแต่ละสกุลให้ดูได้ แต่บอกไม่ได้ว่าสกุลไหนคุ้มกว่า */
const unique = computed(() => (isUniqueType(props.type) ? props.items.find((r) => r.id === id.value) ?? null : null))
const FEW = 5
const result = computed(() => (table.value ? compare(table.value.pairs, props.rates) : null))
const short = (name: string) => name.replace(/ Orb$/, '')
/** น้อยกว่า 1 ต่อชิ้น อ่านง่ายกว่าเมื่อบอกเป็นจำนวนชิ้นต่อ 1 หน่วย */
const rate = (q: Quote) => (q.rate >= 1 ? `${formatAmount(q.rate)} ${short(q.name)}/ชิ้น` : `1 ${short(q.name)} = ${formatAmount(1 / q.rate)} ชิ้น`)
const price = (ex: number) => (Math.abs(ex) >= divine.value ? `${formatAmount(ex / divine.value)} Divine` : `${formatAmount(ex)} Exalted`)
const signed = (ex: number) => (ex < 0 ? `-${price(-ex)}` : `+${price(ex)}`)
const range = (q: Quote) => {
  if (q.low === null || q.high === null) return ''
  const [a, b] = q.rate >= 1 ? [q.low, q.high] : [1 / q.high, 1 / q.low]
  return `7 วัน ${formatAmount(a)}–${formatAmount(b)}${q.rate >= 1 ? '' : ' ชิ้น'}`
}

const value = (unit: string) => props.rates.find((r) => r.id === unit)?.exalted ?? 0
const deal = computed(() => profit(Number(amount.value), Number(buyAt.value) * value(buyUnit.value), Number(sellAt.value) * value(sellUnit.value)))

let ticket = 0
async function load() {
  const mine = ++ticket
  loading.value = true
  failed.value = ''
  table.value = null
  buyAt.value = sellAt.value = ''
  for (const u of [buyUnit, sellUnit]) if (!units.value.some((x) => x.id === u.value)) u.value = units.value[0]?.id ?? ''
  if (isUniqueType(props.type)) {
    loading.value = false
    return
  }
  try {
    const t = await props.provider.getPairs(id.value, props.league, props.type)
    if (mine === ticket) table.value = t
  } catch (e) {
    if (mine === ticket) failed.value = errorText(e)
  } finally {
    if (mine === ticket) loading.value = false
  }
}
watch([id, () => props.league], load, { immediate: true })
</script>

<template>
  <div class="stack exchange">
    <label class="field"><span>ของที่จะเทียบ</span>
      <select v-model="id"><option v-for="r in sorted" :key="r.id" :value="r.id">{{ r.base ? `${r.name} · ${r.base}` : r.name }}</option></select>
    </label>
    <p v-if="loading" class="dim" role="status">กำลังโหลดราคา…</p>
    <template v-else-if="failed">
      <p class="alert" role="alert">{{ failed }}</p>
      <button class="ghost" @click="load">ลองใหม่</button>
    </template>
    <template v-else-if="unique">
      <table>
        <thead><tr><th>จ่ายหรือรับเป็น</th><th class="num">ราคาต่อชิ้น</th></tr></thead>
        <tbody><tr v-for="u in units" :key="u.id"><td>{{ short(u.name) }}</td><td class="num"><b>{{ formatAmount(unique.exalted / u.exalted) }}</b></td></tr></tbody>
      </table>
      <p :class="unique.count !== null && unique.count < FEW ? 'bad' : 'dim'">{{ unique.count === null ? '' : `มีตั้งขาย ${unique.count.toLocaleString('en-US')} ชิ้น` }}{{ unique.count !== null && unique.count < FEW ? ' น้อยมาก ราคาอาจเพี้ยน' : '' }}</p>
      <p class="dim source">Unique ซื้อขายกับผู้เล่นโดยตรง จึงมีราคาเดียวที่แปลงเป็นแต่ละสกุล ยังไม่คิดค่า roll</p>
    </template>
    <p v-else-if="!result" class="dim">ไม่มีข้อมูลซื้อขายของชนิดนี้</p>
    <template v-else>
      <div v-if="result.quotes.length > 1" class="estimate route" aria-live="polite">
        <span class="dim">ซื้อทางถูกสุด แล้วขายทางแพงสุด ห่างกัน</span>
        <strong :class="result.thin || result.even ? 'dim' : ''">{{ price(result.gap) }}/ชิ้น ({{ percent(result.spread) }})</strong>
        <span v-if="result.even">แทบไม่ต่างกัน ใช้สกุลไหนแลกก็คุ้มเท่ากัน</span>
        <template v-else>
          <span>จะซื้อ: จ่ายด้วย <b class="good">{{ short(result.buy.name) }}</b> คุ้มสุด</span>
          <span>จะขาย: รับเป็น <b class="good">{{ short(result.sell.name) }}</b> คุ้มสุด</span>
        </template>
        <span v-if="!result.thin && result.quotes.some((q) => q.thin)" class="bad">ไม่นับคู่ที่ซื้อขายน้อย เพราะราคาเพี้ยนง่าย</span>
        <span v-if="result.thin && !result.even" class="bad">คู่นี้ซื้อขายน้อย ส่วนต่างนี้อาจทำไม่ได้จริง</span>
        <span v-else class="dim">เป็นราคาเฉลี่ย ถ้าค่าเงินกำลังขึ้นลงเร็วจะคลาดเคลื่อน เช็กราคาในเกมก่อนแลก</span>
      </div>
      <p v-else class="dim">มีซื้อขายคู่เดียว จึงเทียบข้ามสกุลไม่ได้</p>
      <table>
        <thead><tr><th>จ่ายหรือรับเป็น</th><th class="num">เทียบเป็น Exalted</th><th class="num">ต่างจากทางซื้อ</th></tr></thead>
        <tbody>
          <tr v-for="q in result.quotes" :key="q.id">
            <td>{{ rate(q) }}<br /><span class="dim source">{{ range(q) }}</span><br v-if="range(q)" /><span class="source" :class="q.thin ? 'bad' : 'dim'">ซื้อขาย {{ price(q.volume) }}{{ q.thin ? ' (น้อย)' : '' }}</span></td>
            <td class="num"><b>{{ formatAmount(q.exalted) }}</b></td>
            <td class="num">{{ q === result.buy ? 'ทางซื้อ' : percent(q.exalted / result.buy.exalted - 1) }}</td>
          </tr>
        </tbody>
      </table>
    </template>

    <FlipBox v-if="!unique" :key="id" :units="units" :price="price" />
    <template v-else>
    <h2>คิดกำไรจากราคาในเกม</h2>
    <div class="deal">
      <label for="deal-buy">ซื้อชิ้นละ</label>
      <input id="deal-buy" v-model.number="buyAt" type="number" min="0" step="any" />
      <select v-model="buyUnit" aria-label="สกุลที่ซื้อ"><option v-for="u in units" :key="u.id" :value="u.id">{{ short(u.name) }}</option></select>
      <label for="deal-sell">ขายชิ้นละ</label>
      <input id="deal-sell" v-model.number="sellAt" type="number" min="0" step="any" />
      <select v-model="sellUnit" aria-label="สกุลที่ขาย"><option v-for="u in units" :key="u.id" :value="u.id">{{ short(u.name) }}</option></select>
      <label for="deal-amount">จำนวน</label>
      <input id="deal-amount" v-model.number="amount" type="number" min="1" step="1" />
      <span class="dim">ชิ้น</span>
    </div>
    <div v-if="deal" class="estimate" aria-live="polite">
      <span class="dim">{{ deal.gain < 0 ? 'ขาดทุน' : 'กำไร' }}</span>
      <strong :class="deal.gain < 0 ? 'bad' : deal.gain > 0 ? 'good' : ''">{{ signed(deal.gain) }} ({{ percent(deal.percent) }})</strong>
      <span>ระยะห่างซื้อ–ขาย {{ price(Math.abs(deal.gain) / Number(amount)) }}/ชิ้น</span>
      <span class="dim">จ่าย {{ price(deal.cost) }} · ได้ {{ price(deal.income) }}</span>
    </div>
    <p class="dim source">ใส่ราคาที่ผู้เล่นตั้งซื้อขาย ถ้าซื้อกับขายคนละสกุล จะแปลงด้วยราคาเฉลี่ยในหน้าราคา</p>
    </template>
    <SourceNote v-if="table && !provider.isMock" :at="table.at" :stale="table.stale" />
  </div>
</template>
