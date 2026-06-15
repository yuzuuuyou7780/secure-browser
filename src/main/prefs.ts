import * as electron from 'electron'
import * as fs from 'fs'
import * as path from 'path'

function prefsPath() {
  return path.join(electron.app.getPath('userData'), 'prefs.json')
}
function readPrefs() {
  try {
    return JSON.parse(fs.readFileSync(prefsPath(), 'utf-8'))
  } catch {
    return {}
  }
}
function writePrefs(p) {
  try {
    fs.writeFileSync(prefsPath(), JSON.stringify(p, null, 2), 'utf-8')
  } catch (err) {
    console.error('[prefs] 保存失敗:', err)
  }
}
electron.ipcMain.handle('prefs:get', () => readPrefs())
electron.ipcMain.handle('prefs:set', (_e, patch) => {
  writePrefs({ ...readPrefs(), ...patch })
  return true
})

export { prefsPath, readPrefs, writePrefs }