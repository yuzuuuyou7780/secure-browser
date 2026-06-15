          const IT_KEY = 'AIzaSyAO_FJ2SlqU8Q4STEHLGCilw_Y9_11qcW8'
          const UA =
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36'
          const ctx = { client: { clientName: 'WEB', clientVersion: '2.20240101.00.00', hl: 'ja', gl: 'JP' } }
          const innertube = async (ep: string, extra: any): Promise<any> => {
            const rr = await fetch(
              'https://www.youtube.com/youtubei/v1/' + ep + '?key=' + IT_KEY + '&prettyPrint=false',
              {
                method: 'POST',
                headers: {
                  'Content-Type': 'application/json',
                  'User-Agent': UA,
                  'Accept-Language': 'ja',
                  Origin: 'https://www.youtube.com'
                },
                body: JSON.stringify({ context: ctx, ...extra })
              }
            )
            return rr.json()
          }
          const tx = (o: any): string => {
            if (!o) return ''
            if (typeof o === 'string') return o
            if (o.simpleText) return o.simpleText
            if (o.runs) return o.runs.map((x: any) => x.text || '').join('')
            return ''
          }
          const durToSec = (s: string): number => {
            if (!s) return 0
            const a = String(s).split(':').map((x) => parseInt(x, 10) || 0)
            if (a.length === 3) return a[0] * 3600 + a[1] * 60 + a[2]
            if (a.length === 2) return a[0] * 60 + a[1]
            return a[0] || 0
          }
          const normR = (r: any): any => {
            if (!r || !r.videoId) return null
            const th = (r.thumbnail && r.thumbnail.thumbnails) || []
            let live = false
            let short = false
            let upcoming = false
            for (const o of r.thumbnailOverlays || []) {
              const t = o.thumbnailOverlayTimeStatusRenderer
              if (t && t.style === 'LIVE') live = true
              if (t && t.style === 'UPCOMING') upcoming = true
              if (t && t.style === 'SHORTS') short = true
            }
            for (const b of r.badges || []) {
              const s = b.metadataBadgeRenderer && b.metadataBadgeRenderer.style
              if (s && /LIVE/i.test(s)) live = true
            }
            const vt0 = tx(r.viewCountText || r.shortViewCountText)
            if (/予定|プレミア|待機|premier|scheduled/i.test(vt0)) upcoming = true
            else if (/視聴中|watching|配信中/i.test(vt0)) live = true
            const byl = r.ownerText || r.longBylineText || r.shortBylineText
            let cid = ''
            for (const src of [r.ownerText, r.longBylineText, r.shortBylineText, r.channelThumbnailSupportedRenderers]) {
              const rs = (src && src.runs) || []
              for (const run of rs) {
                const be = run && run.navigationEndpoint && run.navigationEndpoint.browseEndpoint
                if (be && /^UC/.test(be.browseId || '')) { cid = be.browseId; break }
              }
              if (cid) break
            }
            const durSec = r.lengthSeconds ? parseInt(r.lengthSeconds, 10) : durToSec(tx(r.lengthText))
            return {
              id: r.videoId,
              title: tx(r.title || r.headline),
              channel: tx(byl),
              cid,
              thumb: (th[th.length - 1] || {}).url || '',
              viewsText: tx(r.viewCountText || r.shortViewCountText),
              dateText: tx(r.publishedTimeText),
              durationSec: durSec,
              live,
              upcoming,
              short
            }
          }
          // 新フォーマット lockupViewModel（プレイリスト・関連で使用）
          const normLockup = (lv: any): any => {
            if (!lv) return null
            if (lv.contentType && lv.contentType !== 'LOCKUP_CONTENT_TYPE_VIDEO') return null
            const id = lv.contentId
            if (!id || String(id).length > 20) return null
            const meta = lv.metadata && lv.metadata.lockupMetadataViewModel
            const title = (meta && meta.title && meta.title.content) || ''
            const img = lv.contentImage && lv.contentImage.thumbnailViewModel
            const sources = (img && img.image && img.image.sources) || []
            const thumb =
              (sources[sources.length - 1] || {}).url || 'https://i.ytimg.com/vi/' + id + '/mqdefault.jpg'
            let durTxt = ''
            let live = false
            let upcoming = false
            // バッジは2系統ある: thumbnailOverlayBadgeViewModel.thumbnailBadges と
            // thumbnailBottomOverlayViewModel.badges（再生時間"12:19"はこちら）。両方集める。
            const badgeVMs: any[] = []
            for (const ov of (img && img.overlays) || []) {
              const a = ov.thumbnailOverlayBadgeViewModel
              if (a) for (const tb of a.thumbnailBadges || []) if (tb.thumbnailBadgeViewModel) badgeVMs.push(tb.thumbnailBadgeViewModel)
              const b = ov.thumbnailBottomOverlayViewModel
              if (b) for (const tb of b.badges || []) if (tb.thumbnailBadgeViewModel) badgeVMs.push(tb.thumbnailBadgeViewModel)
            }
            for (const bv of badgeVMs) {
              const t = bv.text || ''
              const bs = bv.badgeStyle || ''
              if (/予定|プレミア|premier|upcoming|待機|scheduled/i.test(t) || /UPCOMING/i.test(bs)) upcoming = true
              else if (/LIVE|ライブ/i.test(t) || /LIVE/i.test(bs)) live = true
              else if (/^\d+:\d+/.test(t)) durTxt = t
            }
            let channel = ''
            let cid = ''
            let viewsText = ''
            let dateText = ''
            const rows =
              (meta &&
                meta.metadata &&
                meta.metadata.contentMetadataViewModel &&
                meta.metadata.contentMetadataViewModel.metadataRows) ||
              []
            if (rows[0]) {
              const parts = rows[0].metadataParts || []
              if (parts[0] && parts[0].text) {
                channel = parts[0].text.content || ''
                const cr = (parts[0].text.commandRuns || [])[0]
                const be =
                  cr && cr.onTap && cr.onTap.innertubeCommand && cr.onTap.innertubeCommand.browseEndpoint
                if (be) cid = be.browseId || ''
              }
            }
            if (rows[1]) {
              const texts = (rows[1].metadataParts || []).map(
                (p: any) => (p.text && p.text.content) || ''
              )
              viewsText = texts.find((x: string) => /視聴|views|視聴中|watching/i.test(x)) || texts[0] || ''
              dateText = texts.find((x: string) => /前|ago/i.test(x)) || ''
            }
            if (/予定|プレミア|待機|premier|scheduled/i.test(viewsText)) upcoming = true
            else if (/視聴中|watching|配信中/i.test(viewsText)) live = true
            // cid が取れない場合は lockup 全体から チャンネル(UC...) の browseEndpoint を深掘り探索
            if (!cid) {
              const findUC = (node: any): string => {
                if (!node || typeof node !== 'object') return ''
                if (Array.isArray(node)) {
                  for (const x of node) {
                    const r = findUC(x)
                    if (r) return r
                  }
                  return ''
                }
                const be = node.browseEndpoint
                if (be && /^UC/.test(be.browseId || '')) return be.browseId
                for (const k of Object.keys(node)) {
                  const r = findUC(node[k])
                  if (r) return r
                }
                return ''
              }
              cid = findUC(lv)
            }
            return { id, title, channel, cid, thumb, viewsText, dateText, durationSec: durToSec(durTxt), live, upcoming, short: false }
          }
          const collect = (node: any, out: any[], seen: Set<string>): void => {
            if (!node || typeof node !== 'object') return
            if (Array.isArray(node)) {
              for (const x of node) collect(x, out, seen)
              return
            }
            for (const k of Object.keys(node)) {
              if (
                k === 'videoRenderer' ||
                k === 'compactVideoRenderer' ||
                k === 'gridVideoRenderer' ||
                k === 'playlistVideoRenderer'
              ) {
                const n = normR(node[k])
                if (n && !seen.has(n.id)) {
                  seen.add(n.id)
                  out.push(n)
                }
              } else if (k === 'lockupViewModel') {
                const n = normLockup(node[k])
                if (n && !seen.has(n.id)) {
                  seen.add(n.id)
                  out.push(n)
                }
              } else {
                collect(node[k], out, seen)
              }
            }
          }
          const findCont = (node: any): string => {
            if (!node || typeof node !== 'object') return ''
            if (Array.isArray(node)) {
              for (const x of node) {
                const c = findCont(x)
                if (c) return c
              }
              return ''
            }
            if (node.continuationItemRenderer) {
              const t = node.continuationItemRenderer
              const tok =
                t.continuationEndpoint &&
                t.continuationEndpoint.continuationCommand &&
                t.continuationEndpoint.continuationCommand.token
              if (tok) return tok
            }
            for (const k of Object.keys(node)) {
              const c = findCont(node[k])
              if (c) return c
            }
            return ''
          }

export { innertube, tx, durToSec, normR, normLockup, collect, findCont }