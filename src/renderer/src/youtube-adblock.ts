// YouTube の広告を「プレイヤー応答(JSON)から広告メタデータを除去」して止める。
// uBlock Origin / Brave と同じ方式: ストリームに焼き込まれていない通常のYouTube広告は、
// /youtubei/v1/player 応答内の adPlacements / playerAds / adSlots 等で指示されるため、
// これらを消せばプレイヤーは「広告は存在しない」と認識して再生しない。
// webview の dom-ready 時に、他スクリプトより先に main world へ注入する。

export const YT_ADBLOCK_SCRIPT = `
(() => {
  if (window.__sbYtAdblock) return;
  window.__sbYtAdblock = true;

  const AD_KEYS = ['adPlacements', 'playerAds', 'adSlots', 'adBreakHeartbeatParams', 'adParams'];

  // オブジェクトから広告関連フィールドを再帰的に除去
  function strip(obj) {
    if (!obj || typeof obj !== 'object') return obj;
    if (obj.playerResponse) strip(obj.playerResponse);
    for (let i = 0; i < AD_KEYS.length; i++) {
      if (AD_KEYS[i] in obj) { try { delete obj[AD_KEYS[i]]; } catch (e) {} }
    }
    return obj;
  }

  // 1) JSON.parse をフックして、広告メタを含む応答を浄化
  const origParse = JSON.parse;
  JSON.parse = function (text, reviver) {
    const r = origParse.call(this, text, reviver);
    try {
      if (r && (r.adPlacements || r.playerAds || r.adSlots || r.playerResponse)) strip(r);
    } catch (e) {}
    return r;
  };

  // 2) fetch をフックして、プレイヤーAPIの応答JSONから広告メタを除去
  const origFetch = window.fetch;
  if (origFetch) {
    window.fetch = function (input, init) {
      let url = '';
      try { url = (typeof input === 'string') ? input : (input && input.url) || ''; } catch (e) {}
      const p = origFetch.apply(this, arguments);
      if (/\\/youtubei\\/v1\\/(player|next|get_watch)/.test(url)) {
        return p.then((res) => {
          return res.clone().text().then((t) => {
            try {
              const json = origParse(t);
              strip(json);
              const h = new Headers(res.headers);
              h.delete('content-encoding');
              h.delete('content-length');
              return new Response(JSON.stringify(json), {
                status: res.status, statusText: res.statusText, headers: h
              });
            } catch (e) {
              return res;
            }
          });
        }).catch(() => p);
      }
      return p;
    };
  }

  // 3) ページ読込時に既に存在する初期応答からも除去(初回動画対策)
  try { if (window.ytInitialPlayerResponse) strip(window.ytInitialPlayerResponse); } catch (e) {}
})();
`
