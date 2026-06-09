// 閲覧履歴を「興味プロフィール + 傾向 + おすすめ」に変換するローカル分析エンジン。
// 外部AI不要。日本語タイトルは区切り文字でトークン化(簡易)し、ドメインを強い興味シグナルとして使う。

export interface Visit {
  url: string
  title: string
  host: string
  ts: number
}

export interface Report {
  total: number
  uniqueHosts: number
  topHosts: { host: string; count: number }[]
  topKeywords: { word: string; count: number }[]
  categories: { cat: string; count: number }[]
  byHour: number[]
  recommendations: { title: string; url: string; host: string; reason: string }[]
  tendencies: string[]
}

const STOP = new Set([
  'の', 'に', 'は', 'を', 'た', 'が', 'で', 'て', 'と', 'し', 'も', 'な', 'こと', 'これ',
  'それ', 'する', 'した', 'して', 'ある', 'いる', 'から', 'まで', 'など', 'その', 'この',
  'www', 'com', 'http', 'https', 'html', 'jp', 'co', 'net', 'org', 'the', 'and', 'for',
  'you', 'with', 'your', 'home', 'page', 'video', 'official', 'free', 'online', 'new'
])

export function tokenize(title: string): string[] {
  if (!title) return []
  return title
    .toLowerCase()
    .split(/[\s\-|｜:：・,，、。.!?！？()（）[\]【】"'"”’/\\><＞＜#＃@＠*=_…~〜+　]+/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 2 && !STOP.has(s) && !/^\d+$/.test(s))
}

export function categoryOf(host: string): string {
  if (/youtube|nicovideo|twitch|vimeo|abema/.test(host)) return '動画'
  if (/github|stackoverflow|qiita|zenn|developer|npmjs|mdn/.test(host)) return '開発'
  if (/twitter|x\.com|instagram|facebook|reddit|tiktok|threads/.test(host)) return 'SNS'
  if (/amazon|rakuten|mercari|shopping|store|kakaku/.test(host)) return 'ショッピング'
  if (/news|nhk|asahi|mainichi|yahoo|cnn|bbc|nikkei|reuters/.test(host)) return 'ニュース'
  if (/wikipedia|wiki|kotobank|weblio/.test(host)) return '調べ物'
  if (/google\.|duckduckgo|bing/.test(host)) return '検索'
  return 'その他'
}

function topN<T>(map: Map<string, T>, count: (v: T) => number, n: number): [string, T][] {
  return [...map.entries()].sort((a, b) => count(b[1]) - count(a[1])).slice(0, n)
}

export function buildReport(visits: Visit[]): Report {
  const hostCount = new Map<string, number>()
  const wordCount = new Map<string, number>()
  const catCount = new Map<string, number>()
  const byHour = new Array(24).fill(0)

  for (const v of visits) {
    if (v.host) hostCount.set(v.host, (hostCount.get(v.host) || 0) + 1)
    const cat = categoryOf(v.host || '')
    catCount.set(cat, (catCount.get(cat) || 0) + 1)
    byHour[new Date(v.ts).getHours()]++
    for (const w of tokenize(v.title)) wordCount.set(w, (wordCount.get(w) || 0) + 1)
  }

  const topHosts = topN(hostCount, (c) => c, 8).map(([host, count]) => ({ host, count }))
  const topKeywords = topN(wordCount, (c) => c, 15)
    .filter(([, c]) => c >= 2) // 1回だけの語はノイズとして除外
    .map(([word, count]) => ({ word, count }))
  const categories = topN(catCount, (c) => c, 8)
    .filter(([cat]) => cat !== 'その他' && cat !== '検索')
    .map(([cat, count]) => ({ cat, count }))

  // --- おすすめ: 上位の興味キーワードに関連し、最近見ていない履歴を提案 ---
  const recentUrls = new Set(visits.slice(-25).map((v) => v.url))
  const recs: Report['recommendations'] = []
  const usedUrls = new Set<string>()
  for (const { word } of topKeywords.slice(0, 8)) {
    // そのキーワードを含む過去の訪問(最近のものは除外)を新しい順に探す
    const cand = [...visits]
      .reverse()
      .find(
        (v) =>
          !recentUrls.has(v.url) &&
          !usedUrls.has(v.url) &&
          tokenize(v.title).includes(word) &&
          v.title
      )
    if (cand) {
      usedUrls.add(cand.url)
      recs.push({
        title: cand.title,
        url: cand.url,
        host: cand.host,
        reason: `「${word}」に関心があるようなので`
      })
    }
    if (recs.length >= 6) break
  }

  // --- 傾向(自然な日本語の所見) ---
  const tendencies: string[] = []
  const total = visits.length
  if (categories.length) {
    const top = categories[0]
    const pct = Math.round((top.count / Math.max(total, 1)) * 100)
    tendencies.push(`「${top.cat}」系のページをよく見ています(全体の約${pct}%)。`)
  }
  if (topKeywords.length) {
    const kws = topKeywords.slice(0, 3).map((k) => k.word).join('・')
    tendencies.push(`最近の関心キーワードは「${kws}」あたりです。`)
  }
  if (topHosts.length) {
    tendencies.push(`最もよく開くサイトは ${topHosts[0].host}(${topHosts[0].count}回)です。`)
  }
  const peakHour = byHour.indexOf(Math.max(...byHour))
  if (total > 0) {
    tendencies.push(`${peakHour}時台の閲覧が多い傾向です。`)
  }

  return {
    total,
    uniqueHosts: hostCount.size,
    topHosts,
    topKeywords,
    categories,
    byHour,
    recommendations: recs,
    tendencies
  }
}

// 履歴のキーワード検索
export function searchHistory(visits: Visit[], query: string): Visit[] {
  const q = query.trim().toLowerCase()
  if (!q) return [...visits].reverse().slice(0, 200)
  return [...visits]
    .reverse()
    .filter((v) => v.title.toLowerCase().includes(q) || v.url.toLowerCase().includes(q))
    .slice(0, 200)
}
