# Secure Browser (Electron版) 設計書

## 1. 技術スタック / 使用言語

| 分類 | 採用技術 | バージョン | 用途 |
|------|----------|-----------|------|
| 言語 | **TypeScript** | ^5.5.4 | main / preload / renderer すべて |
| 言語 | **TSX (React JSX)** | — | レンダラUI |
| 言語 | **CSS** | — | レンダラのスタイル（`index.css`） |
| 言語 | **JavaScript(文字列)** | — | webviewへ注入する実行スクリプト（`audio-processor` / `youtube-adskip` / ユーザースクリプト） |
| ランタイム | **Node.js**（Electron同梱） | Electron 37系 | メインプロセス |
| デスクトップ基盤 | **Electron** | ^37.2.0 | ウィンドウ・webview・IPC・OS連携 |
| UI | **React / React-DOM** | ^18.3.1 | レンダラ |
| バンドラ | **electron-vite**（Vite + Rollup/esbuild） | ^2.3.0 / vite ^5.4.0 | main/preload/renderer を個別ビルド |
| Reactプラグイン | **@vitejs/plugin-react** | ^4.3.1 | JSX/HMR |
| 配布 | **electron-builder** / **@electron/packager** | ^24.13.3 / ^20 | NSIS / ポータブル生成 |

### 依存ライブラリ（dependencies）

| ライブラリ | バージョン | 用途 |
|-----------|-----------|------|
| `@ghostery/adblocker-electron` | ^2.0.0 | 広告/トラッカーのネットワーク+コスメティックブロック |
| `cross-fetch` | ^4.0.0 | adblockerのフィルタ取得 |
| `adm-zip` | ^0.5.17 | Chrome拡張(CRX)のZIP展開 |

暗号化(safeStorage)・通知・スクショ・録画・プロキシ等は **Electron標準API + Node標準モジュール**のみで実装（追加依存なし）。

---

## 2. プロセス構成

```
┌─────────────────────────── Main Process (Node) ───────────────────────────┐
│  src/main/index.ts                                                         │
│   - BrowserWindow 生成 / アプリライフサイクル / 単一インスタンス           │
│   - ipcMain.handle(...) : 全機能のバックエンド                              │
│   - session(default / persist:youtube-noblock / secret) 設定               │
│   - webRequest(UA/言語/DNT) / proxy / permission / download / guard        │
│   - 広告ブロック(ghostery) / 拡張ロード / コンテキストメニュー(Menu)        │
└───────────────▲───────────────────────────────────────────────────────────┘
                │ contextBridge('api')          │ ipcRenderer.invoke / on
                │ (preload/index.ts)            ▼
┌─────────────────────────── Renderer (React, sandbox) ─────────────────────┐
│  src/renderer/src/  App.tsx ほか                                          │
│   - クロームUI(タブ/ツールバー/ブックマーク/設定モーダル/パネル群)         │
│   - <webview> を各タブに対応させて実ページを表示                            │
│   - dom-ready 時に audio-processor / youtube-adskip / userscript を注入     │
└───────────────▲───────────────────────────────────────────────────────────┘
                │ executeJavaScript で注入 / イベント購読
                ▼
        <webview> (ページごとの隔離レンダラ。main world にスクリプト注入)
```

- **contextIsolation 有効・nodeIntegration 無効・sandbox 有効**。レンダラは `window.api`（preloadで公開した限定API）経由でのみmainと通信。

---

## 3. ディレクトリ / モジュール構成

