<script setup lang="ts">
import { computed, onMounted, reactive, ref, shallowRef, useTemplateRef } from 'vue'
import { damagingSkills, totalDps, type Calc, type CalcSkill } from '../../../shared/calc'
import { formatDps, headline, hitStats, percentChange, whatIf } from '../../../shared/damage'
import { attackerSource, fromBuild, fromWeapon, type Source } from '../../../shared/fight'
import { importBuild, MAX_CODE, PobError, type Build } from '../../../shared/pob'
import { myWeapon } from '../weapon'
import AscendPanel from './AscendPanel.vue'
import ComboPanel from './ComboPanel.vue'
import GearPanel from './GearPanel.vue'
import SocketPanel from './SocketPanel.vue'
import TreePanel from './TreePanel.vue'
import FightPanel from './FightPanel.vue'

const KEY = 'pob'
const code = ref('')
const build = ref<Build | null>(null)
const message = ref('')
const loading = ref(false)
const w = reactive<Record<'more' | 'speed' | 'critChance' | 'critDamage' | 'hitChance', number | ''>>({ more: 0, speed: 0, critChance: 0, critDamage: 100, hitChance: 100 })

const main = computed(() => (build.value ? headline(build.value) : null))
const hit = computed(() => (build.value ? hitStats(build.value) : null))
const n = (v: number | '') => (v === '' ? 0 : v)
const round = (v: number, d = 1) => Number(v.toFixed(d))
/** ช่องแสดงค่าปัดเศษ ถ้าผู้ใช้ไม่ได้แก้ต้องคำนวณด้วยค่าเต็ม */
const exact = (v: number | '', original: number) => (v === round(original) ? original : n(v))
const tuned = computed(() => hit.value
  ? { more: n(w.more), speed: n(w.speed), critChance: exact(w.critChance, hit.value.critChance), critDamage: exact(w.critDamage, hit.value.critDamage), hitChance: exact(w.hitChance, hit.value.hitChance) }
  : null)
const adjusted = computed(() => (hit.value && tuned.value ? whatIf(hit.value, tuned.value) : 0))
const single = computed(() => {
  if (build.value) return attackerSource(fromBuild(build.value, tuned.value))
  return myWeapon.value ? attackerSource(fromWeapon(myWeapon.value)) : null
})
const combo = shallowRef<Source | null>(null)
const buildKey = ref(0)
const source = ref('')
const calc = shallowRef<Calc | null>(null)
const calcState = ref<'loading' | 'done' | 'missing' | 'failed'>('missing')
const comboPanel = useTemplateRef('comboPanel')
const added = ref('')
const damaging = computed(() => damagingSkills(calc.value))
/** เลขในโค้ดอาจมาจาก PoB คนละเวอร์ชัน */
const differs = computed(() => {
  const m = calc.value?.skills.find((s) => s.main)
  return !!m && !!build.value && Math.abs(percentChange(m.stats.TotalDPS ?? 0, build.value.stats.TotalDPS ?? 0)) > 1
})

async function calculate(text: string, key: number) {
  calc.value = null
  calcState.value = 'loading'
  const r = await window.overlay.skills(text).catch(() => ({ ok: false as const, error: '' }))
  // เปลี่ยนตัวละครไปแล้วระหว่างรอ
  if (key !== buildKey.value) return
  calcState.value = !r.ok ? 'failed' : r.data ? 'done' : 'missing'
  calc.value = r.ok ? r.data : null
}
function addSkill(s: CalcSkill) {
  comboPanel.value?.addSkill(s)
  added.value = `เพิ่ม ${s.label} ในคอมโบแล้ว`
}
const fightNote = computed(() => !build.value
  ? `ตีธรรมดาด้วย ${myWeapon.value?.name} อย่างเดียว ไม่รวมสกิล passive และเกราะ/ค่าต้านทานของมอน`
  : hit.value
    ? 'ใช้สกิลหลักกับค่าที่ปรับด้านบน ค่าต้านทานและเกราะของมอนเป็นไปตามที่ตั้งใน PoB'
    : 'สกิลนี้ไม่มีข้อมูลฮิต จึงคิดเป็นดาเมจต่อเนื่องจาก DPS รวม')
const change = computed(() => (hit.value ? percentChange(adjusted.value, hit.value.dps) : 0))
const FIELDS = [
  { key: 'more', label: 'ดาเมจ (more) %' },
  { key: 'speed', label: 'ความเร็ว (more) %' },
  { key: 'critChance', label: 'โอกาสคริต %' },
  { key: 'critDamage', label: 'ดาเมจตอนคริต %' },
  { key: 'hitChance', label: 'โอกาสโดน %' }
] as const

