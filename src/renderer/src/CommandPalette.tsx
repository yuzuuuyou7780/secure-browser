import { useEffect, useMemo, useRef, useState } from 'react'

// ⌘K コマンドパレット。開いているタブ・ブックマーク・履歴・操作を1か所で検索ジャンプ。

interface Tab {
  id: string
  title: string
  url: string
}
interface Bookmark {
  url: string
  title: string
}
interface Props {
  tabs: Tab[]
  bookmarks: Bookmark[]
  onSelectTab: (id: string) => void
  onNavigate: (url: string) => void
  onAction: (id: string) => void
  onClose: () => void
}

interface Item {
  kind: 'tab' | 'bookmark' | 'history' | 'action'
  label: string
  sub?: string
  run: () => void
}

const ACTIONS: { id: string; label: string }[] = [
  { id: 'newTab', label: '新しいタブ' },
  { id: 'secretTab', label: 'シークレットタブ' },
  { id: 'reopenTab', label: '閉じたタブを復元' },
  { id: 'downloads', label: 'ダウンロードを開く' },
  { id: 'screenshot', label: 'スクリーンショット' },
  { id: 'record', label: '画面を録画 / 停止' },
  { id: 'find', label: 'ページ内を検索' }
]

function host(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '')
  } catch {
    return url
  }
}

export default function CommandPalette({
  tabs,
  bookmarks,
  onSelectTab,
  onNavigate,
  onAction,
  onClose
}: Props): JSX.Element {
  const [q, setQ] = useState('')
  const [sel, setSel] = useState(0)
  const [history, setHistory] = useState<{ url: string; title: string }[]>([])
  const inputRef = useRef<HTMLInputElement | null>(null)

  useEffect(() => {
    inputRef.current?.focus()
    window.api
      .getHistory()
      .then((h) => setHistory(((h as { url: string; title: string }[]) || []).slice(-400).reverse()))
      .catch(() => {})
  }, [])

  const items = useMemo<Item[]>(() => {
    const all: Item[] = []
    for (const t of tabs) {
      all.push({
        kind: 'tab',
        label: t.title || host(t.url),
        sub: 'タブ・' + host(t.url),
        run: () => onSelectTab(t.id)
      })
    }
    for (const a of ACTIONS) all.push({ kind: 'action', label: a.label, sub: '操作', run: () => onAction(a.id) })
    for (const b of bookmarks)
      all.push({ kind: 'bookmark', label: b.title || host(b.url), sub: '★ ' + host(b.url), run: () => onNavigate(b.url) })
    const seen = new Set<string>()
    for (const h of history) {
      if (seen.has(h.url)) continue
      seen.add(h.url)
      all.push({ kind: 'history', label: h.title || host(h.url), sub: '履歴・' + host(h.url), run: () => onNavigate(h.url) })
      if (seen.size > 300) break
    }
    const query = q.trim().toLowerCase()
    const filtered = query
      ? all.filter((it) => (it.label + ' ' + (it.sub || '')).toLowerCase().includes(query))
      : all
    // URL/検索っぽい入力なら先頭に「開く/検索」候補
    const head: Item[] = []
    if (query) {
      head.push({
        kind: 'action',
        label: `「${q.trim()}」を開く / 検索`,
        sub: 'Enterで実行',
        run: () => onNavigate(q.trim())
      })
    }
    return [...head, ...filtered].slice(0, 60)
  }, [q, tabs, bookmarks, history, onSelectTab, onNavigate, onAction])

  useEffect(() => {
    if (sel >= items.length) setSel(0)
  }, [items, sel])

  const onKey = (e: React.KeyboardEvent): void => {
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setSel((s) => Math.min(items.length - 1, s + 1))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setSel((s) => Math.max(0, s - 1))
    } else if (e.key === 'Enter') {
      e.preventDefault()
      items[sel]?.run()
      onClose()
    } else if (e.key === 'Escape') {
      e.preventDefault()
      onClose()
    }
  }

  const icon = (k: Item['kind']): string =>
    k === 'tab' ? '◫' : k === 'bookmark' ? '★' : k === 'history' ? '🕘' : '⚡'

  return (
    <div className="cmdk-root" onMouseDown={onClose}>
      <div className="cmdk" onMouseDown={(e) => e.stopPropagation()}>
        <input
          ref={inputRef}
          className="cmdk-input"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={onKey}
          placeholder="タブ・履歴・ブックマーク・操作を検索 / URL入力…"
          spellCheck={false}
        />
        <div className="cmdk-list">
          {items.map((it, i) => (
            <div
              key={i}
              className={'cmdk-item' + (i === sel ? ' sel' : '')}
              onMouseEnter={() => setSel(i)}
              onClick={() => {
                it.run()
                onClose()
              }}
            >
              <span className="cmdk-ic">{icon(it.kind)}</span>
              <span className="cmdk-label">{it.label}</span>
              {it.sub && <span className="cmdk-sub">{it.sub}</span>}
            </div>
          ))}
          {items.length === 0 && <div className="cmdk-empty">候補がありません</div>}
        </div>
      </div>
    </div>
  )
}
