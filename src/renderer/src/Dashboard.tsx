import { useEffect, useMemo, useState } from 'react'
import { Visit, Report, buildReport, searchHistory } from './analytics'

interface Props {
  onOpen: (url: string) => void
  onClose: () => void
}

function timeAgo(ts: number): string {
  const m = Math.floor((Date.now() - ts) / 60000)
  if (m < 1) return 'たった今'
  if (m < 60) return `${m}分前`
  const h = Math.floor(m / 60)
  if (h < 24) return `${h}時間前`
  return `${Math.floor(h / 24)}日前`
}

export default function Dashboard({ onOpen, onClose }: Props): JSX.Element {
  const [visits, setVisits] = useState<Visit[]>([])
  const [query, setQuery] = useState('')
  const [aiText, setAiText] = useState<string>('')
  const [aiLoading, setAiLoading] = useState(false)

  useEffect(() => {
    window.api.getHistory().then((h) => setVisits(h as Visit[]))
  }, [])

  const report: Report = useMemo(() => buildReport(visits), [visits])
  const results = useMemo(() => searchHistory(visits, query), [visits, query])

  const maxHour = Math.max(1, ...report.byHour)

  const askAI = async (): Promise<void> => {
    setAiLoading(true)
    setAiText('')
    const res = await window.api.aiInsight(report).catch(() => null)
    setAiLoading(false)
    if (res && (res as { ok: boolean }).ok) setAiText((res as { text: string }).text)
    else setAiText('__unavailable__')
  }

  return (
    <div className="dash">
      <div className="dash-head">
        <span>📊 傾向 & おすすめ / 履歴</span>
        <button className="ap-close" onClick={onClose}>
          ×
        </button>
      </div>

      {visits.length === 0 ? (
        <p className="dash-empty">まだ履歴がありません。いくつかページを見てから開いてください。</p>
      ) : (
        <div className="dash-body">
          {/* 傾向 */}
          <section className="dash-card">
            <h3>あなたの傾向</h3>
            <ul className="dash-tend">
              {report.tendencies.map((t, i) => (
                <li key={i}>{t}</li>
              ))}
            </ul>
            <button className="ai-btn" onClick={askAI} disabled={aiLoading}>
              {aiLoading ? '分析中…' : '🤖 ローカルAIでさらに詳しく(Ollama)'}
            </button>
            {aiText === '__unavailable__' ? (
              <p className="ai-note">
                ローカルAI(Ollama)が見つかりませんでした。導入すると自然文で傾向・おすすめを生成します。
              </p>
            ) : (
              aiText && <p className="ai-text">{aiText}</p>
            )}
          </section>

          {/* おすすめ */}
          {report.recommendations.length > 0 && (
            <section className="dash-card">
              <h3>関連 & おすすめ</h3>
              {report.recommendations.map((r) => (
                <div key={r.url} className="rec" onClick={() => onOpen(r.url)} title={r.url}>
                  <div className="rec-title">{r.title}</div>
                  <div className="rec-reason">
                    {r.reason} ・ {r.host}
                  </div>
                </div>
              ))}
            </section>
          )}

          {/* 興味キーワード / カテゴリ */}
          <section className="dash-card">
            <h3>興味キーワード</h3>
            <div className="chips">
              {report.topKeywords.slice(0, 12).map((k) => (
                <span key={k.word} className="kw" onClick={() => setQuery(k.word)}>
                  {k.word} <em>{k.count}</em>
                </span>
              ))}
            </div>
            {report.categories.length > 0 && (
              <div className="cats">
                {report.categories.map((c) => (
                  <span key={c.cat} className="cat">
                    {c.cat} {c.count}
                  </span>
                ))}
              </div>
            )}
          </section>

          {/* 時間帯 */}
          <section className="dash-card">
            <h3>閲覧の時間帯</h3>
            <div className="hours">
              {report.byHour.map((n, h) => (
                <div key={h} className="hbar" title={`${h}時: ${n}件`}>
                  <div className="hbar-fill" style={{ height: `${(n / maxHour) * 100}%` }} />
                  {h % 6 === 0 && <span className="hbar-label">{h}</span>}
                </div>
              ))}
            </div>
          </section>

          {/* よく見るサイト */}
          <section className="dash-card">
            <h3>よく見るサイト</h3>
            {report.topHosts.map((h) => (
              <div key={h.host} className="host-row">
                <span>{h.host}</span>
                <span className="host-count">{h.count}</span>
              </div>
            ))}
          </section>

          {/* 履歴検索 */}
          <section className="dash-card">
            <h3>履歴を検索</h3>
            <input
              className="dash-search"
              value={query}
              placeholder="キーワードで履歴検索"
              onChange={(e) => setQuery(e.target.value)}
            />
            <div className="hist-list">
              {results.map((v, i) => (
                <div key={i} className="hist-row" onClick={() => onOpen(v.url)} title={v.url}>
                  <span className="hist-title">{v.title || v.url}</span>
                  <span className="hist-time">{timeAgo(v.ts)}</span>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}
    </div>
  )
}
