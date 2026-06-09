# Secure Browser (Electron版) 仕様まとめ

自分用のセキュア＆多機能ブラウザ。Electron + React + TypeScript + Vite(electron-vite)。

- メインプロセス: `src/main/index.ts`
- プリロード: `src/preload/index.ts`（contextBridge で `window.api` を公開）
- レンダラ: `src/renderer/src/`（React。ページ表示は `<webview>`）

---

## 1. ブラウザ基本

| 機能 | 内容 |
|------|------|
| タブ | favicon付き、追加/閉じる、アクティブ下線。シークレットタブは🕶＋紫表示 |
| ツールバー | 戻る/進む/更新/ホーム（SVGアイコン）、ピル型アドレスバー（先頭に検索アイコン・末尾に★） |
| アドレスバー | URL/検索語の自動判定。エンジン接頭辞 `g d yt w a gh map x`。**既定検索エンジンは設定で変更可**（Google/Bing/DuckDuckGo/Yahoo!JAPAN/Brave/Startpage） |
| ホームページ | 設定で指定（空なら検索エンジンのトップ） |
| ⋮メニュー | シークレットタブ／ブックマーク一覧・バー表示切替／ダウンロード／スクショ／録画／オーディオ／傾向とおすすめ／設定 |
| ページ内検索 | Ctrl+F |
| 右クリック | ページ: リンク/画像/選択テキストのコピー・新規タブ・Web検索・翻訳・画像保存・開発者ツール。アドレスバー: 元に戻す/切り取り/コピー/貼り付け/全選択 |
| 既定ブラウザ | http/https プロトコル登録（OSの「既定のアプリ」で選択）。外部から渡されたURLをタブで開く |
| 多重起動防止 | 単一インスタンス。2つ目の起動URLは既存ウィンドウで開く |

## 2. ブックマーク / 履歴

- ★で現在ページを登録/解除。**ブックマークバー**（既定オフ、メニューで切替）と**一覧パネル**（検索・削除）。`prefs.json` に永続化。
- 閲覧履歴を記録（`history.json`、最大8000件）。ダッシュボードで傾向・おすすめ表示、クリア可能。
- 任意でローカルAI(Ollama, localhost:11434)があれば傾向の自然文要約を生成。

## 3. セキュリティ

| 項目 | 実装 |
|------|------|
| プロセス分離 | `contextIsolation:true` / `nodeIntegration:false` / `sandbox:true` |
| webview 防御 | attach時に preload除去・nodeIntegration無効・contextIsolation/sandbox/webSecurity強制、危険な初期srcを about:blank に矯正 |
| ナビゲーション | メインUIのトップ遷移を禁止。webviewの `file:/chrome:/devtools:/view-source:` を遮断 |
| 外部リンク | `open-external` は http/https/mailto のみ許可 |
| 権限制御 | geolocation/usb/serial/hid/bluetooth/midi/openExternal を既定で拒否、デバイスアクセス全拒否 |
| セキュリティガード | マルウェア/フィッシングのドメインを公開ブロックリスト（blocklistproject、24hキャッシュ）で遮断。危険な実行ファイル(.exe等)DLを確認ダイアログでブロック |
| 広告/トラッカー | `@ghostery/adblocker-electron`（フル）を default + secret セッションに適用 |
| データ消去 | キャッシュ/Cookie/サイトストレージ/履歴を個別選択して削除 |

## 4. パスワード保管庫

- **OSの鍵（Windows DPAPI / mac Keychain）= `safeStorage`** で自動暗号化（`passwords.enc`）。
- **マスターパスワード不要**。サイトごとに登録・表示・削除（設定→🔑パスワード）。

## 5. プライバシー / 接続（匿名化）

- 接続モード: 直接 / システムプロキシ / **Tor経由（127.0.0.1:9050）** / 手動プロキシ（socks5/http）。
- User-Agent 偽装（なし/一般Chrome/Tor Browser風）、言語en-US偽装、**WebRTC実IP漏洩防止**、DNT送信。
- 「⚡接続をテスト」で現在の実IP・Tor判定を表示（`net` 経由）。
- ※ 簡易匿名化。Torは別途起動が必要（内蔵ではない）。

