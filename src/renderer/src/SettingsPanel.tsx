import { useEffect, useRef, useState } from 'react'
import { PRESETS, ThemeSettings } from './theme'
import { UserScript } from './userscripts'
import { YtThemeSettings, YT_PRESETS } from './youtube-theme'
import { pushToast } from './Toast'
import { SEARCH_ENGINES } from './searchengines'
import { ACTIONS, DEFAULT_BINDINGS, comboFromEvent, comboFromMouse, prettyCombo } from './shortcuts'

export interface Account {
  name: string
  email: string
  avatar: string // 絵文字
  color: string // アクセント/アバター色
}
export const DEFAULT_ACCOUNT: Account = { name: '', email: '', avatar: '🙂', color: '#4f8cff' }

interface Props {
  theme: ThemeSettings
  onTheme: (t: ThemeSettings) => void
  account: Account
  onAccount: (a: Account) => void
  notifyNative: boolean
  onNotifyNative: (v: boolean) => void
  scripts: UserScript[]
  onScripts: (s: UserScript[]) => void
  ytTheme: YtThemeSettings
  onYtTheme: (t: YtThemeSettings) => void
  searchEngineId: string
  onSearchEngine: (id: string) => void
  homepage: string
  onHomepage: (url: string) => void
  shortcuts: Record<string, string>
  onShortcuts: (b: Record<string, string>) => void
  onNavigate: (url: string) => void
  onClose: () => void
}

type TabKey =
  | 'general'
  | 'account'
  | 'passwords'
  | 'privacy'
  | 'theme'
  | 'notify'
  | 'shortcuts'
  | 'ext'
  | 'scripts'
  | 'youtube'
  | 'security'
const TABS: { key: TabKey; label: string; icon: string }[] = [
  { key: 'general', label: '全般', icon: '🧭' },
  { key: 'account', label: 'アカウント', icon: '👤' },
  { key: 'passwords', label: 'パスワード', icon: '🔑' },
  { key: 'privacy', label: '接続 / 匿名化', icon: '🛰' },
  { key: 'theme', label: '着せ替え', icon: '🎨' },
  { key: 'shortcuts', label: 'ショートカット', icon: '⌨' },
  { key: 'notify', label: '通知', icon: '🔔' },
  { key: 'ext', label: '拡張機能', icon: '🧩' },
  { key: 'scripts', label: 'スクリプト', icon: '📜' },
  { key: 'youtube', label: 'YouTube', icon: '▶️' },
  { key: 'security', label: 'セキュリティ', icon: '🔒' }
]
const AVATARS = ['🙂', '😎', '🦊', '🐱', '🐼', '🚀', '🌸', '🎮', '🦉', '👾', '🧙', '🐧']

export default function SettingsPanel(props: Props): JSX.Element {
  const [tab, setTab] = useState<TabKey>('general')
  return (
    <div className="set-overlay" onClick={props.onClose}>
      <div className="set-modal" onClick={(e) => e.stopPropagation()}>
        <nav className="set-side">
          <div className="set-side-head">⚙️ 設定</div>
          {TABS.map((t) => (
            <button
              key={t.key}
              className={'set-side-item' + (tab === t.key ? ' on' : '')}
              onClick={() => setTab(t.key)}
            >
              <span className="set-side-ico">{t.icon}</span>
              <span>{t.label}</span>
            </button>
          ))}
        </nav>
        <section className="set-main">
          <button className="set-close" onClick={props.onClose} title="閉じる">
            ×
          </button>
          <div className="set-scroll">
            {tab === 'general' && <GeneralTab {...props} />}
            {tab === 'account' && <AccountTab {...props} />}
            {tab === 'passwords' && <PasswordsTab />}
            {tab === 'privacy' && <PrivacyTab onNavigate={props.onNavigate} />}
            {tab === 'theme' && <ThemeTab {...props} />}
            {tab === 'shortcuts' && <ShortcutsTab {...props} />}
            {tab === 'notify' && <NotifyTab {...props} />}
            {tab === 'ext' && <ExtTab />}
            {tab === 'scripts' && <ScriptsTab {...props} />}
            {tab === 'youtube' && <YouTubeTab {...props} />}
            {tab === 'security' && <SecurityTab />}
          </div>
        </section>
      </div>
    </div>
  )
}

