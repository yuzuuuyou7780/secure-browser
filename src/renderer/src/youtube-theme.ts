// YouTube の見た目を自由に・おしゃれに変えるテーマ機能。
// adblock 等と同じく webview の dom-ready で注入する。CSS は固定IDの<style>に入れ、
// 再注入時は中身を差し替えるだけにして二重適用を防ぐ。SPA遷移でも崩れないよう !important 主体。

export interface YtThemeSettings {
  enabled: boolean
  preset: string // PRESETS のキー。'none' で素のYouTube
  accent: string // アクセント色の上書き。'' で無効
  perRow: number // ホームのサムネ列数。0 で既定
  roundThumbs: boolean // サムネ・要素を角丸に
  compact: boolean // 余白を詰めて情報密度を上げる
  hideShorts: boolean // Shorts 棚を隠す
  hideSidebar: boolean // 左サイドバー(ガイド)を隠す
  dimChrome: boolean // ヘッダーを半透明ブラー化
  bigPlayer: boolean // 視聴ページのプレイヤーを全幅に大きくする(関連動画を下へ)
  danmaku: boolean // ライブチャット/コメントを動画上に流す(ニコニコ風)。チャット欄は隠す
  danmakuSpeed: number // 横断にかける秒数(小さいほど速い) 4〜16
  danmakuSize: number // 文字サイズ px 12〜44
  danmakuOpacity: number // 不透明度 0.3〜1
  danmakuLanes: number // レーン数(同時に流れる行数) 6〜20
}

export const DEFAULT_YT_THEME: YtThemeSettings = {
  enabled: false,
  preset: 'none',
  accent: '',
  perRow: 0,
  roundThumbs: true,
  compact: false,
  hideShorts: false,
  hideSidebar: false,
  dimChrome: false,
  bigPlayer: false,
  danmaku: false,
  danmakuSpeed: 8,
  danmakuSize: 24,
  danmakuOpacity: 1,
  danmakuLanes: 12
}

