import * as electron from 'electron'
import * as http from 'http'
import * as fs from 'fs'
import * as path from 'path'
import * as crypto from 'crypto'
import { innertube, tx, collect, findCont } from './innertube'
import { chatItem, chatFetch } from './fika-chat'

// 自作YouTubeフロントエンドをアプリ内のローカルサーバーで配信する(localhost:8123)。
// OAuth(GIS)や埋め込みプレイヤーは正しいoriginを要求し file:// では動かないため、
// アプリ自身が静的サーバーを立てて配信する。外部サーバー(python等)は不要になる。
let localSiteServer: ReturnType<typeof http.createServer> | null = null
// ループバックOAuth用の一時状態(主プロセス内メモリ)
let oauthVerifier = '',
  oauthState = '',
  oauthCid = '',
  oauthSecret = '',
  oauthRefresh = '',
  oauthToken = '',
  oauthTokenExp = 0
function b64url(buf: Buffer): string {
  return buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}
// Googleのポリシー上 "localhost" 名は嫌われるため、ループバックは IP literal 127.0.0.1 を使う。
// デスクトップ アプリ型クライアントなら、このループバックIPはリダイレクトURI登録不要で通る。
// サーバーはデュアルスタックなので 127.0.0.1 でも応答する。
const OAUTH_REDIRECT = 'http://127.0.0.1:8123'
// 一度認証したら次回から自動ログインするための永続化(リフレッシュトークン)。
function oauthFile() {
  return path.join(electron.app.getPath('userData'), 'yt_oauth.json')
}
function loadOauthPersist() {
  try {
    const f = oauthFile()
    if (fs.existsSync(f)) {
      const j = JSON.parse(fs.readFileSync(f, 'utf8'))
      oauthRefresh = j.refresh_token || ''
      oauthCid = j.client_id || ''
      oauthSecret = j.client_secret || ''
    }
  } catch (e) {
    /* ignore */
  }
}
function saveOauthPersist() {
  try {
    fs.writeFileSync(
      oauthFile(),
      JSON.stringify({ refresh_token: oauthRefresh, client_id: oauthCid, client_secret: oauthSecret })
    )
  } catch (e) {
    /* ignore */
  }
}
// リフレッシュトークンで新しいアクセストークンを取得(ブラウザ認証不要)
async function refreshAccessToken(): Promise<boolean> {
  if (!oauthRefresh || !oauthCid || !oauthSecret) return false
  try {
    const body = new URLSearchParams({
      client_id: oauthCid,
      client_secret: oauthSecret,
      grant_type: 'refresh_token',
      refresh_token: oauthRefresh
    })
    const r = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body
    })
    const j = (await r.json()) as { access_token?: string; expires_in?: number }
    if (j.access_token) {
      oauthToken = j.access_token
      oauthTokenExp = Date.now() + (j.expires_in || 3600) * 1000
      return true
    }
  } catch (e) {
    /* ignore */
  }
  return false
}
// InnerTube 応答のサーバー側キャッシュ（全 webview/タブで共有・プロセス内のみ＝再起動でクリア）
const itCache = new Map<string, { t: number; data: string }>()

