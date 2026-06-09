import { useEffect, useRef, useState, useCallback } from 'react'

// Aurora レイアウト(別モード)。既存の webview/タブ/再生状態をそのまま流用し、
// クローム(検索バー・放射メニュー・全タブ対応の音量オーブ)だけを差し替える。
// タブバー/ツールバーは App 側で .app.aurora により非表示にしている。
// ページ(webview)にフォーカスがある間も効くショートカットは、main の
// before-input-event 横取り → window.api.onAuroraKey 経由で受け取る。

export interface AuroraTab {
  id: string
  title: string
  url: string
  pinned?: boolean
}

interface Props {
  tabs: AuroraTab[]
  activeId: string
  setActiveId: (id: string) => void
  splitMode: 1 | 2 | 4
  onSplit: (n: 1 | 2 | 4) => void
  panes: (string | undefined)[]
  playingTabs: Record<string, boolean>
  address: string
  setAddress: (v: string) => void
  navigate: (input: string) => void
  runAction: (id: string) => void
  onHome: () => void
  isBookmarked: boolean
  onToggleBookmark: () => void
  bookmarks: { url: string; title: string }[]
  isMax: boolean
  tabVol: Record<string, number>
  tabMuted: Record<string, boolean>
  setTabVolume: (id: string, v: number) => void
  toggleMute: (id: string) => void
  // デフォルトUIから移植した機能
  onAudio: () => void
  onDownloads: () => void
  onSettings: () => void
  onDash: () => void
  onBookmarks: () => void
  onScreenshot: () => void
  onRecord: () => void
  recording: boolean
  onPip: () => void
  onMini: () => void
  pipOn: boolean
  miniOn: boolean
  onMind: () => void
  onOutline: () => void
  onTranscribe: () => void
  transcribing: boolean
  // 軽量機能
  onScratch: () => void
  onCmdK: () => void
  onPin: () => void
  activePinned: boolean
  activeMuted: boolean
  onToggleMute: () => void
}

function host(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '')
  } catch {
    return url
  }
}

