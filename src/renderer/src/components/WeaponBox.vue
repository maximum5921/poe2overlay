<script setup lang="ts">
import { computed } from 'vue'
import { formatDps, percentChange, type WeaponDps } from '../../../shared/damage'
import { myWeapon, setMyWeapon } from '../weapon'

const props = defineProps<{ weapon: WeaponDps }>()
const mine = computed(() => myWeapon.value)
const isMine = computed(() => JSON.stringify(mine.value) === JSON.stringify(props.weapon))
const rows = computed(() => [
  { label: 'กายภาพ', key: 'physical' as const },
  { label: 'ธาตุ', key: 'elemental' as const },
  { label: 'Chaos', key: 'chaos' as const },
  { label: 'รวม', key: 'total' as const },
  { label: 'รวมผลคริต', key: 'withCrit' as const }
].filter((r) => props.weapon[r.key] > 0 || (mine.value?.[r.key] ?? 0) > 0))
const diff = (key: 'physical' | 'elemental' | 'chaos' | 'total' | 'withCrit') =>
  mine.value && mine.value[key] > 0 ? percentChange(props.weapon[key], mine.value[key]) : null
</script>

<template>
  <div class="stack weapon">
    <table>
      <thead><tr><th>DPS อาวุธ</th><th class="num">ชิ้นนี้</th><template v-if="mine && !isMine"><th class="num">ของฉัน</th><th class="num">ต่าง</th></template></tr></thead>
      <tbody>
        <tr v-for="r in rows" :key="r.key">
          <td>{{ r.label }}</td>
          <td class="num"><b>{{ formatDps(weapon[r.key]) }}</b></td>
          <template v-if="mine && !isMine">
            <td class="num dim">{{ formatDps(mine[r.key]) }}</td>
            <td class="num" :class="(diff(r.key) ?? 0) >= 0 ? 'good' : 'bad'">{{ diff(r.key) === null ? 'ใหม่' : `${diff(r.key)! >= 0 ? '+' : ''}${diff(r.key)!.toFixed(0)}%` }}</td>
          </template>
        </tr>
      </tbody>
    </table>
    <p class="dim source">ตี {{ weapon.attacks }} ครั้ง/วินาที · คริต {{ weapon.crit }}%<template v-if="mine && !isMine"> · เทียบกับ {{ mine.name }}</template></p>
    <button v-if="!isMine" class="ghost" @click="setMyWeapon(weapon)">ตั้งเป็นอาวุธของฉัน</button>
    <p v-else class="dim source">นี่คืออาวุธของคุณ เช็กอาวุธชิ้นอื่นเพื่อเทียบได้เลย</p>
  </div>
</template>
