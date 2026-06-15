import * as electron from 'electron'
import * as fs from 'fs'
import * as path from 'path'
import AdmZip from 'adm-zip'
import { readPrefs, writePrefs } from './prefs'

const loadedExtensions = new Map()
async function loadExtensionFromPath(dir) {
  const ext = await electron.session.defaultSession.loadExtension(dir, { allowFileAccess: true })
  const info = { id: ext.id, name: ext.name, version: ext.version, path: dir }
  loadedExtensions.set(ext.id, info)
  return info
}
async function restoreExtensions() {
  const prefs = readPrefs()
  const paths = Array.isArray(prefs.extensionPaths) ? prefs.extensionPaths : []
  for (const p of paths) {
    try {
      if (fs.existsSync(p)) await loadExtensionFromPath(p)
    } catch (err) {
      console.error('[ext] 復元失敗:', p, err)
    }
  }
}
function persistExtensionPaths() {
  const paths = [...loadedExtensions.values()].map((e) => e.path)
  writePrefs({ ...readPrefs(), extensionPaths: paths })
}
electron.ipcMain.handle('ext:list', () => [...loadedExtensions.values()])
electron.ipcMain.handle('ext:add', async () => {
  if (!mainWindow) return { ok: false }
  const res = await electron.dialog.showOpenDialog(mainWindow, {
    title: '拡張機能のフォルダを選択(manifest.json を含む解凍済みフォルダ)',
    properties: ['openDirectory']
  })
  if (res.canceled || !res.filePaths[0]) return { ok: false, canceled: true }
  try {
    const info = await loadExtensionFromPath(res.filePaths[0])
    persistExtensionPaths()
    return { ok: true, ext: info }
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) }
  }
})
function extractCrxId(input) {
  const m = input.match(/[a-p]{32}/i)
  return m ? m[0].toLowerCase() : null
}
async function downloadCrx(id) {
  const ver = process.versions.chrome || '120.0.0.0'
  const url = `https://clients2.google.com/service/update2/crx?response=redirect&acceptformat=crx2,crx3&prodversion=${ver}&x=id%3D${id}%26installsource%3Dondemand%26uc`
  const res = await fetch(url)
  if (!res.ok) throw new Error('ストアからのダウンロードに失敗しました (' + res.status + ')')
  return Buffer.from(await res.arrayBuffer())
}
function crxToZip(buf) {
  if (buf.length < 16 || buf.readUInt32BE(0) !== 1131557428) return buf
  const version = buf.readUInt32LE(4)
  if (version === 3) {
    const headerLen = buf.readUInt32LE(8)
    return buf.subarray(12 + headerLen)
  }
  const pubKeyLen = buf.readUInt32LE(8)
  const sigLen = buf.readUInt32LE(12)
  return buf.subarray(16 + pubKeyLen + sigLen)
}
function safeExtractZip(zip, root) {
  const archive = new AdmZip(zip)
  for (const entry of archive.getEntries()) {
    const target = path.join(root, entry.entryName)
    const rel = path.relative(root, target)
    if (rel === '' || rel.startsWith('..') || path.isAbsolute(rel)) {
      console.warn('[ext] 不正なエントリをスキップ:', entry.entryName)
      continue
    }
    if (entry.isDirectory) {
      fs.mkdirSync(target, { recursive: true })
      continue
    }
    fs.mkdirSync(path.dirname(target), { recursive: true })
    fs.writeFileSync(target, entry.getData())
  }
}
electron.ipcMain.handle('ext:installFromStore', async (_e, input) => {
  const id = extractCrxId(input || '')
  if (!id) return { ok: false, error: '拡張機能のID/URLを認識できませんでした' }
  try {
    const zip = crxToZip(await downloadCrx(id))
    const dir = path.join(electron.app.getPath('userData'), 'extensions', id)
    fs.mkdirSync(dir, { recursive: true })
    safeExtractZip(zip, dir)
    const info = await loadExtensionFromPath(dir)
    persistExtensionPaths()
    return { ok: true, ext: info }
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) }
  }
})
electron.ipcMain.handle('ext:remove', (_e, id) => {
  try {
    electron.session.defaultSession.removeExtension(id)
  } catch {
    /* ignore */
  }
  loadedExtensions.delete(id)
  persistExtensionPaths()
  return { ok: true }
})

export { restoreExtensions }