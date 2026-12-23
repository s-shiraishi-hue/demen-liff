// 追加機能（2026-11-10）。app.js の最後で window.AppNext(ctx) として呼ばれる。
// ここを外しても、もとの画面は今までどおり動く。データはこのブラウザの中だけで、シートには書かない。
window.AppNext = function (c) {
  const { M, views, page, esc, yen, num, d, store, live, main } = c;
  const $ = (s, r = document) => r.querySelector(s);
  const pad = x => String(x).padStart(2, '0');
  const isoOf = n => `${n.getFullYear()}-${pad(n.getMonth() + 1)}-${pad(n.getDate())}`;
  const todayISO = () => isoOf(new Date());
  const stamp = () => { const n = new Date(); return `${isoOf(n)} ${pad(n.getHours())}:${pad(n.getMinutes())}`; };
  const isName = n => n && !/^[0-9０-９]+$/.test(n);
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  // 画面のつなぎを使うか。画面が裏にあるとき、動きを減らす設定のとき、止める印（noMotion）があるときは使わない
  const canVT = () => !!document.startViewTransition && !calm && document.visibilityState === 'visible' && store.get('noMotion') !== '1';
  const md = iso => `${Number(iso.slice(5, 7))}/${Number(iso.slice(8, 10))}`;
  // 大きな金額は「億・万」で読む
  const man = v => { v = Math.round(v || 0); if (v >= 1e8) return `${Math.floor(v / 1e8)}億${Math.round(v % 1e8 / 1e4) ? `${Math.round(v % 1e8 / 1e4).toLocaleString('ja-JP')}万` : ''}円`; if (v >= 1e4) return `${Math.round(v / 1e4).toLocaleString('ja-JP')}万円`; return `${v.toLocaleString('ja-JP')}円`; };
  const planRows = () => M.plan.rows || [], planDays = () => M.plan.days || [];
  const dayIndex = () => planDays().findIndex(x => x[0] === todayISO());
  const coverOf = p => (window.COVERS_WIDE || {})[p?.code] || (p?.cover?.startsWith('covers/') ? p.cover : '');
  const seam = (rate, label) => `<span class="nx-seam" role="img" aria-label="${esc(label)}" style="--w:${Math.max(0, Math.min(100, rate))}%"></span>`;
  const ring = (done, need) => `<span class="nx-ring${need && done >= need ? ' is-done' : ''}" style="--p:${need ? Math.round(done / need * 100) : 0}" aria-hidden="true"><b>${need ? (done >= need ? '済' : `${done}/${need}`) : '—'}</b></span>`;

  // ===== Supabase から読む（2026-11-26 白石さん「切り替えて」） =====
  // スプレッドシート → Supabase（人員配置_携帯表示 の Apps Script が写す）→ この画面。書き込みはしない。
  // Google Sheets の get_values を呼ぶところはそのままにして、写しがある表は Supabase から返す。
  // Supabase に届かない・合言葉がない・まちがい・表がないときは、今までどおりスプレッドシートから読む。
  // 合言葉はこのパソコンのブラウザにだけ覚える（コードには書かない）
  const SB_URL = 'https://smhyelpqubglqaqvxtcd.supabase.co/rest/v1/rpc/get_sheets';
  const SB_KEY = 'sb_publishable_3uPK9GbdsCVsOnJUjGae1g_c6Pdn510'; // 公開してよい鍵（表は合言葉の窓口からしか読めない）
  const SB_PASS_KEY = 'sbPcPass';
  const sb = { state: 'off', at: '', err: '', cache: new Map(), used: new Set() };
  M.sb = sb;
  const sbPass = () => { try { return localStorage.getItem(SB_PASS_KEY) || ''; } catch (e) { return ''; } };
  // スプレッドシートと範囲 → Supabase の表の名前
  const sbSrcOf = (ssId, range) => {
    const tab = String(range).split('!')[0].replace(/^'|'$/g, '');
    const map = {
      '1m4aMK8BWaUlrR9dxZE9aaJ-PhIapRFrhxlItYNbz8aI': { 台帳: '台帳_白石', 顧客リスト: 'マスタ_顧客', 社員リスト: 'マスタ_社員', 外注先リスト: 'マスタ_外注先' },
      '16xwUVB1qpva7tOufkIihjSBe3NnE9W2h6LeVOEDdcdU': { 台帳: '台帳_中嶋' },
      '1FbMep039hzHj8vzA1LMLpzcDcNfDyMEFduzl4JJpF_A': { 台帳: '台帳_山下' },
      '12s0OZvog_0zWFH39bnVtXJndX3hxnw9Z976mBZna9ek': { 日報データ: '出面_日報データ', 協力明細: '出面_協力明細' },
      '12WyrhssLJBY_-AUuwtM7od-zr13sDC2oqw00i80qwEo': { 車両一覧表: '車両一覧表' },
      '1rHrmt-01H-27vg_NEPWD-3ymdkxusf1lTwSisNYSuYU': { 月集計: '勤怠_月集計' },
    }[ssId];
    if (map && map[tab]) return map[tab];
    if (ssId === '1gj0Tx3qHWLWxjnW52xfhot8CCQeqYQychQJE25IhcKk' && /^\d{4}年\d{1,2}月$/.test(tab)) return `配置_${tab}`;
    if (ssId === '18jXZLj5VZ3e3Ztq66njkEVOh1pYMdpn9E58kkXw1P_M' && /^記録_\d{4}$/.test(tab)) return `アルコール_${tab}`;
    return ''; // LINE の会話ログは、数えながら読むのでスプレッドシートのまま
  };
  // 何行目から読むか（A5:M3000 なら 5）
  const sbStartRow = range => { const m = String(range).match(/!\$?[A-Z]+\$?(\d+)/); return m ? Number(m[1]) : 1; };
  const sbFetch = async srcs => {
    const pass = sbPass();
    if (!pass) { sb.state = 'nopass'; return null; }
    try {
      const res = await fetch(SB_URL, { method: 'POST', headers: { apikey: SB_KEY, Authorization: `Bearer ${SB_KEY}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ pass, srcs }) });
      const j = await res.json();
      if (j && j.bad) { sb.state = 'bad'; return null; }
      if (!j || !j.ok) { sb.state = 'error'; sb.err = `応答 ${res.status}`; return null; }
      sb.state = 'ok';
      return j.sheets || {};
    } catch (e) { sb.state = 'blocked'; sb.err = String(e && e.message || e); return null; }
  };
  // 同じ表を何度も取りに行かないように、30秒は覚えておく。同時に来た頼みはまとめる
  let sbBatch = null;
  const sbGet = src => {
    const hit = sb.cache.get(src);
    if (hit && Date.now() - hit.t < 30000) return Promise.resolve(hit.v);
    if (!sbBatch) {
      const want = new Set();
      sbBatch = { want, p: new Promise(r => setTimeout(r, 30)).then(async () => { const list = [...want]; sbBatch = null; const sheets = await sbFetch(list); list.forEach(s => { if (sheets && sheets[s]) sb.cache.set(s, { t: Date.now(), v: sheets[s] }); }); return sheets; }) };
    }
    sbBatch.want.add(src);
    return sbBatch.p.then(sheets => (sheets && sheets[src]) || null);
  };
  const sbValues = async (args) => {
    const src = sbSrcOf(args.spreadsheetId, args.range);
    if (!src || !sbPass() || sb.state === 'blocked' || sb.state === 'bad') return null;
    const sh = await sbGet(src);
    if (!sh || !Array.isArray(sh.values)) return null;
    sb.used.add(src);
    if (sh.at && sh.at > sb.at) sb.at = sh.at;
    const skip = Math.max(0, sbStartRow(args.range) - (Number(sh.first_row) || 1));
    return { payload: { values: sh.values.slice(skip) } };
  };
  // LINE の会話ログ：写しは「見出し」と「最後の600行」。行の番号は元の表のまま返す（写しより前の行は空）。
  // Google Sheets につながる所（claude.ai）では今までどおり表を読む。つながらない所（GitHub）だけ、この写しを使う
  const SB_LINE_SS = '1tqQbD-rIDDDcFAJn7LTH8Hj-vqDuN98UXesCpRfPPoI';
  const sbLineValues = async args => {
    if (args.spreadsheetId !== SB_LINE_SS || !sbPass() || sb.state === 'blocked' || sb.state === 'bad') return null;
    const r = String(args.range).split('!')[1] || '';
    if (/^A1:[A-Z]+1$/.test(r)) { const h = await sbGet('会話ログ_見出し'); return h && Array.isArray(h.values) ? { payload: { values: h.values.slice(0, 1) } } : null; }
    const sh = await sbGet('会話ログ');
    if (!sh || !Array.isArray(sh.values)) return null;
    sb.used.add('会話ログ');
    if (sh.at && sh.at > sb.at) sb.at = sh.at;
    const first = Number(sh.first_row) || 2, last = first + sh.values.length - 1;
    if (r === 'A:A') return { payload: { values: Array.from({ length: last }, (_, k) => [k + 1 >= first ? String((sh.values[k + 1 - first] || [])[0] || '') : '']) } };
    const m = r.match(/^A(\d+):[A-Z]+(\d+)$/);
    if (!m) return null;
    const out = [];
    for (let i = Number(m[1]), b = Math.min(Number(m[2]), last); i <= b; i++) out.push(i >= first ? (sh.values[i - first] || []) : []);
    return { payload: { values: out } };
  };
  // Google Sheets を呼ぶ窓口の前に立つ。写しがあれば Supabase、なければ今までどおり
  const wrapMcp = m => ({ ...m, callTool: async (server, tool, args, opts) => {
    if (server === 'Google Sheets' && tool === 'get_values' && args && args.spreadsheetId) {
      const v = await sbValues(args).catch(() => null);
      if (v) return v;
      if (!m || !m.callTool) { const lv = await sbLineValues(args).catch(() => null); if (lv) return lv; throw Object.assign(new Error('no sheets'), { code: 'server_not_found' }); }
    }
    return m.callTool(server, tool, args, opts);
  } });
  // この画面が Google Sheets を呼ぶときは、いつもこれを通す（写しがあれば Supabase）
  const sbMcp = () => Promise.resolve(window.claude && typeof window.claude.use === 'function' ? window.claude.use('mcp') : null).catch(() => null).then(m => (m || sbPass()) ? wrapMcp(m) : null);
  sb.mcp = sbMcp;
  // 合言葉を入れる小窓（上の帯の「読み先」から開く）
  sb.openSetting = () => {
    let dlg = $('#nx-sbd-dlg');
    if (!dlg) {
      dlg = document.createElement('dialog');
      dlg.id = 'nx-sbd-dlg'; dlg.className = 'nx-sbd-dlg'; dlg.setAttribute('aria-label', 'データの読み先');
      document.body.append(dlg);
      dlg.addEventListener('click', e => {
        if (e.target === dlg || e.target.closest('[data-close]')) dlg.close();
        if (e.target.closest('[data-sb-save]')) { const v = $('#nx-sbd-pass').value.trim(); try { if (v) localStorage.setItem(SB_PASS_KEY, v); else localStorage.removeItem(SB_PASS_KEY); } catch (er) { /* 覚えられない */ } sb.state = v ? 'off' : 'nopass'; sb.cache.clear(); dlg.close(); location.reload(); }
        if (e.target.closest('[data-sb-clear]')) { try { localStorage.removeItem(SB_PASS_KEY); } catch (er) { /* なし */ } dlg.close(); location.reload(); }
      });
    }
    const st = { ok: `Supabase から読んでいます（写した時刻 ${sb.at || '—'}）`, nopass: '合言葉がまだ入っていません（スプレッドシートから読んでいます）', bad: '合言葉がちがいます（スプレッドシートから読んでいます）', blocked: 'この画面から Supabase に届きませんでした（スプレッドシートから読んでいます）', error: `Supabase が読めませんでした ${sb.err}（スプレッドシートから読んでいます）`, off: 'まだ読んでいません' }[sb.state] || '';
    dlg.innerHTML = `<header><h2>データの読み先</h2><button type="button" data-close aria-label="閉じる">×</button></header>
      <div class="nx-sbd-body"><p class="nx-sbd-st is-${esc(sb.state)}">${esc(st)}</p>
        <p>台帳・出面・人員配置・アルコール・車両は、Supabase の写しから読みます（スプレッドシートが元・約1〜2分おくれ）。LINE の会話はスプレッドシートから読みます。</p>
        <label for="nx-sbd-pass">PC 用の合言葉</label><input id="nx-sbd-pass" type="password" autocomplete="off" placeholder="${sbPass() ? '入っています（変えるときだけ入れる）' : '合言葉を入れる'}">
        <p class="nx-sbd-hint">合言葉はこのパソコンのブラウザにだけ覚えます。見方：Supabase の SQL Editor で <code>select v from private.settings where k = 'pc_passcode';</code></p>
        <div class="nx-sbd-acts"><button type="button" class="nx-sbd-save" data-sb-save>覚えて読み直す</button>${sbPass() ? '<button type="button" class="nx-sbd-clear" data-sb-clear>合言葉を消す（スプレッドシートに戻す）</button>' : ''}</div></div>`;
    dlg.showModal();
  };

  // ===== G 画面がつながって開く（ビュー・トランジション）。使えないブラウザでは今までどおり =====
  let navPending = false, lastCode = '';
  window.addEventListener('hashchange', () => { navPending = true; }, true);
  document.addEventListener('click', e => {
    const a = e.target.closest('a.h-site, a.nx-me-open');
    document.querySelectorAll('[data-vt]').forEach(el => { el.style.viewTransitionName = ''; delete el.dataset.vt; });
    if (a) { a.style.viewTransitionName = 'nx-cover'; a.dataset.vt = '1'; }
  }, true);
  Object.keys(views).forEach(k => {
    const orig = views[k];
    views[k] = function (...args) {
      const nav = navPending || !booted;
      const run = () => {
        orig.apply(views, args);
        try { after(k, args); if (nav) enter(); } catch (e) { console.error(e); }
      };
      if (navPending && canVT()) { navPending = false; document.startViewTransition(run); } else { navPending = false; run(); }
    };
  });
  // 画面を作ったあとに足すもの
  function after(k, args) {
    document.body.dataset.view = k;
    if (k === 'home') { enhanceHome(); if (lastCode) { const a = $(`a.h-site[href="#/projects/${CSS.escape(lastCode)}"]`); if (a) { a.style.viewTransitionName = 'nx-cover'; a.dataset.vt = '1'; setTimeout(() => { a.style.viewTransitionName = ''; }, 600); } } lastCode = ''; }
    if (k === 'project') enhanceRoom(args[0]);
    if (k === 'checks') enhanceChecks();
    if (k === 'billing') enhanceBilling();
    if (k === 'projects' || k === 'demen' || k === 'kako') addTiles(k);
    if (k === 'kako' || k === 'kakoRoom') dressKako();
    if (k === 'kako' && main.classList.contains('kako-full')) kakoChat();
    if (k === 'projects') addRegister();
    decorateViewTabs();
    // 車両：#/m/vehicles は m → masterSheet の順に呼ばれる。内側の masterSheet で入れかえる
    if (k === 'masterSheet' && args[0] === 'vehicles' && (args[1] || {}).old == null && !main.querySelector('.nx-veh')) vehiclesView(args[1]);
    markTabs();
  }
  // ===== 加工：写真が主役。写真がない依頼は、うすい仮の絵ではなく、依頼の言葉と寸法を図面ふうの札で見せる =====
  if (!store.get('kakoMode')) store.set('kakoMode', 'board'); // 最初はカードの並びで開く（表に切り替えると、それを覚える）
  function bluePanel(k) {
    const text = (k.memo || (k.lines || []).map(l => l.note).filter(Boolean).join('、') || '').normalize('NFKC');
    const L = /L\s*=?\s*(\d{3,5})/i.exec(text)?.[1], n = /(\d+)\s*本/.exec(text)?.[1];
    return `<div class="nx-blue"><svg viewBox="0 0 320 110" aria-hidden="true">
      <path d="M34 52 262 28l26 12L60 64z" class="nx-blue-sheet"/><path d="M34 52v7l26 12v-7z M60 64v7l228-24v-7z" class="nx-blue-edge"/>
      ${L ? `<path d="M34 88h254M34 82v12M288 82v12" class="nx-blue-dim"/><text x="161" y="104" text-anchor="middle" class="nx-blue-num">${Number(L).toLocaleString('ja-JP')} mm</text>` : ''}
      ${n ? `<text x="300" y="24" text-anchor="end" class="nx-blue-qty">× ${esc(n)}本</text>` : ''}</svg>
      ${text ? '' : '<p>依頼の内容はまだ入っていません</p>'}<small>写真なし・仮の絵${L || n ? '（寸法と本数は依頼の文から）' : ''}</small></div>`;
  }
  function dressKako() {
    const dress = () => {
      main.querySelectorAll('.kb-card img.kb-photo[src^="data:image/svg"]').forEach(img => {
        const id = decodeURIComponent((img.closest('a')?.getAttribute('href') || '').split('/').pop()), k = (M.kako || []).find(x => x.id === id);
        if (k) img.outerHTML = bluePanel(k);
      });
      const empty = main.querySelector('.kr-photo > p');
      if (empty) { const id = decodeURIComponent(location.hash.split('?')[0].split('/').pop()), k = (M.kako || []).find(x => x.id === id); if (k) empty.outerHTML = bluePanel(k); }
    };
    dress();
    const area = main.querySelector('#area');
    if (area && !area.dataset.nxKako) { area.dataset.nxKako = '1'; new MutationObserver(dress).observe(area, { childList: true }); }
  }
  // どの部屋も「見出し → 数字の札 → 表」の同じ形にする。札がなかった部屋（工事・出面・加工）に足す
  function addTiles(k) {
    const area = main.querySelector('#area');
    if (!area || main.querySelector('.nx-kpi')) return;
    const t = todayISO();
    let tiles = [];
    if (k === 'projects') {
      const ps = M.projects.filter(p => c.inCompany(p.company)), n = s => ps.filter(p => p.status === s).length;
      tiles = [['工事中', `${n('工事中')}件`], ['これから（契約確定・準備中）', `${n('契約確定') + n('準備中')}件`], ['見積中', `${n('見積中')}件`], ['工期を過ぎた工事中', `${ps.filter(p => p.status === '工事中' && p.end && p.end < t).length}件`], ['契約金額の合計（入っている分）', man(ps.filter(p => p.status !== '失注').reduce((a, p) => a + (p.contract || 0), 0))]];
    } else if (k === 'demen') {
      // 下の表と同じ絞り込み（請求月・テスト）で数える。協力の人工は、グループの応援と外の協力会社に分ける（2026-12-17 白石さん）
      const month = main.querySelector('#month')?.value || '', withTest = !!main.querySelector('#test')?.checked;
      const rs = (M.reports || []).filter(r => (withTest || !r.isTest) && c.inCompany(r.company) && (!month || r.month === month)), last = rs.map(r => r.date).filter(Boolean).sort().pop();
      const help = rs.reduce((a, r) => a + (r.groupNinku || 0), 0), outside = rs.reduce((a, r) => a + r.partner, 0) - help;
      tiles = [['報告', `${rs.length}件`], ['自社の人工', num(rs.reduce((a, r) => a + r.own, 0))], ['グループの応援', num(help)], ['協力会社の人工', num(outside)], ['報告のあった現場', `${new Set(rs.map(r => r.site)).size}現場`], ['いちばん新しい報告', last ? md(last) : '—']];
    } else {
      const ks = (M.kako || []).filter(x => c.inCompany(x.company)), n = (...s) => ks.filter(x => s.includes(x.status)).length;
      tiles = [['加工', `${ks.length}件`], ['未着手', `${n('未着手')}件`], ['加工中・外注中', `${n('加工中', '外注中')}件`], ['納品済', `${n('納品済')}件`], ['請求（税抜）の合計', yen(ks.reduce((a, x) => a + (x.amount || 0), 0))]];
    }
    const el = document.createElement('div');
    el.className = 'kb-sum nx-kpi';
    el.innerHTML = tiles.map(([l, v]) => `<div><span>${esc(l)}</span><b>${esc(v)}</b></div>`).join('');
    area.before(el);
    // 工事の「全部・白石・中嶋・山下」のタブを押したら、数字も作り直す（2026-11-26 白石さん「タブで切り替わってない」）
    const saved = main.querySelector('#saved');
    if (k === 'projects' && saved && !saved.dataset.nxTiles) {
      saved.dataset.nxTiles = '1';
      saved.addEventListener('click', () => setTimeout(() => { main.querySelector('.nx-kpi')?.remove(); addTiles('projects'); }, 0));
    }
    // 出面：請求月・テストを変えたら、札の数字も作り直す
    if (k === 'demen') ['month', 'test'].forEach(id => {
      const f = main.querySelector(`#${id}`);
      if (f && !f.dataset.nxTiles) { f.dataset.nxTiles = '1'; f.addEventListener('change', () => { main.querySelector('.nx-kpi')?.remove(); addTiles('demen'); }); }
    });
  }

  // ===== A 時間を動かせる地図 =====
  let playTimer = 0;
  function enhanceHome() {
    clearInterval(playTimer); playTimer = 0;
    const api = M.homeApi, hero = $('.h-hero');
    if (!api || !hero) return;
    // ホームの形（2026-11-26 白石さん）：左に地図とその下の「今日の現場」、右に3社の工事中。その下に「今日やること」だけ。
    // ほかの段（人数・工事の流れ・さいきんの動き）は出さない。せまい画面では CSS で縦並び
    const firstSec = hero.nextElementSibling;
    if (firstSec && firstSec.classList.contains('h-sec') && !hero.closest('.nx-split')) {
      const split = document.createElement('div'), col = document.createElement('div'), side = document.createElement('section');
      split.className = 'nx-split'; col.className = 'nx-map-col';
      side.className = 'nx-koji'; side.id = 'nx-koji'; side.setAttribute('aria-label', '工事中の現場（会社別）');
      firstSec.classList.add('nx-today');
      hero.before(split);
      col.append(hero, firstSec);
      split.append(col, side);
      $('.h-two')?.remove(); // 今日やること・人数・工事の流れは出さない（2026-11-26 白石さん）
    }
    drawKoji(api.iToday);
    // 今日の現場カードに、その現場の一番新しい LINE を添える。見出しの右に、LINE を読んだ時刻
    const todayHead = $('.nx-today .h-sec-head');
    if (todayHead && !$('#nx-line-state')) todayHead.insertAdjacentHTML('beforeend', '<span class="nx-line-state" id="nx-line-state" aria-live="polite"></span>');
    lineFeed.dayIsToday = true;
    lineFeed.onUpdate = () => {
      // 今日の現場の正方形の大きさは、現場の数で決める（少ないときは大きめ、多いときは小さくして横に並べる）
      const today = $('.nx-today');
      if (today) today.style.setProperty('--n', String(Math.max(1, today.querySelectorAll('.h-sites > .h-site').length)));
      const st = $('#nx-line-state');
      if (!st) return;
      const f = lineFeed, n = f.state === 'ok' ? f.match(api.pinData).length : 0;
      const at = f.at ? new Date(f.at) : null;
      const pl = M.planLive || {}, pat = pl.at ? new Date(pl.at) : null;
      const planTxt = pl.state === 'ok' ? `<span class="nx-plan-state">配置は本番の表（${pat.getHours()}:${pad(pat.getMinutes())}）</span>`
        : pl.state === 'error' || pl.state === 'none' ? '<span class="nx-plan-state is-old">配置は 11/7 の写し</span>' : '';
      st.innerHTML = planTxt + (f.state === 'ok' ? `<i></i>LINE 今日の会話 ${n}件<small>${at ? `${at.getHours()}:${pad(at.getMinutes())} に読みました` : ''}</small><button type="button" data-line-reload>読み直す</button>`
        : f.state === 'consent' ? '<i class="is-off"></i>LINE の会話を読む許可がまだありません<button type="button" data-line-reload>許可して読む</button>'
        : f.state === 'connector' ? '<i class="is-off"></i>LINE の会話：Google Sheets のコネクタをつなぐと出ます'
        : f.state === 'error' || f.state === 'shape' ? '<i class="is-off"></i>LINE の会話を読めませんでした<button type="button" data-line-reload>読み直す</button>'
        : f.state === 'none' ? '' : '<i class="is-wait"></i>LINE の会話を読んでいます…');
      const latest = f.state === 'ok' && lineFeed.dayIsToday ? f.latestBySite(api.pinData) : new Map();
      document.querySelectorAll('.nx-today a.h-site').forEach(a => {
        const name = a.querySelector('.h-site-body strong')?.textContent || '', m = latest.get(name);
        a.querySelector('.h-site-line')?.remove();
        if (!m) return;
        const body = m.text.replace(/\s*\n\s*/g, ' ').trim();
        a.querySelector('.h-site-body').insertAdjacentHTML('afterbegin', `<span class="h-site-line"><b>LINE ${esc(m.time)}</b>${esc(body.length > 40 ? `${body.slice(0, 40)}…` : body)}</span>`);
      });
    };
    todayHead?.addEventListener('click', e => { if (e.target.closest('[data-line-reload]')) lineFeed.reload(); });
    lineFeed.listeners.clear(); lineFeed.listeners.add(() => lineFeed.onUpdate?.());
    lineFeed.start(); lineFeed.onUpdate();
    // 現場に結びつかない会話は、地図の右上に別の吹き出し（グループ名つき）で出す。ピンの吹き出しとは別に、少しずらして回す
    clearInterval(lineFeed.otherTimer);
    const popOther = () => {
      const heroEl = $('.h-hero');
      if (!heroEl) { clearInterval(lineFeed.otherTimer); return; }
      if (document.hidden || lineFeed.state !== 'ok' || heroEl.querySelector('.nx-line-toast')) return;
      const m = lineFeed.nextOther(api.pinData);
      if (!m) return;
      const body = m.text.replace(/\s*\n\s*/g, ' ').trim();
      const el = document.createElement('div');
      el.className = 'nx-line-toast';
      el.setAttribute('role', 'status');
      el.innerHTML = `<small><i></i>LINE<span>${esc(m.group)}</span><em>${esc(m.time)}　${esc(m.who)}</em></small><p>${esc(body.length > 70 ? `${body.slice(0, 70)}…` : body)}</p>${m.photos ? `<span class="h-pin-talk-ph">写真 ${m.photos}枚</span>` : ''}`;
      heroEl.append(el);
      setTimeout(() => { el.classList.add('is-out'); setTimeout(() => el.remove(), 260); }, 7000);
    };
    setTimeout(popOther, 5500);
    lineFeed.otherTimer = setInterval(popOther, 12000);
    if (api.iToday < 0) return;
    const days = api.planDays.slice(api.iToday, api.iToday + 14);
    const counts = days.map((_, k) => api.sitesOn(api.iToday + k).reduce((t, s) => t + s.n, 0)), max = Math.max(1, ...counts);
    const bar = document.createElement('div');
    bar.className = 'nx-time';
    bar.innerHTML = `<button type="button" class="nx-play" id="nx-play" aria-pressed="false" hidden><svg width="14" height="14" viewBox="0 0 24 24" aria-hidden="true"><path class="i-play" d="M7 4.500v15l12-7.500z" fill="currentcolor"/><path class="i-stop" d="M6.500 5h4v14h-4zM13.500 5h4v14h-4z" fill="currentcolor"/></svg><span>再生</span></button>
      <div class="nx-days" id="nx-days" role="group" aria-label="日付を選ぶ。地図と現場がその日に変わります">${days.map(([date, wd], k) => `<button type="button" data-k="${k}" class="${wd === '日' ? 'is-sun' : ''}" aria-label="${md(date)}（${wd}） ${counts[k]}人"><i style="height:${Math.round(counts[k] / max * 100)}%"></i><b>${k === 0 ? '今日' : Number(date.slice(8))}</b><small>${esc(wd)}</small></button>`).join('')}</div>
      <p class="nx-time-note" id="nx-time-note" aria-live="polite"></p>`;
    hero.after(bar);
    hero.classList.add('has-time');
    const lead = $('.h-lead'), leadToday = lead?.textContent || '', h2 = $('.h-sec .h-sec-head h2'), sitesBox = $('.h-sites') || $('.h-sec .empty');
    const pins = [...document.querySelectorAll('#h-plane .h-pin[data-pin]')];
    let cur = 0;
    const select = k => {
      cur = k;
      const i = api.iToday + k, [date, wd] = days[k], sites = api.sitesOn(i), people = sites.reduce((t, s) => t + s.n, 0);
      bar.querySelectorAll('[data-k]').forEach(b => { const on = Number(b.dataset.k) === k; b.classList.toggle('is-on', on); if (on) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current'); });
      // 大きな日付と一行
      const mon = $('.h-mon'), day = $('.h-day'), wdEl = $('.h-wd');
      if (mon) { mon.textContent = Number(date.slice(5, 7)); day.textContent = Number(date.slice(8)); wdEl.textContent = `${wd}曜日${k ? '（予定）' : ''}`; }
      if (lead) lead.textContent = k === 0 ? leadToday : sites.length ? `この日は ${sites.length} 現場に ${people} 人の予定です` : 'この日の配置は入っていません';
      // ピン：その日の現場を大きく、ほかは小さく
      api.closeCard();
      const used = new Set();
      pins.forEach(el => {
        const x = api.pinData[Number(el.dataset.pin)], s = sites.find(z => z.site === x.site || (x.project && z.project === x.project));
        const head = el.querySelector('.h-pin-head'), n = s ? s.n : 0;
        if (s) used.add(s);
        x.today = !!n; x.n = n; x.people = s ? s.named : [];
        if (n) {
          el.classList.add('is-today');
          head.innerHTML = `<b>${esc(x.site)}</b><em>${n}<small>人</small></em>`;
          el.querySelector('.h-pin-name')?.remove();
          if (el.dataset.nxN !== String(n)) el.style.setProperty('--h', `${Math.round(30 + Math.min(n, 20) * 2.4)}px`);
        } else if (el.classList.contains('is-today')) {
          el.classList.remove('is-today');
          head.innerHTML = '';
          el.style.setProperty('--h', '16px');
          if (!el.querySelector('.h-pin-name')) { const nm = document.createElement('span'); nm.className = 'h-pin-name'; nm.textContent = x.site; el.append(nm); }
        }
        el.dataset.nxN = String(n);
        el.setAttribute('aria-label', `${x.site}${n ? ` ${n}人` : ''}`);
      });
      const off = sites.filter(s => !used.has(s));
      $('#nx-time-note').textContent = off.length ? `地図に出ていない現場：${off.map(s => `${s.site} ${s.n}人`).join('、')}` : '';
      // 現場カード
      if (h2) h2.textContent = k === 0 ? '今日の現場' : `${md(date)}（${wd}）の現場`;
      if (sitesBox) {
        if (sites.length) { sitesBox.className = 'h-sites'; sitesBox.innerHTML = sites.map(s => api.siteCard(s)).join(''); }
        else { sitesBox.className = 'empty'; sitesBox.textContent = 'この日の配置はありません'; }
      }
      drawKoji(i, k === 0 ? '今日' : md(date));
      lineFeed.dayIsToday = k === 0; lineFeed.onUpdate?.();
    };
    const playBtn = $('#nx-play');
    const stop = () => { clearInterval(playTimer); playTimer = 0; playBtn.setAttribute('aria-pressed', 'false'); playBtn.querySelector('span').textContent = '再生'; };
    playBtn.addEventListener('click', () => {
      if (playTimer) return stop();
      playBtn.setAttribute('aria-pressed', 'true'); playBtn.querySelector('span').textContent = '止める';
      if (cur >= days.length - 1) select(0);
      playTimer = setInterval(() => { if (!bar.isConnected) return stop(); if (cur >= days.length - 1) return stop(); select(cur + 1); }, 1300);
    });
    // 押す・なぞる、どちらでも日付が変わる
    const daysEl = $('#nx-days');
    let dragging = false;
    const pick = e => { const b = document.elementFromPoint(e.clientX, e.clientY)?.closest?.('#nx-days [data-k]'); if (b && Number(b.dataset.k) !== cur) { stop(); select(Number(b.dataset.k)); } };
    daysEl.addEventListener('pointerdown', e => { dragging = true; pick(e); });
    daysEl.addEventListener('pointermove', e => { if (dragging) pick(e); });
    window.addEventListener('pointerup', () => { dragging = false; });
    daysEl.addEventListener('click', e => { const b = e.target.closest('[data-k]'); if (b) { stop(); select(Number(b.dataset.k)); } });
    daysEl.addEventListener('keydown', e => { if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return; e.preventDefault(); const k = Math.max(0, Math.min(days.length - 1, cur + (e.key === 'ArrowRight' ? 1 : -1))); stop(); select(k); daysEl.querySelector(`[data-k="${k}"]`).focus(); });
    bar.querySelector('[data-k="0"]').classList.add('is-on');
  }

  // ===== LINE の会話を地図のピンにつなぐ（2026-11-26 白石さん） =====
  // 受信箱スプレッドシートの「会話ログ」（受信箱GASが LINE グループの発言を1行ずつ残している）を読むだけ。書き込みはしない。
  // 本文に出てくる現場名を、地図のピンの現場名と文字の重なりで照らし合わせる
  const LINE_SS = '1tqQbD-rIDDDcFAJn7LTH8Hj-vqDuN98UXesCpRfPPoI', LINE_SHEET = '会話ログ';
  const LINE_SKIP_GROUP = /工事台帳/; // 仕組みからの自動投稿のグループは出さない
  const lineFeed = { msgs: [], state: 'idle', at: 0, shown: new Set(), cursor: 0, listeners: new Set() };
  M.lineFeed = lineFeed;
  const bigrams = t => { const s = String(t || '').normalize('NFKC').replace(/[\s　、。・()（）【】「」\-－]/g, '').toLowerCase(); const out = new Set(); for (let i = 0; i < s.length - 1; i++) out.add(s.slice(i, i + 2)); return out; };
  // 本文と現場名の近さ。現場名の2文字の組のうち、本文に出てくる割合（2組以上、4割以上で同じ現場とみなす）
  const siteScore = (textGrams, site) => { const g = bigrams(site); if (g.size < 2) return 0; let hit = 0; g.forEach(x => { if (textGrams.has(x)) hit++; }); return hit >= 2 ? hit / g.size : 0; };
  const lineNotify = () => lineFeed.listeners.forEach(f => { try { f(lineFeed); } catch (e) { console.error(e); } });
  let lineMcp = null, lineBusy = false, lineTimer = 0;
  const parseLineRows = (head, rows) => {
    const col = n => head.indexOf(n);
    const iAt = col('受信日時'), iGroup = col('グループ名'), iId = col('メッセージID'), iWho = col('送信者名'), iKind = col('種類'), iText = col('本文');
    if ([iAt, iGroup, iWho, iKind, iText].some(i => i < 0)) return null;
    const t = todayISO().replace(/-/g, '/');
    const list = rows.filter(r => String(r[iAt] || '').startsWith(t) && !LINE_SKIP_GROUP.test(r[iGroup] || ''))
      .map(r => ({ at: String(r[iAt]), time: String(r[iAt]).slice(11, 16), group: String(r[iGroup] || ''), id: String(r[iId] || r[iAt] + r[iWho]), who: String(r[iWho] || ''), kind: String(r[iKind] || ''), text: String(r[iText] || '') }))
      .sort((a, b) => a.at.localeCompare(b.at));
    // 写真は、同じ人が同じグループで前後3分に送った文と1つにまとめる
    const texts = list.filter(m => m.kind === 'text' && m.text.trim());
    list.filter(m => m.kind === 'image').forEach(p => {
      const near = texts.filter(m => m.who === p.who && m.group === p.group && Math.abs(Date.parse(m.at.replace(/\//g, '-').replace(' ', 'T')) - Date.parse(p.at.replace(/\//g, '-').replace(' ', 'T'))) <= 180000);
      if (near.length) near[near.length - 1].photos = (near[near.length - 1].photos || 0) + 1;
    });
    return texts;
  };
  const loadLine = async fresh => {
    if (!lineMcp || lineBusy) return;
    lineBusy = true;
    const opt = { cache: fresh ? { refresh: true, staleTime: 50000, gcTime: 600000 } : { staleTime: 50000, gcTime: 600000 } };
    try {
      const colA = await lineMcp.callTool('Google Sheets', 'get_values', { spreadsheetId: LINE_SS, range: `${LINE_SHEET}!A:A` }, opt);
      const n = ((colA && colA.payload && colA.payload.values) || []).length;
      const [headRes, bodyRes] = await Promise.all([
        lineMcp.callTool('Google Sheets', 'get_values', { spreadsheetId: LINE_SS, range: `${LINE_SHEET}!A1:L1` }, { cache: { staleTime: 3600000, gcTime: 3600000 } }),
        lineMcp.callTool('Google Sheets', 'get_values', { spreadsheetId: LINE_SS, range: `${LINE_SHEET}!A${Math.max(2, n - 500)}:L${Math.max(2, n)}` }, opt),
      ]);
      const head = ((headRes && headRes.payload && headRes.payload.values) || [[]])[0].map(String);
      const msgs = parseLineRows(head, (bodyRes && bodyRes.payload && bodyRes.payload.values) || []);
      if (!msgs) { lineFeed.state = 'shape'; }
      else {
        // リアルタイムに流す（2026-11-26 白石さん）：開いたときより10分以上前の会話は出さない。そのあと届いたものを1回ずつ出す
        if (!lineFeed.baseline) lineFeed.baseline = new Set(msgs.filter(m => Date.now() - Date.parse(m.at.replace(/\//g, '-').replace(' ', 'T')) > 600000).map(m => m.id));
        msgs.forEach(m => { m.isNew = !lineFeed.baseline.has(m.id); });
        lineFeed.msgs = msgs; lineFeed.state = 'ok'; lineFeed.at = Date.now();
      }
    } catch (e) {
      const code = e && e.code;
      lineFeed.state = ['not_in_manifest', 'approval_required', 'consent_required'].includes(code) ? 'consent'
        : ['server_not_connected', 'selection_required', 'server_not_found', 'needs_reauth'].includes(code) ? 'connector' : 'error';
    } finally { lineBusy = false; lineNotify(); }
  };
  lineFeed.reload = () => loadLine(true);
  // LINE の名前 → 配置表の名前。しろの写真振り分け（shiro/workspace/docs/genba-hantei-rules.json「送信者と配置の氏名」）と同じ表。
  // ここにない人は、名前が同じか、名字だけが1人に決まるときに合わせる
  const SENDER_TO_PLAN = {};
  const OFFICE = new Set(['白石周朔', '田中奈々絵', '平川賢次郎', '白石英昭i', 'Erika']); // 事務の人は現場にいない
  const normKey = x => String(x || '').normalize('NFKC').replace(/\s/g, '');
  const personSiteToday = who => {
    if (!who || OFFICE.has(who)) return '';
    const rows = M.plan.rows || [], iT = (M.plan.days || []).findIndex(d => d[0] === todayISO());
    if (iT < 0) return '';
    const want = normKey(SENDER_TO_PLAN[who] || who);
    let row = rows.find(r => normKey(r[1]) === want);
    if (!row) { const fam = rows.filter(r => r[1] && normKey(String(r[1]).split(/\s+/)[0]) === want); if (fam.length === 1) row = fam[0]; }
    const site = row ? row[2][iT] : '';
    return site && site !== '加工' ? site : '';
  };
  // ピンに出す次の1件。新しく届いたものを先に、なければ今日の会話を古い順に回す
  // 会話ごとに、どのピン（現場）の話かを決める。決まらないものは pin = null
  lineFeed.match = pinData => {
    if (lineFeed.pinRef !== pinData) { lineFeed.pinRef = pinData; lineFeed.msgs.forEach(m => { delete m.pin; }); }
    const sites = pinData.map((x, i) => ({ i, x })).filter(o => o.x.today || o.x.active);
    return lineFeed.msgs.map(m => {
      if (m.pin === undefined) {
        const g = bigrams(m.text);
        let best = null, bestScore = 0;
        sites.forEach(o => { const sc = Math.max(siteScore(g, o.x.site), o.x.project?.name ? siteScore(g, o.x.project.name) * 0.9 : 0); if (sc > bestScore) { bestScore = sc; best = o; } });
        m.pin = bestScore >= 0.4 ? best.i : null;
        m.via = m.pin != null ? 'text' : '';
        // 本文で現場が決まらないときは、送った人が今日の配置で出ている現場にする（事務の人は除く。2026-11-26 白石さん）
        if (m.pin == null) {
          const site = personSiteToday(m.who);
          const hit = site && sites.find(o => normKey(o.x.site) === normKey(site));
          if (hit) { m.pin = hit.i; m.via = 'person'; }
        }
        m.site = m.pin != null ? pinData[m.pin].site : '';
      }
      return m;
    }).filter(m => m.pin != null);
  };
  // 現場ごとの一番新しい会話（今日の現場カードに出す）
  lineFeed.latestBySite = pinData => { const out = new Map(); lineFeed.match(pinData).forEach(m => out.set(m.site, m)); return out; };
  // 届いて10分を過ぎた会話は吹き出しに出さない（タブが裏にあった間の会話が、あとで朝の分から出てくるのを止める。2026-12-17 白石さん「この時間に朝の通知流してどうするん」）
  const lineFresh = m => Date.now() - Date.parse(m.at.replace(/\//g, '-').replace(' ', 'T')) <= 600000;
  lineFeed.nextFor = pinData => {
    const withPin = lineFeed.match(pinData).filter(m => { const x = pinData[m.pin]; return x.spot && !x.spot.out; });
    if (!withPin.length) return null;
    const m = withPin.find(x => x.isNew && lineFresh(x) && !lineFeed.shown.has(x.id));
    if (!m) return null;
    lineFeed.shown.add(m.id);
    return m;
  };
  // 現場に結びつかない会話（事務の連絡など）。地図の右上に、別の吹き出しで出す
  lineFeed.nextOther = pinData => {
    lineFeed.match(pinData);
    const others = lineFeed.msgs.filter(m => m.pin == null);
    if (!others.length) return null;
    const m = others.find(x => x.isNew && lineFresh(x) && !lineFeed.shown.has(x.id));
    if (!m) return null;
    lineFeed.shown.add(m.id);
    return m;
  };
  lineFeed.matchedCount = () => lineFeed.msgs.filter(m => m.pin != null).length;
  const startLine = () => {
    if (lineTimer) return;
    Promise.resolve(sbMcp())
      .then(m => { lineMcp = m; if (!m) { lineFeed.state = 'none'; lineNotify(); return; } loadLine(false); lineTimer = setInterval(() => { if (!document.hidden) loadLine(true); }, 30000); })
      .catch(() => { lineFeed.state = 'none'; lineNotify(); });
  };
  lineFeed.start = startLine;

  // ===== 車両（2026-11-26 白石さん「車両もちょっとどうにかして」） =====
  // 車両管理スプレッドシートの「車両一覧表」（2行目が見出し）を読むだけ。車検・自賠責・任意保険の期限を色で出す。最後に乗った人はアルコールの記録から
  const VEH_SS = '12WyrhssLJBY_-AUuwtM7od-zr13sDC2oqw00i80qwEo';
  const VEH_CO = [['1', '白石', /白石/], ['3', '中嶋', /中嶋/], ['5', '山下', /山下/]];
  const vehCo = owner => (VEH_CO.find(([, , re]) => re.test(owner)) || ['p'])[0];
  function vehiclesView(query = {}) {
    let coTab = store.get('vehCo') || '';
    page('車両', '', `<div class="nx-veh">
      <div class="nx-veh-top"><div class="nx-veh-tabs" role="group" aria-label="会社">${[['', '全部'], ['1', '白石'], ['3', '中嶋'], ['5', '山下'], ['p', '協力']].map(([k, l]) => `<button type="button" data-vco="${k}">${l}</button>`).join('')}</div>
        <small class="nx-veh-src" id="nx-veh-src">車両管理を読んでいます…</small><a class="nx-veh-old" href="#/m/vehicles?old=1">模型のギャラリー</a></div>
      <div class="nx-veh-alert" id="nx-veh-alert"></div>
      <div class="nx-veh-cal" id="nx-veh-cal"></div>
      <div class="nx-veh-grid" id="nx-veh-grid"></div>
      <dialog class="nx-veh-dlg" id="nx-veh-dlg" aria-label="車両の詳細"></dialog></div>`);
    main.classList.add('nx-veh-page');
    let cars = (M.vehicles || []).filter(v => v.kind !== 'ダミー').map(v => ({ name: v.name, owner: v.owner, co: vehCo(v.owner) }));
    let loaded = false;
    const t0 = new Date(`${todayISO()}T00:00:00`);
    const ymd = v => { const m = String(v || '').match(/^(\d{4})\/(\d{1,2})\/(\d{1,2})/); return m ? `${m[1]}-${pad(m[2])}-${pad(m[3])}` : ''; };
    const left = iso => iso ? Math.round((new Date(`${iso}T00:00:00`) - t0) / 86400000) : null;
    const tone = n => n == null ? 'none' : n < 0 ? 'over' : n <= 30 ? 'soon' : 'ok';
    const say = n => n == null ? '未入力' : n < 0 ? `${-n}日 切れ` : n === 0 ? '今日まで' : `あと${n}日`;
    const digits = s => (String(s || '').normalize('NFKC').match(/(\d{2,4})\s*$/) || [])[1] || '';
    // 最後に乗った人：アルコールの記録の「車両」に、ナンバーの数字か車両名が入っているもの
    const lastDriver = car => {
      const no = digits(car.plate), recs = (window.ALCOHOL || []).filter(r => { const v = String(r[3] || '').normalize('NFKC'); return (no && v.includes(no)) || v.includes(String(car.name).normalize('NFKC')); });
      const r = recs.sort((a, b) => String(b[0]).localeCompare(String(a[0])))[0];
      return r ? { who: r[2], at: String(r[0]) } : null;
    };
    const checks = car => [['車検', car.shaken], ['自賠責', car.jibai], ['任意保険', car.nini]].map(([l, iso]) => ({ l, iso, n: left(iso) }));
    // 保険会社の名前を短く（あいおいニッセイ同和損害保険株式会社 → あいおいニッセイ）
    const shortIns = s => String(s || '').replace(/[（(]株[）)]|株式会社|保険会社|損害保険|火災保険|同和/g, '').replace(/会社$/, '').trim();
    const photoOf = car => { const ph = window.VEHICLE_PHOTOS || {}; const k = Object.keys(ph).find(x => String(car.name).normalize('NFKC').includes(String(x).normalize('NFKC')) || String(x).normalize('NFKC').includes(String(car.name).normalize('NFKC'))); return k ? ph[k] : ''; };
    const draw = () => {
      main.querySelectorAll('[data-vco]').forEach(b => b.classList.toggle('is-on', b.dataset.vco === coTab));
      const list = cars.filter(car => !coTab || car.co === coTab);
      // 期限の数え方は自社の車だけ（協力会社の車は下にまとめる）。「協力」を選んだときだけ協力会社の車で数える（2026-12-23 作り直し）
      const own = list.filter(car => car.co !== 'p'), mine = coTab === 'p' ? list : own;
      const all = mine.flatMap(car => checks(car).filter(x => x.n != null && x.n <= 30).map(x => ({ car, ...x }))).sort((a, b) => a.n - b.n);
      const over = all.filter(x => x.n < 0), soon = all.filter(x => x.n >= 0);
      $('#nx-veh-alert').innerHTML = loaded ? (all.length ? `<b class="is-over">期限切れ ${over.length}件</b><b class="is-soon">30日以内 ${soon.length}件</b>` : '<b class="is-ok">期限が近いものはありません</b>') : '';
      // 期限の暦：切れているもの＋今月から12か月。押すとその車の詳細
      const cal = $('#nx-veh-cal');
      if (cal) {
        if (!loaded) cal.innerHTML = '';
        else {
          const items = mine.flatMap(car => checks(car).filter(x => x.n != null).map(x => ({ car, ...x })));
          const chip = x => `<button type="button" data-vcar="${esc(x.car.name)}" class="t-${tone(x.n)}" title="${esc(x.car.name)}：${esc(x.l)} ${esc(x.iso.replace(/-/g, '/'))}（${esc(say(x.n))}）">${esc(x.l === '任意保険' ? '任意' : x.l)} ${esc(digits(x.car.plate) || x.car.name)}</button>`;
          const cell = (head, xs, cls) => `<div class="${cls || ''}${xs.length ? '' : ' is-empty'}"><h3>${head}</h3>${xs.map(chip).join('')}${xs.length > 4 ? `<em data-vmore role="button" tabindex="0">ほか ${xs.length - 4}件</em>` : ''}</div>`;
          const months = Array.from({ length: 12 }, (_, i) => { const d = new Date(t0.getFullYear(), t0.getMonth() + i, 1); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`; });
          const overX = items.filter(x => x.n < 0).sort((a, b) => a.n - b.n);
          cal.innerHTML = (overX.length ? cell('切れ', overX, 'is-over') : '') + months.map((k, i) => cell(`${Number(k.slice(5))}月${i === 0 || k.endsWith('-01') ? `<small>${k.slice(0, 4)}</small>` : ''}`, items.filter(x => x.n >= 0 && x.iso.slice(0, 7) === k).sort((a, b) => a.n - b.n), i === 0 ? 'is-now' : '')).join('');
        }
      }
      // 車の形ごとにまとめる（白石さんの見本：「ダンプ・トラック 12台」のように）。絵は模型を斜め前から描いたもの
      // ユニックは分けない（2026-11-26 白石さん）。トラック／軽／バン・乗用車の3つにまとめる
      const F = window.Figures3D, TYPE = { truck: 'トラック', kei: '軽トラ・軽バン', van: 'バン・乗用車' };
      const ORDER = ['truck', 'kei', 'van'];
      const typeOfCar = car => { const tp = F && F.typeOf ? F.typeOf(car.name) : 'flat'; return ['unic', 'flat', 'wcab'].includes(tp) ? 'truck' : ['kei', 'keivan'].includes(tp) ? 'kei' : 'van'; };
      const BADGE = { 1: '白', 3: '中', 5: '山', p: '協' };
      const plateMain = car => { const m = String(car.plate || '').normalize('NFKC').replace(/\s+/g, ' ').match(/(\d{3})\s*(\S)\s*(\d{1,4})\s*$/); return m ? `${m[1]}${m[2]}${m[3]}` : ''; };
      const sayS = n => n == null ? '未入力' : n < 0 ? `${-n}日切れ` : n === 0 ? '今日まで' : `あと${n}日`;
      const worstN = car => { const xs = checks(car).filter(x => x.n != null); return xs.length ? Math.min(...xs.map(x => x.n)) : 1e9; };
      const byUrgent = l => loaded ? [...l].sort((a, b) => worstN(a) - worstN(b)) : l;
      const card = car => {
        // 絵は Blender で作ったもの（covers/veh3d/◯.png）。無いときだけ、ブラウザの模型を描く
        const rawType = F && F.typeOf ? F.typeOf(car.name) : 'flat';
        const img = `covers/veh3d/${rawType}.png`, ld = loaded ? lastDriver(car) : null;
        const worst = loaded ? checks(car).filter(x => x.n != null).sort((a, b) => a.n - b.n)[0] : null, alert = worst && worst.n <= 30;
        const pm = plateMain(car);
        return `<button type="button" class="nx-vc co-${esc(car.co)}${alert ? (worst.n < 0 ? ' is-late' : ' is-near') : ''}" data-vcar="${esc(car.name)}" aria-label="${esc(car.name)}${alert ? `、${esc(worst.l)} ${esc(say(worst.n))}` : ''}">
          <span class="nx-vc-head"><span class="nx-vc-img"><img src="${img}" alt="" loading="lazy" data-vname="${esc(car.name)}" onerror="this.onerror=null;var F=window.Figures3D;this.src=F&amp;&amp;F.snapshot?F.snapshot(this.dataset.vname):''"></span>
            <span class="nx-vc-id"><strong><b class="nx-vc-badge">${BADGE[car.co] || '協'}</b>${esc(pm || car.name)}</strong><small>${esc(pm ? car.name : (car.plate || car.owner || ''))}</small>${ld ? `<span class="nx-vc-last">${esc(c.familyName ? c.familyName(ld.who) : ld.who)}（${esc(ld.at.slice(5, 10))}）</span>` : ''}</span></span>
          ${loaded ? `<span class="nx-vc-rows">${checks(car).map(x => `<span class="t-${tone(x.n)}"><i>${esc(x.l)}</i><em>${esc(sayS(x.n))}</em><b>${x.iso ? esc(x.iso.slice(2).replace(/-/g, '/')) : '—'}</b></span>`).join('')}</span>` : ''}</button>`;
      };
      const groups = (coTab === 'p' ? [['協力会社', list]] : [...ORDER.map(tp => [TYPE[tp] || tp, own.filter(car => typeOfCar(car) === tp)]), ['協力会社', list.filter(car => car.co === 'p')]]).filter(([, l]) => l.length);
      $('#nx-veh-grid').innerHTML = groups.length ? groups.map(([nm, l]) => `<section class="nx-veh-group"><h2>${esc(nm)}<small>${l.length}台</small></h2><div class="nx-veh-cards">${byUrgent(l).map(card).join('')}</div></section>`).join('') : '<p class="room-empty">車両がありません</p>';
    };
    let spin = null;
    const showCar = name => {
      const car = cars.find(x => x.name === name); if (!car) return;
      const dlg = $('#nx-veh-dlg'), ld = lastDriver(car);
      const row = (k, v) => `<div><dt>${esc(k)}</dt><dd>${v ? esc(v) : '<span class="muted">—</span>'}</dd></div>`;
      dlg.innerHTML = `<header><h2>${esc(car.name)}</h2><button type="button" data-close aria-label="閉じる">×</button></header>
        <div class="nx-vd-3d" id="nx-vd-3d"></div>
        <div class="nx-vd-checks">${checks(car).map(x => `<div class="t-${tone(x.n)}"><span>${esc(x.l)}</span><b>${esc(say(x.n))}</b><small>${x.iso ? esc(x.iso.replace(/-/g, '/')) : ''}</small></div>`).join('')}</div>
        <dl>${row('ナンバー', car.plate)}${row('所有者', car.owner)}${row('安全運転管理者', car.manager)}${row('形式', car.model)}${row('車検の満期', car.shaken ? car.shaken.replace(/-/g, '/') : '')}${row('自賠責', [car.jibaiCo, car.jibaiNo && `証券 ${car.jibaiNo}`, car.jibaiFrom && car.jibai && `${car.jibaiFrom.replace(/-/g, '/')}〜${car.jibai.replace(/-/g, '/')}`].filter(Boolean).join('　'))}${row('任意保険', [car.niniCo, car.niniNo && `証券 ${car.niniNo}`, car.niniFrom && car.nini && `${car.niniFrom.replace(/-/g, '/')}〜${car.nini.replace(/-/g, '/')}`].filter(Boolean).join('　'))}${row('搭乗者（万円）', car.rider)}${row('対人／対物', car.cover)}${row('運転できる免許', car.license)}${row('最後に乗った人', ld ? `${ld.who}（${ld.at}）` : '')}${row('車検の予約', car.booked ? '済み' : '')}</dl>
        <p class="nx-vd-note">車両管理のスプレッドシートを読んでいます。直すときはスプレッドシートで（この画面は読むだけ）</p>`;
      dlg.showModal();
      // 立体の車：勝手にゆっくり回る。つかんで回せる。閉じたら片づける
      if (spin) { spin.destroy(); spin = null; }
      const F3 = window.Figures3D, st = $('#nx-vd-3d');
      if (st && F3 && F3.spin && F3.supported()) spin = F3.spin(st, car.name); else if (st) st.hidden = true;
    };
    $('#nx-veh-dlg').addEventListener('close', () => { if (spin) { spin.destroy(); spin = null; } });
    main.querySelector('.nx-veh').addEventListener('click', e => {
      const t = e.target.closest('[data-vco]'); if (t) { coTab = t.dataset.vco; store.set('vehCo', coTab); draw(); return; }
      const mo = e.target.closest('[data-vmore]'); if (mo) { const open = mo.parentElement.classList.toggle('is-open'); if (!mo.dataset.t) mo.dataset.t = mo.textContent; mo.textContent = open ? 'たたむ' : mo.dataset.t; return; }
      const c2 = e.target.closest('[data-vcar]'); if (c2) { showCar(c2.dataset.vcar); return; }
      if (e.target.closest('[data-close]') || e.target.id === 'nx-veh-dlg') { $('#nx-veh-dlg').close(); if (spin) { spin.destroy(); spin = null; } }
    });
    draw();
    Promise.resolve(sbMcp()).catch(() => null).then(async mcp => {
      const src = $('#nx-veh-src');
      if (!mcp) { if (src) src.textContent = '車両管理を読めません（写しの名前だけ）'; return; }
      try {
        const r = await mcp.callTool('Google Sheets', 'get_values', { spreadsheetId: VEH_SS, range: '車両一覧表!A1:AC60' }, { cache: { staleTime: 90000, gcTime: 600000 } });
        const vals = (r && r.payload && r.payload.values) || [];
        const hi = vals.findIndex(row => (row || []).some(x => String(x).replace(/\s/g, '') === '車両名称'));
        if (hi < 0) throw new Error('shape');
        const L = ['大型', '中型', '中型(8t限定)', '準中型', '普通', '普通AT限定'];
        cars = vals.slice(hi + 1).filter(row => row && String(row[0] || '').trim() && !/ダミー/.test(row[0])).map(row => ({
          name: String(row[0]).trim(), owner: String(row[1] || ''), co: vehCo(String(row[1] || '')), manager: String(row[3] || ''), model: String(row[4] || ''), plate: String(row[5] || '').replace(/未入力/, ''),
          shaken: ymd(row[7]), booked: String(row[8]).toUpperCase() === 'TRUE', jibaiCo: String(row[11] || ''), jibaiNo: String(row[12] || ''), jibaiFrom: ymd(row[13]), jibai: ymd(row[14]), niniCo: String(row[15] || ''), niniNo: String(row[16] || ''), cover: [row[17], row[18]].filter(Boolean).join('／'), rider: String(row[19] || ''), niniFrom: ymd(row[20]), nini: ymd(row[21]),
          license: L.filter((_, k) => String(row[23 + k]).toUpperCase() === 'TRUE').join('・'),
        }));
        loaded = true;
        const n = new Date();
        if (src) src.textContent = `車両管理を ${n.getHours()}:${pad(n.getMinutes())} に読みました（${cars.length}台・読むだけ）`;
        draw();
      } catch (e) { if (src) src.textContent = '車両管理を読めませんでした（写しの名前だけ）'; }
    });
  }


  // ===== しろ（右下の隅）（2026-11-26 白石さん） =====
  // 小さいしろは揺れるだけ（1秒に30回まで）。押すと大きい枠で回せる。あとで、ここがしろとの会話の入口になる
  (function mountShiro() {
    const S = window.Shiro3D;
    if (!S || !S.supported() || document.getElementById('nx-shiro')) return;
    const btn = document.createElement('button');
    btn.type = 'button'; btn.id = 'nx-shiro'; btn.className = 'nx-shiro'; btn.setAttribute('aria-label', 'しろ（会社の AI）を大きく見る');
    btn.title = 'しろ';
    btn.innerHTML = '<canvas aria-hidden="true"></canvas>';
    document.body.append(btn);
    S.stage(btn.querySelector('canvas'), { fps: 30 });
    let big = null;
    btn.addEventListener('click', () => {
      let dlg = document.getElementById('nx-shiro-dlg');
      if (!dlg) {
        dlg = document.createElement('dialog');
        dlg.id = 'nx-shiro-dlg'; dlg.className = 'nx-shiro-dlg'; dlg.setAttribute('aria-label', 'しろ');
        dlg.innerHTML = `<header><h2>しろ<small>白石工業の AI の相棒（いまは絵と動きだけ。あとでここから話せるようにします）</small></h2><button type="button" data-close aria-label="閉じる">×</button></header>
          <div class="nx-shiro-stage"><canvas aria-label="しろの3D。ドラッグで回せます"></canvas></div>
          <div class="nx-shiro-ctrl">
            <div role="group" aria-label="向き">${[['front', '正面'], ['side', '横'], ['back', '後ろ'], ['top', '上から']].map(([k, l]) => `<button type="button" data-v="${k}">${l}</button>`).join('')}</div>
            <div role="group" aria-label="表情">${[['normal', 'ふつう'], ['happy', 'うれしい'], ['think', '考え中'], ['alert', 'お知らせ']].map(([k, l]) => `<button type="button" data-f="${k}" class="${k === 'normal' ? 'is-on' : ''}">${l}</button>`).join('')}</div>
            <button type="button" class="nx-shiro-ton" data-ton>トントン</button>
          </div>`;
        document.body.append(dlg);
        dlg.addEventListener('click', e => {
          if (e.target === dlg || e.target.closest('[data-close]')) { dlg.close(); return; }
          const v = e.target.closest('[data-v]'), f = e.target.closest('[data-f]');
          if (v && big) big.view(v.dataset.v);
          if (f && big) { big.mood(f.dataset.f); dlg.querySelectorAll('[data-f]').forEach(b => b.classList.toggle('is-on', b === f)); }
          if (e.target.closest('[data-ton]') && big) big.tonton();
        });
        dlg.addEventListener('close', () => { if (big) { big.destroy(); big = null; } });
      }
      dlg.showModal();
      if (!big) big = S.stage(dlg.querySelector('canvas'), { fps: 60, drag: true });
    });
  })();

  // ===== テーブル／ボードの切り替えに絵をつける（2026-11-26 白石さん「もっとこだわって」）。動く白い札は CSS =====
  const VT_ICON = {
    table: '<path d="M4 5.5h16v13H4z"/><path d="M4 10h16M4 14.5h16M9.5 10v8.5"/>',
    board: '<rect x="4" y="5" width="4.5" height="14" rx="1.2"/><rect x="10" y="5" width="4.5" height="9" rx="1.2"/><rect x="16" y="5" width="4" height="11.5" rx="1.2"/>',
    gallery: '<rect x="4" y="5" width="7" height="6" rx="1.2"/><rect x="13" y="5" width="7" height="6" rx="1.2"/><rect x="4" y="13" width="7" height="6" rx="1.2"/><rect x="13" y="13" width="7" height="6" rx="1.2"/>',
  };
  function decorateViewTabs() {
    main.querySelectorAll('.view-tabs .dads-tab__tab').forEach(b => {
      if (b.querySelector('.nx-vt-ic')) return;
      const t = b.textContent.trim(), key = /テーブル|一覧|表/.test(t) ? 'table' : /ボード/.test(t) ? 'board' : /ギャラリー|カード/.test(t) ? 'gallery' : '';
      if (key) b.insertAdjacentHTML('afterbegin', `<svg class="nx-vt-ic" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" aria-hidden="true">${VT_ICON[key]}</svg>`);
    });
  }

  // ===== 工事管理の「＋ 新規登録」（2026-11-26 白石さん「仮でいいから」） =====
  // 携帯の入口の「台帳登録」（GitHub の daicho.html）をそのまま小窓で開く。送り先は各社の台帳の Apps Script で、台帳に1行・案件フォルダ・個別シートを作る
  const DAICHO_FORM = 'https://s-shiraishi-hue.github.io/demen-liff/daicho.html';
  function addRegister() {
    const more = $('#more'), tabsEl = main.querySelector(':scope > .view-tabs');
    if (!more || $('#nx-reg-open')) return;
    const b = document.createElement('button');
    b.type = 'button'; b.id = 'nx-reg-open'; b.className = 'nx-reg-open';
    b.innerHTML = '<span aria-hidden="true">＋</span> 新規登録';
    // 左上（題名とテーブル／ボードの横）に置く（2026-11-26 白石さん）
    if (tabsEl) tabsEl.after(b); else more.before(b);
    b.addEventListener('click', () => {
      // claude.ai の中では、ほかのサイトを小窓（iframe）に入れられない（2026-11-26 公開版で「ブロックされました」）。
      // なので、登録画面を別の小さなウィンドウで開く。開けなかったときだけ、下の案内を出す
      const w = Math.min(560, screen.availWidth - 40), h = Math.min(900, screen.availHeight - 60);
      const win = window.open(DAICHO_FORM, 'daicho-register', `popup=yes,width=${w},height=${h},left=${Math.max(0, (screen.availWidth - w) / 2)},top=${Math.max(0, (screen.availHeight - h) / 2)}`);
      if (win) { try { win.focus(); } catch (e) { /* そのまま */ } return; }
      let dlg = $('#nx-reg');
      if (!dlg) {
        dlg = document.createElement('dialog');
        dlg.id = 'nx-reg'; dlg.className = 'nx-reg'; dlg.setAttribute('aria-label', '工事を台帳に新しく登録する');
        dlg.innerHTML = `<header class="nx-reg-head"><h2>工事の新規登録<small>台帳に1行つくり、案件フォルダと個別シートも用意します（仮）</small></h2>
          <a href="${DAICHO_FORM}" target="_blank" rel="noopener">別の画面で開く</a><button type="button" data-close aria-label="閉じる">×</button></header>
          <div class="nx-reg-fallback"><p>登録の画面を別のウィンドウで開けませんでした。</p><a class="nx-reg-go" href="${DAICHO_FORM}" target="_blank" rel="noopener">登録の画面を開く</a></div>`;
        document.body.append(dlg);
        dlg.addEventListener('click', e => { if (e.target.closest('[data-close]') || e.target === dlg) dlg.close(); });
      }
      dlg.showModal();
    });
  }

  // ===== 加工の状況の右に、加工依頼の LINE グループの会話を出す（2026-11-26 白石さん「加工のグループのチャットをここに」） =====
  // 受信箱の「会話ログ」から、グループ名に「加工依頼」が入る行だけ、ここ3日分。読むだけ。送るのは LINE から
  let kakoChatTimer = 0;
  function kakoChat() {
    const frame = $('.kako-frame');
    if (!frame || $('#nx-kchat')) return;
    const wrap = document.createElement('div'), side = document.createElement('aside');
    wrap.className = 'nx-kako-split';
    side.className = 'nx-kchat'; side.id = 'nx-kchat'; side.setAttribute('aria-label', '加工依頼の LINE グループ');
    side.innerHTML = '<header class="nx-kchat-head"><h2><i></i>加工依頼の LINE</h2><small id="nx-kchat-st">読んでいます…</small></header><div class="nx-kchat-body" id="nx-kchat-body" aria-live="polite"></div><p class="nx-kchat-foot">ここは見るだけです。送るのは LINE から</p>';
    frame.before(wrap); wrap.append(frame, side);
    const parseAt = s => Date.parse(String(s).replace(/\//g, '-').replace(' ', 'T'));
    // さかのぼり（2026-11-26 白石さん）：開いたときは2週間、「もっと前を見る」で1か月まで。30秒ごとの読み直しは、新しく増えた行だけ
    let days = 14, head = null, lowRow = Infinity, highRow = 0, busy = false, lastKey = '';
    const rowsByIdx = new Map();
    const col = n => head.indexOf(n);
    const draw = at => {
      const st = $('#nx-kchat-st'), body = $('#nx-kchat-body');
      if (!body || !head) return;
      const iAt = col('受信日時'), iGroup = col('グループ名'), iWho = col('送信者名'), iKind = col('種類'), iText = col('本文'), iPhoto = col('写真リンク'), iId = col('メッセージID');
      const since = Date.now() - days * 86400000;
      const msgs = [...rowsByIdx.values()].filter(r => /加工依頼/.test(String(r[iGroup] || '')) && parseAt(r[iAt]) >= since)
        .map(r => ({ at: String(r[iAt]), who: String(r[iWho] || ''), kind: String(r[iKind] || ''), text: String(r[iText] || ''), photo: String(r[iPhoto] || ''), id: String(r[iId] || '') }))
        .sort((a, b) => a.at.localeCompare(b.at));
      const t = new Date(at || Date.now());
      st.textContent = `${t.getHours()}:${pad(t.getMinutes())} に読みました（30秒ごと）`;
      const key = `${days}|${msgs.map(m => m.id).join(',')}`;
      if (key === lastKey) return;
      lastKey = key;
      const more = days < 30 ? `<button type="button" class="nx-kchat-more" data-kchat-more>もっと前を見る（1か月前まで）</button>` : '<p class="nx-kchat-limit">1か月前まで出しています</p>';
      if (!msgs.length) { body.innerHTML = `${more}<p class="nx-kchat-empty">この${days < 30 ? '2週間' : '1か月'}の会話はありません</p>`; return; }
      // 同じ人が続けて送った写真は1つにまとめる
      const items = [];
      msgs.forEach(m => {
        const prev = items[items.length - 1];
        if (m.kind === 'image' && prev && prev.kind === 'image' && prev.who === m.who && Math.abs(parseAt(m.at) - parseAt(prev.at)) < 180000) { prev.photos.push(m.photo); return; }
        items.push({ ...m, photos: m.kind === 'image' ? [m.photo] : [] });
      });
      let day = '';
      const nearBottom = body.scrollHeight - body.scrollTop - body.clientHeight < 80, oldH = body.scrollHeight, oldTop = body.scrollTop;
      body.innerHTML = more + items.map(m => {
        const d = m.at.slice(0, 10), sep = d !== day ? `<div class="nx-kchat-day">${esc(md(d.replace(/\//g, '-')))}（${'日月火水木金土'[new Date(d.replace(/\//g, '-')).getDay()]}）</div>` : '';
        day = d;
        const links = m.photos.filter(u => /^https:\/\/drive\.google\.com\//.test(u));
        // 2026-12-17 白石さん「写真もLINEみたいに小さくても分かるくらいで」：ドライブの写真を、見ている人の Google のつなぎで読んで小さく出す。読めないときは今までどおり「開く」
        const fids = links.map(u => (u.match(/\/file\/d\/([\w-]+)/) || [])[1]).filter(Boolean);
        const content = m.kind === 'image' && fids.length ? `<div class="nx-kchat-thumbs n${Math.min(fids.length, 4)}">${fids.slice(0, 4).map((f, k) => `<a class="nx-kchat-th" href="${esc(links[k])}" target="_blank" rel="noopener" data-fid="${esc(f)}" aria-label="写真を開く"><span>写真</span>${k === 3 && fids.length > 4 ? `<b>+${fids.length - 4}</b>` : ''}</a>`).join('')}</div>`
          : m.kind === 'image' ? `<span class="nx-kchat-ph">写真 ${m.photos.length}枚${links.length ? `　<a href="${esc(links[0])}" target="_blank" rel="noopener">開く</a>` : ''}</span>`
          : m.kind === 'text' ? esc(m.text).replace(/\n/g, '<br>') : `<span class="nx-kchat-ph">${esc(m.text || m.kind)}</span>`;
        return `${sep}<div class="nx-kchat-msg"><div class="nx-kchat-meta"><b>${esc(m.who)}</b><time>${esc(m.at.slice(11, 16))}</time></div><div class="nx-kchat-bubble">${content}</div></div>`;
      }).join('');
      thumbs();
      if (body.dataset.keepTop) { body.scrollTop = oldTop + (body.scrollHeight - oldH); delete body.dataset.keepTop; }
      else if (nearBottom || !body.dataset.scrolled) { body.scrollTop = body.scrollHeight; body.dataset.scrolled = '1'; }
    };
    const getMcp = () => Promise.resolve(sbMcp()).catch(() => null);
    // 写真の小さい絵：見えている写真だけ、2枚ずつ読む。一度読んだものは覚えておく（小さく縮めて持つ）
    const TH = new Map(), thQ = [];
    let thBusy = 0;
    const thPaint = (f, v) => document.querySelectorAll(`#nx-kchat-body [data-fid="${CSS.escape(f)}"]`).forEach(a => {
      if (v === 'fail') { a.classList.add('is-fail'); a.querySelector('span').textContent = '写真を開く'; return; }
      a.style.backgroundImage = `url("${v}")`; a.classList.add('is-on');
    });
    const shrink = src => new Promise(res => { const img = new Image(); img.onload = () => { try { const sc = Math.min(1, 360 / Math.max(img.width, img.height)), cv = document.createElement('canvas'); cv.width = Math.round(img.width * sc); cv.height = Math.round(img.height * sc); cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height); res(cv.toDataURL('image/jpeg', 0.82)); } catch (e) { res(src); } }; img.onerror = () => res(''); img.src = src; });
    const loadOne = async f => {
      const mcp = await getMcp();
      if (!mcp) throw new Error('no mcp');
      const r = await mcp.callTool('Google Drive', 'download_file_content', { fileId: f }, { cache: { staleTime: 86400000, gcTime: 86400000 } });
      const parts = (r && r.content) || [];
      let data = '', mt = 'image/jpeg';
      const im = parts.find(p => p && p.type === 'image' && p.data);
      if (im) { data = im.data; mt = im.mimeType || mt; }
      const rs = !data && parts.find(p => p && p.type === 'resource' && p.resource && p.resource.blob);
      if (rs) { data = rs.resource.blob; mt = rs.resource.mimeType || mt; }
      if (!data) { const pl = r && r.payload, c = pl && (pl.content || pl.data); if (typeof c === 'string' && c.length > 200 && /^[A-Za-z0-9+/=\s]+$/.test(c)) data = c; }
      if (!data || !/^image\//.test(mt)) throw new Error('no image');
      const out = await shrink(`data:${mt};base64,${data}`);
      if (!out) throw new Error('bad image');
      return out;
    };
    const pump = () => { while (thBusy < 2 && thQ.length) { const f = thQ.shift(); if (TH.has(f)) continue; thBusy++; TH.set(f, 'loading'); loadOne(f).then(v => { TH.set(f, v); thPaint(f, v); }, () => { TH.set(f, 'fail'); thPaint(f, 'fail'); }).finally(() => { thBusy--; pump(); }); } };
    const io = 'IntersectionObserver' in window ? new IntersectionObserver(es => es.forEach(e => { if (!e.isIntersecting) return; io.unobserve(e.target); const f = e.target.dataset.fid; if (!TH.has(f)) { thQ.push(f); pump(); } }), { root: $('#nx-kchat-body'), rootMargin: '200px 0px' }) : null;
    function thumbs() { document.querySelectorAll('#nx-kchat-body [data-fid]').forEach(a => { const f = a.dataset.fid, v = TH.get(f); if (v && v !== 'loading') thPaint(f, v); else if (!v) { if (io) io.observe(a); else { thQ.push(f); pump(); } } }); }
    const readRows = async (mcp, a, b, fresh) => {
      if (b < a) return;
      const r = await mcp.callTool('Google Sheets', 'get_values', { spreadsheetId: LINE_SS, range: `${LINE_SHEET}!A${a}:L${b}` }, { cache: fresh ? { refresh: true, staleTime: 25000, gcTime: 600000 } : { staleTime: 25000, gcTime: 600000 } });
      ((r && r.payload && r.payload.values) || []).forEach((row, k) => rowsByIdx.set(a + k, row));
      lowRow = Math.min(lowRow, a); highRow = Math.max(highRow, b);
    };
    // cutoff より前の行に届くまで、800行ずつ上へ読む
    const readBack = async (mcp, cutoff) => {
      const iAt = col('受信日時');
      while (lowRow > 2) {
        const oldest = rowsByIdx.get(lowRow);
        if (oldest && parseAt(oldest[iAt]) < cutoff) break;
        await readRows(mcp, Math.max(2, lowRow - 800), lowRow - 1, false);
      }
    };
    const load = async fresh => {
      if (busy) return;
      busy = true;
      const st = $('#nx-kchat-st');
      try {
        const mcp = await getMcp();
        if (!mcp) { if (st) st.textContent = 'この画面では読めません（Google Sheets につながっていません）'; return; }
        const colA = await mcp.callTool('Google Sheets', 'get_values', { spreadsheetId: LINE_SS, range: `${LINE_SHEET}!A:A` }, { cache: fresh ? { refresh: true, staleTime: 25000, gcTime: 600000 } : { staleTime: 25000, gcTime: 600000 } });
        const n = Math.max(2, ((colA && colA.payload && colA.payload.values) || []).length);
        if (!head) {
          const h = await mcp.callTool('Google Sheets', 'get_values', { spreadsheetId: LINE_SS, range: `${LINE_SHEET}!A1:L1` }, { cache: { staleTime: 3600000, gcTime: 3600000 } });
          head = ((h && h.payload && h.payload.values) || [[]])[0].map(String);
          await readRows(mcp, Math.max(2, n - 800), n, fresh);
          await readBack(mcp, Date.now() - days * 86400000);
        } else if (n >= highRow) await readRows(mcp, Math.max(2, highRow - 20), n, true); // 新しく増えた行と、念のため少し前から
        draw(Date.now());
      } catch (e) { if (st) st.textContent = ['not_in_manifest', 'approval_required', 'consent_required'].includes(e && e.code) ? '読む許可がまだありません' : '読めませんでした'; }
      finally { busy = false; }
    };
    side.addEventListener('click', async e => {
      const b = e.target.closest('[data-kchat-more]');
      if (!b || busy) return;
      b.disabled = true; b.textContent = '読んでいます…';
      busy = true;
      try { const mcp = await getMcp(); days = 30; if (mcp && head) await readBack(mcp, Date.now() - days * 86400000); const body = $('#nx-kchat-body'); if (body) body.dataset.keepTop = '1'; draw(Date.now()); }
      catch (err) { b.disabled = false; b.textContent = 'もっと前を見る（読めませんでした。もう一度）'; }
      finally { busy = false; }
    });
    load(false);
    clearInterval(kakoChatTimer);
    kakoChatTimer = setInterval(() => { if (!side.isConnected) { clearInterval(kakoChatTimer); return; } if (!document.hidden) load(true); }, 30000);
  }

  // ===== 人員配置を本番の表から読む（2026-11-26 白石さん：中嶋・山下の今日の現場が出ていなかった） =====
  // 画面に入っている配置は 11/7 の写し。本番の人員配置表の今月・来月タブを読むだけ（書き込みはしない）。
  // 表の形：A=会社（その会社の最初の行だけ）B=名前 C=午前/午後/メモ、1行目=日付「11月26日」、2行目=曜日、E列から1日ずつ
  const PLAN_SS = '1gj0Tx3qHWLWxjnW52xfhot8CCQeqYQychQJE25IhcKk';
  const planLive = { state: 'idle', at: 0 };
  M.planLive = planLive;
  const parsePlanTab = (vals, y) => {
    const head = vals[0] || [], wdRow = vals[1] || [], days = [];
    head.forEach((h, j) => { const m = String(h).match(/^(\d{1,2})月(\d{1,2})日$/); if (j >= 4 && m) days.push({ j, iso: `${y}-${pad(m[1])}-${pad(m[2])}`, wd: String(wdRow[j] || '') }); });
    const rows = [];
    let co = '';
    for (let r = 4; r < vals.length; r++) {
      const v = vals[r] || [];
      if (r < 10) continue; // 10行目までは合計と現場ごとの集計
      if (String(v[0] || '').trim()) co = String(v[0]).trim();
      // 自社の人は「午前・午後・メモ」の3行。協力会社は1行ずつ（B列は番号か名前、C列は空）
      const kind = String(v[2] || '').trim();
      if (kind === '午後' || kind === 'メモ') continue;
      const pm = kind === '午前' && String((vals[r + 1] || [])[2] || '').trim() === '午後' ? vals[r + 1] : [];
      const cell = x => { const t = String(x || '').trim(); return /^(休み?|有給|欠勤|当日欠勤|代休)$/.test(t) ? '' : t; };
      const sites = days.map(d => cell(v[d.j]) || cell(pm[d.j]));
      if (kind !== '午前' && !sites.some(Boolean)) continue;
      rows.push([co, String(v[1] || '').trim(), sites]);
    }
    return { days, rows };
  };
  const loadPlanLive = async mcp => {
    const now = new Date(), tabs = [0, 1].map(k => { const d = new Date(now.getFullYear(), now.getMonth() + k, 1); return { y: d.getFullYear(), title: `${d.getFullYear()}年${d.getMonth() + 1}月` }; });
    planLive.state = 'loading';
    try {
      const res = await Promise.all(tabs.map(t => mcp.callTool('Google Sheets', 'get_values', { spreadsheetId: PLAN_SS, range: `${t.title}!A1:AI400` }, { cache: { staleTime: 120000, gcTime: 600000 } }).then(r => parsePlanTab((r && r.payload && r.payload.values) || [], t.y)).catch(() => null)));
      if (!res[0] || !res[0].days.length) throw new Error('shape');
      // 今月と来月をつなぐ。同じ会社・名前の行（同じ名前が何行もあるときは順番）で合わせる
      const parts = res.filter(Boolean), days = [], index = new Map(), rows = [];
      parts.forEach((p, pi) => {
        const off = days.length;
        p.days.forEach(d => days.push([d.iso, d.wd]));
        const seen = new Map();
        p.rows.forEach(([co, name, sites]) => {
          const n = (seen.get(`${co}|${name}`) || 0) + 1; seen.set(`${co}|${name}`, n);
          const key = `${co}|${name}|${n}`;
          let row = index.get(key);
          if (!row) { row = [co, name, []]; index.set(key, row); rows.push(row); }
          sites.forEach((s, i) => { row[2][off + i] = s; });
        });
      });
      rows.forEach(r => { for (let i = 0; i < days.length; i++) if (r[2][i] == null) r[2][i] = ''; });
      const live = { days, rows: rows.filter(r => r[2].some(Boolean)) };
      const changed = JSON.stringify(live) !== JSON.stringify(M.plan);
      M.plan = live; M.planEditsApplied = true; // この画面で試しに動かした配置（このブラウザだけ）は、本番の表には重ねない
      planLive.state = 'ok'; planLive.at = Date.now();
      showSource();
      if (changed) scheduleReroute(); // どの画面でも、本番の配置で描き直す
      else lineFeed.onUpdate?.();
    } catch (e) { planLive.state = 'error'; lineFeed.onUpdate?.(); }
  };
  planLive.start = () => Promise.resolve(sbMcp())
    .then(m => { if (m) return loadPlanLive(m); planLive.state = 'none'; }).catch(() => { planLive.state = 'none'; });
  planLive.start();

  // ===== 工事中を3社の本番の工事台帳から読む（2026-11-26 白石さん） =====
  // 画面の台帳は 11/7 の写し。右の「工事中」だけ、本番の台帳タブ（4行目が見出し）を読むだけで作る。書き込みはしない
  const LEDGER_SS = { 1: '1m4aMK8BWaUlrR9dxZE9aaJ-PhIapRFrhxlItYNbz8aI', 3: '16xwUVB1qpva7tOufkIihjSBe3NnE9W2h6LeVOEDdcdU', 5: '1FbMep039hzHj8vzA1LMLpzcDcNfDyMEFduzl4JJpF_A' };
  const ledgerLive = { state: 'idle', at: 0, projects: null };
  M.ledgerLive = ledgerLive;
  const ymd = v => { const t = String(v || '').trim(); let m = t.match(/^(\d{2})\/(\d{1,2})\/(\d{1,2})$/); if (m) return `20${m[1]}-${pad(m[2])}-${pad(m[3])}`; m = t.match(/^(\d{4})[\/-](\d{1,2})[\/-](\d{1,2})/); return m ? `${m[1]}-${pad(m[2])}-${pad(m[3])}` : null; };
  const parseLedger = (vals, co) => {
    const hi = vals.findIndex(r => (r || []).some(x => String(x).replace(/\s/g, '') === '案件ID'));
    if (hi < 0) return null;
    const head = vals[hi].map(x => String(x).replace(/\s/g, '')), col = n => head.indexOf(n);
    const iNo = col('案件ID'), iEda = col('枝番'), iCust = col('顧客名（受注元）'), iSite = col('現場名'), iEnd = col('工期（至）'), iSt = col('契約・工事進捗'), iDel = col('削除');
    if ([iNo, iSite, iSt].some(x => x < 0)) return null;
    return vals.slice(hi + 1).filter(r => r && /^\d{6}$/.test(String(r[iNo] || '').trim()) && String(r[iNo]).trim() !== '000001' && String(r[iDel] || '').toUpperCase() !== 'TRUE')
      .map(r => { const no = String(r[iNo]).trim(), code = `${no}-${String(r[iEda] || '').trim() || '00'}`, old = M.byCode[code];
        return { code, no, company: co, site: String(r[iSite] || '').trim(), customer: String(r[iCust] || '').trim(), end: ymd(r[iEnd]), status: String(r[iSt] || '').trim(), cover: old?.cover || '', known: !!old }; });
  };
  ledgerLive.start = () => Promise.resolve(sbMcp()).then(async mcp => {
    if (!mcp) { ledgerLive.state = 'none'; return; }
    ledgerLive.state = 'loading';
    const res = await Promise.all(Object.entries(LEDGER_SS).map(([co, id]) => mcp.callTool('Google Sheets', 'get_values', { spreadsheetId: id, range: '台帳!A1:Z800' }, { cache: { staleTime: 120000, gcTime: 600000 } })
      .then(r => parseLedger((r && r.payload && r.payload.values) || [], co)).catch(() => null)));
    const ok = res.filter(Boolean);
    if (!ok.length) { ledgerLive.state = 'error'; }
    else { ledgerLive.projects = ok.flat(); ledgerLive.missing = Object.keys(LEDGER_SS).filter((co, k) => !res[k]); ledgerLive.state = 'ok'; ledgerLive.at = Date.now(); }
    if (document.body.dataset.view === 'home') drawKoji(ledgerLive.day ?? M.homeApi?.iToday ?? -1, ledgerLive.dayLabel || '今日');
  }).catch(() => { ledgerLive.state = 'error'; });
  ledgerLive.start();

  // ===== 全部の画面を本番のデータで作り直す（2026-11-26 白石さん「1の土台から」） =====
  // 3社の工事台帳（台帳タブ）と出面カウント（日報データ・協力明細）を読み、buildModel でもう一度作る。読むだけで、書き込みはしない。
  // 列は見出しの名前で読む（台帳の見出しの改行は取る）。読めなかったものは、今までどおり写しのまま
  const DEMEN_SS = '12s0OZvog_0zWFH39bnVtXJndX3hxnw9Z976mBZna9ek';
  const ALC_SS = '18jXZLj5VZ3e3Ztq66njkEVOh1pYMdpn9E58kkXw1P_M'; // アルコールチェック履歴（記録_年 のタブ。5行目から）
  const ALC_COPY = (window.ALCOHOL || []).filter(r => r[9] === 'kintone'); // kintone のころの記録は写しのまま
  const liveModel = { state: 'idle', at: 0, parts: {}, sig: '' };
  M.liveModel = liveModel;
  let rerouteTimer = 0;
  // 本番のデータがそろったら、いま開いている画面を1回だけ描き直す（入力中・小窓が開いているときは待つ）
  const scheduleReroute = () => {
    clearTimeout(rerouteTimer);
    rerouteTimer = setTimeout(() => {
      const ae = document.activeElement;
      if ((ae && /^(INPUT|TEXTAREA|SELECT)$/.test(ae.tagName)) || document.querySelector('dialog[open]')) { scheduleReroute(); return; }
      c.route(false);
    }, 400);
  };
  const sheetRows = (vals, key) => {
    const hi = (vals || []).findIndex(r => (r || []).some(x => String(x).replace(/\s/g, '') === key));
    if (hi < 0) return null;
    const head = vals[hi].map(x => String(x).replace(/\s/g, ''));
    return vals.slice(hi + 1).filter(r => r && r.some(v => String(v).trim())).map(r => Object.fromEntries(head.map((h, i) => [h, r[i] ?? ''])));
  };
  const showSource = () => {
    const p = liveModel.parts, done = [p.ledger && '工事台帳', p.daily && '出面', M.planLive?.state === 'ok' && '人員配置', p.alcohol && 'アルコール'].filter(Boolean);
    const at = liveModel.at ? new Date(liveModel.at) : null;
    const via = sb.state === 'ok' && sb.used.size ? `Supabase の写し（${sb.at ? sb.at.slice(11, 16) : ''} に写したもの）から` : 'スプレッドシートから';
    const text = done.length ? `本番の${done.join('・')}を ${at ? `${at.getHours()}:${pad(at.getMinutes())}` : ''} に${via}読みました（90秒ごと・読むだけ）。加工・請求予定は写しです` : '';
    if (text) ['source-text', 'source-text-m'].forEach(id => { const el = document.getElementById(id); if (el) el.textContent = text; });
    // 読み先（Supabase の合言葉）を変えるボタン
    const src = document.getElementById('source');
    if (src && !document.getElementById('nx-sbd-open')) {
      const b = document.createElement('button');
      b.type = 'button'; b.id = 'nx-sbd-open'; b.className = 'nx-sbd-open';
      b.addEventListener('click', () => sb.openSetting());
      document.getElementById('source-close')?.before(b);
    }
    const ob = document.getElementById('nx-sbd-open');
    if (ob) { ob.textContent = sb.state === 'ok' ? '読み先：Supabase' : '読み先：スプレッドシート'; ob.classList.toggle('is-sb', sb.state === 'ok'); }
  };
  liveModel.start = async () => {
    const mcp = await Promise.resolve(sbMcp()).catch(() => null);
    if (!mcp) { liveModel.state = 'none'; return; }
    liveModel.state = 'loading';
    const get = (id, range) => mcp.callTool('Google Sheets', 'get_values', { spreadsheetId: id, range }, { cache: { staleTime: 120000, gcTime: 600000 } }).then(r => (r && r.payload && r.payload.values) || []).catch(() => null);
    const [l1, l3, l5, daily, partner, alc] = await Promise.all([get(LEDGER_SS[1], '台帳!A1:Z800'), get(LEDGER_SS[3], '台帳!A1:Z800'), get(LEDGER_SS[5], '台帳!A1:Z800'), get(DEMEN_SS, '日報データ!A1:Z3000'), get(DEMEN_SS, '協力明細!A1:K8000'), get(ALC_SS, `記録_${new Date().getFullYear()}!A5:M3000`)]);
    let raw;
    try { raw = await window.DataSource.load(); } catch (e) { liveModel.state = 'error'; return; }
    const parts = {};
    const books = { 1: l1, 3: l3, 5: l5 }, got = {};
    Object.entries(books).forEach(([co, v]) => { const rows = v && sheetRows(v, '案件ID'); if (rows) got[co] = rows.filter(r => String(r['削除']).toUpperCase() !== 'TRUE'); });
    if (Object.keys(got).length) {
      // 読めた会社は本番、読めなかった会社は写しのまま
      raw.ledger = [...raw.ledger.filter(r => !got[String(r['案件ID'] || '')[0]]), ...Object.values(got).flat()];
      parts.ledger = Object.keys(got).length === 3 ? true : 'partial';
    }
    const d = daily && sheetRows(daily, '報告ID');
    if (d && d.length) { raw.daily = d.filter(r => r['報告ID']); parts.daily = true; }
    const pd = partner && sheetRows(partner, '報告ID');
    if (pd && pd.length) { raw.partnerDetail = pd; parts.partner = true; }
    // アルコール：[日時, 前後, 運転者, 車両, 検知器, 数値, 酒気帯び, 確認方法, 確認者, 元, 推定] の形にそろえる
    let alcSig = '';
    if (alc && alc.length) {
      const recs = alc.filter(r => r && /^\d{4}\/\d{1,2}\/\d{1,2}/.test(String(r[0] || ''))).map(r => [String(r[0]), String(r[1] || ''), String(r[2] || ''), String(r[3] || ''), String(r[4] || ''), String(r[5] || ''), String(r[6] || ''), [r[7], r[8]].filter(Boolean).join(' '), String(r[9] || ''), `記録_${new Date().getFullYear()}`, '0']);
      window.ALCOHOL = [...ALC_COPY, ...recs];
      parts.alcohol = true; alcSig = String(recs.length);
    }
    // マスタ（顧客・協力会社・作業員）：白石の台帳にある 顧客リスト・外注先リスト・社員リスト。名前とIDの列だけ読む（2026-12-23）
    let msSig = '';
    if (window.MASTERS) {
      const [mc, mp, me] = await Promise.all([get(LEDGER_SS[1], '顧客リスト!A1:G1000'), get(LEDGER_SS[1], '外注先リスト!A1:C1000'), get(LEDGER_SS[1], '社員リスト!A1:E1000')]);
      const body = (v, key) => { const hi = (v || []).findIndex(r => r && String(r[0] || '').trim() === key); return hi < 0 ? null : v.slice(hi + 1).filter(r => r && String(r[0] ?? '').trim() !== '' && String(r[1] ?? r[2] ?? '').trim() !== ''); };
      const put = (arr, rows) => { arr.length = 0; rows.forEach(r => arr.push(r)); };
      const c = body(mc, '顧客ID'), pa = body(mp, '外注先ID'), em = body(me, '社員番号');
      if (c && c.length) { put(window.MASTERS.customers, c.map(r => [String(r[0]).trim(), String(r[2] || '').trim(), String(r[4] || '').trim(), String(r[6] || '').trim()])); parts.masters = true; }
      if (pa && pa.length) { put(window.MASTERS.partners, pa.map(r => [String(r[0]).trim(), String(r[1] || '').trim(), String(r[2] || '').trim()])); parts.masters = true; }
      if (em && em.length) { put(window.MASTERS.employees, em.filter(r => String(r[1] || '').trim()).map(r => [String(r[0]).trim(), String(r[1] || '').trim(), String(r[3] || '').trim(), String(r[4] || '').trim()])); parts.masters = true; }
      if (parts.masters) document.getElementById('me-q')?.dispatchEvent(new Event('input'));   // 名前を選ぶ小窓が開いていたら、届いた名前で描き直す
      msSig = `${window.MASTERS.customers.length}/${window.MASTERS.partners.length}/${window.MASTERS.employees.length}`;
    }
    if (!Object.keys(parts).length) { liveModel.state = 'error'; return; }
    const sig = `${raw.ledger.length}|${raw.ledger.map(r => `${r['案件ID']}${r['契約・工事進捗']}${r['工期（至）']}${r['契約金額']}`).join('').length}|${raw.daily.length}|${raw.partnerDetail.length}|${alcSig}|${msSig}`;
    const keepPlan = M.planLive?.state === 'ok' ? M.plan : null;
    const nm = window.buildModel(raw, todayISO());
    Object.keys(nm).forEach(k => { if (k === 'plan' && keepPlan) return; M[k] = nm[k]; });
    if (keepPlan) M.plan = keepPlan;
    liveModel.parts = parts; liveModel.at = Date.now(); liveModel.state = 'ok';
    showSource();
    if (sig !== liveModel.sig) { liveModel.sig = sig; scheduleReroute(); }
  };
  liveModel.start();
  showSource(); // 読み先のボタンは、読めなくても出す（合言葉を入れられるように）
  // 90秒ごとに読み直す（変わっていなければ描き直さない）。配置も同じ間隔で（2026-11-26 白石さん「リアルな情報が更新されるように」）
  setInterval(() => { if (document.hidden) return; if (liveModel.state !== 'loading') liveModel.start(); if (M.planLive && M.planLive.state !== 'loading') M.planLive.start?.(); }, 90000);

  // ホーム右側：工事中の工事を、白石・中嶋・山下に分けてカードで並べる。i の日に出ている人数も添える
  function drawKoji(i, dayLabel = '今日') {
    const box = $('#nx-koji'), api = M.homeApi;
    if (!box || !api) return;
    ledgerLive.day = i; ledgerLive.dayLabel = dayLabel;
    const t = todayISO(), key = x => String(x || '').normalize('NFKC').replace(/\s/g, '');
    const onDay = new Map();
    if (i >= 0) api.sitesOn(i).forEach(s => { [s.project?.code, key(s.site)].filter(Boolean).forEach(k => onDay.set(k, (onDay.get(k) || 0) + s.n)); });
    const live = ledgerLive.state === 'ok' && ledgerLive.projects;
    // 本番の台帳が読めた会社はそちら、読めなかった会社は 11/7 の写し
    const source = co => live && !ledgerLive.missing.includes(co) ? live.filter(p => p.company === co) : M.projects.filter(p => p.company === co);
    const nOf = p => onDay.get(p.code) || onDay.get(key(p.site)) || 0;
    const cos = ['1', '3', '5'].filter(co => c.inCompany(co));
    // 台帳で「工事中」になっていなくても、その会社の人がこの日から7日のうちに配置で出ている現場は足す（2026-11-26 白石さん）
    const CO_NAME = { 1: '白石工業', 3: '中嶋板金', 5: '山下板金' };
    const findLive = site => (live || M.projects).find(p => key(p.site) === key(site));
    const planOnly = co => {
      if (i < 0) return [];
      const out = new Map();
      for (let k = 0; k < 7 && i + k < api.planDays.length; k++) api.sitesOn(i + k).forEach(s => {
        if (!s.site || s.site === '加工' || !s.rows.some(r => r[0] === CO_NAME[co])) return;
        const kk = key(s.site);
        if (out.has(kk)) return;
        const proj = findLive(s.site) || s.project || null;
        out.set(kk, { code: proj?.code || '', site: s.site, customer: proj?.customer || '', end: proj?.end || null, cover: proj?.cover || '', known: !!(proj && M.byCode[proj.code]), fromPlan: true, firstDay: k === 0 ? '' : api.planDays[i + k][0] });
      });
      return [...out.values()];
    };
    const listFor = co => {
      const base = source(co).filter(p => p.status === '工事中'), seen = new Set(base.flatMap(p => [p.code, key(p.site)]).filter(Boolean));
      return [...base, ...planOnly(co).filter(p => !seen.has(key(p.site)) && !(p.code && seen.has(p.code)))];
    };
    const card = p => {
      const cover = coverOf(p), n = nOf(p), late = p.end && p.end < t;
      return `<li><a class="nx-kc${cover ? '' : ' no-photo'}" href="${p.known === false ? `#/projects?q=${encodeURIComponent(p.site || p.code)}` : `#/projects/${encodeURIComponent(p.code)}`}">
        <span class="nx-kc-img">${cover ? `<img src="${esc(cover)}" alt="" loading="lazy">` : ''}</span>
        <span class="nx-kc-body"><strong>${esc(p.site || p.code)}</strong><small>${esc(p.customer || '')}</small>
          <span class="nx-kc-foot">${p.fromPlan ? `<span class="is-plan">配置${p.firstDay ? ` ${esc(md(p.firstDay))}から` : 'から'}</span>` : ''}${p.end ? `<span class="${late ? 'is-late' : ''}">${late ? '工期すぎ ' : '〜'}${esc(md(p.end))}</span>` : p.fromPlan ? '' : '<span class="is-none">工期 未入力</span>'}${n ? `<b>${esc(dayLabel)} ${n}人</b>` : ''}</span></span></a></li>`;
    };
    const countOf = co => listFor(co).length;
    const la = ledgerLive.at ? new Date(ledgerLive.at) : null;
    const srcNote = live ? `<small class="nx-koji-src">本番の台帳（${la.getHours()}:${pad(la.getMinutes())}）${ledgerLive.missing.length ? `・${ledgerLive.missing.map(co => M.COMPANY[co]).join('・')}は11/7の写し` : ''}</small>` : ledgerLive.state === 'loading' || ledgerLive.state === 'idle' ? '<small class="nx-koji-src">台帳を読んでいます…</small>' : '<small class="nx-koji-src is-old">11/7 の写し</small>';
    box.innerHTML = `<header class="nx-koji-head"><h2>工事中</h2>${srcNote}<a href="#/projects?status=${encodeURIComponent('工事中')}">一覧を開く</a></header>
      ${cos.length > 1 ? `<nav class="nx-koji-jump" aria-label="会社へ移る">${cos.map(co => `<button type="button" class="co-${co}" data-koji-co="${co}"${countOf(co) ? '' : ' disabled'}>${esc(M.COMPANY[co])}<b>${countOf(co)}</b></button>`).join('')}</nav>` : ''}
      <div class="nx-koji-body">${cos.map(co => {
        const list = listFor(co)
          .sort((a, b) => nOf(b) - nOf(a) || String(a.end || '9').localeCompare(String(b.end || '9')));
        return `<section class="nx-koji-co co-${co}" id="nx-koji-${co}"><h3>${esc(M.COMPANY[co])}<b>${list.length}<small>件</small></b></h3>
          ${list.length ? `<ul>${list.map(card).join('')}</ul>` : '<p class="nx-koji-empty">工事中の工事はありません</p>'}</section>`;
      }).join('')}</div>`;
    // 上の会社ボタンで、その会社の段まで動かす
    box.querySelector('.nx-koji-jump')?.addEventListener('click', e => {
      const b = e.target.closest('[data-koji-co]'), body = box.querySelector('.nx-koji-body'), sec = b && box.querySelector(`#nx-koji-${b.dataset.kojiCo}`);
      if (sec) body.scrollTo({ top: sec.offsetTop - 4, behavior: calm ? 'auto' : 'smooth' });
    });
  }

  // ===== K 「今」が見える：このブラウザで起きた動きと、届いている出面を新しい順に =====
  const feedItems = () => {
    const list = [];
    let keys = [];
    try { keys = Object.keys(localStorage); } catch { keys = []; }
    keys.forEach(k => {
      const code = k.split(':')[1], p = M.byCode[code];
      if (!p) return;
      if (k.startsWith('safetyDocs:')) (c.readJson(k, {}).log || []).forEach(x => list.push({ at: x.at, who: c.familyName(x.by), text: `${x.name}：${x.label}`, site: p.site, href: `#/projects/${code}`, kind: '安全書類' }));
      if (k.startsWith('roomPosts:')) (c.readJson(k, []) || []).forEach(x => list.push({ at: x.at, who: c.familyName(x.by), text: x.text, site: p.site, href: `#/projects/${code}`, kind: '会話' }));
    });
    c.readJson('invoices', []).forEach(x => (x.log || []).forEach(l => { const p = M.byCode[x.code]; if (p) list.push({ at: l.at, who: c.familyName(l.by), text: `請求書：${l.label}`, site: p.site, href: `#/projects/${x.code}/invoice`, kind: '請求' }); }));
    const asks = Object.keys(c.askAnswers).length ? c.allAsks() : [];
    Object.entries(c.askAnswers).forEach(([id, a]) => { const q = asks.find(x => x.id === id); if (q) list.push({ at: `${a.at} 00:00`, text: `「${q.q}」に答えた：${a.v}`, site: q.target, href: '#/checks', kind: '確認', dayOnly: true }); });
    (M.reports || []).filter(r => !r.isTest && r.date && c.inCompany(r.company)).forEach(r => list.push({ at: `${r.date} 00:00`, who: r.reporter, text: `出面が届きました（自社 ${num(r.own)}、協力 ${num(r.partner)}）`, site: r.site, href: M.byCode[r.code] ? `#/projects/${r.code}/demen` : '#/demen', kind: '出面', dayOnly: true }));
    return list.filter(x => x.at).sort((a, b) => b.at.localeCompare(a.at));
  };
  function drawFeed() {
    const two = $('.h-two');
    if (!two) return;
    const list = feedItems().slice(0, 6), t = todayISO();
    const when = x => { const day = x.at.slice(0, 10), time = x.at.slice(11, 16); return day === t ? (x.dayOnly ? '今日' : time) : `${md(day)}${x.dayOnly ? '' : ` ${time}`}`; };
    const sec = document.createElement('section');
    sec.className = 'h-sec nx-feed';
    sec.innerHTML = `<header class="h-sec-head"><h2>さいきんの動き</h2><small>${c.meName() ? `見ている人：${esc(c.familyName(c.meName()))}さん` : ''}（ほかの人の動きが同時に出るのは、連携のあと）</small></header>
      ${list.length ? `<ol class="nx-feed-list">${list.map(x => `<li><time>${esc(when(x))}</time><a href="${esc(x.href)}"><b>${esc(x.site || '')}</b><span>${esc(x.text)}${x.who ? `　${esc(x.who)}` : ''}</span></a><small>${esc(x.kind)}</small></li>`).join('')}</ol>` : '<p class="empty">まだ動きはありません</p>'}`;
    two.after(sec);
  }

  // ===== B 確認を「さばく」画面 =====
  function enhanceChecks() {
    const tiles = $('#ask-tiles');
    if (!tiles || $('#nx-go-sabaku')) return;
    const a = document.createElement('a');
    a.id = 'nx-go-sabaku'; a.className = 'nx-go'; a.href = '#/sabaku';
    a.innerHTML = `<b>1件ずつさばく</b><span>質問を1つずつ大きく出します。数字キーでも答えられます</span>`;
    tiles.before(a);
  }
  views.sabaku = wrapNew('sabaku', (_, query = {}) => {
    const topic = c.ASK_TOPICS.includes(query.topic) ? query.topic : '';
    page('確認をさばく', '', `<div class="nx-sb" id="nx-sb"></div>`, c.breadcrumb([['#/', 'ホーム'], ['#/checks', '確認が必要']], '1件ずつさばく'));
    const box = $('#nx-sb'), skipped = new Set(), history = [];
    const startOpen = c.allAsks().filter(a => !c.askAnswers[a.id] && (!topic || a.topic === topic)).length;
    let doneNow = 0;
    const queue = () => { const open = c.allAsks().filter(a => !c.askAnswers[a.id] && (!topic || a.topic === topic)); return [...open.filter(a => !skipped.has(a.id)), ...open.filter(a => skipped.has(a.id))]; };
    const draw = (dir = '') => {
      const q = queue(), a = q[0], left = q.length, rate = startOpen ? Math.round((startOpen - left) / startOpen * 100) : 100;
      c.drawNavCount();
      box.innerHTML = `<div class="nx-sb-top"><p class="nx-sb-left">のこり <b>${left}</b> 件${topic ? `<small>${esc(topic)}について</small>` : ''}</p><p class="nx-sb-done">今 片づけた <b>${doneNow}</b> 件</p></div>
        ${seam(rate, `${rate}% 片づきました`)}
        ${a ? `<article class="nx-sb-card ${dir}" id="nx-sb-card">
          <p class="nx-sb-tags"><span class="ask-badge ${a.type === 'AI' ? 'is-ai' : 'is-short'}">${a.type === 'AI' ? 'AIから' : '足りない'}</span><span>${esc(a.topic)}について</span></p>
          <h2>${esc(a.q)}</h2>
          <p class="nx-sb-target"><a href="${esc(a.link || '#/checks')}">${esc(a.target)}</a></p>
          ${a.note && a.note !== a.q ? `<p class="nx-sb-note">${esc(a.note)}</p>` : ''}
          ${a.choices ? `<div class="nx-sb-choices">${a.choices.map((ch, i) => `<button type="button" data-v="${esc(ch)}"><kbd>${i + 1}</kbd>${esc(ch)}</button>`).join('')}</div>`
            : `<form class="nx-sb-form" id="nx-sb-form"><input id="nx-sb-input" type="text" ${a.input === 'money' ? 'inputmode="numeric" placeholder="金額（円）"' : 'placeholder="ここに書く"'} aria-label="${esc(a.q)}" autocomplete="off"><button type="submit">入れる</button></form><p class="nx-sb-keys">Enter で入力欄へ、Esc で欄を出ます</p>`}
        </article>
        <div class="nx-sb-foot"><button type="button" id="nx-sb-skip"><kbd>S</kbd>あとで</button><button type="button" id="nx-sb-undo" ${history.length ? '' : 'disabled'}><kbd>Z</kbd>ひとつ戻す</button><a href="#/checks">一覧で見る</a></div>
        <p class="nx-sb-hint">スマホでは、カードを右に払うと最初の答え、左に払うと「あとで」です。</p>`
        : `<div class="nx-sb-clear"><b>ぜんぶ片づきました</b><p>${doneNow ? `今 ${doneNow} 件に答えました。` : ''}答えはこのブラウザの中に残っています。</p><a href="#/">ホームへ</a></div>`}`;
      bindSwipe(a);
    };
    const leave = (cls, then) => { const card = $('#nx-sb-card'); if (!card || calm) return then(); card.classList.add(cls); setTimeout(then, 170); };
    const answer = v => {
      const a = queue()[0];
      if (!a) return;
      if (a.input === 'money') {
        const n = c.parseCell('contract', v);
        if (n == null) { live.textContent = '金額の形で入れてください'; const el = $('#nx-sb-input'); el?.setAttribute('aria-invalid', 'true'); el?.focus(); return; }
        if (a.code && M.byCode[a.code]) { c.commitEdit(M.byCode[a.code], 'contract', n, `ask-${Date.now()}`); c.saveEdits(); }
        v = yen(n);
      }
      c.askAnswers[a.id] = { v, at: todayISO() };
      store.set('askAnswers', JSON.stringify(c.askAnswers));
      history.push(a); doneNow++;
      live.textContent = `答えました。残り ${c.openAskCount()}件`;
      leave('go-right', () => draw('from-left'));
    };
    const skip = () => { const a = queue()[0]; if (!a) return; skipped.add(a.id); leave('go-left', () => draw('from-right')); };
    const undo = () => {
      const a = history.pop();
      if (!a) return;
      const edits = c.getEdits();
      if (a.input === 'money' && a.code && edits[a.code]) { const p = M.byCode[a.code]; if (c.originals[a.code] && 'contract' in c.originals[a.code]) c.applyEdit(p, 'contract', c.originals[a.code].contract); delete edits[a.code].contract; if (!Object.keys(edits[a.code]).length) delete edits[a.code]; c.saveEdits(); }
      delete c.askAnswers[a.id];
      store.set('askAnswers', JSON.stringify(c.askAnswers));
      skipped.delete(a.id); doneNow = Math.max(0, doneNow - 1);
      live.textContent = '1つ戻しました';
      draw('from-left');
    };
    function bindSwipe(a) {
      const card = $('#nx-sb-card');
      if (!card) return;
      let x0 = null, dx = 0;
      card.addEventListener('pointerdown', e => { if (e.pointerType === 'mouse' || e.target.closest('button, input, a')) return; x0 = e.clientX; dx = 0; });
      card.addEventListener('pointermove', e => { if (x0 == null) return; dx = e.clientX - x0; if (Math.abs(dx) > 8) card.style.transform = `translateX(${dx}px) rotate(${dx / 40}deg)`; });
      const end = () => { if (x0 == null) return; x0 = null; if (dx > 90 && a.choices) answer(a.choices[0]); else if (dx < -90) skip(); else card.style.transform = ''; };
      card.addEventListener('pointerup', end); card.addEventListener('pointercancel', end);
    }
    box.addEventListener('click', e => {
      const b = e.target.closest('[data-v]');
      if (b) return answer(b.dataset.v);
      if (e.target.closest('#nx-sb-skip')) return skip();
      if (e.target.closest('#nx-sb-undo')) return undo();
    });
    box.addEventListener('submit', e => { e.preventDefault(); const v = $('#nx-sb-input').value.trim(); if (v) answer(v); else $('#nx-sb-input').focus(); });
    document.addEventListener('keydown', function onKey(e) {
      if (!box.isConnected) { document.removeEventListener('keydown', onKey); return; }
      if (e.isComposing || e.ctrlKey || e.metaKey || e.altKey || document.querySelector('dialog[open]')) return;
      // 入力欄の中では、Esc で欄を出るだけ。ほかのキーは文字として入る
      if (e.target.closest('input, textarea, select')) { if (e.key === 'Escape') e.target.blur(); return; }
      const a = queue()[0], n = Number(e.key);
      if (a?.choices && n >= 1 && n <= a.choices.length) { e.preventDefault(); answer(a.choices[n - 1]); }
      else if (a && !a.choices && (e.key === 'Enter' || /^[0-9]$/.test(e.key))) { if (e.key === 'Enter') e.preventDefault(); $('#nx-sb-input')?.focus(); }
      else if (e.key.toLowerCase() === 's') { e.preventDefault(); skip(); }
      else if (e.key.toLowerCase() === 'z') { e.preventDefault(); undo(); }
    });
    draw();
  });

  // ===== D 安全書類は「輪」と「次の1つ」 =====
  const SF_LABEL = { '': '未定', todo: 'これから', made: '作成済', sent: '提出済', ok: '受理', back: '差戻', none: 'いらない' };
  const SF_NEXT = { todo: ['made', '作成した'], made: ['sent', '提出した'], sent: ['ok', '受理された'], back: ['sent', '出し直した'] };
  const nextDoc = s => s.items.find(x => x.state === 'back') || s.items.find(x => x.state === 'made') || s.items.find(x => x.state === 'todo') || null;
  const dueText = due => { if (!due) return ''; const left = Math.round((new Date(`${due}T00:00:00`) - new Date(`${todayISO()}T00:00:00`)) / 86400000); return left < 0 ? `期限を${-left}日過ぎています` : left === 0 ? '今日が期限' : `期限まで${left}日`; };
  // 2026-12-17 白石さん：会社のタブ＋台帳のように縦に並べる。列は ID・現場名・元請・提出先・書類様式・納期・必要書類・ステータス。進み具合は社内のみんなで共有
  views.safety = wrapNew('safety', (_, query = {}) => {
    let filter = 'open', sort = { key: 'code', dir: 1 };
    const open = new Set();
    const COS = Object.keys(M.COMPANY);
    let co = COS.includes(String(query.co || '')) ? String(query.co) : COS.includes(c.companySel.value) ? c.companySel.value : COS[0];
    const TO = ['グリーンサイト', 'Buildee', '建設キャリアアップ', 'メール', '持参', 'ヴェルディ', '無'];
    const FORMS = ['自社書類', '元請の様式', '相手が作る'];
    // 2026-12-17 白石さん：提出先と書類様式は「様式として同じ」なので1つの列「提出様式」にまとめる。保存は今までどおり method（提出先）と form（書類様式）に分けて入れる（db の形は変えない）
    const SUBMIT = ['グリーンサイト', 'Buildee', '建設キャリアアップ', 'ヴェルディ', '元請の様式', '自社書類', '相手が作る', 'メール', '持参', '無'];
    const submitOf = (s, p) => methodOf(s, p) || formOf(s);
    const NEED = ['todo', 'made', 'sent', 'ok', 'back'];
    const CHIP_NEXT = { todo: 'made', made: 'sent', sent: 'ok', back: 'sent' };
    const formOf = s => s.form || (s.primeForm ? '元請の様式' : '');
    const methodOf = (s, p) => s.method ?? (c.SAFETY_TO.includes(p.info?.safety) ? p.info.safety : '');
    // ステータス（2026-12-17 白石さん）：不明・不要・未着手・作成済み・提出済み・完了・差戻し。不明と不要は人が選ぶ。あとは書類の進み具合から決まる
    const STATUS = { back: ['差戻し', 0], todo: ['未着手', 1], unknown: ['不明', 2], made: ['作成済み', 3], sent: ['提出済み', 4], done: ['完了', 5], none: ['不要', 6] };
    const autoKey = x => {
      const needs = x.s.items.filter(i => NEED.includes(i.state));
      if (x.back) return 'back';
      if (needs.length && needs.every(i => i.state === 'ok')) return 'done';
      if (x.need && x.sent === x.need) return 'sent';
      if (needs.some(i => ['made', 'sent', 'ok'].includes(i.state))) return 'made';
      return 'todo';
    };
    const statusOf = x => {
      const req = x.s.req || '', auto = autoKey(x);
      const key = req === 'none' ? 'none' : !req && auto === 'todo' ? 'unknown' : auto;
      return [key, STATUS[key][0], STATUS[key][1], auto];
    };
    const daysLeft = due => due ? Math.round((new Date(`${due}T00:00:00`) - new Date(`${todayISO()}T00:00:00`)) / 86400000) : null;
    const note = () => c.safetyShared() ? '工事ごとの安全書類の台帳です。社内のみんなで同じ内容を見て、書きこめます。' : '工事ごとの安全書類の台帳です。今はみんなとの共有につながっていないので、このブラウザの中だけに残ります。';
    page('安全書類', note(), `
      <div class="sfl-top">
        <div class="dads-tab view-tabs sfl-co"><ul class="dads-tab__list" id="sf-co" aria-label="会社"></ul></div>
        <span class="sfl-live" id="sf-live"></span>
      </div>
      <div class="sfl-bar"><div class="sd-bar" id="sd-bar" role="group" aria-label="絞り込み"></div>
      <input class="ms-search" id="q" type="search" value="${esc(query.q || '')}" placeholder="ID・現場名・元請で探す" aria-label="ID・現場名・元請で探す"></div>
      <div id="area"></div>`);
    const area = $('#area'), STEPS = ['工事中', '準備中', '契約確定'];
    const norm = t => String(t || '').normalize('NFKC').replace(/\s/g, '').toLowerCase();
    const opt = (list, v, empty) => { const all = v && !list.includes(v) ? [...list, v] : list; return `<option value="">${empty}</option>${all.map(o => `<option ${o === v ? 'selected' : ''}>${esc(o)}</option>`).join('')}`; };
    const head = (key, label, cls = '') => key ? `<th scope="col" class="${cls}" aria-sort="${sort.key === key ? (sort.dir > 0 ? 'ascending' : 'descending') : 'none'}"><button type="button" class="sfl-sort${sort.key === key ? ' is-on' : ''}" data-sort="${key}">${label}<svg width="12" height="12" viewBox="0 0 24 24" aria-hidden="true"><path d="${sort.key === key && sort.dir < 0 ? 'M12 17 4 9h16z' : 'M12 7l8 8H4z'}" fill="currentcolor"/></svg></button></th>` : `<th scope="col" class="${cls}">${label}</th>`;
    const draw = () => {
      if (!area.isConnected) return;
      $('#sf-live').innerHTML = c.safetyShared() ? '<i class="is-on"></i>みんなと共有中' : '<i></i>このブラウザだけ';
      const q = norm($('#q').value);
      const live0 = M.projects.filter(p => STEPS.includes(p.status));
      $('#sf-co').innerHTML = COS.map(k => `<li><button type="button" class="dads-tab__tab" data-co="${k}" ${k === co ? 'aria-current="true"' : ''}><span>${esc(M.COMPANY[k])}<small>${live0.filter(p => p.company === k).length}</small></span></button></li>`).join('');
      const all = live0.filter(p => p.company === co).map(p => { const s = c.safetyOf(p.code), pr = c.safetyProgress(s), x = { p, s, ...pr }; x.st = statusOf(x); x.left = daysLeft(s.due); return x; });
      const val = { code: x => x.p.code, site: x => norm(x.p.site), customer: x => norm(x.p.customer), due: x => x.s.due || '9999', status: x => x.st[2] };
      all.sort((a, b) => { const A = val[sort.key](a), B = val[sort.key](b); return (A < B ? -1 : A > B ? 1 : 0) * sort.dir || a.p.code.localeCompare(b.p.code); });
      const isEnd = x => x.st[0] === 'done' || x.st[0] === 'none';
      const counts = { open: all.filter(x => !isEnd(x)).length, done: all.filter(x => x.st[0] === 'done').length, all: all.length };
      $('#sd-bar').innerHTML = [['open', 'まだ残っている'], ['done', '出し終わった'], ['all', 'すべて']].map(([k, l]) => `<button type="button" class="flow-chip${filter === k ? ' is-on' : ''}" data-sdf="${k}" ${filter === k ? 'aria-current="true"' : ''}>${esc(l)} ${counts[k]}</button>`).join('');
      const rows = all.filter(x => (filter === 'all' || (filter === 'done' ? x.st[0] === 'done' : !isEnd(x))) && (!q || [x.p.code, x.p.site, x.p.customer].some(t => norm(t).includes(q))));
      if (!rows.length) { area.innerHTML = `<p class="ask-empty">${q ? '探している工事は見つかりませんでした' : filter === 'done' ? 'まだ出し終わった工事はありません' : '当てはまる工事はありません'}</p>`; return; }
      area.innerHTML = `<div class="sfl-wrap" tabindex="0" role="region" aria-label="${esc(M.COMPANY[co])}の安全書類の台帳"><table class="sfl"><colgroup><col class="w-id"><col class="w-site"><col class="w-cust"><col class="w-st"><col class="w-to"><col class="w-due"><col class="w-docs"><col class="w-more"></colgroup><thead><tr>${head('code', '案件ID', 'sfl-c-id')}${head('site', '現場名', 'sfl-c-site')}${head('customer', '元請', 'sfl-c-cust')}${head('status', 'ステータス', 'sfl-c-st')}${head('', '提出様式', 'sfl-c-to')}${head('due', '納期', 'sfl-c-due')}${head('', '必要書類', 'sfl-c-docs')}<th scope="col" class="sfl-c-more"><span class="dads-u-visually-hidden">くわしく</span></th></tr></thead><tbody>${rows.map(x => {
        const isOpen = open.has(x.p.code), submit = submitOf(x.s, x.p), site = x.p.site || x.p.code;
        const ORDER = { back: 0, made: 1, todo: 2, sent: 3, ok: 4 }, allNeed = x.s.items.filter(i => NEED.includes(i.state)).sort((a, b) => ORDER[a.state] - ORDER[b.state]), needDocs = allNeed.slice(0, allNeed.length > 4 ? 3 : 4), moreDocs = allNeed.length - needDocs.length;
        const dueCls = x.done || x.left == null ? '' : x.left < 0 ? ' is-over' : x.left <= 7 ? ' is-soon' : '';
        const dueNote = x.done || x.left == null ? '' : x.left < 0 ? `${-x.left}日過ぎ` : x.left === 0 ? '今日' : `あと${x.left}日`;
        const pct = x.need ? Math.round(x.sent / x.need * 100) : 0;
        const req = x.s.req || '', off = x.st[0] === 'none';
        return `<tr class="sfl-row rs-${x.st[0]}${isOpen ? ' is-open' : ''}" data-code="${esc(x.p.code)}">
          <td class="sfl-c-id">${esc(x.p.code)}</td>
          <th scope="row" class="sfl-c-site"><a href="#/projects/${esc(x.p.code)}" title="${esc(site)}">${esc(site)}</a><small class="sfl-id-sp">${esc(x.p.code)}</small></th>
          <td class="sfl-c-cust" title="${esc(x.p.customer || '')}">${esc(x.p.customer || '—')}</td>
          <td class="sfl-c-st"><span class="sfl-stbox st-${x.st[0]}">${x.st[3] === 'todo' || off ? `<select class="sfl-stsel" data-field="req" aria-label="${esc(site)}のステータス"><option value="" ${!req ? 'selected' : ''}>不明</option><option value="need" ${req === 'need' ? 'selected' : ''}>未着手</option><option value="none" ${req === 'none' ? 'selected' : ''}>不要</option></select>` : `<span class="sfl-stlabel" title="必要書類の進み具合から自動で決まります">${esc(x.st[1])}</span>`}</span>${off ? '' : `<small class="sfl-stn" title="提出した数 / 出す数">${x.need ? `${x.sent}/${x.need}` : ''}</small>`}</td>
          <td class="sfl-c-to"><select class="sfl-sel${submit ? '' : ' is-empty'}" data-field="submit" aria-label="${esc(site)}の提出様式">${opt(SUBMIT, submit, '未定')}</select></td>
          <td class="sfl-c-due"><span class="sfl-due${x.s.due ? '' : ' is-empty'}"><input class="sfl-date" type="date" data-field="due" value="${esc(x.s.due || '')}" aria-label="${esc(site)}の納期"></span>${dueNote ? `<span class="sfl-left${dueCls}">${dueNote}</span>` : ''}</td>
          <td class="sfl-c-docs">${off ? '<span class="sfl-none">—</span>' : `<div class="sfl-chips">${needDocs.map(i => `<button type="button" class="sfl-chip st-${i.state}" data-chip="${esc(i.name)}" title="${esc(i.name)}：${SF_LABEL[i.state]}${CHIP_NEXT[i.state] ? `（押すと${SF_LABEL[CHIP_NEXT[i.state]]}）` : ''}" aria-label="${esc(i.name)} ${SF_LABEL[i.state]}${CHIP_NEXT[i.state] ? `。押すと${SF_LABEL[CHIP_NEXT[i.state]]}にします` : ''}"><i aria-hidden="true"></i>${esc(c.safetyDocOf(i.name).short)}</button>`).join('')}${moreDocs ? `<button type="button" class="sfl-chip is-more" data-open aria-label="ほか${moreDocs}件を開く">+${moreDocs}</button>` : ''}${!needDocs.length ? '<span class="sfl-none">なし</span>' : ''}</div>`}</td>
          <td class="sfl-c-more"><button type="button" class="sfl-more" data-open aria-expanded="${isOpen}" aria-label="${esc(site)}の書類をすべて${isOpen ? 'たたむ' : '開く'}"><svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 17 3 8l1-1 8 8 8-8 1 1z" fill="currentcolor"/></svg></button></td>
        </tr>${isOpen ? `<tr class="sfl-detail" data-code="${esc(x.p.code)}"><td colspan="8"><div class="sfl-detail-in"><div class="nx-sf-all">${c.SAFETY_GROUPS.map(g => { const list = x.s.items.filter(i => c.safetyDocOf(i.name).group === g); return list.length ? `<div class="nx-sf-group"><h3>${esc(g)}</h3><ul>${list.map(i => `<li class="st-${i.state || 'ask'}"><span>${esc(i.name)}</span><select data-doc="${esc(i.name)}" aria-label="${esc(i.name)}の状態">${Object.entries(SF_LABEL).map(([k, l]) => `<option value="${k}" ${(i.state || '') === k ? 'selected' : ''}>${l}</option>`).join('')}</select></li>`).join('')}</ul></div>` : ''; }).join('')}</div>${lastLog(x.s)}</div></td></tr>` : ''}`; }).join('')}</tbody></table></div>`;
    };
    const lastLog = s => { const l = (s.log || []).slice(-5).reverse(); return l.length ? `<div class="sfl-log"><h3>さいきんの動き</h3><ul>${l.map(x => `<li><time>${esc(String(x.at || '').slice(5, 16).replace('-', '/'))}</time><b>${esc(c.familyName(x.by) || '名前なし')}</b>${esc(x.name)}を${esc(x.label)}</li>`).join('')}</ul></div>` : ''; };
    const keep = fn => { const w = area.querySelector('.sfl-wrap'), l = w?.scrollLeft || 0; fn(); const w2 = area.querySelector('.sfl-wrap'); if (w2) w2.scrollLeft = l; };
    const save = (code, s, name, label) => {
      if (!c.meName()) c.chooseMe();
      s.log.push({ at: stamp(), name, label, to: '', by: c.meName() });
      c.saveSafety(code, s);
      live.textContent = `${name}を${label}にしました`;
    };
    const setState = (code, doc, state) => {
      const s = c.safetyOf(code), it = s.items.find(i => i.name === doc);
      if (!it) return;
      it.state = state;
      if (!s.req && ['made', 'sent', 'ok', 'back'].includes(state)) s.req = 'need';
      if (state === 'sent' && !it.to) it.to = s.method || '';
      save(code, s, doc, SF_LABEL[state]);
      keep(draw);
    };
    $('#sf-co').addEventListener('click', e => { const b = e.target.closest('[data-co]'); if (b) { co = b.dataset.co; open.clear(); draw(); $(`#sf-co [data-co="${co}"]`)?.focus(); } });
    $('#sd-bar').addEventListener('click', e => { const b = e.target.closest('[data-sdf]'); if (b) { filter = b.dataset.sdf; draw(); } });
    $('#q').addEventListener('input', draw);
    area.addEventListener('click', e => {
      const sb = e.target.closest('[data-sort]');
      if (sb) { const k = sb.dataset.sort; sort = { key: k, dir: sort.key === k ? -sort.dir : 1 }; keep(draw); area.querySelector(`[data-sort="${k}"]`)?.focus(); return; }
      const row = e.target.closest('[data-code]');
      if (!row) return;
      const code = row.dataset.code, chip = e.target.closest('[data-chip]');
      if (chip) {
        const s = c.safetyOf(code), it = s.items.find(i => i.name === chip.dataset.chip), nx = it && CHIP_NEXT[it.state];
        if (!nx) { live.textContent = `${it?.name || ''}は受理済みです。変えるときは右の矢印から開いてください`; return; }
        setState(code, it.name, nx);
        area.querySelector(`tr[data-code="${CSS.escape(code)}"] [data-chip="${CSS.escape(it.name)}"]`)?.focus();
        return;
      }
      if (e.target.closest('[data-open]')) { if (open.has(code)) open.delete(code); else open.add(code); keep(draw); area.querySelector(`tr[data-code="${CSS.escape(code)}"] .sfl-more`)?.focus(); }
    });
    area.addEventListener('change', e => {
      const row = e.target.closest('[data-code]');
      if (!row) return;
      const code = row.dataset.code, doc = e.target.closest('[data-doc]'), f = e.target.dataset.field;
      if (doc) { setState(code, doc.dataset.doc, doc.value); return; }
      if (!f) return;
      const s = c.safetyOf(code), v = e.target.value;
      if (f === 'submit') { s.method = TO.includes(v) ? v : ''; s.form = FORMS.includes(v) ? v : ''; s.primeForm = v === '元請の様式'; save(code, s, '提出様式', v || '未定'); }
      if (f === 'method') { s.method = v; save(code, s, '提出先', v || '未定'); }
      if (f === 'form') { s.form = v; s.primeForm = v === '元請の様式'; save(code, s, '書類様式', v || '未定'); }
      if (f === 'req') { s.req = v; save(code, s, 'ステータス', v === 'none' ? '不要' : v === 'need' ? '必要' : '不明'); }
      if (f === 'due') { s.due = v; save(code, s, '納期', v ? c.d(v) : '未定'); }
      const at = `tr[data-code="${CSS.escape(code)}"] [data-field="${f}"]`;
      keep(draw); area.querySelector(at)?.focus();
    });
    // ほかの人が変えたら描き直す。入力している途中なら待つ
    const onShared = () => {
      if (!area.isConnected) { document.removeEventListener('safety-shared', onShared); return; }
      const p = main.querySelector('p.lead'), h = main.querySelector('h1'); if (p) p.textContent = note(); if (h && h.title) h.title = note();
      const a = document.activeElement;
      if (area.contains(a) && /^(SELECT|INPUT)$/.test(a.tagName)) { a.addEventListener('blur', () => keep(draw), { once: true }); return; }
      keep(draw);
    };
    document.addEventListener('safety-shared', onShared);
    draw();
  });

  // ===== F 工事の部屋の表紙（工期・お金・書類の3つの目盛り）＋ 書類のボタンをしぼる =====
  function enhanceRoom([code, tab = 'room']) {
    const p = M.byCode[code];
    if (!p) return;
    lastCode = code;
    const recent = [code, ...c.readJson('recentRooms', []).filter(x => x !== code)].slice(0, 6);
    store.set('recentRooms', JSON.stringify(recent));
    const isRoom = tab === 'room' || tab === 'summary';
    const anchor = $('.progress', main) || $('.p-lost', main);
    if (!anchor || $('.nx-cover', main)) return;
    const cover = document.createElement('section');
    // 管理部屋では大きい表紙、ほかのタブでは同じ中身の細い表紙。どのタブでも上の形が同じになる
    cover.className = `nx-cover${isRoom ? '' : ' is-slim'}`; cover.setAttribute('aria-label', 'この工事の今');
    const img = coverOf(p);
    // 名札（2026-11-26 白石さん「完璧な工事管理ページ」）：台帳は本番を読めていればそちら（工期・進捗・元請）。配置は本番の配置表
    const live = () => (M.ledgerLive && M.ledgerLive.state === 'ok' && M.ledgerLive.projects || []).find(x => x.code === code) || null;
    const keyOf = x => String(x || '').normalize('NFKC').replace(/\s/g, '');
    const peopleOn = iso => { const i = (M.plan.days || []).findIndex(dd => dd[0] === iso); return i < 0 ? [] : (M.plan.rows || []).filter(r => keyOf(r[2][i]) === keyOf(p.site)); };
    const meters = () => {
      const t = todayISO(), lv = live(), end = lv?.end || p.end, start = p.start;
      let term = ['工期', '未入力', null, ''];
      if (start && end) {
        const s = new Date(`${start}T00:00:00`), e = new Date(`${end}T00:00:00`), n = new Date(`${t}T00:00:00`), left = Math.round((e - n) / 86400000);
        term = ['工期', left < 0 ? `${-left}日 超過` : left === 0 ? '今日まで' : `あと${left}日`, Math.max(0, Math.min(100, Math.round((n - s) / Math.max(1, e - s) * 100))), `${md(start)}〜${md(end)}`];
      } else if (end) term = ['工期', `${md(end)}まで`, null, ''];
      const m = c.invMoney(p), rate = m.total ? Math.round(m.billed / m.total * 100) : null;
      // 2026-12-17 白石さん「ここもこだわろう」：未入力は注意書きを大きく出さず、控えめに「― ＋入れる場所」
      const money = p.contract == null ? ['お金', '—', null, '', `<a href="#/projects/${esc(code)}/invoice">契約金額を入れる</a>`, true]
        : ['お金', `請求 ${rate}%`, null, `契約 ${man(m.total)}・請求済み ${man(m.billed)}`];
      const sp = c.safetyProgress(c.safetyOf(code)), docLeft = sp.need - sp.sent;
      const docSub = [sp.need ? `${sp.need}件中 ${sp.sent}件 提出` : '', sp.back ? `差戻 ${sp.back}件` : '', sp.undecided ? `出すか未定 ${sp.undecided}件` : ''].filter(Boolean).join('・');
      const docs = ['書類', !sp.need ? '—' : docLeft > 0 ? `あと${docLeft}件` : 'そろった', null, docSub || '出す書類はまだ決まっていません', '', !sp.need];
      const today = peopleOn(t), named = today.filter(r => isName(r[1]));
      const ppl = ['今日の人', today.length ? `${today.length}人` : '—', null, named.length ? `${named.slice(0, 3).map(r => c.familyName(r[1])).join('・')}${named.length > 3 ? ` ほか${today.length - 3}人` : today.length > named.length ? ` ほか${today.length - named.length}人` : ''}` : today.length ? '協力会社' : '今日の配置は入っていません', '', !today.length];
      return [ppl, term, money, docs].map(([l, v, r, sub, html, dim]) => `<div class="${dim ? 'is-dim' : ''}"><span>${l}</span><b>${esc(v)}</b>${r == null ? '' : seam(r, `${l} ${r}%`)}<small>${html || esc(sub)}</small></div>`).join('');
    };
    const lv0 = live();
    const addr = p.address || '';
    const mapHref = p.mapUrl || (addr ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(addr)}` : '');
    const folder = p.folderId ? `https://drive.google.com/drive/folders/${encodeURIComponent(p.folderId)}` : '';
    // 段階（見積中〜工事完了）は帯の中に1回だけ。右の「変える」で進捗を直せる（下書き。台帳へはまだ）
    const steps = () => {
      const api = M.roomApi && M.roomApi.code === code ? M.roomApi : null;
      const st = (api && api.edited('status') ? p.status : lv0?.status || p.status) || '';
      const edit = api ? `<button type="button" class="nx-steps-edit" data-edit="status" data-code="${esc(code)}" aria-label="進捗を変える">変える</button>` : '';
      if (st === '失注') return `<div class="nx-steps-row"><span class="nx-tag-st">失注</span>${edit}</div>`;
      const list = (M.STATUSES || []).filter(s => s !== '失注'), cur = list.indexOf(st);
      return `<div class="nx-steps-row"><ol class="nx-steps" aria-label="進捗">${list.map((s, i) => `<li class="${i < cur ? 'is-done' : i === cur ? 'is-now' : ''}"${i === cur ? ' aria-current="step"' : ''}>${esc(s)}</li>`).join('')}</ol>${edit}</div>`;
    };
    const tagRow = `<div class="nx-tag">
        <p class="nx-tag-meta"><span class="nx-tag-co co-${esc(p.company)}">${esc(M.COMPANY[p.company] || '')}</span><span>${esc(p.code)}</span>${lv0 ? '<small class="nx-tag-live">本番の台帳</small>' : ''}</p>
        ${steps()}
        <dl class="nx-tag-dl"><div><dt>元請</dt><dd>${esc(lv0?.customer || p.customer || '—')}</dd></div><div><dt>担当</dt><dd>${esc(p.owner || '—')}</dd></div><div><dt>案件名</dt><dd>${esc(p.name || '—')}</dd></div><div><dt>場所</dt><dd>${mapHref ? `<a href="${esc(mapHref)}" target="_blank" rel="noopener">${esc(addr ? addr.replace(/^福岡県/, '') : '地図を開く')}</a>` : '—'}</dd></div></dl>
        <p class="nx-tag-acts">${folder ? `<a href="${esc(folder)}" target="_blank" rel="noopener">案件フォルダ</a>` : ''}<a href="#/projects/${esc(code)}/info">工事情報</a><a href="#/projects/${esc(code)}/material">材料</a></p>
      </div>`;
    cover.innerHTML = `${img ? `<img src="${esc(img)}" alt="">` : ''}<div class="nx-cover-body">${isRoom ? tagRow : ''}<div class="nx-cover-three is-four" id="nx-three">${meters()}</div></div>`;
    anchor.before(cover);
    main.classList.add('nx-has-cover');
    cover.addEventListener('click', e => { const ed = e.target.closest('[data-edit]'); if (ed && M.roomApi?.edit) M.roomApi.edit(ed); });
    if (isRoom) roomNow(p, code, peopleOn);
    // 書類・進捗・請求を変えたら、目盛りも変える
    const refresh = () => setTimeout(() => { const el = $('#nx-three'); if (el) el.innerHTML = meters(); }, 0);
    const sf = $('#safety', main);
    if (sf) {
      sf.addEventListener('click', refresh); sf.addEventListener('change', refresh);
      const tg = document.createElement('button');
      tg.type = 'button'; tg.className = 'nx-sf-toggle'; tg.setAttribute('aria-pressed', 'false'); tg.textContent = 'ボタンをすべて出す';
      tg.addEventListener('click', () => { const on = sf.classList.toggle('nx-all'); tg.setAttribute('aria-pressed', String(on)); tg.textContent = on ? 'ボタンをしぼる' : 'ボタンをすべて出す'; });
      sf.classList.add('nx-compact');
      sf.before(tg);
    }
  }


  // ===== 工事の概要：「今週の配置」と「現場の今」（2026-11-26 白石さん） =====
  // 現場の今＝この現場の LINE（本文の現場名、わからないときは送った人がその日いた現場）＋出面・加工・請求・書き込み・安全書類を、新しい順に1本で。ここ2週間
  let roomNowTimer = 0;
  function roomNow(p, code, peopleOn) {
    const api = M.roomApi;
    if (!api || api.code !== code) return;
    const t = todayISO(), keyOf = x => String(x || '').normalize('NFKC').replace(/\s/g, '');
    // 今週の配置：今日から7日。人ごとに、入る日に印
    const wk = $('#nx-week');
    if (wk) {
      const days = [...Array(7)].map((_, k) => { const dt = new Date(); dt.setDate(dt.getDate() + k); return isoOf(dt); });
      const byPerson = new Map();
      // 名前のない行（協力会社の「望 3」など）は会社ごとに1行にまとめ、その日の人数を数字で出す（2026-12-17）
      days.forEach((iso, k) => peopleOn(iso).forEach(r => { const named = isName(r[1]), key = named ? `${r[0]}|${r[1]}` : `co|${r[0]}`; if (!byPerson.has(key)) byPerson.set(key, { co: r[0], name: named ? r[1] : '', group: !named, on: Array(7).fill(0) }); byPerson.get(key).on[k] += 1; }));
      const list = [...byPerson.values()].sort((a, b) => (a.group - b.group) || (b.on.filter(Boolean).length - a.on.filter(Boolean).length));
      const counts = days.map(iso => peopleOn(iso).length);
      const off = days.map((iso, k) => !counts[k] && new Date(`${iso}T00:00:00`).getDay() === 0);
      const W = '日月火水木金土';
      wk.innerHTML = `<h2>今週の配置<small>${M.planLive?.state === 'ok' ? '本番の配置表' : '11/7 の写し'}</small></h2>
        ${list.length ? `<table class="nx-week-t"><thead><tr><th></th>${days.map((iso, k) => `<th class="${k === 0 ? 'is-today' : ''}${new Date(`${iso}T00:00:00`).getDay() === 0 ? ' is-sun' : ''}${off[k] ? ' is-off' : ''}"><b>${k === 0 ? '今日' : Number(iso.slice(8))}</b><small>${W[new Date(`${iso}T00:00:00`).getDay()]}</small></th>`).join('')}</tr></thead>
        <tbody>${list.slice(0, 14).map(x => `<tr class="${x.group ? 'is-co' : ''}"><th scope="row"><span>${esc(x.group ? x.co : x.name)}</span>${x.group ? '<small>協力会社</small>' : !['白石工業', '中嶋板金', '山下板金'].includes(x.co) ? `<small>${esc(x.co)}</small>` : ''}</th>${x.on.map((n, k) => `<td class="${k === 0 ? 'is-today' : ''}${off[k] ? ' is-off' : ''}">${!n ? '' : x.group ? `<em aria-label="${n}人">${n}</em>` : '<i aria-label="入る"></i>'}</td>`).join('')}</tr>`).join('')}</tbody>
        <tfoot><tr><th scope="row">人数</th>${counts.map((n, k) => `<td class="${k === 0 ? 'is-today' : ''}${off[k] ? ' is-off' : ''}">${n || ''}</td>`).join('')}</tr></tfoot></table>${list.length > 14 ? `<p class="room-more-text">ほか ${list.length - 14}人</p>` : ''}`
        : '<p class="room-empty">この7日の配置は入っていません。</p>'}
        <a class="room-more" href="#/plan">人員配置を開く</a>`;
    }
    // 現場の今
    const box = $('#nx-now-list'), st = $('#nx-now-st');
    if (!box) return;
    const since = Date.now() - 14 * 86400000;
    let lineMsgs = [], lineState = 'loading';
    const KIND = { line: 'LINE', talk: '書き込み', safety: '安全書類', demen: '出面', kako: '加工', bill: '請求', plan: '予定' };
    const draw = () => {
      const evs = api.events().filter(e => e.date && e.date <= t && Date.parse(`${e.date}T00:00:00`) >= since - 86400000)
        .map(e => ({ ...e, at: `${e.date} ${e.time || '00:00'}` }));
      const all = [...lineMsgs, ...evs].sort((a, b) => b.at.localeCompare(a.at)).slice(0, 80);
      if (st) st.textContent = lineState === 'ok' ? `LINE ${lineMsgs.length}件・ここ2週間` : lineState === 'none' ? 'LINE はこの画面では読めません' : lineState === 'error' ? 'LINE を読めませんでした' : 'LINE を読んでいます…';
      if (!all.length) { box.innerHTML = '<p class="room-empty">ここ2週間の動きはまだありません。</p>'; return; }
      let day = '';
      box.innerHTML = `<ol class="nx-now-river">${all.map(e => {
        const d0 = e.at.slice(0, 10), sep = d0 !== day ? `<li class="nx-now-day">${esc(api.dayText(d0))}</li>` : '';
        day = d0;
        const time = e.at.slice(11, 16) !== '00:00' ? e.at.slice(11, 16) : '';
        if (e.kind === 'line') {
          const br = s => esc(s).replace(/\n/g, '<br>'), ls = e.text.split('\n');
          const body = ls.length > 8 ? `${br(ls.slice(0, 6).join('\n'))}<details class="nx-now-more"><summary>続きを読む（${ls.length - 6}行）</summary>${br(ls.slice(6).join('\n'))}</details>` : br(e.text);
          return `${sep}<li class="nx-now-item k-line"><span class="nx-now-ic" aria-hidden="true">L</span><div><p class="nx-now-h"><b>${esc(e.who)}</b><small>LINE${time ? ` ${time}` : ''}${e.via === 'person' ? '・送った人の配置から' : ''}${e.cut ? `・ほか${e.cut}現場の分は省略` : ''}</small></p><p class="nx-now-bubble">${body}${e.photos ? `<span class="nx-now-ph">写真 ${e.photos}枚</span>` : ''}</p></div></li>`;
        }
        return `${sep}<li class="nx-now-item k-${e.kind}"><span class="nx-now-ic" aria-hidden="true">${esc((KIND[e.kind] || '・')[0])}</span><div><p class="nx-now-h"><b>${esc(e.title)}</b><small>${esc(KIND[e.kind] || '')}${time ? ` ${time}` : ''}</small>${e.href ? `<a href="${e.href}">開く</a>` : ''}</p>${e.text ? `<p class="nx-now-t">${esc(e.text)}</p>` : ''}</div></li>`;
      }).join('')}</ol>`;
    };
    api.onPost = draw;
    draw();
    // LINE：会話ログの最後から、2週間前に届くまでさかのぼる。この現場の話だけ
    const rows = new Map();
    let head = null, low = Infinity, high = 0;
    const parseAt = s => Date.parse(String(s).replace(/\//g, '-').replace(' ', 'T'));
    const siteNames = [p.site, p.name].filter(Boolean);
    const personSite = (who, iso) => {
      if (!who || OFFICE.has(who)) return '';
      const i = (M.plan.days || []).findIndex(dd => dd[0] === iso);
      if (i < 0) return '';
      const want = normKey(SENDER_TO_PLAN[who] || who), rs = M.plan.rows || [];
      let row = rs.find(r => normKey(r[1]) === want);
      if (!row) { const fam = rs.filter(r => r[1] && normKey(String(r[1]).split(/\s+/)[0]) === want); if (fam.length === 1) row = fam[0]; }
      return row ? row[2][i] : '';
    };
    // 「■現場A … ■現場B …」のように何現場ぶんもまとめた投稿は、見出し（1行目）とこの現場の段だけ残す（2026-12-17）
    const onlyThisSite = text => {
      const lines = String(text).split('\n'), mark = /^\s*[■□●◆◇▼▽★☆◎]/;
      const starts = lines.map((l, i) => mark.test(l) ? i : -1).filter(i => i >= 0);
      if (starts.length < 2) return { text };
      const blocks = starts.map((s, k) => lines.slice(s, k + 1 < starts.length ? starts[k + 1] : lines.length));
      const mine = blocks.filter(b => siteNames.some(n => siteScore(bigrams(b[0]), n) >= 0.4 || siteScore(bigrams(b.join('')), n) >= 0.6));
      if (!mine.length || mine.length === blocks.length) return { text };
      const top = lines.slice(0, starts[0]).join('\n').trim();
      return { text: [top, ...mine.map(b => b.join('\n').trim())].filter(Boolean).join('\n\n'), cut: blocks.length - mine.length };
    };
    const rebuild = () => {
      if (!head) return;
      const col = n => head.indexOf(n), iAt = col('受信日時'), iGroup = col('グループ名'), iWho = col('送信者名'), iKind = col('種類'), iText = col('本文'), iId = col('メッセージID');
      const msgs = [...rows.values()].filter(r => parseAt(r[iAt]) >= since && !LINE_SKIP_GROUP.test(String(r[iGroup] || '')))
        .map(r => ({ at: String(r[iAt]).replace(/\//g, '-'), who: String(r[iWho] || ''), kind: String(r[iKind] || ''), text: String(r[iText] || ''), group: String(r[iGroup] || ''), id: String(r[iId] || '') }))
        .filter((m, k, arr) => !m.id || arr.findIndex(x => x.id === m.id) === k) // 同じメッセージは1回だけ
        .sort((a, b) => a.at.localeCompare(b.at));
      const out = [];
      msgs.forEach(m => {
        if (m.kind === 'image') { const prev = out[out.length - 1]; if (prev && prev.who === m.who && Math.abs(parseAt(m.at) - parseAt(prev.at)) <= 180000) prev.photos = (prev.photos || 0) + 1; return; }
        if (m.kind !== 'text' || !m.text.trim()) return;
        const g = bigrams(m.text), byText = siteNames.some(n => siteScore(g, n) >= 0.4);
        const byPerson = !byText && keyOf(personSite(m.who, m.at.slice(0, 10))) === keyOf(p.site);
        if (byText || byPerson) out.push({ kind: 'line', at: m.at, who: m.who, ...(byText ? onlyThisSite(m.text) : { text: m.text }), via: byText ? 'text' : 'person', id: m.id });
      });
      lineMsgs = out;
    };
    const read = async (mcp, a, b, fresh) => {
      if (b < a) return;
      const r = await mcp.callTool('Google Sheets', 'get_values', { spreadsheetId: LINE_SS, range: `${LINE_SHEET}!A${a}:L${b}` }, { cache: fresh ? { refresh: true, staleTime: 50000, gcTime: 600000 } : { staleTime: 50000, gcTime: 600000 } });
      ((r && r.payload && r.payload.values) || []).forEach((row, k) => rows.set(a + k, row));
      low = Math.min(low, a); high = Math.max(high, b);
    };
    const load = async fresh => {
      try {
        const mcp = await Promise.resolve(sbMcp()).catch(() => null);
        if (!mcp) { lineState = 'none'; draw(); return; }
        const colA = await mcp.callTool('Google Sheets', 'get_values', { spreadsheetId: LINE_SS, range: `${LINE_SHEET}!A:A` }, { cache: fresh ? { refresh: true, staleTime: 50000, gcTime: 600000 } : { staleTime: 50000, gcTime: 600000 } });
        const n = Math.max(2, ((colA && colA.payload && colA.payload.values) || []).length);
        if (!head) {
          const h = await mcp.callTool('Google Sheets', 'get_values', { spreadsheetId: LINE_SS, range: `${LINE_SHEET}!A1:L1` }, { cache: { staleTime: 3600000, gcTime: 3600000 } });
          head = ((h && h.payload && h.payload.values) || [[]])[0].map(String);
          await read(mcp, Math.max(2, n - 800), n, fresh);
          const iAt = head.indexOf('受信日時');
          while (low > 2) { const o = rows.get(low); if (o && parseAt(o[iAt]) < since) break; await read(mcp, Math.max(2, low - 800), low - 1, false); }
        } else if (n >= high) await read(mcp, Math.max(2, high - 20), n, true);
        rebuild(); lineState = 'ok'; draw();
      } catch (e) { lineState = 'error'; draw(); }
    };
    load(false);
    clearInterval(roomNowTimer);
    roomNowTimer = setInterval(() => { if (!box.isConnected) { clearInterval(roomNowTimer); return; } if (!document.hidden) load(true); }, 60000);
  }

  // ===== E お金の流れを1本の帯で =====
  function enhanceBilling() {
    const sum = $('#bill-sum');
    if (!sum || $('.nx-river')) return;
    const ps = M.projects.filter(p => c.inCompany(p.company) && p.status !== '失注' && p.status !== '見積中' && p.status !== '見積完了');
    const withC = ps.filter(p => p.contract != null), noC = ps.length - withC.length;
    let total = 0, billed = 0, paid = 0;
    const byCustomer = new Map();
    withC.forEach(p => {
      const m = c.invMoney(p), pd = Math.min(m.billed, m.paid + p.bills.filter(b => b.billed && b.paid && !b.added).reduce((t, b) => t + (b.amount || 0), 0));
      total += m.total; billed += Math.min(m.billed, m.total); paid += pd;
      const k = p.customer || '（顧客なし）', v = byCustomer.get(k) || { total: 0, billed: 0, paid: 0 };
      v.total += m.total; v.billed += Math.min(m.billed, m.total); v.paid += pd; byCustomer.set(k, v);
    });
    const now = new Date(), close20 = new Date(now.getFullYear(), now.getMonth() + (now.getDate() > 20 ? 1 : 0), 20), days = Math.ceil((close20 - new Date(now.getFullYear(), now.getMonth(), now.getDate())) / 86400000);
    const bar = v => { const t = v.total || 1; return `<span class="nx-river-bar"><i class="s-paid" style="flex:${v.paid / t}"></i><i class="s-billed" style="flex:${(v.billed - v.paid) / t}"></i><i class="s-rest" style="flex:${Math.max(0, v.total - v.billed) / t}"></i></span>`; };
    const top = [...byCustomer].sort((a, b) => (b[1].total - b[1].billed) - (a[1].total - a[1].billed)).slice(0, 6);
    const sec = document.createElement('section');
    sec.className = 'nx-river'; sec.setAttribute('aria-label', 'お金の流れ');
    sec.innerHTML = `<header><h2>お金は今どこにあるか</h2><p>受注した工事 ${withC.length}件の契約 <b>${esc(man(total))}</b>${noC ? `<small>契約金額が入っていない ${noC}件は含みません</small>` : ''}</p><p class="nx-river-close">次の締めまで <b>${days}</b> 日</p></header>
      ${bar({ total, billed, paid })}
      <dl class="nx-river-key"><div class="s-paid"><dt>入った</dt><dd>${esc(man(paid))}</dd></div><div class="s-billed"><dt>請求した（入金待ち）</dt><dd>${esc(man(billed - paid))}</dd></div><div class="s-rest"><dt>まだ請求していない</dt><dd>${esc(man(Math.max(0, total - billed)))}</dd></div></dl>
      <details class="nx-river-by"><summary>元請ごとに見る（残りが大きい順に6社）</summary><ul>${top.map(([name, v]) => `<li><span>${esc(name)}</span>${bar(v)}<b>残り ${esc(man(Math.max(0, v.total - v.billed)))}</b></li>`).join('')}</ul></details>`;
    sum.before(sec);
  }

  // ===== C スマホは「わたしの今日」 =====
  const foremanOf = (site, rows, date) => {
    const log = (window.FOREMAN_LOG || []).filter(l => l[1] === site && l[0] <= date).sort((a, b) => b[0].localeCompare(a[0]));
    for (const l of log) { const hit = rows.find(r => { const [fam, giv = ''] = String(r[1]).split(/\s+/); return l[2] === fam || l[2] === `${fam}(${giv[0] || ''})`; }); if (hit) return hit[1]; }
    return '';
  };
  const mapLink = p => p?.mapUrl || (p?.address ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(p.address)}` : '');
  const drafts = () => c.readJson('demenDrafts', []);
  views.me = wrapNew('me', () => {
    const me = c.meName(), rows = planRows(), days = planDays(), i = dayIndex(), now = new Date();
    const hello = now.getHours() < 11 ? 'おはようございます' : now.getHours() < 18 ? 'おつかれさまです' : '今日もおつかれさまでした';
    if (!me) {
      page('わたしの今日', '', `<div class="nx-me"><button type="button" class="pp-pick" id="nx-pick"><b>名前を選ぶ</b><span>自分の今日の現場がここに出ます</span></button></div>`);
      $('#nx-pick').addEventListener('click', c.chooseMe);
      return;
    }
    const row = rows.find(r => r[1] === me), site = row && i >= 0 ? row[2][i] : '', note = row && i >= 0 ? row[3]?.[i] || '' : '';
    const p = site ? c.findProject(site) : null, mates = site ? rows.filter(r => r[2][i] === site && r !== row) : [];
    const named = mates.filter(r => isName(r[1])), others = mates.length - named.length;
    const fm = site ? foremanOf(site, [row, ...named], todayISO()) : '';
    const img = coverOf(p), link = mapLink(p);
    const week = row && i >= 0 ? days.slice(i + 1, i + 7).map(([date, wd], k) => ({ date, wd, site: row[2][i + 1 + k] || '', note: row[3]?.[i + 1 + k] || '' })) : [];
    const myDrafts = drafts().filter(x => x.by === me);
    const asks = c.openAskCount();
    page('わたしの今日', '', `<div class="nx-me">
      <p class="nx-me-hello">${esc(hello)}、${esc(c.familyName(me))}さん<button type="button" class="pp-link" id="nx-pick">切り替え</button></p>
      <section class="nx-me-card${img ? ' has-img' : ''}">${img ? `<img src="${esc(img)}" alt="">` : ''}
        <div class="nx-me-in"><p class="nx-me-date">${now.getMonth() + 1}/${now.getDate()}<small>${'日月火水木金土'[now.getDay()]}曜日</small></p>
        ${site ? `<h2>${esc(site)}</h2>${fm ? `<p class="nx-me-fm">${fm === me ? 'あなたが職長です' : `職長 ${esc(c.familyName(fm))}`}</p>` : ''}
          <p class="nx-me-mates">${named.length || others ? `いっしょに入る人　${named.map(r => esc(c.familyName(r[1]))).join('、')}${others ? `${named.length ? '、' : ''}協力 ${others}人` : ''}` : '今日は1人です'}</p>
          ${p?.address ? `<p class="nx-me-addr">${esc(p.address)}</p>` : ''}`
          : `<h2 class="is-off">${esc(note || (row ? '今日の予定は入っていません' : '配置表に名前がありません'))}</h2>`}</div>
      </section>
      ${site ? `<div class="nx-me-acts"><button type="button" class="nx-big is-main" id="nx-report">出面を報告する</button>
        ${link ? `<a class="nx-big" href="${esc(link)}" target="_blank" rel="noopener">地図を開く</a>` : ''}
        <a class="nx-big nx-me-open" href="${esc(c.siteHref(site))}">現場の部屋</a></div>` : ''}
      ${myDrafts.length ? `<p class="nx-me-draft">出面の下書き ${myDrafts.length}件（まだ送っていません。送信は LINE とつないだあとです）</p>` : ''}
      <section class="pp-sec"><h2>これからの予定</h2>${week.length ? `<ul class="nx-me-week">${week.map(w => `<li class="${w.wd === '日' ? 'is-sun' : ''}"><b>${Number(w.date.slice(8))}<small>${esc(w.wd)}</small></b><span class="${w.site ? '' : 'is-off'}">${esc(w.site || w.note || '—')}</span></li>`).join('')}</ul>` : '<p class="ask-empty">予定はありません</p>'}</section>
      <section class="pp-sec"><h2>ほかにやること</h2><ul class="nx-me-links"><li><a href="#/alcohol"><span>アルコールチェック</span><b>開く</b></a></li><li><a href="#/plan"><span>みんなの予定</span><b>開く</b></a></li></ul></section>
    </div>`);
    $('#nx-pick').addEventListener('click', c.chooseMe);
    $('#nx-report')?.addEventListener('click', () => openReport({ site, me, named, mates, p }));
  });
  // 出面の報告：予定から先に埋めておき、ちがう所だけ直す。今は下書きとしてこのブラウザに残すだけ
  function openReport({ site, me, named, mates }) {
    let dlg = $('#nx-report-dlg');
    if (!dlg) { dlg = document.createElement('dialog'); dlg.id = 'nx-report-dlg'; dlg.className = 'nx-sheet'; dlg.setAttribute('aria-labelledby', 'nx-rep-title'); document.body.append(dlg); }
    const own = [me, ...named.filter(r => /白石工業|中嶋板金|山下板金/.test(r[0])).map(r => r[1])];
    const partners = new Map();
    mates.filter(r => !/白石工業|中嶋板金|山下板金/.test(r[0])).forEach(r => partners.set(r[0], (partners.get(r[0]) || 0) + 1));
    const st = { own: Object.fromEntries(own.map(n => [n, 1])), partner: Object.fromEntries(partners), ot: 0, cars: 1, unic: false, memo: '', photos: 0 };
    const step = (key, label, v, unit, by) => `<div class="nx-step"><span>${esc(label)}</span><div><button type="button" data-step="${esc(key)}" data-by="${-by}" aria-label="${esc(label)}を減らす">−</button><output>${v}<small>${unit}</small></output><button type="button" data-step="${esc(key)}" data-by="${by}" aria-label="${esc(label)}を増やす">＋</button></div></div>`;
    const draw = () => {
      const ownSum = Object.values(st.own).reduce((a, b) => a + b, 0), pSum = Object.values(st.partner).reduce((a, b) => a + b, 0);
      dlg.innerHTML = `<header><h2 id="nx-rep-title">出面の報告</h2><button type="button" class="nx-sheet-x" data-close aria-label="閉じる">×</button></header>
        <p class="nx-rep-site"><b>${esc(site)}</b><small>${md(todayISO())}　配置表の予定を入れてあります。ちがう所だけ直してください</small></p>
        <h3>自社<small>${ownSum} 人工</small></h3>
        <div class="nx-rep-people">${Object.entries(st.own).map(([n, v]) => `<button type="button" data-own="${esc(n)}" class="v-${String(v).replace('.', '')}" aria-label="${esc(n)} ${v}人工。押すと変わります">${esc(c.familyName(n))}<b>${v === 0 ? '休み' : v}</b></button>`).join('')}</div>
        <p class="nx-rep-hint">名前を押すと 1 → 0.5 → 休み と変わります</p>
        ${partners.size ? `<h3>協力会社<small>${pSum} 人</small></h3>${Object.entries(st.partner).map(([n, v]) => step(`p:${n}`, n, v, '人', 1)).join('')}` : ''}
        <h3>そのほか</h3>
        ${step('ot', '残業（合計）', st.ot, '分', 30)}${step('cars', '車', st.cars, '台', 1)}
        <label class="nx-rep-check"><input type="checkbox" id="nx-rep-unic" ${st.unic ? 'checked' : ''}>ユニックを使った</label>
        <label class="nx-rep-file">写真を選ぶ<input type="file" id="nx-rep-photo" accept="image/*" multiple><span>${st.photos ? `${st.photos}枚` : '未選択'}</span></label>
        <label class="nx-rep-memo">メモ<textarea id="nx-rep-memo" rows="2" placeholder="雨で午後中止、など">${esc(st.memo)}</textarea></label>
        <footer><button type="button" class="nx-big is-main" data-save>下書きに保存</button><small>まだ送信はされません。事務への送信は LINE とつないだあとです</small></footer>`;
    };
    draw();
    dlg.onclick = e => {
      if (e.target === dlg || e.target.closest('[data-close]')) return dlg.close();
      const o = e.target.closest('[data-own]');
      if (o) { const n = o.dataset.own; st.memo = $('#nx-rep-memo').value; st.own[n] = st.own[n] === 1 ? 0.5 : st.own[n] === 0.5 ? 0 : 1; draw(); dlg.querySelector(`[data-own="${CSS.escape(n)}"]`)?.focus(); return; }
      const s = e.target.closest('[data-step]');
      if (s) { const k = s.dataset.step, by = Number(s.dataset.by); st.memo = $('#nx-rep-memo').value; if (k.startsWith('p:')) st.partner[k.slice(2)] = Math.max(0, st.partner[k.slice(2)] + by); else st[k] = Math.max(0, st[k] + by); draw(); dlg.querySelector(`[data-step="${CSS.escape(k)}"][data-by="${by}"]`)?.focus(); return; }
      if (e.target.closest('[data-save]')) {
        st.memo = $('#nx-rep-memo').value; st.unic = $('#nx-rep-unic').checked;
        store.set('demenDrafts', JSON.stringify([...drafts(), { at: stamp(), by: me, site, ...st }]));
        dlg.close(); live.textContent = '出面を下書きに保存しました'; c.route(false);
      }
    };
    dlg.onchange = e => { if (e.target.id === 'nx-rep-photo') { st.photos = e.target.files.length; st.memo = $('#nx-rep-memo').value; draw(); } if (e.target.id === 'nx-rep-unic') st.unic = e.target.checked; };
    dlg.showModal();
  }
  // 画面の下のメニュー（スマホだけ）
  const tabs = document.createElement('nav');
  tabs.className = 'nx-tabs'; tabs.setAttribute('aria-label', 'よく使う画面');
  const ic = d2 => `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d2}</svg>`;
  tabs.innerHTML = `<a href="#/me" data-tab="me">${ic('<circle cx="12" cy="8" r="3.500"/><path d="M5 20c.700-4 3.500-6 7-6s6.300 2 7 6"/>')}<span>今日</span></a>
    <a href="#/" data-tab="home">${ic('<path d="M9 4 3.500 6v14L9 18l6 2 5.500-2V4L15 6z"/><path d="M9 4v14"/><path d="M15 6v14"/>')}<span>地図</span></a>
    <button type="button" data-tab="search">${ic('<circle cx="10.500" cy="10.500" r="6.500"/><path d="m15.500 15.500 5 5"/>')}<span>探す</span></button>
    <button type="button" data-tab="menu">${ic('<path d="M4 7h16"/><path d="M4 12h16"/><path d="M4 17h16"/>')}<span>メニュー</span></button>`;
  document.body.append(tabs);
  tabs.addEventListener('click', e => { const b = e.target.closest('button[data-tab]'); if (!b) return; if (b.dataset.tab === 'search') $('#search-open').click(); else $('#menu').click(); });
  function markTabs() { const v = document.body.dataset.view; tabs.querySelectorAll('a[data-tab]').forEach(a => { const on = a.dataset.tab === v || (a.dataset.tab === 'sabaku' && v === 'checks'); if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); }); c.drawNavCount(); }
  // スマホで最初に開いたときは「わたしの今日」から
  // （「地図」を開いたまま読み込み直したときは、地図のままにする）
  if (c.isNarrow() && (!location.hash || location.hash === '#')) history.replaceState(null, '', '#/me');

  // ===== H 「探す」から、そのまま操作 =====
  const NEXT_STATUS = { 契約確定: '準備中', 準備中: '工事中', 工事中: '工事完了' };
  const QUESTIONS = [
    ['今日はどこに何人出ている？', '今日 現場 人数 どこ 誰'], ['明日はどこに何人の予定？', '明日 予定 現場 人数'], ['出面があるのに、まだ請求していない工事は？', '未請求 人工 請求していない 出面'],
    ['工期を過ぎている工事は？', '工期 遅れ 過ぎ 超過'], ['契約金額が入っていない工事は？', '契約金額 空 未入力 金額'], ['次の締めまであと何日？', '締め 20日 いつ'],
    ['確認が必要なものは何件？', '確認 質問 残り'], ['安全書類が残っている工事は？', '安全書類 残り 提出'], ['入金待ちはいくら？', '入金待ち 入金 未入金'],
  ];
  c.searchExtra = add => {
    add('操作', '確認を1件ずつさばく', `のこり ${c.openAskCount()}件`, '#/sabaku', 'かくにん さばく 質問');
    add('操作', 'わたしの今日を開く', '', '#/me', 'きょう 自分 予定');
    add('操作', '表示の色を切り替える', '明るい表示／ダーク表示', '#/act/theme', 'ダーク ライト テーマ 色');
    add('操作', '名前を切り替える', c.meName() ? `今は ${c.meName()}` : 'まだ選んでいません', '#/act/me', 'ログイン 自分 名前');
    add('操作', '入金待ちの請求書を見る', '', '#/act/billing/wait', '請求 入金');
    M.projects.filter(p => c.inCompany(p.company) && NEXT_STATUS[p.status]).forEach(p => add('操作', `${p.site || p.code} を「${NEXT_STATUS[p.status]}」にする`, `今は ${p.status}。下書きとして変わります`, `#/act/status/${p.code}/${encodeURIComponent(NEXT_STATUS[p.status])}`, `${p.code} ${p.customer} 進捗 変える しんちょく`));
    // 「しろに聞く」はいったん出さない（2026-11-26 白石さん：あとで）。ページは残している
    // QUESTIONS.forEach(([q, words]) => add('しろに聞く', q, '', `#/shiro?q=${encodeURIComponent(q)}`, words));
  };
  c.searchEmpty = pool => { const recent = c.readJson('recentRooms', []).map(code => pool.find(i => i.href === `#/projects/${code}`)).filter(Boolean); return [...(recent.length ? [['最近開いた工事', recent.slice(0, 5)]] : []), ['操作', pool.filter(i => i.group === '操作').slice(0, 3)]]; };
  views.act = function ([kind, a, b]) {
    let to = '#/';
    if (kind === 'theme') { $('#theme-toggle').click(); to = sessionStorage.getItem('nxPrev') || '#/'; }
    else if (kind === 'me') { to = sessionStorage.getItem('nxPrev') || '#/'; setTimeout(c.chooseMe, 50); }
    else if (kind === 'billing') { store.set('billingMode', a); to = '#/billing'; }
    else if (kind === 'status') { const p = M.byCode[a]; if (p && c.commitEdit(p, 'status', b, `cmd-${Date.now()}`) !== false) { c.saveEdits(); live.textContent = `${p.site}を${b}にしました（下書き）`; flash(`${p.site || p.code} を「${b}」にしました。下書きです。戻すときは工事の一覧から`); } to = `#/projects/${a}`; }
    location.replace(to);
  };
  // 今いる画面を覚えておく（操作のあとに戻るため）
  window.addEventListener('hashchange', e => { try { const old = new URL(e.oldURL).hash; if (old && !old.startsWith('#/act')) sessionStorage.setItem('nxPrev', old); } catch { /* 覚えられなくても動く */ } });
  // 操作の結果を、画面の下に出す。自分で閉じるまで消えない
  function flash(text) {
    let el = $('#nx-flash');
    if (!el) { el = document.createElement('div'); el.id = 'nx-flash'; el.className = 'nx-flash'; el.setAttribute('role', 'status'); document.body.append(el); }
    el.innerHTML = `<span>${esc(text)}</span><button type="button" aria-label="閉じる">×</button>`;
    el.hidden = false;
    el.querySelector('button').onclick = () => { el.hidden = true; };
  }

  // ===== J しろ（AI）に聞く：今は決まった質問に、データから答える見本 =====
  const answerOf = text => {
    const t = c.normText(text), ps = M.projects.filter(p => c.inCompany(p.company)), today = todayISO();
    const sitesAt = i => { const mp = new Map(); planRows().forEach(r => { const s = r[2][i]; if (s) mp.set(s, (mp.get(s) || 0) + 1); }); return [...mp].sort((a, b) => b[1] - a[1]); };
    const link = p => [p.site || p.code, `#/projects/${p.code}`];
    const i = dayIndex();
    // 人の名前が入っていれば、その人の予定
    const person = planRows().find(r => isName(r[1]) && t.includes(c.normText(c.familyName(r[1]))));
    if (person && i >= 0 && /どこ|予定|いつ/.test(text)) {
      const days = planDays().slice(i, i + 7).map(([date, wd], k) => [`${md(date)}（${wd}）　${person[2][i + k] || person[3]?.[i + k] || '予定なし'}`, person[2][i + k] ? c.siteHref(person[2][i + k]) : '']);
      return { big: person[2][i] || '今日は予定なし', text: `${person[1]}さんの今日からの予定です。`, list: days, src: '人員配置表' };
    }
    if (/明日/.test(text)) { if (i < 0 || !planDays()[i + 1]) return { text: '配置表に明日の分がありません。', src: '人員配置表' }; const s = sitesAt(i + 1); return { big: `${s.length} 現場・${s.reduce((a, x) => a + x[1], 0)} 人`, text: '明日の予定です。', list: s.map(([n, k]) => [`${n}　${k}人`, c.siteHref(n)]), src: `人員配置表（${md(planDays()[i + 1][0])}）` }; }
    if (/未請求|請求していない|請求してない/.test(text)) {
      const list = ps.filter(p => p.reports.some(r => !r.isTest) && !c.invoicesOf(p.code).some(x => x.status !== 'cancelled') && !p.bills.some(b => b.billed)).map(p => [p, p.reports.filter(r => !r.isTest).reduce((a, r) => a + r.own + r.partner, 0)]).sort((a, b) => b[1] - a[1]);
      return { big: `${num(list.reduce((a, x) => a + x[1], 0))} 人工`, text: `出面があるのに、請求がまだ入っていない工事が ${list.length}件あります。`, list: list.map(([p, n]) => [`${p.site}　${num(n)}人工`, `#/projects/${p.code}/invoice`]), src: '出面の報告、請求の記録、請求書' };
    }
    if (/工期|遅れ|過ぎ|超過/.test(text)) { const list = ps.filter(p => p.status === '工事中' && p.end && p.end < today); return { big: `${list.length} 件`, text: '進捗が「工事中」のまま、工期の終わりを過ぎている工事です。入力もれか、本当に延びているかは分かりません。', list: list.map(p => [`${p.site}　${d(p.end)}まで`, `#/projects/${p.code}`]), src: '工事台帳（進捗、工期）' }; }
    if (/契約金額|金額が|金額の/.test(text)) { const list = ps.filter(p => ['工事中', '工事完了', '契約確定'].includes(p.status) && p.contract == null); return { big: `${list.length} 件`, text: '受注したあとなのに、契約金額が空の工事です。', list: list.slice(0, 12).map(link), more: list.length > 12 ? `ほか ${list.length - 12}件` : '', src: '工事台帳（進捗、契約金額）' }; }
    if (/締め/.test(text)) { const n = new Date(), cl = new Date(n.getFullYear(), n.getMonth() + (n.getDate() > 20 ? 1 : 0), 20); return { big: `あと ${Math.ceil((cl - new Date(n.getFullYear(), n.getMonth(), n.getDate())) / 86400000)} 日`, text: `次の20日締めは ${cl.getMonth() + 1}月20日です。元請ごとの締め日は顧客リストにあります。`, list: [['請求を開く', '#/billing']], src: '今日の日付' }; }
    if (/安全書類/.test(text)) { const list = ps.filter(p => ['工事中', '準備中', '契約確定'].includes(p.status)).map(p => [p, c.safetyProgress(c.safetyOf(p.code))]).filter(x => !x[1].done); return { big: `${list.length} 件`, text: '安全書類がまだ残っている、動いている工事です。', list: list.slice(0, 12).map(([p, s]) => [`${p.site}　${s.sent}/${s.need} 提出`, `#/projects/${p.code}`]), more: list.length > 12 ? `ほか ${list.length - 12}件` : '', src: '安全書類の記録（このブラウザ）' }; }
    if (/入金/.test(text)) { let wait = 0; const list = []; ps.forEach(p => { const m = c.invMoney(p), w = m.billed - m.paid - p.bills.filter(b => b.billed && b.paid && !b.added).reduce((a, b) => a + (b.amount || 0), 0); if (w > 0) { wait += w; list.push([p, w]); } }); return { big: man(wait), text: `請求したあと、まだ入金の記録がない工事が ${list.length}件あります（税抜の金額）。`, list: list.sort((a, b) => b[1] - a[1]).slice(0, 10).map(([p, w]) => [`${p.site}　${man(w)}`, `#/projects/${p.code}/invoice`]), src: '請求の記録、請求書' }; }
    if (/確認|質問/.test(text)) { const open = c.allAsks().filter(a => !c.askAnswers[a.id]); return { big: `${open.length} 件`, text: '答えを待っている質問です。', list: c.ASK_TOPICS.map(tp => [tp, open.filter(a => a.topic === tp).length]).filter(x => x[1]).map(([tp, n]) => [`${tp}について　${n}件`, `#/sabaku?topic=${encodeURIComponent(tp)}`]), src: '確認が必要' }; }
    if (/今日|どこ|何人|誰/.test(text)) { if (i < 0) return { text: '配置表に今日の分がありません。', src: '人員配置表' }; const s = sitesAt(i); return { big: `${s.length} 現場・${s.reduce((a, x) => a + x[1], 0)} 人`, text: '今日の配置です。', list: s.map(([n, k]) => [`${n}　${k}人`, c.siteHref(n)]), src: `人員配置表（${md(today)}）` }; }
    return null;
  };
  views.shiro = wrapNew('shiro', (_, query = {}) => {
    page('しろに聞く', '', `<div class="nx-shiro">
      <p class="nx-shiro-note"><span class="dads-chip-label" data-style="outlined" data-color="gray">見本</span> 今は、下の決まった質問に、画面のデータから答えます。自由な言葉で聞ける本物のAIは、連携のあとです。</p>
      <form class="nx-shiro-form" id="nx-shiro-form"><input id="nx-shiro-q" type="text" placeholder="例：今日はどこに何人出ている？" aria-label="しろに聞く" autocomplete="off"><button type="submit">聞く</button></form>
      <div class="nx-shiro-chips" id="nx-shiro-chips">${QUESTIONS.map(([q]) => `<button type="button">${esc(q)}</button>`).join('')}</div>
      <div class="nx-shiro-log" id="nx-shiro-log" aria-live="polite"></div></div>`);
    const log = $('#nx-shiro-log');
    const ask = q => {
      const a = answerOf(q);
      const el = document.createElement('article');
      el.className = 'nx-shiro-qa';
      el.innerHTML = `<p class="nx-shiro-q">${esc(q)}</p><div class="nx-shiro-a">${a ? `${a.big ? `<b>${esc(a.big)}</b>` : ''}<p>${esc(a.text)}</p>${a.list?.length ? `<ul>${a.list.map(([l, h]) => `<li>${h ? `<a href="${esc(h)}">${esc(l)}</a>` : esc(l)}</li>`).join('')}</ul>` : ''}${a.more ? `<p>${esc(a.more)}</p>` : ''}<p class="nx-shiro-src">出どころ：${esc(a.src)}</p>` : `<p>この質問には、まだ答えられません。下のような聞き方なら答えられます。</p><ul>${QUESTIONS.slice(0, 4).map(([x]) => `<li>${esc(x)}</li>`).join('')}</ul>`}</div>`;
      log.prepend(el);
    };
    $('#nx-shiro-form').addEventListener('submit', e => { e.preventDefault(); const inp = $('#nx-shiro-q'), q = inp.value.trim(); if (!q) return inp.focus(); ask(q); inp.value = ''; });
    $('#nx-shiro-chips').addEventListener('click', e => { const b = e.target.closest('button'); if (b) ask(b.textContent); });
    if (query.q) ask(query.q);
  });

  // ===== 画面に入ったときの動き：数字が数え上がり、カードが順に立ち上がる（1回だけ。動きを減らす設定では出さない） =====
  let booted = false, enterTimer = 0;
  const motionOk = () => !calm && document.visibilityState === 'visible' && store.get('noMotion') !== '1';
  function countUp(el) {
    const node = el.firstChild;
    if (!node || node.nodeType !== 3) return;
    const m = /^(\s*)(-?[\d,]+(?:\.\d+)?)([\s\S]*)$/.exec(node.nodeValue);
    if (!m) return;
    const end = Number(m[2].replace(/,/g, '')), full = node.nodeValue;
    if (!Number.isFinite(end) || Math.abs(end) < 3) return;
    const dec = (m[2].split('.')[1] || '').length, comma = m[2].includes(','), t0 = performance.now(), dur = 520;
    const fmt = v => { const s = v.toFixed(dec); return comma ? Number(s).toLocaleString('ja-JP', { minimumFractionDigits: dec, maximumFractionDigits: dec }) : s; };
    const tick = now => {
      if (!node.isConnected) return;
      const k = Math.min(1, (now - t0) / dur), e = 1 - Math.pow(1 - k, 3);
      node.nodeValue = k >= 1 ? full : m[1] + fmt(end * e) + m[3];
      if (k < 1) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }
  function enter() {
    booted = true;
    if (!motionOk()) return;
    main.classList.add('nx-enter');
    clearTimeout(enterTimer);
    enterTimer = setTimeout(() => main.classList.remove('nx-enter'), 900);
    main.querySelectorAll('.ask-tile b, .kb-sum b, .h-kpi dd, .nx-river-key dd, .task b, .nx-sb-top b, .h-steps b, .nx-cover-three b').forEach(countUp);
  }

  // ===== 表をスプレッドシートの手触りに：セルの枠、範囲の選択、矢印キー、コピー、合計の表示 =====
  // 対象は共通の表（工事、請求、出面、加工、勤怠 など）。直せるセルの編集そのものは、もとの仕組みのまま
  const GRID = 'table.dads-table__table';
  let sel = null, gridDrag = false;
  const gridBar = document.createElement('div');
  gridBar.className = 'nx-gridbar'; gridBar.hidden = true; gridBar.setAttribute('role', 'status');
  document.body.append(gridBar);
  const gridCell = el => { const cell = el?.closest?.('td, th'); return cell && cell.parentElement?.parentElement?.tagName === 'TBODY' && cell.closest(GRID) ? cell : null; };
  const posOf = cell => [cell.parentElement.sectionRowIndex, cell.cellIndex];
  const cellAt = (t, r, col) => t?.tBodies[0]?.rows[r]?.cells[col] || null;
  const numOf = text => { const s = text.replace(/[,，¥円人件日台枚社hH分%\s]/g, ''); return /^-?\d+(\.\d+)?$/.test(s) ? Number(s) : null; };
  const rangeOf = () => ({ r1: Math.min(sel.a[0], sel.b[0]), r2: Math.max(sel.a[0], sel.b[0]), c1: Math.min(sel.a[1], sel.b[1]), c2: Math.max(sel.a[1], sel.b[1]) });
  let painting = false;
  function paintGrid() {
    painting = true;
    document.querySelectorAll('.nx-sel, .nx-cur').forEach(x => x.classList.remove('nx-sel', 'nx-cur'));
    const t = main.querySelector(GRID);
    gridBar.hidden = true;
    if (sel && t) {
      const { r1, r2, c1, c2 } = rangeOf(), multi = r1 !== r2 || c1 !== c2, vals = [];
      for (let r = r1; r <= r2; r++) for (let col = c1; col <= c2; col++) { const cell = cellAt(t, r, col); if (!cell) continue; if (multi) cell.classList.add('nx-sel'); vals.push(cell.innerText.trim()); }
      cellAt(t, sel.b[0], sel.b[1])?.classList.add('nx-cur');
      if (multi) {
        const nums = vals.map(numOf).filter(v => v != null), sum = nums.reduce((a, b) => a + b, 0), f = v => (Math.round(v * 100) / 100).toLocaleString('ja-JP');
        gridBar.innerHTML = `<span>選択 <b>${vals.length}</b> セル</span>${nums.length ? `<span>合計 <b>${f(sum)}</b></span><span>平均 <b>${f(sum / nums.length)}</b></span><span>数字 <b>${nums.length}</b> 個</span>` : ''}<span class="nx-gridbar-tip">Ctrl＋C でコピー</span>`;
        gridBar.hidden = false;
      }
    }
    requestAnimationFrame(() => { painting = false; });
  }
  const focusCell = cell => { const inner = cell.querySelector('[data-edit]'); if (inner) inner.focus(); else { cell.tabIndex = -1; cell.focus({ preventScroll: true }); } cell.scrollIntoView({ block: 'nearest', inline: 'nearest' }); };
  main.addEventListener('pointerdown', e => {
    if (e.button !== 0) return;
    const cell = gridCell(e.target);
    if (!cell) { if (sel && !e.target.closest('.nx-gridbar')) { sel = null; paintGrid(); } return; }
    const pos = posOf(cell);
    if (e.shiftKey && sel) { sel.b = pos; e.preventDefault(); } else sel = { a: pos, b: pos };
    if (!e.target.closest('a, button, input, select, textarea, label')) cell.tabIndex = -1; // 押すとこのセルにフォーカスが入り、矢印キーが使える
    gridDrag = true;
    paintGrid();
  });
  main.addEventListener('pointerover', e => {
    if (!gridDrag || !sel || !(e.buttons & 1)) return;
    const cell = gridCell(e.target);
    if (!cell) return;
    const pos = posOf(cell);
    if (pos[0] === sel.b[0] && pos[1] === sel.b[1]) return;
    sel.b = pos; main.classList.add('nx-drag'); getSelection()?.removeAllRanges(); paintGrid();
  });
  window.addEventListener('pointerup', () => { gridDrag = false; main.classList.remove('nx-drag'); });
  main.addEventListener('focusin', e => { const cell = gridCell(e.target); if (!cell || gridDrag || e.target === cell) return; const pos = posOf(cell); if (!sel || sel.b[0] !== pos[0] || sel.b[1] !== pos[1]) { sel = { a: pos, b: pos }; paintGrid(); } });
  // 矢印キーは、直せるセルでも読むだけのセルでも同じように隣へ動く（もとの仕組みより先に受ける）
  main.addEventListener('keydown', e => {
    if (e.isComposing || e.altKey) return;
    const cell = gridCell(e.target);
    if (!cell || e.target.matches('input, select, textarea')) return;
    const t = cell.closest(GRID), rows = t.tBodies[0].rows;
    if (!sel) sel = { a: posOf(cell), b: posOf(cell) };
    const move = (dr, dc, extend) => {
      let [r, col] = sel.b;
      r = Math.max(0, Math.min(rows.length - 1, r + dr));
      col = Math.max(0, Math.min(rows[r].cells.length - 1, col + dc));
      if (extend) sel.b = [r, col]; else sel = { a: [r, col], b: [r, col] };
      e.preventDefault(); e.stopPropagation();
      const next = cellAt(t, r, col);
      if (next) { if (extend) { next.tabIndex = -1; next.focus({ preventScroll: true }); next.scrollIntoView({ block: 'nearest', inline: 'nearest' }); } else focusCell(next); }
      paintGrid();
    };
    const ctrl = e.ctrlKey || e.metaKey;
    if (e.key === 'ArrowUp') return move(ctrl ? -1e6 : -1, 0, e.shiftKey);
    if (e.key === 'ArrowDown') return move(ctrl ? 1e6 : 1, 0, e.shiftKey);
    if (e.key === 'ArrowLeft') return move(0, ctrl ? -1e6 : -1, e.shiftKey);
    if (e.key === 'ArrowRight') return move(0, ctrl ? 1e6 : 1, e.shiftKey);
    if (e.key === 'Home') return move(0, -1e6, e.shiftKey);
    if (e.key === 'End') return move(0, 1e6, e.shiftKey);
    if (ctrl && e.key.toLowerCase() === 'a') { e.preventDefault(); e.stopPropagation(); sel = { a: [0, 0], b: [rows.length - 1, rows[rows.length - 1].cells.length - 1] }; paintGrid(); return; }
    if (e.key === 'Escape' && sel && (sel.a[0] !== sel.b[0] || sel.a[1] !== sel.b[1])) { sel = { a: sel.b, b: sel.b }; paintGrid(); return; }
    // 読むだけのセルで Enter：リンクがあれば開き、なければ下へ
    if (e.key === 'Enter' && e.target === cell) { const a = cell.querySelector('a, button'); if (a) { e.preventDefault(); a.click(); } else move(e.shiftKey ? -1 : 1, 0, false); }
  }, true);
  document.addEventListener('copy', e => {
    if (!sel || String(getSelection())) return;
    const t = main.querySelector(GRID);
    if (!t || !gridCell(document.activeElement)) return;
    const { r1, r2, c1, c2 } = rangeOf(), multi = r1 !== r2 || c1 !== c2;
    if (!multi && document.activeElement.matches('[data-edit]')) return; // 直せるセル1つは、もとの仕組みが生の値をコピーする
    const lines = [];
    for (let r = r1; r <= r2; r++) { const line = []; for (let col = c1; col <= c2; col++) { const txt = (cellAt(t, r, col)?.innerText || '').replace(/\s*\n\s*/g, ' ').trim(), n = /[円]$/.test(txt) ? numOf(txt) : null; line.push(n != null ? String(n) : txt === '—' ? '' : txt); } lines.push(line.join('\t')); }
    e.preventDefault(); e.stopPropagation();
    // 金額は「円」とカンマを外して、貼った先で数字として計算できるようにする
    e.clipboardData.setData('text/plain', lines.join('\n'));
    live.textContent = `${(r2 - r1 + 1) * (c2 - c1 + 1)}セルをコピーしました。スプレッドシートにそのまま貼れます`;
    const tip = gridBar.querySelector('.nx-gridbar-tip');
    if (tip) { tip.textContent = 'コピーしました'; tip.classList.add('is-done'); } else { gridBar.innerHTML = '<span class="nx-gridbar-tip is-done">コピーしました</span>'; gridBar.hidden = false; setTimeout(() => { if (!sel || (sel.a[0] === sel.b[0] && sel.a[1] === sel.b[1])) gridBar.hidden = true; }, 1600); }
  }, true);
  // 並べ替えや編集で表が作り直されても、選んだ場所を保つ
  new MutationObserver(() => { if (sel && !painting) requestAnimationFrame(paintGrid); }).observe(main, { childList: true, subtree: true });
  window.addEventListener('hashchange', () => { sel = null; gridBar.hidden = true; });
  // マスタの表は、もとから範囲の選択・コピー・貼り付けができる。同じ「合計の表示」だけを足す
  const masterBar = () => requestAnimationFrame(() => {
    if (!main.querySelector('.ms-grid')) return;
    const cells = [...main.querySelectorAll('.ms-grid td.is-sel')];
    if (cells.length < 2) { gridBar.hidden = true; return; }
    const nums = cells.map(x => numOf(x.innerText.trim())).filter(v => v != null), sum = nums.reduce((a, b) => a + b, 0), f = v => (Math.round(v * 100) / 100).toLocaleString('ja-JP');
    gridBar.innerHTML = `<span>選択 <b>${cells.length}</b> セル</span>${nums.length ? `<span>合計 <b>${f(sum)}</b></span><span>平均 <b>${f(sum / nums.length)}</b></span><span>数字 <b>${nums.length}</b> 個</span>` : ''}<span class="nx-gridbar-tip">Ctrl＋C でコピー</span>`;
    gridBar.hidden = false;
  });
  ['pointerup', 'keyup', 'pointermove'].forEach(type => document.addEventListener(type, e => { if (type === 'pointermove' && !(e.buttons & 1)) return; masterBar(); }));

  // 新しい画面も、ほかの画面と同じように「つなぎ」と下のメニューの印をつける
  function wrapNew(k, fn) {
    return function (...args) {
      const nav = navPending || !booted;
      const run = () => { fn.apply(views, args); document.body.dataset.view = k; markTabs(); if (nav) enter(); };
      if (navPending && canVT()) { navPending = false; document.startViewTransition(run); } else { navPending = false; run(); }
    };
  }
};
