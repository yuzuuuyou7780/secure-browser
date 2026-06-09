// YouTube の動画コーデックを H.264 に固定する(enhanced-h264ify 相当)。
// VP9 / AV1 はハードウェアデコード非対応のGPUだとCPU処理で重くなるため、
// 「H.264(avc1)以外は非対応」とブラウザに思わせて H.264 配信に切り替えさせる。
// webview の dom-ready 時に main world へ注入する。
//
// 注意: 環境によっては 4K/8K が H.264 に無く最高解像度が下がることがある(1080pまでは問題なし)。

export const YT_H264_SCRIPT = `
(() => {
  if (window.__sbH264) return;
  window.__sbH264 = true;

  // VP8 / VP9 / AV1 / WebM を「非対応」と返してH.264(mp4/avc1)に誘導する
  const BLOCKED = /vp0?[89]|av01|vp8|webm|opus/i;

  // 1) MediaSource.isTypeSupported(YouTubeはこれでコーデックを判定)
  try {
    if (window.MediaSource && typeof MediaSource.isTypeSupported === 'function') {
      const orig = MediaSource.isTypeSupported.bind(MediaSource);
      MediaSource.isTypeSupported = function (type) {
        if (typeof type === 'string' && BLOCKED.test(type)) return false;
        return orig(type);
      };
    }
  } catch (e) {}

  // 2) HTMLMediaElement.canPlayType も同様に塞ぐ
  try {
    const proto = HTMLMediaElement.prototype;
    const origCan = proto.canPlayType;
    proto.canPlayType = function (type) {
      if (typeof type === 'string' && BLOCKED.test(type)) return '';
      return origCan.call(this, type);
    };
  } catch (e) {}
})();
`
