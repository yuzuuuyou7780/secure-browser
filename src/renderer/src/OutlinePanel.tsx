import { OutlineData, fmtTime } from './outline'

interface Props {
  data: OutlineData | null
  onSeek: (sec: number) => void
  onScroll: (hi: number) => void
  onSummarize: () => void
  summary: string
  summaryState: 'idle' | 'loading' | 'unavailable'
  onClose: () => void
}

export default function OutlinePanel({
  data,
  onSeek,
  onScroll,
  onSummarize,
  summary,
  summaryState,
  onClose
}: Props): JSX.Element {
  const chapters = data?.chapters || []
  const heads = data?.heads || []
  return (
    <div className="dash outline-panel">
      <div className="dash-head">
        <span>📑 目次・チャプター</span>
        <button onClick={onClose} className="ap-close">
          ×
        </button>
      </div>
      <div className="dash-body">
        {/* AI要約 */}
        <div className="dash-card">
          <h3>AI要約</h3>
          {summary ? (
            <div className="ol-summary">{summary}</div>
          ) : summaryState === 'loading' ? (
            <div className="ol-dim">要約中…（ローカルAI）</div>
          ) : summaryState === 'unavailable' ? (
            <div className="ol-dim">ローカルAI(Ollama)が見つかりませんでした。</div>
          ) : (
            <div className="ol-dim">このページを要約します。</div>
          )}
          <button className="ai-btn" onClick={onSummarize} disabled={summaryState === 'loading'}>
            {summaryState === 'loading' ? '生成中…' : '✨ このページを要約'}
          </button>
        </div>

        {/* チャプター(動画) */}
        {chapters.length > 0 && (
          <div className="dash-card">
            <h3>チャプター（{chapters.length}）</h3>
            <div className="ol-list">
              {chapters.map((c, i) => (
                <button key={i} className="ol-row" onClick={() => onSeek(c.t)}>
                  <span className="ol-time">{fmtTime(c.t)}</span>
                  <span className="ol-label">{c.label}</span>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* 見出し(記事) */}
        {heads.length > 0 && (
          <div className="dash-card">
            <h3>見出し（{heads.length}）</h3>
            <div className="ol-list">
              {heads.map((h) => (
                <button
                  key={h.hi}
                  className={'ol-row ol-h' + h.level}
                  onClick={() => onScroll(h.hi)}
                >
                  <span className="ol-label">{h.label}</span>
                </button>
              ))}
            </div>
          </div>
        )}

        {chapters.length === 0 && heads.length === 0 && (
          <div className="dash-empty">
            このページには目次・チャプターが見つかりませんでした。
            <br />
            （動画は説明欄のタイムスタンプ、記事は見出しから生成します）
          </div>
        )}
      </div>
    </div>
  )
}
