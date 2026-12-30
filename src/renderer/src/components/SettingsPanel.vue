<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import type { PriceProvider } from '../../../shared/prices'
import { isHotkey, type Settings } from '../../../shared/settings'
import { errorText } from '../provider'

const props = defineProps<{ provider: PriceProvider; settings: Settings; error: string }>()
const emit = defineEmits<{ save: [patch: Partial<Settings>] }>()
type Key = 'hotkeyPrice' | 'hotkeyToggle'
const KEYS: { id: Key; label: string }[] = [
  { id: 'hotkeyPrice', label: 'เช็กราคาไอเทม' },
  { id: 'hotkeyToggle', label: 'เปิด/ปิดแผง' }
]
const recording = ref<Key | null>(null)
const hint = ref('')
const leagues = ref<string[]>([])
// league ที่บันทึกไว้ต้องยังเห็นได้ แม้ต้นทางไม่มีแล้ว
const options = computed(() => [...new Set([...leagues.value, props.settings.league])].filter(Boolean))

onMounted(async () => {
  try {
    leagues.value = await props.provider.getLeagues()
  } catch (e) {
    hint.value = errorText(e)
  }
})

function onKey(e: KeyboardEvent, id: Key) {
  if (recording.value !== id) return
  if (e.key === 'Tab') return
  e.preventDefault()
  if (e.key === 'Escape') { recording.value = null; return }
  if (['Control', 'Alt', 'Shift', 'Meta'].includes(e.key)) return
  const key = e.code.replace(/^(Key|Digit)/, '')
  const combo = [e.ctrlKey && 'Ctrl', e.altKey && 'Alt', e.shiftKey && 'Shift', key].filter(Boolean).join('+')
  const other = id === 'hotkeyPrice' ? props.settings.hotkeyToggle : props.settings.hotkeyPrice
  if (!isHotkey(combo)) { hint.value = 'ใช้ Ctrl/Alt/Shift ร่วมกับตัวอักษร ตัวเลข หรือ Space หรือใช้ F1–F12'; return }
  if (combo === other) { hint.value = `${combo} ใช้กับอีกคำสั่งแล้ว`; return }
  hint.value = ''
  recording.value = null
  emit('save', { [id]: combo })
}
const quit = () => window.overlay.quit()
</script>

<template>
  <div class="stack">
    <p v-if="error || hint" class="alert" role="alert">{{ error || hint }}</p>
    <label class="row wide"><span>League</span>
      <select :value="settings.league" @change="emit('save', { league: ($event.target as HTMLSelectElement).value })">
        <option value="">ลีกปัจจุบัน{{ leagues[0] ? ` (${leagues[0]})` : '' }}</option>
        <option v-for="l in options" :key="l" :value="l">{{ l }}</option>
      </select>
    </label>
    <div v-for="k in KEYS" :key="k.id" class="row"><span :id="k.id">{{ k.label }}</span>
      <button class="ghost" :aria-describedby="k.id" @click="recording = k.id; hint = ''" @keydown="onKey($event, k.id)" @blur="recording = null">{{ recording === k.id ? 'กดปุ่มที่ต้องการ…' : settings[k.id] }}</button>
    </div>
    <label class="row"><span>ขนาด {{ Math.round(settings.scale * 100) }}%</span>
      <input type="range" min="0.8" max="1.5" step="0.1" :value="settings.scale" @change="emit('save', { scale: Number(($event.target as HTMLInputElement).value) })" />
    </label>
    <p class="dim">ลากแถบด้านบนเพื่อย้ายแผง โปรแกรมจำตำแหน่งไว้ให้</p>
    <button class="ghost" @click="quit">ออกจากโปรแกรม</button>
  </div>
</template>