```
secure-browser/
├─ src/
│  ├─ main/index.ts            メインプロセス（全IPCハンドラ・セッション・セキュリティ）
│  ├─ preload/index.ts         window.api（contextBridge）
│  ├─ preload/index.d.ts       Api 型の global 宣言
│  └─ renderer/
│     ├─ index.html            CSP 付きエントリ
│     └─ src/
│        ├─ main.tsx           React マウント
│        ├─ App.tsx            ブラウザ本体（タブ/ナビ/ショートカット/メディア）
│        ├─ index.css          全スタイル
│        ├─ Icons.tsx          SVGアイコン
│        ├─ SettingsPanel.tsx  設定（10タブ）
│        ├─ Dashboard.tsx      傾向/おすすめ/履歴
│        ├─ AudioPanel.tsx     オーディオ/動画設定
│        ├─ BookmarkBar.tsx / BookmarksPanel.tsx   ブックマーク
│        ├─ DownloadsPanel.tsx ダウンロード一覧
│        ├─ Toast.tsx          アプリ内通知
│        ├─ theme.ts           着せ替え（CSS変数）
│        ├─ searchengines.ts   既定検索エンジン
│        ├─ shortcuts.ts       ショートカット定義/正規化
│        ├─ userscripts.ts     ユーザースクリプト（マッチ/注入生成）
│        ├─ audio-settings.ts  音声設定の型/既定/プリセット
│        ├─ audio-processor.ts 注入用: Web Audio処理 + PiP + ミニプレイヤー
│        ├─ youtube-adskip.ts  注入用: YouTube広告スキップ
│        └─ analytics.ts       履歴分析
├─ electron.vite.config.ts     ビルド設定（adblocker/adm-zip を external）
├─ package.json                スクリプト / electron-builder 設定
└─ dist/win-unpacked/          ポータブル成果物
```

---

## 4. IPC 設計（main ↔ renderer）

`renderer → main`（`ipcRenderer.invoke` / `ipcMain.handle`）：

| チャンネル | 引数 → 戻り | 機能 |
|-----------|-----------|------|
| `open-external` | url → bool | 外部ブラウザで開く(スキーム検証) |
| `prefs:get` / `prefs:set` | / patch → obj/bool | 一般設定 |
| `browser:isDefault` / `browser:setDefault` | → 状態 | 既定ブラウザ登録 |
| `data:clear` | opts → ok | キャッシュ/Cookie/ストレージ/履歴の消去 |
| `privacy:get` / `:set` / `:test` | cfg → ok / IP判定 | プロキシ・UA・WebRTC・接続テスト |
| `security:getGuard` / `:setGuard` | cfg → 状態 | マルウェア遮断・DL警告 |
| `notify:show` | {title,body} → bool | OSネイティブ通知 |
| `ext:list` / `:add` / `:installFromStore` / `:remove` | → 情報 | 拡張機能管理 |
| `vault:secureAvailable` / `:list` / `:get` / `:reveal` / `:add` / `:delete` | → 資格情報 | パスワード保管庫 |
| `audio:get` / `:set` | → 設定 | 音声設定の永続化 |
| `history:record` / `:get` / `:clear` | → 履歴 | 閲覧履歴 |
| `ai:insight` | report → text | Ollama要約(任意) |
| `media:saveScreenshot` / `:getScreenSource` / `:saveRecording` | → path/source | スクショ・録画 |
| `dl:openFile` / `:openFolder` | path → | DLファイルを開く |

`main → renderer`（`webContents.send` / `ipcRenderer.on`）：

| イベント | ペイロード | 用途 |
|---------|-----------|------|
| `open-in-new-tab` | url | 新規タブで開く要求（window.open/メニュー/外部URL） |
| `security:blocked` | {type, detail} | ガードがブロックした通知 |
| `download:event` | {kind,id,...} | ダウンロード進捗(start/progress/done) |

---

## 5. セッション / パーティション設計

| セッション | 用途 | 広告ブロック | 永続性 |
|-----------|------|------------|--------|
| `defaultSession` | 通常ページ | あり | 永続 |
| `persist:youtube-noblock` | YouTube / Spotify | なし | 永続 |
| `secret`（persist無し） | シークレットタブ | あり | メモリのみ |

- 各セッションへ共通で: `onBeforeSendHeaders`(UA/言語/DNT)・`setProxy`・`setPermissionRequestHandler`・`will-download` を設置。
- セッション不一致のリンク遷移は、正しいパーティションの新規タブに差し替え（YouTube真っ白対策）。

---

## 6. データ永続化（`app.getPath('userData')`）

