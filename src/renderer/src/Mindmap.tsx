import { useEffect, useMemo, useRef, useState } from 'react'

// 閲覧履歴から「マインドマップ」を描く。中心=セッション、枝=サイト(ホスト)、葉=ページ。
// 葉をクリックでそのページを開く。モーダルだが全画面の閲覧ビューとして使う。

interface HistItem {
  url: string
  title: string
  host: string
  ts: number
}
interface Props {
  onOpen: (url: string) => void
  onClose: () => void
}

function colorFor(seed: string): string {
  let n = 0
  for (let i = 0; i < seed.length; i++) n = (n * 31 + seed.charCodeAt(i)) >>> 0
  return `hsl(${n % 360},65%,55%)`
}

export default function Mindmap({ onOpen, onClose }: Props): JSX.Element {
  const [items, setItems] = useState<HistItem[]>([])
  const [notes, setNotes] = useState<Record<string, { text: string; note: string }[]>>({})
  const [size, setSize] = useState({ w: window.innerWidth, h: window.innerHeight })
  const wrapRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    window.api
      .getHistory()
      .then((h) => setItems((h as HistItem[]) || []))
      .catch(() => {})
    window.api
      .getPrefs()
      .then((p) => {
        if (p.notes && typeof p.notes === 'object')
          setNotes(p.notes as Record<string, { text: string; note: string }[]>)
      })
      .catch(() => {})
  }, [])
  useEffect(() => {
    const onR = (): void => setSize({ w: window.innerWidth, h: window.innerHeight })
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('resize', onR)
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('resize', onR)
      window.removeEventListener('keydown', onKey)
    }
  }, [onClose])

  // ホストごとに集計(訪問数の多い順 上位8)、各ホストの最近ページ上位5
  const groups = useMemo(() => {
    const byHost = new Map<string, { host: string; count: number; pages: HistItem[] }>()
    for (const it of items) {
      if (!it.host) continue
      let g = byHost.get(it.host)
      if (!g) {
        g = { host: it.host, count: 0, pages: [] }
        byHost.set(it.host, g)
      }
      g.count++
      g.pages.push(it)
    }
    const arr = Array.from(byHost.values())
    arr.sort((a, b) => b.count - a.count)
    return arr.slice(0, 8).map((g) => {
      const seen = new Set<string>()
      const pages = g.pages
        .slice()
        .sort((a, b) => b.ts - a.ts)
        .filter((p) => (seen.has(p.url) ? false : (seen.add(p.url), true)))
        .slice(0, 4)
      return { ...g, pages }
    })
  }, [items])

  const cx = size.w / 2
  const cy = size.h / 2
  const Rh = Math.min(size.w, size.h) * 0.3
  const Rp = Math.min(size.w, size.h) * 0.13

  // ノード位置を計算
  const layout = useMemo(() => {
    const nodes: {
      host: string
      hx: number
      hy: number
      color: string
      pages: { url: string; title: string; px: number; py: number }[]
    }[] = []
    const n = Math.max(1, groups.length)
    groups.forEach((g, gi) => {
      const a = -Math.PI / 2 + (gi * 2 * Math.PI) / n
      const hx = cx + Math.cos(a) * Rh
      const hy = cy + Math.sin(a) * Rh
      const color = colorFor(g.host)
      const pn = Math.max(1, g.pages.length)
      // ページは「そのサイトの扇形(2π/n)」の中だけに収め、隣のサイトと被らないようにする。
      // さらに外向き(中心と反対方向)へ展開し、隣り合うページは半径を互い違いにずらす。
      const sector = (2 * Math.PI) / n
      const spread = Math.min(Math.PI * 0.55, sector * 0.8)
      const pages = g.pages.map((p, pi) => {
        const frac = pn === 1 ? 0 : pi / (pn - 1) - 0.5
        const pa = a + frac * spread
        const rad = Rp * (pi % 2 === 0 ? 1 : 1.5) // 互い違いの半径でラベルの重なりを回避
        return {
          url: p.url,
          title: p.title || p.url,
          px: hx + Math.cos(pa) * rad,
          py: hy + Math.sin(pa) * rad
        }
      })
      nodes.push({ host: g.host, hx, hy, color, pages })
    })
    return nodes
  }, [groups, cx, cy, Rh, Rp])

  // ホスト間の「行き来(遷移)」を関連線として可視化。
  // 履歴を時系列に並べ、短時間に別サイトへ移った回数を数えてエッジにする。
  const links = useMemo(() => {
    const hostSet = new Set(groups.map((g) => g.host))
    const sorted = items.slice().sort((a, b) => a.ts - b.ts)
    const counts = new Map<string, { a: string; b: string; n: number }>()
    for (let i = 1; i < sorted.length; i++) {
      const A = sorted[i - 1]
      const B = sorted[i]
      if (!A.host || !B.host || A.host === B.host) continue
      if (!hostSet.has(A.host) || !hostSet.has(B.host)) continue
      if (B.ts - A.ts > 30 * 60 * 1000) continue // 30分以上空けば別セッション扱い
      const key = A.host < B.host ? A.host + '|' + B.host : B.host + '|' + A.host
      const e = counts.get(key) || { a: key.split('|')[0], b: key.split('|')[1], n: 0 }
      e.n++
      counts.set(key, e)
    }
    return Array.from(counts.values())
  }, [items, groups])

  const hostPos = useMemo(() => {
    const m = new Map<string, { x: number; y: number }>()
    layout.forEach((nd) => m.set(nd.host, { x: nd.hx, y: nd.hy }))
    return m
  }, [layout])

  return (
    <div className="au-mindo" ref={wrapRef}>
      <div className="au-mindo-h">
        🧠 マインドマップ — 閲覧の地図　<span style={{ color: '#00e0ff' }}>━━</span>{' '}
        サイト間の行き来（太いほど頻繁）
      </div>
      <button className="au-mindo-c" onClick={onClose} title="閉じる (Esc)">
        ✕
      </button>

      <svg className="au-mindo-svg" width={size.w} height={size.h}>
        {/* サイト間の行き来(関連) */}
        {links.map((l) => {
          const a = hostPos.get(l.a)
          const b = hostPos.get(l.b)
          if (!a || !b) return null
          return (
            <line
              key={l.a + '~' + l.b}
              x1={a.x}
              y1={a.y}
              x2={b.x}
              y2={b.y}
              stroke="#00e0ff"
              strokeWidth={Math.min(5, 1 + l.n)}
              opacity={0.18 + Math.min(0.42, l.n * 0.08)}
              strokeDasharray="6 6"
            />
          )
        })}
        {layout.map((node) => (
          <g key={node.host}>
            <line x1={cx} y1={cy} x2={node.hx} y2={node.hy} stroke={node.color} strokeWidth={2.5} opacity={0.7} />
            {node.pages.map((p) => (
              <line
                key={p.url}
                x1={node.hx}
                y1={node.hy}
                x2={p.px}
                y2={p.py}
                stroke={node.color}
                strokeWidth={1.2}
                opacity={0.35}
              />
            ))}
          </g>
        ))}
      </svg>

      {/* 中心ノード */}
      <div className="au-mind-center" style={{ left: cx, top: cy }}>
        閲覧マップ
      </div>

      {/* ホスト & ページ */}
      {layout.map((node) => (
        <div key={node.host}>
          <div
            className="au-mind-host"
            style={{ left: node.hx, top: node.hy, borderColor: node.color }}
          >
            <span className="au-mind-dot" style={{ background: node.color }} />
            {node.host}
          </div>
          {node.pages.map((p) => {
            const pnotes = notes[p.url] || []
            const noteTip = pnotes.length
              ? '\n📝 ' + pnotes.map((n) => n.note || n.text).slice(0, 3).join(' / ')
              : ''
            return (
              <button
                key={p.url}
                className={'au-mind-page' + (pnotes.length ? ' has-note' : '')}
                style={{ left: p.px, top: p.py }}
                title={p.title + '\n' + p.url + noteTip}
                onClick={() => onOpen(p.url)}
              >
                {pnotes.length > 0 && <span className="au-mind-note">📌{pnotes.length}</span>}
                {p.title.length > 16 ? p.title.slice(0, 16) + '…' : p.title}
              </button>
            )
          })}
        </div>
      ))}

      {groups.length === 0 && (
        <div className="au-mind-empty">まだ閲覧履歴がありません。少し使うとマップが育ちます。</div>
      )}
    </div>
  )
}
