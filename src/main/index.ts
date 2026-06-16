// メインプロセス。out/main/index.js(破損前ビルド)から忠実に復元したもの。
// 文字コード事故でコメントが壊れたため再構成。型注釈は省略しているが動作は同一。
import * as electron from 'electron'
import * as events from 'events'
import * as path from 'path'
import * as fs from 'fs'
import * as os from 'os'
import * as http from 'http'
import { spawn } from 'child_process'
import AdmZip from 'adm-zip'
import { startLocalSite } from './fika-server'
import './vault'
import './audio'
import './history'
import { readPrefs, writePrefs } from './prefs'
import { restoreExtensions } from './extensions'
import './local-ai'

// Widevine CDM のローダ。castlabs/electron-releases(+wvcus) のみ components を持つ。
// 標準Electronでは undefined なので何もしない。
async function loadWidevine() {
  const comp = (electron as unknown as { components?: { whenReady: () => Promise<void> } }).components
  if (!comp) return
  try {
    await comp.whenReady()
    console.log('[widevine] CDM 準備完了')
  } catch (err) {
    console.error('[widevine] CDM ロード失敗:', err)
  }
}
events.EventEmitter.defaultMaxListeners = 30
process.on('unhandledRejection', (reason) => {
  const msg = reason instanceof Error ? reason.message : String(reason)
  if (msg.includes('Script failed to execute')) return
  console.error('[unhandledRejection]', reason)
})
electron.app.commandLine.appendSwitch('enable-features', 'CanvasOopRasterization')
electron.app.commandLine.appendSwitch('ignore-gpu-blocklist')
electron.app.commandLine.appendSwitch('enable-gpu-rasterization')
electron.app.commandLine.appendSwitch('enable-zero-copy')
electron.app.commandLine.appendSwitch(
  'disable-features',
  'MediaRouter,HardwareSecureDecryption,MediaFoundationClearKeyCdm'
)
electron.app.userAgentFallback = `Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${process.versions.chrome} Safari/537.36`
let mainWindow: electron.BrowserWindow | null = null
const YT_PARTITION = 'persist:youtube-noblock'
const SECRET_PARTITION = 'secret'
function isSafeNavUrl(url) {
  try {
    const u = new URL(url)
    return u.protocol === 'http:' || u.protocol === 'https:'
  } catch {
    return false
  }
}
function isSafeExternalUrl(url) {
  try {
    const u = new URL(url)
    return ['http:', 'https:', 'mailto:'].includes(u.protocol)
  } catch {
    return false
  }
}
// OAuth/ログイン用のポップアップURL。埋め込みwebviewだとGoogle等のプロバイダに
// 「安全でないブラウザ」としてブロックされるため、本物のウィンドウで開く必要がある。
function isAuthPopupUrl(url) {
  try {
    const u = new URL(url)
    const h = u.hostname
    const p = u.pathname
    if (/(^|\.)(accounts\.google\.com|accounts\.youtube\.com|appleid\.apple\.com|login\.microsoftonline\.com|login\.live\.com)$/.test(h)) return true
    if (/(^|\.)github\.com$/.test(h) && /(login|sessions|oauth)/.test(p)) return true
    if (/(^|\.)(facebook\.com|x\.com|twitter\.com)$/.test(h) && /(login|oauth|authorize)/.test(p)) return true
    return false
  } catch {
    return false
  }
}
// 同じタブ(webview)での遷移がブロックされるログインプロバイダ（埋め込みを強く拒否する）。
function isInTabBlockedLogin(url) {
  try {
    const h = new URL(url).hostname
    return /(^|\.)(accounts\.google\.com|accounts\.youtube\.com|appleid\.apple\.com|login\.microsoftonline\.com|login\.live\.com)$/.test(h)
  } catch {
    return false
  }
}

// ログインを本物のウィンドウで開く。webview と同じセッションを使うので、ログイン後の
// Cookie は元のタブにも共有される。ウィンドウを閉じると元タブを再読込してログイン状態を反映する。
function openAuthWindow(url, originContents) {
  const win = new electron.BrowserWindow({
    width: 520,
    height: 680,
    title: 'ログイン（完了したらこのウィンドウを閉じてください）',
    autoHideMenuBar: true,
    webPreferences: { nodeIntegration: false, contextIsolation: true, session: originContents.session }
  })
  win.on('closed', () => {
    try {
      if (originContents && !originContents.isDestroyed()) originContents.reload()
    } catch {
      /* ignore */
    }
  })
  // Google等は新しすぎる/見慣れないUAを「安全でないブラウザ」として弾くため、
  // ログインウィンドウだけ広く受け入れられる安定版Chromeの素のUAを明示する。
  // (ログイン中の複数回の遷移すべてに効くよう setUserAgent を使う)
  win.webContents.setUserAgent(UA_GENERIC)
  win.loadURL(url)
  return win
}

