// webview のページ内(main world)に注入する音声処理スクリプト。
// 各 <video>/<audio> に Web Audio グラフを構築して、
// イコライザ → 音量均一化 → 高音質化 → 立体音響 を適用する。
//
// グラフ: source → preGain → EQ(10band) → highShelf(enhance)
//         → compressor(normalize) → mid/side widener(spatial) → destination
//
// window.__sbAudio.apply(settings) で全要素にパラメータ反映。
// window.__sbAudio.setSpeed(v) / .pip() で動画の倍速・ピクチャインピクチャ。
//
// 注意: クロスオリジンのメディアは createMediaElementSource が
// 無音化(tainted)する場合がある。その時は try/catch で素通しにする。

export const AUDIO_PROCESSOR_SCRIPT = `
(() => {
  if (window.__sbAudio) return;
  const FREQS = [31,62,125,250,500,1000,2000,4000,8000,16000];
  let ctx = null;
  const processed = new WeakSet();
  const chainList = [];
  let current = null;

  // エキサイター用のソフトサチュレーション曲線(倍音生成)
  function makeExciterCurve() {
    const n = 1024;
    const curve = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const x = (i / (n - 1)) * 2 - 1;
      curve[i] = Math.tanh(x * 2.5); // 緩やかな飽和で倍音を付加
    }
    return curve;
  }

  function ensureCtx() {
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
    }
    if (ctx.state === 'suspended') { ctx.resume().catch(() => {}); }
    return ctx;
  }

  function buildChain(el) {
    const c = ensureCtx();
    if (!c) return null;
    let source;
    try {
      source = c.createMediaElementSource(el);
    } catch (e) {
      // 既に接続済み or 生成不可。素通しのまま扱う。
      return null;
    }
    const preGain = c.createGain();
    const eq = FREQS.map((f) => {
      const b = c.createBiquadFilter();
      b.type = 'peaking'; b.frequency.value = f; b.Q.value = 1.0; b.gain.value = 0;
      return b;
    });
    const shelf = c.createBiquadFilter();
    shelf.type = 'highshelf'; shelf.frequency.value = 6000; shelf.gain.value = 0;
    // ハイレゾ化(ハーモニクス・エキサイター): 高域を取り出し倍音を付加して並列ミックス
    const exHP = c.createBiquadFilter();
    exHP.type = 'highpass'; exHP.frequency.value = 7500;
    const exShaper = c.createWaveShaper();
    exShaper.oversample = '4x';
    exShaper.curve = makeExciterCurve();
    const exGain = c.createGain();
    exGain.gain.value = 0; // OFF時は0
    const comp = c.createDynamicsCompressor();
    // mid/side ステレオ拡張
    const splitter = c.createChannelSplitter(2);
    const merger = c.createChannelMerger(2);
    const lMid = c.createGain(), rMid = c.createGain();
    const lSide = c.createGain(), rSide = c.createGain();
    const mid = c.createGain(), side = c.createGain(), sideNeg = c.createGain();
    lMid.gain.value = 0.5; rMid.gain.value = 0.5;
    lSide.gain.value = 0.5; rSide.gain.value = -0.5;
    sideNeg.gain.value = -1; side.gain.value = 1;

    // 直列接続
    source.connect(preGain);
    let node = preGain;
    eq.forEach((b) => { node.connect(b); node = b; });
    node.connect(shelf);
    // メイン経路 + エキサイター並列経路を comp で合流
    shelf.connect(comp);
    shelf.connect(exHP);
    exHP.connect(exShaper);
    exShaper.connect(exGain);
    exGain.connect(comp);
    comp.connect(splitter);
    // mid/side 行列
    splitter.connect(lMid, 0); splitter.connect(lSide, 0);
    splitter.connect(rMid, 1); splitter.connect(rSide, 1);
    lMid.connect(mid); rMid.connect(mid);
    lSide.connect(side); rSide.connect(side);
    mid.connect(merger, 0, 0); mid.connect(merger, 0, 1);
    side.connect(merger, 0, 0);
    side.connect(sideNeg); sideNeg.connect(merger, 0, 1);
    merger.connect(c.destination);

    const chain = { preGain, eq, shelf, exGain, comp, mid, side };
    chainList.push(chain);
    return chain;
  }

  function applyParams(chain, s) {
    if (!chain || !s) return;
    const on = s.enabled !== false;
    chain.preGain.gain.value = on ? s.preGain : 1;
    chain.eq.forEach((b, i) => { b.gain.value = on ? (s.eq[i] || 0) : 0; });
    chain.shelf.gain.value = on && s.enhance ? (s.enhanceAmount || 0) : 0;
    // ハイレゾ化: 強さ0〜10 を エキサイターゲイン 0〜0.4 にマップ
    chain.exGain.gain.value = on && s.hires ? (s.hiresAmount || 0) * 0.04 : 0;
    if (on && s.normalize) {
      chain.comp.threshold.value = -24; chain.comp.knee.value = 30;
      chain.comp.ratio.value = 12; chain.comp.attack.value = 0.003; chain.comp.release.value = 0.25;
    } else {
      chain.comp.threshold.value = 0; chain.comp.knee.value = 0;
      chain.comp.ratio.value = 1; chain.comp.attack.value = 0.003; chain.comp.release.value = 0.25;
    }
    // mid=センター(L+R), side=サイド(L-R)。
    // ボーカル除去(カラオケ)=mid を消す, ボーカル抽出=side を消してモノ化。
    var vocal = on ? (s.vocalMode || 'off') : 'off';
    var sideGain = on && s.spatial ? s.spatialWidth : 1;
    var midGain = 1;
    if (vocal === 'remove') { midGain = 0; sideGain = Math.max(sideGain, 1); }
    else if (vocal === 'only') { sideGain = 0; midGain = 1; }
    chain.mid.gain.value = midGain;
    chain.side.gain.value = sideGain;
  }

  // 設定が「実質ニュートラル」なら音声処理は不要。
  // 不要なときは Web Audio グラフを作らず素のまま再生して負荷を抑える(YouTube等の重さ対策)。
  function needsProcessing(s) {
    if (!s || s.enabled === false) return false;
    if (typeof s.preGain === 'number' && s.preGain !== 1) return true;
    if (s.eq && s.eq.some(function (v) { return v !== 0; })) return true;
    if (s.enhance && s.enhanceAmount) return true;
    if (s.hires && s.hiresAmount) return true;
    if (s.normalize) return true;
    if (s.spatial && s.spatialWidth !== 1) return true;
    if (s.vocalMode && s.vocalMode !== 'off') return true;
    return false;
  }

  function scan() {
    // 効果オフ時は何もしない(=ネイティブ再生で軽量)。設定ONで apply()→scan() 時に構築する。
    if (!needsProcessing(current)) return;
    const els = document.querySelectorAll('video,audio');
    els.forEach((el) => {
      if (processed.has(el)) return;
      processed.add(el);
      const chain = buildChain(el);
      if (chain) applyParams(chain, current);
    });
  }

  // 再生開始で AudioContext を起こしつつ取り込み、PiP用に Media Session を準備する
  document.addEventListener('play', (ev) => {
    ensureCtx();
    scan();
    const t = ev.target;
    if (t && t.tagName === 'VIDEO') bindMediaSession(t);
  }, true);
  // 効果ON時に新規動画を拾うための定期スキャン(効果オフ時は即returnするので軽い)
  setInterval(scan, 3000);

  // PiP窓にシークバー(スクラバー)と操作ボタンを出すための Media Session 設定。
  // ポイント:
  //  - seekto ハンドラ + 正確な positionState が揃って初めてスクラバーが表示される
  //  - サイト側(YouTube等)が後からハンドラを上書きするため、定期的に貼り直す
  //  - 1つの動画に対し setup は一度だけ(イベント二重登録を防ぐ)
  let msVideo = null;     // いま Media Session を握っている動画
  let msTimer = null;
  const msBound = new WeakSet();

  function pushPositionState(v) {
    const ms = navigator.mediaSession;
    if (!ms || !ms.setPositionState) return;
    try {
      const d = v.duration;
      if (isFinite(d) && d > 0) {
        ms.setPositionState({
          duration: d,
          playbackRate: v.playbackRate || 1,
          position: Math.max(0, Math.min(v.currentTime || 0, d))
        });
      }
    } catch (e) {}
  }

  function bindMediaSession(v) {
    const ms = navigator.mediaSession;
    if (!ms || !v) return;
    msVideo = v;
    const SEEK = 10;
    const setHandlers = () => {
      try {
        ms.setActionHandler('play', () => v.play().catch(() => {}));
        ms.setActionHandler('pause', () => v.pause());
        ms.setActionHandler('seekbackward', (e) => {
          v.currentTime = Math.max(0, v.currentTime - ((e && e.seekOffset) || SEEK));
          pushPositionState(v);
        });
        ms.setActionHandler('seekforward', (e) => {
          v.currentTime = Math.min(v.duration || 1e9, v.currentTime + ((e && e.seekOffset) || SEEK));
          pushPositionState(v);
        });
        ms.setActionHandler('seekto', (e) => {
          if (e && e.seekTime != null) {
            if (e.fastSeek && v.fastSeek) v.fastSeek(e.seekTime);
            else v.currentTime = e.seekTime;
            pushPositionState(v);
          }
        });
      } catch (e) {}
    };
    setHandlers();
    // メタデータ(タイトル)があると PiP の表示が充実する
    try {
      if (window.MediaMetadata) {
        ms.metadata = new MediaMetadata({ title: document.title || 'video' });
      }
    } catch (e) {}
    ms.playbackState = v.paused ? 'paused' : 'playing';

    // 動画ごとに一度だけイベントを登録。位置情報は多めのイベントで更新する。
    if (!msBound.has(v)) {
      msBound.add(v);
      const upd = () => { if (msVideo === v) pushPositionState(v); };
      v.addEventListener('timeupdate', upd);
      v.addEventListener('seeking', upd);
      v.addEventListener('seeked', upd);
      v.addEventListener('ratechange', upd);
      v.addEventListener('durationchange', upd);
      v.addEventListener('loadedmetadata', upd);
      v.addEventListener('play', () => { ms.playbackState = 'playing'; pushPositionState(v); });
      v.addEventListener('pause', () => { ms.playbackState = 'paused'; });
      // PiPに入った瞬間にハンドラ+位置を確定(スクラバー表示の安定化)
      v.addEventListener('enterpictureinpicture', () => { msVideo = v; setHandlers(); pushPositionState(v); });
    }
    pushPositionState(v);

    // サイト側(YouTube等)の上書き対策: PiP中だけハンドラと位置情報を貼り直す
    if (msTimer) clearInterval(msTimer);
    msTimer = setInterval(() => {
      if (document.pictureInPictureElement === v) {
        setHandlers();
        pushPositionState(v);
      }
    }, 1000);
  }

  // PiP対象は「再生中で一番大きく表示されている動画」を優先(広告/プレビュー誤選択を防ぐ)
  function pickActiveVideo() {
    const vids = Array.from(document.querySelectorAll('video'));
    const area = (x) => (x.clientWidth || 0) * (x.clientHeight || 0);
    const playing = vids.filter((x) => !x.paused && x.readyState >= 2 && isFinite(x.duration) && x.duration > 0);
    const pool = playing.length ? playing : vids.filter((x) => x.readyState >= 2);
    pool.sort((a, b) => area(b) - area(a));
    return pool[0] || document.querySelector('video');
  }

  // --- アプリ内ミニプレイヤー(同一ページ内に浮かべる。自前シークバー付き) ---------
  // Document PiP のような別ドキュメントへの移動はクラッシュするため、
  // 同じページ内で fixed の浮遊コンテナに動画を移すだけにする(安全)。
  let miniState = { wrap: null, restore: null };
  function fmtTime(t) {
    if (!isFinite(t) || t < 0) t = 0;
    t = t | 0; var m = (t / 60) | 0, s = t % 60;
    return m + ':' + (s < 10 ? '0' + s : s);
  }
  function closeMini() {
    if (miniState.wrap) {
      try { miniState.restore && miniState.restore(); } catch (e) {}
      try { miniState.wrap.remove(); } catch (e) {}
    }
    miniState = { wrap: null, restore: null };
  }
  function miniDraggable(box, handle) {
    var drag = false, sx = 0, sy = 0, bx = 0, by = 0;
    handle.addEventListener('pointerdown', function (e) {
      drag = true; sx = e.clientX; sy = e.clientY;
      var r = box.getBoundingClientRect(); bx = r.left; by = r.top;
      box.style.right = 'auto'; box.style.bottom = 'auto'; box.style.left = bx + 'px'; box.style.top = by + 'px';
      try { handle.setPointerCapture(e.pointerId); } catch (_) {}
    });
    handle.addEventListener('pointermove', function (e) {
      if (!drag) return;
      box.style.left = (bx + e.clientX - sx) + 'px';
      box.style.top = (by + e.clientY - sy) + 'px';
    });
    handle.addEventListener('pointerup', function (e) { drag = false; try { handle.releasePointerCapture(e.pointerId); } catch (_) {} });
  }
  function miniBar(v) {
    var bar = document.createElement('div');
    bar.setAttribute('style', 'display:flex;align-items:center;gap:8px;padding:6px 10px;background:#141414;color:#eee;font-family:system-ui,sans-serif');
    var btn = document.createElement('button');
    btn.setAttribute('style', 'background:none;border:none;color:#fff;font-size:13px;cursor:pointer;width:24px;line-height:1');
    var time = document.createElement('span');
    time.setAttribute('style', 'font-size:10px;color:#bbb;white-space:nowrap;min-width:84px');
    var range = document.createElement('input');
    range.type = 'range'; range.min = '0'; range.max = '1000'; range.value = '0';
    range.setAttribute('style', 'flex:1;accent-color:#4f8cff;cursor:pointer;height:4px');
    bar.appendChild(btn); bar.appendChild(time); bar.appendChild(range);
    var setIcon = function () { btn.textContent = v.paused ? '▶' : '❚❚'; };
    var dragging = false;
    var sync = function () {
      if (dragging) return;
      var d = v.duration || 0;
      range.value = (isFinite(d) && d > 0) ? String((v.currentTime / d) * 1000) : '0';
      time.textContent = fmtTime(v.currentTime) + ' / ' + ((isFinite(d) && d > 0) ? fmtTime(d) : 'LIVE');
      setIcon();
    };
    btn.onclick = function () { if (v.paused) v.play(); else v.pause(); setIcon(); };
    range.addEventListener('input', function () { dragging = true; var d = v.duration || 0; time.textContent = fmtTime((range.value / 1000) * d) + ' / ' + fmtTime(d); });
    range.addEventListener('change', function () { var d = v.duration || 0; if (isFinite(d) && d > 0) v.currentTime = (range.value / 1000) * d; dragging = false; });
    v.addEventListener('timeupdate', sync);
    v.addEventListener('play', setIcon);
    v.addEventListener('pause', setIcon);
    v.addEventListener('durationchange', sync);
    sync();
    return bar;
  }
  function openMini(v) {
    var wrap = document.createElement('div');
    wrap.id = '__sb_mini';
    wrap.setAttribute('style', 'position:fixed!important;right:18px;bottom:18px;width:340px;z-index:2147483647!important;background:#111;border-radius:10px;overflow:hidden;box-shadow:0 12px 40px rgba(0,0,0,.6)');
    var head = document.createElement('div');
    head.setAttribute('style', 'display:flex;align-items:center;justify-content:space-between;gap:8px;padding:5px 8px;background:#1b1b1b;color:#ccc;cursor:move;font-size:11px;user-select:none;font-family:system-ui,sans-serif');
    var ttl = document.createElement('span');
    ttl.setAttribute('style', 'overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:260px');
    ttl.textContent = document.title || 'ミニプレイヤー';
    var x = document.createElement('button');
    x.textContent = '×'; x.setAttribute('style', 'background:none;border:none;color:#ccc;font-size:15px;cursor:pointer;line-height:1');
    head.appendChild(ttl); head.appendChild(x);
    var area = document.createElement('div');
    // アスペクト比16:9の枠を確保(高さ0で潰れるのを防ぐ)
    area.setAttribute('style', 'background:#000;width:100%;aspect-ratio:16/9;display:flex;align-items:center;justify-content:center;overflow:hidden');
    var parent = v.parentNode, next = v.nextSibling;
    var prevStyle = v.getAttribute('style');
    v.setAttribute('style', 'width:100%!important;height:100%!important;max-height:none!important;object-fit:contain!important;display:block!important;position:static!important;inset:auto!important;left:auto!important;top:auto!important');
    area.appendChild(v);
    wrap.appendChild(head); wrap.appendChild(area); wrap.appendChild(miniBar(v));
    document.body.appendChild(wrap);
    miniState = {
      wrap: wrap,
      restore: function () {
        if (prevStyle != null) v.setAttribute('style', prevStyle); else v.removeAttribute('style');
        if (next && next.parentNode === parent) parent.insertBefore(v, next);
        else if (parent) parent.appendChild(v);
      }
    };
    x.onclick = closeMini;
    miniDraggable(wrap, head);
    return true;
  }

  window.__sbAudio = {
    apply(s) { current = s; scan(); chainList.forEach((c) => applyParams(c, current)); },
    setSpeed(v) { document.querySelectorAll('video').forEach((el) => { el.playbackRate = v; }); },
    // タブ別音量(0〜1)。要素の volume をそのまま使う(グラフ有無に関わらず有効)。
    getVolume() {
      var els = Array.from(document.querySelectorAll('video,audio'));
      // 音が出ている(ミュートでない)要素を優先。なければ先頭。
      var el = els.find(function (x) { return !x.muted; }) || els[0];
      return el && typeof el.volume === 'number' ? el.volume : 1;
    },
    setVolume(v) {
      window.__sbTabVol = v;
      document.querySelectorAll('video,audio').forEach(function (m) { try { m.volume = v; } catch (e) {} });
    },
    isPipOn() { return !!document.pictureInPictureElement; },
    isMiniOn() { return !!miniState.wrap; },
    // アプリ内ミニプレイヤーのトグル
    miniplayer() {
      if (miniState.wrap) { closeMini(); return { on: false }; }
      var v = pickActiveVideo();
      if (!v) return { on: false };
      return { on: openMini(v) };
    },
    nowPlaying() {
      const v = Array.from(document.querySelectorAll('video,audio')).find((x) => !x.paused && x.currentTime > 0);
      return v ? { playing: true, title: document.title } : { playing: false, title: '' };
    },
    // 安定したネイティブPiP(動画要素は動かさない)。Media Session でOS側の操作も整える。
    async pip() {
      const v = pickActiveVideo();
      if (!v) return { on: false };
      bindMediaSession(v);
      if (document.pictureInPictureElement) {
        try { await document.exitPictureInPicture(); } catch (e) {}
        return { on: false };
      }
      if (v.disablePictureInPicture) v.disablePictureInPicture = false;
      try {
        await v.requestPictureInPicture();
        pushPositionState(v);
        return { on: true };
      } catch (e) {
        return { on: false };
      }
    }
  };
})();
`
