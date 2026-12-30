<script setup lang="ts">
import { computed } from 'vue'

const props = defineProps<{ at: number; stale: boolean }>()
const time = computed(() => new Date(props.at).toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' }))
</script>

<template>
  <p class="source" :class="stale ? 'bad' : 'dim'">{{ stale ? `ดึงราคาใหม่ไม่ได้ แสดงราคาเมื่อ ${time} น.` : `ราคาจาก poe.ninja ดึงเมื่อ ${time} น.` }}</p>
</template>
