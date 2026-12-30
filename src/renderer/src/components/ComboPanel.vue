<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import type { Calc, CalcSkill } from '../../../shared/calc'
import { buffsUsed, calcStep, comboResult, comboSource, isEmpty, joinCast, mainStep, MAX_STEPS, skillStep, toStep, toSteps, type Step } from '../../../shared/combo'
import { formatDps, percentChange } from '../../../shared/damage'
import { expectedDps, fromBuild, type Source } from '../../../shared/fight'
import { importBuild, MAX_CODE, PobError, type Build } from '../../../shared/pob'

const KEY = 'combo'
const props = defineProps<{ build: Build | null; calc: Calc | null }>()
const emit = defineEmits<{ change: [source: Source | null] }>()

type Draft = { [K in keyof Step]: Step[K] extends number ? number | '' : Step[K] } & { id: number; open: boolean }
let nextId = 1
const draft = (s: Step, open = false): Draft => ({ ...s, damage: round(s.damage), dot: round(s.dot), time: round(s.time, 5), id: nextId++, open })
const round = (v: number, d = 1) => Number(v.toFixed(d))

function saved(): { steps: Step[]; skip: boolean; off: string[] } | null {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? 'null') as { steps?: unknown; skip?: unknown; off?: unknown } | null
    return v ? { steps: toSteps(v.steps), skip: v.skip !== false, off: Array.isArray(v.off) ? v.off.filter((x) => typeof x === 'string').slice(0, 20) : [] } : null
  } catch {
    return null
  }
}

const stored = saved()
const steps = ref<Draft[]>((stored?.steps ?? (props.build ? [mainStep(props.build)] : [])).map((s) => draft(s)))
const skip = ref(stored?.skip ?? true)
const off = ref<string[]>(stored?.off ?? [])
const choice = ref('')
const code = ref('')
const message = ref('')

const clean = computed(() => steps.value.map(toStep))
const auto = computed(() => (props.calc ? { calc: props.calc, off: off.value } : null))
const result = computed(() => comboResult(clean.value, skip.value, auto.value))
const used = computed(() => (props.calc ? buffsUsed(clean.value, props.calc) : new Set<string>()))
const signed = (v: number) => `${v > 0 ? '+' : ''}${Math.round(v * 100)}%`
const mainDps = computed(() => (props.build ? expectedDps(fromBuild(props.build, null)) : 0))
const versus = computed(() => Math.round(percentChange(result.value.dps, mainDps.value)) || 0)
const options = computed(() => props.calc?.skills.map((s) => s.label) ?? props.build?.actives ?? [])
const full = computed(() => steps.value.length >= MAX_STEPS)

const FIELDS = [
  { key: 'damage', label: 'ดาเมจเฉลี่ยต่อฮิต', min: 0 },
  { key: 'hits', label: 'จำนวนฮิตต่อการใช้', min: 1 },
  { key: 'time', label: 'เวลาที่ใช้ (วินาที)', min: 0 },
  { key: 'cooldown', label: 'คูลดาวน์ (วินาที)', min: 0 },
  { key: 'buff', label: 'บัฟเพิ่มเอง (more) %', min: -100 },
  { key: 'buffTime', label: 'บัฟนาน (วินาที)', min: 0 },
  { key: 'dot', label: 'DoT ต่อวินาที (เช่น Ignite)', min: 0 },
  { key: 'dotTime', label: 'DoT นาน (วินาที)', min: 0 }
] as const

