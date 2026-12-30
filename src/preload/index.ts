import { contextBridge, ipcRenderer } from 'electron'
import type { OverlayBridge, ShowEvent } from '../shared/bridge'

const bridge: OverlayBridge = {
  getState: () => ipcRenderer.invoke('state'),
  saveSettings: (patch) => ipcRenderer.invoke('save', patch),
  setInteractive: (on) => ipcRenderer.send('interactive', on),
  setOpen: (on) => ipcRenderer.send('open', on),
  quit: () => ipcRenderer.send('quit'),
  leagues: () => ipcRenderer.invoke('leagues'),
  rates: (league, type) => ipcRenderer.invoke('rates', league, type),
  pairs: (id, league, type) => ipcRenderer.invoke('pairs', id, league, type),
  lookup: (q, league) => ipcRenderer.invoke('lookup', q, league),
  openTrade: (q, league) => ipcRenderer.invoke('trade', q, league),
  skills: (code) => ipcRenderer.invoke('skills', code),
  gear: (code, key) => ipcRenderer.invoke('gear', code, key),
  runes: (code, key) => ipcRenderer.invoke('runes', code, key),
  supports: (code, key) => ipcRenderer.invoke('supports', code, key),
  ascendancy: (code, key) => ipcRenderer.invoke('ascendancy', code, key),
  jewels: (code, key) => ipcRenderer.invoke('jewels', code, key),
  compare: (code, key, text) => ipcRenderer.invoke('compare', code, key, text),
  tree: (code, key) => ipcRenderer.invoke('tree', code, key),
  onShow: (cb) => void ipcRenderer.on('show', (_e, data: ShowEvent) => cb(data))
}
contextBridge.exposeInMainWorld('overlay', bridge)
