// キーボードショートカットの定義と、設定で編集可能にするためのユーティリティ。
// バインドは "Ctrl+Shift+KeyS" のように 修飾キー + e.code で表す(物理キー基準)。

export interface ShortcutAction {
  id: string
  label: string
  default: string
}

export const ACTIONS: ShortcutAction[] = [
  { id: 'back', label: '戻る', default: 'Alt+ArrowLeft' },
  { id: 'forward', label: '進む', default: 'Alt+ArrowRight' },
  { id: 'reload', label: '再読み込み', default: 'Ctrl+KeyR' },
  { id: 'newTab', label: '新しいタブ', default: 'Ctrl+KeyT' },
  { id: 'closeTab', label: 'タブを閉じる', default: 'Ctrl+KeyW' },
  { id: 'focusAddress', label: 'アドレスバーへ', default: 'Ctrl+KeyL' },
  { id: 'find', label: 'ページ内検索', default: 'Ctrl+KeyF' },
  { id: 'secretTab', label: 'シークレットタブ', default: 'Ctrl+Shift+KeyN' },
  { id: 'downloads', label: 'ダウンロード一覧', default: 'Ctrl+KeyJ' },
  { id: 'screenshot', label: 'スクリーンショット', default: 'Ctrl+Shift+KeyS' },
  { id: 'record', label: '画面録画 開始/停止', default: 'Ctrl+Shift+KeyE' },
  { id: 'pip', label: 'ピクチャーインピクチャ', default: 'Ctrl+Shift+KeyP' },
  { id: 'miniplayer', label: 'ミニプレイヤー', default: 'Ctrl+Shift+KeyM' }
]

export const DEFAULT_BINDINGS: Record<string, string> = Object.fromEntries(
  ACTIONS.map((a) => [a.id, a.default])
)

const MOD_KEYS = new Set([
  'ControlLeft', 'ControlRight', 'AltLeft', 'AltRight',
  'ShiftLeft', 'ShiftRight', 'MetaLeft', 'MetaRight'
])

// キーイベントを正規化したコンボ文字列に変換。修飾キーのみなら空文字。
export function comboFromEvent(e: KeyboardEvent): string {
  const code = e.code || e.key
  if (MOD_KEYS.has(code)) return ''
  const parts: string[] = []
  if (e.ctrlKey || e.metaKey) parts.push('Ctrl')
  if (e.altKey) parts.push('Alt')
  if (e.shiftKey) parts.push('Shift')
  parts.push(code)
  return parts.join('+')
}

// マウスのサブボタンをコンボ化。左(0)/右(2)はUI操作用に除外し、
// 中ボタン(1)・サイドボタン(戻る=3 / 進む=4)を対象にする。
export function comboFromMouse(e: MouseEvent): string {
  const b = e.button
  if (b === 0 || b === 2) return ''
  const parts: string[] = []
  if (e.ctrlKey || e.metaKey) parts.push('Ctrl')
  if (e.altKey) parts.push('Alt')
  if (e.shiftKey) parts.push('Shift')
  parts.push('Mouse' + b)
  return parts.join('+')
}

// 表示用にコンボを読みやすく整形(例: "Ctrl+Shift+KeyS" → "Ctrl + Shift + S")
const PRETTY: Record<string, string> = {
  ArrowLeft: '←', ArrowRight: '→', ArrowUp: '↑', ArrowDown: '↓',
  Space: 'Space', Escape: 'Esc', Enter: 'Enter', Backspace: 'Backspace', Tab: 'Tab',
  Mouse1: '中ボタン', Mouse3: 'マウス戻る(X1)', Mouse4: 'マウス進む(X2)'
}
export function prettyCombo(combo: string): string {
  if (!combo) return '—'
  return combo
    .split('+')
    .map((p) => PRETTY[p] || p.replace(/^Key/, '').replace(/^Digit/, '') || p)
    .join(' + ')
}

// バインド(actionId→combo)からコンボ→actionId の逆引きを作る
export function buildLookup(bindings: Record<string, string>): Record<string, string> {
  const map: Record<string, string> = {}
  for (const id of Object.keys(bindings)) {
    const c = bindings[id]
    if (c) map[c] = id
  }
  return map
}
