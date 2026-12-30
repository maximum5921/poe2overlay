<script setup lang="ts">
import { ref, shallowRef } from 'vue'
import { damagingSkills, type CalcSkill } from '../../../shared/calc'
import { percent, type Swap } from '../../../shared/gear'

const props = defineProps<{ text: string }>()
const code = localStorage.getItem('pob')
const skills = shallowRef<CalcSkill[]>([])
const key = ref('')
const swaps = shallowRef<Swap[]>([])
const state = ref<'idle' | 'loading' | 'done'>('idle')
const error = ref('')

let run = 0
async function compare() {
  if (!code) return
  const id = ++run
  state.value = 'loading'
  error.value = ''
  try {
    if (!skills.value.length) {
      const s = await window.overlay.skills(code)
      if (id !== run) return
      skills.value = s.ok ? damagingSkills(s.data) : []
      key.value = skills.value[0]?.key ?? ''
      if (!key.value) throw new Error('no skill')
    }
    const r = await window.overlay.compare(code, key.value, props.text)
    if (id !== run) return
    if (!r.ok || !r.data) throw new Error('failed')
    swaps.value = r.data
    state.value = 'done'
  } catch {
    if (id !== run) return
    error.value = 'เทียบกับตัวละครไม่สำเร็จ'
    state.value = 'idle'
  }
}
const tone = (v: number) => (v < -0.0005 ? 'bad' : v > 0.0005 ? 'good' : 'dim')
</script>

<template>
  <div v-if="code" class="compare stack">
    <button v-if="state === 'idle'" class="ghost" @click="compare">เทียบกับของที่ใส่อยู่</button>
    <p v-if="error" class="alert" role="alert">{{ error }}</p>
    <label v-if="skills.length" class="pick"><span>เทียบด้วยสกิล</span>
      <select v-model="key" @change="compare"><option v-for="s in skills" :key="s.key" :value="s.key">{{ s.label }}</option></select>
    </label>
    <p v-if="state === 'loading'" class="dim" role="status">กำลังลองใส่ให้ตัวละคร…</p>
    <template v-if="state === 'done'">
      <p v-if="!swaps.length" class="dim">ตัวละครนี้ใส่ไอเทมนี้ไม่ได้ หรือสกิลนี้ไม่ใช้ช่องนั้น</p>
      <div v-for="s in swaps" :key="s.slot" class="swap">
        <div class="swap-head">
          <span><b>{{ s.slot }}</b> <span class="dim">{{ s.replaces ? `แทน ${s.replaces}` : 'ช่องว่าง' }}</span></span>
          <b v-if="s.dps === null || s.ehp === null" class="bad">ใช้สกิลไม่ได้</b>
          <span v-else><b :class="tone(s.dps)">DPS {{ percent(s.dps) }}</b> · <b :class="tone(s.ehp)">EHP {{ percent(s.ehp) }}</b></span>
        </div>
        <p v-if="s.stats.length" class="source"><template v-for="(x, i) in s.stats" :key="i"><template v-if="i"> · </template><span :class="x.good ? 'good' : 'bad'">{{ x.label }}</span></template></p>
        <p v-for="x in s.short" :key="x.name" class="bad source">{{ x.name }} ไม่พอ: ต้องใช้ {{ x.need }} มี {{ x.have }}</p>
      </div>
      <p v-if="swaps.length" class="dim source">คิดตามไอเทมที่เห็น ถ้ายังไม่ใส่รูนหรือ anoint ของเดิมจะได้เปรียบ</p>
    </template>
  </div>
</template>