// 見た目のベースとなるプリセット。label と、適用するCSSを持つ。
export const YT_PRESETS: Record<string, { label: string; css: string }> = {
  none: { label: '素のまま', css: '' },
  midnight: {
    label: 'ミッドナイト',
    css: `
      html { --sb-accent: #7c5cff; }
      ytd-app { background: #0b0b12 !important; }
      #content, ytd-watch-flexy { background: #0b0b12 !important; }
      ytd-masthead { background: linear-gradient(180deg,#15151f,#0b0b12) !important; border: none !important; }
      :is(#video-title, #title, .ytd-channel-name a) { color: #eef !important; }
    `
  },
  paper: {
    label: 'ペーパー(明るい)',
    css: `
      html { --sb-accent: #2b6fff; }
      ytd-app, #content, ytd-watch-flexy { background: #f6f7fb !important; }
      ytd-masthead { background: rgba(255,255,255,.85) !important; border-bottom: 1px solid #e6e8f0 !important; }
      ytd-rich-item-renderer, ytd-compact-video-renderer { background: #fff !important; border-radius: 16px !important; padding: 6px !important; }
    `
  },
  neon: {
    label: 'ネオン',
    css: `
      html { --sb-accent: #00e0ff; }
      ytd-app { background: #05060a !important; }
      ytd-masthead { background: #05060a !important; box-shadow: 0 1px 0 #00e0ff55 !important; border: none !important; }
      ytd-thumbnail { box-shadow: 0 0 0 1px #00e0ff33, 0 6px 24px #00e0ff22 !important; }
      #video-title { text-shadow: 0 0 12px #00e0ff44 !important; }
    `
  },
  focus: {
    label: 'フォーカス(集中)',
    css: `
      html { --sb-accent: #ff6b6b; }
      /* おすすめ・コメント等のノイズを抑えて動画に集中 */
      #related, ytd-comments, #chat { opacity: .25 !important; transition: opacity .2s; }
      #related:hover, ytd-comments:hover { opacity: 1 !important; }
      ytd-masthead { background: #111 !important; border: none !important; }
    `
  },
  future: {
    label: '近未来',
    // ホーム＝6列グリッド＋固定タグ風のチップ、検索バー最小限、グラス＆ネオン。
    // 視聴ページの「動画を大きく＋関連はサムネのみ(ホバーで詳細)」は
    // buildYtThemeCss 側で bigPlayerCss を自動付与して実現する。
    css: `
      html { --sb-accent: #00e5ff; }
      /* 背景：近未来ダーク */
      ytd-app, #content, ytd-watch-flexy, ytd-browse, #page-manager { background: #07070d !important; }
      /* ヘッダー：グラスブラー＋ネオンの下線 */
      ytd-masthead {
        background: rgba(10,10,18,.6) !important;
        backdrop-filter: blur(14px) saturate(1.3) !important;
        border-bottom: 1px solid rgba(0,229,255,.28) !important; }
      /* 検索バーを最小限に（細く・短く） */
      ytd-masthead #center.ytd-masthead { flex: 0 1 360px !important; }
      ytd-searchbox #container.ytd-searchbox, ytd-searchbox #container {
        background: rgba(255,255,255,.05) !important;
        border: 1px solid rgba(255,255,255,.12) !important;
        border-radius: 999px !important; }
      /* ホーム：6列グリッド＋余白を詰める */
      ytd-rich-grid-renderer { --ytd-rich-grid-items-per-row: 6 !important; }
      ytd-rich-grid-row { margin-bottom: 4px !important; }
      ytd-rich-item-renderer { margin: 0 6px 10px !important; transition: transform .2s ease !important; }
      #contents.ytd-rich-grid-renderer { padding-top: 6px !important; }
      /* サムネ：角丸＋ホバーで浮上＆ネオン発光 */
      ytd-thumbnail, ytd-thumbnail img, yt-img-shadow img, .ytd-playlist-thumbnail {
        border-radius: 14px !important; overflow: hidden !important; }
      ytd-thumbnail { box-shadow: 0 6px 24px rgba(0,0,0,.4) !important; transition: box-shadow .2s !important; }
      ytd-rich-item-renderer:hover { transform: translateY(-4px) !important; }
      ytd-rich-item-renderer:hover ytd-thumbnail {
        box-shadow: 0 0 0 1px rgba(0,229,255,.45), 0 14px 40px rgba(0,229,255,.18) !important; }
      /* ジャンルタグ（チップ）：グラスのピル。選択中はネオングラデ */
      ytd-feed-filter-chip-bar-renderer { backdrop-filter: blur(8px) !important; }
      yt-chip-cloud-chip-renderer {
        background: rgba(255,255,255,.05) !important;
        border: 1px solid rgba(255,255,255,.12) !important;
        border-radius: 999px !important; }
      yt-chip-cloud-chip-renderer[selected] {
        background: linear-gradient(90deg,#00e5ff,#7c5cff) !important; color: #06121a !important; }
      /* テキスト色 */
      :is(#video-title, #title, .ytd-channel-name a, yt-formatted-string) { color: #eaeaf2 !important; }
    `
  }
}

// 設定からCSSを組み立てる。bigPlayer はテーマ有効/無効に関わらず単独で効く。
export function buildYtThemeCss(s: YtThemeSettings): string {
  const parts: string[] = []
  if (!s.enabled) {
    // テーマ無効でも「大きいプレイヤー」だけは適用する
    if (s.bigPlayer) parts.push(bigPlayerCss())
    return parts.filter(Boolean).join('\n')
  }
  parts.push(YT_PRESETS[s.preset]?.css || '')

  // 近未来モードは視聴ページの「動画を大きく＋関連はサムネのみ(ホバーで詳細)」も込みにする
  if (s.preset === 'future') parts.push(bigPlayerCss())

  // アクセント色の上書き(YouTube内のリンク/ボタンの主要色)
  if (s.accent) {
    parts.push(`
      html { --sb-accent: ${s.accent}; }
      :is(#subscribe-button, .ytSubscribeButtonViewModelHost) button,
      ytd-button-renderer.style-primary button { background: ${s.accent} !important; }
      a:hover #video-title, .ytd-channel-name a:hover { color: ${s.accent} !important; }
    `)
  }
  // ホームのサムネ列数
  if (s.perRow > 0) {
    parts.push(`ytd-rich-grid-renderer { --ytd-rich-grid-items-per-row: ${s.perRow} !important; }`)
  }
  // 角丸
  if (s.roundThumbs) {
    parts.push(`
      ytd-thumbnail, ytd-thumbnail img, ytd-thumbnail::before,
      yt-img-shadow img, .ytd-playlist-thumbnail { border-radius: 14px !important; overflow: hidden !important; }
    `)
  }
  // コンパクト(余白を詰める)
  if (s.compact) {
    parts.push(`
      ytd-rich-grid-row { margin-bottom: 4px !important; }
      ytd-rich-item-renderer { margin: 0 6px 8px !important; }
      #contents.ytd-rich-grid-renderer { padding-top: 6px !important; }
    `)
  }
  // Shorts を隠す
  if (s.hideShorts) {
    parts.push(`
      ytd-rich-section-renderer:has(ytd-rich-shelf-renderer[is-shorts]),
      ytd-reel-shelf-renderer,
      ytd-guide-entry-renderer:has(a[title="Shorts"]),
      a[title="Shorts"] { display: none !important; }
    `)
  }
  // 左サイドバーを隠す
  if (s.hideSidebar) {
    parts.push(`
      #guide, ytd-mini-guide-renderer, #guide-button { display: none !important; }
      ytd-page-manager#page-manager { margin-left: 0 !important; }
    `)
  }
  // ヘッダーを半透明ブラー
  if (s.dimChrome) {
    parts.push(`
      ytd-masthead { backdrop-filter: blur(12px) saturate(1.2) !important;
        background: rgba(15,15,20,.55) !important; }
    `)
  }
  // 視聴ページ: 右の関連動画欄を細くして、その分プレイヤー(左カラム)を大きく。
  if (s.bigPlayer) parts.push(bigPlayerCss())
  return parts.filter(Boolean).join('\n')
}

