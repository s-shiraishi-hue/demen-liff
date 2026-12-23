// 人員配置：「人ごと」は人員配置表（スプレッドシート）そのものを枠で出して、そのまま操作する。
// 「現場ごと」は今までどおりデータから表示する。（2026-12-23 白石さん）
// claude.ai の中では外のサイトを枠に入れられないので、GitHub のURL・手元で開いたときだけ働く。
(function () {
  'use strict';
  var host = location.hostname;
  var ok = /\.github\.io$/.test(host) || host === 'localhost' || host === '127.0.0.1';
  var main = document.getElementById('main');
  if (!main) return;
  if (!ok) {
    // claude.ai の中：枠に入れられないので、表を操作できる画面（GitHub 側）を別のタブで開くボタンを出す
    var PC = 'https://s-shiraishi-hue.github.io/demen-liff/haichi-pc.html';
    var put = function () {
      if (!/^#\/plan(\?|$)/.test(location.hash) || document.getElementById('hw-go')) return;
      var tabs = main.querySelector('.view-tabs');
      if (!tabs || !main.querySelector('[data-pmode]')) return;
      var a = document.createElement('a');
      a.id = 'hw-go'; a.href = PC; a.target = '_blank'; a.rel = 'noopener'; a.textContent = '表を操作する ↗';
      tabs.insertAdjacentElement('afterend', a);
    };
    var w2 = 0;
    new MutationObserver(function () { if (w2) return; w2 = setTimeout(function () { w2 = 0; put(); }, 60); }).observe(main, { childList: true, subtree: true });
    put();
    return;
  }
  var SS = '1gj0Tx3qHWLWxjnW52xfhot8CCQeqYQychQJE25IhcKk';
  var URL_EDIT = 'https://docs.google.com/spreadsheets/d/' + SS + '/edit';
  var box = null; // 枠は1度作ったら使い回す（タブを行き来しても、開いていた位置が残る）

  function makeBox() {
    box = document.createElement('div');
    box.id = 'hw-box';
    box.innerHTML = '<iframe id="hw-frame" title="人員配置表" src="' + URL_EDIT + '?rm=embedded" allow="clipboard-read; clipboard-write"></iframe>' +
      '<a id="hw-open" href="' + URL_EDIT + '" target="_blank" rel="noopener">別のタブで開く</a>';
    return box;
  }

  function sync() {
    var onPlan = /^#\/plan(\?|$)/.test(location.hash) && window.matchMedia('(min-width: 48rem)').matches;
    var tabs = main.querySelectorAll('[data-pmode]');
    if (!onPlan || !tabs.length) { main.classList.remove('hw-on', 'hw-sheet'); return; }
    main.classList.add('hw-on');
    var cur = main.querySelector('[data-pmode][aria-current]');
    var sheet = !cur || cur.getAttribute('data-pmode') === 'people';
    main.classList.toggle('hw-sheet', sheet);
    var area = document.getElementById('area');
    if (!area) return;
    if (!box) makeBox();
    if (box.parentNode !== area.parentNode || box.nextSibling !== area) area.parentNode.insertBefore(box, area);
  }

  var wait = 0;
  function later() { if (wait) return; wait = setTimeout(function () { wait = 0; sync(); }, 30); }
  new MutationObserver(later).observe(main, { childList: true, subtree: true, attributes: true, attributeFilter: ['aria-current'] });
  window.addEventListener('hashchange', later);
  window.addEventListener('resize', later);
  sync();
})();