function GeneralTab({ searchEngineId, onSearchEngine, homepage, onHomepage }: Props): JSX.Element {
  return (
    <div className="dash-card">
      <h3>既定の検索エンジン</h3>
      <p className="ai-note">アドレスバーで URL ではなく語句を入力したときに使う検索先です。</p>
      <div className="engine-grid">
        {Object.values(SEARCH_ENGINES).map((e) => (
          <button
            key={e.id}
            className={'engine-pick' + (searchEngineId === e.id ? ' on' : '')}
            onClick={() => onSearchEngine(e.id)}
          >
            <img className="bm-ico" alt="" src={`https://www.google.com/s2/favicons?domain=${new URL(e.home).hostname}&sz=32`} />
            {e.name}
          </button>
        ))}
      </div>
      <h3 style={{ marginTop: 14 }}>ホームページ</h3>
      <input
        className="set-input"
        value={homepage}
        placeholder="空欄なら検索エンジンのトップ"
        onChange={(e) => onHomepage(e.target.value)}
      />
      <p className="ai-note">新しいタブを開いたときに表示するURL。</p>
    </div>
  )
}

function AccountTab({ account, onAccount }: Props): JSX.Element {
  const set = (patch: Partial<Account>): void => onAccount({ ...account, ...patch })
  return (
    <div className="dash-card">
      <h3>アカウント(ローカル)</h3>
      <div className="acct-head">
        <div className="acct-avatar" style={{ background: account.color }}>
          {account.avatar}
        </div>
        <div>
          <div className="acct-name">{account.name || '名無しさん'}</div>
          <div className="rec-reason">{account.email || 'メール未設定'}</div>
        </div>
      </div>
      <label className="set-label">表示名</label>
      <input className="set-input" value={account.name} placeholder="あなたの名前"
        onChange={(e) => set({ name: e.target.value })} />
      <label className="set-label">メール</label>
      <input className="set-input" value={account.email} placeholder="you@example.com"
        onChange={(e) => set({ email: e.target.value })} />
      <label className="set-label">アバター</label>
      <div className="avatar-grid">
        {AVATARS.map((a) => (
          <button key={a} className={'avatar-pick' + (account.avatar === a ? ' on' : '')}
            onClick={() => set({ avatar: a })}>
            {a}
          </button>
        ))}
      </div>
      <label className="set-label">テーマ色</label>
      <input type="color" className="set-color" value={account.color}
        onChange={(e) => set({ color: e.target.value })} />
      <p className="ai-note">プロフィールはこの端末内にのみ保存されます(外部送信なし)。</p>
    </div>
  )
}

function ThemeTab({ theme, onTheme }: Props): JSX.Element {
  const set = (patch: Partial<ThemeSettings>): void => onTheme({ ...theme, ...patch })
  const pickImage = (e: React.ChangeEvent<HTMLInputElement>): void => {
    const f = e.target.files?.[0]
    if (!f) return
    const reader = new FileReader()
    reader.onload = () => set({ bgImage: String(reader.result) })
    reader.readAsDataURL(f)
  }
  return (
    <div className="dash-card">
      <h3>プリセット</h3>
      <div className="theme-grid">
        {Object.entries(PRESETS).map(([name, t]) => (
          <button key={name} className={'theme-swatch' + (theme.preset === name ? ' on' : '')}
            onClick={() => set({ preset: name })} title={name}
            style={{ background: t.bg2, borderColor: theme.preset === name ? t.accent : 'transparent' }}>
            <span className="sw-dot" style={{ background: t.accent }} />
            <span className="sw-name" style={{ color: t.fg }}>{name}</span>
          </button>
        ))}
      </div>
      <label className="set-label">アクセント色の上書き</label>
      <div className="row-gap">
        <input type="color" className="set-color" value={theme.accent || PRESETS[theme.preset]?.accent || '#4f8cff'}
          onChange={(e) => set({ accent: e.target.value })} />
        <button className="ap-chip" onClick={() => set({ accent: '' })}>既定に戻す</button>
      </div>
      <h3 style={{ marginTop: 14 }}>背景画像</h3>
      <input type="file" accept="image/*" className="set-input" onChange={pickImage} />
      {theme.bgImage && (
        <>
          <label className="set-label">背景の濃さ {Math.round(theme.bgOpacity * 100)}%</label>
          <input type="range" min={0} max={1} step={0.05} style={{ width: '100%' }}
            value={theme.bgOpacity} onChange={(e) => set({ bgOpacity: Number(e.target.value) })} />
          <button className="ap-chip" onClick={() => set({ bgImage: '' })}>背景を消す</button>
        </>
      )}
    </div>
  )
}

