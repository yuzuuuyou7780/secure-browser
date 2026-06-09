// 既定の検索エンジン定義。設定で切り替えられる(DuckDuckGo固定をやめる)。

export interface SearchEngine {
  id: string
  name: string
  home: string
  search: (q: string) => string
}

export const SEARCH_ENGINES: Record<string, SearchEngine> = {
  google: {
    id: 'google',
    name: 'Google',
    home: 'https://www.google.com',
    search: (q) => 'https://www.google.com/search?q=' + encodeURIComponent(q)
  },
  bing: {
    id: 'bing',
    name: 'Bing',
    home: 'https://www.bing.com',
    search: (q) => 'https://www.bing.com/search?q=' + encodeURIComponent(q)
  },
  duckduckgo: {
    id: 'duckduckgo',
    name: 'DuckDuckGo',
    home: 'https://duckduckgo.com',
    search: (q) => 'https://duckduckgo.com/?q=' + encodeURIComponent(q)
  },
  yahoojp: {
    id: 'yahoojp',
    name: 'Yahoo! JAPAN',
    home: 'https://www.yahoo.co.jp',
    search: (q) => 'https://search.yahoo.co.jp/search?p=' + encodeURIComponent(q)
  },
  brave: {
    id: 'brave',
    name: 'Brave Search',
    home: 'https://search.brave.com',
    search: (q) => 'https://search.brave.com/search?q=' + encodeURIComponent(q)
  },
  startpage: {
    id: 'startpage',
    name: 'Startpage',
    home: 'https://www.startpage.com',
    search: (q) => 'https://www.startpage.com/sp/search?query=' + encodeURIComponent(q)
  }
}

export const DEFAULT_ENGINE_ID = 'google'

export function getEngine(id: string): SearchEngine {
  return SEARCH_ENGINES[id] || SEARCH_ENGINES[DEFAULT_ENGINE_ID]
}