function createWindow() {
  mainWindow = new electron.BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 800,
    minHeight: 600,
    backgroundColor: '#1a1a1e',
    autoHideMenuBar: true,
    // OSのタイトルバー(白いバー)を消す。最小/最大/閉じるは自前で用意する。
    frame: false,
    webPreferences: {
      preload: path.join(__dirname, '../preload/index.js'),
      // preload は ipcRenderer/contextBridge のみ使用するため sandbox を有効化できる(多層防御)
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      // 実ページ表示用に <webview> を許可
      webviewTag: true,
      // ウィンドウが非フォーカス時もタイマー/メディアを抑制しない
      backgroundThrottling: false
    }
  })
  // 閉じたら参照を null に戻す。これをしないと破棄済みオブジェクトに
  // mainWindow?. が素通りし「Object has been destroyed」で落ちる。
  mainWindow.on('closed', () => {
    mainWindow = null
  })
  mainWindow.on('ready-to-show', () => mainWindow?.show())
  mainWindow.on('maximize', () => mainWindow?.webContents.send('window:maximized', true))
  mainWindow.on('unmaximize', () => mainWindow?.webContents.send('window:maximized', false))
  mainWindow.on('app-command', (_e, cmd) => {
    if (!auroraActive) return
    if (cmd === 'browser-backward') mainWindow?.webContents.send('aurora-key', 'back')
    else if (cmd === 'browser-forward') mainWindow?.webContents.send('aurora-key', 'forward')
  })
  mainWindow.webContents.on('will-navigate', (e, url) => {
    const allowed = process.env['ELECTRON_RENDERER_URL'] || ''
    if (allowed && url.startsWith(allowed)) return
    e.preventDefault()
  })
  if (process.env['ELECTRON_RENDERER_URL']) {
    mainWindow.loadURL(process.env['ELECTRON_RENDERER_URL'])
  } else {
    mainWindow.loadFile(path.join(__dirname, '../renderer/index.html'))
  }
}
async function setupAdblocker() {
  try {
    const { ElectronBlocker } = await import('@ghostery/adblocker-electron')
    const blocker = await ElectronBlocker.fromPrebuiltFull(fetch as never)
    blocker.enableBlockingInSession(electron.session.defaultSession)
    try {
      electron.ipcMain.removeHandler('@ghostery/adblocker/inject-cosmetic-filters')
      electron.ipcMain.removeHandler('@ghostery/adblocker/is-mutation-observer-enabled')
      blocker.enableBlockingInSession(electron.session.fromPartition(SECRET_PARTITION))
    } catch (e) {
      console.warn('[adblock] シークレットセッションへの適用をスキップ:', e)
    }
    console.log('[adblock] 有効化しました (full)')
  } catch (err) {
    console.error('[adblock] 初期化に失敗:', err)
  }
}
// 選択テキストを Wikipedia(REST) + dictionaryapi.dev で調べ、ページのポップアップへ反映。
// main から取得することで CORS / ページの CSP に左右されず確実に動く。
async function doLookup(contents: Electron.WebContents, raw: string): Promise<void> {
  const text = (raw || '').trim().slice(0, 80)
  if (!text) return
  const isJa = /[぀-ヿ㐀-鿿]/.test(text)
  const out: {
    wiki?: { title: string; extract: string; thumb?: string; url?: string }
    dict?: { pos: string; def: string }[]
  } = {}
  // 日本語Wikipedia優先 → 無ければ英語
  for (const lang of ['ja', 'en']) {
    if (out.wiki) break
    try {
      const r = await fetch(
        `https://${lang}.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(text)}`,
        { headers: { accept: 'application/json' } }
      )
      if (r.ok) {
        const j = (await r.json()) as {
          title?: string
          extract?: string
          thumbnail?: { source?: string }
          content_urls?: { desktop?: { page?: string } }
        }
        if (j.extract) {
          out.wiki = {
            title: j.title || text,
            extract: j.extract,
            thumb: j.thumbnail?.source,
            url: j.content_urls?.desktop?.page
          }
        }
      }
    } catch {
      /* try next */
    }
  }
  if (!isJa) {
    try {
      const word = text.split(/\s+/)[0].replace(/[^a-zA-Z'-]/g, '')
      if (word) {
        const r2 = await fetch(`https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(word)}`)
        if (r2.ok) {
          const arr = (await r2.json()) as {
            meanings?: { partOfSpeech?: string; definitions?: { definition?: string }[] }[]
          }[]
          const defs: { pos: string; def: string }[] = []
          for (const e of arr) {
            for (const m of e.meanings || []) {
              for (const d of (m.definitions || []).slice(0, 2)) {
                if (d.definition) defs.push({ pos: m.partOfSpeech || '', def: d.definition })
                if (defs.length >= 4) break
              }
              if (defs.length >= 4) break
            }
            if (defs.length >= 4) break
          }
          if (defs.length) out.dict = defs
        }
      }
    } catch {
      /* ignore */
    }
  }
  try {
    await contents.executeJavaScript(
      `window.__sbLookupShow && window.__sbLookupShow(${JSON.stringify(out)})`
    )
  } catch {
    /* ignore */
  }
}
electron.app.on('web-contents-created', (_e, contents) => {
  contents.on('will-attach-webview', (_evt, webPreferences, params) => {
    delete webPreferences.preload
    webPreferences.nodeIntegration = false
    webPreferences.contextIsolation = true
    webPreferences.sandbox = true
    webPreferences.webSecurity = true
    webPreferences.backgroundThrottling = false
    if (params.src && !isSafeNavUrl(params.src)) params.src = 'about:blank'
  })
  contents.setMaxListeners(30)
  try {
    contents.setWebRTCIPHandlingPolicy(privacy.webrtcProtect ? 'disable_non_proxied_udp' : 'default')
  } catch {
    /* ignore */
  }
  contents.setWindowOpenHandler(({ url, disposition }) => {
    if (auroraActive && contents.getType() === 'webview' && disposition === 'background-tab') {
      return { action: 'deny' }
    }
    if (urlIsMalicious(url)) {
      reportBlocked('malware', url)
      return { action: 'deny' }
    }
    // OAuth/ログインのポップアップは、webview ではプロバイダ側にブロックされるため
    // 本物のウィンドウ(BrowserWindow)として開く。セッションは opener と共有されるので
    // ログイン後の Cookie はそのままタブ側にも反映される。
    if (isAuthPopupUrl(url)) {
      return {
        action: 'allow',
        overrideBrowserWindowOptions: {
          width: 520,
          height: 680,
          autoHideMenuBar: true,
          webPreferences: { nodeIntegration: false, contextIsolation: true }
        }
      }
    }
    if (isSafeNavUrl(url)) {
      mainWindow?.webContents.send('open-in-new-tab', url)
    }
    return { action: 'deny' }
  })
  contents.on('will-navigate', (evt, url) => {
    if (contents.getType() !== 'webview') return
    if (/^(file|chrome|devtools|view-source):/i.test(url)) {
      evt.preventDefault()
      return
    }
    if (urlIsMalicious(url)) {
      evt.preventDefault()
      reportBlocked('malware', url)
      return
    }
    // Googleなどのログインは埋め込みwebviewだと「安全でないブラウザ」と拒否されるため、
    // タブ内遷移を中止して本物のウィンドウで開く。
    if (isInTabBlockedLogin(url)) {
      evt.preventDefault()
      openAuthWindow(url, contents)
    }
  })
  contents.on('context-menu', (_evt, params) => {
    if (contents.getType() === 'webview') buildContextMenu(contents, params)
    else if (params.isEditable || params.selectionText) buildEditContextMenu(params)
  })
  if (contents.getType() === 'webview') {
    contents.on('media-started-playing', acquirePowerSave)
    contents.on('media-paused', releasePowerSave)
    contents.on('destroyed', releasePowerSave)
    contents.on('before-input-event', (evt, input) => {
      if (!auroraActive || input.type !== 'keyDown') return
      const id = auroraKeyId(input)
      if (!id) return
      evt.preventDefault()
      mainWindow?.webContents.send('aurora-key', id)
    })
    contents.on('app-command', (evt, cmd) => {
      if (!auroraActive) return
      if (cmd === 'browser-backward') {
        evt.preventDefault()
        mainWindow?.webContents.send('aurora-key', 'back')
      } else if (cmd === 'browser-forward') {
        evt.preventDefault()
        mainWindow?.webContents.send('aurora-key', 'forward')
      }
    })
    contents.on('console-message', (...args) => {
      const a0 = args[0]
      let message = ''
      if (a0 && typeof a0 === 'object' && typeof a0.message === 'string') message = a0.message
      else if (typeof args[2] === 'string') message = args[2]
      if (message.startsWith('__AURORA_MOUSE__:')) {
        if (auroraActive) mainWindow?.webContents.send('aurora-mouse', message.slice(17))
      } else if (message.startsWith('__SB_NOTE_DEL__:')) {
        mainWindow?.webContents.send('sb-note-del', message.slice('__SB_NOTE_DEL__:'.length))
      } else if (message.startsWith('__SB_NOTE__:')) {
        mainWindow?.webContents.send('sb-note', message.slice('__SB_NOTE__:'.length))
      } else if (message.startsWith('__SB_LOOKUP__:')) {
        void doLookup(contents, message.slice('__SB_LOOKUP__:'.length))
      }
    })
  }
})
let auroraActive = false
electron.ipcMain.handle('aurora:setActive', (_e, v) => {
  auroraActive = !!v
})
electron.ipcMain.handle('webview:setThrottle', (_e, id, throttle) => {
  try {
    const wc = electron.webContents.fromId(id)
    if (wc && !wc.isDestroyed()) wc.setBackgroundThrottling(!!throttle)
  } catch {
    /* ignore */
  }
})
function auroraKeyId(input) {
  // Ctrl 系(modifier付き)を先に判定
  if (input.control && (input.key === 'k' || input.key === 'K')) return 'cmdk'
  if (input.control && input.shift && (input.key === 't' || input.key === 'T')) return 'reopenTab'
  if (!input.alt) return null
  switch (input.key) {
    case 'ArrowLeft':
      return 'back'
    case 'ArrowRight':
      return 'forward'
    case 'r':
    case 'R':
      return 'reload'
    case 't':
    case 'T':
      return 'newTab'
    case 'n':
    case 'N':
      return 'secretTab'
    case 'w':
    case 'W':
      return 'closeTab'
    case 'b':
    case 'B':
      return 'toggleBar'
    case 'q':
    case 'Q':
      return 'radial'
    case 'l':
    case 'L':
      return 'focusSearch'
    default:
      return null
  }
}
let psbId = -1
let mediaPlaying = 0
function acquirePowerSave() {
  mediaPlaying++
  if (psbId === -1 || !electron.powerSaveBlocker.isStarted(psbId)) {
    psbId = electron.powerSaveBlocker.start('prevent-app-suspension')
  }
}
function releasePowerSave() {
  mediaPlaying = Math.max(0, mediaPlaying - 1)
  if (mediaPlaying === 0 && psbId !== -1 && electron.powerSaveBlocker.isStarted(psbId)) {
    electron.powerSaveBlocker.stop(psbId)
    psbId = -1
  }
}
function buildEditContextMenu(params) {
  const menu = new electron.Menu()
  const add = (opts) => menu.append(new electron.MenuItem(opts))
  const sel = params.selectionText?.trim()
  if (params.isEditable) {
    add({ role: 'undo', label: '元に戻す' })
    add({ role: 'redo', label: 'やり直し' })
    add({ type: 'separator' })
    add({ role: 'cut', label: '切り取り', enabled: !!sel })
  }
  add({ role: 'copy', label: 'コピー', enabled: !!sel })
  if (params.isEditable) {
    add({ role: 'paste', label: '貼り付け' })
  }
  add({ type: 'separator' })
  add({ role: 'selectAll', label: 'すべて選択' })
  if (mainWindow) menu.popup({ window: mainWindow })
}
function searchUrl(q) {
  return 'https://duckduckgo.com/?q=' + encodeURIComponent(q)
}
function translateUrl(text) {
  return 'https://translate.google.com/?sl=auto&tl=ja&text=' + encodeURIComponent(text) + '&op=translate'
}
function buildContextMenu(contents, params) {
  const menu = new electron.Menu()
  const add = (opts) => menu.append(new electron.MenuItem(opts))
  const sel = params.selectionText?.trim()
  const openTab = (url) => mainWindow?.webContents.send('open-in-new-tab', url)
  if (params.linkURL) {
    add({ label: 'リンクを新しいタブで開く', click: () => openTab(params.linkURL) })
    add({ label: 'リンクのURLをコピー', click: () => electron.clipboard.writeText(params.linkURL) })
    add({ type: 'separator' })
  }
  if (params.mediaType === 'image' && params.srcURL) {
    add({ label: '画像を新しいタブで開く', click: () => openTab(params.srcURL) })
    add({ label: '画像のURLをコピー', click: () => electron.clipboard.writeText(params.srcURL) })
    add({ label: '画像を保存…', click: () => contents.downloadURL(params.srcURL) })
    add({ type: 'separator' })
  }
  if (sel) {
    const short = sel.length > 20 ? sel.slice(0, 20) + '…' : sel
    add({ role: 'copy', label: 'コピー' })
    add({ label: `「${short}」をWeb検索`, click: () => openTab(searchUrl(sel)) })
    add({ label: `「${short}」を翻訳`, click: () => openTab(translateUrl(sel)) })
    add({ type: 'separator' })
  }
  if (params.isEditable) {
    add({ role: 'cut', label: '切り取り' })
    add({ role: 'copy', label: 'コピー' })
    add({ role: 'paste', label: '貼り付け' })
    add({ role: 'selectAll', label: 'すべて選択' })
    add({ type: 'separator' })
  }
  add({ label: '戻る', enabled: contents.navigationHistory.canGoBack(), click: () => contents.navigationHistory.goBack() })
  add({ label: '進む', enabled: contents.navigationHistory.canGoForward(), click: () => contents.navigationHistory.goForward() })
  add({ label: '再読み込み', click: () => contents.reload() })
  add({ type: 'separator' })
  add({ label: 'このページのURLをコピー', click: () => electron.clipboard.writeText(params.pageURL) })
  add({ label: 'ページのURLを新しいタブで開く', click: () => openTab(params.pageURL) })
  add({ type: 'separator' })
  add({ label: '開発者ツールを表示', click: () => contents.openDevTools({ mode: 'detach' }) })
  if (mainWindow) menu.popup({ window: mainWindow })
}
function setupAppMenu() {
  const menu = electron.Menu.buildFromTemplate([
    {
      label: '編集',
      submenu: [
        { role: 'undo', label: '元に戻す' },
        { role: 'redo', label: 'やり直し' },
        { type: 'separator' },
        { role: 'cut', label: '切り取り' },
        { role: 'copy', label: 'コピー' },
        { role: 'paste', label: '貼り付け' },
        { role: 'selectAll', label: 'すべて選択' }
      ]
    },
    {
      label: '表示',
      submenu: [
        { role: 'zoomIn', label: '拡大' },
        { role: 'zoomOut', label: '縮小' },
        { role: 'resetZoom', label: '等倍' },
        { type: 'separator' },
        { role: 'togglefullscreen', label: '全画面表示' },
        { role: 'toggleDevTools', label: '開発者ツール' }
      ]
    }
  ])
  electron.Menu.setApplicationMenu(menu)
}
electron.ipcMain.handle('open-external', (_e, url) => {
  if (!isSafeExternalUrl(url)) {
    console.warn('[open-external] 拒否:', url)
    return false
  }
  return electron.shell.openExternal(url).then(() => true).catch(() => false)
})
electron.ipcMain.handle('window:minimize', () => mainWindow?.minimize())
electron.ipcMain.handle('window:maximize', () => {
  if (!mainWindow) return false
  if (mainWindow.isMaximized()) mainWindow.unmaximize()
  else mainWindow.maximize()
  return mainWindow.isMaximized()
})
electron.ipcMain.handle('window:close', () => mainWindow?.close())
electron.ipcMain.handle('window:isMaximized', () => !!mainWindow?.isMaximized())
electron.ipcMain.handle('browser:isDefault', () => ({
  http: electron.app.isDefaultProtocolClient('http'),
  https: electron.app.isDefaultProtocolClient('https')
}))
electron.ipcMain.handle('browser:setDefault', () => {
  const okHttp = electron.app.setAsDefaultProtocolClient('http')
  const okHttps = electron.app.setAsDefaultProtocolClient('https')
  return { ok: okHttp && okHttps, http: okHttp, https: okHttps }
})
function openIncomingUrl(url) {
  if (url && isSafeNavUrl(url)) mainWindow?.webContents.send('open-in-new-tab', url)
}
function urlFromArgv(argv) {
  return argv.find((a) => /^https?:\/\//i.test(a))
}
electron.ipcMain.handle('data:clear', async (_e, opts) => {
  try {
    const sessions = [electron.session.defaultSession, electron.session.fromPartition('persist:youtube-noblock')]
    for (const s of sessions) {
      if (opts.cache) await s.clearCache()
      const storages = []
      if (opts.cookies) storages.push('cookies')
      if (opts.storage) {
        storages.push('localstorage', 'indexdb', 'websql', 'serviceworkers', 'cachestorage', 'filesystem')
      }
      if (storages.length) await s.clearStorageData({ storages })
    }
    if (opts.history) {
      historyCache = []
      try {
        fs.writeFileSync(historyPath(), '[]', 'utf-8')
      } catch {
        /* ignore */
      }
    }
    return { ok: true }
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) }
  }
})
const DEFAULT_PRIVACY = {
  connection: 'direct',
  proxyRules: '',
  torPort: 9050,
  spoofUA: 'off',
  spoofLang: false,
  webrtcProtect: true,
  dnt: true
}
let privacy = DEFAULT_PRIVACY
const UA_GENERIC = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36'
const UA_TOR = 'Mozilla/5.0 (Windows NT 10.0; rv:115.0) Gecko/20100101 Firefox/115.0'
function uaString() {
  if (privacy.spoofUA === 'generic') return UA_GENERIC
  if (privacy.spoofUA === 'tor') return UA_TOR
  return null
}
function proxyRulesFor(c) {
  if (c.connection === 'tor') return `socks5://127.0.0.1:${c.torPort || 9050}`
  if (c.connection === 'manual') return c.proxyRules.trim()
  return ''
}
function targetSessions() {
  return [
    electron.session.defaultSession,
    electron.session.fromPartition(YT_PARTITION),
    electron.session.fromPartition(SECRET_PARTITION)
  ]
}
async function applyPrivacy() {
  for (const s of targetSessions()) {
    try {
      if (privacy.connection === 'system') await s.setProxy({ mode: 'system' })
      else if (privacy.connection === 'direct') await s.setProxy({ mode: 'direct' })
      else await s.setProxy({ proxyRules: proxyRulesFor(privacy) })
    } catch (err) {
      console.error('[privacy] setProxy 失敗:', err)
    }
  }
  for (const wc of electron.webContents.getAllWebContents()) {
    try {
      wc.setWebRTCIPHandlingPolicy(privacy.webrtcProtect ? 'disable_non_proxied_udp' : 'default')
    } catch {
      /* ignore */
    }
  }
}
const DENIED_PERMISSIONS = new Set([
  'geolocation',
  'usb',
  'serial',
  'hid',
  'bluetooth',
  'midiSysex',
  'idle-detection',
  'openExternal'
])
function installPermissionHandlers(s) {
  s.setPermissionRequestHandler((_wc, permission, cb) => {
    cb(!DENIED_PERMISSIONS.has(permission))
  })
  s.setPermissionCheckHandler((_wc, permission) => !DENIED_PERMISSIONS.has(permission))
  s.setDevicePermissionHandler(() => false)
}
function installHeaderHook(s) {
  s.webRequest.onBeforeSendHeaders((details, cb) => {
    const h = details.requestHeaders
    const ua = uaString()
    if (ua) h['User-Agent'] = ua
    if (privacy.spoofLang) h['Accept-Language'] = 'en-US,en;q=0.9'
    if (privacy.dnt) h['DNT'] = '1'
    cb({ requestHeaders: h })
  })
}
electron.ipcMain.handle('privacy:test', () => {
  return new Promise((resolve) => {
    let data = ''
    let done = false
    const finish = (r) => {
      if (done) return
      done = true
      resolve(r)
    }
    try {
      const req = electron.net.request({
        url: 'https://check.torproject.org/api/ip',
        session: electron.session.defaultSession
      })
      const to = setTimeout(() => {
        try {
          req.abort()
        } catch {
          /* ignore */
        }
        finish({ ok: false, error: 'タイムアウト(プロキシ/Torが応答しません)' })
      }, 12e3)
      req.on('response', (res) => {
        res.on('data', (c) => (data += c.toString()))
        res.on('end', () => {
          clearTimeout(to)
          try {
            const j = JSON.parse(data)
            finish({ ok: true, ip: j.IP, isTor: !!j.IsTor })
          } catch {
            finish({ ok: true, ip: data.slice(0, 40) })
          }
        })
      })
      req.on('error', (e) => {
        clearTimeout(to)
        finish({ ok: false, error: e.message })
      })
      req.end()
    } catch (e) {
      finish({ ok: false, error: e instanceof Error ? e.message : String(e) })
    }
  })
})
electron.ipcMain.handle('privacy:get', () => privacy)
electron.ipcMain.handle('privacy:set', async (_e, cfg) => {
  privacy = { ...privacy, ...cfg }
  writePrefs({ ...readPrefs(), privacy })
  await applyPrivacy()
  return { ok: true }
})
const DEFAULT_GUARD = { enabled: true, blockMalware: true, guardDownloads: true }
let guard = DEFAULT_GUARD
let malwareHosts = new Set()
let blockedCount = 0
const BLOCKLIST_URLS = [
  'https://raw.githubusercontent.com/blocklistproject/Lists/master/phishing.txt',
  'https://raw.githubusercontent.com/blocklistproject/Lists/master/malware.txt'
]
function blocklistCachePath() {
  return path.join(electron.app.getPath('userData'), 'malware-hosts.json')
}
function parseHostsList(text, into) {
  for (const line of text.split('\n')) {
    const l = line.trim()
    if (!l || l.startsWith('#')) continue
    const parts = l.split(/\s+/)
    const host = (parts.length > 1 ? parts[1] : parts[0]).toLowerCase()
    if (host && host.includes('.') && host !== '0.0.0.0' && host !== 'localhost') into.add(host)
  }
}
async function loadBlocklists() {
  if (!guard.enabled || !guard.blockMalware) return
  try {
    const raw = JSON.parse(fs.readFileSync(blocklistCachePath(), 'utf-8'))
    if (raw.ts && Date.now() - raw.ts < 864e5 && Array.isArray(raw.hosts)) {
      malwareHosts = new Set(raw.hosts)
      return
    }
  } catch {
    /* ignore */
  }
  const set = new Set()
  await Promise.all(
    BLOCKLIST_URLS.map(async (u) => {
      try {
        const r = await fetch(u)
        if (r.ok) parseHostsList(await r.text(), set)
      } catch {
        /* ignore */
      }
    })
  )
  if (set.size > 0) {
    malwareHosts = set
    try {
      fs.writeFileSync(blocklistCachePath(), JSON.stringify({ ts: Date.now(), hosts: [...set] }))
    } catch {
      /* ignore */
    }
    console.log('[guard] ブロックリスト読み込み:', set.size, 'ホスト')
  } else {
    try {
      const raw = JSON.parse(fs.readFileSync(blocklistCachePath(), 'utf-8'))
      if (Array.isArray(raw.hosts)) malwareHosts = new Set(raw.hosts)
    } catch {
      /* ignore */
    }
  }
}
function hostIsMalicious(host) {
  if (!host || malwareHosts.size === 0) return false
  host = host.toLowerCase()
  if (malwareHosts.has(host)) return true
  const parts = host.split('.')
  for (let i = 1; i < parts.length - 1; i++) {
    if (malwareHosts.has(parts.slice(i).join('.'))) return true
  }
  return false
}
function urlIsMalicious(url) {
  if (!guard.enabled || !guard.blockMalware) return false
  try {
    return hostIsMalicious(new URL(url).hostname)
  } catch {
    return false
  }
}
function reportBlocked(type, detail) {
  blockedCount++
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('security:blocked', { type, detail })
  }
}
const DANGEROUS_EXT = /\.(exe|scr|bat|cmd|com|pif|msi|jse?|vbe?|wsf?|wsh|ps1|jar|reg|hta|cpl|msc|lnk|gadget|inf|application|appref-ms)$/i
let dlSeq = 0
function uniqueDownloadPath(dir, name) {
  const dot = name.lastIndexOf('.')
  const base = dot > 0 ? name.slice(0, dot) : name
  const ext = dot > 0 ? name.slice(dot) : ''
  let p = path.join(dir, name)
  let i = 1
  while (fs.existsSync(p)) p = path.join(dir, `${base} (${i++})${ext}`)
  return p
}
function installDownloads(s) {
  s.on('will-download', (e, item) => {
    const name = item.getFilename()
    if (guard.enabled && guard.guardDownloads && DANGEROUS_EXT.test(name)) {
      const choice = electron.dialog.showMessageBoxSync(mainWindow, {
        type: 'warning',
        buttons: ['ブロック', '許可してダウンロード'],
        defaultId: 0,
        cancelId: 0,
        title: '危険な可能性のあるファイル',
        message: `「${name}」は実行可能ファイルの可能性があります。`,
        detail: '提供元を信頼できない場合はブロックしてください。'
      })
      if (choice === 0) {
        e.preventDefault()
        reportBlocked('download', name)
        return
      }
    }
    const savePath = uniqueDownloadPath(electron.app.getPath('downloads'), name)
    item.setSavePath(savePath)
    const id = ++dlSeq
    const send = (kind, extra) => mainWindow?.webContents.send('download:event', { kind, id, ...extra })
    send('start', { filename: name, url: item.getURL(), total: item.getTotalBytes(), path: savePath })
    item.on('updated', (_ev, state) => {
      send('progress', {
        received: item.getReceivedBytes(),
        total: item.getTotalBytes(),
        state,
        paused: item.isPaused()
      })
    })
    item.once('done', (_ev, state) => send('done', { state, path: savePath }))
  })
}
electron.ipcMain.handle('dl:openFile', (_e, p) => electron.shell.openPath(p))
electron.ipcMain.handle('dl:openFolder', (_e, p) => {
  electron.shell.showItemInFolder(p)
  return true
})
electron.ipcMain.handle('media:saveScreenshot', (_e, dataUrl) => {
  try {
    const img = electron.nativeImage.createFromDataURL(dataUrl)
    const file = uniqueDownloadPath(electron.app.getPath('downloads'), `screenshot-${Date.now()}.png`)
    fs.writeFileSync(file, img.toPNG())
    electron.clipboard.writeImage(img)
    return { ok: true, path: file }
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) }
  }
})
electron.ipcMain.handle('media:getScreenSource', async () => {
  try {
    const sources = await electron.desktopCapturer.getSources({ types: ['screen'] })
    const s = sources[0]
    return s ? { id: s.id, name: s.name } : null
  } catch {
    return null
  }
})
electron.ipcMain.handle('media:saveRecording', (_e, buf) => {
  try {
    const file = uniqueDownloadPath(electron.app.getPath('downloads'), `recording-${Date.now()}.webm`)
    fs.writeFileSync(file, Buffer.from(buf))
    return { ok: true, path: file }
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) }
  }
})
electron.ipcMain.handle('security:getGuard', () => ({ ...guard, hosts: malwareHosts.size, blocked: blockedCount }))
electron.ipcMain.handle('security:setGuard', async (_e, cfg) => {
  guard = { ...guard, ...cfg }
  writePrefs({ ...readPrefs(), guard })
  await loadBlocklists()
  return { ok: true }
})
electron.ipcMain.handle('notify:show', (_e, opts) => {
  if (!electron.Notification.isSupported()) return false
  new electron.Notification({ title: opts.title, body: opts.body || '' }).show()
  return true
})
const gotLock = electron.app.requestSingleInstanceLock()
if (!gotLock) {
  electron.app.quit()
} else {
  electron.app.on('second-instance', (_e, argv) => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore()
      mainWindow.focus()
    }
    openIncomingUrl(urlFromArgv(argv))
  })
  electron.app.on('open-url', (e, url) => {
    e.preventDefault()
    openIncomingUrl(url)
  })
  electron.app.whenReady().then(async () => {
    await loadWidevine()
    const prefs0 = readPrefs()
    const savedPrivacy = prefs0.privacy
    if (savedPrivacy && typeof savedPrivacy === 'object') {
      privacy = { ...DEFAULT_PRIVACY, ...savedPrivacy }
    }
    const savedGuard = prefs0.guard
    if (savedGuard && typeof savedGuard === 'object') {
      guard = { ...DEFAULT_GUARD, ...savedGuard }
    }
    for (const s of targetSessions()) {
      installHeaderHook(s)
      installDownloads(s)
      installPermissionHandlers(s)
    }
    // 文字起こし用: getDisplayMedia で画面+システム音声(loopback)を自動許可(ピッカー無し)。
    // 旧 getUserMedia(desktop) はElectron 37でクラッシュ要因になるため公式APIに移行。
    try {
      electron.session.defaultSession.setDisplayMediaRequestHandler(
        (_request, callback) => {
          electron.desktopCapturer
            .getSources({ types: ['screen'] })
            .then((sources) => callback({ video: sources[0], audio: 'loopback' }))
            .catch(() => callback({}))
        },
        { useSystemPicker: false }
      )
    } catch {
      /* 古いElectronでは未対応 */
    }
    setupAppMenu()
    // ウィンドウを最優先で表示(広告ブロッカー等の初期化がハングしても画面は出す)
    createWindow()
    // 自作YouTubeフロントエンドのローカル配信を開始(localhost:8123)
    startLocalSite()
    // 重い初期化は背後で(awaitしない)
    void setupAdblocker()
    void restoreExtensions()
    void applyPrivacy()
    void loadBlocklists()
    const initialUrl = urlFromArgv(process.argv)
    if (initialUrl) {
      mainWindow?.webContents.once('did-finish-load', () => openIncomingUrl(initialUrl))
    }
    electron.app.on('activate', () => {
      if (electron.BrowserWindow.getAllWindows().length === 0) createWindow()
    })
  })
  electron.app.on('window-all-closed', () => {
    stopSttServer()
    if (process.platform !== 'darwin') electron.app.quit()
  })
  electron.app.on('before-quit', () => stopSttServer())
}