function ShortcutsTab({ shortcuts, onShortcuts }: Props): JSX.Element {
  const [editing, setEditing] = useState<string | null>(null)

  const setBinding = (id: string, combo: string): void => {
    if (!combo) return
    const next: Record<string, string> = { ...shortcuts }
    for (const k of Object.keys(next)) if (next[k] === combo && k !== id) next[k] = '' // 重複解除
    next[id] = combo
    onShortcuts(next)
    setEditing(null)
  }
  const capture = (id: string, e: React.KeyboardEvent): void => {
    e.preventDefault()
    e.nativeEvent.stopImmediatePropagation() // window のディスパッチャに伝えない
    if (e.key === 'Escape') {
      setEditing(null)
      return
    }
    setBinding(id, comboFromEvent(e.nativeEvent))
  }
  const captureMouse = (id: string, e: React.MouseEvent): void => {
    const combo = comboFromMouse(e.nativeEvent)
    if (!combo) return // 左右クリックは無視(UI操作用)
    e.preventDefault()
    setBinding(id, combo)
  }

  return (
    <div className="dash-card">
      <h3>ショートカットキー</h3>
      <p className="ai-note">行の「変更」を押して、設定したいキーを押してください(Escでキャンセル)。</p>
      {ACTIONS.map((a) => {
        const combo = shortcuts[a.id] ?? a.default
        return (
          <div key={a.id} className="sc-row">
            <span className="sc-label">{a.label}</span>
            {editing === a.id ? (
              <input
                className="sc-capture"
                autoFocus
                readOnly
                value="キー/マウスを入力…"
                onKeyDown={(ev) => capture(a.id, ev)}
                onMouseDown={(ev) => captureMouse(a.id, ev)}
                onAuxClick={(ev) => captureMouse(a.id, ev)}
                onContextMenu={(ev) => ev.preventDefault()}
                onBlur={() => setEditing(null)}
              />
            ) : (
              <kbd className="sc-key">{prettyCombo(combo)}</kbd>
            )}
            <button className="ap-chip" onClick={() => setEditing(editing === a.id ? null : a.id)}>
              {editing === a.id ? '中止' : '変更'}
            </button>
          </div>
        )
      })}
      <button
        className="ai-btn"
        style={{ marginTop: 12 }}
        onClick={() => onShortcuts({ ...DEFAULT_BINDINGS })}
      >
        すべて既定に戻す
      </button>
    </div>
  )
}

function NotifyTab({ notifyNative, onNotifyNative }: Props): JSX.Element {
  return (
    <div className="dash-card">
      <h3>通知</h3>
      <label className="ap-row">
        <input type="checkbox" checked={notifyNative} onChange={(e) => onNotifyNative(e.target.checked)} />
        OSのネイティブ通知も表示する
      </label>
      <p className="ai-note">アプリ内トーストは常に表示されます。</p>
      <button className="ai-btn" onClick={() => pushToast({ title: 'テスト通知', body: 'これはサンプルの通知です。', kind: 'success' })}>
        テスト通知を送る
      </button>
    </div>
  )
}

function ExtTab(): JSX.Element {
  const [list, setList] = useState<{ id: string; name: string; version: string; path: string }[]>([])
  const refresh = (): void => {
    window.api.extList().then(setList)
  }
  const [storeInput, setStoreInput] = useState('')
  const [busy, setBusy] = useState(false)
  useEffect(refresh, [])
  const installStore = async (): Promise<void> => {
    if (!storeInput.trim()) return
    setBusy(true)
    const res = await window.api.extInstallFromStore(storeInput.trim())
    setBusy(false)
    if (res.ok && res.ext) {
      pushToast({ title: 'インストール完了', body: res.ext.name, kind: 'success' })
      setStoreInput('')
      refresh()
    } else {
      pushToast({ title: 'インストール失敗', body: res.error, kind: 'error' })
    }
  }
  const addFolder = async (): Promise<void> => {
    const res = await window.api.extAdd()
    if (res.ok && res.ext) {
      pushToast({ title: '拡張機能を追加', body: res.ext.name, kind: 'success' })
      refresh()
    } else if (res.error) {
      pushToast({ title: '読み込み失敗', body: res.error, kind: 'error' })
    }
  }
  const remove = async (id: string): Promise<void> => {
    await window.api.extRemove(id)
    refresh()
  }
  return (
    <>
      <div className="dash-card">
        <h3>Chrome ウェブストアから追加</h3>
        <p className="ai-note">ストアの拡張機能ページのURL、または拡張機能IDを貼り付けてください。</p>
        <input
          className="set-input"
          value={storeInput}
          placeholder="https://chromewebstore.google.com/detail/.../<ID> または ID"
          onChange={(e) => setStoreInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') installStore()
          }}
        />
        <button className="ai-btn" disabled={busy} onClick={installStore}>
          {busy ? 'インストール中…' : '⬇ インストール'}
        </button>
        <p className="ai-note">※ 一部の拡張機能や MV3 の機能は動作しない場合があります。</p>
      </div>

      <div className="dash-card">
        <h3>インストール済み</h3>
        {list.length === 0 && <div className="rec-reason">まだ拡張機能はありません。</div>}
        {list.map((e) => (
          <div key={e.id} className="ext-row">
            <div>
              <div className="rec-title">{e.name}</div>
              <div className="rec-reason">v{e.version}</div>
            </div>
            <button className="ap-chip" onClick={() => remove(e.id)}>削除</button>
          </div>
        ))}
        <button className="ai-btn" style={{ marginTop: 10 }} onClick={addFolder}>
          フォルダから読み込む(開発用)
        </button>
        <p className="ai-note">※ 反映には再読み込み / 再起動が必要な場合があります。</p>
      </div>
    </>
  )
}

