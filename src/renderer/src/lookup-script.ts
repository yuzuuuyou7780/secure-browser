// テキスト選択 → 自動で Wikipedia要約＋英単語の定義をその場にポップアップ。
// まず日本語Wikipedia(無ければ英語)。直接fetchがCSPで弾かれるサイト(YouTube等)は
// __SB_LOOKUP__ を console 経由で main に渡し、main取得の結果を window.__sbLookupShow で反映。
export const LOOKUP_SCRIPT = `(()=>{try{
  if(window.__sbLookupHooked) return; window.__sbLookupHooked=true;
  var pop=null, shownAt=0, curSt=null;
  function esc(s){return (s+'').replace(/[&<>"]/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c];});}
  function rmPop(){ if(pop){pop.remove();pop=null;} curSt=null; }
  function editable(n){ while(n){ if(n.nodeType===1){ var tg=n.tagName; if(tg==='INPUT'||tg==='TEXTAREA'||n.isContentEditable) return true; } n=n.parentNode; } return false; }
  function setBody(h){ if(!pop) return; var c=pop.querySelector('.__sbc'); if(c) c.innerHTML=h; }
  function render(){
    if(!pop||!curSt) return; var st=curSt, h='';
    if(st.wiki){ h+='<div style="font-weight:700;font-size:14px;margin-bottom:3px">'+esc(st.wiki.title)+'</div>';
      if(st.wiki.thumb) h+='<img src="'+esc(st.wiki.thumb)+'" style="float:right;max-width:86px;max-height:86px;border-radius:8px;margin:0 0 6px 8px">';
      h+='<div>'+esc(st.wiki.extract)+'</div>';
      if(st.wiki.url) h+='<div style="margin-top:7px"><a href="'+esc(st.wiki.url)+'" target="_blank" style="color:#9a8cff;text-decoration:none">Wikipediaで読む →</a></div>'; }
    if(st.dict&&st.dict.length){ h+='<div style="border-top:1px solid #2a2a4a;margin:9px 0 6px;padding-top:7px;font-weight:700">辞書</div>';
      st.dict.forEach(function(m){ h+='<div style="margin-bottom:5px"><i style="opacity:.65">'+esc(m.pos)+'</i> '+esc(m.def)+'</div>'; }); }
    if(h) setBody(h);
    else if(st.done>=st.need) setBody('<span style="opacity:.6">情報が見つかりませんでした。</span>');
  }
  window.__sbLookupShow=function(d){ if(!pop) return; curSt={wiki:(d&&d.wiki)||null,dict:(d&&d.dict)||null,done:9,need:1}; render(); };
  function jwiki(lang,t){ return fetch('https://'+lang+'.wikipedia.org/api/rest_v1/page/summary/'+encodeURIComponent(t),{headers:{accept:'application/json'}}).then(function(r){return r.ok?r.json():null}); }
  function fetchInfo(t){
    var isJa=/[\\u3040-\\u30ff\\u3400-\\u9fff\\uff66-\\uff9f]/.test(t);
    var word=(!isJa && /[a-zA-Z]/.test(t))?t.split(/\\s+/)[0].replace(/[^a-zA-Z'-]/g,''):'';
    var st={wiki:null,dict:null,done:0,need:1+(word?1:0)}; curSt=st;
    var bridged=false;
    jwiki('ja',t).then(function(j){ if(j&&j.extract) return j; return jwiki('en',t); })
      .then(function(j){ if(j&&j.extract) st.wiki={title:j.title,extract:j.extract,thumb:(j.thumbnail||{}).source,url:((j.content_urls||{}).desktop||{}).page}; })
      .catch(function(){ bridged=true; try{ console.log('__SB_LOOKUP__:'+t); }catch(_){} })
      .then(function(){ st.done++; if(!bridged) render(); });
    if(word){ fetch('https://api.dictionaryapi.dev/api/v2/entries/en/'+encodeURIComponent(word))
      .then(function(r){return r.ok?r.json():null}).then(function(a){ if(a&&a.length){ var defs=[];
        a.forEach(function(e){ (e.meanings||[]).forEach(function(m){ (m.definitions||[]).slice(0,2).forEach(function(d){ if(defs.length<4&&d.definition) defs.push({pos:m.partOfSpeech||'',def:d.definition}); }); }); });
        st.dict=defs; } }).catch(function(){}).then(function(){ st.done++; render(); }); }
  }
  function show(r,t){
    rmPop();
    pop=document.createElement('div');
    var left=Math.min(Math.max(6,r.left), Math.max(6,(window.innerWidth-340)));
    var top=Math.min(r.bottom+8, window.innerHeight-210); if(top<6) top=6;
    pop.style.cssText='all:initial;position:fixed;z-index:2147483647;left:'+left+'px;top:'+top+'px;width:322px;max-height:380px;overflow:auto;background:#0f0f1e;color:#eaeaff;border:1px solid #3a2a7a;border-radius:12px;padding:10px 14px 12px;font-size:13px;line-height:1.65;box-shadow:0 16px 44px rgba(0,0,0,.6);font-family:system-ui,-apple-system,sans-serif';
    pop.innerHTML='<div style="text-align:right;line-height:1"><span class="__sbx" style="cursor:pointer;opacity:.5;font-size:14px">✕</span></div><div class="__sbc" style="opacity:.6">「'+esc(t)+'」を調べています…</div>';
    document.body.appendChild(pop);
    shownAt=Date.now();
    var x=pop.querySelector('.__sbx'); if(x) x.addEventListener('click', rmPop);
    fetchInfo(t);
  }
  document.addEventListener('mouseup', function(){
    setTimeout(function(){
      var sel=window.getSelection(); var t=sel?sel.toString().trim():'';
      if(!t||t.length<2||t.length>80) return;
      if(sel.anchorNode&&editable(sel.anchorNode)) return;
      var r; try{ r=sel.getRangeAt(0).getBoundingClientRect(); }catch(_){ return; }
      if(!r||(!r.width&&!r.height)) return;
      show(r,t);
    },10);
  }, true);
  document.addEventListener('mousedown', function(e){ if(pop && Date.now()-shownAt>250 && !pop.contains(e.target)) rmPop(); }, true);
  document.addEventListener('keydown', function(e){ if(e.key==='Escape') rmPop(); }, true);
}catch(e){}})()`
