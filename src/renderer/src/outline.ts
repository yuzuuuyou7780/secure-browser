// ページの「目次/チャプター」を抽出する注入スクリプト群。
// - 動画: 説明文やコメントの「mm:ss ラベル」をチャプターとして拾う(配信アーカイブの目次に強い)
// - 記事: 見出し(h1〜h3)を目次にする
// executeJavaScript の戻り値で構造化データを返す。

export interface OutlineData {
  chapters: { t: number; label: string }[]
  heads: { hi: number; level: number; label: string }[]
  hasVideo: boolean
  title: string
}

export const EXTRACT_OUTLINE_JS = `(function(){
  function toSec(s){ var p=s.split(':').map(Number); for(var i=0;i<p.length;i++){ if(isNaN(p[i])) return -1; } var t=0; for(var j=0;j<p.length;j++){ t=t*60+p[j]; } return t; }
  var re=/^\\s*(\\d{1,2}:\\d{2}(?::\\d{2})?)\\s+([^\\n]{2,80})/;
  var seen={}, chapters=[];
  var conts=document.querySelectorAll('#description, ytd-text-inline-expander, #content-text, .ytd-video-secondary-info-renderer, article, .description, [class*="escription"]');
  var texts=[];
  conts.forEach(function(c){ try{ texts.push(c.innerText||''); }catch(e){} });
  if(!texts.length){ try{ texts.push((document.body.innerText||'').slice(0,20000)); }catch(e){} }
  texts.forEach(function(txt){
    String(txt).split('\\n').forEach(function(line){
      var m=line.match(re); if(!m) return;
      var t=toSec(m[1]); if(t<0) return;
      var label=m[2].trim(); var key=t+'|'+label;
      if(seen[key]) return; seen[key]=1;
      chapters.push({t:t,label:label});
    });
  });
  chapters.sort(function(a,b){return a.t-b.t;});
  chapters=chapters.slice(0,50);
  var heads=[]; var hs=document.querySelectorAll('h1,h2,h3');
  for(var i=0;i<hs.length && heads.length<80;i++){
    var tx=(hs[i].innerText||'').trim();
    if(tx && tx.length<=90) heads.push({hi:i, level:+hs[i].tagName[1], label:tx});
  }
  return { chapters:chapters, heads:heads, hasVideo:!!document.querySelector('video'), title:document.title };
})()`

export function seekVideoJs(sec: number): string {
  return `(function(t){var vs=[].slice.call(document.querySelectorAll('video'));vs.sort(function(a,b){return b.clientWidth*b.clientHeight-a.clientWidth*a.clientHeight;});var v=vs[0];if(v){try{v.currentTime=t;if(v.play)v.play().catch(function(){});}catch(e){}return true;}return false;})(${sec})`
}

export function scrollHeadingJs(hi: number): string {
  return `(function(i){var hs=document.querySelectorAll('h1,h2,h3');var h=hs[i];if(h){h.scrollIntoView({behavior:'smooth',block:'start'});var o=h.style.outline;h.style.outline='2px solid #7c5cff';setTimeout(function(){h.style.outline=o;},1500);return true;}return false;})(${hi})`
}

export const PAGE_TEXT_JS = `(function(){try{return (document.body.innerText||'').replace(/\\n{3,}/g,'\\n\\n').slice(0,6000);}catch(e){return '';}})()`

// 動画の字幕(文字起こし)を取得。まず YouTube の captionTracks から、無ければ空文字。
// 字幕があれば「喋った内容」を要約できる。
export const TRANSCRIPT_JS = `(async function(){
  try{
    var pr = window.ytInitialPlayerResponse;
    if(!pr && window.ytplayer && ytplayer.config && ytplayer.config.args && ytplayer.config.args.player_response){
      try{ pr = JSON.parse(ytplayer.config.args.player_response); }catch(e){}
    }
    var tl = pr && pr.captions && pr.captions.playerCaptionsTracklistRenderer;
    var tracks = tl && tl.captionTracks;
    if(!tracks || !tracks.length) return '';
    var tr = null;
    for(var i=0;i<tracks.length;i++){ if((tracks[i].languageCode||'').indexOf('ja')===0){ tr=tracks[i]; break; } }
    if(!tr){ for(var j=0;j<tracks.length;j++){ if(!tracks[j].kind || tracks[j].kind!=='asr'){ tr=tracks[j]; break; } } }
    if(!tr) tr = tracks[0];
    var url = tr.baseUrl; if(!url) return '';
    var r = await fetch(url); if(!r.ok) return '';
    var xml = await r.text();
    var doc = new DOMParser().parseFromString(xml, 'text/xml');
    var ns = doc.getElementsByTagName('text');
    var out=[]; for(var k=0;k<ns.length;k++){ var t=(ns[k].textContent||''); if(t) out.push(t); }
    var txt = out.join(' ').replace(/&amp;/g,'&').replace(/&#39;/g,"'").replace(/&quot;/g,'"').replace(/\\s+/g,' ').trim();
    return txt.slice(0, 14000);
  }catch(e){ return ''; }
})()`

export function fmtTime(t: number): string {
  t = Math.max(0, Math.floor(t))
  const h = Math.floor(t / 3600)
  const m = Math.floor((t % 3600) / 60)
  const s = t % 60
  const mm = h ? String(m).padStart(2, '0') : String(m)
  const ss = String(s).padStart(2, '0')
  return (h ? h + ':' : '') + mm + ':' + ss
}
