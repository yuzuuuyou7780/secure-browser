import * as electron from 'electron'
import * as fs from 'fs'
import * as path from 'path'

const MAX_HISTORY = 8e3
function historyPath() {
  return path.join(electron.app.getPath('userData'), 'history.json')
}
function loadHistory() {
  try {
    return JSON.parse(fs.readFileSync(historyPath(), 'utf-8'))
  } catch {
    return []
  }
}
let historyCache = null
function getHistory() {
  if (historyCache === null) historyCache = loadHistory()
  return historyCache
}
electron.ipcMain.handle('history:record', (_e, v) => {
  try {
    const h = getHistory()
    const last = h[h.length - 1]
    if (last && last.url === v.url && v.ts - last.ts < 6e4) {
      last.title = v.title || last.title
      return true
    }
    h.push(v)
    if (h.length > MAX_HISTORY) h.splice(0, h.length - MAX_HISTORY)
    fs.writeFileSync(historyPath(), JSON.stringify(h), 'utf-8')
    return true
  } catch (err) {
    console.error('[history:record] 失敗:', err)
    return false
  }
})
electron.ipcMain.handle('history:get', () => getHistory())

electron.ipcMain.handle('history:clear', () => {
  historyCache = []
  try {
    fs.writeFileSync(historyPath(), '[]', 'utf-8')
  } catch {
    /* ignore */
  }
  return true
})