const DEFENCE = [['Life', 'Life'], ['EnergyShield', 'Energy Shield'], ['Ward', 'Runic Ward'], ['Mana', 'Mana'], ['Spirit', 'Spirit'], ['Armour', 'Armour'], ['Evasion', 'Evasion'], ['TotalEHP', 'EHP']]
const RESIST = [['FireResist', 'ไฟ'], ['ColdResist', 'เย็น'], ['LightningResist', 'สายฟ้า'], ['ChaosResist', 'Chaos']]
const pick = (list: string[][]) => list.flatMap(([k, label]) => {
  const v = build.value?.stats[k]
  return v === undefined || (v === 0 && !k.endsWith('Resist')) ? [] : [{ label, v }]
})
const defences = computed(() => pick(DEFENCE))
const resists = computed(() => pick(RESIST))

function reset() {
  if (!hit.value) return
  Object.assign(w, { more: 0, speed: 0, critChance: round(hit.value.critChance), critDamage: round(hit.value.critDamage), hitChance: round(hit.value.hitChance) })
}

async function load(text: string, save: boolean) {
  loading.value = true
  message.value = ''
  try {
    const next = await importBuild(text)
    // ตัวละครใหม่: เริ่มคอมโบจากสกิลหลักของตัวนั้น
    if (save) localStorage.removeItem('combo')
    build.value = next
    buildKey.value++
    added.value = ''
    source.value = text.trim()
    void calculate(source.value, buildKey.value)
    reset()
    if (save) localStorage.setItem(KEY, text.trim())
    code.value = ''
  } catch (e) {
    message.value = e instanceof PobError ? e.message : 'อ่านโค้ดไม่สำเร็จ'
  } finally {
    loading.value = false
  }
}

function remove() {
  localStorage.removeItem(KEY)
  build.value = null
  buildKey.value++
}

onMounted(() => {
  const saved = localStorage.getItem(KEY)
  if (saved) void load(saved, false)
})
</script>

