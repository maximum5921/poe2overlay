<script setup lang="ts">
import { computed, ref, shallowRef, watch } from 'vue'
import type { CalcSkill } from '../../../shared/calc'
import { changed, percent } from '../../../shared/gear'
import { runeOptions, supportOptions, type Gain, type Goal, type RuneSocket, type Supports } from '../../../shared/sockets'

const props = defineProps<{ code: string; skills: CalcSkill[] }>()
const FIRST = 5
const key = ref(props.skills[0]?.key ?? '')
const goal = ref<Goal>('dps')
const view = ref<'runes' | 'supports'>('runes')
const state = ref<'idle' | 'loading' | 'done' | 'failed'>('idle')
const runes = shallowRef<RuneSocket[] | null>(null)
const supports = shallowRef<Supports | null>(null)
const all = ref(false)

const sockets = computed(() => (runes.value ?? []).map((s) => ({ ...s, options: runeOptions(s, goal.value).slice(0, FIRST) })))
const found = computed(() => (supports.value ? supportOptions(supports.value, goal.value) : []))
const picks = computed(() => found.value.filter((p) => !p.restricted))
const restricted = computed(() => found.value.filter((p) => p.restricted))
const tone = (v: number) => (!changed(v) ? 'dim' : v < 0 ? 'bad' : 'good')
const both = (g: Gain) => `DPS ${percent(g.dps)} · EHP ${percent(g.ehp)}`

let run = 0
async function measure() {
  const id = ++run
  const what = view.value
  state.value = 'loading'
  const r = await (what === 'runes' ? window.overlay.runes(props.code, key.value) : window.overlay.supports(props.code, key.value)).catch(() => null)
  if (id !== run) return
  if (!r?.ok || !r.data) {
    state.value = 'failed'
    return
  }
  if (what === 'runes') runes.value = r.data as RuneSocket[]
  else supports.value = r.data as Supports
  state.value = 'done'
}
watch(key, () => {
  runes.value = supports.value = null
  if (state.value !== 'idle') void measure()
})
// คำนวณเฉพาะหน้าที่เปิดดู และไม่คำนวณซ้ำเมื่อสลับกลับ
watch(view, (v) => {
  if (state.value === 'idle') return
  if (v === 'runes' ? runes.value : supports.value) {
    run++
    state.value = 'done'
  } else void measure()
})
watch([key, goal, view], () => { all.value = false })
</script>

