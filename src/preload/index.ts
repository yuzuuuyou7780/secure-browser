import { contextBridge, ipcRenderer } from 'electron'

// レンダラに公開する安全なAPI（contextIsolation 前提）
const api = {
  openExternal: (url: string): Promise<void> => ipcRenderer.invoke('open-external', url),
  // 音響設定の読み書き(永続化)
  getAudioSettings: (): Promise<unknown> => ipcRenderer.invoke('audio:get'),
  setAudioSettings: (s: unknown): Promise<boolean> => ipcRenderer.invoke('audio:set', s),
  // 音声プロセッサを webview の全フレーム(クロスオリジンの埋め込みiframe含む)に注入＆適用
  audioInjectAll: (wcId: number, script: string, applyJs: string): Promise<boolean> =>
    ipcRenderer.invoke('audio:injectAll', wcId, script, applyJs),
  // 閲覧履歴
  recordVisit: (v: { url: string; title: string; host: string; ts: number }): Promise<boolean> =>
    ipcRenderer.invoke('history:record', v),
  getHistory: (): Promise<Array<{ url: string; title: string; host: string; ts: number }>> =>
    ipcRenderer.invoke('history:get'),
  clearHistory: (): Promise<boolean> => ipcRenderer.invoke('history:clear'),
  // 任意: ローカルAI(Ollama)で傾向・おすすめを自然文生成
  aiInsight: (report: unknown): Promise<{ ok: boolean; text?: string }> =>
    ipcRenderer.invoke('ai:insight', report),
  aiSummarize: (payload: {
    title?: string
    text?: string
    kind?: string
  }): Promise<{ ok: boolean; text?: string }> => ipcRenderer.invoke('ai:summarize', payload),
  // パスワード保管庫(OS鍵で自動暗号化。マスターパスワード不要)
  vaultSecureAvailable: (): Promise<boolean> => ipcRenderer.invoke('vault:secureAvailable'),
  vaultList: (): Promise<{ ok: boolean; items?: { host: string; username: string }[] }> =>
    ipcRenderer.invoke('vault:list'),
  vaultGet: (
    host: string
  ): Promise<{ ok: boolean; items?: { host: string; username: string; password: string }[] }> =>
    ipcRenderer.invoke('vault:get', host),
  vaultReveal: (host: string, username: string): Promise<{ ok: boolean; password?: string }> =>
    ipcRenderer.invoke('vault:reveal', host, username),
  vaultAdd: (cred: { host: string; username: string; password: string }): Promise<{ ok: boolean }> =>
    ipcRenderer.invoke('vault:add', cred),
  vaultDelete: (host: string, username: string): Promise<{ ok: boolean }> =>
    ipcRenderer.invoke('vault:delete', host, username),
  // メインプロセスからの「新規タブで開け」通知を購読
  onOpenInNewTab: (cb: (url: string) => void): (() => void) => {
    const listener = (_e: unknown, url: string): void => cb(url)
    ipcRenderer.on('open-in-new-tab', listener)
    return () => ipcRenderer.removeListener('open-in-new-tab', listener)
  },
  // 一般設定(テーマ/通知/アカウント/拡張/ユーザースクリプト)の読み書き
  getPrefs: (): Promise<Record<string, unknown>> => ipcRenderer.invoke('prefs:get'),
  setPrefs: (patch: Record<string, unknown>): Promise<boolean> =>
    ipcRenderer.invoke('prefs:set', patch),
  // 通知(ネイティブトースト)
  notify: (opts: { title: string; body?: string }): Promise<boolean> =>
    ipcRenderer.invoke('notify:show', opts),
  // 拡張機能(Chrome拡張)
  extList: (): Promise<{ id: string; name: string; version: string; path: string }[]> =>
    ipcRenderer.invoke('ext:list'),
  extAdd: (): Promise<{
    ok: boolean
    canceled?: boolean
    error?: string
    ext?: { id: string; name: string; version: string; path: string }
  }> => ipcRenderer.invoke('ext:add'),
  extInstallFromStore: (
    input: string
  ): Promise<{
    ok: boolean
    error?: string
    ext?: { id: string; name: string; version: string; path: string }
  }> => ipcRenderer.invoke('ext:installFromStore', input),
  extRemove: (id: string): Promise<{ ok: boolean }> => ipcRenderer.invoke('ext:remove', id),
  // 既定ブラウザ(プロトコルハンドラ)
  browserIsDefault: (): Promise<{ http: boolean; https: boolean }> =>
    ipcRenderer.invoke('browser:isDefault'),
  browserSetDefault: (): Promise<{ ok: boolean; http: boolean; https: boolean }> =>
    ipcRenderer.invoke('browser:setDefault'),
  // プライバシー / 接続(プロキシ・Tor・UA偽装・WebRTC)
  privacyGet: (): Promise<{
    connection: 'direct' | 'system' | 'manual' | 'tor'
    proxyRules: string
    torPort: number
    spoofUA: 'off' | 'generic' | 'tor'
    spoofLang: boolean
    webrtcProtect: boolean
    dnt: boolean
  }> => ipcRenderer.invoke('privacy:get'),
  privacySet: (cfg: Record<string, unknown>): Promise<{ ok: boolean }> =>
    ipcRenderer.invoke('privacy:set', cfg),
  privacyTest: (): Promise<{ ok: boolean; ip?: string; isTor?: boolean; error?: string }> =>
    ipcRenderer.invoke('privacy:test'),
  // セキュリティガード(マルウェア/フィッシング遮断・危険DL警告)
  guardGet: (): Promise<{
    enabled: boolean
    blockMalware: boolean
    guardDownloads: boolean
    hosts: number
    blocked: number
  }> => ipcRenderer.invoke('security:getGuard'),
  guardSet: (cfg: Record<string, unknown>): Promise<{ ok: boolean }> =>
    ipcRenderer.invoke('security:setGuard', cfg),
  onSecurityBlocked: (cb: (info: { type: string; detail: string }) => void): (() => void) => {
    const listener = (_e: unknown, info: { type: string; detail: string }): void => cb(info)
    ipcRenderer.on('security:blocked', listener)
    return () => ipcRenderer.removeListener('security:blocked', listener)
  },
  // スクリーンショット / 録画
  saveScreenshot: (dataUrl: string): Promise<{ ok: boolean; path?: string; error?: string }> =>
    ipcRenderer.invoke('media:saveScreenshot', dataUrl),
  getScreenSource: (): Promise<{ id: string; name: string } | null> =>
    ipcRenderer.invoke('media:getScreenSource'),
  saveRecording: (buf: ArrayBuffer): Promise<{ ok: boolean; path?: string; error?: string }> =>
    ipcRenderer.invoke('media:saveRecording', buf),
  // ダウンロード管理
  onDownloadEvent: (cb: (ev: Record<string, unknown>) => void): (() => void) => {
    const listener = (_e: unknown, ev: Record<string, unknown>): void => cb(ev)
    ipcRenderer.on('download:event', listener)
    return () => ipcRenderer.removeListener('download:event', listener)
  },
  openFile: (path: string): Promise<string> => ipcRenderer.invoke('dl:openFile', path),
  openFolder: (path: string): Promise<boolean> => ipcRenderer.invoke('dl:openFolder', path),
  // ウィンドウ操作(フレームレス)
  windowMinimize: (): Promise<void> => ipcRenderer.invoke('window:minimize'),
  windowMaximize: (): Promise<boolean> => ipcRenderer.invoke('window:maximize'),
  windowClose: (): Promise<void> => ipcRenderer.invoke('window:close'),
  windowIsMaximized: (): Promise<boolean> => ipcRenderer.invoke('window:isMaximized'),
  onMaximizeChange: (cb: (max: boolean) => void): (() => void) => {
    const listener = (_e: unknown, max: boolean): void => cb(max)
    ipcRenderer.on('window:maximized', listener)
    return () => ipcRenderer.removeListener('window:maximized', listener)
  },
  // 閲覧データの消去
  clearData: (opts: {
    cache?: boolean
    cookies?: boolean
    storage?: boolean
    history?: boolean
  }): Promise<{ ok: boolean; error?: string }> => ipcRenderer.invoke('data:clear', opts),
  // Aurora レイアウト: webview にフォーカスがあってもショートカットを効かせるため、
  // メインで before-input-event を横取りして転送する。アクティブ時のみ横取りする。
  setAuroraActive: (v: boolean): Promise<void> => ipcRenderer.invoke('aurora:setActive', v),
  onAuroraKey: (cb: (id: string) => void): (() => void) => {
    const listener = (_e: unknown, id: string): void => cb(id)
    ipcRenderer.on('aurora-key', listener)
    return () => ipcRenderer.removeListener('aurora-key', listener)
  },
  onAuroraMouse: (cb: (payload: string) => void): (() => void) => {
    const listener = (_e: unknown, payload: string): void => cb(payload)
    ipcRenderer.on('aurora-mouse', listener)
    return () => ipcRenderer.removeListener('aurora-mouse', listener)
  },
  // 無音の裏タブを省電力化(CPU削減)。throttle=true で間引きを許可、false で全速維持。
  setWebviewThrottle: (webContentsId: number, throttle: boolean): Promise<void> =>
    ipcRenderer.invoke('webview:setThrottle', webContentsId, throttle),
  // 文字起こし: WAVチャンクをローカルSTTへ中継
  sttTranscribe: (buf: ArrayBuffer): Promise<{ ok: boolean; text?: string; error?: string }> =>
    ipcRenderer.invoke('stt:transcribe', buf),
  // 文字起こしサーバを「会議中だけ」起動/停止(常駐させない)
  sttServerStart: (): Promise<{ ok: boolean; error?: string }> => ipcRenderer.invoke('stt:start'),
  sttServerStop: (): Promise<{ ok: boolean }> => ipcRenderer.invoke('stt:stop'),
  // メモ＆ハイライト: ページからの追加/削除通知
  onSbNote: (cb: (payload: string) => void): (() => void) => {
    const listener = (_e: unknown, payload: string): void => cb(payload)
    ipcRenderer.on('sb-note', listener)
    return () => ipcRenderer.removeListener('sb-note', listener)
  },
  onSbNoteDel: (cb: (payload: string) => void): (() => void) => {
    const listener = (_e: unknown, payload: string): void => cb(payload)
    ipcRenderer.on('sb-note-del', listener)
    return () => ipcRenderer.removeListener('sb-note-del', listener)
  }
}

contextBridge.exposeInMainWorld('api', api)

export type Api = typeof api
