import { useMemo, useState } from 'react'
import { Bookmark } from './BookmarkBar'

interface Props {
  bookmarks: Bookmark[]
  onOpen: (url: string) => void
  onRemove: (url: string) => void
  onRename: (url: string, title: string) => void
  onSetFolder: (url: string, folder: string) => void
  onClose: () => void
}

function favicon(url: string): string {
  try {
    return `https://www.google.com/s2/favicons?domain=${new URL(url).hostname}&sz=32`
  } catch {
    return ''
  }
}

const UNFILED = '未分類'

export default function BookmarksPanel({
  bookmarks,
  onOpen,
  onRemove,
  onRename,
  onSetFolder,
  onClose
}: Props): JSX.Element {
  const [q, setQ] = useState('')
  const [editUrl, setEditUrl] = useState<string | null>(null)
  const [draft, setDraft] = useState('')
  const [folderUrl, setFolderUrl] = useState<string | null>(null)
  const [folderDraft, setFolderDraft] = useState('')

  const list = bookmarks.filter(
    (b) => !q || (b.title + ' ' + b.url + ' ' + (b.folder || '')).toLowerCase().includes(q.toLowerCase())
  )
  // フォルダごとにグループ化(未分類は最後)
  const groups = useMemo(() => {
    const m = new Map<string, Bookmark[]>()
    for (const b of list) {
      const f = b.folder?.trim() || UNFILED
      if (!m.has(f)) m.set(f, [])
      m.get(f)!.push(b)
    }
    const names = Array.from(m.keys()).sort((a, b) =>
      a === UNFILED ? 1 : b === UNFILED ? -1 : a.localeCompare(b, 'ja')
    )
    return names.map((n) => ({ name: n, items: m.get(n)! }))
  }, [list])

  const commit = (): void => {
    if (editUrl) onRename(editUrl, draft.trim() || editUrl)
    setEditUrl(null)
  }
  const commitFolder = (): void => {
    if (folderUrl) onSetFolder(folderUrl, folderDraft.trim())
    setFolderUrl(null)
  }

  return (
    <div className="dash">
      <div className="dash-head">
        <span>★ ブックマーク({bookmarks.length})</span>
        <button className="ap-close" onClick={onClose}>
          ×
        </button>
      </div>
      <div className="dash-body">
        <input
          className="dash-search"
          placeholder="ブックマーク・フォルダを検索"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
        {list.length === 0 && <div className="dash-empty">ブックマークはありません。</div>}
        {groups.map((g) => (
          <div key={g.name} className="bm-folder">
            <div className="bm-folder-head">📁 {g.name}（{g.items.length}）</div>
            {g.items.map((b) => (
              <div key={b.url} className="bmlist-row" title={b.url}>
                <img className="bm-ico" src={favicon(b.url)} alt="" />
                {editUrl === b.url ? (
                  <input
                    className="bmlist-edit"
                    autoFocus
                    value={draft}
                    onChange={(e) => setDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') commit()
                      else if (e.key === 'Escape') setEditUrl(null)
                    }}
                    onBlur={commit}
                  />
                ) : folderUrl === b.url ? (
                  <input
                    className="bmlist-edit"
                    autoFocus
                    placeholder="フォルダ名（空で未分類）"
                    value={folderDraft}
                    onChange={(e) => setFolderDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') commitFolder()
                      else if (e.key === 'Escape') setFolderUrl(null)
                    }}
                    onBlur={commitFolder}
                  />
                ) : (
                  <div className="bmlist-text" onClick={() => onOpen(b.url)}>
                    <div className="rec-title">{b.title || b.url}</div>
                    <div className="rec-reason">{b.url}</div>
                  </div>
                )}
                <button
                  className="bmlist-x"
                  title="フォルダを設定"
                  onClick={(e) => {
                    e.stopPropagation()
                    setFolderUrl(b.url)
                    setFolderDraft(b.folder || '')
                  }}
                >
                  📁
                </button>
                <button
                  className="bmlist-x"
                  title="名前を変更"
                  onClick={(e) => {
                    e.stopPropagation()
                    setEditUrl(b.url)
                    setDraft(b.title || '')
                  }}
                >
                  ✎
                </button>
                <button
                  className="bmlist-x"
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
        ))}
      </div>
    </div>
  )
}
