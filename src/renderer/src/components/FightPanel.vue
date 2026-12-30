<script setup lang="ts">
import { computed, onUnmounted, ref, watch } from 'vue'
import { formatDps } from '../../../shared/damage'
import { killTimes, lifeAt, MAX_LEVEL, MAX_TIME, monsterLife, MONSTERS, type Fight, type Source } from '../../../shared/fight'

const props = defineProps<{ single: Source | null; combo: Source | null; note: string }>()
const useCombo = ref(false)
const source = computed(() => (useCombo.value || !props.single ? props.combo : props.single) ?? props.single)
const isCombo = computed(() => source.value !== null && source.value === props.combo)
const monster = ref<string>('normal')
const level = ref<number | ''>(82)
const extra = ref<number | ''>(0)
const custom = ref<number | ''>(100000)

const life = computed(() => {
  const m = MONSTERS.find((x) => x.id === monster.value)
  return m ? monsterLife(Number(level.value), m.life, Number(extra.value)) : Math.max(1, Math.floor(Number(custom.value)) || 1)
})
const dps = computed(() => source.value?.dps ?? 0)
const times = computed(() => (source.value ? killTimes(source.value, life.value) : null))

/** เล่นนานสุดบนจอ ถ้านานกว่านี้จะเร่งความเร็ว */
const PLAY = 15
const fight = ref<Fight | null>(null)
const clock = ref(0)
const running = ref(false)
let frame = 0
const end = computed(() => fight.value?.killedAt ?? MAX_TIME)
const rate = computed(() => Math.max(1, Math.ceil(end.value / PLAY)))
const left = computed(() => (fight.value ? lifeAt(fight.value, source.value?.dot ?? 0, life.value, clock.value) : life.value))
const done = computed(() => fight.value?.events.filter((e) => e.kind !== 'dot' && e.time <= clock.value) ?? [])
const recent = computed(() => done.value.slice(-5).reverse())
const count = (kind: string) => done.value.filter((e) => e.kind === kind).length
const LABEL: Record<string, string> = { hit: 'โดน', crit: 'คริต', miss: 'พลาด', buff: 'บัฟ', cast: 'ร่าย' }

function stop() {
  cancelAnimationFrame(frame)
  running.value = false
}
function clear() {
  stop()
  fight.value = null
  clock.value = 0
}
function start() {
  clear()
  if (!source.value) return
  fight.value = source.value.simulate(life.value, Math.random)
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
    clock.value = end.value
    return
  }
  running.value = true
  const began = performance.now()
  const step = (now: number) => {
    clock.value = Math.min(end.value, Math.max(0, (now - began) / 1000) * rate.value)
    if (clock.value >= end.value) running.value = false
    else frame = requestAnimationFrame(step)
  }
  frame = requestAnimationFrame(step)
}
const seconds = (n: number) => (n === Infinity ? `เกิน ${MAX_TIME / 60} นาที` : n < 10 ? n.toFixed(2) : n.toFixed(1))

watch([life, source], clear)
onUnmounted(stop)
</script>

<template>
  <section class="stack fight">
    <h2>ทดสอบตีมอน</h2>
    <div class="whatif">
      <label v-if="single && combo" class="pick"><span>ตีด้วย</span>
        <select v-model="useCombo"><option :value="false">สกิลเดียว</option><option :value="true">คอมโบ</option></select>
      </label>
      <label class="pick"><span>มอน</span>
        <select v-model="monster">
          <option v-for="m in MONSTERS" :key="m.id" :value="m.id">{{ m.name }}</option>
          <option value="custom">กำหนดเลือดเอง</option>
        </select>
      </label>
      <template v-if="monster !== 'custom'">
        <label><span>เลเวลมอน</span><input v-model.number="level" type="number" min="1" :max="MAX_LEVEL" /></label>
        <label><span>เลือดเพิ่มจาก mod แมพ/บัฟ %</span><input v-model.number="extra" type="number" step="any" /></label>
      </template>
      <label v-else><span>เลือดมอน</span><input v-model.number="custom" type="number" min="1" /></label>
    </div>

    <div class="target">
      <div class="target-top"><span>เลือด <b>{{ formatDps(left) }}</b> <span class="dim">/ {{ formatDps(life) }}</span></span><span v-if="fight" class="dim">{{ clock.toFixed(2) }} วิ<template v-if="rate > 1"> (เร่ง ×{{ rate }})</template></span></div>
      <div class="hp" role="progressbar" aria-label="เลือดมอน" aria-valuemin="0" aria-valuemax="100" :aria-valuenow="Math.round((left / life) * 100)"><i :style="{ transform: `scaleX(${left / life})` }" /></div>
    </div>

    <button :class="running ? 'ghost' : 'primary'" :disabled="!(dps > 0)" @click="running ? stop() : start()">{{ running ? 'หยุด' : fight ? 'ตีอีกครั้ง' : 'เริ่มตี' }}</button>

    <template v-if="fight">
      <p v-if="!running && clock >= end" class="outcome" role="status">
        <b :class="fight.killedAt === null ? 'bad' : 'good'">{{ fight.killedAt === null ? `ไม่ตายใน ${MAX_TIME / 60} นาที` : `ตายใน ${seconds(fight.killedAt)} วินาที` }}</b>
      </p>
      <p v-if="fight.events.length" class="dim source">ตี {{ done.length - count('buff') - count('cast') }} ครั้ง · คริต {{ count('crit') }} · พลาด {{ count('miss') }}</p>
      <ol v-if="recent.length" class="hits" aria-label="การตีล่าสุด">
        <li v-for="(e, i) in recent" :key="done.length - i" :class="e.kind"><span>{{ e.name ? `${e.name} · ` : '' }}{{ LABEL[e.kind] }}</span><b>{{ e.damage === 0 ? '–' : formatDps(e.damage) }}</b></li>
      </ol>
    </template>

    <p v-if="times" class="source">ปกติใช้ <b>{{ seconds(times.typical) }}</b> วินาที <span class="dim">(ดวงดี {{ seconds(times.fast) }} · ดวงไม่ดี {{ seconds(times.slow) }})</span></p>
    <p v-else class="dim source">{{ dps > 0 ? `ดาเมจนี้ใช้เวลาฆ่านานเกิน ${(MAX_TIME * 0.8) / 60} นาที` : 'ไม่มีข้อมูลดาเมจให้ทดสอบ' }}</p>
    <p class="dim source">{{ isCombo ? 'ตีวนตามคอมโบด้านบน ค่าต้านทานและเกราะของมอนเป็นไปตามที่ตั้งใน PoB' : note }}</p>
  </section>
</template>
