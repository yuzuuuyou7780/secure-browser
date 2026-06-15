import * as electron from 'electron'
import * as fs from 'fs'
import * as path from 'path'

function vaultPath() {
  return path.join(electron.app.getPath('userData'), 'passwords.enc')
}
function readVault() {
  try {
    if (!fs.existsSync(vaultPath())) return []
    const buf = fs.readFileSync(vaultPath())
    const json = electron.safeStorage.isEncryptionAvailable() ? electron.safeStorage.decryptString(buf) : buf.toString('utf-8')
    return JSON.parse(json)
  } catch {
    return []
  }
}
function writeVault(creds) {
  try {
    const json = JSON.stringify(creds)
    const data = electron.safeStorage.isEncryptionAvailable() ? electron.safeStorage.encryptString(json) : Buffer.from(json, 'utf-8')
    fs.writeFileSync(vaultPath(), data)
    return true
  } catch (err) {
    console.error('[vault] 保存失敗:', err)
    return false
  }
}
electron.ipcMain.handle('vault:secureAvailable', () => electron.safeStorage.isEncryptionAvailable())
electron.ipcMain.handle('vault:list', () => {
  return { ok: true, items: readVault().map((c) => ({ host: c.host, username: c.username })) }
})
electron.ipcMain.handle('vault:get', (_e, host) => {
  return { ok: true, items: readVault().filter((c) => c.host === host) }
})
electron.ipcMain.handle('vault:reveal', (_e, host, username) => {
  const found = readVault().find((c) => c.host === host && c.username === username)
  return found ? { ok: true, password: found.password } : { ok: false }
})
electron.ipcMain.handle('vault:add', (_e, cred) => {
  const creds = readVault()
  const idx = creds.findIndex((c) => c.host === cred.host && c.username === cred.username)
  if (idx >= 0) creds[idx] = cred
  else creds.push(cred)
  return { ok: writeVault(creds) }
})
electron.ipcMain.handle('vault:delete', (_e, host, username) => {
  writeVault(readVault().filter((c) => !(c.host === host && c.username === username)))
  return { ok: true }
})