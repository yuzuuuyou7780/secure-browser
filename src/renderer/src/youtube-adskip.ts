// YouTube の動画内広告(インストリーム広告)を自動でスキップ/早送りするスクリプト。
// webview の dom-ready 時に main world へ注入して使う。
// ドメイン遮断では消せない「本編と同じ配信元の広告」に対処するための専用処理。
//
// 文字列として executeJavaScript に渡すので、即時実行関数の文字列を export する。

export const YT_ADSKIP_SCRIPT = `
(() => {
  if (window.__sbAdskipInstalled) return;
  window.__sbAdskipInstalled = true;

  // 広告枠コンテナごと潰して「空白の隙間」を残さないCSS。
  // 要素を隠すだけだと親コンテナの高さが残るので、ラッパーまで :has() で消す。
  const css = \`
    /* トップのマストヘッド広告 */
    #masthead-ad, ytd-banner-promo-renderer, ytd-statement-banner-renderer,
    /* ホーム/検索のフィード内広告(ラッパーごと) */
    ytd-rich-item-renderer:has(ytd-ad-slot-renderer),
    ytd-rich-section-renderer:has(ytd-statement-banner-renderer),
    ytd-ad-slot-renderer, ytd-in-feed-ad-layout-renderer,
    /* 視聴ページ右側の広告 */
    #player-ads, #panels ytd-ad-slot-renderer,
    ytd-promoted-sparse-renderer, ytd-compact-promoted-video-renderer,
    ytd-promoted-video-renderer,
    /* 動画内オーバーレイ広告 */
    .ytp-ad-overlay-slot, .ytp-ad-overlay-container,
    .ytp-suggested-action {
      display: none !important;
    }
  \`;
  const injectStyle = () => {
    if (document.getElementById('__sbAdskipStyle')) return;
    const head = document.head || document.documentElement;
    if (!head) return;
    const s = document.createElement('style');
    s.id = '__sbAdskipStyle';
    s.textContent = css;
    head.appendChild(s);
  };
  injectStyle();

  const skip = () => {
    try {
      injectStyle(); // SPA遷移でstyleが消えても貼り直す
      const player = document.querySelector('.html5-video-player');
      const video = document.querySelector('video');

      // 広告再生中かどうか(YouTubeは広告中 .ad-showing を付与する)
      const adShowing = player && player.classList.contains('ad-showing');
      // ライブ配信判定(ライブはVODと違い末尾シークできない)
      const isLive =
        (player && player.classList.contains('ytp-live')) ||
        (video && video.duration === Infinity);

      if (adShowing && video) {
        // 1) スキップボタンがあれば押す
        const skipBtn = document.querySelector(
          '.ytp-ad-skip-button, .ytp-ad-skip-button-modern, .ytp-skip-ad-button'
        );
        if (skipBtn) { skipBtn.click(); }

        // 2) 広告中はミュート(ユーザーのミュートと区別するため自前フラグを立てる)
        if (!video.muted) { video.muted = true; window.__sbAdMuted = true; }
        // VODの広告は末尾へジャンプ。ライブは末尾シーク不可なので早送りで消化。
        if (!isLive && isFinite(video.duration) && video.duration > 0) {
          video.currentTime = video.duration;
        } else {
          video.playbackRate = 16;
        }
        window.__sbWasAd = true;
      } else if (video) {
        if (video.playbackRate === 16) video.playbackRate = 1;
        // 自分でミュートした分だけ解除(ユーザーのミュートは尊重)
        if (window.__sbAdMuted) { video.muted = false; window.__sbAdMuted = false; }
        // ライブの広告明けは遅延が出るので、ネイティブの「ライブ」ボタンで最前部へ復帰
        if (window.__sbWasAd && isLive) {
          const badge = document.querySelector('.ytp-live-badge');
          if (badge && !badge.classList.contains('ytp-live-badge-is-livehead')) {
            badge.click();
          } else if (video.seekable && video.seekable.length) {
            try { video.currentTime = video.seekable.end(video.seekable.length - 1) - 0.3; } catch (e) {}
          }
        }
        window.__sbWasAd = false;
      }

      // 3) 「広告を閉じる」「広告です」のオーバーレイ要素を非表示に
      document
        .querySelectorAll(
          '.ytp-ad-overlay-close-button, .ytp-ad-overlay-slot, ' +
          '#player-ads, .ytd-display-ad-renderer, ' +
          'ytd-ad-slot-renderer, ytd-in-feed-ad-layout-renderer'
        )
        .forEach((el) => { el.style.display = 'none'; });
    } catch (e) { /* 無視 */ }
  };

  // 監視: 広告は動的に差し込まれるので定期実行 + DOM変化監視の二段構え。
  // ただしライブチャット等は毎秒大量にDOMが変化するため、MutationObserver から
  // skip() を直接呼ぶと過負荷でチャットが真っ白になる。最大250msに1回へ間引く。
  setInterval(skip, 1000);
  let pending = false;
  const schedule = () => {
    if (pending) return;
    pending = true;
    setTimeout(() => { pending = false; skip(); }, 250);
  };
  const mo = new MutationObserver(schedule);
  mo.observe(document.documentElement, { childList: true, subtree: true });
})();
`
