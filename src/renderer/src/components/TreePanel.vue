<script setup lang="ts">
import { computed, ref, shallowRef, watch } from 'vue'
import type { CalcSkill } from '../../../shared/calc'
import { contributions, idle, pathText, suggestions, type Goal, type TreeNode, type TreeResult } from '../../../shared/tree'

const props = defineProps<{ code: string; skills: CalcSkill[] }>()
const FIRST = 10
const key = ref(props.skills[0]?.key ?? '')
const goal = ref<Goal>('dps')
const view = ref<'next' | 'owned'>('next')
const all = ref(false)
const state = ref<'idle' | 'loading' | 'done' | 'failed'>('idle')
const tree = shallowRef<TreeResult | null>(null)

const rows = computed(() => (!tree.value ? [] : view.value === 'next' ? suggestions(tree.value, goal.value) : contributions(tree.value, goal.value)))
const shown = computed(() => (all.value ? rows.value : rows.value.slice(0, FIRST)))
const unused = computed(() => (tree.value && view.value === 'owned' ? idle(tree.value) : []))
const percent = (v: number) => `${v > 0 ? '+' : ''}${(v * 100).toFixed(1)}%`
const tag = (n: TreeNode) => [n.keystone ? 'Keystone' : '', n.ascendancy, n.set ? `ชุดอาวุธ ${n.set}` : '', n.partial ? 'PoB วัดได้ไม่ครบ' : ''].filter(Boolean).join(' · ')

let run = 0
async function measure() {
  const id = ++run
  state.value = 'loading'
  const r = await window.overlay.tree(props.code, key.value).catch(() => null)
  if (id !== run) return
  tree.value = r?.ok ? r.data : null
  state.value = tree.value ? 'done' : 'failed'
}
watch(key, () => { if (state.value !== 'idle') void measure() })
watch([key, goal, view], () => { all.value = false })
</script>

<template>
  <section class="stack tree">
    <h2>Passive tree</h2>
    <p class="dim source">ดาเมจทุกตัวด้านบนรวม tree แล้ว ส่วนนี้วัดว่าแต่ละจุดช่วยเท่าไร และควรอัพจุดไหนต่อ</p>
    <div class="whatif">
      <label class="pick"><span>วัดกับสกิล</span>
        <select v-model="key"><option v-for="s in skills" :key="s.key" :value="s.key">{{ s.label }}</option></select>
      </label>
      <label class="pick"><span>เน้น</span>
        <select v-model="goal"><option value="dps">ดาเมจ (DPS)</option><option value="ehp">ความทนทาน (EHP)</option></select>
      </label>
    </div>
    <button v-if="state === 'idle' || state === 'failed'" class="primary" @click="measure">คำนวณ passive tree</button>
    <p v-if="state === 'loading'" class="dim" role="status">กำลังลองเพิ่มและถอนทีละจุด…</p>
    <p v-else-if="state === 'failed'" class="alert" role="alert">คำนวณ passive tree ไม่สำเร็จ</p>
    <template v-else-if="tree">
      <div class="switch" role="group" aria-label="รายการที่แสดง">
        <button :aria-pressed="view === 'next'" @click="view = 'next'">น่าอัพต่อ</button>
        <button :aria-pressed="view === 'owned'" @click="view = 'owned'">ที่มีอยู่ ({{ tree.used }} จุด)</button>
      </div>
      <p v-if="!rows.length" class="dim">{{ view === 'next' ? 'ไม่พบ notable ในระยะ 8 จุดที่ช่วยเพิ่ม' : 'ไม่มี notable ที่เพิ่มค่านี้' }}</p>
      <div v-else class="gear nodes">
        <details v-for="(n, i) in shown" :key="i">
          <summary>
            <span class="node-name"><b>{{ n.name }}</b><span class="dim source">{{ [view === 'next' ? `ใช้ ${n.points} จุด · ${percent(n[goal] / n.points)}/จุด` : '', tag(n)].filter(Boolean).join(' · ') }}</span></span>
            <b :class="n[goal] > 0 ? 'good' : 'bad'">{{ percent(n[goal]) }}</b>
          </summary>
          <ul class="plain">
            <li v-for="(s, k) in n.stats" :key="k">{{ s }}</li>
            <li v-if="n.path.length" class="dim">ทางไป: {{ pathText(n.path) }}</li>
            <li class="dim">DPS {{ percent(n.dps) }} · EHP {{ percent(n.ehp) }}</li>
          </ul>
        </details>
      </div>
      <button v-if="rows.length > FIRST && !all" class="ghost" @click="all = true">แสดงทั้งหมด ({{ rows.length }})</button>
      <details v-if="unused.length" class="more">
        <summary>ไม่เพิ่ม DPS หรือ EHP ให้สกิลนี้ ({{ unused.length }})</summary>
        <ul class="plain"><li v-for="(n, i) in unused" :key="i"><b>{{ n.name }}</b><span v-if="tag(n)" class="dim"> · {{ tag(n) }}</span><br /><span class="dim source">{{ n.stats.join(' · ') }}</span></li></ul>
      </details>
      <p class="dim source">{{ view === 'next' ? '% รวมทุกจุดบนทางไปแล้ว เรียงตามผลต่อจุด ผลของหลายจุดบวกกันตรงๆ ไม่ได้' : '% ที่ได้จาก notable นั้นตัวเดียว ไม่รวมจุดเล็กบนทาง' }} จุดที่ PoB วัดได้ไม่ครบอาจช่วยมากกว่าที่แสดง เงื่อนไขอย่าง "ถ้าเพิ่งใช้ Flask" เป็นไปตามที่ตั้งใน PoB</p>
    </template>
  </section>
</template>