// 全画面で動画を画面幅いっぱいにするCSS(右の黒帯を消す)。bigPlayer/弾幕の両方で使う。
// 「大きいプレイヤー」用CSS(テーマ有効/無効に関わらず使う)。
// 拡大系は通常表示時(:not([fullscreen]))のみ適用し、全画面はYouTubeネイティブに任せる
// (自前で幅を固定するとコントロールの当たり判定がズレて押せなくなるため)。
function bigPlayerCss(): string {
  return `
    /* 全体の最大幅の制限を解除して画面いっぱい使う */
    ytd-watch-flexy:not([fullscreen]) #columns.ytd-watch-flexy { max-width: none !important; }
    /* 左カラム(プレイヤー+コメント)を拡げ、右カラム(関連)を細く */
    ytd-watch-flexy:not([fullscreen]) #primary.ytd-watch-flexy,
    ytd-watch-flexy:not([fullscreen]) #primary-inner.ytd-watch-flexy {
      max-width: none !important; width: auto !important; flex: 1 1 auto !important; }
    ytd-watch-flexy:not([fullscreen]) #secondary.ytd-watch-flexy {
      flex: 0 0 220px !important; width: 220px !important; max-width: 220px !important; min-width: 200px !important; }
    ytd-watch-flexy:not([fullscreen]) #secondary-inner.ytd-watch-flexy { width: 100% !important; }
    /* プレイヤー自体の最大幅・最大高さ制限を解除(左カラム幅いっぱいに拡大) */
    ytd-watch-flexy:not([fullscreen]) #player.ytd-watch-flexy,
    ytd-watch-flexy:not([fullscreen]) #player-container-outer.ytd-watch-flexy,
    ytd-watch-flexy:not([fullscreen]) #player-container.ytd-watch-flexy,
    ytd-watch-flexy:not([fullscreen]) #ytd-player.ytd-watch-flexy { max-width: none !important; max-height: none !important; }

    /* 関連動画: 文字を消してサムネだけにする。ホバーで概要をオーバーレイ表示 */
    ytd-watch-flexy:not([fullscreen]) #secondary ytd-compact-video-renderer,
    ytd-watch-flexy:not([fullscreen]) #secondary yt-lockup-view-model { position: relative !important; }
    ytd-watch-flexy:not([fullscreen]) #secondary ytd-compact-video-renderer .text-wrapper.ytd-compact-video-renderer,
    ytd-watch-flexy:not([fullscreen]) #secondary yt-lockup-view-model .yt-lockup-view-model-wiz__metadata,
    ytd-watch-flexy:not([fullscreen]) #secondary yt-lockup-view-model .yt-lockup-metadata-view-model-wiz {
      display: none !important; }
    ytd-watch-flexy:not([fullscreen]) #secondary ytd-compact-video-renderer:hover .text-wrapper.ytd-compact-video-renderer,
    ytd-watch-flexy:not([fullscreen]) #secondary yt-lockup-view-model:hover .yt-lockup-view-model-wiz__metadata,
    ytd-watch-flexy:not([fullscreen]) #secondary yt-lockup-view-model:hover .yt-lockup-metadata-view-model-wiz {
      display: block !important; position: absolute !important; left: 0 !important; right: 0 !important;
      top: 100% !important; z-index: 20 !important; background: rgba(10,10,14,.96) !important;
      padding: 8px !important; border-radius: 8px !important; box-shadow: 0 8px 24px rgba(0,0,0,.5) !important; }

    /* 全画面: チャット系を隠すだけ(プレイヤーの幅はネイティブに任せる) */
    ytd-watch-flexy[fullscreen] #secondary.ytd-watch-flexy,
    ytd-watch-flexy[fullscreen] #chat,
    ytd-watch-flexy[fullscreen] ytd-live-chat-frame { display: none !important; }
  `
}