<template>
  <div v-if="!build" class="stack">
    <p v-if="message" class="alert" role="alert">{{ message }}</p>
    <p>ใช้โค้ดจาก Path of Building (เวอร์ชัน PoE2)</p>
    <ol class="steps">
      <li>เปิด Import/Export Build แล้ว import ตัวละครของคุณ</li>
      <li>เลือกสกิลหลักให้ถูก แล้วกด Generate และ Copy</li>
      <li>วางโค้ดด้านล่าง</li>
    </ol>
    <label class="field"><span>โค้ดจาก Path of Building</span>
      <textarea v-model="code" rows="4" :maxlength="MAX_CODE" spellcheck="false" placeholder="eN…" />
    </label>
    <button class="primary" :disabled="!code.trim() || loading" @click="load(code, true)">{{ loading ? 'กำลังอ่าน…' : 'ดึงตัวละคร' }}</button>
    <ComboPanel :key="buildKey" :build="null" :calc="null" @change="combo = $event" />
    <FightPanel v-if="single || combo" :single="single" :combo="combo" :note="fightNote" />
  </div>

  <div v-else class="stack">
    <div class="item">
      <div>
        <h1>{{ build.ascendancy || build.className }}</h1>
        <p class="dim"><template v-if="build.ascendancy">{{ build.className }} · </template>เลเวล {{ build.level }}<template v-if="build.mainSkill"> · {{ build.mainSkill }}<template v-if="build.part"> ({{ build.part.name }})</template></template></p>
      </div>
      <button class="ghost" @click="remove">เปลี่ยนตัวละคร</button>
    </div>

    <div v-if="main" class="estimate">
      <span class="dim">{{ main.label }}</span>
      <strong>{{ main.dps > 0 ? formatDps(main.dps) : 'ไม่มีข้อมูลดาเมจ' }}</strong>
      <span class="dim">{{ main.dps > 0 ? 'คำนวณโดย Path of Building ตามค่าศัตรูที่ตั้งไว้ตอนส่งออก' : 'เลือกสกิลหลักใน Path of Building แล้วส่งออกใหม่' }}</span>
    </div>

    <p v-if="build.part && !build.stats.FullDPS" class="source gold">เป็นดาเมจของส่วน {{ build.part.name }} เท่านั้น ไม่รวม {{ build.part.others.join(', ') }}<template v-if="calc"> ดูส่วนอื่นในตารางด้านล่าง</template><template v-else-if="calcState !== 'loading'"> ถ้าดาเมจหลักมาจากส่วนอื่น ให้เปลี่ยนส่วนของสกิลใน Path of Building แล้ว Generate ใหม่</template></p>

    <p v-if="calcState === 'loading'" class="dim" role="status">กำลังคำนวณทุกสกิล…</p>
    <p v-else-if="calcState === 'failed'" class="alert" role="alert">คำนวณสกิลอื่นไม่สำเร็จ ใช้ได้เฉพาะสกิลหลัก</p>
    <section v-else-if="damaging.length" class="stack">
      <h2>ดาเมจทุกสกิล</h2>
      <table class="skills">
        <thead><tr><th>สกิล</th><th class="num">ต่อฮิต</th><th class="num">DPS</th><th><span class="sr">เพิ่มเข้าคอมโบ</span></th></tr></thead>
        <tbody><tr v-for="s in damaging" :key="s.label">
          <td>{{ s.label }}</td><td class="num">{{ s.stats.TotalDPS > 0 ? formatDps(s.stats.AverageDamage) : 'DoT' }}</td><td class="num"><b>{{ formatDps(totalDps(s)) }}</b></td>
          <td class="num"><button class="icon" :aria-label="`เพิ่ม ${s.label} เข้าคอมโบ`" title="เพิ่มเข้าคอมโบ" @click="addSkill(s)">+</button></td>
        </tr></tbody>
      </table>
      <p class="dim source" role="status">{{ added || 'DPS คิดว่าใช้สกิลนั้นซ้ำอย่างเดียว กด + เพื่อเพิ่มเข้าคอมโบ' }}</p>
      <p v-if="differs" class="source gold">เลขในตารางต่างจากในโค้ด เพราะโค้ดอาจมาจาก Path of Building คนละเวอร์ชัน</p>
    </section>

    <table v-if="build.skills.length">
      <thead><tr><th>สกิล</th><th class="num">DPS</th></tr></thead>
      <tbody><tr v-for="(s, i) in build.skills" :key="i"><td>{{ s.name }}</td><td class="num"><b>{{ formatDps(s.dps) }}</b></td></tr></tbody>
    </table>

    <section v-if="hit" class="stack">
      <h2>ลองปรับดาเมจฮิต{{ build.mainSkill ? `ของ ${build.mainSkill}` : '' }}</h2>
      <p class="dim source">ฮิตละ {{ formatDps(hit.average) }} · {{ round(hit.speed, 2) }} ครั้ง/วินาที</p>
      <div class="whatif">
        <label v-for="f in FIELDS" :key="f.key"><span>{{ f.label }}</span><input v-model.number="w[f.key]" type="number" step="any" /></label>
      </div>
      <div class="result" aria-live="polite">
        <span><span class="dim">เดิม</span> {{ formatDps(hit.dps) }}</span>
        <strong>{{ formatDps(adjusted) }}</strong>
        <span :class="Math.abs(change) < 0.05 ? 'dim' : change > 0 ? 'good' : 'bad'">{{ change >= 0.05 ? '+' : '' }}{{ change.toFixed(1) }}%</span>
        <button class="ghost" @click="reset">คืนค่า</button>
      </div>
      <p class="dim source">ค่าประมาณเฉพาะดาเมจฮิต ไม่รวม DoT ส่วน "increased" ต้องแปลงเป็น more ก่อน เพราะบวกกับค่าที่มีอยู่</p>
    </section>

    <ComboPanel ref="comboPanel" :key="buildKey" :build="build" :calc="calc" @change="combo = $event" />
    <FightPanel v-if="single || combo" :single="single" :combo="combo" :note="fightNote" />

    <GearPanel v-if="damaging.length" :key="buildKey" :code="source" :skills="damaging" />
    <SocketPanel v-if="damaging.length" :key="buildKey" :code="source" :skills="damaging" />
    <TreePanel v-if="damaging.length" :key="buildKey" :code="source" :skills="damaging" />

    <AscendPanel v-if="damaging.length" :key="buildKey" :code="source" :skills="damaging" />

    <section class="stack">
      <h2>พลังป้องกัน</h2>
      <dl class="stats"><div v-for="d in defences" :key="d.label"><dt>{{ d.label }}</dt><dd>{{ formatDps(d.v) }}</dd></div></dl>
      <dl class="stats res"><div v-for="r in resists" :key="r.label"><dt>{{ r.label }}</dt><dd :class="{ bad: r.v < 0 }">{{ r.v }}%</dd></div></dl>
    </section>

    <section v-if="build.items.length" class="stack">
      <h2>ของสวมใส่</h2>
      <div class="gear">
        <details v-for="i in build.items" :key="i.slot">
          <summary><span class="dim">{{ i.slot }}</span><span :class="`r-${i.rarity.toLowerCase()}`">{{ i.name }}</span></summary>
          <ul class="plain"><li v-if="i.base" class="dim">{{ i.base }}</li><li v-for="(m, k) in i.mods" :key="k">{{ m }}</li></ul>
        </details>
      </div>
    </section>
  </div>
</template>
