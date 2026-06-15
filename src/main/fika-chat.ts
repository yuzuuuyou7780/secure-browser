        const chatItem = (it: any): any => {
          const m =
            (it && (it.liveChatTextMessageRenderer || it.liveChatPaidMessageRenderer)) || null
          if (!m) return null
          const author = (m.authorName && m.authorName.simpleText) || ''
          const runs = (m.message && m.message.runs) || []
          const parts = runs.map((x: any) => {
            if (x.text != null) return { t: 'text', s: x.text }
            if (x.emoji) {
              const th = (x.emoji.image && x.emoji.image.thumbnails) || []
              return {
                t: 'emoji',
                u: (th[th.length - 1] || {}).url || '',
                a: (x.emoji.shortcuts && x.emoji.shortcuts[0]) || ''
              }
            }
            return { t: 'text', s: '' }
          })
          const text = parts.map((pp: any) => (pp.t === 'text' ? pp.s : pp.a || '')).join('')
          const thumb =
            (m.authorPhoto &&
              m.authorPhoto.thumbnails &&
              m.authorPhoto.thumbnails[0] &&
              m.authorPhoto.thumbnails[0].url) ||
            ''
          const amount = (m.purchaseAmountText && m.purchaseAmountText.simpleText) || ''
          let member = false
          for (const b of m.authorBadges || []) {
            const bd = b.liveChatAuthorBadgeRenderer
            if (bd && bd.customThumbnail) member = true
          }
          return { author, parts, text, thumb, amount, paid: !!it.liveChatPaidMessageRenderer, member }
        }
        const chatFetch = async (ep: string, cver: string, cont: string): Promise<any> => {
          const r = await fetch(
            'https://www.youtube.com/youtubei/v1/live_chat/' + ep + '?prettyPrint=false',
            {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                'User-Agent':
                  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36'
              },
              body: JSON.stringify({
                context: { client: { clientName: 'WEB', clientVersion: cver } },
                continuation: cont
              })
            }
          )
          return r.json()
        }

export { chatItem, chatFetch }