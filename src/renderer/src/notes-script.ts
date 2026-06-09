// ページ内に注入する「メモ＆ハイライト」スクリプト。
// テキスト選択 → 小ツールバー(🖊ハイライト / 📝メモ) → 選択を <mark> で囲む。
// 内容は console 経由で main → レンダラへ通知し、prefs に URL 単位で保存する。
// 保存済みノートは load(arr) でテキスト検索してベストエフォートで再適用する。

export const SB_NOTES_SCRIPT = `
(() => {
  if (window.__sbNotes) return;
  var bar = null, curRange = null;
  function URLNOW(){ return location.href; }
  function send(o){ try { console.log('__SB_NOTE__:' + JSON.stringify(o)); } catch(e){} }
  function sendDel(o){ try { console.log('__SB_NOTE_DEL__:' + JSON.stringify(o)); } catch(e){} }
  function removeBar(){ if (bar) { try{ bar.remove(); }catch(e){} bar = null; } }
  function basePop(r){
    var left = Math.max(8, Math.min((window.innerWidth||1000) - 270, r.left));
    return 'position:fixed;z-index:2147483647;left:' + left + 'px;top:' + (r.bottom + 6) + 'px;'
      + 'background:#16162c;border:1px solid #2a2a4a;border-radius:10px;padding:8px;'
      + 'box-shadow:0 10px 30px rgba(0,0,0,.5);font-family:system-ui,sans-serif;display:flex;gap:6px;';
  }
  function mkBtn(label){
    var b = document.createElement('button'); b.textContent = label;
    b.style.cssText = 'background:#23234a;border:1px solid #2a2a4a;color:#eaeaff;border-radius:7px;'
      + 'padding:5px 10px;font-size:12px;cursor:pointer;white-space:nowrap;';
    return b;
  }
  function bindMark(mark){
    mark.addEventListener('click', function(e){
      e.stopPropagation();
      showMarkPop(mark);
    }, false);
  }
  function showMarkPop(mark){
    removeBar();
    var r = mark.getBoundingClientRect();
    var p = document.createElement('div'); bar = p;
    p.style.cssText = basePop(r); p.style.flexDirection = 'column';
    var note = mark.getAttribute('data-note') || '';
    if (note) {
      var n = document.createElement('div'); n.textContent = '📝 ' + note;
      n.style.cssText = 'max-width:240px;font-size:12px;margin-bottom:6px;color:#eee;';
      p.appendChild(n);
    }
    var del = mkBtn('🗑 削除');
    del.onclick = function(){
      var t = mark.getAttribute('data-sbtext') || mark.textContent;
      var parent = mark.parentNode;
      while (mark.firstChild) parent.insertBefore(mark.firstChild, mark);
      parent.removeChild(mark);
      sendDel({ url: URLNOW(), text: t });
      removeBar();
    };
    p.appendChild(del);
    document.body.appendChild(p);
  }
  function wrapRange(range, color, note){
    try {
      var mark = document.createElement('mark');
      mark.className = '__sb_hl';
      mark.style.cssText = 'background:' + (color || '#ffe066') + ';color:#111;border-radius:2px;padding:0 1px;cursor:pointer;';
      mark.setAttribute('data-sbtext', range.toString().slice(0, 400));
      if (note) { mark.setAttribute('data-note', note); mark.title = '📝 ' + note; }
      range.surroundContents(mark);
      bindMark(mark);
      return true;
    } catch (e) { return false; } // 複数要素跨ぎ等は失敗 → 無視
  }
  function doHighlight(note){
    if (!curRange) { removeBar(); return; }
    var text = curRange.toString().slice(0, 400);
    var ok = wrapRange(curRange, '#ffe066', note);
    if (ok) send({ url: URLNOW(), text: text, note: note || '', color: '#ffe066', ts: Date.now() });
    removeBar();
    try { window.getSelection().removeAllRanges(); } catch (e) {}
  }
  function openMemoInput(){
    if (!bar) return;
    bar.innerHTML = '';
    var inp = document.createElement('input'); inp.placeholder = 'メモを入力 (Enter)';
    inp.style.cssText = 'background:#0c0c1c;border:1px solid #2a2a4a;color:#fff;border-radius:7px;padding:6px 8px;font-size:12px;width:220px;outline:none;';
    bar.appendChild(inp); inp.focus();
    inp.addEventListener('keydown', function(e){
      if (e.key === 'Enter') doHighlight(inp.value.trim());
      else if (e.key === 'Escape') removeBar();
    });
  }
  function showSelBar(){
    var sel = window.getSelection();
    if (!sel || sel.isCollapsed) return;
    var text = sel.toString().trim();
    if (!text || text.length < 2) return;
    curRange = sel.getRangeAt(0).cloneRange();
    var r = sel.getRangeAt(0).getBoundingClientRect();
    removeBar();
    var p = document.createElement('div'); bar = p; p.style.cssText = basePop(r);
    var hl = mkBtn('🖊 ハイライト'); hl.onclick = function(){ doHighlight(''); };
    var memo = mkBtn('📝 メモ'); memo.onclick = function(){ openMemoInput(); };
    p.appendChild(hl); p.appendChild(memo);
    document.body.appendChild(p);
  }
  document.addEventListener('mouseup', function(e){
    if (bar && bar.contains(e.target)) return;
    setTimeout(showSelBar, 10);
  }, true);
  document.addEventListener('mousedown', function(e){
    if (bar && !bar.contains(e.target)) removeBar();
  }, true);

  // 保存済みノートの再適用(テキスト検索でベストエフォート)
  function findAndWrap(text, note, color){
    if (!text) return;
    try {
      var tw = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, null);
      var node;
      while ((node = tw.nextNode())) {
        var pn = node.parentNode;
        if (pn && pn.classList && pn.classList.contains('__sb_hl')) continue;
        if (pn && (pn.tagName === 'SCRIPT' || pn.tagName === 'STYLE')) continue;
        var idx = node.nodeValue.indexOf(text);
        if (idx >= 0) {
          var range = document.createRange();
          range.setStart(node, idx); range.setEnd(node, idx + text.length);
          wrapRange(range, color || '#ffe066', note);
          return;
        }
      }
    } catch (e) {}
  }
  window.__sbNotes = {
    load: function(arr){
      if (!arr || !arr.length) return;
      var run = function(){ arr.forEach(function(it){ findAndWrap(it.text, it.note, it.color); }); };
      if (document.readyState === 'complete' || document.readyState === 'interactive') setTimeout(run, 600);
      else window.addEventListener('DOMContentLoaded', function(){ setTimeout(run, 600); });
    }
  };
})();
`