<template>
  <section class="stack sockets">
    <h2>รูนและ support gem</h2>
    <p class="dim source">ตัวที่ใส่อยู่ช่วยเท่าไร และเปลี่ยนเป็นตัวไหนแล้วดีขึ้น</p>
    <div class="whatif">
      <label class="pick"><span>วัดกับสกิล</span>
        <select v-model="key"><option v-for="s in skills" :key="s.key" :value="s.key">{{ s.label }}</option></select>
      </label>
      <label class="pick"><span>เน้น</span>
        <select v-model="goal"><option value="dps">ดาเมจ (DPS)</option><option value="ehp">ความทนทาน (EHP)</option></select>
      </label>
    </div>
    <div class="switch" role="group" aria-label="รายการที่แสดง">
      <button :aria-pressed="view === 'runes'" @click="view = 'runes'">รูน</button>
      <button :aria-pressed="view === 'supports'" @click="view = 'supports'">Support gem</button>
    </div>
    <button v-if="state === 'idle' || state === 'failed'" class="primary" @click="measure">คำนวณรูนและ support</button>
    <p v-if="state === 'loading'" class="dim" role="status">กำลังลองใส่ทีละตัว อาจใช้เวลาหลายวินาที…</p>
    <p v-else-if="state === 'failed'" class="alert" role="alert">คำนวณรูนและ support ไม่สำเร็จ</p>

    <template v-else-if="state === 'done' && view === 'runes'">
      <p v-if="!sockets.length" class="dim">ของที่ใส่อยู่ไม่มีช่องรูน</p>
      <div v-else class="gear nodes">
        <details v-for="(s, i) in sockets" :key="i">
          <summary>
            <span class="node-name"><b>{{ s.rune || 'ช่องว่าง' }}</b><span class="dim source">{{ s.slot }} · {{ s.item }}</span></span>
            <span class="socket-gain"><b v-if="s.gain" :class="tone(s.gain[goal])">{{ percent(s.gain[goal]) }}</b><b v-else class="dim">วัดไม่ได้</b><span v-if="s.options.length" class="dim source">เปลี่ยนได้ {{ percent(s.options[0][goal]) }}</span></span>
          </summary>
          <ul class="plain">
            <li v-for="(t, k) in s.stats" :key="k" class="dim">{{ t }}</li>
            <li v-if="s.bound" class="dim">รูนนี้ถอดหรือเปลี่ยนไม่ได้</li>
            <li v-else-if="!s.options.length" class="dim">ไม่มีรูนอื่นที่ดีกว่าสำหรับสกิลนี้</li>
            <li v-for="o in s.options" :key="o.name" class="option">
              <span class="mod-row"><b>{{ o.name }}</b><b :class="tone(o[goal])">{{ percent(o[goal]) }}</b></span>
              <span class="dim source">{{ [...o.stats, both(o), o.limited ? 'ใส่ได้จำกัดจำนวน' : ''].filter(Boolean).join(' · ') }}</span>
            </li>
          </ul>
        </details>
      </div>
      <p class="dim source">% ของตัวเลือกคิดเทียบกับรูนที่ใส่อยู่ แสดงเฉพาะ tier สูงสุดที่เลเวลนี้ใส่ได้ ใส่รูนทับแล้วรูนเดิมหาย และถ้ารูนเดิมให้สกิล สกิลนั้นจะหายด้วย</p>
    </template>

    <template v-else-if="state === 'done' && supports">
      <h3>ที่ใส่อยู่</h3>
      <p v-if="!supports.owned.length" class="dim">สกิลนี้ไม่มี support</p>
      <div v-else class="gear nodes owned">
        <details v-for="(o, i) in supports.owned" :key="i">
          <summary><b>{{ o.name }}</b><b v-if="o.needed && goal === 'dps'" class="good">ขาดไม่ได้</b><b v-else :class="tone(o[goal])">{{ percent(o[goal]) }}</b></summary>
          <ul class="plain"><li v-for="(t, k) in o.stats" :key="k">{{ t }}</li><li class="dim">{{ both(o) }}</li></ul>
        </details>
      </div>
      <h3>น่าลองเปลี่ยน</h3>
      <p v-if="!picks.length" class="dim">ไม่พบ support ที่ช่วยเพิ่มค่านี้</p>
      <div v-else class="gear nodes picks">
        <details v-for="p in all ? picks : picks.slice(0, 8)" :key="p.name">
          <summary>
            <span class="node-name"><b>{{ p.name }}</b><span class="dim source">{{ p.replaces ? `แทน ${p.replaces}` : 'ใส่เพิ่ม ถ้ายังมีช่อง' }}{{ p.lineage ? ' · Lineage' : '' }}</span></span>
            <b :class="tone(p[goal])">{{ percent(p[goal]) }}</b>
          </summary>
          <ul class="plain"><li v-for="(t, k) in p.stats" :key="k">{{ t }}</li><li class="dim">{{ both(p) }}</li></ul>
        </details>
      </div>
      <button v-if="picks.length > 8 && !all" class="ghost" @click="all = true">แสดงทั้งหมด ({{ picks.length }})</button>
      <details v-if="restricted.length" class="more">
        <summary>มีเงื่อนไขก่อนใช้สกิล DPS จริงต่ำกว่าที่แสดง ({{ restricted.length }})</summary>
        <ul class="plain"><li v-for="p in restricted" :key="p.name" class="option">
          <span class="mod-row"><b>{{ p.name }}</b><span class="dim">{{ percent(p[goal]) }}</span></span>
          <span class="dim source">{{ p.stats.join(' ') }}</span>
        </li></ul>
      </details>
      <p class="dim source">0% ไม่ได้แปลว่าไร้ประโยชน์ เช่น support ที่เพิ่มพื้นที่ หรือมีผลเฉพาะมอนเลือดน้อย ตัวเลขไม่รวมมานาที่ใช้เพิ่ม และเงื่อนไขเป็นไปตามที่ตั้งใน PoB</p>
    </template>
  </section>
</template>
