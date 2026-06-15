import * as electron from 'electron'
import * as fs from 'fs'
import * as path from 'path'

function audioSettingsPath() {
  return path.join(electron.app.getPath('userData'), 'audio-settings.json')
}
electron.ipcMain.handle('audio:get', () => {
  try {
    return JSON.parse(fs.readFileSync(audioSettingsPath(), 'utf-8'))
  } catch {
    return null
  }
})
electron.ipcMain.handle('audio:set', (_e, settings) => {
  try {
    fs.writeFileSync(audioSettingsPath(), JSON.stringify(settings, null, 2), 'utf-8')
    return true
  } catch (err) {
    console.error('[audio:set] 保存失敗:', err)
    return false
  }
})
// 音声プロセッサを webview の全フレームに注入＆適用する。
// 自作YouTubeフロントは音声がクロスオリジンの埋め込みiframe内にあり、
// webview.executeJavaScript(トップフレームのみ)では届かないため、各フレームへ個別注入する。
electron.ipcMain.handle('audio:injectAll', async (_e, wcId: number, script: string, applyJs: string) => {
  try {
    const wc = electron.webContents.fromId(wcId)
    if (!wc) return false
    const frames = [wc.mainFrame, ...wc.mainFrame.framesInSubtree]
    const seen = new Set<number>()
    for (const f of frames) {
      if (!f || seen.has(f.frameTreeNodeId)) continue
      seen.add(f.frameTreeNodeId)
      try {
        await f.executeJavaScript(script)
        if (applyJs) await f.executeJavaScript(applyJs)
      } catch {
        /* クロスオリジン/未ロード等は無視 */
      }
    }
    return true
  } catch {
    return false
  }
})