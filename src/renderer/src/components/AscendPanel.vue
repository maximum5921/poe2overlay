<script setup lang="ts">
import { computed, ref, shallowRef, watch } from 'vue'
import { ascOptions, colourSet, jewelMods, newSockets, ownedJewels, type Ascendancy, type Jewels } from '../../../shared/ascend'
import type { CalcSkill } from '../../../shared/calc'
import { changed, percent } from '../../../shared/gear'
import type { Gain, Goal } from '../../../shared/sockets'
import { pathText } from '../../../shared/tree'

const props = defineProps<{ code: string; skills: CalcSkill[] }>()
const key = ref(props.skills[0]?.key ?? '')
const goal = ref<Goal>('dps')
const view = ref<'ascendancy' | 'jewels'>('ascendancy')
const state = ref<'idle' | 'loading' | 'done' | 'failed'>('idle')
const asc = shallowRef<Ascendancy | null>(null)
const jewels = shallowRef<Jewels | null>(null)
const all = ref(false)

const options = computed(() => (asc.value ? ascOptions(asc.value, goal.value) : null))
const notables = computed(() => (asc.value?.owned ?? []).filter((n) => !n.small).sort((a, b) => b[goal.value] - a[goal.value]))
const mods = computed(() => (jewels.value ? jewelMods(jewels.value, goal.value) : []))
const mine = computed(() => (jewels.value ? ownedJewels(jewels.value, goal.value) : []))
const sockets = computed(() => (jewels.value ? newSockets(jewels.value, goal.value).slice(0, 5) : []))
const tone = (v: number) => (!changed(v) ? 'dim' : v < 0 ? 'bad' : 'good')
const both = (g: Gain) => `DPS ${percent(g.dps)} · EHP ${percent(g.ehp)}`

let run = 0
async function measure() {
  const id = ++run
  const what = view.value
  state.value = 'loading'
  const r = await (what === 'ascendancy' ? window.overlay.ascendancy(props.code, key.value) : window.overlay.jewels(props.code, key.value)).catch(() => null)
  if (id !== run) return
  if (!r?.ok || !r.data) {
    state.value = 'failed'
    return
  }
  if (what === 'ascendancy') asc.value = r.data as Ascendancy
  else jewels.value = r.data as Jewels
  state.value = 'done'
}
watch(key, () => {
  asc.value = jewels.value = null
  if (state.value !== 'idle') void measure()
})
watch(view, (v) => {
  if (state.value === 'idle') return
  if (v === 'ascendancy' ? asc.value : jewels.value) {
    run++
    state.value = 'done'
  } else void measure()
})
watch([key, goal, view], () => { all.value = false })
</script>

