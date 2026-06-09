// ブラウザ着せ替え(テーマ)定義。CSS変数を:rootに流し込んで切り替える。

export interface Theme {
  bg: string
  bg2: string
  bg3: string
  fg: string
  fgDim: string
  accent: string
}

export interface ThemeSettings {
  preset: string // プリセット名 or 'custom'
  accent: string // アクセント色の上書き(空なら preset 既定)
  bgImage: string // 背景画像URL/データURL(任意)
  bgOpacity: number // 背景画像の不透明度 0–1
}

export const PRESETS: Record<string, Theme> = {
  ミッドナイト: { bg: '#1a1a1e', bg2: '#26262c', bg3: '#32323a', fg: '#e6e6ea', fgDim: '#9a9aa5', accent: '#4f8cff' },
  ディープブルー: { bg: '#0f1626', bg2: '#162236', bg3: '#1f3050', fg: '#e8eefc', fgDim: '#8aa0c0', accent: '#3da9fc' },
  フォレスト: { bg: '#13201a', bg2: '#1b2c24', bg3: '#264236', fg: '#e7f3ec', fgDim: '#8fb3a3', accent: '#4caf80' },
  サンセット: { bg: '#241318', bg2: '#331b22', bg3: '#4a2730', fg: '#fbe9ec', fgDim: '#c79aa4', accent: '#ff7a59' },
  モノクロ: { bg: '#161616', bg2: '#212121', bg3: '#2e2e2e', fg: '#ececec', fgDim: '#9a9a9a', accent: '#b0b0b0' },
  ライト: { bg: '#f4f5f7', bg2: '#ffffff', bg3: '#e6e8ec', fg: '#1c1d22', fgDim: '#6b6d76', accent: '#2f6df6' },
  サクラ: { bg: '#241a20', bg2: '#33232c', bg3: '#48303d', fg: '#fbeef4', fgDim: '#c89bb0', accent: '#ff6fa5' }
}

export const DEFAULT_THEME: ThemeSettings = {
  preset: 'ミッドナイト',
  accent: '',
  bgImage: '',
  bgOpacity: 0.25
}

export function applyTheme(s: ThemeSettings): void {
  const base = PRESETS[s.preset] || PRESETS['ミッドナイト']
  const accent = s.accent || base.accent
  const root = document.documentElement.style
  root.setProperty('--bg', base.bg)
  root.setProperty('--bg-2', base.bg2)
  root.setProperty('--bg-3', base.bg3)
  root.setProperty('--fg', base.fg)
  root.setProperty('--fg-dim', base.fgDim)
  root.setProperty('--accent', accent)

  // 背景画像(アプリ全体のうっすら背景)
  const layer = document.getElementById('sb-bg-layer') as HTMLDivElement | null
  if (layer) {
    if (s.bgImage) {
      layer.style.backgroundImage = `url("${s.bgImage}")`
      layer.style.opacity = String(s.bgOpacity)
      layer.style.display = 'block'
    } else {
      layer.style.display = 'none'
    }
  }
}
