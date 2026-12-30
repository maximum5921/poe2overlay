// แยกเป็น process ของตัวเอง: ถ้าตัวคำนวณค้างหรือล่ม overlay ไม่ล่มตาม
const fs = require('node:fs')
const path = require('node:path')
const koffi = require('koffi')

const pob = path.resolve(process.argv[2])
process.chdir(pob)
const lua = koffi.load(path.join(pob, 'lua51.dll'))
const newstate = lua.func('void *luaL_newstate()')
const openlibs = lua.func('void luaL_openlibs(void *L)')
const loadbuffer = lua.func('int luaL_loadbuffer(void *L, const uint8_t *s, size_t n, const char *name)')
const pcall = lua.func('int lua_pcall(void *L, int nargs, int nresults, int errfunc)')
const getfield = lua.func('void lua_getfield(void *L, int i, const char *k)')
const setfield = lua.func('void lua_setfield(void *L, int i, const char *k)')
const pushlstring = lua.func('void lua_pushlstring(void *L, const uint8_t *s, size_t n)')
const tolstring = lua.func('void *lua_tolstring(void *L, int i, _Out_ size_t *n)')
const settop = lua.func('void lua_settop(void *L, int i)')
const GLOBALS = -10002

const L = newstate()
openlibs(L)
const push = (text) => { const b = Buffer.from(text); pushlstring(L, b, b.length) }
function pop() {
  const n = [0]
  const p = tolstring(L, -1, n)
  const s = p ? Buffer.from(koffi.decode(p, 'uint8_t', Number(n[0]))).toString('utf8') : ''
  settop(L, -2)
  return s
}
function check(code) { if (code) throw new Error(pop()) }

const send = (m) => (process.parentPort ? process.parentPort.postMessage(m) : process.send(m))
try {
  push(__dirname.replaceAll('\\', '/') + '/')
  setfield(L, GLOBALS, 'ENGINE_DIR')
  const glue = fs.readFileSync(path.join(__dirname, 'glue.lua'))
  check(loadbuffer(L, glue, glue.length, '=glue'))
  check(pcall(L, 0, 0, 0))
  send({ ready: true })
} catch (e) {
  send({ ready: false, error: String(e.message ?? e) })
  process.exit(1)
}

const run = ({ id, op, xml, key, text }) => {
  try {
    getfield(L, GLOBALS, 'overlay_run')
    for (const v of [op, xml, key ?? '', text ?? '']) push(v)
    check(pcall(L, 4, 1, 0))
    send({ id, result: JSON.parse(pop()) })
  } catch (e) {
    send({ id, result: { error: String(e.message ?? e) } })
  }
}
if (process.parentPort) process.parentPort.on('message', (e) => run(e.data))
else process.on('message', run)