## 6. メディア

| 機能 | 内容 |
|------|------|
| 音声処理 | 10バンドEQ・音量均一化・高音質化・ハイレゾ化(エキサイター)・立体音響。**効果オフ(既定)時はグラフを作らずネイティブ再生**（YouTube軽量化） |
| 倍速 | 動画の playbackRate 変更 |
| PiP | ネイティブPiP（🗖アイコン） |
| ミニプレイヤー | アプリ内に浮かぶ自前シークバー付きプレイヤー（▭アイコン、ドラッグ移動、同一ページ内で安全に実装） |
| 再生中インジケータ | ツールバーに♪＋タイトル、PiP中はアイコン＆色変化 |
| YouTube広告スキップ | DOMベースでスキップ/早送り＋広告枠CSS非表示（no-blockセッションで動作） |
| スクリーンショット | Ctrl+Shift+S。ダウンロードフォルダに保存＋クリップボードへ |
| 画面録画 | Ctrl+Shift+E。`desktopCapturer`+`MediaRecorder` で .webm 保存、RECインジケータ |
| ダウンロード管理 | ダウンロードフォルダへ自動保存、進捗パネル(Ctrl+J)、開く/フォルダを開く |

## 7. 拡張機能

- **Chrome ウェブストアから直接インストール**（CRX取得→ヘッダ除去→Zip-slip対策付き安全展開→読み込み）。
- 解凍済みフォルダの読み込み（開発用）。
- **ユーザースクリプト**（Tampermonkey風。サイト別にJS/CSS注入、グロブマッチ、有効/無効）。

## 8. UI / UX・設定

- 統一SVGアイコン、薄型ツールバー、**中央モーダル＋左タテナビの設定画面**。
- 設定タブ: 全般 / アカウント / パスワード / 接続・匿名化 / 着せ替え / ショートカット / 通知 / 拡張機能 / スクリプト / セキュリティ。
- 着せ替え: 7プリセット＋アクセント色＋背景画像。アカウント(ローカルプロフィール)。通知(アプリ内トースト＋OSネイティブ)。
- **ショートカットは編集可能**（13アクション、キー再割り当て、`prefs.json` 保存）。

### ショートカット既定値

戻る `Alt+←` / 進む `Alt+→` / 更新 `Ctrl+R` / 新規タブ `Ctrl+T` / タブを閉じる `Ctrl+W` / アドレスバー `Ctrl+L` / 検索 `Ctrl+F` / シークレット `Ctrl+Shift+N` / ダウンロード `Ctrl+J` / スクショ `Ctrl+Shift+S` / 録画 `Ctrl+Shift+E` / PiP `Ctrl+Shift+P` / ミニプレイヤー `Ctrl+Shift+M`
（クリップボードの Ctrl+C/V/X/A・元に戻す等はアプリメニューで常時有効）

## 9. データ保存場所（userData）

`prefs.json`（テーマ/検索/通知/アカウント/ブックマーク/ショートカット/プライバシー/ガード/拡張パス）、`passwords.enc`、`history.json`、`audio-settings.json`、`malware-hosts.json`、`extensions/`。

## 10. ビルド / 配布

- 開発: `npm run dev` ／ ビルド: `npm run build`
- 配布: `dist\win-unpacked\SecureBrowser.exe`（ポータブル、依存込み）＋デスクトップショートアウト「Secure Browser」
- NSISインストーラ: `npm run build:win`（winCodeSignのシンボリックリンク作成にWindows開発者モード/管理者権限が必要）

## 既知の制約

- **Widevine DRM 非対応**: Spotify / Netflix 等の保護コンテンツは**再生不可**（標準Electronの制約。castlabs/electron-releases へ差し替えれば対応可能）。
- Spotify/YouTube はレイアウト・再生互換のため広告ブロック無しのセッションで表示。
- Electron本体にCVE勧告あり（権限拒否・sandbox・window.open拒否等のハードニングで実害は緩和。メジャー更新は要検証）。
