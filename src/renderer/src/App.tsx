import { useEffect, useRef, useState, useCallback } from 'react'
import { YT_ADSKIP_SCRIPT } from './youtube-adskip'
import { YT_H264_SCRIPT } from './youtube-h264'
import { YT_ADBLOCK_SCRIPT } from './youtube-adblock'
import { AUDIO_PROCESSOR_SCRIPT } from './audio-processor'
import { AudioSettings, DEFAULT_AUDIO } from './audio-settings'
import AudioPanel from './AudioPanel'
import Dashboard from './Dashboard'
import SettingsPanel, { Account, DEFAULT_ACCOUNT } from './SettingsPanel'
import ToastHost, { pushToast, notifyPrefs } from './Toast'
import { ThemeSettings, DEFAULT_THEME, applyTheme } from './theme'
import { UserScript, matches, buildInjection } from './userscripts'
import { YtThemeSettings, DEFAULT_YT_THEME, buildYtThemeInjection, buildYtDanmakuInjection } from './youtube-theme'
import { SEARCH_ENGINES, DEFAULT_ENGINE_ID, getEngine } from './searchengines'
import { DEFAULT_BINDINGS, comboFromEvent, comboFromMouse, buildLookup } from './shortcuts'
import BookmarkBar, { Bookmark } from './BookmarkBar'
import BookmarksPanel from './BookmarksPanel'
import DownloadsPanel, { DownloadItem } from './DownloadsPanel'
import AuroraMode from './AuroraMode'
import Mindmap from './Mindmap'
import OutlinePanel from './OutlinePanel'
import CommandPalette from './CommandPalette'
import { SB_NOTES_SCRIPT } from './notes-script'
import { LOOKUP_SCRIPT } from './lookup-script'
import { Transcriber, SttSource } from './transcribe'
import {
  EXTRACT_OUTLINE_JS,
  seekVideoJs,
  scrollHeadingJs,
  PAGE_TEXT_JS,
  TRANSCRIPT_JS,
  OutlineData
} from './outline'

export interface NoteItem {
  text: string
  note: string
  color: string
  ts: number
}
import {
  IconBack,
  IconForward,
  IconReload,
  IconHome,
  IconStar,
  IconShield,
  IconAudio,
  IconChart,
  IconSettings,
  IconMenu,
  IconPlus,
  IconClose,
  IconSearch,
  IconDownload,
  IconCamera,
  IconRecord,
  IconMusic,
  IconPip,
  IconMini,
  IconBookmarkBar,
  IconWinMin,
  IconWinMax,
  IconWinRestore
} from './Icons'

// Aurora モード用: ページ内の中ボタンを検知し、console 経由で main へ通知する。
// window.__sbAurora が true の時だけ作動(通常時の中クリック=新規タブ動作は壊さない)。
const AURORA_MOUSE_SCRIPT = `(()=>{try{
  if(window.__sbAuroraMouseHooked) return; window.__sbAuroraMouseHooked=true;
  var dragging=false, last=0;
  window.addEventListener('mousedown',function(e){
    if(!window.__sbAurora) return;
    if(e.button===1){ e.preventDefault(); dragging=true; console.log('__AURORA_MOUSE__:down:'+e.clientX+','+e.clientY); }
    else if(e.button===3){ e.preventDefault(); console.log('__AURORA_MOUSE__:back'); }
    else if(e.button===4){ e.preventDefault(); console.log('__AURORA_MOUSE__:forward'); }
  },true);
  window.addEventListener('mousemove',function(e){
    if(window.__sbAurora && dragging){ var now=Date.now(); if(now-last>22){ last=now; console.log('__AURORA_MOUSE__:move:'+e.clientX+','+e.clientY); } }
  },true);
  window.addEventListener('mouseup',function(e){
    if(window.__sbAurora && e.button===1 && dragging){ dragging=false; console.log('__AURORA_MOUSE__:up'); }
  },true);
  // 中ボタンの既定動作(リンクを新規タブで開く/オートスクロール)とサイドボタンを抑止
  window.addEventListener('auxclick',function(e){ if(window.__sbAurora && (e.button===1||e.button===3||e.button===4)){ e.preventDefault(); e.stopPropagation(); } },true);
  window.addEventListener('click',function(e){ if(window.__sbAurora && e.button===1){ e.preventDefault(); e.stopPropagation(); } },true);
}catch(e){}})();`

function favicon(url: string): string {
  try {
    return `https://www.google.com/s2/favicons?domain=${new URL(url).hostname}&sz=32`
  } catch {
    return ''
  }
}

interface Tab {
  id: string
  title: string
  url: string // 現在表示中のURL(アドレスバー/タイトル用)
  initialUrl: string // <webview src> に渡す初期URL。これは変更しない（再読込ループ防止）
  partition?: string // 指定時は専用セッション。YouTube等は広告ブロッカー対象外にする
  incognito?: boolean // シークレットタブ(履歴を残さない・メモリ上のみのセッション)
  pinned?: boolean // ピン留め(放射メニューの先頭に固定)
}

// シークレット用のメモリ上セッション(main 側と一致させる)
const SECRET_PARTITION = 'secret'


// YouTube はネットワーク広告ブロックを検知すると真っ白になるため、
// 広告ブロッカーの掛かっていない専用セッションで開き、DOMスキッパーで広告を飛ばす。
// 広告ブロックのコスメティック/ネットワークフィルタでUIや再生が壊れるサイトは
// 「ブロック無し」セッションで開く(YouTube / Spotify など)。
function needsNoBlock(url: string): boolean {
  return /youtube\.com|youtu\.be|spotify\.com/.test(url)
}
const YT_PARTITION = 'persist:youtube-noblock'

// ホーム/既定エンジンは設定で変わるため可変。App が prefs 読込時に更新する。
let homeUrl = SEARCH_ENGINES[DEFAULT_ENGINE_ID].home
let activeEngine = SEARCH_ENGINES[DEFAULT_ENGINE_ID]
export function setBrowserDefaults(engineId: string, customHome: string): void {
  activeEngine = getEngine(engineId)
  homeUrl = customHome.trim() || activeEngine.home
}

// 検索エンジンのショートカット(先頭につけて切替)。例: "yt 猫" → YouTube検索
const ENGINES: Record<string, (q: string) => string> = {
  g: (q) => 'https://www.google.com/search?q=' + encodeURIComponent(q),
  d: (q) => 'https://duckduckgo.com/?q=' + encodeURIComponent(q),
  yt: (q) => 'https://www.youtube.com/results?search_query=' + encodeURIComponent(q),
  w: (q) => 'https://ja.wikipedia.org/w/index.php?search=' + encodeURIComponent(q),
  a: (q) => 'https://www.amazon.co.jp/s?k=' + encodeURIComponent(q),
  gh: (q) => 'https://github.com/search?q=' + encodeURIComponent(q),
  map: (q) => 'https://www.google.com/maps/search/' + encodeURIComponent(q),
  x: (q) => 'https://x.com/search?q=' + encodeURIComponent(q)
}

