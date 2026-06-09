export interface DownloadItem {
  id: number
  filename: string
  url: string
  path: string
  total: number
  received: number
  state: 'progressing' | 'completed' | 'cancelled' | 'interrupted' | 'paused'
}

interface Props {
  items: DownloadItem[]
  onOpenFile: (path: string) => void
  onOpenFolder: (path: string) => void
  onClear: () => void
  onClose: () => void
}

function fmtBytes(n: number): string {
  if (!n || n < 0) return '—'
  const u = ['B', 'KB', 'MB', 'GB']
  let i = 0
  let v = n
  while (v >= 1024 && i < u.length - 1) {
    v /= 1024
    i++
  }
  return `${v.toFixed(v < 10 && i > 0 ? 1 : 0)} ${u[i]}`
}

const LABEL: Record<DownloadItem['state'], string> = {
  progressing: 'ダウンロード中',
  completed: '完了',
  cancelled: 'キャンセル',
  interrupted: '中断',
  paused: '一時停止'
}

export default function DownloadsPanel({
  items,
  onOpenFile,
  onOpenFolder,
  onClear,
  onClose
}: Props): JSX.Element {
  return (
    <div className="dash">
      <div className="dash-head">
        <span>⬇ ダウンロード</span>
        <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
          {items.length > 0 && (
            <button className="ap-chip" onClick={onClear}>
              クリア
            </button>
          )}
          <button className="ap-close" onClick={onClose}>
            ×
          </button>
        </div>
      </div>
      <div className="dash-body">
        {items.length === 0 && <div className="dash-empty">ダウンロードはありません。</div>}
        {items.map((d) => {
          const pct = d.total > 0 ? Math.min(100, Math.round((d.received / d.total) * 100)) : 0
          const done = d.state === 'completed'
          return (
            <div key={d.id} className="dl-row">
              <div className="dl-name" title={d.path}>
                {d.filename}
              </div>
              {d.state === 'progressing' ? (
                <div className="dl-bar">
                  <div className="dl-bar-fill" style={{ width: pct + '%' }} />
                </div>
              ) : null}
              <div className="dl-meta">
                <span>
                  {LABEL[d.state]}
                  {d.state === 'progressing' &&
                    ` · ${fmtBytes(d.received)} / ${fmtBytes(d.total)} (${pct}%)`}
                  {done && ` · ${fmtBytes(d.total || d.received)}`}
                </span>
                {done && (
                  <span className="dl-actions">
                    <button onClick={() => onOpenFile(d.path)}>開く</button>
                    <button onClick={() => onOpenFolder(d.path)}>フォルダ</button>
                  </span>
                )}
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}
