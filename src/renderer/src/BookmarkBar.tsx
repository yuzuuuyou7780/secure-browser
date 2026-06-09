export interface Bookmark {
  url: string
  title: string
  folder?: string // フォルダ名(未指定は「未分類」)
}

interface Props {
  bookmarks: Bookmark[]
  onOpen: (url: string) => void
  onRemove: (url: string) => void
}

// favicon をドメインから取得(Google の favicon サービス)
function faviconFor(url: string): string {
  try {
    const host = new URL(url).hostname
    return `https://www.google.com/s2/favicons?domain=${host}&sz=32`
  } catch {
    return ''
  }
}

export default function BookmarkBar({ bookmarks, onOpen, onRemove }: Props): JSX.Element | null {
  if (bookmarks.length === 0) return null
  return (
    <div className="bmbar">
      {bookmarks.map((b) => (
        <div
          key={b.url}
          className="bm"
          title={b.title + '\n' + b.url}
          onClick={() => onOpen(b.url)}
          onAuxClick={(e) => {
            if (e.button === 1) {
              e.preventDefault()
              onRemove(b.url)
            }
          }}
        >
          <img className="bm-ico" src={faviconFor(b.url)} alt="" />
          <span className="bm-title">{b.title || b.url}</span>
          <button
            className="bm-x"
            title="削除"
            onClick={(e) => {
              e.stopPropagation()
              onRemove(b.url)
            }}
          >
            ×
          </button>
        </div>
      ))}
    </div>
  )
}