function ScriptsTab({ scripts, onScripts }: Props): JSX.Element {
  const blank: UserScript = { id: '', name: '', enabled: true, match: '', type: 'js', code: '' }
  const [editing, setEditing] = useState<UserScript | null>(null)
  const save = (): void => {
    if (!editing) return
    const s = { ...editing, id: editing.id || 'us-' + Date.now() }
    const next = editing.id ? scripts.map((x) => (x.id === s.id ? s : x)) : [...scripts, s]
    onScripts(next)
    setEditing(null)
    pushToast({ title: 'スクリプトを保存', body: s.name || '(無名)', kind: 'success' })
  }
  const del = (id: string): void => onScripts(scripts.filter((x) => x.id !== id))
  const toggle = (id: string): void =>
    onScripts(scripts.map((x) => (x.id === id ? { ...x, enabled: !x.enabled } : x)))

  if (editing) {
    return (
      <div className="dash-card">
        <h3>{editing.id ? 'スクリプトを編集' : '新規スクリプト'}</h3>
        <label className="set-label">名前</label>
        <input className="set-input" value={editing.name} onChange={(e) => setEditing({ ...editing, name: e.target.value })} />
        <label className="set-label">対象URL(グロブ可。例: *://*.youtube.com/* / 空で全サイト)</label>
        <input className="set-input" value={editing.match} placeholder="*://*.example.com/*"
          onChange={(e) => setEditing({ ...editing, match: e.target.value })} />
        <label className="set-label">種類</label>
        <div className="row-gap">
          {(['js', 'css'] as const).map((t) => (
            <button key={t} className={'ap-chip' + (editing.type === t ? ' on' : '')}
              onClick={() => setEditing({ ...editing, type: t })}>{t.toUpperCase()}</button>
          ))}
        </div>
        <label className="set-label">コード</label>
        <textarea className="set-code" value={editing.code} spellCheck={false}
          placeholder={editing.type === 'css' ? 'body { filter: invert(1); }' : "console.log('hello')"}
          onChange={(e) => setEditing({ ...editing, code: e.target.value })} />
        <div className="row-gap" style={{ marginTop: 8 }}>
          <button className="ai-btn" onClick={save}>保存</button>
          <button className="ap-chip" onClick={() => setEditing(null)}>キャンセル</button>
        </div>
      </div>
    )
  }
  return (
    <div className="dash-card">
      <h3>ユーザースクリプト</h3>
      <button className="ai-btn" onClick={() => setEditing(blank)}>＋ 新規作成</button>
      {scripts.length === 0 && <div className="rec-reason" style={{ marginTop: 8 }}>スクリプトはありません。</div>}
      {scripts.map((s) => (
        <div key={s.id} className="ext-row">
          <label className="ap-row" style={{ margin: 0, flex: 1 }}>
            <input type="checkbox" checked={s.enabled} onChange={() => toggle(s.id)} />
            <span>
              <div className="rec-title">{s.name || '(無名)'} <em style={{ color: 'var(--fg-dim)' }}>{s.type}</em></div>
              <div className="rec-reason">{s.match || '全サイト'}</div>
            </span>
          </label>
          <button className="ap-chip" onClick={() => setEditing(s)}>編集</button>
          <button className="ap-chip" onClick={() => del(s.id)}>削除</button>
        </div>
      ))}
      <p className="ai-note">⚠️ 信頼できるコードのみ実行してください。</p>
    </div>
  )
}

// 弾幕のプレビュー。設定(速度/サイズ/不透明度/レーン)を反映して見本コメントを流す。
function DanmakuPreview({ s }: { s: YtThemeSettings }): JSX.Element {
  const ref = useRef<HTMLDivElement | null>(null)
  const sRef = useRef(s)
  sRef.current = s
  useEffect(() => {
    const samples = [
      'こんにちは', 'www', '888888', 'かわいい', 'ナイス！', 'うぽつ', 'すごい',
      '流れるコメント', 'GG', '神回', 'たのしい', '🎉🎉', 'いいね', 'おつ'
    ]
    let lane = 0
    const iv = setInterval(() => {
      const ov = ref.current
      if (!ov) return
      const cur = sRef.current
      const el = document.createElement('div')
      el.textContent = samples[Math.floor(Math.random() * samples.length)]
      const lanes = Math.max(2, Math.round(cur.danmakuLanes || 12))
      const ln = lane++ % lanes
      // プレビュー枠は小さいので文字は約半分に縮小表示
      const size = Math.max(8, (cur.danmakuSize || 24) * 0.5)
      el.style.cssText =
        'position:absolute;white-space:nowrap;color:#fff;font-weight:700;' +
        'text-shadow:0 0 2px #000,0 1px 3px #000;font-size:' + size + 'px;opacity:' +
        (cur.danmakuOpacity ?? 1) + ';left:100%;top:' + (ln * (90 / lanes) + 2) + '%;'
      ov.appendChild(el)
      const dist = ov.clientWidth + 220
      const anim = el.animate(
        [{ transform: 'translateX(0)' }, { transform: 'translateX(-' + dist + 'px)' }],
        { duration: (cur.danmakuSpeed || 8) * 1000, easing: 'linear' }
      )
      anim.onfinish = () => el.remove()
    }, 650)
    return () => clearInterval(iv)
  }, [])
  return (
    <div className="dm-preview-wrap">
      <span className="dm-preview-label">プレビュー</span>
      <div ref={ref} className="dm-preview" />
    </div>
  )
}

function YouTubeTab({ ytTheme, onYtTheme }: Props): JSX.Element {
  const set = (patch: Partial<YtThemeSettings>): void => onYtTheme({ ...ytTheme, ...patch })
  const Check = ({ k, label }: { k: keyof YtThemeSettings; label: string }): JSX.Element => (
    <label className="ap-row">
      <input
        type="checkbox"
        checked={!!ytTheme[k]}
        disabled={!ytTheme.enabled}
        onChange={(e) => set({ [k]: e.target.checked } as Partial<YtThemeSettings>)}
      />
      {label}
    </label>
  )
  return (
    <div className="dash-card">
      <h3>YouTube おしゃれ化</h3>
      <label className="ap-row">
        <input type="checkbox" checked={ytTheme.enabled} onChange={(e) => set({ enabled: e.target.checked })} />
        YouTube のテーマを有効にする
      </label>
      <p className="ai-note">開いている YouTube タブにはリロードなしで即時反映されます。</p>

      <h3 style={{ marginTop: 14 }}>ライブチャット / コメント</h3>
      <label className="ap-row">
        <input type="checkbox" checked={ytTheme.danmaku} onChange={(e) => set({ danmaku: e.target.checked })} />
        コメント/ライブチャットを動画上に流す(ニコニコ風)・右の欄は隠す
      </label>
      <p className="ai-note">
        ライブ配信のチャットを動画の上に流します(右のチャットパネルは非表示)。テーマ無効でも単独で使えます。
      </p>
      {ytTheme.danmaku && (
        <>
          <DanmakuPreview s={ytTheme} />
          <label className="set-label">速度: 横断 {ytTheme.danmakuSpeed} 秒(小さいほど速い)</label>
          <input type="range" min={4} max={16} step={1} style={{ width: '100%' }}
            value={ytTheme.danmakuSpeed} onChange={(e) => set({ danmakuSpeed: Number(e.target.value) })} />
          <label className="set-label">文字サイズ: {ytTheme.danmakuSize}px</label>
          <input type="range" min={12} max={44} step={1} style={{ width: '100%' }}
            value={ytTheme.danmakuSize} onChange={(e) => set({ danmakuSize: Number(e.target.value) })} />
          <label className="set-label">不透明度: {Math.round(ytTheme.danmakuOpacity * 100)}%</label>
          <input type="range" min={0.3} max={1} step={0.05} style={{ width: '100%' }}
            value={ytTheme.danmakuOpacity} onChange={(e) => set({ danmakuOpacity: Number(e.target.value) })} />
          <label className="set-label">レーン数(同時に流れる行): {ytTheme.danmakuLanes}</label>
          <input type="range" min={6} max={20} step={1} style={{ width: '100%' }}
            value={ytTheme.danmakuLanes} onChange={(e) => set({ danmakuLanes: Number(e.target.value) })} />
        </>
      )}

      <h3 style={{ marginTop: 14 }}>プリセット</h3>
      <div className="row-gap" style={{ flexWrap: 'wrap' }}>
        {Object.entries(YT_PRESETS).map(([key, p]) => (
          <button
            key={key}
            className={'ap-chip' + (ytTheme.preset === key ? ' on' : '')}
            disabled={!ytTheme.enabled}
            onClick={() => set({ preset: key })}
          >
            {p.label}
          </button>
        ))}
      </div>

      <h3 style={{ marginTop: 14 }}>プレイヤー</h3>
      <label className="ap-row">
        <input type="checkbox" checked={ytTheme.bigPlayer} onChange={(e) => set({ bigPlayer: e.target.checked })} />
        視聴ページのプレイヤーを大きく(右の関連欄を細く・テーマ無効でも有効)
      </label>

      <h3 style={{ marginTop: 14 }}>調整(テーマ有効時)</h3>
      <Check k="roundThumbs" label="サムネ・要素を角丸にする" />
      <Check k="compact" label="余白を詰めて情報密度を上げる" />
      <Check k="hideShorts" label="Shorts の棚を隠す" />
      <Check k="hideSidebar" label="左サイドバーを隠す" />
      <Check k="dimChrome" label="ヘッダーを半透明ブラーにする" />

      <label className="set-label">ホームのサムネ列数(0で既定)</label>
      <input
        className="set-input"
        type="number"
        min={0}
        max={8}
        value={ytTheme.perRow}
        disabled={!ytTheme.enabled}
        onChange={(e) => set({ perRow: Math.max(0, Math.min(8, Number(e.target.value) || 0)) })}
      />

      <label className="set-label">アクセント色の上書き</label>
      <div className="row-gap">
        <input
          type="color"
          className="set-color"
          value={ytTheme.accent || '#7c5cff'}
          disabled={!ytTheme.enabled}
          onChange={(e) => set({ accent: e.target.value })}
        />
        <button className="ap-chip" disabled={!ytTheme.enabled} onClick={() => set({ accent: '' })}>
          既定に戻す
        </button>
      </div>
      <p className="ai-note">
        さらに細かく変えたいときは「スクリプト」タブで対象 <code>*://*.youtube.com/*</code> の CSS を追加できます。
      </p>
    </div>
  )
}

interface PrivacyCfg {
  connection: 'direct' | 'system' | 'manual' | 'tor'
  proxyRules: string
  torPort: number
  spoofUA: 'off' | 'generic' | 'tor'
  spoofLang: boolean
  webrtcProtect: boolean
  dnt: boolean
}
const CONN_OPTS: { id: PrivacyCfg['connection']; label: string; desc: string }[] = [
  { id: 'direct', label: '直接接続', desc: 'プロキシなし(通常)' },
  { id: 'system', label: 'システム設定', desc: 'OSのプロキシ設定を使用' },
  { id: 'tor', label: 'Tor 経由', desc: 'ローカルのTorに流す(要 Tor 起動)' },
  { id: 'manual', label: '手動プロキシ', desc: 'SOCKS/HTTP を自分で指定' }
]
const UA_OPTS: { id: PrivacyCfg['spoofUA']; label: string }[] = [
  { id: 'off', label: '偽装しない' },
  { id: 'generic', label: '一般的なChrome' },
  { id: 'tor', label: 'Tor Browser風' }
]

function PrivacyTab({ onNavigate }: { onNavigate: (url: string) => void }): JSX.Element {
  const [cfg, setCfg] = useState<PrivacyCfg | null>(null)
  const [testing, setTesting] = useState(false)
  useEffect(() => {
    window.api.privacyGet().then(setCfg)
  }, [])

  const testConnection = async (): Promise<void> => {
    setTesting(true)
    const r = await window.api.privacyTest()
    setTesting(false)
    if (r.ok) {
      pushToast({
        title: r.isTor ? '✅ Tor 経由で接続中' : '接続OK',
        body: `現在のIP: ${r.ip}` + (r.isTor === false ? '(Torではありません)' : ''),
        kind: r.isTor ? 'success' : 'info'
      })
    } else {
      pushToast({
        title: '接続に失敗',
        body: (r.error || '') + ' — Tor/プロキシが起動しているか確認してください。',
        kind: 'error'
      })
    }
  }

  if (!cfg) return <div className="dash-card">読み込み中…</div>

  const save = (patch: Partial<PrivacyCfg>): void => {
    const next = { ...cfg, ...patch }
    setCfg(next)
    window.api.privacySet(patch).then(() => {
      pushToast({ title: '接続設定を更新', kind: 'success' })
    })
  }

  return (
    <>
      <div className="dash-card">
        <h3>接続モード</h3>
        <div className="conn-grid">
          {CONN_OPTS.map((o) => (
            <button
              key={o.id}
              className={'engine-pick' + (cfg.connection === o.id ? ' on' : '')}
              onClick={() => save({ connection: o.id })}
            >
              <span>
                <div className="rec-title">{o.label}</div>
                <div className="rec-reason">{o.desc}</div>
              </span>
            </button>
          ))}
        </div>
        {cfg.connection === 'tor' && (
          <>
            <label className="set-label">Tor の SOCKS ポート</label>
            <input className="set-input" type="number" value={cfg.torPort}
              onChange={(e) => save({ torPort: Number(e.target.value) || 9050 })} />
            <p className="ai-note">
              Tor Browser や tor デーモンを起動しておく必要があります(既定 9050 / Tor Browserは 9150)。
            </p>
          </>
        )}
        {cfg.connection === 'manual' && (
          <>
            <label className="set-label">プロキシ</label>
            <input className="set-input" value={cfg.proxyRules}
              placeholder="socks5://127.0.0.1:1080 または http://host:port"
              onChange={(e) => save({ proxyRules: e.target.value })} />
          </>
        )}
      </div>

      <div className="dash-card">
        <h3>匿名化 / 偽装</h3>
        <label className="set-label">User-Agent の偽装</label>
        <div className="row-gap">
          {UA_OPTS.map((o) => (
            <button key={o.id} className={'ap-chip' + (cfg.spoofUA === o.id ? ' on' : '')}
              onClick={() => save({ spoofUA: o.id })}>{o.label}</button>
          ))}
        </div>
        <label className="ap-row" style={{ marginTop: 10 }}>
          <input type="checkbox" checked={cfg.spoofLang}
            onChange={(e) => save({ spoofLang: e.target.checked })} />
          言語を en-US に偽装する
        </label>
        <label className="ap-row">
          <input type="checkbox" checked={cfg.webrtcProtect}
            onChange={(e) => save({ webrtcProtect: e.target.checked })} />
          WebRTC からの実IP漏洩を防ぐ
        </label>
        <label className="ap-row">
          <input type="checkbox" checked={cfg.dnt}
            onChange={(e) => save({ dnt: e.target.checked })} />
          Do Not Track を送信する
        </label>
      </div>

      <div className="dash-card">
        <h3>今の見え方を確認</h3>
        <p className="ai-note">いまの接続設定で外部に出たときの実IP・Tor判定をすぐに確認できます。</p>
        <button className="ai-btn" onClick={testConnection} disabled={testing}>
          {testing ? 'テスト中…' : '⚡ 接続をテスト'}
        </button>
        <div className="row-gap" style={{ marginTop: 8 }}>
          <button className="ai-btn" onClick={() => onNavigate('https://browserleaks.com/ip')}>
            IP / 位置を確認
          </button>
          <button className="ai-btn" onClick={() => onNavigate('https://check.torproject.org')}>
            Tor 接続を確認
          </button>
        </div>
        <p className="ai-note">
          ⚠️ これは簡易な匿名化です。完全な匿名性が必要な場合は本物の Tor Browser を使ってください。
        </p>
      </div>
    </>
  )
}

function PasswordsTab(): JSX.Element {
  const [items, setItems] = useState<{ host: string; username: string }[]>([])
  const [secure, setSecure] = useState(true)
  const [revealed, setRevealed] = useState<Record<string, string>>({})
  const [form, setForm] = useState({ host: '', username: '', password: '' })

  const refresh = (): void => {
    window.api.vaultList().then((r) => setItems(r.items || []))
  }
  useEffect(() => {
    refresh()
    window.api.vaultSecureAvailable().then(setSecure)
  }, [])

  const add = async (): Promise<void> => {
    const host = form.host.trim().replace(/^https?:\/\//, '').replace(/\/.*$/, '')
    if (!host || !form.password) return
    await window.api.vaultAdd({ host, username: form.username.trim(), password: form.password })
    setForm({ host: '', username: '', password: '' })
    pushToast({ title: '保存しました', body: host, kind: 'success' })
    refresh()
  }
  const reveal = async (host: string, username: string): Promise<void> => {
    const key = host + ' ' + username
    if (revealed[key]) {
      setRevealed((r) => {
        const n = { ...r }
        delete n[key]
        return n
      })
      return
    }
    const r = await window.api.vaultReveal(host, username)
    if (r.ok && r.password != null) setRevealed((prev) => ({ ...prev, [key]: r.password as string }))
  }
  const del = async (host: string, username: string): Promise<void> => {
    await window.api.vaultDelete(host, username)
    refresh()
  }

  return (
    <>
      <div className="dash-card">
        <h3>新しいパスワードを登録</h3>
        <label className="set-label">サイト(ホスト名)</label>
        <input className="set-input" value={form.host} placeholder="example.com"
          onChange={(e) => setForm({ ...form, host: e.target.value })} />
        <label className="set-label">ユーザー名 / メール</label>
        <input className="set-input" value={form.username} placeholder="you@example.com"
          onChange={(e) => setForm({ ...form, username: e.target.value })} />
        <label className="set-label">パスワード</label>
        <input className="set-input" type="password" value={form.password}
          onChange={(e) => setForm({ ...form, password: e.target.value })} />
        <button className="ai-btn" onClick={add}>＋ 登録する</button>
        <p className="ai-note">
          {secure
            ? '🔒 OSの鍵(DPAPI/Keychain)で暗号化保存されます。マスターパスワード不要。'
            : '⚠️ この環境ではOS暗号化が使えないため平文で保存されます。'}
        </p>
      </div>

      <div className="dash-card">
        <h3>保存済みパスワード</h3>
        {items.length === 0 && <div className="rec-reason">まだ登録がありません。</div>}
        {items.map((c) => {
          const key = c.host + ' ' + c.username
          return (
            <div key={key} className="pw-row">
              <div className="pw-info">
                <div className="rec-title">{c.host}</div>
                <div className="rec-reason">{c.username || '(ユーザー名なし)'}</div>
                {revealed[key] != null && <div className="pw-reveal">{revealed[key]}</div>}
              </div>
              <button className="ap-chip" onClick={() => reveal(c.host, c.username)}>
                {revealed[key] != null ? '隠す' : '表示'}
              </button>
              <button className="ap-chip" onClick={() => del(c.host, c.username)}>削除</button>
            </div>
          )
        })}
      </div>
    </>
  )
}

function SecurityTab(): JSX.Element {
  const [guard, setGuard] = useState<{
    enabled: boolean
    blockMalware: boolean
    guardDownloads: boolean
    hosts: number
    blocked: number
  } | null>(null)
  useEffect(() => {
    window.api.guardGet().then(setGuard)
  }, [])
  const setG = (patch: Record<string, unknown>): void => {
    if (!guard) return
    const next = { ...guard, ...patch }
    setGuard(next)
    window.api.guardSet(patch).then(() => window.api.guardGet().then(setGuard))
  }

  const [isDefault, setIsDefault] = useState<boolean | null>(null)
  const [clear, setClear] = useState({ cache: true, cookies: false, storage: false, history: false })
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    window.api.browserIsDefault().then((r) => setIsDefault(r.http && r.https))
  }, [])

  const makeDefault = async (): Promise<void> => {
    const r = await window.api.browserSetDefault()
    if (r.ok) {
      setIsDefault(true)
      pushToast({ title: '登録しました', body: 'OSの「既定のアプリ」設定で本アプリを選択してください。', kind: 'success' })
    } else {
      pushToast({ title: '登録に失敗', body: 'OS設定から手動で変更してください。', kind: 'warn' })
    }
  }

  const doClear = async (): Promise<void> => {
    if (!clear.cache && !clear.cookies && !clear.storage && !clear.history) return
    setBusy(true)
    const r = await window.api.clearData(clear)
    setBusy(false)
    if (r.ok) pushToast({ title: '消去しました', body: '選択した閲覧データを削除しました。', kind: 'success' })
    else pushToast({ title: '消去に失敗', body: r.error, kind: 'error' })
  }
  const toggle = (k: keyof typeof clear): void => setClear((c) => ({ ...c, [k]: !c[k] }))

  return (
    <>
      <div className="dash-card">
        <h3>セキュリティガード</h3>
        <label className="ap-row">
          <input type="checkbox" checked={!!guard?.enabled}
            onChange={(e) => setG({ enabled: e.target.checked })} />
          保護を有効にする
        </label>
        <label className="ap-row">
          <input type="checkbox" checked={!!guard?.blockMalware} disabled={!guard?.enabled}
            onChange={(e) => setG({ blockMalware: e.target.checked })} />
          マルウェア / フィッシングのサイトを遮断
        </label>
        <label className="ap-row">
          <input type="checkbox" checked={!!guard?.guardDownloads} disabled={!guard?.enabled}
            onChange={(e) => setG({ guardDownloads: e.target.checked })} />
          危険なダウンロード(.exe等)を警告
        </label>
        <p className="ai-note">
          🛡 広告・トラッカーをブロック中 ／ 既知の悪性ドメイン {guard ? guard.hosts.toLocaleString() : '—'} 件を登録
          {guard && guard.blocked > 0 ? ` ／ これまで ${guard.blocked} 件ブロック` : ''}
        </p>
      </div>

      <div className="dash-card">
        <h3>暗号化</h3>
        <p className="ai-note">保存したパスワードはOSの鍵で暗号化されています(マスターパスワード不要)。</p>
      </div>

      <div className="dash-card">
        <h3>既定のブラウザ(OS設定)</h3>
        <p className="ai-note">
          {isDefault === null ? '確認中…' : isDefault ? '✅ 本アプリが http/https に登録済みです。' : 'まだ既定に設定されていません。'}
        </p>
        <button className="ai-btn" onClick={makeDefault}>
          既定のブラウザにする
        </button>
      </div>

      <div className="dash-card">
        <h3>閲覧データの消去</h3>
        {([
          ['cache', 'キャッシュ'],
          ['cookies', 'Cookie'],
          ['storage', 'サイトのストレージ(localStorage / IndexedDB 等)'],
          ['history', '閲覧履歴']
        ] as [keyof typeof clear, string][]).map(([k, label]) => (
          <label key={k} className="ap-row">
            <input type="checkbox" checked={clear[k]} onChange={() => toggle(k)} />
            {label}
          </label>
        ))}
        <button className="ai-btn" disabled={busy} onClick={doClear}>
          {busy ? '消去中…' : '🗑 選択したデータを消去'}
        </button>
        <p className="ai-note">⚠️ ログイン状態が解除される場合があります。元に戻せません。</p>
      </div>
    </>
  )
}
