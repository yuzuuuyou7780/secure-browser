// ユーザースクリプト(簡易Tampermonkey風)。サイトにマッチしたらJS/CSSを注入する。

export interface UserScript {
  id: string
  name: string
  enabled: boolean
  match: string // 例: "*://*.youtube.com/*" や "example.com"。空なら全サイト
  type: 'js' | 'css'
  code: string
}

// "*://*.youtube.com/*" のようなグロブを正規表現化して判定
export function matches(pattern: string, url: string): boolean {
  const p = pattern.trim()
  if (!p) return true
  try {
    const re = new RegExp(
      '^' + p.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*') + '$',
      'i'
    )
    if (re.test(url)) return true
    // ホスト名の部分一致も許容(例: "youtube.com")
    return url.includes(p)
  } catch {
    return url.includes(p)
  }
}

// 注入用コードを生成。CSSは<style>として差し込む。
export function buildInjection(s: UserScript): string {
  if (s.type === 'css') {
    return `(()=>{try{const st=document.createElement('style');st.textContent=${JSON.stringify(
      s.code
    )};document.documentElement.appendChild(st);}catch(e){}})();`
  }
  return `(()=>{try{${s.code}\n}catch(e){console.error('[userscript]',e)}})();`
}
