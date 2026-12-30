<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, shallowRef, watch } from 'vue'
import { DEFAULTS, type Settings } from '../../shared/settings'
import CharacterPanel from './components/CharacterPanel.vue'
import CurrencyPanel from './components/CurrencyPanel.vue'
import PricePanel from './components/PricePanel.vue'
import SettingsPanel from './components/SettingsPanel.vue'
import type { PriceProvider } from '../../shared/prices'
import { createProvider } from './provider'

type Tab = 'price' | 'currency' | 'character' | 'settings'
const TABS: { id: Tab; label: string }[] = [
  { id: 'price', label: 'ราคาไอเทม' },
  { id: 'currency', label: 'ค่าเงิน' },
  { id: 'character', label: 'ตัวละคร' },
  { id: 'settings', label: 'ตั้งค่า' }
]

const open = ref(false)
const tab = ref<Tab>('price')
const settings = ref<Settings>(DEFAULTS)
const demo = ref(false)
const provider = shallowRef<PriceProvider>()
const error = ref('')
const request = ref({ id: 0, text: '' })
const pos = ref({ ...DEFAULTS.position })
const panel = ref<HTMLElement>()
const currentLeague = ref('')
const blocked = ref<string[]>([])
const leagueName = computed(() => settings.value.league || currentLeague.value || 'ลีกปัจจุบัน')
let interactive = false
let drag: { dx: number; dy: number } | null = null

function setInteractive(on: boolean) {
  if (on === interactive) return
  interactive = on
  window.overlay.setInteractive(on)
}

watch(open, (v) => {
  if (!v) interactive = false
  window.overlay.setOpen(v)
  if (v) {
    void nextTick(clamp)
    void loadLeague()
    void checkHotkeys()
  }
})

async function checkHotkeys() {
  blocked.value = (await window.overlay.getState()).blockedHotkeys
}

async function loadLeague() {
  if (currentLeague.value) return
  try {
    currentLeague.value = (await provider.value?.getLeagues())?.[0] ?? ''
  } catch {
    // หน้าราคาแสดงข้อผิดพลาดให้อยู่แล้ว
  }
}

function clamp() {
  const r = panel.value?.getBoundingClientRect()
  if (!r) return
  pos.value = {
    x: Math.max(0, Math.min(pos.value.x, window.innerWidth - r.width)),
    y: Math.max(0, Math.min(pos.value.y, window.innerHeight - 360))
  }
}

async function save(patch: Partial<Settings>) {
  const res = await window.overlay.saveSettings(patch)
  settings.value = res.settings
  error.value = res.error ?? ''
  void checkHotkeys()
  void nextTick(clamp)
}

function startDrag(e: PointerEvent) {
  if ((e.target as HTMLElement).closest('button')) return
  drag = { dx: e.clientX - pos.value.x, dy: e.clientY - pos.value.y }
  ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
}
function moveDrag(e: PointerEvent) {
  if (drag) pos.value = { x: e.clientX - drag.dx, y: e.clientY - drag.dy }
}
function endDrag() {
  if (!drag) return
  drag = null
  clamp()
  void save({ position: { x: pos.value.x, y: pos.value.y } })
}

// นอกแผงให้คลิกทะลุไปที่เกม
function onMouseMove(e: MouseEvent) {
  if (open.value) setInteractive(drag !== null || (e.target as Element | null)?.closest?.('.panel') != null)
}
function onKey(e: KeyboardEvent) {
  if (e.key === 'Escape' && !e.defaultPrevented) open.value = false
}

onMounted(async () => {
  const state = await window.overlay.getState()
  settings.value = state.settings
  demo.value = state.demo
  provider.value = createProvider(state.mock)
  pos.value = { ...state.settings.position }
  window.addEventListener('mousemove', onMouseMove)
  window.addEventListener('keydown', onKey)
  window.addEventListener('resize', clamp)
  window.overlay.onShow((e) => {
    if (e.view === 'toggle') {
      open.value = !open.value
      return
    }
    request.value = { id: request.value.id + 1, text: e.text }
    tab.value = 'price'
    open.value = true
  })
})
onUnmounted(() => {
  window.removeEventListener('mousemove', onMouseMove)
  window.removeEventListener('keydown', onKey)
  window.removeEventListener('resize', clamp)
})
</script>

<template>
  <div v-show="open" ref="panel" class="wrap" :style="{ left: `${pos.x}px`, top: `${pos.y}px` }">
    <section class="panel" aria-label="PoE2 Overlay" :style="{ zoom: settings.scale, '--scale': settings.scale, '--top': `${pos.y}px` }">
      <header class="bar" @pointerdown="startDrag" @pointermove="moveDrag" @pointerup="endDrag" @pointercancel="endDrag">
        <nav class="tabs" aria-label="เมนู">
          <button v-for="t in TABS" :key="t.id" class="tab" :aria-current="tab === t.id ? 'page' : undefined" @click="tab = t.id">{{ t.label }}</button>
        </nav>
        <button class="close" aria-label="ปิด (Esc)" title="ปิด (Esc)" @click="open = false">✕</button>
      </header>
      <p v-if="provider?.isMock && (tab === 'price' || tab === 'currency')" class="mock">ข้อมูลจำลอง ห้ามใช้ตั้งราคาจริง</p>
      <div v-if="blocked.length" class="blocked" role="alert">
        <span>{{ blocked.join(', ') }} ใช้ไม่ได้ โปรแกรมอื่นจองไว้</span>
        <button v-if="tab !== 'settings'" @click="tab = 'settings'">เปลี่ยนปุ่ม</button>
      </div>
      <div v-if="tab === 'price' || tab === 'currency'" class="league">
        <span>League: <b>{{ leagueName }}</b></span>
        <button @click="tab = 'settings'">เปลี่ยน</button>
      </div>
      <div v-if="provider" class="body">
        <PricePanel v-show="tab === 'price'" :provider="provider" :request="request" :league="settings.league" :hotkey="settings.hotkeyPrice" :demo="demo" />
        <CurrencyPanel v-if="tab === 'currency'" :provider="provider" :league="settings.league" />
        <CharacterPanel v-if="tab === 'character'" />
        <SettingsPanel v-if="tab === 'settings'" :provider="provider" :settings="settings" :error="error" @save="save" />
      </div>
    </section>
  </div>
</template>
