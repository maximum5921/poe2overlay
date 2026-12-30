import { ref } from 'vue'
import type { WeaponDps } from '../../shared/damage'

const KEY = 'weapon'

function load(): WeaponDps | null {
  try {
    const w = JSON.parse(localStorage.getItem(KEY) ?? 'null') as WeaponDps | null
    return w && typeof w.name === 'string' && [w.physical, w.elemental, w.chaos, w.total, w.withCrit, w.attacks, w.crit].every(Number.isFinite) && w.attacks > 0 ? w : null
  } catch {
    return null
  }
}

/** อาวุธที่ใช้อยู่ ไว้เทียบกับอาวุธที่เช็กราคา */
export const myWeapon = ref(load())

export function setMyWeapon(w: WeaponDps | null) {
  myWeapon.value = w
  if (w) localStorage.setItem(KEY, JSON.stringify(w))
  else localStorage.removeItem(KEY)
}