function add(s: Step, open: boolean) {
  if (!full.value) steps.value.push(draft(joinCast(s, steps.value), open))
}
function addChoice() {
  const name = choice.value
  const skill = props.calc?.skills.find((s) => s.label === name)
  if (skill) addSkill(skill)
  else add(name && props.build ? skillStep(props.build, name) : toStep({ name: 'สกิลใหม่' }), true)
}
function addSkill(skill: CalcSkill) {
  if (!props.build) return
  const step = calcStep(props.build, skill, props.calc?.buffs)
  // เปิดช่องให้ใส่ค่าเฉพาะสกิลที่ไม่มีดาเมจ
  add(step, isEmpty(step))
}
defineExpose({ addSkill })
async function addCode() {
  message.value = ''
  try {
    add(mainStep(await importBuild(code.value)), false)
    code.value = ''
  } catch (e) {
    message.value = e instanceof PobError ? e.message : 'อ่านโค้ดไม่สำเร็จ'
  }
}
function toggle(group: string) {
  off.value = off.value.includes(group) ? off.value.filter((g) => g !== group) : [...off.value, group]
}
function move(i: number, by: number) {
  const [s] = steps.value.splice(i, 1)
  steps.value.splice(i + by, 0, s)
}
const summary = (s: Step) => [
  s.damage || !s.auto ? s.damage ? `${formatDps(s.damage)}${s.hits > 1 ? ` ×${s.hits}` : ''}` : 'ไม่มีดาเมจ' : '',
  s.auto ? `บัฟอัตโนมัติ ${round(s.buffTime, 1)} วิ` : '',
  s.dot && s.dotTime ? `DoT ${formatDps(s.dot)}/วิ` : '',
  `${round(s.time, 2)} วิ`,
  s.cooldown ? `คูลดาวน์ ${round(s.cooldown, 1)} วิ` : '',
  s.buff && s.buffTime ? `บัฟ ${s.buff > 0 ? '+' : ''}${s.buff}% ${s.buffTime} วิ` : ''
].filter(Boolean).join(' · ')

// คอมโบเริ่มต้นยังไม่ถูกแก้: เปลี่ยนเป็นค่าจากตัวคำนวณซึ่งละเอียดกว่า
watch(() => props.calc, (calc) => {
  // คอมโบที่บันทึกไว้: จับคู่กับสกิลในตัวคำนวณเพื่อหาบัฟ
  for (const s of steps.value) {
    const skill = calc?.skills.find((c) => c.label === (s.skill || s.name))
    if (!skill || !props.build || s.skill) continue
    const fresh = calcStep(props.build, skill, calc?.buffs)
    Object.assign(s, { skill: skill.label, auto: fresh.auto, once: fresh.once })
    if (fresh.auto) Object.assign(s, { buffTime: fresh.buffTime, check: fresh.check })
  }
  const main = calc?.skills.find((s) => s.main)
  if (!main || !props.build || steps.value.length !== 1) return
  const same = JSON.stringify(toStep(steps.value[0])) === JSON.stringify(toStep({ ...draft(mainStep(props.build)), skill: steps.value[0].skill, auto: steps.value[0].auto, once: steps.value[0].once }))
  if (same) steps.value = [draft(calcStep(props.build, main, calc?.buffs))]
}, { immediate: true })

watch([clean, skip, auto], () => {
  localStorage.setItem(KEY, JSON.stringify({ steps: clean.value, skip: skip.value, off: off.value }))
  emit('change', result.value.dps > 0 ? comboSource(clean.value, skip.value, auto.value) : null)
}, { immediate: true })
</script>