<template>
  <section class="stack sockets ascend">
    <h2>Ascendancy และ jewel</h2>
    <p class="dim source">จุดและ jewel ที่มีช่วยเท่าไร และควรย้ายหรือหาอะไรต่อ</p>
    <div class="whatif">
      <label class="pick"><span>วัดกับสกิล</span>
        <select v-model="key"><option v-for="s in skills" :key="s.key" :value="s.key">{{ s.label }}</option></select>
      </label>
      <label class="pick"><span>เน้น</span>
        <select v-model="goal"><option value="dps">ดาเมจ (DPS)</option><option value="ehp">ความทนทาน (EHP)</option></select>
      </label>
    </div>
    <div class="switch" role="group" aria-label="รายการที่แสดง">
      <button :aria-pressed="view === 'ascendancy'" @click="view = 'ascendancy'">Ascendancy</button>
      <button :aria-pressed="view === 'jewels'" @click="view = 'jewels'">Jewel</button>
    </div>
    <button v-if="state === 'idle' || state === 'failed'" class="primary" @click="measure">คำนวณ ascendancy และ jewel</button>
    <p v-if="state === 'loading'" class="dim" role="status">กำลังลองทีละแบบ…</p>
    <p v-else-if="state === 'failed'" class="alert" role="alert">คำนวณ ascendancy และ jewel ไม่สำเร็จ</p>

    <template v-else-if="state === 'done' && view === 'ascendancy' && asc && options">
      <h3>{{ asc.name || 'Ascendancy' }} ที่มีอยู่ ({{ asc.used }}/{{ asc.max }} แต้ม)</h3>
      <p v-if="!notables.length" class="dim">ยังไม่ได้อัพ ascendancy</p>
      <div v-else class="gear nodes asc-owned">
        <details v-for="n in notables" :key="n.name">
          <summary>
            <span class="node-name"><b>{{ n.name }}</b><span v-if="n.unread.length && changed(n[goal])" class="dim source">วัดได้บางส่วน</span></span>
            <b v-if="n.needed && goal === 'dps'" class="good">ขาดไม่ได้</b>
            <b v-else-if="n.unread.length && !changed(n[goal])" class="dim">วัดไม่ได้</b>
            <b v-else :class="tone(n[goal])">{{ percent(n[goal]) }}</b>
          </summary>
          <ul class="plain">
            <li v-for="(s, i) in n.stats" :key="i">{{ s }}</li>
            <li class="dim">{{ both(n) }}{{ n.unread.length ? ' ไม่รวมส่วนที่ PoB ยังไม่รองรับ' : '' }}</li>
          </ul>
        </details>
      </div>
      <h3>ถ้าย้ายแต้ม</h3>
      <div v-if="options.good.length" class="gear nodes">
        <details v-for="o in options.good" :key="o.name">
          <summary>
            <span class="node-name"><b>{{ o.name }}</b><span class="dim source">ใช้ {{ o.points }} แต้ม{{ o.best.replaces ? ` · แทน ${o.best.replaces}` : '' }}{{ o.unread.length ? ' · วัดได้บางส่วน' : '' }}</span></span>
            <b :class="tone(o.best[goal])">{{ percent(o.best[goal]) }}</b>
          </summary>
          <ul class="plain"><li v-for="(s, i) in o.stats" :key="i">{{ s }}</li><li v-if="o.path.length" class="dim">ทางไป: {{ pathText(o.path) }}</li><li class="dim">{{ both(o.best) }}</li></ul>
        </details>
      </div>
      <p v-else class="dim">ไม่พบจุดอื่นที่วัดแล้วช่วยเพิ่มค่านี้</p>
      <details v-if="options.unknown.length" class="more" :open="!options.good.length">
        <summary>วัดไม่ได้ ต้องอ่านเอง ({{ options.unknown.length }})</summary>
        <ul class="plain"><li v-for="o in options.unknown" :key="o.name" class="option"><b>{{ o.name }}</b><span class="dim source">{{ o.stats.join(' · ') }}</span></li></ul>
      </details>
      <details v-if="options.none.length" class="more">
        <summary>ไม่ช่วยค่านี้ ({{ options.none.length }})</summary>
        <ul class="plain"><li v-for="o in options.none" :key="o.name" class="option"><b>{{ o.name }}</b><span class="dim source">{{ o.stats.join(' · ') }}</span></li></ul>
      </details>
      <p class="dim source">"วัดไม่ได้" คือ PoB ยังไม่รองรับข้อความนั้น ไม่ได้แปลว่าไม่มีผล ลองเฉพาะจุดใน {{ asc.name || 'ascendancy' }} ไม่ได้เทียบ ascendancy อื่น</p>
    </template>

    <template v-else-if="state === 'done' && view === 'jewels' && jewels">
      <h3>mod ที่ควรหา</h3>
      <p v-if="!mods.length" class="dim">ไม่พบ mod ที่ช่วยเพิ่มค่านี้</p>
      <ul v-else class="plain jewel-mods">
        <li v-for="(m, i) in all ? mods : mods.slice(0, 8)" :key="i" class="option">
          <span class="mod-row"><span>{{ m.text.join(' · ') }}</span><b class="good">{{ percent(m[goal]) }}</b></span>
          <span class="dim source">{{ m.type }} · {{ m.jewels.join(', ') }}</span>
        </li>
      </ul>
      <button v-if="mods.length > 8 && !all" class="ghost" @click="all = true">แสดงทั้งหมด ({{ mods.length }})</button>

      <h3>jewel ที่ใส่อยู่</h3>
      <p v-if="!mine.length" class="dim">ยังไม่มีช่อง jewel</p>
      <p v-if="colourSet(jewels)" class="alert">jewel ของคุณบางเม็ดทำงานเมื่อมีสีอื่นใส่อยู่ด้วย และ PoB วัดผลส่วนนี้ไม่ได้ ถ้าเปลี่ยนให้คงสีเดิมไว้ให้ครบ</p>
      <div v-if="mine.length" class="gear nodes jewel-owned">
        <details v-for="(s, i) in mine" :key="i">
          <summary>
            <span class="node-name"><b>{{ s.name || 'ช่องว่าง' }}</b><span class="dim source">{{ [s.base, s.unread.length ? 'วัดได้บางส่วน' : ''].filter(Boolean).join(' · ') }}</span></span>
            <span class="socket-gain"><b v-if="s.needed && goal === 'dps'" class="good">ขาดไม่ได้</b><b v-else-if="s.gain" :class="tone(s.gain[goal])">{{ percent(s.gain[goal]) }}</b><span v-if="s.idea" class="dim source">เปลี่ยนได้ถึง {{ percent(s.idea[goal]) }}</span></span>
          </summary>
          <ul class="plain">
            <li v-for="(g, k) in s.grants" :key="`g${k}`" class="dim">ให้ {{ g }}</li>
            <li v-for="(u, k) in s.unread" :key="k" class="dim">PoB วัดไม่ได้: {{ u }}</li>
            <template v-if="s.idea"><li><b>เปลี่ยนเป็น {{ s.idea.base }}</b></li><li v-for="t in s.idea.stats" :key="t">{{ t }}</li><li class="dim">{{ both(s.idea) }}</li></template>
            <li v-else class="dim">ไม่มีเม็ดธรรมดาที่ดีกว่าสำหรับค่านี้</li>
          </ul>
        </details>
      </div>

      <template v-if="sockets.length">
        <h3>ช่องที่น่าไปเพิ่ม</h3>
        <div class="gear nodes">
          <details v-for="(s, i) in sockets" :key="i">
            <summary>
              <span class="node-name"><b>ใช้ {{ s.points }} จุด + {{ s.idea!.base }}</b><span class="dim source">{{ percent(s.idea![goal] / s.points) }}/จุด</span></span>
              <b class="good">{{ percent(s.idea![goal]) }}</b>
            </summary>
            <ul class="plain"><li v-if="s.path.length" class="dim">ทางไป: {{ pathText(s.path) }}</li><li v-for="t in s.idea!.stats" :key="t">{{ t }}</li><li class="dim">{{ both(s.idea!) }}</li></ul>
          </details>
        </div>
      </template>
      <p class="dim source">"เปลี่ยนได้" คิดจากเม็ดที่มี mod ดีที่สุดครบทั้ง prefix และ suffix อย่างละไม่เกิน 2 ตัว ค่ากลางของช่วง roll ซึ่งหายาก ไม่รวม Time-Lost และ unique มีเม็ดจริงแล้วให้ชี้ในเกมแล้วกดปุ่มเช็กราคาเพื่อเทียบ</p>
    </template>
  </section>
</template>
