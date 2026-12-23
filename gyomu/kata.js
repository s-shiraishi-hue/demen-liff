// 画面の型をそろえる（2026-12-23）。中身は書き換えない。見せ方と使い心地だけ。
(function () {
  'use strict';
  var main = document.getElementById('main');

  // 画面を切り替えたとき、上に細い線を走らせる
  var bar = document.createElement('div');
  bar.id = 'kata-bar';
  bar.setAttribute('aria-hidden', 'true');
  document.body.appendChild(bar);
  var t1, t2;
  window.addEventListener('hashchange', function () {
    clearTimeout(t1); clearTimeout(t2);
    bar.className = '';
    void bar.offsetWidth;
    bar.className = 'go';
    t1 = setTimeout(function () { bar.className = 'done'; }, 380);
    t2 = setTimeout(function () { bar.className = ''; }, 900);
  });

  if (!main) return;

  // 探す欄：外の「探す」の文字を欄の中へ（読み上げ用には残す）
  function tidySearch() {
    var list = main.querySelectorAll('input[type="search"]');
    for (var i = 0; i < list.length; i++) {
      var el = list[i];
      if (el.placeholder) continue;
      var label = el.id ? main.querySelector('label[for="' + el.id + '"]') : null;
      var text = label ? label.textContent.trim() : '';
      el.placeholder = text || '探す';
      if (label && text.length <= 6) label.classList.add('kata-q-label');
    }
  }
  var wait = 0;
  new MutationObserver(function () {
    if (wait) return;
    wait = setTimeout(function () { wait = 0; tidySearch(); }, 60);
  }).observe(main, { childList: true, subtree: true });
  tidySearch();

  // キー：「/」でその画面の探す欄へ、Esc で欄から出る
  document.addEventListener('keydown', function (e) {
    var a = document.activeElement;
    var typing = a && (/^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) || a.isContentEditable);
    if (e.key === '/' && !typing && !e.ctrlKey && !e.metaKey && !e.altKey) {
      if (document.querySelector('dialog[open]')) return;
      var q = null, list = main.querySelectorAll('input[type="search"]');
      for (var i = 0; i < list.length; i++) if (list[i].offsetParent) { q = list[i]; break; }
      if (q) { e.preventDefault(); q.focus(); q.select(); }
    } else if (e.key === 'Escape' && a && a.type === 'search' && main.contains(a) && !a.value) {
      a.blur();
    }
  });
})();
