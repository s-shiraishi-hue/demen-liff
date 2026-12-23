// 細かい所の磨き（2026-12-23）。画面の中身は書き換えない。見せ方だけ。
(function () {
  'use strict';
  // 上の帯：しまった説明文を「読み先」ボタンの title に写す
  var src = document.getElementById('source-text');
  function syncSource() {
    var btn = document.getElementById('nx-sbd-open');
    if (btn && src && btn.title !== src.textContent) btn.title = src.textContent;
  }
  if (src) { new MutationObserver(syncSource).observe(src.parentNode, { childList: true, subtree: true, characterData: true }); syncSource(); }

  // 数字のタイル：開いたとき0から、読み直しで変わったときは前の数字から、動いて入る
  var main = document.getElementById('main');
  if (!main) return;
  var still = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  var seen = {};            // 画面＋見出し → 前に出した数字
  var busy = new WeakSet(); // いま動かしている所（自分の書き換えを拾わない）
  var RE = /^([\d,]+(?:\.(\d+))?)(\D{0,4})$/;
  function fmt(v, dec, comma) {
    var s = v.toFixed(dec);
    if (!comma) return s;
    var p = s.split('.');
    p[0] = p[0].replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    return p.join('.');
  }
  function run(b) {
    if (busy.has(b)) return;
    var text = b.textContent.trim();
    var m = RE.exec(text);
    if (!m) return;
    var label = b.parentNode && b.parentNode.querySelector('span');
    var key = location.hash + '|' + (label ? label.textContent : '');
    var to = parseFloat(m[1].replace(/,/g, ''));
    var from = Object.prototype.hasOwnProperty.call(seen, key) ? seen[key] : 0;
    seen[key] = to;
    if (still || from === to || !isFinite(to)) return;
    var dec = m[2] ? m[2].length : 0, comma = m[1].indexOf(',') >= 0, unit = m[3], t0 = null, dur = 650;
    if (document.hidden) return; // 裏で開いているときは動かさない（途中の数字で止まらないように）
    busy.add(b);
    var done = false;
    function finish() { if (done) return; done = true; if (b.isConnected) b.textContent = text; setTimeout(function () { busy.delete(b); }, 0); }
    function step(t) {
      if (done) return;
      if (t0 === null) t0 = t;
      var k = Math.min(1, (t - t0) / dur), e = 1 - Math.pow(1 - k, 3);
      if (!b.isConnected) { finish(); return; }
      if (k < 1) { b.textContent = fmt(from + (to - from) * e, dec, comma) + unit; requestAnimationFrame(step); }
      else finish();
    }
    requestAnimationFrame(step);
    setTimeout(finish, dur + 250); // 画面の描き直しが止まっても、必ず正しい数字で終える
  }
  var queued = false;
  function scan() { queued = false; main.querySelectorAll('.kb-sum b').forEach(run); }
  new MutationObserver(function () { if (!queued) { queued = true; requestAnimationFrame(scan); } }).observe(main, { childList: true, subtree: true, characterData: true });
  scan();
})();