export default function AuroraMode(props: Props): JSX.Element {
  const {
    tabs,
    activeId,
    setActiveId,
    splitMode,
    onSplit,
    panes,
    playingTabs,
    address,
    setAddress,
    navigate,
    runAction,
    onHome,
    isBookmarked,
    onToggleBookmark,
    bookmarks,
    isMax,
    tabVol,
    tabMuted,
    setTabVolume,
    toggleMute,
    onAudio,
    onDownloads,
    onSettings,
    onDash,
    onBookmarks,
    onScreenshot,
    onRecord,
    recording,
    onPip,
    onMini,
    pipOn,
    miniOn,
    onMind,
    onOutline,
    onTranscribe,
    transcribing,
    onScratch,
    onCmdK,
    onPin,
    activePinned,
    activeMuted,
    onToggleMute
  } = props

  const [radOpen, setRadOpen] = useState(false)
  const [radHot, setRadHot] = useState(-1)
  const [menuOpen, setMenuOpen] = useState(false)
  const [splitMenuOpen, setSplitMenuOpen] = useState(false)
  const [xfade, setXfade] = useState(0.5)
  const [barPinned, setBarPinned] = useState(true)
  const [barHover, setBarHover] = useState(false)
  const centerRef = useRef({ x: 0, y: 0 })
  const itemsRef = useRef<{ ang: number }[]>([])
  const draggingRef = useRef(false)
  const searchRef = useRef<HTMLInputElement | null>(null)
  const fabRef = useRef<HTMLButtonElement | null>(null)
  const radOpenRef = useRef(false)
  radOpenRef.current = radOpen
  const radHotRef = useRef(-1)
  radHotRef.current = radHot
  const radDoneRef = useRef(false)
  const offsetYRef = useRef(0)
  const lastNavRef = useRef(0)

  const activeIdx = Math.max(0, tabs.findIndex((t) => t.id === activeId))
  const barVisible = barPinned || barHover

  // main へ Aurora 有効を通知(キー横取りの有効化)
  useEffect(() => {
    window.api.setAuroraActive(true)
    return () => {
      window.api.setAuroraActive(false)
    }
  }, [])

  // 放射メニューを開く。x,y 未指定なら FAB 位置を中心にする
  const openRadial = useCallback(
    (x?: number, y?: number, hold = false) => {
      const n = tabs.length + 2 // 末尾に「＋新規タブ」「✕閉じる」スロット
      itemsRef.current = Array.from({ length: n }, (_, i) => ({
        ang: -Math.PI / 2 + (i * 2 * Math.PI) / n
      }))
      let cx = x
      let cy = y
      if (cx == null || cy == null) {
        const r = fabRef.current?.getBoundingClientRect()
        cx = r ? r.left + r.width / 2 : window.innerWidth / 2
        cy = r ? r.top + r.height / 2 : window.innerHeight * 0.7
      }
      centerRef.current = { x: cx, y: cy }
      radDoneRef.current = false // 新しい放射セッション開始: 確定ガードを解除
      // hold(マウス/FAB)で開いた時は未選択(-1)で開始。動かさず離せば開いたまま=クリックで選べる。
      const startHot = hold ? -1 : activeIdx
      setRadHot(startHot)
      radHotRef.current = startHot
      setRadOpen(true)
      draggingRef.current = hold
    },
    [tabs, activeIdx]
  )

  // 1回の放射操作につき確定アクションは1度だけ(ドラッグ解放/クリック/転送upの多重発火対策)
  const finalize = useCallback(
    (index: number) => {
      if (radDoneRef.current) return
      radDoneRef.current = true
      draggingRef.current = false
      setRadOpen(false)
      if (index < 0) return
      if (index < tabs.length) {
        if (tabs[index]) setActiveId(tabs[index].id)
      } else if (index === tabs.length) {
        runAction('newTab')
      } else {
        runAction('closeTab')
      }
    },
    [tabs, setActiveId, runAction]
  )
  const commitRadial = useCallback(
    (select: boolean) => {
      if (select) finalize(radHotRef.current)
      else {
        radDoneRef.current = true
        draggingRef.current = false
        setRadOpen(false)
      }
    },
    [finalize]
  )

  // 画面座標から最寄りタブをハイライト(マウス追従/転送座標 共通)
  const selectFromPoint = useCallback((px: number, py: number) => {
    const { x, y } = centerRef.current
    const dx = px - x
    const dy = py - y
    if (Math.hypot(dx, dy) < 42) {
      setRadHot(-1)
      return
    }
    const ang = Math.atan2(dy, dx)
    let best = 0
    let bd = 99
    itemsRef.current.forEach((it, i) => {
      const d = Math.abs(Math.atan2(Math.sin(ang - it.ang), Math.cos(ang - it.ang)))
      if (d < bd) {
        bd = d
        best = i
      }
    })
    setRadHot(best)
  }, [])

  // 放射メニュー: マウス追従で最寄りタブをハイライト / 離して確定(hold時)
  useEffect(() => {
    if (!radOpen) return
    const onMove = (e: PointerEvent): void => selectFromPoint(e.clientX, e.clientY)
    const onUp = (): void => {
      if (!draggingRef.current) return
      if (radHotRef.current >= 0) commitRadial(true) // 方向へスライドして離した→確定
      else draggingRef.current = false // 動かさず離した→開いたままクリックで選べる
    }
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    return () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
    }
  }, [radOpen, commitRadial, selectFromPoint])

  // Aurora アクションの実処理(キーボード/転送キー 共通)
  const focusSearch = useCallback(() => {
    searchRef.current?.focus()
    searchRef.current?.select()
  }, [])
  const dispatch = useCallback(
    (id: string) => {
      switch (id) {
        case 'back':
        case 'forward': {
          // 複数経路(app-command/Browserキー/注入)で多重発火しても1回だけ
          const now = Date.now()
          if (now - lastNavRef.current < 250) break
          lastNavRef.current = now
          runAction(id)
          break
        }
        case 'reload':
        case 'newTab':
        case 'closeTab':
        case 'secretTab':
          runAction(id)
          break
        case 'toggleBar':
          setBarPinned((v) => !v)
          break
        case 'radial':
          setRadOpen((open) => {
            if (open) {
              commitRadial(false)
              return false
            }
            openRadial()
            return true
          })
          break
        case 'focusSearch':
          focusSearch()
          break
        case 'cmdk':
          onCmdK()
          break
        case 'reopenTab':
          runAction('reopenTab')
          break
      }
    },
    [runAction, openRadial, commitRadial, focusSearch, onCmdK]
  )

  // ページにフォーカスがある時の転送キー(main 経由)
  useEffect(() => {
    return window.api.onAuroraKey((id) => dispatch(id))
  }, [dispatch])

  // ページ上のマウス操作(中ボタン押下→スライド→離す / サイドボタン)。main から届く。
  // 中ボタンは押した瞬間に放射を開き(hold)、離して確定。座標は webview 基準なので
  // ページ表示領域(.views)の上端オフセットを足して画面座標へ補正する。
  useEffect(() => {
    return window.api.onAuroraMouse((payload) => {
      const idx = payload.indexOf(':')
      const kind = idx < 0 ? payload : payload.slice(0, idx)
      const rest = idx < 0 ? '' : payload.slice(idx + 1)
      if (kind === 'down') {
        const [x, y] = rest.split(',').map(Number)
        const vt = document.querySelector('.views')?.getBoundingClientRect().top ?? 0
        offsetYRef.current = vt
        if (!radOpenRef.current) openRadial(x, y + vt, true)
      } else if (kind === 'move') {
        if (radOpenRef.current) {
          const [x, y] = rest.split(',').map(Number)
          selectFromPoint(x, y + offsetYRef.current)
        }
      } else if (kind === 'up') {
        if (radOpenRef.current && draggingRef.current) {
          if (radHotRef.current >= 0) commitRadial(true)
          else draggingRef.current = false // 動かさず離した→開いたまま
        }
      } else if (kind === 'back' || kind === 'forward') {
        dispatch(kind)
      }
    })
  }, [openRadial, commitRadial, selectFromPoint, dispatch])

  // アプリ側(オーバーレイ)にフォーカスがある時のキー
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      const t = e.target as HTMLElement | null
      const editable = !!t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)
      // 放射メニュー操作
      if (radOpen) {
        if (e.key === 'Escape') {
          e.preventDefault()
          commitRadial(false)
          return
        }
        if (e.key === 'Enter') {
          e.preventDefault()
          commitRadial(true)
          return
        }
        if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
          e.preventDefault()
          setRadHot((h) => {
            const n = tabs.length + 2
            const base = h < 0 ? activeIdx : h
            return (base + (e.key === 'ArrowRight' ? 1 : -1) + n) % n
          })
          return
        }
      }
      if (editable) {
        if (e.key === 'Escape') (t as HTMLInputElement).blur()
        return
      }
      if (e.key === 'Escape') {
        setMenuOpen(false)
        return
      }
      // Ctrl+K = コマンドパレット / Ctrl+Shift+T = 閉じたタブ復元
      if ((e.ctrlKey || e.metaKey) && (e.key === 'k' || e.key === 'K')) {
        e.preventDefault()
        onCmdK()
        return
      }
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && (e.key === 't' || e.key === 'T')) {
        e.preventDefault()
        runAction('reopenTab')
        return
      }
      // Alt+キー の Aurora ショートカット(オーバーレイにフォーカスがある場合)
      if (e.altKey) {
        const map: Record<string, string> = {
          ArrowLeft: 'back',
          ArrowRight: 'forward',
          r: 'reload',
          t: 'newTab',
          n: 'secretTab',
          w: 'closeTab',
          b: 'toggleBar',
          q: 'radial',
          l: 'focusSearch'
        }
        const id = map[e.key.length === 1 ? e.key.toLowerCase() : e.key]
        if (id) {
          e.preventDefault()
          dispatch(id)
        }
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [radOpen, commitRadial, dispatch, tabs, activeIdx, onCmdK, runAction])

  const R = 150
  const c = centerRef.current

  return (
    <div className="aurora-root">
      {/* 上端ホバーで上バーを呼び出すための領域(隠している時用) */}
      <div className="au-edge" onPointerEnter={() => setBarHover(true)} />

      {/* 上部バー(細い・1行): ナビ + 短い検索 + お気に入り(最大5) + 操作 + ウィンドウ */}
      <div
        className={'au-top' + (barVisible ? '' : ' hidden')}
        onPointerLeave={() => setBarHover(false)}
      >
        <div className="au-brand">
          <span className="au-o" />
          Noctis
        </div>
        <div className="au-navgrp">
          <button className="au-abtn" title="戻る (サイドボタン/Alt+←)" onClick={() => runAction('back')}>
            ‹
          </button>
          <button className="au-abtn" title="進む (サイドボタン/Alt+→)" onClick={() => runAction('forward')}>
            ›
          </button>
          <button className="au-abtn" title="再読み込み" onClick={() => runAction('reload')}>
            ⟳
          </button>
          <button className="au-abtn" title="ホーム" onClick={onHome}>
            ⌂
          </button>
        </div>
        <div className="au-search">
          <span className="au-lock">🔒</span>
          <input
            ref={searchRef}
            value={address}
            onChange={(e) => setAddress(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') navigate(address)
            }}
            placeholder="検索 / URL"
            spellCheck={false}
          />
          <button
            className={'au-star' + (isBookmarked ? ' on' : '')}
            title={isBookmarked ? 'ブックマーク済み' : 'ブックマーク'}
            onClick={onToggleBookmark}
          >
            {isBookmarked ? '★' : '☆'}
          </button>
        </div>
        {/* お気に入り(同じバー内・最大5件) */}
        <div className="au-favs">
          {bookmarks.slice(0, 5).map((b) => (
            <button
              key={b.url}
              className="au-fav-item"
              title={b.title || b.url}
              onClick={() => navigate(b.url)}
            >
              <span className="au-fav-dot" style={{ background: colorFor(b.url) }} />
              <span className="au-fav-label">{b.title || host(b.url)}</span>
            </button>
          ))}
        </div>
        <div className="au-navgrp">
          <button className="au-abtn" title="新しいタブ" onClick={() => runAction('newTab')}>
            ＋
          </button>
          <button className="au-abtn" title="シークレットタブ" onClick={() => runAction('secretTab')}>
            🕶
          </button>
          <button className="au-abtn" title="オーディオ / 動画設定" onClick={onAudio}>
            🎚
          </button>
          <button className="au-abtn" title="ダウンロード" onClick={onDownloads}>
            ⬇
          </button>
          <button
            className={'au-abtn' + (activeMuted ? ' on' : '')}
            title={activeMuted ? 'ミュート解除' : 'このタブをミュート'}
            onClick={onToggleMute}
          >
            {activeMuted ? '🔇' : '🔊'}
          </button>
          <button className="au-abtn" title="スクラッチパッド(メモ)" onClick={onScratch}>
            📝
          </button>
          <button className="au-abtn" title="コマンドパレット (Ctrl+K)" onClick={onCmdK}>
            ⌘
          </button>
          {/* 音声文字起こし・AI要約は一旦オフ(ボタン非表示)。
              再表示するにはこのブロックのコメントを外す。
          <button className="au-abtn" title="目次・チャプター / AI要約" onClick={onOutline}>
            📑
          </button>
          <button
            className={'au-abtn' + (transcribing ? ' rec' : '')}
            title="文字起こし(会議・音声をテキスト化)"
            onClick={onTranscribe}
          >
            🎙
          </button>
          */}
          <button
            className={'au-abtn' + (pipOn ? ' on' : '')}
            title="ピクチャーインピクチャ"
            onClick={onPip}
          >
            🖼
          </button>
          {/* 分割表示(1/2/4)を1ボタンに集約 */}
          <div className="au-menuwrap">
            <button
              className={'au-abtn' + (splitMode !== 1 ? ' on' : '')}
              title="分割表示"
              onClick={() => setSplitMenuOpen((v) => !v)}
            >
              {splitMode === 1 ? '▢' : splitMode === 2 ? '⊟' : '⊞'}
            </button>
            {splitMenuOpen && (
              <>
                <div className="au-menu-backdrop" onClick={() => setSplitMenuOpen(false)} />
                <div className="au-menu au-menu-narrow">
                  <button className="au-mi" onClick={() => { onSplit(1); setSplitMenuOpen(false) }}>
                    ▢ 1画面
                  </button>
                  <button className="au-mi" onClick={() => { onSplit(2); setSplitMenuOpen(false) }}>
                    ⊟ 左右2分割
                  </button>
                  <button className="au-mi" onClick={() => { onSplit(4); setSplitMenuOpen(false) }}>
                    ⊞ 4分割
                  </button>
                </div>
              </>
            )}
          </div>
          {/* その他メニュー */}
          <div className="au-menuwrap">
            <button
              className={'au-abtn' + (menuOpen ? ' on' : '')}
              title="メニュー"
              onClick={() => setMenuOpen((v) => !v)}
            >
              ⋮
            </button>
            {menuOpen && (
              <>
                <div className="au-menu-backdrop" onClick={() => setMenuOpen(false)} />
                <div className="au-menu">
                  <button className="au-mi" onClick={() => { onPin(); setMenuOpen(false) }}>
                    {activePinned ? '📌 ピン留めを解除' : '📌 このタブをピン留め'}
                  </button>
                  <button className="au-mi" onClick={() => { runAction('reopenTab'); setMenuOpen(false) }}>
                    ↩ 閉じたタブを復元
                  </button>
                  <div className="au-mi-sep" />
                  <button className="au-mi" onClick={() => { onScreenshot(); setMenuOpen(false) }}>
                    📷 スクリーンショット
                  </button>
                  <button className="au-mi" onClick={() => { onRecord(); setMenuOpen(false) }}>
                    {recording ? '⏹ 録画を停止' : '⏺ 画面を録画'}
                  </button>
                  <div className="au-mi-sep" />
                  <button className="au-mi" onClick={() => { onBookmarks(); setMenuOpen(false) }}>
                    ★ ブックマーク一覧
                  </button>
                  <button className="au-mi" onClick={() => { onDash(); setMenuOpen(false) }}>
                    📊 傾向とおすすめ / 履歴
                  </button>
                  <button className="au-mi" onClick={() => { onMind(); setMenuOpen(false) }}>
                    🧠 マインドマップ
                  </button>
                  <div className="au-mi-sep" />
                  <button className="au-mi" onClick={() => { onSettings(); setMenuOpen(false) }}>
                    ⚙ 設定
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
        <div className="au-wingrp">
          <button className="au-win" title="最小化" onClick={() => window.api.windowMinimize()}>
            ─
          </button>
          <button
            className="au-win"
            title={isMax ? '元に戻す' : '最大化'}
            onClick={() => window.api.windowMaximize()}
          >
            ☐
          </button>
          <button className="au-win au-winclose" title="閉じる" onClick={() => window.api.windowClose()}>
            ✕
          </button>
        </div>
      </div>

      {/* 同時視聴ミキサー: 2分割時の音量クロスフェード */}
      {splitMode === 2 && panes[0] && panes[1] && (
        <div className="au-xfade">
          <span className="au-xf-l">◀ 左</span>
          <input
            type="range"
            min={0}
            max={1}
            step={0.01}
            value={xfade}
            onChange={(e) => {
              const x = parseFloat(e.target.value)
              setXfade(x)
              // 等パワークロスフェード
              setTabVolume(panes[0] as string, Math.cos((x * Math.PI) / 2))
              setTabVolume(panes[1] as string, Math.sin((x * Math.PI) / 2))
            }}
          />
          <span className="au-xf-r">右 ▶</span>
        </div>
      )}

      {/* 放射メニュー */}
      {radOpen && (
        <div className="au-radial">
          <div className="au-veil" onPointerDown={() => commitRadial(false)} />
          <div className="au-rcenter" style={{ left: c.x, top: c.y }}>
            方向へ離す
          </div>
          {tabs.map((t, i) => {
            const n = tabs.length + 2
            const ang = -Math.PI / 2 + (i * 2 * Math.PI) / n
            const x = c.x + Math.cos(ang) * R
            const y = c.y + Math.sin(ang) * R
            return (
              <div
                key={t.id}
                className={'au-ritem' + (i === radHot ? ' hot' : '')}
                style={{ left: x, top: y }}
                onClick={() => finalize(i)}
              >
                <span className="au-rfav" style={{ background: colorFor(t.url) }} />
                {playingTabs[t.id] && !tabMuted[t.id] && <span className="au-rlive">♪</span>}
                <small>{t.pinned ? '📌 ' : ''}{t.title || host(t.url)}</small>
              </div>
            )
          })}
          {/* 末尾スロット: 新規タブ / 閉じる */}
          {(() => {
            const n = tabs.length + 2
            const slots = [
              { idx: tabs.length, cls: 'au-rnew', mark: '＋', label: '新規タブ', act: 'newTab' },
              { idx: tabs.length + 1, cls: 'au-rclose', mark: '✕', label: '閉じる', act: 'closeTab' }
            ]
            return slots.map((s) => {
              const ang = -Math.PI / 2 + (s.idx * 2 * Math.PI) / n
              const x = c.x + Math.cos(ang) * R
              const y = c.y + Math.sin(ang) * R
              return (
                <div
                  key={s.act}
                  className={'au-ritem ' + s.cls + (radHot === s.idx ? ' hot' : '')}
                  style={{ left: x, top: y }}
                  onClick={() => finalize(s.idx)}
                >
                  <span className="au-rplus">{s.mark}</span>
                  <small>{s.label}</small>
                </div>
              )
            })
          })()}
        </div>
      )}

    </div>
  )
}

// URL から安定した色を作る(ファビコン代わりの識別色)
function colorFor(url: string): string {
  const h = host(url)
  let n = 0
  for (let i = 0; i < h.length; i++) n = (n * 31 + h.charCodeAt(i)) >>> 0
  const hue = n % 360
  return `linear-gradient(135deg, hsl(${hue},60%,45%), hsl(${(hue + 40) % 360},60%,35%))`
}
