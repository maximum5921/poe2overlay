import { expect, it } from 'vitest'
import { focusedGame, foregroundWindow } from '../src/main/game'

// อ่านอย่างเดียว ไม่ส่งปุ่มใดๆ
it.runIf(process.platform === 'win32')('อ่านหน้าต่างที่อยู่หน้าสุดผ่าน user32 ได้', () => {
  const w = foregroundWindow()
  if (w) {
    expect(typeof w.title).toBe('string')
    expect(w.width).toBeGreaterThan(0)
    expect(w.height).toBeGreaterThan(0)
  }
  if (w?.title !== 'Path of Exile 2') expect(focusedGame()).toBeNull()
  console.log(w ? `foreground: ${w.width}x${w.height}, title ${w.title.length} chars` : 'ไม่มีหน้าต่างหน้าสุด')
})