function startLocalSite() {
  if (localSiteServer) return
  // 個人用機能(Fika): youtube.html が存在するビルドでのみ起動する。
  // 配布用ビルドにこのファイルを含めなければ、他環境では一切起動しない(プロキシ等も休眠)。
  const file = path.join(electron.app.getAppPath(), 'youtube.html')
  if (!fs.existsSync(file)) {
    console.log('[localsite] youtube.html が無いため起動しません(個人用機能オフ)')
    return
  }
  loadOauthPersist()
  try {
    const siteHandler = async (req: http.IncomingMessage, res: http.ServerResponse): Promise<void> => {
      try {
        const u = new URL(req.url || '/', 'http://localhost:8123')
        const p = u.pathname
        // 認証開始: PKCE生成 → システムの本物ブラウザでGoogle同意画面を開く
        if (p === '/login') {
          oauthCid = u.searchParams.get('cid') || ''
          oauthSecret = u.searchParams.get('secret') || ''
          oauthVerifier = b64url(crypto.randomBytes(48))
          const challenge = b64url(crypto.createHash('sha256').update(oauthVerifier).digest())
          oauthState = b64url(crypto.randomBytes(16))
          oauthToken = ''
          const auth =
            'https://accounts.google.com/o/oauth2/v2/auth?' +
            new URLSearchParams({
              client_id: oauthCid,
              redirect_uri: OAUTH_REDIRECT,
              response_type: 'code',
              scope: 'https://www.googleapis.com/auth/youtube',
              code_challenge: challenge,
              code_challenge_method: 'S256',
              state: oauthState,
              access_type: 'offline',
              prompt: 'consent'
            }).toString()
          electron.shell.openExternal(auth)
          res.writeHead(200, { 'Content-Type': 'application/json' })
          res.end('{"ok":true}')
          return
        }
        // リダイレクト受領(ルートにcode付きで戻る): code をトークンに交換して保存
        if (u.searchParams.get('code') && u.searchParams.get('state')) {
          const code = u.searchParams.get('code')
          const st = u.searchParams.get('state')
          if (!code || st !== oauthState) {
            res.writeHead(400, { 'Content-Type': 'text/html; charset=utf-8' })
            res.end('<h2>認証に失敗しました（state不一致）</h2>')
            return
          }
          try {
            const body = new URLSearchParams({
              code,
              client_id: oauthCid,
              client_secret: oauthSecret,
              redirect_uri: OAUTH_REDIRECT,
              grant_type: 'authorization_code',
              code_verifier: oauthVerifier
            })
            const r = await fetch('https://oauth2.googleapis.com/token', {
              method: 'POST',
              headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
              body
            })
            const j = (await r.json()) as {
              access_token?: string
              expires_in?: number
              refresh_token?: string
            }
            if (j.access_token) {
              oauthToken = j.access_token
              oauthTokenExp = Date.now() + (j.expires_in || 3600) * 1000
            }
            // リフレッシュトークンを永続化 → 次回から自動ログイン
            if (j.refresh_token) {
              oauthRefresh = j.refresh_token
              saveOauthPersist()
            }
            res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' })
            res.end(
              '<body style="font-family:system-ui;background:#0c0c16;color:#eee;text-align:center;padding:60px"><h2>✅ 認証完了</h2><p>このタブを閉じて、ブラウザに戻ってください。次回からは自動でログインされます。</p></body>'
            )
          } catch (e) {
            res.writeHead(500, { 'Content-Type': 'text/html; charset=utf-8' })
            res.end('<h2>トークン取得に失敗しました</h2>')
          }
          return
        }
        // フロントがポーリングしてトークンを受け取る
        if (p === '/token') {
          // アクセストークンが無効ならリフレッシュトークンで自動更新(ブラウザ認証不要)
          if (!(oauthToken && Date.now() < oauthTokenExp)) {
            await refreshAccessToken()
          }
          const ok = oauthToken && Date.now() < oauthTokenExp
          res.writeHead(200, { 'Content-Type': 'application/json' })
          res.end(JSON.stringify({ token: ok ? oauthToken : '' }))
          return
        }
        // 保存済みログインを破棄(スコープ変更時などに再認証させる)
        if (p === '/relogin') {
          oauthToken = ''
          oauthTokenExp = 0
          oauthRefresh = ''
          try {
            const f = oauthFile()
            if (fs.existsSync(f)) fs.unlinkSync(f)
          } catch (e) {
            /* ignore */
          }
          res.writeHead(200, { 'Content-Type': 'application/json' })
          res.end('{"ok":true}')
          return
        }
        // ショート判定: youtube.com/shorts/{id} が 200=ショート / 3xxリダイレクト=通常動画。
        // ブラウザはCORSで叩けないため、内蔵サーバー(Node)が代理で確認する。
        if (p === '/shortscheck') {
          const ids = (u.searchParams.get('ids') || '').split(',').filter(Boolean).slice(0, 50)
          const checkOne = async (vid: string) => {
            try {
              const ac = new AbortController()
              const to = setTimeout(() => ac.abort(), 4000)
              const r = await fetch('https://www.youtube.com/shorts/' + vid, {
                method: 'HEAD',
                redirect: 'manual',
                signal: ac.signal
              })
              clearTimeout(to)
              return { id: vid, short: r.status >= 200 && r.status < 300 }
            } catch (e) {
              return { id: vid, short: false }
            }
          }
          const results = await Promise.all(ids.map(checkOne))
          const shorts = results.filter((x) => x.short).map((x) => x.id)
          res.writeHead(200, { 'Content-Type': 'application/json' })
          res.end(JSON.stringify({ shorts }))
          return
        }
        // ライブチャットのリプレイ: アーカイブは v= だけでは出ないため、視聴ページから
        // continuation トークンを抽出して live_chat_replay の埋め込みURLを返す。
        if (p === '/chatframe') {
          const vid = (u.searchParams.get('id') || '').replace(/[^a-zA-Z0-9_-]/g, '')
          try {
            const r = await fetch('https://www.youtube.com/watch?v=' + vid, {
              headers: {
                'User-Agent':
                  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36',
                'Accept-Language': 'ja'
              }
            })
            const html = await r.text()
            let cont = ''
            const m = html.match(/"liveChatRenderer":\{[\s\S]{0,4000}?"continuation":"([^"]+)"/)
            if (m) cont = m[1]
            res.writeHead(200, { 'Content-Type': 'application/json' })
            res.end(
              JSON.stringify({
                url: cont ? 'https://www.youtube.com/live_chat_replay?continuation=' + cont : ''
              })
            )
          } catch (e) {
            res.writeHead(200, { 'Content-Type': 'application/json' })
            res.end(JSON.stringify({ url: '' }))
          }
          return
        }
        // チャット continuation 取得: InnerTube の next から conversationBar.liveChatRenderer を読む
        // （watchページHTMLにはもう含まれないため）。ライブ/アーカイブ両対応。
        if (p === '/chatinit') {
          const vid = (u.searchParams.get('id') || '').replace(/[^a-zA-Z0-9_-]/g, '')
          const cver = '2.20240101.00.00'
          try {
            const r = await fetch(
              'https://www.youtube.com/youtubei/v1/next?key=AIzaSyAO_FJ2SlqU8Q4STEHLGCilw_Y9_11qcW8&prettyPrint=false',
              {
                method: 'POST',
                headers: {
                  'Content-Type': 'application/json',
                  'User-Agent':
                    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36'
                },
                body: JSON.stringify({
                  context: { client: { clientName: 'WEB', clientVersion: cver, hl: 'ja', gl: 'JP' } },
                  videoId: vid
                })
              }
            )
            const j: any = await r.json()
            const cb =
              j.contents &&
              j.contents.twoColumnWatchNextResults &&
              j.contents.twoColumnWatchNextResults.conversationBar
            const lcr = cb && cb.liveChatRenderer
            let cont = ''
            const c0 = lcr && lcr.continuations && lcr.continuations[0]
            if (c0) {
              cont =
                (c0.reloadContinuationData && c0.reloadContinuationData.continuation) ||
                (c0.timedContinuationData && c0.timedContinuationData.continuation) ||
                ''
            }
            res.writeHead(200, { 'Content-Type': 'application/json' })
            res.end(JSON.stringify({ key: '', cver, continuation: cont }))
          } catch (e) {
            res.writeHead(200, { 'Content-Type': 'application/json' })
            res.end(JSON.stringify({ key: '', cver, continuation: '' }))
          }
          return
        }
        // チャット整形を共通化（テキスト＋カスタム絵文字＝メンバー限定スタンプを画像で返す）
        // アーカイブ（リプレイ）：再生位置(off)付きで返す
        if (p === '/chatnext') {
          const cver = u.searchParams.get('cver') || '2.20240101.00.00'
          const cont = u.searchParams.get('cont') || ''
          try {
            const j: any = await chatFetch('get_live_chat_replay', cver, cont)
            const lc = (j.continuationContents && j.continuationContents.liveChatContinuation) || {}
            const next =
              (((lc.continuations || [])[0] || {}).liveChatReplayContinuationData || {})
                .continuation || ''
            const messages: any[] = []
            for (const a of lc.actions || []) {
              const rep = a.replayChatItemAction
              if (!rep) continue
              const off = parseInt(rep.videoOffsetTimeMsec || '0', 10)
              for (const inner of rep.actions || []) {
                const o = chatItem(inner.addChatItemAction && inner.addChatItemAction.item)
                if (o) messages.push({ off, ...o })
              }
            }
            res.writeHead(200, { 'Content-Type': 'application/json' })
            res.end(JSON.stringify({ messages, continuation: next }))
          } catch (e) {
            res.writeHead(200, { 'Content-Type': 'application/json' })
            res.end(JSON.stringify({ messages: [], continuation: '' }))
          }
          return
        }
        // ライブ中：next continuation と次ポーリングまでの timeoutMs を返す
        if (p === '/chatlive') {
          const cver = u.searchParams.get('cver') || '2.20240101.00.00'
          const cont = u.searchParams.get('cont') || ''
          try {
            const j: any = await chatFetch('get_live_chat', cver, cont)
            const lc = (j.continuationContents && j.continuationContents.liveChatContinuation) || {}
            const cd = (lc.continuations || [])[0] || {}
            const c2 =
              cd.invalidationContinuationData ||
              cd.timedContinuationData ||
              cd.reloadContinuationData ||
              {}
            const messages: any[] = []
            for (const a of lc.actions || []) {
              const o = chatItem(a.addChatItemAction && a.addChatItemAction.item)
              if (o) messages.push(o)
            }
            res.writeHead(200, { 'Content-Type': 'application/json' })
            res.end(
              JSON.stringify({
                messages,
                continuation: c2.continuation || '',
                timeoutMs: c2.timeoutMs || 4000
              })
            )
          } catch (e) {
            res.writeHead(200, { 'Content-Type': 'application/json' })
            res.end(JSON.stringify({ messages: [], continuation: '', timeoutMs: 5000 }))
          }
          return
        }
        // ===== InnerTube プロキシ（キーレス・クォータ無し）=====
        // 公式 Data API の代わりに YouTube 内部API(youtubei/v1)を叩き、正規化済みJSONを返す。
        if (p.startsWith('/yt/')) {
          // サーバー側 InnerTube キャッシュ（プロセス共有・約3分・最大600件）
          const ckey = req.url || p
          if (p === '/yt/cacheclear') {
            const n = itCache.size
            itCache.clear()
            res.writeHead(200, { 'Content-Type': 'application/json' })
            res.end(JSON.stringify({ cleared: n }))
            return
          }
          if (p === '/yt/cachestat') {
            res.writeHead(200, { 'Content-Type': 'application/json' })
            res.end(JSON.stringify({ size: itCache.size }))
            return
          }
          const chit = itCache.get(ckey)
          if (chit && Date.now() - chit.t < 180000) {
            res.writeHead(200, { 'Content-Type': 'application/json', 'X-Cache': 'HIT' })
            res.end(chit.data)
            return
          }
          const sendJ = (obj: any): void => {
            const s = JSON.stringify(obj)
            // 正常応答のみキャッシュ（エラーは保持しない）。容量超過は古いものから破棄。
            if (obj && !obj.error) {
              if (itCache.size > 600) {
                const k = itCache.keys().next().value
                if (k) itCache.delete(k)
              }
              itCache.set(ckey, { t: Date.now(), data: s })
            }
            res.writeHead(200, { 'Content-Type': 'application/json' })
            res.end(s)
          }
          try {
            if (p === '/yt/search') {
              const q = u.searchParams.get('q') || ''
              const cont = u.searchParams.get('cont') || ''
              const order = u.searchParams.get('order') || 'relevance'
              const sp: any = {
                relevance: 'CAASAhAB',
                date: 'CAISAhAB',
                viewCount: 'CAMSAhAB',
                rating: 'CAESAhAB'
              }
              const j = cont
                ? await innertube('search', { continuation: cont })
                : await innertube('search', { query: q, params: sp[order] || 'CAASAhAB' })
              const out: any[] = []
              collect(j, out, new Set())
              sendJ({ items: out, cont: findCont(j) })
              return
            }
            if (p === '/yt/playlist') {
              const pid = u.searchParams.get('pid') || ''
              const cont = u.searchParams.get('cont') || ''
              const j = cont
                ? await innertube('browse', { continuation: cont })
                : await innertube('browse', { browseId: 'VL' + pid })
              const out: any[] = []
              collect(j, out, new Set())
              sendJ({ items: out, cont: findCont(j) })
              return
            }
            if (p === '/yt/related') {
              const id = u.searchParams.get('id') || ''
              const j = await innertube('next', { videoId: id })
              const sec =
                j.contents &&
                j.contents.twoColumnWatchNextResults &&
                j.contents.twoColumnWatchNextResults.secondaryResults
              const out: any[] = []
              collect(sec || {}, out, new Set())
              if (!out.length) collect(j, out, new Set()) // 新レイアウトのフォールバック
              sendJ({ items: out })
              return
            }
            if (p === '/yt/trending') {
              const j = await innertube('browse', { browseId: 'FEtrending' })
              const out: any[] = []
              collect(j, out, new Set())
              sendJ({ items: out })
              return
            }
            if (p === '/yt/channel') {
              const cid = u.searchParams.get('cid') || ''
              const j = await innertube('browse', { browseId: cid })
              const h = (j.header && (j.header.c4TabbedHeaderRenderer || j.header.pageHeaderRenderer)) || {}
              const meta = (j.metadata && j.metadata.channelMetadataRenderer) || {}
              let title = tx(h.title) || meta.title || ''
              let thumb = ''
              const av = (h.avatar && h.avatar.thumbnails) || (meta.avatar && meta.avatar.thumbnails) || []
              if (av.length) thumb = av[av.length - 1].url
              sendJ({
                title,
                thumb,
                subText: tx(h.subscriberCountText),
                desc: meta.description || ''
              })
              return
            }
            if (p === '/yt/video') {
              const id = u.searchParams.get('id') || ''
              const j = await innertube('player', { videoId: id })
              const vd = j.videoDetails || {}
              const mf = (j.microformat && j.microformat.playerMicroformatRenderer) || {}
              sendJ({
                id,
                title: vd.title || '',
                channel: vd.author || '',
                cid: vd.channelId || '',
                viewsText: vd.viewCount ? Number(vd.viewCount).toLocaleString('ja-JP') + ' 回視聴' : '',
                dateText: mf.publishDate || '',
                desc: vd.shortDescription || '',
                durationSec: parseInt(vd.lengthSeconds || '0', 10),
                live: !!vd.isLive,
                isStream: !!vd.isLiveContent,
                upcoming: !!vd.isUpcoming,
                startTime: (mf.liveBroadcastDetails && mf.liveBroadcastDetails.startTimestamp) || '',
                keywords: vd.keywords || [],
                category: mf.category || ''
              })
              return
            }
            if (p === '/yt/comments') {
              const id = u.searchParams.get('id') || ''
              let cont = u.searchParams.get('cont') || ''
              if (!cont) {
                const jn = await innertube('next', { videoId: id })
                const walk = (node: any): string => {
                  if (!node || typeof node !== 'object') return ''
                  if (Array.isArray(node)) {
                    for (const x of node) {
                      const r = walk(x)
                      if (r) return r
                    }
                    return ''
                  }
                  if (
                    node.itemSectionRenderer &&
                    node.itemSectionRenderer.sectionIdentifier === 'comment-item-section'
                  ) {
                    const c = findCont(node.itemSectionRenderer)
                    if (c) return c
                  }
                  for (const k of Object.keys(node)) {
                    const r = walk(node[k])
                    if (r) return r
                  }
                  return ''
                }
                cont = walk(jn)
                if (!cont) {
                  sendJ({ items: [], cont: '' })
                  return
                }
              }
              const j = await innertube('next', { continuation: cont })
              const items: any[] = []
              // 旧フォーマット commentRenderer
              const walkC = (node: any): void => {
                if (!node || typeof node !== 'object') return
                if (Array.isArray(node)) {
                  for (const x of node) walkC(x)
                  return
                }
                if (node.commentRenderer) {
                  const c = node.commentRenderer
                  const ath = (c.authorThumbnail && c.authorThumbnail.thumbnails) || []
                  items.push({
                    author: tx(c.authorText),
                    text: tx(c.contentText),
                    likes: tx(c.voteCount) || '',
                    thumb: (ath[ath.length - 1] || {}).url || ''
                  })
                } else {
                  for (const k of Object.keys(node)) walkC(node[k])
                }
              }
              walkC(j)
              // 新フォーマット commentEntityPayload（frameworkUpdates.mutations 内）
              if (!items.length) {
                const muts =
                  (j.frameworkUpdates &&
                    j.frameworkUpdates.entityBatchUpdate &&
                    j.frameworkUpdates.entityBatchUpdate.mutations) ||
                  []
                for (const m of muts) {
                  const pl = m.payload && m.payload.commentEntityPayload
                  if (!pl) continue
                  const a = pl.author || {}
                  const pr = pl.properties || {}
                  const tl = pl.toolbar || {}
                  items.push({
                    author: a.displayName || '',
                    text: (pr.content && pr.content.content) || '',
                    likes: tl.likeCountNotliked || tl.likeCountLiked || '',
                    thumb: a.avatarThumbnailUrl || ''
                  })
                }
              }
              sendJ({ items, cont: findCont(j) })
              return
            }
            sendJ({ error: 'unknown endpoint' })
          } catch (e: any) {
            sendJ({ error: String((e && e.message) || e) })
          }
          return
        }
        // 分割した静的アセット(CSS/JS)を配信。毎回ディスク読込=編集を即反映。
        if (p === '/style.css' || p.startsWith('/js/')) {
          const baseDir = path.dirname(file)
          const rel =
            p === '/style.css'
              ? 'style.css'
              : path.join('js', path.basename(p).replace(/[^a-zA-Z0-9_.-]/g, ''))
          const ap = path.join(baseDir, rel)
          if (!ap.startsWith(baseDir)) {
            res.writeHead(403)
            res.end('forbidden')
            return
          }
          try {
            const ct =
              p === '/style.css'
                ? 'text/css; charset=utf-8'
                : 'application/javascript; charset=utf-8'
            res.writeHead(200, { 'Content-Type': ct })
            res.end(fs.readFileSync(ap))
          } catch (e) {
            res.writeHead(404)
            res.end('not found')
          }
          return
        }
        // それ以外は自作YouTubeアプリを返す(毎回ディスクから読む=HTML編集を即反映)
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' })
        res.end(fs.readFileSync(file))
      } catch (e) {
        res.writeHead(500)
        res.end('error')
      }
    }
    // ループバック(127.0.0.1 と ::1)のみで待ち受ける＝LANには公開しない。
    // localhost が ::1 / 127.0.0.1 どちらに解決される環境でも開けるよう両方にバインド。
    localSiteServer = http.createServer(siteHandler)
    localSiteServer.on('error', (e) => console.error('[localsite]', e))
    localSiteServer.listen({ port: 8123, host: '127.0.0.1' }, () => {
      console.log('[localsite] http://127.0.0.1:8123 で配信中(loopbackのみ)')
    })
    const localSiteServer6 = http.createServer(siteHandler)
    localSiteServer6.on('error', (e: NodeJS.ErrnoException) => {
      if (e && e.code !== 'EADDRINUSE') console.error('[localsite6]', e)
    })
    localSiteServer6.listen({ port: 8123, host: '::1' }, () => {
      console.log('[localsite] http://[::1]:8123 でも待ち受け(loopbackのみ)')
    })
  } catch (e) {
    console.error('[localsite] 起動失敗:', e)
  }
}


export { startLocalSite }