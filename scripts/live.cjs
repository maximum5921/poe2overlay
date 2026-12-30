// ทดสอบกับ poe.ninja จริง (อ่านอย่างเดียว เรียกไม่กี่ครั้ง)
const item = (cls, rarity, names, rest = '') => `Item Class: ${cls}\nRarity: ${rarity}\n${names}\n--------\n${rest}`
const priced = `/\\d (Exalted|Divine)/.test(document.querySelector('.estimate strong')?.textContent ?? '')`

require('./harness.cjs')([], async ({ js, click, text, shot, show, until, check }) => {
  show(item('Stackable Currency', 'Currency', 'Divine Orb', 'Stack Size: 7/10'))
  check('Divine Orb มีราคาจริงเป็น Exalted', (await until(priced)) && /Exalted/.test(await js(`document.querySelector('.estimate strong').textContent`)))
  check('ไม่มีป้ายข้อมูลจำลอง', !(await text()).includes('ข้อมูลจำลอง'))
  await shot('live-1-divine')
  show(item('Omens', 'Currency', 'Omen of Abyssal Echoes', 'Stack Size: 1/10'))
  check('Omen', await until(`document.querySelector('h1')?.textContent.startsWith('Omen') && ${priced}`))
  show(item('Belts', 'Unique', 'Mageblood\nUtility Belt', 'Item Level: 80'))
  check('Unique', await until(`document.querySelector('h1')?.textContent === 'Mageblood' && ${priced}`))
  await shot('live-2-unique')
  show(item('Body Armours', 'Unique', 'Maji Platemail', 'Item Level: 80\n--------\nUnidentified'))
  check('Unique ยังไม่ identify แสดงตัวเลือก', await until(`document.querySelector('h1')?.textContent === 'Maji Platemail' && !!document.querySelector('.estimate')?.textContent.includes('identify')`))
  await shot('live-3-unidentified')
  await click('ไอเทมอื่น'); await click('แหวน')
  check('Rare: เสนอเปิดเว็บ trade', await until(`[...document.querySelectorAll('button')].some((b) => b.textContent.startsWith('เปิดเว็บ trade'))`))
  await shot('live-4-rare')
  await click('ค่าเงิน')
  check('ตารางค่าเงินจริง', await until(`document.querySelectorAll('tbody tr').length > 20`))
  await shot('live-5-currency')
  await click('เทียบซื้อขาย')
  check('คู่ซื้อขายจริง', await until(`document.querySelectorAll('.exchange tbody tr').length > 0`))
  await shot('live-6-exchange')
  // ทุกหมวด: อ่านคู่ซื้อขายของชิ้นแรกได้ หรือบอกตรงๆ ว่าไม่มีข้อมูล
  for (const t of await js(`[...document.querySelectorAll('.category option')].map((o) => o.value)`)) {
    if (t === 'Currency') continue
    await js(`(() => { const s = document.querySelector('.category'); s.value = '${t}'; s.dispatchEvent(new Event('change')) })()`)
    await new Promise((r) => setTimeout(r, 50))
    const done = await until(`!document.querySelector('.panel').innerText.includes('กำลังโหลด') && !!(document.querySelector('.exchange tbody tr') || document.querySelector('.panel .alert') || /ไม่มีข้อมูลซื้อขาย|ยังไม่มีราคาในหมวดนี้/.test(document.querySelector('.panel').innerText))`)
    console.log('     ', t, (await js(`(document.querySelector('.panel .alert') ?? document.querySelector('.exchange') ?? document.querySelector('.panel')).innerText`)).match(/ห่างกัน|มีตั้งขาย/) ? 'เทียบได้' : (await js(`document.querySelector('.panel .alert')?.innerText ?? 'คู่เดียวหรือไม่มีข้อมูล'`)), await js(`document.querySelectorAll('.exchange .field option').length`), 'ชิ้น')
    check(`หมวด ${t}`, done && !(await js(`!!document.querySelector('.panel .alert')`)))
    if (t === 'Ritual') await shot('live-6-omen')
    if (t === 'Vaal') { await shot('live-9-vaal'); await click('ราคา'); check('ของ Vaal ครบ', await js(`(() => { const n = [...document.querySelectorAll('tbody .link')].map((b) => b.textContent); return n.length >= 10 && n.includes('Core Destabiliser') && n.includes('Crystallised Corruption') && n.includes("Architect's Orb") })()`)); await shot('live-9-vaal-list'); await click('เทียบซื้อขาย') }
    if (t === 'UniqueArmours') { await shot('live-8-unique'); await click('ราคา'); await shot('live-8-unique-list'); await click('เทียบซื้อขาย') }
  }
  check('แสดง league ปัจจุบัน', await until(`!/ลีกปัจจุบัน/.test(document.querySelector('.league b').textContent)`))
  for (const l of ['Standard', 'Hardcore']) {
    await click('ตั้งค่า')
    await until(`[...document.querySelectorAll('select option')].some((o) => o.value === '${l}')`)
    await js(`(() => { const s = document.querySelector('select'); s.value = '${l}'; s.dispatchEvent(new Event('change')) })()`)
    await until(`document.querySelector('select').value === '${l}'`)
    await click('ค่าเงิน')
    check(`${l}: โหลดได้และแสดงชื่อ league`, await until(`document.querySelector('.league b')?.textContent === '${l}' && !!document.querySelector('.source') && !document.querySelector('.alert')`))
    check(`${l}: ราคาเทียบกับ Exalted`, await js(`document.querySelector('.seg [aria-pressed=true]:enabled')?.textContent === 'Exalted'`))
    await shot(`live-7-${l}`)
  }
  await click('ตั้งค่า')
  check('รายชื่อ league จริง', await until(`document.querySelectorAll('select option').length > 2`))
  await shot('live-6-settings')
})
