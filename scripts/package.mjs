// แพ็กเป็นโปรแกรม Windows พร้อมใช้: npm run package (ต้อง build ก่อน) ได้ dist/PoE2-Overlay-win32-x64
import { packager } from '@electron/packager'
import { cpSync, existsSync } from 'node:fs'
import { join } from 'node:path'

if (!existsSync('vendor/pob/lua51.dll')) throw new Error('ไม่มี vendor/pob ดูวิธีติดตั้งใน README')

// ใส่เฉพาะไฟล์ที่โปรแกรมใช้จริง ที่เหลือไม่แพ็ก (กันภาพหน้าจอ/ไฟล์ส่วนตัวหลุดไปด้วย)
const keep = /^\/(package\.json$|out($|\/)|engine($|\/)|vendor($|\/)|node_modules($|\/))/
const [dir] = await packager({
  dir: '.', out: 'dist', name: 'PoE2-Overlay', platform: 'win32', arch: 'x64', overwrite: true,
  asar: false, // ตัวคำนวณ PoB ต้องโหลด dll และอ่านไฟล์ lua ตรงจากดิสก์
  ignore: (path) => path !== '' && !keep.test(path.replaceAll('\\', '/'))
})
cpSync('engine/LICENSE-PathOfBuilding.md', join(dir, 'LICENSE-PathOfBuilding.md'))
cpSync('README.md', join(dir, 'README.md'))
console.log(dir)