// ライブチャット/コメントを動画上に流す(ニコニコ風の弾幕)。
// チャットパネルは画面外へ退避(描画は維持してメッセージ取得は継続)し、
// 同一オリジンのライブチャットiframeを監視して、新着メッセージをプレイヤー上に流す。
// enabled=false で注入すると、すべて撤去(teardown)する。
export function buildYtDanmakuInjection(s: YtThemeSettings): string {
  const enabled = s.danmaku ? 'true' : 'false'
  const dur = Math.round((s.danmakuSpeed || 8) * 1000)
  const size = s.danmakuSize || 24
  const op = s.danmakuOpacity ?? 1
  const lanes = Math.max(2, Math.round(s.danmakuLanes || 12))
  return `(() => { try {
    var W = window;
    var DUR=${dur}, SIZE=${size}, OP=${op}, LANES=${lanes};
    function teardown(){
      if(W.__sbDanmakuMo){try{W.__sbDanmakuMo.disconnect()}catch(e){}W.__sbDanmakuMo=null;}
      if(W.__sbDanmakuIv){clearInterval(W.__sbDanmakuIv);W.__sbDanmakuIv=null;}
      if(W.__sbDanmakuPoll){clearInterval(W.__sbDanmakuPoll);W.__sbDanmakuPoll=null;}
      if(W.__sbDanmakuFsHandler){try{document.removeEventListener('fullscreenchange',W.__sbDanmakuFsHandler,true);document.removeEventListener('webkitfullscreenchange',W.__sbDanmakuFsHandler,true);}catch(e){}W.__sbDanmakuFsHandler=null;}
      var ov=document.getElementById('__sb_danmaku'); if(ov) ov.remove();
      var st=document.getElementById('__sb_danmaku_css'); if(st) st.remove();
      W.__sbDanmakuHooked=false;
    }
    teardown();
    if(!${enabled}) return;
    // チャット欄を隠すCSSは「監視を張ってから」適用する。
    // 先に隠すとYouTubeがチャットを読み込まず(遅延読込)、メッセージが流れないため。
    function applyHide(){
      if(document.getElementById('__sb_danmaku_css')) return;
      var st=document.createElement('style'); st.id='__sb_danmaku_css';
      st.textContent=
        // 通常表示時のみ: 「チャット枠だけ」を画面外へ退避(描画継続=メッセージ取得継続)。関連動画は右に残す
        'ytd-watch-flexy:not([fullscreen]) #chat.ytd-watch-flexy,ytd-watch-flexy:not([fullscreen]) ytd-live-chat-frame{position:fixed!important;left:-99999px!important;top:0!important;right:auto!important;width:402px!important;height:700px!important;opacity:0!important;pointer-events:none!important;}'+
        // 右カラムは関連動画用に細く保つ
        'ytd-watch-flexy:not([fullscreen]) #secondary.ytd-watch-flexy{flex:0 0 220px!important;width:220px!important;max-width:220px!important;min-width:200px!important;}'+
        'ytd-watch-flexy:not([fullscreen]) #secondary-inner.ytd-watch-flexy{width:100%!important;}'+
        // 左カラム(プレイヤー)を空いた分まで全幅に拡大
        'ytd-watch-flexy:not([fullscreen]) #primary.ytd-watch-flexy,ytd-watch-flexy:not([fullscreen]) #primary-inner.ytd-watch-flexy{max-width:none!important;width:auto!important;flex:1 1 auto!important;margin:0 auto!important;}'+
        'ytd-watch-flexy:not([fullscreen]) #columns.ytd-watch-flexy{max-width:none!important;}'+
        'ytd-watch-flexy:not([fullscreen]) #player.ytd-watch-flexy,ytd-watch-flexy:not([fullscreen]) #player-container-outer.ytd-watch-flexy,ytd-watch-flexy:not([fullscreen]) #player-container.ytd-watch-flexy{max-width:none!important;}'+
        // 関連動画: 文字を消してサムネだけ。ホバーで概要をオーバーレイ表示
        'ytd-watch-flexy:not([fullscreen]) #secondary ytd-compact-video-renderer,ytd-watch-flexy:not([fullscreen]) #secondary yt-lockup-view-model{position:relative!important;}'+
        'ytd-watch-flexy:not([fullscreen]) #secondary ytd-compact-video-renderer .text-wrapper.ytd-compact-video-renderer,ytd-watch-flexy:not([fullscreen]) #secondary yt-lockup-view-model .yt-lockup-view-model-wiz__metadata,ytd-watch-flexy:not([fullscreen]) #secondary yt-lockup-view-model .yt-lockup-metadata-view-model-wiz{display:none!important;}'+
        'ytd-watch-flexy:not([fullscreen]) #secondary ytd-compact-video-renderer:hover .text-wrapper.ytd-compact-video-renderer,ytd-watch-flexy:not([fullscreen]) #secondary yt-lockup-view-model:hover .yt-lockup-view-model-wiz__metadata,ytd-watch-flexy:not([fullscreen]) #secondary yt-lockup-view-model:hover .yt-lockup-metadata-view-model-wiz{display:block!important;position:absolute!important;left:0!important;right:0!important;top:100%!important;z-index:20!important;background:rgba(10,10,14,.96)!important;padding:8px!important;border-radius:8px!important;box-shadow:0 8px 24px rgba(0,0,0,.5)!important;}'+
        // 全画面: 自前の幅指定は一切せずYouTubeネイティブ全画面に任せる(当たり判定ズレ防止)。チャットだけ隠す
        'ytd-watch-flexy[fullscreen] #secondary.ytd-watch-flexy,ytd-watch-flexy[fullscreen] #chat{display:none!important;}';
      (document.head||document.documentElement).appendChild(st);
    }
    function player(){return document.querySelector('#movie_player,.html5-video-player');}
    function overlay(){
      var p=player(); if(!p) return null;
      var ov=document.getElementById('__sb_danmaku');
      if(!ov){ov=document.createElement('div');ov.id='__sb_danmaku';ov.style.cssText='position:absolute;left:0;top:0;right:0;bottom:0;overflow:hidden;pointer-events:none;z-index:60;';p.appendChild(ov);}
      else if(ov.parentElement!==p){ p.appendChild(ov); } /* 全画面で親が変わっても追従 */
      return ov;
    }
    var laneNext=0;
    function spawn(text){
      if(!text) return;
      var ov=overlay(); if(!ov) return;
      var el=document.createElement('div');
      el.textContent=text;
      var lane=(laneNext++)%LANES;
      var topPct=lane*(90/LANES)+1;
      el.style.cssText='position:absolute;white-space:nowrap;color:#fff;font-weight:700;text-shadow:0 0 3px #000,0 1px 5px #000;font-size:'+SIZE+'px;opacity:'+OP+';left:100%;top:'+topPct+'%;will-change:transform;';
      ov.appendChild(el);
      var dist=ov.clientWidth+el.clientWidth+40;
      var anim=el.animate([{transform:'translateX(0)'},{transform:'translateX(-'+dist+'px)'}],{duration:DUR,easing:'linear'});
      anim.onfinish=function(){el.remove();};
    }
    function chatDoc(){
      // 通常ライブ・プレミア・アーカイブ(リプレイ)いずれのチャットiframeも拾う
      var fs=document.querySelectorAll('iframe#chatframe,ytd-live-chat-frame iframe');
      for(var i=0;i<fs.length;i++){
        try{var d=fs[i].contentDocument; if(d&&(d.querySelector('#items')||d.querySelector('yt-live-chat-item-list-renderer'))) return d;}catch(e){}
      }
      try{return fs[0]&&fs[0].contentDocument;}catch(e){return null;}
    }
    function findItems(d){
      return d.querySelector('#items.yt-live-chat-item-list-renderer')
        ||d.querySelector('yt-live-chat-item-list-renderer #items')
        ||d.querySelector('#item-scroller #items')
        ||d.querySelector('#items');
    }
    function extractMsg(n){
      if(!n||n.nodeType!==1) return '';
      // 削除/区切り等の非メッセージノードはスキップ
      var tag=(n.tagName||'').toLowerCase();
      if(tag.indexOf('text-message')<0 && tag.indexOf('paid-message')<0 && tag.indexOf('membership')<0 && !(n.querySelector&&n.querySelector('#message'))) {
        // それでも#messageがあれば拾う
      }
      var m=(n.querySelector&&n.querySelector('#message'))||(n.id==='message'?n:null);
      if(m){var t=(m.textContent||'').trim(); return t;}
      return '';
    }
    function hook(){
      var d=chatDoc(); if(!d) return false;
      var items=findItems(d); if(!items) return false;
      // 高水位マーク方式: 既存の子は流さず、以降の新着のみ流す
      var seen=items.childElementCount;
      function flushNew(){
        var ch=items.children, n=ch.length;
        for(var k=seen;k<n;k++){ var t=extractMsg(ch[k]); if(t) spawn(t); }
        if(n>seen) seen=n;
        // リプレイは古いノードが間引かれてchildElementCountが減ることがある→巻き戻し補正
        if(n<seen) seen=n;
      }
      var mo=new MutationObserver(flushNew);
      mo.observe(items,{childList:true});
      W.__sbDanmakuMo=mo;
      // 取りこぼし対策の併用ポーリング(リプレイは追加タイミングが不定のため)
      W.__sbDanmakuPoll=setInterval(function(){
        var dd=chatDoc(); if(!dd){return;}
        var it=findItems(dd);
        if(it&&it!==items){ // iframeが入れ替わった(通常⇔リプレイ切替等)→張り直し
          try{mo.disconnect()}catch(e){}
          items=it; seen=it.childElementCount;
          mo=new MutationObserver(flushNew); mo.observe(items,{childList:true}); W.__sbDanmakuMo=mo;
        }
        flushNew();
      },600);
      // 動作確認: hook直後はプレイヤー未準備で落ちることがあるので、準備でき次第確実に1回流す
      (function trySpawn(t){ var ov=overlay(); if(ov){ spawn('💬 弾幕ON'); } else if(t<20){ setTimeout(function(){trySpawn(t+1);},300); } })(0);
      return true;
    }
    // 全画面切替時にYouTubeへ再レイアウトさせる(動画を画面いっぱい&コントロール当たり判定を正す)
    function nudgeResize(){ for(var i=0;i<6;i++){ (function(ms){setTimeout(function(){try{W.dispatchEvent(new Event('resize'));}catch(e){}},ms);})(i*120); } }
    document.addEventListener('fullscreenchange',nudgeResize,true);
    document.addEventListener('webkitfullscreenchange',nudgeResize,true);
    W.__sbDanmakuFsHandler=nudgeResize;
    var tries=0;
    W.__sbDanmakuIv=setInterval(function(){
      if(W.__sbDanmakuHooked){clearInterval(W.__sbDanmakuIv);W.__sbDanmakuIv=null;return;}
      if(hook()){ W.__sbDanmakuHooked=true; applyHide(); clearInterval(W.__sbDanmakuIv);W.__sbDanmakuIv=null; }
      if(++tries>300){clearInterval(W.__sbDanmakuIv);W.__sbDanmakuIv=null;}
    },1000);
  }catch(e){console.error('[danmaku]',e);} })();`
}

// 注入スクリプトを生成。固定IDの<style>に流し込み、再注入は中身差し替えにする。
export function buildYtThemeInjection(s: YtThemeSettings): string {
  const css = buildYtThemeCss(s)
  return `(()=>{try{
    var ID='__sb_yt_theme';
    var el=document.getElementById(ID);
    var css=${JSON.stringify(css)};
    if(!css){ if(el) el.remove(); return; }
    if(!el){ el=document.createElement('style'); el.id=ID; (document.head||document.documentElement).appendChild(el); }
    el.textContent=css;
  }catch(e){console.error('[yt-theme]',e)}})();`
}