<template>
  <section class="stack combo">
    <h2>คอมโบสกิล</h2>
    <p v-if="!steps.length" class="dim">เพิ่มสกิลตามลำดับที่กดจริง</p>
    <ol v-else class="steps-list">
      <li v-for="(s, i) in steps" :key="s.id">
        <div class="step-head">
          <button class="step-name" :aria-expanded="s.open" @click="s.open = !s.open">
            <span><b>{{ i + 1 }}. {{ s.name || 'สกิล' }}</b> <span v-if="result.dps" class="dim">{{ Math.round(result.share[i] * 100) }}%</span></span>
            <span class="dim source">{{ summary(clean[i]) }}</span>
          </button>
          <button class="icon" :disabled="i === 0" :aria-label="`เลื่อน ${s.name} ขึ้น`" @click="move(i, -1)">↑</button>
          <button class="icon" :disabled="i === steps.length - 1" :aria-label="`เลื่อน ${s.name} ลง`" @click="move(i, 1)">↓</button>
          <button class="icon" :aria-label="`ลบ ${s.name}`" @click="steps.splice(i, 1)">✕</button>
        </div>
        <p v-if="isEmpty(clean[i])" class="source bad">ยังไม่นับสกิลนี้ ต้องใส่ดาเมจหรือบัฟก่อน</p>
        <p v-if="s.check" class="source gold">{{ s.check }}</p>
        <div v-if="s.open" class="whatif edit">
          <label class="pick"><span>ชื่อ</span><input v-model="s.name" maxlength="80" /></label>
          <label v-for="f in FIELDS" :key="f.key"><span>{{ f.label }}</span><input v-model.number="s[f.key]" type="number" step="any" :min="f.min" @input="s.check = ''" /></label>
          <label v-if="s.auto"><span>กดซ้ำเฉพาะตอนบัฟใกล้หมด</span><input v-model="s.once" type="checkbox" /></label>
        </div>
      </li>
    </ol>

    <div class="add">
      <select v-model="choice" aria-label="สกิลที่จะเพิ่ม"><option value="">กำหนดเอง</option><option v-for="o in options" :key="o" :value="o">{{ o }}</option></select>
      <button class="ghost" :disabled="full" @click="addChoice">เพิ่มสกิล</button>
    </div>
    <details v-if="!calc" class="more">
      <summary>เพิ่มสกิลจากโค้ด PoB (ดาเมจแม่นกว่า)</summary>
      <div class="stack">
        <p class="dim source">ใน PoB เลือกสกิลนั้นเป็นสกิลหลัก แล้ว Generate โค้ดใหม่มาวาง</p>
        <p v-if="message" class="alert" role="alert">{{ message }}</p>
        <div class="add"><input v-model="code" :maxlength="MAX_CODE" spellcheck="false" aria-label="โค้ด PoB ของสกิล" placeholder="eN…" /><button class="ghost" :disabled="full || !code.trim()" @click="addCode">เพิ่มจากโค้ด</button></div>
      </div>
    </details>

    <template v-if="result.dps > 0">
      <label class="check"><input v-model="skip" type="checkbox" /><span>ข้ามสกิลที่ติดคูลดาวน์ (ไม่เลือก = ยืนรอ)</span></label>
      <dl class="stats combo-result">
        <div><dt>ดาเมจรอบแรก</dt><dd>{{ formatDps(result.burst) }}</dd></div>
        <div><dt>ใช้เวลา</dt><dd>{{ result.burstTime.toFixed(2) }} วิ</dd></div>
        <div><dt>DPS วน 60 วิ</dt><dd>{{ formatDps(result.dps) }}</dd></div>
        <div v-if="mainDps"><dt>เทียบสกิลหลัก</dt><dd :class="versus > 0 ? 'good' : versus < 0 ? 'bad' : 'dim'">{{ versus > 0 ? '+' : '' }}{{ versus }}%</dd></div>
      </dl>
      <div v-if="calc?.buffs.length" class="stack buffs">
        <h3>บัฟ/ดีบัฟที่คิดให้อัตโนมัติ</h3>
        <ul>
          <li v-for="b in calc.buffs" :key="b.group">
            <span><b>{{ b.name }}</b> <span :class="b.effect > 0 ? 'good' : 'bad'">{{ signed(b.effect) }}</span></span>
            <span v-if="b.always" class="dim">เปิดตลอด</span>
            <span v-else-if="used.has(b.group)" class="gold">ตามเวลาในคอมโบ</span>
            <label v-else class="check"><input type="checkbox" :checked="!off.includes(b.group)" @change="toggle(b.group)" /><span>นับว่าเปิดอยู่</span></label>
          </li>
        </ul>
        <p class="dim source">รวมในดาเมจของทุกสกิลแล้ว ใส่สกิลบัฟในคอมโบเพื่อให้มีผลเฉพาะช่วงที่บัฟทำงาน</p>
      </div>
    </template>
  </section>
</template>