// 入力が URL か検索語かを判定して、適切な遷移先 URL を返す
function resolveUrl(input: string): string {
  const t = input.trim()
  if (!t) return homeUrl
  // 先頭トークンがエンジンショートカットなら、それで検索
  const sp = t.indexOf(' ')
  if (sp > 0) {
    const head = t.slice(0, sp).toLowerCase()
    const rest = t.slice(sp + 1).trim()
    if (ENGINES[head] && rest) return ENGINES[head](rest)
  }
  // スキーム付き or ドメインっぽいものは URL 扱い
  if (/^https?:\/\//i.test(t)) return t
  if (/^[\w-]+(\.[\w-]+)+(\/.*)?$/.test(t) && !t.includes(' ')) return 'https://' + t
  // それ以外は既定エンジンで検索
  return activeEngine.search(t)
}

let tabCounter = 0
function newTab(url = homeUrl): Tab {
  return {
    id: `tab-${++tabCounter}`,
    title: '新しいタブ',
    url,
    initialUrl: url,
    partition: needsNoBlock(url) ? YT_PARTITION : undefined
  }
}
function newSecretTab(url = homeUrl): Tab {
  return {
    id: `tab-${++tabCounter}`,
    title: 'シークレット',
    url,
    initialUrl: url,
    partition: SECRET_PARTITION,
    incognito: true
  }
}

export default function App(): JSX.Element {
  const [tabs, setTabs] = useState<Tab[]>([newTab()])
  const [activeId, setActiveId] = useState<string>(tabs[0].id)
  const [address, setAddress] = useState<string>(homeUrl)
  const webviewRefs = useRef<Record<string, Electron.WebviewTag | null>>({})
  // イベントリスナ内で最新の activeId を参照するための ref（クロージャの陳腐化対策）
  const activeIdRef = useRef(activeId)
  activeIdRef.current = activeId

  // 音響設定・倍速・パネル開閉
  const [audio, setAudio] = useState<AudioSettings>(DEFAULT_AUDIO)
  const [speed, setSpeed] = useState(1)
  const [panelOpen, setPanelOpen] = useState(false)
  const [dashOpen, setDashOpen] = useState(false)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [menuOpen, setMenuOpen] = useState(false)
  const [bookmarksOpen, setBookmarksOpen] = useState(false)
  const [bmBarOpen, setBmBarOpen] = useState(false)
  const [downloadsOpen, setDownloadsOpen] = useState(false)
  const [downloads, setDownloads] = useState<DownloadItem[]>([])
  const [recording, setRecording] = useState(false)
  const [playingTabs, setPlayingTabs] = useState<Record<string, boolean>>({})
  const [pipOn, setPipOn] = useState(false)
  const [miniOn, setMiniOn] = useState(false)
  const [isMax, setIsMax] = useState(false)
  // Aurora レイアウト(別モード)と、そのタブ別音量/ミュート
  const [auroraOn] = useState(true) // Aurora を唯一のUIにする(デフォルトUIは廃止)
  const auroraOnRef = useRef(auroraOn)
  auroraOnRef.current = auroraOn
  const [tabVol, setTabVol] = useState<Record<string, number>>({})
  const [tabMuted, setTabMuted] = useState<Record<string, boolean>>({})
  const [mindOpen, setMindOpen] = useState(false)
  // 軽量機能: スクラッチパッド / リンクホバー / コマンドパレット / 閉じたタブ復元
  const [scratchOpen, setScratchOpen] = useState(false)
  const [scratchText, setScratchText] = useState('')
  const [hoverUrl, setHoverUrl] = useState('')
  const [cmdkOpen, setCmdkOpen] = useState(false)
  const closedTabsRef = useRef<{ url: string; title: string }[]>([])
  const scratchLoadedRef = useRef(false)
  // リアルタイム文字起こし(会議用)
  const [transcribing, setTranscribing] = useState(false)
  const [sttLines, setSttLines] = useState<string[]>([])
  const [sttStatus, setSttStatus] = useState<'listening' | 'transcribing' | 'error' | 'stopped'>('stopped')
  const [sttSource, setSttSource] = useState<SttSource>('system')
  const sttSourceRef = useRef(sttSource)
  sttSourceRef.current = sttSource
  const transcriberRef = useRef<Transcriber | null>(null)
  // 目次/チャプター + AI要約
  const [outlineOpen, setOutlineOpen] = useState(false)
  const [outlineData, setOutlineData] = useState<OutlineData | null>(null)
  const [summary, setSummary] = useState('')
  const [summaryState, setSummaryState] = useState<'idle' | 'loading' | 'unavailable'>('idle')
  // ページごとのメモ＆ハイライト(URL → ノート配列)
  const [notes, setNotes] = useState<Record<string, NoteItem[]>>({})
  const notesRef = useRef(notes)
  notesRef.current = notes
  // スプリットビュー(1/2/4分割)。panes はペインに割り当てたタブID(空きは undefined)。
  const [splitMode, setSplitMode] = useState<1 | 2 | 4>(1)
  const [panes, setPanes] = useState<(string | undefined)[]>([])
  const [activePane, setActivePane] = useState(0)
  const splitModeRef = useRef(splitMode)
  splitModeRef.current = splitMode
  const activePaneRef = useRef(activePane)
  activePaneRef.current = activePane
  const tabsRef = useRef(tabs)
  tabsRef.current = tabs
  const addressRef = useRef<HTMLInputElement | null>(null)
  const recorderRef = useRef<{ rec: MediaRecorder; stream: MediaStream } | null>(null)

  // 着せ替え / アカウント / 通知 / ユーザースクリプト
  const [theme, setTheme] = useState<ThemeSettings>(DEFAULT_THEME)
  const [account, setAccount] = useState<Account>(DEFAULT_ACCOUNT)
  const [notifyNative, setNotifyNative] = useState(true)
  const [scripts, setScripts] = useState<UserScript[]>([])
  const scriptsRef = useRef(scripts)
  scriptsRef.current = scripts
  const [ytTheme, setYtTheme] = useState<YtThemeSettings>(DEFAULT_YT_THEME)
  const ytThemeRef = useRef(ytTheme)
  ytThemeRef.current = ytTheme

  // 既定の検索エンジン / ホーム / ブックマーク
  const [searchEngineId, setSearchEngineId] = useState(DEFAULT_ENGINE_ID)
  const [homepage, setHomepage] = useState('')
  const [bookmarks, setBookmarks] = useState<Bookmark[]>([])
  const [shortcutBindings, setShortcutBindings] = useState<Record<string, string>>(DEFAULT_BINDINGS)
  const searchEngineRef = useRef(searchEngineId)
  searchEngineRef.current = searchEngineId
  const homepageRef = useRef(homepage)
  homepageRef.current = homepage
  const restoredRef = useRef(false)

  // 起動時に prefs を読み込んで反映
  useEffect(() => {
    window.api.getPrefs().then((p) => {
      if (p.theme) setTheme({ ...DEFAULT_THEME, ...(p.theme as Partial<ThemeSettings>) })
      else applyTheme(DEFAULT_THEME)
      if (p.account) setAccount({ ...DEFAULT_ACCOUNT, ...(p.account as Partial<Account>) })
      if (typeof p.notifyNative === 'boolean') {
        setNotifyNative(p.notifyNative)
        notifyPrefs.native = p.notifyNative
      }
      if (Array.isArray(p.userscripts)) setScripts(p.userscripts as UserScript[])
      if (p.ytTheme) setYtTheme({ ...DEFAULT_YT_THEME, ...(p.ytTheme as Partial<YtThemeSettings>) })
      if (Array.isArray(p.bookmarks)) setBookmarks(p.bookmarks as Bookmark[])
      if (p.notes && typeof p.notes === 'object') setNotes(p.notes as Record<string, NoteItem[]>)
      if (p.sttSource === 'system' || p.sttSource === 'both' || p.sttSource === 'mic') {
        setSttSource(p.sttSource as SttSource)
      }
      if (typeof p.scratch === 'string') {
        setScratchText(p.scratch)
        scratchLoadedRef.current = true
      }
      if (typeof p.uiBookmarkBar === 'boolean') setBmBarOpen(p.uiBookmarkBar)
      if (p.shortcuts && typeof p.shortcuts === 'object') {
        setShortcutBindings({ ...DEFAULT_BINDINGS, ...(p.shortcuts as Record<string, string>) })
      }
      const eng = typeof p.searchEngine === 'string' ? p.searchEngine : DEFAULT_ENGINE_ID
      const home = typeof p.homepage === 'string' ? p.homepage : ''
      setSearchEngineId(eng)
      setHomepage(home)
      setBrowserDefaults(eng, home)

      // 前回のセッション(開いていたタブ)を復元
      const sess = p.session as { urls?: string[]; active?: number } | undefined
      if (sess && Array.isArray(sess.urls)) {
        const urls = sess.urls.filter((u) => typeof u === 'string' && /^https?:/.test(u))
        if (urls.length > 0) {
          const restored = urls.map((u) => newTab(u))
          setTabs(restored)
          const ai = Math.min(Math.max(0, sess.active || 0), restored.length - 1)
          setActiveId(restored[ai].id)
          setAddress(restored[ai].url)
        }
      }
      restoredRef.current = true
    })
  }, [])

  // 開いているタブをセッションとして保存(シークレットは除外)。
  // 初回マウントのデフォルトタブで上書きしないよう、復元判定後のみ保存する。
  useEffect(() => {
    if (!restoredRef.current) return
    const open = tabs.filter((t) => !t.incognito && /^https?:/.test(t.url))
    const urls = open.map((t) => t.url)
    const active = Math.max(0, open.findIndex((t) => t.id === activeId))
    window.api.setPrefs({ session: { urls, active } })
  }, [tabs, activeId])

  const updateSearchEngine = useCallback((id: string) => {
    setSearchEngineId(id)
    setBrowserDefaults(id, homepageRef.current)
    window.api.setPrefs({ searchEngine: id })
  }, [])
  const updateHomepage = useCallback((url: string) => {
    setHomepage(url)
    setBrowserDefaults(searchEngineRef.current, url)
    window.api.setPrefs({ homepage: url })
  }, [])
  const updateBookmarks = useCallback((b: Bookmark[]) => {
    setBookmarks(b)
    window.api.setPrefs({ bookmarks: b })
  }, [])
  const updateShortcuts = useCallback((b: Record<string, string>) => {
    setShortcutBindings(b)
    window.api.setPrefs({ shortcuts: b })
  }, [])

  // 各設定の更新: state更新 + 永続化 + 即時反映
  const updateTheme = useCallback((t: ThemeSettings) => {
    setTheme(t)
    applyTheme(t)
    window.api.setPrefs({ theme: t })
  }, [])
  const updateAccount = useCallback((a: Account) => {
    setAccount(a)
    window.api.setPrefs({ account: a })
  }, [])
  const updateNotifyNative = useCallback((v: boolean) => {
    setNotifyNative(v)
    notifyPrefs.native = v
    window.api.setPrefs({ notifyNative: v })
  }, [])
  const updateScripts = useCallback((s: UserScript[]) => {
    setScripts(s)
    window.api.setPrefs({ userscripts: s })
  }, [])
  const updateYtTheme = useCallback((t: YtThemeSettings) => {
    setYtTheme(t)
    window.api.setPrefs({ ytTheme: t })
    // 開いているYouTubeタブへ即時反映(リロード不要)
    const inj = buildYtThemeInjection(t)
    const dan = buildYtDanmakuInjection(t)
    for (const wv of Object.values(webviewRefs.current)) {
      if (!wv) continue
      try {
        if (/youtube\.com|youtu\.be/.test(wv.getURL())) {
          wv.executeJavaScript(inj).catch(() => {})
          wv.executeJavaScript(dan).catch(() => {})
        }
      } catch {
        /* webview 未準備 */
      }
    }
  }, [])
  // ページ内検索(Ctrl+F)
  const [findOpen, setFindOpen] = useState(false)
  const [findText, setFindText] = useState('')
  // dom-ready 注入時に最新値を参照するための ref
  const audioRef = useRef(audio)
  audioRef.current = audio
  const speedRef = useRef(speed)
  speedRef.current = speed

  const active = tabs.find((t) => t.id === activeId)

  // 起動時に保存済みの音響設定を読み込む
  useEffect(() => {
    window.api.getAudioSettings().then((saved) => {
      if (saved) setAudio({ ...DEFAULT_AUDIO, ...(saved as Partial<AudioSettings>) })
    })
  }, [])

  // 設定変更: stateを更新 → 保存 → アクティブwebviewへ即反映
  const updateAudio = useCallback((s: AudioSettings) => {
    setAudio(s)
    window.api.setAudioSettings(s)
    const wv = webviewRefs.current[activeIdRef.current]
    if (wv) {
      const applyJs = `window.__sbAudio && window.__sbAudio.apply(${JSON.stringify(s)})`
      wv.executeJavaScript(applyJs).catch(() => {})
      // 埋め込みiframe(クロスオリジン動画)にも全フレームへ反映
      try {
        window.api.audioInjectAll(wv.getWebContentsId(), AUDIO_PROCESSOR_SCRIPT, applyJs)
      } catch {
        /* ignore */
      }
    }
  }, [])

  const applySpeed = useCallback((v: number) => {
    setSpeed(v)
    const wv = webviewRefs.current[activeIdRef.current]
    if (wv) {
      wv.executeJavaScript(`window.__sbAudio && window.__sbAudio.setSpeed(${v})`).catch(() => {})
    }
  }, [])

  // Aurora モード: タブ別の音量/ミュートを該当 webview に適用する
  const applyTabAudio = useCallback((id: string, vol: number, muted: boolean) => {
    const wv = webviewRefs.current[id]
    if (!wv) return
    try {
      wv.setAudioMuted(!!muted)
    } catch {
      /* webview 未準備 */
    }
    const v = muted ? 0 : vol
    wv.executeJavaScript(
      `(()=>{try{ if(window.__sbAudio&&window.__sbAudio.setVolume) window.__sbAudio.setVolume(${v}); else document.querySelectorAll('video,audio').forEach(m=>{m.volume=${v}}); }catch(e){}})()`
    ).catch(() => {})
  }, [])

  // オーディオパネルを開いた時、各タブの実際の音量をスライダー初期値に反映する。
  // (常に100%表示のままだと、サイトの実音量より上げてしまい「下げたのに大きくなる」ため)
  useEffect(() => {
    if (!panelOpen) return
    for (const t of tabs) {
      if (tabVol[t.id] !== undefined) continue
      const wv = webviewRefs.current[t.id]
      if (!wv) continue
      wv.executeJavaScript(
        '(window.__sbAudio&&window.__sbAudio.getVolume)?window.__sbAudio.getVolume():1',
        true
      )
        .then((v: unknown) => {
          if (typeof v === 'number' && v >= 0 && v <= 1) {
            setTabVol((prev) => (prev[t.id] !== undefined ? prev : { ...prev, [t.id]: v }))
          }
        })
        .catch(() => {})
    }
  }, [panelOpen]) // eslint-disable-line react-hooks/exhaustive-deps
  const setTabVolume = useCallback(
    (id: string, v: number) => {
      setTabVol((prev) => ({ ...prev, [id]: v }))
      setTabMuted((prev) => (prev[id] ? { ...prev, [id]: false } : prev))
      applyTabAudio(id, v, false)
    },
    [applyTabAudio]
  )
  const toggleTabMute = useCallback(
    (id: string) => {
      setTabMuted((prev) => {
        const nm = !prev[id]
        applyTabAudio(id, tabVol[id] ?? 1, nm)
        return { ...prev, [id]: nm }
      })
    },
    [applyTabAudio, tabVol]
  )

  // リアルタイム文字起こし(会議用)。音声ソースはオプションで切替可能。
  const startTranscriber = useCallback((source: SttSource, clear = true) => {
    const tr = new Transcriber({
      onText: (text) => setSttLines((prev) => [...prev.slice(-200), text]),
      onStatus: (s, detail) => {
        setSttStatus(s)
        if (s === 'error') {
          pushToast({ title: '文字起こしエラー', body: detail || '', kind: 'warn' })
        }
      }
    })
    transcriberRef.current = tr
    if (clear) setSttLines([])
    setTranscribing(true)
    tr.start(source)
  }, [])
  const toggleTranscribe = useCallback(() => {
    if (transcriberRef.current) {
      transcriberRef.current.stop()
      transcriberRef.current = null
      setTranscribing(false)
      return
    }
    startTranscriber(sttSourceRef.current)
  }, [startTranscriber])
  // 音声ソースを切替(相手のみ / 両方 / 自分のみ)。実行中なら取り込み直す。
  const cycleSttSource = useCallback(() => {
    const order: SttSource[] = ['system', 'both', 'mic']
    const next = order[(order.indexOf(sttSourceRef.current) + 1) % order.length]
    setSttSource(next)
    window.api.setPrefs({ sttSource: next })
    if (transcriberRef.current) {
      transcriberRef.current.stop()
      transcriberRef.current = null
      setTimeout(() => startTranscriber(next, false), 300)
    }
  }, [startTranscriber])

  // 目次/チャプターを抽出してパネルを開く
  const openOutline = useCallback(() => {
    const wv = webviewRefs.current[activeIdRef.current]
    setSummary('')
    setSummaryState('idle')
    setOutlineData(null)
    setOutlineOpen(true)
    if (!wv) return
    wv.executeJavaScript(EXTRACT_OUTLINE_JS, true)
      .then((d: unknown) => setOutlineData(d as OutlineData))
      .catch(() => setOutlineData({ chapters: [], heads: [], hasVideo: false, title: '' }))
  }, [])
  const outlineSeek = useCallback((sec: number) => {
    const wv = webviewRefs.current[activeIdRef.current]
    wv?.executeJavaScript(seekVideoJs(sec)).catch(() => {})
  }, [])
  const outlineScroll = useCallback((hi: number) => {
    const wv = webviewRefs.current[activeIdRef.current]
    wv?.executeJavaScript(scrollHeadingJs(hi)).catch(() => {})
  }, [])
  const summarizePage = useCallback(async () => {
    const wv = webviewRefs.current[activeIdRef.current]
    if (!wv) return
    setSummaryState('loading')
    try {
      const url = wv.getURL()
      let text = ''
      let kind = 'page'
      // 動画(YouTube)は字幕(文字起こし)を優先して要約する
      if (/youtube\.com\/watch|youtu\.be\//.test(url)) {
        try {
          text = ((await wv.executeJavaScript(TRANSCRIPT_JS, true)) as string) || ''
        } catch {
          /* 字幕なし */
        }
        if (text) kind = 'transcript'
      }
      if (!text) text = (await wv.executeJavaScript(PAGE_TEXT_JS, true)) as string
      const title = wv.getTitle()
      const res = await window.api.aiSummarize({ title, text, kind })
      if (res.ok && res.text) {
        setSummary(res.text)
        setSummaryState('idle')
      } else {
        setSummaryState('unavailable')
      }
    } catch {
      setSummaryState('unavailable')
    }
  }, [])

  // PiP のトグル(指定タブ or アクティブタブ)。pip() は {on} を返すので状態を反映する。
  const doPip = useCallback((id?: string) => {
    const tid = id || activeIdRef.current
    if (id && id !== activeIdRef.current) setActiveId(id)
    const wv = webviewRefs.current[tid]
    if (!wv) return
    wv.executeJavaScript('window.__sbAudio && window.__sbAudio.pip()', true)
      .then((r: { on?: boolean } | undefined) => setPipOn(!!(r && r.on)))
      .catch(() => {})
  }, [])

  // アプリ内ミニプレイヤーのトグル(指定タブ or アクティブタブ)
  const doMini = useCallback((id?: string) => {
    const tid = id || activeIdRef.current
    if (id && id !== activeIdRef.current) setActiveId(id)
    const wv = webviewRefs.current[tid]
    if (!wv) return
    wv.executeJavaScript('window.__sbAudio && window.__sbAudio.miniplayer()', true)
      .then((r: { on?: boolean } | undefined) => setMiniOn(!!(r && r.on)))
      .catch(() => {})
  }, [])

  // ページ内検索
  const doFind = useCallback((text: string, forward = true) => {
    const wv = webviewRefs.current[activeIdRef.current]
    if (!wv) return
    if (text) wv.findInPage(text, { forward, findNext: false })
    else wv.stopFindInPage('clearSelection')
  }, [])
  const closeFind = useCallback(() => {
    setFindOpen(false)
    const wv = webviewRefs.current[activeIdRef.current]
    if (wv) wv.stopFindInPage('clearSelection')
  }, [])

  const addSecretTab = useCallback((): void => {
    const t = newSecretTab()
    setTabs((prev) => [...prev, t])
    setActiveId(t.id)
    pushToast({
      title: 'シークレットタブ',
      body: '履歴やCookieを残さずに閲覧します。',
      kind: 'info'
    })
  }, [])

  // メインプロセスからの「新規タブで開け」通知
  useEffect(() => {
    const off = window.api.onOpenInNewTab((url) => {
      const t = newTab(url)
      setTabs((prev) => [...prev, t])
      setActiveId(t.id)
      pushToast({ title: '新しいタブで開きました', body: url.slice(0, 60), kind: 'info' })
    })
    return off
  }, [])

  // 再生中インジケータ用のポーリング。
  // webview が実際に音を出しているか(ネイティブ isCurrentlyAudible)を主判定にする。
  // 音が出ていれば動画・音楽問わず確実に検出できる。メディアイベントは補助。
  useEffect(() => {
    const poll = (): void => {
      const results = tabs.map((tab) => {
        const wv = webviewRefs.current[tab.id]
        let playing = false
        try {
          playing = !!(wv && typeof wv.isCurrentlyAudible === 'function' && wv.isCurrentlyAudible())
        } catch {
          /* ignore */
        }
        return [tab.id, playing] as const
      })
      setPlayingTabs((prev) => {
        const next = { ...prev }
        let changed = false
        for (const [id, playing] of results) {
          if (next[id] !== playing) {
            next[id] = playing
            changed = true
          }
        }
        return changed ? next : prev
      })
    }
    const t = setInterval(poll, 2000)
    poll()
    return () => clearInterval(t)
  }, [tabs])

  // 無音の裏タブを自動で間引いてCPUを下げる。
  // アクティブ(表示中) または 音を出している(audible)タブは全速、それ以外は省電力。
  // (再生中タブは throttle されないので音は途切れない)
  const throttleStateRef = useRef<Record<string, boolean>>({})
  useEffect(() => {
    for (const t of tabs) {
      const wv = webviewRefs.current[t.id]
      if (!wv) continue
      // 表示中のペイン or 音を出しているタブは全速、それ以外は省電力
      const keepFull = t.id === activeId || panes.includes(t.id) || !!playingTabs[t.id]
      const desired = !keepFull // true = 間引きを許可
      if (throttleStateRef.current[t.id] === desired) continue
      let wcid: number | undefined
      try {
        wcid = wv.getWebContentsId()
      } catch {
        continue // 未アタッチ
      }
      if (wcid == null) continue
      throttleStateRef.current[t.id] = desired
      window.api.setWebviewThrottle(wcid, desired)
    }
  }, [tabs, activeId, playingTabs, panes])

  // 単画面のときは panes をアクティブタブに同期
  useEffect(() => {
    if (splitMode === 1) setPanes([activeId])
  }, [activeId, splitMode])

  // 分割レイアウトの切替。可能なら既存タブで埋め、足りない分は空きにする。
  const setSplit = useCallback((n: 1 | 2 | 4) => {
    if (n === 1) {
      setSplitMode(1)
      setActivePane(0)
      return
    }
    const ids: (string | undefined)[] = [activeIdRef.current]
    for (const t of tabsRef.current) {
      if (ids.length >= n) break
      if (!ids.includes(t.id)) ids.push(t.id)
    }
    while (ids.length < n) ids.push(undefined)
    setPanes(ids)
    setSplitMode(n)
    setActivePane(0)
  }, [])

  // タブ選択。分割中はフォーカス中のペインのタブを差し替える。
  const selectTab = useCallback((id: string) => {
    setActiveId(id)
    if (splitModeRef.current > 1) {
      setPanes((prev) => prev.map((p, i) => (i === activePaneRef.current ? id : p)))
    }
  }, [])
  const focusPane = useCallback((i: number) => {
    setActivePane(i)
    setPanes((prev) => {
      const pid = prev[i]
      if (pid) setActiveId(pid)
      return prev
    })
  }, [])
  const fillPane = useCallback((i: number) => {
    const t = newTab()
    setTabs((prev) => [...prev, t])
    setPanes((prev) => prev.map((p, k) => (k === i ? t.id : p)))
    setActiveId(t.id)
    setActivePane(i)
  }, [])

  // ペインの矩形(%)を返す
  const paneRect = (i: number, n: number): { left: string; top: string; width: string; height: string } => {
    if (n === 1) return { left: '0%', top: '0%', width: '100%', height: '100%' }
    if (n === 2)
      return i === 0
        ? { left: '0%', top: '0%', width: '50%', height: '100%' }
        : { left: '50%', top: '0%', width: '50%', height: '100%' }
    const col = i % 2
    const row = Math.floor(i / 2)
    return { left: col ? '50%' : '0%', top: row ? '50%' : '0%', width: '50%', height: '50%' }
  }

  // ウィンドウ最大化状態の同期(フレームレスのボタン用)
  useEffect(() => {
    window.api.windowIsMaximized().then(setIsMax)
    return window.api.onMaximizeChange(setIsMax)
  }, [])

  // スクラッチパッド: 入力を少し遅延して保存(過剰なIPC/書込みを防ぐ)
  useEffect(() => {
    if (!scratchLoadedRef.current) {
      scratchLoadedRef.current = true
      return
    }
    const t = setTimeout(() => window.api.setPrefs({ scratch: scratchText }), 500)
    return () => clearTimeout(t)
  }, [scratchText])

  // メモ＆ハイライト: ページからの追加/削除を購読して URL 単位で保存
  useEffect(() => {
    const saveNotes = (next: Record<string, NoteItem[]>): void => {
      setNotes(next)
      window.api.setPrefs({ notes: next })
    }
    const offAdd = window.api.onSbNote((payload) => {
      try {
        const o = JSON.parse(payload) as { url: string } & NoteItem
        if (!o.url || !o.text) return
        const cur = notesRef.current[o.url] || []
        if (cur.some((n) => n.text === o.text && n.note === o.note)) return
        saveNotes({ ...notesRef.current, [o.url]: [...cur, { text: o.text, note: o.note, color: o.color, ts: o.ts }] })
      } catch {
        /* ignore */
      }
    })
    const offDel = window.api.onSbNoteDel((payload) => {
      try {
        const o = JSON.parse(payload) as { url: string; text: string }
        const cur = notesRef.current[o.url]
        if (!cur) return
        const next = cur.filter((n) => n.text !== o.text)
        const map = { ...notesRef.current }
        if (next.length) map[o.url] = next
        else delete map[o.url]
        saveNotes(map)
      } catch {
        /* ignore */
      }
    })
    return () => {
      offAdd()
      offDel()
    }
  }, [])

  // Aurora モードの ON/OFF を全 webview に伝える(中ボタン→放射メニューの有効化)
  useEffect(() => {
    for (const wv of Object.values(webviewRefs.current)) {
      if (!wv) continue
      try {
        wv.executeJavaScript(`window.__sbAurora=${auroraOn}`).catch(() => {})
      } catch {
        /* 未準備 */
      }
    }
  }, [auroraOn])

  // セキュリティガードがブロックしたときの通知
  useEffect(() => {
    const off = window.api.onSecurityBlocked((info) => {
      pushToast({
        title: info.type === 'download' ? '危険なダウンロードを停止' : '危険なサイトをブロック',
        body: info.detail.slice(0, 70),
        kind: 'warn'
      })
    })
    return off
  }, [])

  // ダウンロードの進捗を購読してリストに反映
  useEffect(() => {
    const off = window.api.onDownloadEvent((ev) => {
      const id = ev.id as number
      if (ev.kind === 'start') {
        setDownloads((prev) => [
          {
            id,
            filename: ev.filename as string,
            url: ev.url as string,
            path: ev.path as string,
            total: (ev.total as number) || 0,
            received: 0,
            state: 'progressing'
          },
          ...prev
        ])
        setDownloadsOpen(true)
      } else if (ev.kind === 'progress') {
        setDownloads((prev) =>
          prev.map((d) =>
            d.id === id
              ? { ...d, received: (ev.received as number) || 0, total: (ev.total as number) || d.total }
              : d
          )
        )
      } else if (ev.kind === 'done') {
        const state = ev.state as DownloadItem['state']
        setDownloads((prev) => prev.map((d) => (d.id === id ? { ...d, state, path: ev.path as string } : d)))
        pushToast({
          title: state === 'completed' ? 'ダウンロード完了' : 'ダウンロード終了',
          body: String(ev.path || '').split(/[\\/]/).pop(),
          kind: state === 'completed' ? 'success' : 'warn'
        })
      }
    })
    return off
  }, [])

  // スクリーンショット(アクティブなページを撮影 → ダウンロードフォルダ保存 + クリップボード)
  const takeScreenshot = useCallback(async () => {
    const wv = webviewRefs.current[activeIdRef.current]
    if (!wv) return
    try {
      const img = await wv.capturePage()
      const res = await window.api.saveScreenshot(img.toDataURL())
      if (res.ok) {
        pushToast({ title: 'スクショを保存', body: 'クリップボードにもコピーしました', kind: 'success' })
      } else {
        pushToast({ title: 'スクショ失敗', body: res.error, kind: 'error' })
      }
    } catch {
      pushToast({ title: 'スクショ失敗', kind: 'error' })
    }
  }, [])

  // 画面録画の開始/停止(トグル)
  const toggleRecording = useCallback(async () => {
    if (recorderRef.current) {
      recorderRef.current.rec.stop()
      return
    }
    try {
      const src = await window.api.getScreenSource()
      if (!src) {
        pushToast({ title: '録画できません', body: '画面ソースが取得できませんでした', kind: 'error' })
        return
      }
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        // Electron のデスクトップキャプチャ制約
        video: {
          // @ts-expect-error: chromeMediaSource は標準外
          mandatory: { chromeMediaSource: 'desktop', chromeMediaSourceId: src.id }
        }
      })
      const rec = new MediaRecorder(stream, { mimeType: 'video/webm;codecs=vp9' })
      const chunks: Blob[] = []
      rec.ondataavailable = (e) => {
        if (e.data.size > 0) chunks.push(e.data)
      }
      rec.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop())
        recorderRef.current = null
        setRecording(false)
        const blob = new Blob(chunks, { type: 'video/webm' })
        const buf = await blob.arrayBuffer()
        const res = await window.api.saveRecording(buf)
        if (res.ok) pushToast({ title: '録画を保存', body: '動画(.webm)を保存しました', kind: 'success' })
        else pushToast({ title: '録画の保存に失敗', body: res.error, kind: 'error' })
      }
      rec.start()
      recorderRef.current = { rec, stream }
      setRecording(true)
      pushToast({ title: '録画を開始', body: 'もう一度押すと停止します', kind: 'info' })
    } catch (err) {
      pushToast({ title: '録画できません', body: String(err).slice(0, 60), kind: 'error' })
    }
  }, [])

  // 閉じたタブを復元(runAction より前に定義: TDZ回避)
  const reopenClosedTab = useCallback((): void => {
    const last = closedTabsRef.current.pop()
    if (!last) return
    const t = newTab(last.url)
    setTabs((prev) => [...prev, t])
    setActiveId(t.id)
  }, [])

  // ショートカットの実処理。id ごとに対応する操作を実行する。
  const runAction = useCallback(
    (id: string): void => {
      const wv = webviewRefs.current[activeIdRef.current]
      switch (id) {
        case 'back': wv?.goBack(); break
        case 'forward': wv?.goForward(); break
        case 'reload': wv?.reload(); break
        case 'newTab': {
          const t = newTab()
          setTabs((prev) => [...prev, t])
          setActiveId(t.id)
          break
        }
        case 'closeTab': {
          const cid = activeIdRef.current
          setTabs((prev) => {
            const next = prev.filter((t) => t.id !== cid)
            if (next.length === 0) {
              const t = newTab()
              setActiveId(t.id)
              return [t]
            }
            setActiveId(next[next.length - 1].id)
            return next
          })
          break
        }
        case 'focusAddress':
          addressRef.current?.focus()
          addressRef.current?.select()
          break
        case 'find': setFindOpen(true); break
        case 'secretTab': addSecretTab(); break
        case 'downloads': setDownloadsOpen((v) => !v); break
        case 'screenshot': takeScreenshot(); break
        case 'record': toggleRecording(); break
        case 'pip': doPip(); break
        case 'miniplayer': doMini(); break
        case 'reopenTab': reopenClosedTab(); break
      }
    },
    [addSecretTab, takeScreenshot, toggleRecording, doPip, doMini, reopenClosedTab]
  )

  // 設定可能なショートカットのディスパッチャ。Esc は固定でページ内検索を閉じる。
  useEffect(() => {
    const lookup = buildLookup(shortcutBindings)
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') {
        if (findOpen) closeFind()
        return
      }
      // 入力欄で修飾キーなしの単独キーはタイプ入力として扱い、ショートカットにしない
      const t = e.target as HTMLElement | null
      const editable =
        !!t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)
      if (editable && !e.ctrlKey && !e.metaKey && !e.altKey) return
      const combo = comboFromEvent(e)
      if (!combo) return
      const id = lookup[combo]
      if (id) {
        e.preventDefault()
        runAction(id)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [shortcutBindings, runAction, findOpen, closeFind])

  // マウスのサブボタン(中/サイド)もショートカットとして処理(クローム上で有効)
  useEffect(() => {
    const lookup = buildLookup(shortcutBindings)
    const onMouse = (e: MouseEvent): void => {
      const id = lookup[comboFromMouse(e)]
      if (id) {
        e.preventDefault()
        runAction(id)
      }
    }
    window.addEventListener('mouseup', onMouse)
    return () => window.removeEventListener('mouseup', onMouse)
  }, [shortcutBindings, runAction])

  // アクティブタブが変わったらアドレスバーを同期
  useEffect(() => {
    if (active) setAddress(active.url)
  }, [activeId]) // eslint-disable-line react-hooks/exhaustive-deps

  const navigate = useCallback(
    (input: string) => {
      const url = resolveUrl(input)
      const cur = tabs.find((t) => t.id === activeId)
      const wantPartition = needsNoBlock(url) ? YT_PARTITION : undefined
      // partition は webview 生成時固定なので、必要なセッションが違う場合は新規タブで開く
      if (cur && cur.partition !== wantPartition) {
        const t = newTab(url)
        setTabs((prev) => prev.map((x) => (x.id === activeId ? t : x)))
        setActiveId(t.id)
        setAddress(url)
        return
      }
      const wv = webviewRefs.current[activeId]
      // src 属性ではなく loadURL でナビゲート（src を書き換えると二重読込→ABORTEDになる）
      if (wv) wv.loadURL(url).catch(() => {})
      setAddress(url)
    },
    [activeId, tabs]
  )

  const addTab = (): void => {
    const t = newTab()
    setTabs((prev) => [...prev, t])
    setActiveId(t.id)
  }

  const closeTab = (id: string): void => {
    // 閉じたタブを復元できるよう記録(http/httpsのみ・シークレットは除外)
    const closing = tabs.find((t) => t.id === id)
    if (closing && !closing.incognito && /^https?:/.test(closing.url)) {
      closedTabsRef.current.push({ url: closing.url, title: closing.title })
      if (closedTabsRef.current.length > 30) closedTabsRef.current.shift()
    }
    setTabs((prev) => {
      const next = prev.filter((t) => t.id !== id)
      if (next.length === 0) {
        const t = newTab()
        setActiveId(t.id)
        return [t]
      }
      if (id === activeId) setActiveId(next[next.length - 1].id)
      return next
    })
  }
  // タブのピン留め切替(ピンは先頭へ寄せる)
  const togglePin = useCallback((id: string): void => {
    setTabs((prev) => {
      const t = prev.find((x) => x.id === id)
      if (!t) return prev
      const np = !t.pinned
      const rest = prev.filter((x) => x.id !== id).map((x) => ({ ...x }))
      const updated = { ...t, pinned: np }
      if (np) return [updated, ...rest] // ピン: 先頭へ
      // 解除: ピン群の後ろに戻す
      const firstUnpinned = rest.findIndex((x) => !x.pinned)
      if (firstUnpinned < 0) return [...rest, updated]
      return [...rest.slice(0, firstUnpinned), updated, ...rest.slice(firstUnpinned)]
    })
  }, [])

  // webview のイベントを購読してタブ情報を更新
  const attachWebview = (tab: Tab, el: Electron.WebviewTag | null): void => {
    webviewRefs.current[tab.id] = el
    if (!el || el.dataset.bound) return
    el.dataset.bound = '1'
    // 履歴記録(http/httpsのみ)。main側でURL重複はまとめられる
    const record = (url: string, title: string): void => {
      if (tab.incognito) return // シークレットタブは履歴を残さない
      if (!/^https?:/.test(url)) return
      let host = ''
      try {
        host = new URL(url).hostname
      } catch {
        /* ignore */
      }
      window.api.recordVisit({ url, title: title || '', host, ts: Date.now() })
    }
    el.addEventListener('page-title-updated', (e) => {
      setTabs((prev) => prev.map((t) => (t.id === tab.id ? { ...t, title: e.title } : t)))
      record(el.getURL(), e.title)
    })
    // 再生状態(ネイティブイベント)。♪インジケータの主信号。
    el.addEventListener('media-started-playing', () =>
      setPlayingTabs((p) => ({ ...p, [tab.id]: true }))
    )
    el.addEventListener('media-paused', () => setPlayingTabs((p) => ({ ...p, [tab.id]: false })))
    // リンクにホバー中のURLをステータスバーに表示(アクティブタブのみ)
    el.addEventListener('update-target-url', (e) => {
      if (tab.id === activeIdRef.current) setHoverUrl((e as unknown as { url: string }).url || '')
    })
    const syncUrl = (url: string): void => {
      setTabs((prev) => prev.map((t) => (t.id === tab.id ? { ...t, url } : t)))
      if (tab.id === activeIdRef.current) setAddress(url)
    }
    // リンククリック等での遷移先が、今のセッションと合わない場合は
    // 正しいセッション(YouTube=ブロック無し / その他=ブロック有り)のタブに差し替える。
    // これをしないと、デフォルトセッションのままYouTubeを開いて真っ白になる。
    el.addEventListener('will-navigate', (e) => {
      const wantNoBlock = needsNoBlock(e.url)
      const isNoBlock = tab.partition === YT_PARTITION
      if (wantNoBlock !== isNoBlock) {
        el.stop()
        const t = newTab(e.url)
        setTabs((prev) => prev.map((x) => (x.id === tab.id ? t : x)))
        setActiveId(t.id)
        setAddress(e.url)
      }
    })
    el.addEventListener('did-navigate', (e) => {
      syncUrl(e.url)
      record(e.url, el.getTitle())
    })
    // SPA内のページ遷移（YouTube等）でもアドレスバーを更新
    el.addEventListener('did-navigate-in-page', (e) => {
      if (e.isMainFrame) syncUrl(e.url)
    })
    // 埋め込みiframe(自作YouTube等で動的に生成される動画)が読み込まれたら音声処理を再注入＆適用。
    // SPAは本体ページを再ナビゲートしないため、これが無いと新しいiframeにEQが届かない。
    el.addEventListener('did-frame-finish-load', (e) => {
      if (e.isMainFrame) return
      try {
        window.api.audioInjectAll(
          el.getWebContentsId(),
          AUDIO_PROCESSOR_SCRIPT,
          `window.__sbAudio && (window.__sbAudio.apply(${JSON.stringify(
            audioRef.current
          )}), window.__sbAudio.setSpeed(${speedRef.current}))`
        )
      } catch {
        /* ignore */
      }
    })
    el.addEventListener('dom-ready', () => {
      const u = el.getURL()
      // YouTube は 広告メタ除去(Brave方式) → H.264固定 → DOM広告スキッパー の順に注入
      if (/youtube\.com|youtu\.be/.test(u)) {
        el.executeJavaScript(YT_ADBLOCK_SCRIPT).catch(() => {})
        el.executeJavaScript(YT_H264_SCRIPT).catch(() => {})
        el.executeJavaScript(YT_ADSKIP_SCRIPT).catch(() => {})
        el.executeJavaScript(buildYtThemeInjection(ytThemeRef.current)).catch(() => {})
        el.executeJavaScript(buildYtDanmakuInjection(ytThemeRef.current)).catch(() => {})
      }
      // Aurora 用マウスフック(中ボタン→放射メニュー)を全ページに注入し、現在のモード状態を反映
      el.executeJavaScript(AURORA_MOUSE_SCRIPT).catch(() => {})
      el.executeJavaScript(`window.__sbAurora=${auroraOnRef.current}`).catch(() => {})
      // 選択テキスト → Wikipedia要約＋辞書ポップアップ
      el.executeJavaScript(LOOKUP_SCRIPT).catch(() => {})
      // メモ＆ハイライトを注入し、このURLの保存済みノートを再適用
      el.executeJavaScript(SB_NOTES_SCRIPT)
        .then(() => {
          const saved = notesRef.current[el.getURL()] || []
          if (saved.length) {
            el.executeJavaScript(
              `window.__sbNotes&&window.__sbNotes.load(${JSON.stringify(saved)})`
            ).catch(() => {})
          }
        })
        .catch(() => {})
      // 全ページに音声処理を注入し、現在の設定・倍速を反映
      el.executeJavaScript(AUDIO_PROCESSOR_SCRIPT)
        .then(() =>
          el.executeJavaScript(
            `window.__sbAudio && (window.__sbAudio.apply(${JSON.stringify(
              audioRef.current
            )}), window.__sbAudio.setSpeed(${speedRef.current}))`
          )
        )
        .catch(() => {})
      // 埋め込みiframe(自作YouTube等のクロスオリジン動画)にも全フレーム注入して適用
      try {
        window.api.audioInjectAll(
          el.getWebContentsId(),
          AUDIO_PROCESSOR_SCRIPT,
          `window.__sbAudio && (window.__sbAudio.apply(${JSON.stringify(
            audioRef.current
          )}), window.__sbAudio.setSpeed(${speedRef.current}))`
        )
      } catch {
        /* webview 未準備 */
      }
      // マッチするユーザースクリプト(JS/CSS)を注入
      for (const s of scriptsRef.current) {
        if (s.enabled && matches(s.match, u)) {
          el.executeJavaScript(buildInjection(s)).catch(() => {})
        }
      }
    })
  }

  const wv = webviewRefs.current[activeId]

  // いま再生中のタブと表示タイトル(アクティブ優先、なければ最初に再生中のもの)
  const npTab =
    (active && playingTabs[active.id] ? active : tabs.find((t) => playingTabs[t.id])) || null
  const npTitle = npTab?.title || '再生中'

  // 現在ページがブックマーク済みか
  const isBookmarked = !!active && bookmarks.some((b) => b.url === active.url)
  const toggleBookmark = (): void => {
    if (!active || !/^https?:/.test(active.url)) return
    if (isBookmarked) {
      updateBookmarks(bookmarks.filter((b) => b.url !== active.url))
    } else {
      updateBookmarks([...bookmarks, { url: active.url, title: active.title || active.url }])
      pushToast({ title: 'ブックマークに追加', body: active.title || active.url, kind: 'success' })
    }
  }

  return (
    <div className={'app' + (auroraOn ? ' aurora' : '')}>
      {/* 着せ替え用の背景画像レイヤー(theme.ts が制御) */}
      <div id="sb-bg-layer" className="bg-layer" />
      {/* タブバー */}
      <div className="tabbar">
        {tabs.map((t) => (
          <div
            key={t.id}
            className={'tab' + (t.id === activeId ? ' active' : '') + (t.incognito ? ' incognito' : '')}
            onClick={() => setActiveId(t.id)}
            title={t.url}
          >
            {t.incognito ? (
              <span className="tab-ico tab-mask" title="シークレット">🕶</span>
            ) : /^https?:/.test(t.url) ? (
              <img className="tab-ico" src={favicon(t.url)} alt="" />
            ) : (
              <span className="tab-ico tab-ico-blank" />
            )}
            <span className="tab-title">{t.title}</span>
            <button
              className="tab-close"
              title="タブを閉じる"
              onClick={(e) => {
                e.stopPropagation()
                closeTab(t.id)
              }}
            >
              <IconClose size={13} />
            </button>
          </div>
        ))}
        <button className="tab-add" onClick={addTab} title="新しいタブ">
          <IconPlus size={16} />
        </button>
        {/* ドラッグ可能な余白 + ウィンドウ操作ボタン(フレームレス) */}
        <div className="tabbar-drag" />
        <div className="win-controls">
          <button className="win-btn" onClick={() => window.api.windowMinimize()} title="最小化">
            <IconWinMin size={15} />
          </button>
          <button
            className="win-btn"
            onClick={() => window.api.windowMaximize()}
            title={isMax ? '元に戻す' : '最大化'}
          >
            {isMax ? <IconWinRestore size={14} /> : <IconWinMax size={13} />}
          </button>
          <button className="win-btn win-close" onClick={() => window.api.windowClose()} title="閉じる">
            <IconClose size={15} />
          </button>
        </div>
      </div>

      {/* ツールバー */}
      <div className="toolbar">
        <div className="tb-group">
          <button className="icon-btn" onClick={() => wv?.goBack()} title="戻る">
            <IconBack />
          </button>
          <button className="icon-btn" onClick={() => wv?.goForward()} title="進む">
            <IconForward />
          </button>
          <button className="icon-btn" onClick={() => wv?.reload()} title="再読み込み">
            <IconReload />
          </button>
          <button className="icon-btn" onClick={() => navigate(homeUrl)} title="ホーム">
            <IconHome />
          </button>
        </div>

        <div className="addr-wrap">
          <span className="addr-lead">
            <IconSearch size={15} />
          </span>
          <input
            className="address"
            ref={addressRef}
            value={address}
            onChange={(e) => setAddress(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') navigate(address)
            }}
            placeholder="検索またはURLを入力"
            spellCheck={false}
          />
          <button
            className={'addr-star' + (isBookmarked ? ' on' : '')}
            onClick={toggleBookmark}
            title={isBookmarked ? 'ブックマーク済み' : 'このページをブックマーク'}
          >
            <IconStar size={17} filled={isBookmarked} />
          </button>
        </div>

        <div className="tb-group">
          {recording && (
            <button className="rec-ind" onClick={toggleRecording} title="録画を停止">
              <span className="rec-dot" />
              REC
            </button>
          )}
          <button
            className={'icon-btn' + (panelOpen ? ' on' : '')}
            onClick={() => setPanelOpen((v) => !v)}
            title="オーディオ / 動画設定"
          >
            <IconAudio />
          </button>
          <button
            className={'icon-btn' + (bmBarOpen ? ' on' : '')}
            onClick={() =>
              setBmBarOpen((v) => {
                const nv = !v
                window.api.setPrefs({ uiBookmarkBar: nv })
                return nv
              })
            }
            title="ブックマークバーの表示切替"
          >
            <IconBookmarkBar />
          </button>
          <button
            className="icon-btn"
            onClick={() => setDownloadsOpen((v) => !v)}
            title="ダウンロード (Ctrl+J)"
          >
            <IconDownload />
          </button>
          {npTab && (
            <>
              <button
                className="np-chip"
                onClick={() => setActiveId(npTab.id)}
                title={'再生中: ' + npTitle}
              >
                <IconMusic size={16} />
                <span className="np-title">{npTitle}</span>
              </button>
              <button
                className={'icon-btn' + (pipOn ? ' on' : '')}
                onClick={() => doPip(npTab.id)}
                title="ピクチャーインピクチャ(OS)"
              >
                <IconPip />
              </button>
              <button
                className={'icon-btn' + (miniOn ? ' on' : '')}
                onClick={() => doMini(npTab.id)}
                title="ミニプレイヤー(アプリ内・シークバー付き)"
              >
                <IconMini />
              </button>
            </>
          )}
          <span className="shield-ind" title="広告・トラッカーをブロック中">
            <IconShield size={17} />
          </span>
          <div className="menu-wrap">
            <button
              className={'icon-btn' + (menuOpen ? ' on' : '')}
              onClick={() => setMenuOpen((v) => !v)}
              title="メニュー"
            >
              <IconMenu />
            </button>
            {menuOpen && (
              <>
                <div className="menu-backdrop" onClick={() => setMenuOpen(false)} />
                <div className="menu">
                  <button
                    className="menu-item"
                    onClick={() => {
                      addSecretTab()
                      setMenuOpen(false)
                    }}
                  >
                    <IconShield size={17} /> シークレットタブを開く
                    <span className="menu-kbd">Ctrl+Shift+N</span>
                  </button>
                  <div className="menu-sep" />
                  <button
                    className="menu-item"
                    onClick={() => {
                      setBookmarksOpen((v) => !v)
                      setMenuOpen(false)
                    }}
                  >
                    <IconStar size={17} /> ブックマーク一覧
                  </button>
                  <div className="menu-sep" />
                  <button
                    className="menu-item"
                    onClick={() => {
                      setDownloadsOpen((v) => !v)
                      setMenuOpen(false)
                    }}
                  >
                    <IconDownload size={17} /> ダウンロード
                    <span className="menu-kbd">Ctrl+J</span>
                  </button>
                  <button
                    className="menu-item"
                    onClick={() => {
                      takeScreenshot()
                      setMenuOpen(false)
                    }}
                  >
                    <IconCamera size={17} /> スクリーンショット
                    <span className="menu-kbd">Ctrl+Shift+S</span>
                  </button>
                  <button
                    className="menu-item"
                    onClick={() => {
                      toggleRecording()
                      setMenuOpen(false)
                    }}
                  >
                    <IconRecord size={17} /> {recording ? '録画を停止' : '画面を録画'}
                    <span className="menu-kbd">Ctrl+Shift+E</span>
                  </button>
                  <div className="menu-sep" />
                  <button
                    className="menu-item"
                    onClick={() => {
                      setDashOpen((v) => !v)
                      setMenuOpen(false)
                    }}
                  >
                    <IconChart size={17} /> 傾向とおすすめ / 履歴
                  </button>
                  <button
                    className="menu-item"
                    onClick={() => {
                      setSettingsOpen(true)
                      setMenuOpen(false)
                    }}
                  >
                    <IconSettings size={17} /> 設定
                  </button>
                </div>
              </>
            )}
          </div>
          <button
            className="acct-chip"
            onClick={() => {
              setSettingsOpen(true)
            }}
            title={account.name || 'アカウント'}
            style={{ background: account.color }}
          >
            {account.avatar}
          </button>
        </div>
      </div>

      {/* ブックマークバー(設定で表示切替) */}
      {bmBarOpen && (
        <BookmarkBar
          bookmarks={bookmarks}
          onOpen={(url) => navigate(url)}
          onRemove={(url) => updateBookmarks(bookmarks.filter((b) => b.url !== url))}
        />
      )}

      {/* ページ内検索バー(Ctrl+F) */}
      {findOpen && (
        <div className="findbar">
          <input
            className="find-input"
            autoFocus
            value={findText}
            placeholder="ページ内を検索"
            onChange={(e) => {
              setFindText(e.target.value)
              doFind(e.target.value, true)
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') doFind(findText, !e.shiftKey)
              else if (e.key === 'Escape') closeFind()
            }}
          />
          <button onClick={() => doFind(findText, false)} title="前へ">
            ↑
          </button>
          <button onClick={() => doFind(findText, true)} title="次へ">
            ↓
          </button>
          <button onClick={closeFind} title="閉じる">
            ×
          </button>
        </div>
      )}

      <div className="body">
        {/* ページ表示エリア（タブごとに webview を保持。分割時は各ペインに配置） */}
        <div className="views">
          {tabs.map((t) => {
            const idx = panes.indexOf(t.id)
            const inPane = idx >= 0 && idx < splitMode
            const style = inPane
              ? (() => {
                  const r = paneRect(idx, splitMode)
                  return {
                    display: 'flex',
                    left: r.left,
                    top: r.top,
                    width: r.width,
                    height: r.height,
                    right: 'auto',
                    bottom: 'auto'
                  }
                })()
              : { display: 'none' }
            return (
              <webview
                key={t.id}
                ref={(el) => attachWebview(t, el as unknown as Electron.WebviewTag)}
                src={t.initialUrl}
                partition={t.partition}
                className="webview"
                style={style}
                // @ts-expect-error: webview 属性
                allowpopups="true"
              />
            )
          })}

          {/* 分割時: ペインのヘッダ(フォーカス切替/空き埋め)とアクティブ枠 */}
          {splitMode > 1 &&
            panes.map((pid, i) => {
              const r = paneRect(i, splitMode)
              const tab = pid ? tabs.find((t) => t.id === pid) : undefined
              return (
                <div
                  key={'pane-' + i}
                  className={'pane-frame' + (i === activePane ? ' active' : '')}
                  style={{ left: r.left, top: r.top, width: r.width, height: r.height }}
                >
                  <div className="pane-head" onMouseDown={() => focusPane(i)}>
                    <span className="pane-title">{tab ? tab.title || 'タブ' : '空きペイン'}</span>
                    {!pid && (
                      <button
                        className="pane-fill"
                        onClick={(e) => {
                          e.stopPropagation()
                          fillPane(i)
                        }}
                      >
                        ＋ タブ
                      </button>
                    )}
                  </div>
                </div>
              )
            })}
        </div>

        {dashOpen && (
          <Dashboard
            onOpen={(url) => {
              navigate(url)
              setDashOpen(false)
            }}
            onClose={() => setDashOpen(false)}
          />
        )}

        {bookmarksOpen && (
          <BookmarksPanel
            bookmarks={bookmarks}
            onOpen={(url) => {
              navigate(url)
              setBookmarksOpen(false)
            }}
            onRemove={(url) => updateBookmarks(bookmarks.filter((b) => b.url !== url))}
            onRename={(url, title) =>
              updateBookmarks(bookmarks.map((b) => (b.url === url ? { ...b, title } : b)))
            }
            onSetFolder={(url, folder) =>
              updateBookmarks(
                bookmarks.map((b) => (b.url === url ? { ...b, folder: folder || undefined } : b))
              )
            }
            onClose={() => setBookmarksOpen(false)}
          />
        )}

        {downloadsOpen && (
          <DownloadsPanel
            items={downloads}
            onOpenFile={(p) => window.api.openFile(p)}
            onOpenFolder={(p) => window.api.openFolder(p)}
            onClear={() => setDownloads((prev) => prev.filter((d) => d.state === 'progressing'))}
            onClose={() => setDownloadsOpen(false)}
          />
        )}

        {outlineOpen && (
          <OutlinePanel
            data={outlineData}
            onSeek={outlineSeek}
            onScroll={outlineScroll}
            onSummarize={summarizePage}
            summary={summary}
            summaryState={summaryState}
            onClose={() => setOutlineOpen(false)}
          />
        )}

        {panelOpen && (
          <AudioPanel
            settings={audio}
            onChange={updateAudio}
            speed={speed}
            onSpeed={applySpeed}
            onClose={() => setPanelOpen(false)}
            tabs={tabs.map((t) => ({ id: t.id, title: t.title, url: t.url }))}
            activeId={activeId}
            playingTabs={playingTabs}
            tabVol={tabVol}
            tabMuted={tabMuted}
            setTabVolume={setTabVolume}
            toggleMute={toggleTabMute}
            setActiveId={setActiveId}
          />
        )}

        {settingsOpen && (
          <SettingsPanel
            theme={theme}
            onTheme={updateTheme}
            account={account}
            onAccount={updateAccount}
            notifyNative={notifyNative}
            onNotifyNative={updateNotifyNative}
            scripts={scripts}
            onScripts={updateScripts}
            ytTheme={ytTheme}
            onYtTheme={updateYtTheme}
            searchEngineId={searchEngineId}
            onSearchEngine={updateSearchEngine}
            homepage={homepage}
            onHomepage={updateHomepage}
            shortcuts={shortcutBindings}
            onShortcuts={updateShortcuts}
            onNavigate={(url) => {
              navigate(url)
              setSettingsOpen(false)
            }}
            onClose={() => setSettingsOpen(false)}
          />
        )}
      </div>

      {auroraOn && (
        <AuroraMode
          tabs={tabs.map((t) => ({ id: t.id, title: t.title, url: t.url, pinned: t.pinned }))}
          activeId={activeId}
          setActiveId={selectTab}
          splitMode={splitMode}
          onSplit={setSplit}
          panes={panes}
          playingTabs={playingTabs}
          address={address}
          setAddress={setAddress}
          navigate={navigate}
          runAction={runAction}
          onHome={() => {
            // 同じ webview 内で読み込んで履歴を残す(戻れるように)。
            // partition の付け替えで新規タブに差し替わると履歴が消えるのを避ける。
            const w = webviewRefs.current[activeIdRef.current]
            if (w) {
              w.loadURL(homeUrl).catch(() => {})
              setAddress(homeUrl)
            } else {
              navigate(homeUrl)
            }
          }}
          isBookmarked={isBookmarked}
          onToggleBookmark={toggleBookmark}
          bookmarks={bookmarks}
          isMax={isMax}
          tabVol={tabVol}
          tabMuted={tabMuted}
          setTabVolume={setTabVolume}
          toggleMute={toggleTabMute}
          onAudio={() => setPanelOpen((v) => !v)}
          onDownloads={() => setDownloadsOpen((v) => !v)}
          onSettings={() => setSettingsOpen(true)}
          onDash={() => setDashOpen((v) => !v)}
          onBookmarks={() => setBookmarksOpen((v) => !v)}
          onScreenshot={takeScreenshot}
          onRecord={toggleRecording}
          recording={recording}
          onPip={() => doPip()}
          onMini={() => doMini()}
          pipOn={pipOn}
          miniOn={miniOn}
          onMind={() => setMindOpen(true)}
          onOutline={openOutline}
          onTranscribe={toggleTranscribe}
          transcribing={transcribing}
          onScratch={() => setScratchOpen((v) => !v)}
          onCmdK={() => setCmdkOpen(true)}
          onPin={() => togglePin(activeId)}
          activePinned={!!active?.pinned}
          activeMuted={!!tabMuted[activeId]}
          onToggleMute={() => toggleTabMute(activeId)}
        />
      )}

      {(transcribing || sttLines.length > 0) && (
        <div className="stt-panel">
          <div className="stt-head">
            <span className={'stt-dot ' + (transcribing ? sttStatus : 'stopped')} />
            <b>文字起こし</b>
            <span className="stt-status">
              {transcribing
                ? sttStatus === 'transcribing'
                  ? '認識中…'
                  : sttStatus === 'error'
                    ? 'エラー'
                    : '聞き取り中'
                : '停止'}
            </span>
            <div className="stt-actions">
              <button
                className="stt-src"
                onClick={cycleSttSource}
                title="音声ソースを切替（相手のみ / 両方 / 自分のみ）"
              >
                {sttSource === 'system' ? '🔊 相手' : sttSource === 'both' ? '🔊+🎤 両方' : '🎤 自分'}
              </button>
              <button
                onClick={() => navigator.clipboard.writeText(sttLines.join('\n'))}
                title="コピー"
              >
                ⧉
              </button>
              <button onClick={() => setSttLines([])} title="クリア">
                🗑
              </button>
              <button onClick={toggleTranscribe} title={transcribing ? '停止' : '開始'}>
                {transcribing ? '■' : '▶'}
              </button>
            </div>
          </div>
          <div className="stt-body" ref={(el) => el && (el.scrollTop = el.scrollHeight)}>
            {sttLines.length === 0 ? (
              <div className="stt-empty">
                会議やページの音声を文字にします。話し始めると数秒ごとに表示されます。
              </div>
            ) : (
              sttLines.map((l, i) => <div key={i} className="stt-line">{l}</div>)
            )}
          </div>
        </div>
      )}

      {/* リンクホバーURL(ステータスバー) */}
      {hoverUrl && <div className="status-url">{hoverUrl}</div>}

      {/* スクラッチパッド(簡易メモ) */}
      {scratchOpen && (
        <div className="scratch">
          <div className="scratch-head">
            <span>📝 スクラッチパッド</span>
            <span className="scratch-hint">自動保存</span>
            <button onClick={() => setScratchOpen(false)} title="閉じる">
              ×
            </button>
          </div>
          <textarea
            className="scratch-area"
            value={scratchText}
            onChange={(e) => setScratchText(e.target.value)}
            placeholder="メモを書く（どのタブでも残ります）…"
            spellCheck={false}
          />
        </div>
      )}

      {/* コマンドパレット ⌘K */}
      {cmdkOpen && (
        <CommandPalette
          tabs={tabs.map((t) => ({ id: t.id, title: t.title, url: t.url }))}
          bookmarks={bookmarks}
          onSelectTab={(id) => setActiveId(id)}
          onNavigate={(url) => navigate(url)}
          onAction={(id) => runAction(id)}
          onClose={() => setCmdkOpen(false)}
        />
      )}

      {mindOpen && (
        <Mindmap
          onOpen={(url) => {
            navigate(url)
            setMindOpen(false)
          }}
          onClose={() => setMindOpen(false)}
        />
      )}

      <ToastHost />
    </div>
  )
}
