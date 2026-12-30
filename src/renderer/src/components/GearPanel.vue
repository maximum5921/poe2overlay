<script setup lang="ts">
import { computed, ref, shallowRef, watch } from 'vue'
import type { CalcSkill } from '../../../shared/calc'
import { changed, percent, type GearItem } from '../../../shared/gear'

const props = defineProps<{ code: string; skills: CalcSkill[] }>()
const key = ref(props.skills[0]?.key ?? '')
const goal = ref<'dps' | 'ehp'>('dps')
const state = ref<'idle' | 'loading' | 'done' | 'failed'>('idle')
const items = shallowRef<GearItem[]>([])

const useful = computed(() => items.value.filter((i) => i.needed || changed(i.dps) || changed(i.ehp))
  .sort((a, b) => Number(b.needed) - Number(a.needed) || b[goal.value] - a[goal.value]))
const other = computed(() => items.value.filter((i) => !useful.value.includes(i)))

let run = 0
async function measure() {
  const id = ++run
  state.value = 'loading'
  const r = await window.overlay.gear(props.code, key.value).catch(() => null)
  if (id !== run) return
  items.value = r?.ok && r.data ? r.data : []
  state.value = r?.ok && r.data ? 'done' : 'failed'
}
watch(key, () => { if (state.value !== 'idle') void measure() })
</script>

<template>
  <section class="stack worn">
    <h2>ของสวมใส่</h2>
    <p class="dim source">แต่ละชิ้นช่วยเท่าไรเทียบกับไม่ใส่ อยากเทียบของใหม่ ให้ชี้ของในเกมแล้วกดปุ่มเช็กราคา</p>
    <div class="whatif">
      <label class="pick"><span>วัดกับสกิล</span>
        <select v-model="key"><option v-for="s in skills" :key="s.key" :value="s.key">{{ s.label }}</option></select>
      </label>
      <label class="pick"><span>เน้น</span>
        <select v-model="goal"><option value="dps">ดาเมจ (DPS)</option><option value="ehp">ความทนทาน (EHP)</option></select>
      </label>
    </div>
    <button v-if="state === 'idle' || state === 'failed'" class="primary" @click="measure">คำนวณของสวมใส่</button>
    <p v-if="state === 'loading'" class="dim" role="status">กำลังลองถอดทีละชิ้นและทีละ mod…</p>
    <p v-else-if="state === 'failed'" class="alert" role="alert">คำนวณของสวมใส่ไม่สำเร็จ</p>
    <template v-else-if="state === 'done'">
      <div class="gear nodes">
        <details v-for="(i, n) in useful" :key="n">
          <summary>
            <span class="node-name"><b :class="`r-${i.rarity.toLowerCase()}`">{{ i.name }}</b><span class="dim source">{{ i.slot }}</span></span>
            <b v-if="i.needed && goal === 'dps'" class="good">ขาดไม่ได้</b>
            <b v-else :class="i[goal] < 0 ? 'bad' : changed(i[goal]) ? 'good' : 'dim'">{{ percent(i[goal]) }}</b>
          </summary>
          <ul class="plain">
            <li v-for="(m, k) in i.mods" :key="k" class="mod-row">
              <span>{{ m.text }}</span>
              <span v-if="changed(m[goal])" :class="m[goal]! < 0 ? 'bad' : 'good'">{{ percent(m[goal]!) }}</span><span v-else class="dim">{{ m.unread ? 'วัดไม่ได้' : '–' }}</span>
            </li>
            <li class="dim">{{ i.needed ? 'ถอดแล้วสกิลนี้ไม่มีดาเมจ' : `ทั้งชิ้น DPS ${percent(i.dps)}` }} · EHP {{ percent(i.ehp) }}</li>
          </ul>
        </details>
      </div>
      <details v-if="other.length" class="more">
        <summary>ไม่เพิ่ม DPS หรือ EHP ให้สกิลนี้ ({{ other.length }})</summary>
        <ul class="plain"><li v-for="(i, n) in other" :key="n">{{ i.name }} <span class="dim">· {{ i.slot }}{{ i.unused ? ' · สกิลนี้ไม่ใช้ชุดนี้' : '' }}</span></li></ul>
      </details>
      <p class="dim source">% ของแต่ละ mod บวกกันไม่เท่าทั้งชิ้น เพราะมีผลต่อกัน และทั้งชิ้นรวมค่าฐาน implicit และรูน (ดูรูนแยกด้านล่าง) "วัดไม่ได้" คือ PoB ยังไม่รองรับ ไม่ได้แปลว่าไม่มีผล Flask และ Charm คิดเฉพาะตัวที่เปิดใช้ใน PoB</p>
    </template>
  </section>
</template>
