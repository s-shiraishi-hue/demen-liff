// GitHub 用の読み込み（2026-12-23）。このページは中身を持たない。
// 人員配置だけ、携帯の人員配置と同じ合言葉つきの窓口から読む（今週から2週間）。ほかの表は空。
(function () {
  'use strict';
  var API = 'https://script.google.com/macros/s/AKfycbz_T9F0l7sHffSRxrU-nSa8dRd954UMMi7Q6veE-dkuzDBS-NIOoOjGOf6J8jR04Mmx/exec';
  var SB_URL = 'https://smhyelpqubglqaqvxtcd.supabase.co', SB_KEY = 'sb_publishable_3uPK9GbdsCVsOnJUjGae1g_c6Pdn510';   // 公開してよい鍵（携帯の人員配置と同じ）
  var PASS_KEY = 'gyomu-pass', WD = '日月火水木金土', CO = { sh: '白石工業', nk: '中嶋板金', ym: '山下板金' };
  function getPass() { try { return localStorage.getItem(PASS_KEY) || ''; } catch (e) { return ''; } }
  function setPass(v) { try { if (v) localStorage.setItem(PASS_KEY, v); else localStorage.removeItem(PASS_KEY); } catch (e) {} }
  function ymd(d) { return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); }
  function monday() { var d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return d; }

  // 合言葉をきく（入口と同じ合言葉。合っているかは窓口に聞く）
  function ask(msg) {
    return new Promise(function (done) {
      var box = document.createElement('div');
      box.style.cssText = 'position:fixed;inset:0;z-index:99999;display:grid;place-items:center;background:#0a1538';
      box.innerHTML = '<form style="display:grid;gap:10px;width:260px;font:14px sans-serif" autocomplete="off"><span style="padding-left:9px;border-left:2px solid #ffd43d;color:#fff;line-height:1.2"><i style="display:block;font:700 11px Arial Narrow,sans-serif;letter-spacing:.22em;color:#ffd43d;font-style:normal">SHIRAISHI</i>業務管理</span>' +
        '<input type="password" placeholder="合言葉" aria-label="合言葉" autocomplete="off" style="height:40px;padding:0 12px;border:1px solid rgba(255,255,255,.3);border-radius:8px;background:rgba(255,255,255,.08);color:#fff;font-size:16px">' +
        '<button type="submit" style="height:40px;border:0;border-radius:8px;background:#ffd43d;color:#0a1538;font-weight:700">開く</button><p role="alert" style="min-height:1.4em;margin:0;color:#ffb4ab;font-size:12px"></p></form>';
      document.body.appendChild(box);
      var input = box.querySelector('input'), p = box.querySelector('p');
      p.textContent = msg || ''; input.focus();
      box.querySelector('form').addEventListener('submit', function (e) {
        e.preventDefault();
        var v = input.value.trim(); if (!v) return;
        p.textContent = '';
        fetch(API + '?p=' + encodeURIComponent(v) + '&check=1').then(function (r) { return r.json(); }).then(function (j) {
          if (j && j.ok) { setPass(v); box.remove(); done(); } else p.textContent = (j && j.error) || '合言葉が違います';
        }, function () { p.textContent = 'つながりませんでした'; });
      });
    });
  }
  function gas(key) { return fetch(API + '?p=' + encodeURIComponent(getPass()) + '&w=' + key + '&n=7').then(function (r) { return r.json(); }); }
  function week(key) {
    return fetch(SB_URL + '/rest/v1/rpc/get_days', { method: 'POST', headers: { 'apikey': SB_KEY, 'Content-Type': 'application/json' }, body: JSON.stringify({ pass: getPass(), w: key, n: 7 }) })
      .then(function (r) { return r.json(); })
      .then(function (j) { if (j && j.ok && j.days && j.days.length === 7 && !(j.missing || []).length) return j; if (j && j.bad) return j; return gas(key); }, function () { return gas(key); });
  }
  // 窓口の形（日 → 現場 → 人）を、画面の形（人 → 日ごとの現場）に直す
  function toPlan(days) {
    var out = { days: days.map(function (d) { var x = new Date(d.date + 'T00:00:00'); return [d.date, WD[x.getDay()]]; }), rows: [] }, idx = {};
    var row = function (co, name, k) { var key = co + '\n' + name + '\n' + k; if (!idx[key]) { idx[key] = [co, name, days.map(function () { return ''; })]; out.rows.push(idx[key]); } return idx[key]; };
    days.forEach(function (d, i) {
      var used = {};
      (d.sites || []).forEach(function (s) {
        (s.m || []).forEach(function (p) {
          if (p.co === 'gk') { for (var k = 0; k < (p.n || 1); k++) { var u = used[p.name] = (used[p.name] || 0) + 1; row(p.name, '', u)[2][i] = s.name; } }
          else row(CO[p.co] || '白石工業', p.name, 0)[2][i] = s.name;
        });
      });
    });
    var order = ['白石工業', '中嶋板金', '山下板金'];
    out.rows.sort(function (a, b) { var x = order.indexOf(a[0]), y = order.indexOf(b[0]); return (x < 0 ? 9 : x) - (y < 0 ? 9 : y); });
    return out;
  }
  function loadPlan() {
    var m = monday(), k1 = ymd(m), m2 = new Date(m); m2.setDate(m2.getDate() + 7);
    return Promise.all([week(k1), week(ymd(m2))]).then(function (r) {
      if (r.some(function (j) { return j && j.bad; })) { setPass(''); return ask('合言葉が違います').then(loadPlan); }
      var days = []; r.forEach(function (j) { if (j && j.ok) days = days.concat(j.days); });
      return toPlan(days);
    }, function () { return { days: [], rows: [] }; });
  }
  var base = window.DataSource.load;
  window.DataSource.label = '人員配置は人員配置表から読んでいます。ほかの表はまだつないでいません';
  window.DataSource.load = function () {
    return (getPass() ? Promise.resolve() : ask('')).then(function () { return Promise.all([base.call(window.DataSource), loadPlan()]); }).then(function (r) { r[0].plan = r[1]; window.PLAN = r[1]; return r[0]; });
  };
})();
