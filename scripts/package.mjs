// แพ็กเป็นโปรแกรม Windows: npm run package ได้โฟลเดอร์ dist/PoE2-Overlay-win32-x64 และตัวติดตั้ง dist/PoE2-Overlay-Setup-<เวอร์ชัน>.exe
import { packager } from '@electron/packager'
import { build, Platform } from 'electron-builder'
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

// ตัวติดตั้งไฟล์เดียว ลงเฉพาะผู้ใช้นี้ ไม่ต้องใช้สิทธิ์ admin ถอนแล้วไม่ลบค่าที่ตั้งไว้
const files = await build({
  targets: Platform.WINDOWS.createTarget('nsis'),
  prepackaged: dir,
  publish: 'never',
  config: {
    appId: 'com.maximum5921.poe2overlay',
    productName: 'PoE2 Overlay',
    directories: { output: 'dist' },
    win: { executableName: 'PoE2-Overlay' },
    nsis: {
      oneClick: true, perMachine: false, deleteAppDataOnUninstall: false, differentialPackage: false,
      artifactName: 'PoE2-Overlay-Setup-${version}.${ext}'
    }
  }
})
console.log(dir, files)
