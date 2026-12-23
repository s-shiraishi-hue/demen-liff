// GitHub 用の読み込み（2026-12-23）。このページは中身を持たない。
// 開いたら「PC 用の合言葉」をきく（1度入れたらこのブラウザが覚える）。
// 合言葉があれば、もとからある読み口（next.js の Supabase の窓口）が、台帳3社・出面・人員配置・車両・アルコールを本番の写しから読む。
(function () {
  'use strict';
  var SB_URL = 'https://smhyelpqubglqaqvxtcd.supabase.co/rest/v1/rpc/get_sheets';
  var SB_KEY = 'sb_publishable_3uPK9GbdsCVsOnJUjGae1g_c6Pdn510';   // 公開してよい鍵（next.js と同じ。表は合言葉の窓口からしか読めない）
  var PASS_KEY = 'sbPcPass';   // next.js と同じ覚え場所
  function getPass() { try { return localStorage.getItem(PASS_KEY) || ''; } catch (e) { return ''; } }
  function setPass(v) { try { localStorage.setItem(PASS_KEY, v); } catch (e) {} }

  function ask() {
    return new Promise(function (done) {
      var box = document.createElement('div');
      box.style.cssText = 'position:fixed;inset:0;z-index:99999;display:grid;place-items:center;background:#0a1538';
      box.innerHTML = '<form style="display:grid;gap:10px;width:260px;font:14px sans-serif" autocomplete="off"><span style="padding-left:9px;border-left:2px solid #ffd43d;color:#fff;line-height:1.2"><i style="display:block;font:700 11px Arial Narrow,sans-serif;letter-spacing:.22em;color:#ffd43d;font-style:normal">SHIRAISHI</i>業務管理</span>' +
        '<input type="password" placeholder="PC 用の合言葉" aria-label="PC 用の合言葉" autocomplete="off" style="height:40px;padding:0 12px;border:1px solid rgba(255,255,255,.3);border-radius:8px;background:rgba(255,255,255,.08);color:#fff;font-size:16px">' +
        '<button type="submit" style="height:40px;border:0;border-radius:8px;background:#ffd43d;color:#0a1538;font-weight:700">開く</button><p role="alert" style="min-height:1.4em;margin:0;color:#ffb4ab;font-size:12px"></p></form>';
      document.body.appendChild(box);
      var input = box.querySelector('input'), p = box.querySelector('p'), busy = false;
      input.focus();
      box.querySelector('form').addEventListener('submit', function (e) {
        e.preventDefault();
        var v = input.value.trim(); if (!v || busy) return;
        busy = true; p.textContent = '';
        fetch(SB_URL, { method: 'POST', headers: { apikey: SB_KEY, Authorization: 'Bearer ' + SB_KEY, 'Content-Type': 'application/json' }, body: JSON.stringify({ pass: v, srcs: ['車両一覧表'] }) })
          .then(function (r) { return r.json(); })
          .then(function (j) {
            busy = false;
            if (j && j.ok) { setPass(v); box.remove(); done(); }
            else p.textContent = j && j.bad ? '合言葉が違います' : '読めませんでした。少し待ってもう一度';
          }, function () { busy = false; p.textContent = 'つながりませんでした'; });
      });
    });
  }
  var base = window.DataSource.load;
  window.DataSource.label = '合言葉つきの窓口から、本番の表の写しを読んでいます';
  window.DataSource.load = function () {
    return (getPass() ? Promise.resolve() : ask()).then(function () { return base.call(window.DataSource); });
  };
})();