| ファイル | 形式 | 暗号化 |
|---------|------|--------|
| `prefs.json` | JSON | 平文（テーマ/検索/通知/アカウント/ブックマーク/ショートカット/プライバシー/ガード/拡張パス） |
| `passwords.enc` | base64(nonce+暗号文) | **safeStorage(OS鍵, DPAPI/Keychain)** |
| `history.json` | JSON配列 | 平文（最大8000件） |
| `audio-settings.json` | JSON | 平文 |
| `malware-hosts.json` | JSON{ts,hosts[]} | 平文（24hキャッシュ） |
| `extensions/<id>/` | 展開済みCRX | — |

---

## 7. 注入スクリプト（webview main world）

`webview.executeJavaScript(文字列, userGesture)` でページ内に注入。

- **audio-processor.ts**: `window.__sbAudio` を定義。`apply()`(EQ等)・`setSpeed()`・`pip()`(ネイティブPiP)・`miniplayer()`(アプリ内浮遊プレイヤー＋自前シークバー)・`nowPlaying()`/`isPipOn()`。効果がニュートラルなら Web Audio グラフを作らず軽量化。Media Session で位置情報を更新。
- **youtube-adskip.ts**: `.ad-showing` 検知でスキップボタン押下/ミュート早送り、広告枠CSS非表示。1秒間隔ポーリング + 250ms間引きの MutationObserver。
- **userscripts**: `matches(pattern,url)` でグロブ判定し、JSは即時関数、CSSは`<style>`挿入として注入。

---

## 8. セキュリティ設計（多層防御）

1. **レンダラ隔離**: contextIsolation / sandbox / nodeIntegration無効 / CSP(`index.html`)。
2. **webview強制設定**: `will-attach-webview` で危険設定を無効化、webSecurity有効。
3. **ナビゲーション制御**: メインUIのトップ遷移禁止、webviewのローカルスキーム遮断。
4. **権限**: 位置情報/USB/HID/シリアル/Bluetooth/MIDI/openExternal を拒否、デバイス選択拒否。
5. **コンテンツ**: 広告/トラッカー(ghostery) + マルウェア/フィッシング(blocklist) 遮断、危険DL警告。
6. **データ保護**: パスワードを safeStorage で暗号化。
7. **拡張展開**: CRXの **Zip-slip** をパス検証で防止。
8. **通信匿名化**: プロキシ/Tor、UA/言語偽装、WebRTC実IP漏洩防止、DNT。

---

## 9. 起動シーケンス（main）

```
requestSingleInstanceLock → (取得失敗なら quit)
app.whenReady:
  ├─ prefs から privacy / guard を復元
  ├─ 各セッションに header/download/permission ハンドラ設置
  ├─ setupAppMenu()（コピペ等のアクセラレータ）
  ├─ setupAdblocker()（default + secret に適用）
  ├─ restoreExtensions()（保存パスを再ロード）
  ├─ applyPrivacy()（proxy/WebRTC）
  ├─ loadBlocklists()（非同期、起動を遅らせない）
  ├─ createWindow()
  └─ 起動引数のURLがあれば did-finish-load 後にタブで開く
```

---

## 10. ビルド / 配布パイプライン

```
npm run build        electron-vite build → out/{main,preload,renderer}
npm run dev          electron-vite dev（HMR）
npm run build:win    electron-vite build && electron-builder --win（NSIS）
ポータブル化         @electron/packager → dist/win-unpacked（または electron-builder --dir）
asar 更新            npx asar extract/pack で out/ を差し替え（署名ツール不要）
```

- `electron.vite.config.ts`: ネイティブ/動的requireを壊さないため `@ghostery/adblocker-electron` と `adm-zip` を Rollup external 指定。
- electron-builder の NSIS は winCodeSign のシンボリックリンク作成にWindows開発者モード/管理者権限が必要。

---

## 11. 既知の制約 / 技術的負債

- **Widevine DRM 非対応**（標準Electron）。Spotify/Netflix 等は再生不可。`castlabs/electron-releases` 差し替えで対応可能。
- Electron 37系に CVE 勧告あり（権限拒否・sandbox・window.open拒否等で実害は緩和）。メジャー更新は要動作検証。
- 全タブの `<webview>` を常時マウントするためタブ数に比例してメモリ増。
