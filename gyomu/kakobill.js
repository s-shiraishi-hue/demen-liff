// 加工の請求と加工計算（2026-12-17）。
// 仕様のもと：宮本さんの「加工管理台帳_白石工業レビュー用_20261217」（加工案件一覧・加工計算入力・加工明細DB と Apps Script）。
// 保存はこのブラウザの中だけ。シートにも kintone にも書かない。
(function () {
  // 台帳の［顧客リスト］の締め日（白石、2026-12-17 の写し。入っている会社だけ）
  const CLOSING = {};
  const FACTORY = ['依頼案件', '編集済', '加工中', '納品済み'], CALC = ['計算待ち', '計算途中', '計算済み'], BILLING = ['未処理', '請工事', '請求書作成済', '見積'];
  const FACTORY_OF = { 未着手: '依頼案件', 外注中: '加工中', 加工完了: '加工中', 納品済: '納品済み' };

  // ===== 日付（時差で1日ずれないよう、UTC の日数で計算する） =====
  const dayNo = iso => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || ''); return m ? Date.UTC(+m[1], +m[2] - 1, +m[3]) / 864e5 : null; };
  const isoOf = n => new Date(n * 864e5).toISOString().slice(0, 10);
  const closeRank = v => { const t = String(v || '').normalize('NFKC').trim(); if (t === '月末締め' || t === '末日締め') return 32; if (t === '都度') return 33; const m = /^([1-9]|[12]\d|3[01])日締め$/.exec(t); return m ? +m[1] : 34; };
  // その月の期間。締めのときは「前の締め日の翌日〜その月の締め日」。都度・未設定は決められない（undefined）
  const rangeOf = (period, closing, today) => {
    if (!period) return null;
    if (!period.type) return period.from || period.to ? [dayNo(period.from) ?? -Infinity, dayNo(period.to) ?? Infinity] : null;
    const t = new Date(dayNo(today) * 864e5), y = t.getUTCFullYear(), m = t.getUTCMonth() + (period.off || 0), at = (mo, da) => Date.UTC(y, mo, da) / 864e5;
    if (period.type === 'month') return [at(m, 1), at(m + 1, 0)];
    const r = closeRank(closing);
    if (r >= 33) return undefined;
    const close = mo => Math.min(at(mo, r), at(mo + 1, 0));
    return [close(m - 1) + 1, close(m)];
  };
  const nextClose = (due, closing) => {
    const n = dayNo(due), r = closeRank(closing);
    if (n == null || r >= 33) return null;
    const t = new Date(n * 864e5), y = t.getUTCFullYear(), m = t.getUTCMonth();
    const close = mo => Math.min(Date.UTC(y, mo, r) / 864e5, Date.UTC(y, mo + 1, 0) / 864e5);
    return isoOf(close(m) >= n ? close(m) : close(m + 1));
  };

  // ===== 計算式（スプシの数式と同じ。10円単位、自社の販売価格だけ切り上げ） =====
  const fix = v => Number(v.toFixed(6));
  const round10 = v => Math.round(fix(v / 10)) * 10, up10 = v => Math.ceil(fix(v / 10)) * 10;
  const isNum = v => typeof v === 'number' && Number.isFinite(v);
  const n0 = v => isNum(v) ? v : 0;
  function calcLine(l, priceOf) {
    const o = { m: null, unit: null, price: null, amount: null, cost: null };
    if (l.imported) return { ...o, amount: l.amount, cost: l.cost };
    if (l.sec === 'out') {
      if (isNum(l.gen)) { o.price = round10(l.gen * 1.2); if (isNum(l.qty)) { o.amount = o.price * l.qty; o.cost = l.gen * l.qty; } }
      return o;
    }
    if (l.material && l.type && l.thick) o.m = priceOf(l);
    const ready = o.m != null && isNum(l.len) && isNum(l.toriai) && l.toriai > 0;
    if (ready) {
      const extra = n0(l.kosu) * 50 + n0(l.ana) * 100 + n0(l.te) * 300 + (l.sec === 'self' ? n0(l.pef) * 200 + n0(l.film) * 220 + n0(l.tema) * 100 : 0);
      o.unit = round10((o.m / l.toriai + extra) * (l.len / 1000));
      if (isNum(l.qty)) o.cost = round10(o.m * (l.len / 1000) / l.toriai * l.qty);
    }
    o.price = l.sec === 'man' ? (isNum(l.price) ? l.price : null) : o.unit == null ? null : up10(o.unit * (l.urgent === '通常' ? 1.2 : 1.3));
    if (o.price != null && isNum(l.qty)) o.amount = o.price * l.qty;
    if (l.sec === 'man' && o.amount != null && o.cost == null) o.cost = 0; // 材料の条件が空の手入力は、原価0で数える
    return o;
  }
  window.KakoRules = { calcLine, rangeOf, nextClose, closeRank, dayNo, isoOf }; // 確かめ用

  window.AppKako = function (c) {
    const { M, views, page, esc, yen, num, d, store, live, main, inCompany, dataTable, viewTabs, markTabs, breadcrumb, link, readJson, KAKO_M, MS, msRows, normName, meName } = c;
    const now = new Date(), today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    const md = iso => iso ? `${+iso.slice(5, 7)}/${+iso.slice(8)}` : '';
    const ymd = iso => iso ? (iso.slice(0, 4) === today.slice(0, 4) ? md(iso) : d(iso)) : '';
    // 計算完了のときの材料単価を明細に残す（mp）。あとで単価表を変えても、済んだ金額は動かない
    const priceOf = l => { if (isNum(l.mp)) return l.mp; const r = KAKO_M.find(m => m[0] === l.material && m[1] === l.type && String(m[2]) === String(l.thick)); return r ? Number(r[3]) || 0 : null; };
    const calc = l => calcLine(l, priceOf);

    // ----- 締め日 -----
    let closeMap = null;
    const closingOf = k => {
      if (!closeMap) { closeMap = new Map(); msRows('customers').forEach(r => { if (r.closing && closeRank(r.closing) < 34) [r.name, r.short].forEach(n => { if (n && !closeMap.has(normName(n))) closeMap.set(normName(n), r.closing); }); }); }
      return closeMap.get(normName(k.customer)) || '未設定';
    };

    // ----- 1件ぶんの記録 -----
    const blank = (sec, from) => sec === 'self'
      ? { sec, note: '', urgent: from?.urgent || '通常', material: from?.material || '自社ｺｲﾙ', type: from?.type || 'カラーGL', thick: from?.thick || '0.5', len: '', qty: '', toriai: 1, kosu: '', ana: '', te: '', pef: '', film: '', tema: '' }
      : sec === 'out' ? { sec, note: '', qty: '', gen: '', weight: '', t: '', hole: '', vendor: from?.vendor || '', memo: '' }
        : { sec, note: '', material: '', type: '', thick: '', len: '', qty: '', toriai: 1, kosu: '', ana: '', te: '', price: '' };
    const filled = l => l.imported || ['note', 'len', 'qty', 'kosu', 'ana', 'te', 'pef', 'film', 'tema', 'gen', 'weight', 't', 'hole', 'price', 'memo'].some(f => l[f] !== '' && l[f] != null);
    const recs = new Map();
    const SEED = { 'K-1682': [{ ...blank('self'), note: 'ケラバ水切', len: 2400, qty: 8, toriai: 3, kosu: 2 }] }; // 台帳の個別シートから読んだ分
    const oldBill = readJson('kakoBilling', {});
    const rec = k => {
      if (recs.has(k.id)) return recs.get(k.id);
      let r = readJson(`kakoCase:${k.id}`, null);
      if (!r) {
        r = { calc: '計算待ち', billing: oldBill[k.id] || k.billing || '未処理', shipping: '', deadline: null, kubun: k.status === '外注中' ? '外注' : '自社加工', reqKind: '', registrar: '', delivery: '', clerk: '', lines: [], seq: 0, at: null };
        const old = readJson(`kakoDraft:${k.id}`, null); // 前の「加工部屋」で入れた分を引きつぐ
        if (old?.lines?.length && old.lines.some(l => l.len)) { r.lines = old.lines.map(l => ({ ...blank('self'), ...l, sec: 'self', thick: String(l.thick) })); r.calc = '計算途中'; }
        else if (k.amount) { r.lines = [{ sec: 'man', imported: true, note: 'kintone の合計', amount: k.amount, cost: k.cost || 0 }]; r.calc = '計算済み'; }
        else if (SEED[k.id]) r.lines = SEED[k.id].map(l => ({ ...l }));
      }
      recs.set(k.id, r);
      return r;
    };
    const sums = r => {
      let amount = null, cost = null;
      r.lines.forEach(l => { const x = calc(l); if (x.amount != null) amount = (amount || 0) + x.amount; if (x.cost != null && x.amount != null) cost = (cost || 0) + x.cost; });
      const net = amount == null && !isNum(r.shipping) ? null : (amount || 0) + n0(r.shipping);
      return { amount, cost, net, tax: net == null ? null : Math.round(fix(net * 1.1)), gross: amount == null ? null : amount - (cost || 0) };
    };
    const mirror = k => { const r = rec(k), s = r.calc === '計算待ち' ? { amount: null, cost: null } : sums(r); k.amount = s.amount; k.cost = s.cost; k.billing = r.billing; };
    const save = k => {
      const r = rec(k);
      r.lines.forEach(l => { if (!l.id && !l.imported && filled(l)) { r.seq = (r.seq || 0) + 1; l.id = `${k.id}-${String(r.seq).padStart(3, '0')}`; } });
      r.at = new Date().toISOString();
      store.set(`kakoCase:${k.id}`, JSON.stringify(r));
      mirror(k);
    };
    const restore = (k, json) => { recs.set(k.id, JSON.parse(json)); save(k); };
    const snap = k => JSON.stringify(rec(k));
    M.kako.forEach(mirror);
    // 下の帯は、左のメニューの右はしから始める（メニューをたたんでもずれない）
    const side = document.getElementById('nav-box'), fitBar = () => document.documentElement.style.setProperty('--kbx-left', `${side && side.offsetWidth ? Math.round(side.getBoundingClientRect().right) : 0}px`);
    if (side && window.ResizeObserver) new ResizeObserver(fitBar).observe(side);
    fitBar();

    const deadlineOf = k => { const r = rec(k); if (r.deadline != null) return { v: r.deadline, auto: false }; const a = r.calc === '計算待ち' ? nextClose(k.due, closingOf(k)) : null; return { v: a || '', auto: !!a }; };
    const factoryOf = k => FACTORY_OF[k.status] || (FACTORY.includes(k.status) ? k.status : '依頼案件');
    const isLate = k => { const x = deadlineOf(k).v; return !!x && x < today && rec(k).calc !== '計算済み'; };
    const totalsOf = k => rec(k).calc === '計算待ち' ? { amount: null, cost: null, net: isNum(rec(k).shipping) ? rec(k).shipping : null, gross: null } : sums(rec(k));
    const money = v => v == null ? '<span class="dash">—</span>' : esc(yen(v));

    // ----- 小さな部品 -----
    const CALC_ICON = { 計算待ち: '<circle cx="8" cy="8" r="5.5"/>', 計算途中: '<circle cx="8" cy="8" r="5.5"/><path d="M8 2.500a5.500 5.500 0 0 1 0 11z" fill="currentColor"/>', 計算済み: '<circle cx="8" cy="8" r="5.5" fill="currentColor"/><path d="m5.500 8.200 1.800 1.800 3.300-3.600" class="kbx-tick"/>' };
    const calcTag = s => `<span class="kbx-calc is-${CALC.indexOf(s)}"><svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true">${CALC_ICON[s] || ''}</svg>${esc(s)}</span>`;
    const billTag = s => `<span class="kbx-tag b-${Math.max(0, BILLING.indexOf(s))}${BILLING.includes(s) ? '' : ' b-old'}">${esc(s || '未処理')}</span>`;
    const facTag = s => `<span class="kbx-fac f-${FACTORY.indexOf(s)}">${esc(s)}</span>`;
    let toastTimer = 0;
    const toast = (text, actLabel, act) => {
      document.querySelector('.kbx-toast')?.remove();
      const t = document.createElement('div');
      t.className = 'kbx-toast';
      t.setAttribute('role', 'status');
      t.innerHTML = `<span>${esc(text)}</span>${actLabel ? `<button type="button">${esc(actLabel)}</button>` : ''}`;
      t.querySelector('button')?.addEventListener('click', () => { t.remove(); act(); });
      document.body.append(t);
      clearTimeout(toastTimer);
      toastTimer = setTimeout(() => t.remove(), actLabel ? 8000 : 3500);
    };
    const pop = (anchor, html, onReady) => {
      const same = document.querySelector('.kbx-pop')?._anchor === anchor;
      document.querySelector('.kbx-pop')?._close();
      if (same) return null;
      const p = document.createElement('div');
      p.className = 'kbx-pop';
      p._anchor = anchor;
      p.innerHTML = html;
      document.body.append(p);
      const place = () => { const r = anchor.getBoundingClientRect(); p.style.left = `${Math.max(8, Math.min(r.left, document.documentElement.clientWidth - p.offsetWidth - 8))}px`; const below = r.bottom + 4; p.style.top = `${below + p.offsetHeight > innerHeight - 8 ? Math.max(8, r.top - p.offsetHeight - 4) : below}px`; };
      place();
      const close = () => { p.remove(); document.removeEventListener('pointerdown', out, true); document.removeEventListener('keydown', key, true); window.removeEventListener('hashchange', close); };
      const out = e => { if (!p.contains(e.target) && !anchor.contains(e.target)) close(); };
      const key = e => { if (e.key === 'Escape') { e.stopPropagation(); close(); anchor.focus?.(); } };
      document.addEventListener('pointerdown', out, true);
      document.addEventListener('keydown', key, true);
      window.addEventListener('hashchange', close);
      p._close = close;
      onReady?.(p, close, place);
      (p.querySelector('[autofocus]') || p.querySelector('input, button'))?.focus({ preventScroll: true });
      return p;
    };
    const ask = (title, body, ok, run) => {
      const dlg = document.createElement('dialog');
      dlg.className = 'kbx-dlg';
      dlg.innerHTML = `<h2>${esc(title)}</h2><div>${body}</div><p class="kbx-dlg-acts"><button type="button" class="kbx-btn" data-no>やめる</button><button type="button" class="kbx-btn is-main" data-yes>${esc(ok)}</button></p>`;
      document.body.append(dlg);
      dlg.addEventListener('close', () => dlg.remove());
      dlg.addEventListener('click', e => { if (e.target === dlg || e.target.closest('[data-no]')) dlg.close(); if (e.target.closest('[data-yes]')) { dlg.close(); run(); } });
      dlg.showModal();
      dlg.querySelector('[data-yes]').focus();
    };
    const putClip = async text => { try { await navigator.clipboard.writeText(text); } catch { const t = document.createElement('textarea'); t.value = text; document.body.append(t); t.select(); document.execCommand('copy'); t.remove(); } };
    const parseNum = v => { const t = String(v).normalize('NFKC').replace(/[¥,円\s]/g, ''); if (t === '') return ''; const n = Number(t); return Number.isFinite(n) && n >= 0 ? n : undefined; };

    // ----- 請求ステータスをまとめて変える（計算がまだの案件や10件以上のときは確かめる） -----
    const setBilling = (list, status, done) => {
      const ch = list.filter(k => rec(k).billing !== status);
      if (!ch.length) { toast(`もう全部「${status}」です`); return; }
      const run = () => {
        const before = ch.map(k => [k, snap(k)]);
        ch.forEach(k => { rec(k).billing = status; save(k); });
        toast(`${ch.length}件を「${status}」にしました`, '元に戻す', () => { before.forEach(([k, j]) => restore(k, j)); done(); });
        done();
      };
      const notYet = status === '請求書作成済' ? ch.filter(k => rec(k).calc !== '計算済み') : [];
      if (notYet.length || list.length >= 10) ask(`${ch.length}件を「${status}」にしますか？`, notYet.length ? `<p>計算がまだ終わっていない案件が ${notYet.length}件 入っています。</p><ul>${notYet.slice(0, 6).map(k => `<li>${esc(k.id)}　${esc(k.name)}</li>`).join('')}</ul>` : '<p>件数が多いので、確かめています。</p>', `「${status}」にする`, run);
      else run();
    };

    // ===================================================================
    // 一覧（加工案件一覧の代わり）
    // ===================================================================
    const EMPTY = { customers: [], closings: [], sites: [], factory: [], calc: [], billing: [], period: null, late: false };
    let picked = new Set();
    // 仕事の順番のタブ。未計算 → 請求できる → 請求書作成済
    // 一覧の大きさ。はじめは90%で、変えたら覚える（携帯には効かない）
    const listSize = () => Math.max(70, Math.min(120, Number(store.get('kakoBillSize')) || 90));
    const putSize = v => { if (v) store.set('kakoBillSize', String(v)); document.documentElement.style.setProperty('--kbx-size', listSize() / 100); };
    putSize();
    const STEPS = [['すべて', {}], ['未計算', { calc: ['計算待ち', '計算途中'] }], ['請求できる', { calc: ['計算済み'], billing: ['未処理'] }], ['請工事', { billing: ['請工事'] }], ['請求書作成済', { billing: ['請求書作成済'] }], ['見積', { billing: ['見積'] }]];
    const SORTS = [['id', '新しい順'], ['deadline', '期限が近い順'], ['due', '納品が近い順'], ['closing', '締め日の順'], ['customer', '顧客の順'], ['net', '金額が大きい順']];
    const periodLabel = p => {
      if (!p) return '';
      if (!p.type) return `${ymd(p.from) || ''}〜${ymd(p.to) || ''}`;
      const t = new Date(Date.UTC(+today.slice(0, 4), +today.slice(5, 7) - 1 + (p.off || 0), 1)), y = t.getUTCFullYear();
      return `${y === +today.slice(0, 4) ? '' : `${y}年`}${t.getUTCMonth() + 1}月${p.type === 'close' ? '締め' : ''}`;
    };
    views.kakobill = function (_, query = {}) {
      let mode = store.get('kakoBillMode') === 'sum' ? 'sum' : 'items', unit = store.get('kakoBillUnit') || 'site';
      let f = { ...EMPTY, ...readJson('kakoBillFilter', {}) }, q = query.q || '', sortBy = store.get('kakoBillSort') || 'id', grouped = store.get('kakoBillGroup') === '1';
      const skip = new Set();
      closeMap = null;
      page('加工の請求', '加工の案件を絞り込んで、計算し、請求の状況を変えます。', `
        ${viewTabs([['items', '案件'], ['sum', '請求の集計']], 'kbmode', mode)}
        <div class="kbx-find"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><circle cx="10.500" cy="10.500" r="6.500"/><path d="m15.500 15.500 5 5"/></svg><input id="kbx-q" type="search" value="${esc(q)}" placeholder="現場・メモ・顧客・加工ID" aria-label="現場・メモ・顧客・加工IDで探す"></div>
        <div class="kbx-filters" id="kbx-filters"></div>
        <div class="kbx-steps" id="kbx-presets" role="group" aria-label="仕事の順番"></div>
        <div class="kbx-sum" id="kbx-sum"></div>
        <div id="area"></div>
        <div class="kbx-bar" id="kbx-bar" hidden></div>`);
      const area = document.getElementById('area'), $ = id => document.getElementById(id);
      const all = () => M.kako.filter(k => inCompany(k.company));
      const textOk = k => { const w = q.normalize('NFKC').toLowerCase().split(/\s+/).filter(Boolean), t = [k.id, k.name, k.memo, k.customer, k.code, k.requester].join(' ').normalize('NFKC').toLowerCase(); return w.every(x => t.includes(x)); };
      const unknown = new Set();
      const pass = (k, g, except) => {
        const r = rec(k), ok = (key, v) => except === key || !g[key].length || g[key].includes(v);
        if (!ok('customers', k.customer || '（空）') || !ok('closings', closingOf(k)) || !ok('sites', k.name || '（空）') || !ok('factory', factoryOf(k)) || !ok('calc', r.calc) || !ok('billing', r.billing)) return false;
        if (g.late && !isLate(k)) return false;
        if (except !== 'period' && g.period) {
          const rg = rangeOf(g.period, closingOf(k), today), due = dayNo(k.due);
          if (rg === undefined) unknown.add(k.id); // 締め日が決まらない顧客は、スプシと同じく落とさずに出して知らせる
          else if (rg && (due == null || due < rg[0] || due > rg[1])) return false;
        }
        return true;
      };
      const rowsNow = () => { unknown.clear(); return all().filter(k => textOk(k) && pass(k, f)); };
      const saveF = () => store.set('kakoBillFilter', JSON.stringify(f));
      const DIM = [['customers', '顧客', k => k.customer || '（空）'], ['closings', '締め日', closingOf], ['sites', '現場', k => k.name || '（空）'], ['factory', '工場', factoryOf, FACTORY], ['calc', '計算', k => rec(k).calc, CALC], ['billing', '請求', k => rec(k).billing, BILLING]];
      const active = () => DIM.some(([key]) => f[key].length) || f.period || f.late;

      const stepOn = g => JSON.stringify([f.calc, f.billing]) === JSON.stringify([g.calc || [], g.billing || []]);
      const drawTop = () => {
        markTabs('kbmode', mode);
        // 件数と金額は、期間や顧客で絞ったあとの数を出す
        const base = all().filter(textOk);
        $('kbx-presets').innerHTML = STEPS.map(([l, g], i) => {
          const list = base.filter(k => pass(k, { ...f, calc: [], billing: [], late: false, ...g })), net = list.reduce((t, k) => t + (totalsOf(k).net || 0), 0), late = i === 1 ? list.filter(isLate).length : 0;
          return `<button type="button" data-preset="${i}" class="${stepOn(g) ? 'is-on' : ''}" aria-pressed="${stepOn(g)}"><span>${esc(l)}<b>${list.length}</b></span><small>${late ? `<em>期限すぎ ${late}件</em>` : i === 1 ? (list.length ? '期限すぎなし' : '残りなし') : net ? esc(yen(net)) : '—'}</small></button>`;
        }).join('');
        const conds = readJson('kakoBillConds', []), used = DIM.filter(([key]) => f[key].length && !(['calc', 'billing'].includes(key) && STEPS.some(([, g]) => stepOn(g))));
        $('kbx-filters').innerHTML = `
          <span class="kbx-period"><button type="button" data-shift="-1" aria-label="前の月" ${f.period?.type ? '' : 'disabled'}>‹</button><button type="button" class="kbx-fb ${f.period ? 'is-on' : ''}" data-fperiod aria-haspopup="dialog">${f.period ? `<b>${esc(periodLabel(f.period))}</b>` : '期間：すべて'}</button><button type="button" data-shift="1" aria-label="次の月" ${f.period?.type ? '' : 'disabled'}>›</button></span>
          <button type="button" class="kbx-fb" data-fall aria-haspopup="dialog">絞り込み</button>
          ${used.map(([key, label]) => `<span class="kbx-chip"><button type="button" data-fdim="${key}" aria-haspopup="dialog">${label}：<b>${esc(f[key].length === 1 ? f[key][0] : `${f[key].length}つ`)}</b></button><button type="button" data-fdrop="${key}" aria-label="${label}の絞り込みを外す">×</button></span>`).join('')}
          ${f.late ? '<span class="kbx-chip"><button type="button" data-fdrop="late">期限すぎだけ</button><button type="button" data-fdrop="late" aria-label="期限すぎの絞り込みを外す">×</button></span>' : ''}
          ${active() ? '<button type="button" class="kbx-text" data-fclear>全部外す</button>' : ''}
          <button type="button" class="kbx-text kbx-conds" data-conds aria-haspopup="dialog">保存した条件${conds.length ? ` ${conds.length}` : ''}</button>`;
      };
      const drawSum = rows => {
        const t = rows.reduce((a, k) => { const s = totalsOf(k), r = rec(k); a.amount += s.amount || 0; a.ship += n0(r.shipping); a.cost += s.cost || 0; return a; }, { amount: 0, ship: 0, cost: 0 }), net = t.amount + t.ship;
        const est = rows.filter(k => rec(k).billing === '見積').length, done = rows.filter(k => rec(k).billing === '請求書作成済').length;
        const notes = [], wait = rows.filter(k => rec(k).calc === '計算待ち').length;
        if (wait) notes.push(`未計算の ${wait}件 は、まだ金額に入っていません`);
        if (est || done) notes.push(`${[est && `見積 ${est}件`, done && `請求書作成済 ${done}件`].filter(Boolean).join('と')}も合計に入っています <button type="button" class="kbx-text" data-onlytodo>外す</button>`);
        if (unknown.size) notes.push(`締め日が決まっていない ${unknown.size}件 も出しています`);
        $('kbx-sum').innerHTML = `<dl><div class="is-main"><dt>請求合計</dt><dd>${num(net)}<small>円</small></dd></div><div><dt>税込</dt><dd>${num(Math.round(fix(net * 1.1)))}<small>円</small></dd></div><div><dt>加工</dt><dd>${num(t.amount)}<small>円</small></dd></div><div><dt>送料</dt><dd>${num(t.ship)}<small>円</small></dd></div><div><dt>粗利</dt><dd>${num(t.amount - t.cost)}<small>円</small></dd></div></dl>${mode === 'items' && rows.length ? `<span class="kbx-tools"><span class="kbx-size" role="group" aria-label="一覧の大きさ"><button type="button" data-lsize="-5" aria-label="小さくする">−</button><b>${listSize()}%</b><button type="button" data-lsize="5" aria-label="大きくする">＋</button></span><button type="button" class="kbx-toggle" data-group aria-pressed="${grouped}">顧客ごとに見る</button><label><span class="dads-u-visually-hidden">並び順</span><select data-sortby>${SORTS.map(([v, l]) => `<option value="${v}" ${v === sortBy ? 'selected' : ''}>${l}</option>`).join('')}</select></label><button type="button" class="kbx-btn" data-copylist>表をコピー</button></span>` : ''}${notes.length ? `<p class="kbx-note">${notes.join('　')}</p>` : ''}`;
      };
      const drawBar = () => {
        const list = all().filter(k => picked.has(k.id)), bar = $('kbx-bar');
        bar.hidden = !list.length || mode !== 'items';
        main.classList.toggle('kbx-has-bar', !bar.hidden);
        if (bar.hidden) return;
        const net = list.reduce((t, k) => t + (totalsOf(k).net || 0), 0);
        bar.innerHTML = `<span class="kbx-bar-n"><span><b>${list.length}件</b>を選択</span><small>税抜 ${esc(yen(net))}　税込 ${esc(yen(Math.round(fix(net * 1.1))))}</small></span>
          <button type="button" class="kbx-btn is-main" data-run>${list.length > 1 ? `${list.length}件を続けて計算` : '計算を開く'}</button>
          <span class="kbx-bar-b"><small>請求を</small>${BILLING.map(s => `<button type="button" class="kbx-btn" data-setb="${s}">${s}</button>`).join('')}</span>
          <button type="button" class="kbx-x" data-unpick aria-label="選択を外す" title="選択を外す">×</button>`;
      };
      const check = (id, label, on) => `<label class="kbx-ck"><input type="checkbox" data-pick="${esc(id)}" ${on ? 'checked' : ''} aria-label="${esc(label)}"><span></span></label>`;
      const shipIn = k => `<input class="kbx-in" data-ship="${esc(k.id)}" inputmode="numeric" value="${isNum(rec(k).shipping) ? num(rec(k).shipping) : ''}" placeholder="—" aria-label="${esc(k.id)}の送料">`;
      const dueIn = k => { const x = deadlineOf(k), calcd = rec(k).calc === '計算済み'; return `<button type="button" class="kbx-date ${isLate(k) ? 'is-late' : ''}${x.auto ? ' is-auto' : ''}" data-dl="${esc(k.id)}" aria-label="${esc(k.id)}の計算期限を変える" title="${x.auto ? '締め日から自動で入れた期限です。押すと変えられます' : '押すと変えられます'}">${x.v ? esc(ymd(x.v)) : calcd ? '<span class="dash">—</span>' : '入れる'}</button>`; };
      const billBtn = k => `<button type="button" class="kbx-tagbtn" data-bill1="${esc(k.id)}" aria-haspopup="menu" aria-label="${esc(k.id)}の請求：${esc(rec(k).billing)}。押すと変えられます" title="押すと請求の状態を変えられます">${billTag(rec(k).billing)}<i aria-hidden="true">▾</i></button>`;
      const SORTV = { id: k => k.id, deadline: k => deadlineOf(k).v, due: k => k.due, closing: k => closeRank(closingOf(k)), customer: k => k.customer, net: k => totalsOf(k).net };
      const sorted = rows => { const v = SORTV[sortBy] || SORTV.id, down = sortBy === 'id' || sortBy === 'net' ? -1 : 1; return [...rows].sort((a, b) => { const x = v(a), y = v(b); if (x === y) return a.id < b.id ? 1 : -1; if (x == null || x === '') return 1; if (y == null || y === '') return -1; return (x > y ? 1 : -1) * down; }); };
      // 次にやること：計算がまだなら［計算する］、済んで未請求なら［請求書作成済に］、ほかは［見る］
      const nextBtn = k => { const r = rec(k); return r.calc !== '計算済み' ? `<a class="kbx-next is-calc" href="#/kako/${esc(k.id)}">${r.calc === '計算途中' ? '続きから' : '計算する'}</a>` : r.billing === '未処理' ? `<button type="button" class="kbx-next" data-toinv="${esc(k.id)}">請求書作成済に</button>` : `<a class="kbx-next is-see" href="#/kako/${esc(k.id)}">見る</a>`; };
      const closeText = k => esc(closingOf(k) === '未設定' ? '締め日 未設定' : closingOf(k));
      const groupBar = (name, list) => {
        const net = list.reduce((t, k) => t + (totalsOf(k).net || 0), 0), wait = list.filter(k => rec(k).calc !== '計算済み').length, ready = list.filter(k => rec(k).calc === '計算済み' && rec(k).billing === '未処理');
        return `<div class="kbl-g"><label class="kbx-ck"><input type="checkbox" data-pickgroup="${esc(list.map(k => k.id).join(' '))}" ${list.every(k => picked.has(k.id)) ? 'checked' : ''} aria-label="${esc(name || '顧客名が空')}の案件を全部選ぶ"><span></span></label><b>${name ? esc(name) : '<span class="kbx-warn">顧客名が空</span>'}</b><small>${closeText(list[0])}・${list.length}件${wait ? `・計算がまだ ${wait}件` : ''}</small><strong>${esc(yen(net))}</strong>${ready.length > 1 ? `<button type="button" class="kbx-next" data-toinv="${esc(ready.map(k => k.id).join(' '))}">${ready.length}件を請求書作成済に</button>` : ''}</div>`;
      };
      // 請求のステータス：未計算 → 計算途中 → 請求できる → 請求書作成済（ほかに請工事・見積）。タブと同じ言葉
      const stage = k => { const r = rec(k); return r.calc !== '計算済み' ? `${calcTag(r.calc).replace(/計算待ち(?=<\/span>$)/, '未計算')}<small>計算期限 ${dueIn(k)}</small>` : billBtn(k).replace('>未処理</span>', '>請求できる</span>'); };
      const row = k => {
        const s = totalsOf(k), r = rec(k);
        return `<tr data-id="${esc(k.id)}" class="${picked.has(k.id) ? 'kbx-on' : ''}">
        <td class="l-ck">${check(k.id, `${k.id}を選ぶ`, picked.has(k.id))}</td>
        <td class="l-name"><a class="kbx-name" href="#/kako/${esc(k.id)}" title="${esc(k.name)}">${esc(k.name || k.id)}</a><small><button type="button" class="kbx-id" data-detail="${esc(k.id)}" aria-label="${esc(k.id)}を詳しく見る">${esc(k.id)}</button>${k.memo ? `<span title="${esc(k.memo)}">${esc(k.memo)}</span>` : ''}</small></td>
        ${grouped ? '' : `<td class="l-cust">${k.customer ? `<span title="${esc(k.customer)}">${esc(k.customer)}</span>` : '<span class="kbx-warn">顧客名が空</span>'}<small>${closeText(k)}</small></td>`}
        <td class="l-day">${esc(ymd(k.due) || '—')}</td>
        <td class="l-fac">${facTag(factoryOf(k))}</td>
        <td class="l-st"><div class="kbx-stgo"><div class="kbx-st">${stage(k)}</div>${nextBtn(k)}</div></td>
        <td class="num">${money(s.amount)}<small>${s.gross != null ? `粗利 ${esc(num(s.gross))}` : ''}</small></td>
        <td class="num l-ship">${shipIn(k)}</td>
        <td class="num l-net"><b>${money(s.net)}</b><small>${s.net != null ? `税込 ${esc(num(Math.round(fix(s.net * 1.1))))}` : ''}</small></td></tr>`;
      };
      const cardOf = k => `<li class="m-card kbx-card" data-id="${esc(k.id)}">${check(k.id, `${k.id}を選ぶ`, picked.has(k.id))}<div><a class="kbx-name" href="#/kako/${esc(k.id)}">${esc(k.name || k.id)}</a><p class="muted">${esc(k.id)}　${k.customer ? esc(k.customer) : '<span class="kbx-warn">顧客名が空</span>'}</p><p class="kbx-card-tags"><span class="kbl-lab">加工</span>${facTag(factoryOf(k))}<span class="kbl-lab">請求</span>${stage(k)}</p><p class="kbx-card-m"><span>納品 ${esc(ymd(k.due) || '—')}</span><b>${money(totalsOf(k).net)}</b></p><p class="kbx-card-go">${nextBtn(k)}<button type="button" class="kbx-mini" data-detail="${esc(k.id)}">詳細</button></p></div></li>`;
      const drawList = rows => {
        if (!rows.length) { area.innerHTML = `<div class="kbl-none"><p>${active() || q ? '当てはまる案件はありません。' : '加工の案件はありません。'}</p>${active() ? '<button type="button" class="kbx-btn" data-fclear>絞り込みを全部外す</button>' : ''}</div>`; return; }
        const list = sorted(rows), groups = new Map();
        if (grouped) list.forEach(k => { const g = k.customer || ''; if (!groups.has(g)) groups.set(g, []); groups.get(g).push(k); });
        if (matchMedia('(max-width: 47.99rem)').matches) {
          area.innerHTML = grouped ? [...groups].map(([g, l]) => `${groupBar(g, l)}<ul class="m-list">${l.map(cardOf).join('')}</ul>`).join('') : `<ul class="m-list">${list.map(cardOf).join('')}</ul>`;
          return;
        }
        const old = area.querySelector('.kbl-wrap')?.scrollTop || 0;
        area.innerHTML = `<div class="kbl-wrap" role="region" aria-label="加工の案件の表" tabindex="-1"><table class="kbl"><thead><tr><th scope="col" class="l-ck"><label class="kbx-ck"><input type="checkbox" data-pickall aria-label="出ている案件を全部選ぶ"><span></span></label></th><th scope="col">現場</th>${grouped ? '' : '<th scope="col">顧客</th>'}<th scope="col">納品</th><th scope="col" class="l-fac">加工</th><th scope="col" class="l-st">請求<small>今の状態と、次にやること</small></th><th scope="col" class="num">加工金額</th><th scope="col" class="num">送料</th><th scope="col" class="num">請求合計</th></tr></thead>${grouped ? [...groups].map(([g, l]) => `<tbody><tr class="kbl-gr"><th colspan="8" scope="rowgroup">${groupBar(g, l)}</th></tr>${l.map(row).join('')}</tbody>`).join('') : `<tbody>${list.map(row).join('')}</tbody>`}</table></div>`;
        area.querySelector('.kbl-wrap').scrollTop = old;
        const a = area.querySelector('[data-pickall]');
        a.checked = rows.every(k => picked.has(k.id));
        a.indeterminate = !a.checked && picked.size > 0;
      };
      const copyList = async () => {
        const rows = sorted(rowsNow());
        const body = rows.map(k => { const s = totalsOf(k), r = rec(k); return [k.id, k.name, k.memo, k.customer, closingOf(k), k.due, factoryOf(k), r.calc, deadlineOf(k).v, r.billing, s.amount, r.shipping, s.net, s.cost, s.gross]; });
        await putClip([['加工ID', '現場名', 'メモ', '顧客', '締め日', '納品予定日', '工場', '計算', '計算期限', '請求', '加工金額(抜)', '送料(抜)', '請求合計(抜)', '原価', '粗利'], ...body].map(r => r.map(v => String(v ?? '').replace(/[\t\r\n]+/g, ' ')).join('\t')).join('\n'));
        toast(`${rows.length}件をコピーしました。スプシに貼れます`);
      };
      const draw = () => {
        drawTop();
        const rows = rowsNow();
        picked = new Set([...picked].filter(id => rows.some(k => k.id === id)));
        if (mode === 'sum') drawGroups(rows.filter(k => !skip.has(rec(k).billing)));
        else {
          drawSum(rows);
          drawList(rows);
        }
        drawBar();
      };

      // ----- 請求の集計（請求転記用集計の代わり） -----
      let groupsNow = [];
      const drawGroups = rows => {
        drawSum(rows);
        const g = new Map();
        rows.forEach(k => {
          const key = unit === 'case' ? k.id : unit === 'site' ? `${k.customer}|${k.name}` : k.customer;
          if (!g.has(key)) g.set(key, { id: unit === 'case' ? k.id : '', customer: k.customer, site: unit === 'customer' ? '' : k.name, n: 0, amount: null, ship: null, net: null, cost: null, gross: null, wait: 0, ready: 0, done: 0, list: [] });
          const x = g.get(key), s = totalsOf(k), r = rec(k);
          x.n++; x.list.push(k);
          if (s.amount != null) x.amount = (x.amount || 0) + s.amount;
          if (isNum(r.shipping)) x.ship = (x.ship || 0) + r.shipping;
          if (s.net != null) x.net = (x.net || 0) + s.net;
          // 2026-12-17 白石さん「お金関係がわかるように」「原価も出していい」：原価・粗利と、請求の進み具合
          if (s.cost != null) x.cost = (x.cost || 0) + s.cost;
          if (s.gross != null) x.gross = (x.gross || 0) + s.gross;
          if (r.calc !== '計算済み') x.wait++; else if (r.billing === '請求書作成済') x.done++; else if (r.billing === '未処理') x.ready++;
        });
        groupsNow = [...g.values()].sort((a, b) => (b.amount != null) - (a.amount != null) || String(a.customer).localeCompare(String(b.customer), 'ja') || String(a.site).localeCompare(String(b.site), 'ja'));
        let box = document.getElementById('kbx-unit');
        if (!box) { box = document.createElement('div'); box.id = 'kbx-unit'; box.className = 'kbx-unit'; area.before(box); }
        box.innerHTML = `<span class="kbx-seg" role="group" aria-label="まとめ方">${[['site', '顧客・現場ごと'], ['customer', '顧客ごと'], ['case', '案件ごと']].map(([k, l]) => `<button type="button" data-unit="${k}" aria-pressed="${unit === k}">${l}</button>`).join('')}</span><button type="button" class="kbx-btn" data-copy>表をコピー（スプシに貼れます）</button>${skip.size ? '<button type="button" class="kbx-text" data-unskip>見積・請求書作成済も入れる</button>' : ''}`;
        const t = groupsNow.reduce((a, x) => ({ n: a.n + x.n, amount: a.amount + (x.amount || 0), ship: a.ship + (x.ship || 0), net: a.net + (x.net || 0), cost: a.cost + (x.cost || 0), gross: a.gross + (x.gross || 0) }), { n: 0, amount: 0, ship: 0, net: 0, cost: 0, gross: 0 });
        const rate = (g, a) => g != null && a ? `${Math.round(g / a * 1000) / 10}%` : '';
        const tax = v => v == null ? null : Math.round(fix(v * 1.1));
        const prog = x => [x.wait ? `<span class="kbx-pg is-wait">未計算 ${x.wait}</span>` : '', x.ready ? `<span class="kbx-pg is-ready">請求できる ${x.ready}</span>` : '', x.done ? `<span class="kbx-pg is-done">作成済 ${x.done}</span>` : ''].join('') || '<span class="dash">—</span>';
        dataTable(area, {
          rows: groupsNow.map((x, i) => ({ ...x, i })), csvName: '加工の請求_集計', sort: {}, total: { n: `${t.n}件`, amount: yen(t.amount), ship: yen(t.ship), net: yen(t.net), tax: yen(tax(t.net)), cost: yen(t.cost), gross: `${yen(t.gross)}${rate(t.gross, t.amount) ? `（${rate(t.gross, t.amount)}）` : ''}` },
          columns: [
            ...(unit === 'case' ? [{ key: 'id', label: '加工ID' }] : []),
            { key: 'customer', label: '顧客', html: x => x.customer ? esc(x.customer) : '<span class="kbx-warn">顧客名が空</span>' },
            ...(unit === 'customer' ? [] : [{ key: 'site', label: '現場名', html: x => esc(x.site || '—') }]),
            { key: 'n', label: '案件数', num: true, html: x => `${x.n}件` },
            { key: 'prog', label: '請求の進み', noCsv: true, html: prog },
            { key: 'amount', label: '加工金額（税抜）', num: true, html: x => money(x.amount) }, { key: 'ship', label: '送料（税抜）', num: true, html: x => money(x.ship) }, { key: 'net', label: '請求合計（税抜）', num: true, html: x => `<b>${money(x.net)}</b>` }, { key: 'tax', label: '税込', num: true, html: x => money(tax(x.net)) },
            { key: 'cost', label: '加工原価', num: true, html: x => money(x.cost) }, { key: 'gross', label: '粗利', num: true, html: x => x.gross == null ? money(null) : `${money(x.gross)}<small class="kbx-rate${x.gross < 0 ? ' is-minus' : ''}">${rate(x.gross, x.amount)}</small>` },
            { key: 'go', label: '案件', noCsv: true, html: x => `<button type="button" class="kbx-mini" data-go="${x.i}">この${x.n}件を選ぶ</button>` },
          ],
        });
      };
      const copySum = async () => {
        const head = ['加工ID', '顧客名', '現場名', '案件数', '未計算', '請求できる', '請求書作成済', '加工金額(抜)', '送料(抜)', '請求合計(抜)', '税込', '加工原価', '粗利'];
        const text = [head, ...groupsNow.map(x => [x.id, x.customer, x.site, x.n, x.wait, x.ready, x.done, x.amount ?? '', x.ship ?? '', x.net ?? '', x.net == null ? '' : Math.round(fix(x.net * 1.1)), x.cost ?? '', x.gross ?? ''])].map(r => r.map(v => String(v ?? '').replace(/[\t\r\n]+/g, ' ')).join('\t')).join('\n');
        await putClip(text);
        toast(`${groupsNow.length}行をコピーしました`);
      };

      // ----- 絞り込みの小窓 -----
      const openDim = (btn, key) => {
        const [, label, get, fixed] = DIM.find(x => x[0] === key), count = new Map();
        all().filter(k => textOk(k) && pass(k, f, key)).forEach(k => count.set(get(k), (count.get(get(k)) || 0) + 1));
        f[key].forEach(v => { if (!count.has(v)) count.set(v, 0); });
        let vals = [...count.keys()];
        if (fixed) vals = [...fixed, ...vals.filter(v => !fixed.includes(v))];
        else if (key === 'closings') vals.sort((a, b) => closeRank(a) - closeRank(b));
        else vals.sort((a, b) => a.localeCompare(b, 'ja'));
        pop(btn, `<p class="kbx-pop-t">${label}</p>${vals.length > 8 ? '<input class="kbx-pop-q" type="search" placeholder="しぼる" aria-label="候補をしぼる" autofocus>' : ''}<div class="kbx-opts">${vals.map(v => `<label class="kbx-opt"><input type="checkbox" value="${esc(v)}" ${f[key].includes(v) ? 'checked' : ''}><span>${esc(v)}</span><small>${count.get(v) || 0}</small></label>`).join('') || '<p class="muted">候補がありません</p>'}</div>`, p => {
          p.querySelector('.kbx-pop-q')?.addEventListener('input', e => { const s = c.normText(e.target.value); p.querySelectorAll('.kbx-opt').forEach(o => { o.hidden = !c.normText(o.textContent).includes(s); }); });
          p.addEventListener('change', e => { if (e.target.type !== 'checkbox') return; f[key] = [...p.querySelectorAll('.kbx-opt input:checked')].map(i => i.value); saveF(); draw(); p._anchor = main.querySelector(`[data-fdim="${key}"]`); });
        });
      };
      const openAll = btn => pop(btn, `<p class="kbx-pop-t">絞り込み</p>${DIM.map(([key, label, get, fixed]) => {
        const count = new Map();
        all().filter(k => textOk(k) && pass(k, f, key)).forEach(k => count.set(get(k), (count.get(get(k)) || 0) + 1));
        f[key].forEach(v => { if (!count.has(v)) count.set(v, 0); });
        const vals = fixed ? [...fixed, ...[...count.keys()].filter(v => !fixed.includes(v))] : [...count.keys()].sort(key === 'closings' ? (a, b) => closeRank(a) - closeRank(b) : (a, b) => a.localeCompare(b, 'ja'));
        return `<details data-dimbox="${key}" ${f[key].length || key === 'customers' ? 'open' : ''}><summary>${label}${f[key].length ? `<b>${f[key].length}</b>` : ''}</summary><div class="kbx-opts">${vals.map(v => `<label class="kbx-opt"><input type="checkbox" value="${esc(v)}" ${f[key].includes(v) ? 'checked' : ''}><span>${esc(v)}</span><small>${count.get(v) || 0}</small></label>`).join('')}</div></details>`;
      }).join('')}<label class="kbx-opt kbx-late"><input type="checkbox" data-late ${f.late ? 'checked' : ''}><span>計算期限をすぎた案件だけ</span></label>`, p => {
        p.classList.add('is-wide');
        p.addEventListener('change', e => {
          if ('late' in e.target.dataset) f.late = e.target.checked;
          else { const box = e.target.closest('[data-dimbox]'); f[box.dataset.dimbox] = [...box.querySelectorAll('input:checked')].map(i => i.value); }
          saveF(); draw(); p._anchor = main.querySelector('[data-fall]');
        });
      });
      const span = (t, o, cl) => { const r = rangeOf({ type: t, off: o }, cl, today); return `${cl ? `${cl}なら ` : ''}${md(isoOf(r[0]))}〜${md(isoOf(r[1]))}`; };
      const openPeriod = btn => {
        const is = (t, o) => f.period?.type === t && (f.period.off || 0) === o;
        pop(btn, `<p class="kbx-pop-t">納品予定日で絞る</p><div class="kbx-pgrid">${[['当月締め', 'close', 0], ['前月締め', 'close', -1], ['当月', 'month', 0], ['前月', 'month', -1]].map(([l, t, o]) => `<button type="button" data-p="${t}:${o}" class="${is(t, o) ? 'is-on' : ''}"><b>${l}</b><small>${esc(span(t, o, t === 'close' ? '20日締め' : ''))}</small></button>`).join('')}</div><p class="kbx-pop-s">締めは、顧客ごとの締め日で区切ります。選んだあと ‹ › で月を動かせます。締め日が決まっていない顧客は、いつも出します。</p><div class="kbx-range"><input type="date" id="kbx-from" value="${esc(f.period?.from || '')}" aria-label="開始日"><span>〜</span><input type="date" id="kbx-to" value="${esc(f.period?.to || '')}" aria-label="終了日"></div><p class="kbx-err" hidden></p><button type="button" class="kbx-text" data-p="">すべての期間</button>`, (p, close) => {
          p.addEventListener('click', e => { const b = e.target.closest('[data-p]'); if (!b) return; const [t, o] = b.dataset.p.split(':'); f.period = t ? { type: t, off: Number(o) } : null; saveF(); close(); draw(); });
          p.addEventListener('change', () => { const from = p.querySelector('#kbx-from').value, to = p.querySelector('#kbx-to').value, er = p.querySelector('.kbx-err'); er.hidden = !(from && to && from > to); er.textContent = '開始日は終了日より前にしてください'; if (!er.hidden) return; f.period = from || to ? { from, to } : null; saveF(); draw(); p._anchor = main.querySelector('[data-fperiod]'); });
        });
      };
      const openConds = btn => {
        const body = () => { const list = readJson('kakoBillConds', []); return `<p class="kbx-pop-t">保存した条件</p><div class="kbx-opts">${list.map((x, i) => `<div class="kbx-cond"><button type="button" data-use="${i}">${esc(x.name)}</button><button type="button" class="kbx-x" data-rm="${i}" aria-label="${esc(x.name)}を消す">×</button></div>`).join('') || '<p class="muted">まだありません</p>'}</div><form class="kbx-condnew"><input type="text" maxlength="40" placeholder="今の条件に名前を付ける" aria-label="条件の名前"><button type="submit" class="kbx-btn is-main">保存</button></form>`; };
        pop(btn, body(), (p, close) => {
          p.addEventListener('click', e => {
            const list = readJson('kakoBillConds', []), u = e.target.closest('[data-use]'), x = e.target.closest('[data-rm]');
            if (u) { const it = list[u.dataset.use]; f = { ...EMPTY, ...it.f }; q = it.q || ''; $('kbx-q').value = q; saveF(); close(); draw(); }
            if (x) { e.stopPropagation(); list.splice(x.dataset.rm, 1); store.set('kakoBillConds', JSON.stringify(list)); p.innerHTML = body(); drawTop(); }
          });
          p.addEventListener('submit', e => {
            e.preventDefault();
            const name = p.querySelector('.kbx-condnew input').value.trim();
            if (!name) return;
            const list = readJson('kakoBillConds', []), i = list.findIndex(x => x.name === name), put = () => { if (i >= 0) list[i] = { name, f, q }; else list.push({ name, f, q }); store.set('kakoBillConds', JSON.stringify(list)); close(); drawTop(); toast(`条件「${name}」を保存しました`); };
            if (i >= 0) { close(); ask(`「${name}」を書きかえますか？`, '<p>同じ名前の条件があります。</p>', '書きかえる', put); } else put();
          });
        });
      };
      const openDeadline = btn => {
        const k = M.kako.find(x => x.id === btn.dataset.dl), x = deadlineOf(k), auto = nextClose(k.due, closingOf(k));
        pop(btn, `<p class="kbx-pop-t">${esc(k.id)} の計算期限</p><input type="date" class="kbx-pop-q" value="${esc(x.v)}" aria-label="計算期限" autofocus><div class="kbx-row">${auto ? `<button type="button" class="kbx-btn" data-auto>締め日に合わせる（${esc(md(auto))}）</button>` : ''}<button type="button" class="kbx-text" data-none>期限なし</button></div>`, (p, close) => {
          const put = (v, shut) => { const b = snap(k); rec(k).deadline = v; save(k); draw(); toast('計算期限を変えました', '元に戻す', () => { restore(k, b); draw(); }); if (shut) close(); };
          p.querySelector('input').addEventListener('change', e => { if (e.target.value) put(e.target.value); });
          p.addEventListener('click', e => { if (e.target.closest('[data-auto]')) put(auto, true); if (e.target.closest('[data-none]')) put('', true); });
        });
      };
      const openBill = btn => {
        const k = M.kako.find(x => x.id === btn.dataset.bill1);
        const cur = rec(k).billing, NOTE = { 未処理: 'まだ請求書を作っていない', 請求書作成済: '請求書を作った' };
        pop(btn, `<div class="kbx-menu kbx-bmenu" role="menu" aria-label="${esc(k.id)}の請求"><p class="kbx-bmenu-h">請求</p>${BILLING.map((s, i) => `<button type="button" role="menuitemradio" aria-checked="${cur === s}" data-s="${s}" ${cur === s ? 'aria-current="true"' : ''}><i class="kbx-bdot b-${i}" aria-hidden="true"></i><span>${esc(s)}${NOTE[s] ? `<small>${NOTE[s]}</small>` : ''}</span><svg class="kbx-bchk" width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="m3.500 8.500 3 3 6-7"/></svg></button>`).join('')}</div>`, (p, close) => p.addEventListener('click', e => { const b = e.target.closest('[data-s]'); if (b) { close(); setBilling([k], b.dataset.s, draw); } }));
      };

      main.onclick = null;
      const root = main.querySelector('#kbx-presets');
      const onClick = e => {
        if (!document.contains(root)) { main.removeEventListener('click', onClick); main.removeEventListener('change', onChange); main.removeEventListener('keydown', onKey); return; }
        const t = s => e.target.closest(s);
        let b;
        if ((b = t('[data-kbmode]'))) { mode = b.dataset.kbmode; store.set('kakoBillMode', mode); area._sort = undefined; document.getElementById('kbx-unit')?.remove(); draw(); }
        else if ((b = t('[data-preset]'))) { f = { ...f, calc: [], billing: [], late: false, ...STEPS[b.dataset.preset][1] }; saveF(); draw(); main.querySelector(`[data-preset="${b.dataset.preset}"]`)?.focus(); }
        else if ((b = t('[data-fall]'))) openAll(b);
        else if ((b = t('[data-fdrop]'))) { if (b.dataset.fdrop === 'late') f.late = false; else f[b.dataset.fdrop] = []; saveF(); draw(); main.querySelector('[data-fall]')?.focus(); }
        else if (t('[data-group]')) { grouped = !grouped; store.set('kakoBillGroup', grouped ? '1' : '0'); draw(); main.querySelector('[data-group]')?.focus(); }
        else if ((b = t('[data-lsize]'))) { const d = b.dataset.lsize; putSize(Math.max(70, Math.min(120, listSize() + Number(d)))); draw(); main.querySelector(`[data-lsize="${d}"]`)?.focus(); }
        else if (t('[data-copylist]')) copyList();
        else if ((b = t('[data-toinv]'))) { const ids = b.dataset.toinv.split(' '); setBilling(all().filter(k => ids.includes(k.id)), '請求書作成済', draw); }
        else if ((b = t('[data-fdim]'))) openDim(b, b.dataset.fdim);
        else if ((b = t('[data-fperiod]'))) openPeriod(b);
        else if ((b = t('[data-shift]'))) { const s = b.dataset.shift; f.period = { ...f.period, off: (f.period.off || 0) + Number(s) }; saveF(); draw(); main.querySelector(`[data-shift="${s}"]`)?.focus(); }
        else if (t('[data-fclear]')) { f = { ...EMPTY }; saveF(); draw(); }
        else if ((b = t('[data-conds]'))) openConds(b);
        else if (t('[data-onlytodo]')) { if (mode === 'sum') { skip.add('見積'); skip.add('請求書作成済'); } else { f.billing = ['未処理', '請工事', ...new Set(all().map(k => rec(k).billing).filter(s => !BILLING.includes(s)))]; saveF(); } draw(); }
        else if (t('[data-unskip]')) { skip.clear(); draw(); }
        else if ((b = t('[data-unit]'))) { unit = b.dataset.unit; store.set('kakoBillUnit', unit); area._sort = undefined; draw(); }
        else if (t('[data-copy]')) copySum();
        else if ((b = t('[data-go]'))) { picked = new Set(groupsNow[b.dataset.go].list.map(k => k.id)); mode = 'items'; store.set('kakoBillMode', mode); area._sort = undefined; document.getElementById('kbx-unit')?.remove(); draw(); }
        else if ((b = t('[data-dl]'))) openDeadline(b);
        else if ((b = t('[data-bill1]'))) openBill(b);
        else if ((b = t('[data-detail]'))) detail(M.kako.find(k => k.id === b.dataset.detail));
        else if (t('[data-unpick]')) { picked.clear(); draw(); }
        else if ((b = t('[data-setb]'))) setBilling(all().filter(k => picked.has(k.id)), b.dataset.setb, draw);
        else if ((b = t('.kbl tr[data-id]')) && !t('a, button, input, label') && !String(getSelection())) detail(M.kako.find(k => k.id === b.dataset.id));
        else if (t('[data-run]')) {
          const shown = [...area.querySelectorAll('[data-pick]')].map(i => i.dataset.pick).filter(id => picked.has(id)); // 画面の並びの順で進める
          if (shown.length > 1) store.set('kakoQueue', JSON.stringify({ ids: shown, done: [] })); else store.set('kakoQueue', 'null');
          picked.clear();
          const first = shown.find(id => rec(M.kako.find(k => k.id === id)).calc !== '計算済み') || shown[0];
          location.hash = `#/kako/${first}`;
        }
      };
      const onChange = e => {
        const s = e.target;
        if (s.matches('[data-pick]')) { if (s.checked) picked.add(s.dataset.pick); else picked.delete(s.dataset.pick); s.closest('tr')?.classList.toggle('kbx-on', s.checked); const a = area.querySelector('[data-pickall]'); if (a) { const n = area.querySelectorAll('[data-pick]').length; a.checked = picked.size === n; a.indeterminate = picked.size > 0 && picked.size < n; } drawBar(); }
        if (s.matches('[data-sortby]')) { sortBy = s.value; store.set('kakoBillSort', sortBy); draw(); main.querySelector('[data-sortby]')?.focus(); }
        if (s.matches('[data-pickgroup]')) { const v = s.dataset.pickgroup; v.split(' ').forEach(id => s.checked ? picked.add(id) : picked.delete(id)); draw(); area.querySelector(`[data-pickgroup="${v}"]`)?.focus(); }
        if (s.matches('[data-pickall]')) { rowsNow().forEach(k => s.checked ? picked.add(k.id) : picked.delete(k.id)); draw(); area.querySelector('[data-pickall]')?.focus(); }
        if (s.matches('[data-ship]')) {
          const k = M.kako.find(x => x.id === s.dataset.ship), v = parseNum(s.value);
          if (v === undefined) { toast('送料は0以上の数字か、空欄にしてください'); s.value = isNum(rec(k).shipping) ? num(rec(k).shipping) : ''; return; }
          if (v === rec(k).shipping) return;
          const before = snap(k);
          rec(k).shipping = v; save(k);
          const next = s.dataset.next || '';
          draw();
          if (next) { const i = area.querySelector(`[data-ship="${next}"]`); i?.focus(); i?.select(); }
          toast(`${k.id} の送料を保存しました`, '元に戻す', () => { restore(k, before); draw(); });
        }
      };
      const onKey = e => {
        const s = e.target;
        if (!s.matches?.('[data-ship]')) return;
        e.stopPropagation();
        if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); const list = [...area.querySelectorAll('[data-ship]')], n = list[list.indexOf(s) + (e.shiftKey ? -1 : 1)]; s.dataset.next = n?.dataset.ship || ''; s.blur(); const i = n && area.querySelector(`[data-ship="${n.dataset.ship}"]`); i?.focus(); i?.select(); }
        if (e.key === 'Escape') { const k = M.kako.find(x => x.id === s.dataset.ship); s.value = isNum(rec(k).shipping) ? num(rec(k).shipping) : ''; s.blur(); }
      };
      main.addEventListener('click', onClick);
      main.addEventListener('change', onChange);
      main.addEventListener('keydown', onKey);
      $('kbx-q').addEventListener('input', e => { q = e.target.value; draw(); });
      draw();
    };

    // ----- 詳細（右から出る） -----
    const infoPairs = k => { const r = rec(k), x = deadlineOf(k); return [['顧客', k.customer || '（空）'], ['締め日', closingOf(k)], ['加工依頼者', k.requester], ['受注日', ymd(k.ordered)], ['受注方法', k.how], ['納品予定日', ymd(k.due)], ['依頼メモ', k.memo], ['加工区分', r.kubun], ['依頼者区分', r.reqKind], ['依頼登録者', r.registrar], ['納品方法', r.delivery], ['事務入力者', r.clerk], ['計算期限', x.v ? `${ymd(x.v)}${x.auto ? '（自動）' : ''}` : '']]; };
    const SEC = { self: '自社加工', out: '外注加工', man: '手入力' };
    function detail(k) {
      const r = rec(k), s = totalsOf(k), src = (window.KAKO_COVERS || {})[k.id], p = k.code ? M.byCode[k.code] : null;
      const dlg = document.createElement('dialog');
      dlg.className = 'kbx-side';
      dlg.setAttribute('aria-label', `${k.id}の詳細`);
      dlg.innerHTML = `<header><div><small>${esc(k.id)}</small><h2>${esc(k.name || k.id)}</h2></div><button type="button" class="kbx-x" data-no aria-label="閉じる">×</button></header>
        <div class="kbx-side-b">${src ? `<img src="${esc(src)}" alt="依頼の写真">` : ''}
          <p class="kbx-card-tags">${facTag(factoryOf(k))}${calcTag(r.calc)}${billTag(r.billing)}</p>
          <dl class="kbx-dl is-money"><div><dt>加工金額（税抜）</dt><dd>${money(s.amount)}</dd></div><div><dt>送料（税抜）</dt><dd>${isNum(r.shipping) ? esc(yen(r.shipping)) : '未設定'}</dd></div><div class="is-main"><dt>請求合計（税抜）</dt><dd>${money(s.net)}</dd></div><div><dt>税込</dt><dd>${money(s.net == null ? null : Math.round(fix(s.net * 1.1)))}</dd></div><div><dt>原価</dt><dd>${money(s.cost)}</dd></div><div><dt>粗利</dt><dd>${money(s.gross)}</dd></div></dl>
          ${Object.entries(SEC).map(([key, label]) => { const ls = r.lines.filter(l => l.sec === key && filled(l)); return ls.length ? `<h3>${label}（${ls.length}）</h3><ul class="kbx-lines">${ls.map(l => { const x = calc(l); return `<li><span><b>${esc(l.note || '名前なし')}</b><small>${l.imported ? '明細は写していません' : esc([l.material, l.type, l.thick && `${l.thick}`, isNum(l.len) && `L${num(l.len)}`, l.vendor, isNum(l.qty) && `${num(l.qty)}本`, l.urgent === '即日' && '即日'].filter(Boolean).join('・'))}</small></span><span>${money(x.amount)}<small>原価 ${money(x.cost)}</small></span></li>`; }).join('')}</ul>` : ''; }).join('')}
          <h3>案件</h3><dl class="kbx-dl">${infoPairs(k).map(([l, v]) => `<div><dt>${l}</dt><dd>${esc(v || '—')}</dd></div>`).join('')}<div><dt>工事</dt><dd>${p ? link(`#/projects/${p.code}`, p.site) : '紐付けなし'}</dd></div></dl></div>
        <footer><a class="kbx-btn is-main" href="#/kako/${esc(k.id)}">${r.calc === '計算済み' ? '計算を見る・直す' : '計算する'}</a></footer>`;
      document.body.append(dlg);
      dlg.addEventListener('close', () => dlg.remove());
      dlg.addEventListener('click', e => { if (e.target === dlg || e.target.closest('[data-no], a')) dlg.close(); });
      dlg.showModal();
    }

    // ===================================================================
    // 加工計算（加工計算入力の代わり）
    // ===================================================================
    const NUMF = new Set(['len', 'qty', 'toriai', 'kosu', 'ana', 'te', 'pef', 'film', 'tema', 'gen', 'weight', 't', 'hole', 'price']);
    const NAME = { note: '部材', len: '長さ', qty: '本数', toriai: '取合', kosu: '工数', ana: '穴あけ', te: '手加工', pef: 'ペフ', film: 'フィルム', tema: '手間', gen: '原価', weight: '重量', t: '板厚', hole: '穴径', price: '販売価格', vendor: '外注先', memo: '備考' };
    // いつも出す欄と、押したときだけ出す欄（使わない欄は並べない）
    const MAINF = { self: ['note', 'mat', 'len', 'qty', 'toriai', 'kosu'], out: ['note', 'vendor', 'qty', 'gen'], man: ['note', 'qty', 'price'] };
    const MORE = { self: ['ana', 'te', 'pef', 'film', 'tema'], out: ['weight', 't', 'hole', 'memo'], man: ['mat', 'len', 'toriai', 'kosu', 'ana', 'te'] };
    const UNIT = { len: 'mm', gen: '円／枚', price: '円／本', weight: 'kg', t: 'mm', hole: 'φ' };
    const SEC_NOTE = { self: '材料と長さ、本数を入れると金額が出ます', out: '原価に1.2を掛けた額が販売価格になります', man: '販売価格を自分で決めるとき' };
    // スプシから貼るときの列の順
    const PASTE = { self: ['note', 'urgent', 'material', 'type', 'thick', 'len', 'qty', 'toriai', 'kosu', 'ana', 'te', 'pef', 'film', 'tema'], out: ['note', 'weight', 't', 'hole', 'vendor', 'memo', 'qty', 'gen'], man: ['note', 'material', 'type', 'thick', 'len', 'qty', 'toriai', 'kosu', 'ana', 'te', 'price'] };
    const matName = m => m[2] === '—' || !m[2] ? `${m[0]}` : `${m[0]} ${m[1]} ${m[2]}`;

    const matShort = l => l.thick === '—' || !l.thick ? l.material : `${l.type} ${l.thick}`;
    // 依頼のメモから、部材・材料・長さ・本数を読む。読めた分だけ返す
    const readMemo = memo => {
      const t = String(memo || '').normalize('NFKC'), out = {};
      const a = t.match(/L\s*=?\s*(\d{3,5})/i) || t.match(/(\d{3,5})\s*(?:mm|[x×*])/i), q = t.match(/(\d{1,4})\s*(?:本|枚)/);
      if (a) out.len = Number(a[1]);
      if (q) out.qty = Number(q[1]);
      const flat = t.replace(/\s/g, '').toLowerCase(), hit = KAKO_M.filter(m => m[0] === '自社ｺｲﾙ' && flat.includes((m[1] + m[2]).normalize('NFKC').replace(/\s/g, '').toLowerCase())).sort((x, y) => String(y[2]).length - String(x[2]).length)[0];
      if (hit) Object.assign(out, { material: hit[0], type: hit[1], thick: String(hit[2]) });
      const w = t.trim().split(/\s+/)[0] || '';
      if (w && !/\d/.test(w) && !KAKO_M.some(m => w.toLowerCase().includes(String(m[1]).normalize('NFKC').toLowerCase()) && m[1] !== '—')) out.note = w;
      return out.len || out.qty ? out : null;
    };

    // 写真：つかんで動かす、ホイールと＋−で大きさ、回す。向きと大きさは案件ごとに覚える（開いている間）
    const viewState = new Map();
    const viewer = (box, src, key) => {
      const v = viewState.get(key) || { z: 1, rot: 0, x: 0, y: 0 };
      viewState.set(key, v);
      box.innerHTML = `<div class="kv-stage"><img src="${esc(src)}" alt="依頼の写真" draggable="false"></div><div class="kv-tools" role="group" aria-label="写真の見え方"><button type="button" data-kv="out" aria-label="小さく">−</button><button type="button" data-kv="in" aria-label="大きく">＋</button><button type="button" data-kv="rot" aria-label="右へ回す"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M20 12a8 8 0 1 1-2.500-5.800"/><path d="M20 3v5h-5"/></svg></button><button type="button" data-kv="fit">全体</button></div>`;
      const st = box.querySelector('.kv-stage'), img = box.querySelector('img'), pts = new Map();
      const put = () => {
        const iw = img.naturalWidth || 4, ih = img.naturalHeight || 3, side = v.rot % 180 !== 0;
        box.style.setProperty('--ratio', side ? `${ih} / ${iw}` : `${iw} / ${ih}`);
        const w = st.clientWidth, h = st.clientHeight;
        if (!w || !h) return;
        const fit = Math.min(w / (side ? ih : iw), h / (side ? iw : ih)), dw = iw * fit * v.z, dh = ih * fit * v.z, mx = Math.max(0, ((side ? dh : dw) - w) / 2), my = Math.max(0, ((side ? dw : dh) - h) / 2);
        v.x = Math.max(-mx, Math.min(mx, v.x));
        v.y = Math.max(-my, Math.min(my, v.y));
        img.style.width = `${dw}px`;
        img.style.height = `${dh}px`;
        img.style.transform = `translate(-50%, -50%) translate(${v.x}px, ${v.y}px) rotate(${v.rot}deg)`;
        st.classList.toggle('can-move', v.z > 1);
      };
      const zoom = (z, cx = 0, cy = 0) => { const n = Math.max(1, Math.min(6, z)), k = n / v.z; v.x = cx - (cx - v.x) * k; v.y = cy - (cy - v.y) * k; v.z = n; put(); };
      const at = e => { const b = st.getBoundingClientRect(), z = b.width / st.clientWidth || 1; return [(e.clientX - b.left - b.width / 2) / z, (e.clientY - b.top - b.height / 2) / z]; };
      st.addEventListener('wheel', e => { e.preventDefault(); zoom(v.z * (e.deltaY < 0 ? 1.15 : 1 / 1.15), ...at(e)); }, { passive: false });
      st.addEventListener('pointerdown', e => { pts.set(e.pointerId, at(e)); try { st.setPointerCapture(e.pointerId); } catch { /* 取れなくても動く */ } });
      st.addEventListener('pointermove', e => {
        const old = pts.get(e.pointerId);
        if (!old) return;
        const cur = at(e);
        if (pts.size === 2) {
          const o = [...pts].find(([i]) => i !== e.pointerId)[1], a = Math.hypot(old[0] - o[0], old[1] - o[1]), b = Math.hypot(cur[0] - o[0], cur[1] - o[1]);
          if (a > 0) zoom(v.z * b / a, (cur[0] + o[0]) / 2, (cur[1] + o[1]) / 2);
        } else { v.x += cur[0] - old[0]; v.y += cur[1] - old[1]; put(); }
        pts.set(e.pointerId, cur);
      });
      ['pointerup', 'pointercancel'].forEach(n => st.addEventListener(n, e => pts.delete(e.pointerId)));
      st.addEventListener('dblclick', e => { if (v.z > 1) zoom(1); else zoom(2.5, ...at(e)); });
      box.querySelector('.kv-tools').addEventListener('click', e => {
        const b = e.target.closest('[data-kv]')?.dataset.kv;
        if (b === 'in') zoom(v.z * 1.4);
        if (b === 'out') zoom(v.z / 1.4);
        if (b === 'rot') { v.rot = (v.rot + 90) % 360; v.x = v.y = 0; put(); }
        if (b === 'fit') { v.z = 1; v.x = v.y = 0; put(); }
      });
      img.addEventListener('load', put);
      put();
      if (window.ResizeObserver) new ResizeObserver(put).observe(st);
    };

    views.kakoRoom = function (id) {
      const k = M.kako.find(x => x.id === id);
      if (!k) return page('加工が見つかりません', `加工ID ${esc(id)} はありません。<a href="#/kakobill">加工の請求へ</a>`, '');
      closeMap = null;
      let r = rec(k), queue = readJson('kakoQueue', null), err = '';
      if (queue && !queue.ids.includes(k.id)) queue = null;
      const src = (window.KAKO_COVERS || {})[k.id], p = k.code ? M.byCode[k.code] : null, opened = new WeakMap();
      const locked = () => r.billing === '請求書作成済';
      const facts = [k.customer ? `<b>${esc(k.customer)}</b>` : '<b class="kbx-warn">顧客名が空</b>', esc(closingOf(k) === '未設定' ? '締め日 未設定' : closingOf(k)), k.due ? `納品 ${esc(ymd(k.due))}` : '', k.ordered ? `受注 ${esc(ymd(k.ordered))}` : '', k.requester ? `依頼 ${esc(k.requester)}` : '', p ? `工事 ${link(`#/projects/${p.code}`, p.site)}` : ''].filter(Boolean);
      const info = `<div class="kcx-info">
              <details class="kcx-more" ${matchMedia('(min-width: 75rem)').matches ? 'open' : ''}><summary>案件の情報<small id="kcx-dl"></small></summary><div class="kcx-form" id="kcx-form"></div></details>
              <details class="kcx-more"><summary>計算のしかた</summary><p>自社加工の単価＝（m単価÷取合＋工数×50＋穴あけ×100＋手加工×300＋ペフ×200＋フィルム×220＋手間×100）×長さ（m）を10円単位に四捨五入。販売価格＝単価×1.2（即日は×1.3）を10円単位に切り上げ。原価＝m単価×長さ（m）÷取合×本数。</p><p>外注加工の販売価格＝原価×1.2を10円単位に四捨五入（即日でも同じ）。手入力は、材料が空なら原価0円で数えます。</p><p>穴あけや手加工にも長さを掛けるのは、もとのスプレッドシートの式と同じです。m単価は ${link('#/m/materials', '材料単価')} から取ります。</p></details>
            </div>`;
      page(k.name || k.id, '', `
        <div id="kcx-queue"></div>
        <div class="kcx-head"><p class="kcx-facts">${facts.map(x => `<span>${x}</span>`).join('')}</p><div class="kcx-tags" id="kcx-tags"></div></div>
        <div class="kcx-body ${src ? 'has-photo' : ''}" id="kcx-body">
          ${src ? `<aside class="kcx-side" aria-label="依頼の写真"><div class="kcx-view" id="kcx-view"></div><button type="button" class="kcx-phone" data-photo aria-label="依頼の写真を大きくする"><img src="${esc(src)}" alt="依頼の写真"><em>押すと大きくなります</em></button>${info}</aside><div class="kcx-split" role="separator" aria-orientation="vertical" aria-label="写真の幅を変える" tabindex="0"></div>` : ''}
          <div class="kcx-work">
            ${k.memo ? `<div class="kcx-memo"><p><small>依頼のメモ</small>${esc(k.memo)}</p><span id="kcx-read"></span></div>` : ''}
            <div id="kcx-ai" class="kcx-ai" hidden></div>
            <div id="kcx-lock"></div>
            <div id="kcx-secs"></div>
            <div class="kcx-foot"><div id="kcx-adds"></div><label class="kf kcx-ship"><span>送料（税抜）</span><input type="text" inputmode="numeric" data-f="shipping" placeholder="なし"></label></div>
            <p class="kcx-keys">Enter で次の欄、行の最後で次の行　／　Ctrl＋Enter で計算完了　／　スプシからそのまま貼り付け</p>
          </div>
          <aside class="kcx-panel" aria-label="合計と案件の情報">
            <div class="kbx-bar kcx-bar" id="kcx-bar"></div>
            ${src ? '' : info}
          </aside>
        </div>
        <datalist id="kcx-vendors">${[...new Set((MS.partners || []).map(x => x[2] || x[1]))].map(v => `<option value="${esc(v)}">`).join('')}</datalist>`, breadcrumb([['#/kakobill', '加工の請求']], k.id));
      main.classList.add('kcx', 'kbx-has-bar');
      document.querySelectorAll('[data-nav]').forEach(a => { const on = a.dataset.nav === 'kakobill'; a.toggleAttribute('data-current', on); if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
      const $ = x => document.getElementById(x), secs = $('kcx-secs');
      if (!r.lines.length) r.lines.push(blank(r.kubun === '外注' ? 'out' : 'self'));

      const opts = (list, cur, empty) => `${empty ? '<option value=""></option>' : ''}${list.map(v => `<option value="${esc(v)}" ${String(v) === String(cur) ? 'selected' : ''}>${esc(v)}</option>`).join('')}`;
      const uniq = a => [...new Set(a.map(String))];
      const choices = (l, key) => key === 'material' ? uniq(KAKO_M.map(m => m[0])) : key === 'type' ? uniq(KAKO_M.filter(m => m[0] === l.material).map(m => m[1])) : uniq(KAKO_M.filter(m => m[0] === l.material && m[1] === l.type).map(m => m[2]));
      const withMat = (l, key) => l.sec === 'man' && (key === 'len' || key === 'toriai');
      const isOpen = (l, key) => opened.get(l)?.has(key) || (key === 'mat' ? !!l.material : withMat(l, key) ? !!l.material || isNum(l.len) : l[key] !== '' && l[key] != null && l[key] !== 0);
      const fld = (l, i, key) => {
        const dis = locked() ? 'disabled' : '';
        if (key === 'mat') return `<div class="kf f-mat"><span>材料</span><button type="button" data-mat="${i}" data-k="mat" ${dis} aria-haspopup="dialog"><b>${l.material ? esc(matShort(l)) : '選ぶ'}</b><small data-m></small></button></div>`;
        const label = l.sec === 'out' && key === 'note' ? '品名' : l.sec === 'out' && key === 'qty' ? '数量' : NAME[key], at = `data-i="${i}" data-k="${key}" aria-label="${esc(label)}" ${dis}`, unit = UNIT[key] || '';
        return NUMF.has(key) ? `<label class="kf f-num f-${key}"><span>${label}${unit ? `<i>${unit}</i>` : ''}</span><input type="text" inputmode="decimal" autocomplete="off" ${at} value="${isNum(l[key]) ? l[key] : ''}"></label>` : `<label class="kf f-${key}"><span>${label}</span><input type="text" autocomplete="off" ${key === 'vendor' ? 'list="kcx-vendors"' : ''} ${at} value="${esc(l[key] || '')}"></label>`;
      };
      const lineHtml = ([l, i], o) => {
        const on = MORE[l.sec].filter(x => isOpen(l, x)), off = locked() ? [] : MORE[l.sec].filter(x => !isOpen(l, x) && !withMat(l, x));
        return `<li class="kl" data-row="${i}"><div class="kl-main m-${l.sec}"><span class="kl-no">${o + 1}</span>${MAINF[l.sec].map(x => fld(l, i, x)).join('')}<div class="kl-amt"><output data-o="amount"></output><small data-price></small></div></div>
          <div class="kl-sub">${l.sec === 'self' ? `<button type="button" class="kl-fast ${l.urgent === '通常' ? '' : 'is-now'}" data-urgent="${i}" aria-pressed="${l.urgent !== '通常'}" ${locked() ? 'disabled' : ''}>即日</button>${locked() ? '' : `<button type="button" class="kl-plus" data-ito="${i}" aria-haspopup="dialog">糸巾から取合</button>`}` : ''}${on.map(x => fld(l, i, x)).join('')}${off.map(x => `<button type="button" class="kl-plus" data-plus="${i}" data-x="${x}">＋${x === 'mat' ? '材料と長さ' : NAME[x]}</button>`).join('')}<span class="kl-cost" data-cost></span>${locked() ? '' : `<button type="button" class="kl-copy" data-copyrow="${i}" aria-label="${o + 1}行目と同じ内容の行を足す">複製</button><button type="button" class="kl-menu" data-rowmenu="${i}" aria-haspopup="menu" aria-label="${o + 1}行目を動かす・消す">⋯</button>`}</div></li>`;
      };
      const drawSecs = () => {
        const imp = r.lines.findIndex(l => l.imported), has = Object.keys(SEC).filter(sec => r.lines.some(l => l.sec === sec && !l.imported));
        secs.innerHTML = `${imp >= 0 ? `<section class="kcx-imp"><p><b>kintone の合計だけを写しています</b><small>請求 ${esc(yen(r.lines[imp].amount))}　原価 ${esc(yen(r.lines[imp].cost))}。明細の中身はまだ写していません。</small></p>${locked() ? '' : '<button type="button" class="kbx-btn" data-redo>明細を入れて計算し直す</button>'}</section>` : ''}${has.map(sec => `<section class="kcx-sec" data-sec="${sec}"><header><h2>${SEC[sec]}</h2><p class="kcx-sub" data-sub="${sec}"></p></header><ol class="kl-list">${r.lines.map((l, i) => [l, i]).filter(([l]) => l.sec === sec && !l.imported).map(lineHtml).join('')}</ol></section>`).join('')}`;
        $('kcx-adds').innerHTML = locked() || (imp >= 0 && !has.length) ? '' : `<div class="kcx-adds">${Object.entries(SEC).map(([sec, t]) => `<button type="button" data-add="${sec}" title="${SEC_NOTE[sec]}">＋ ${t}</button>`).join('')}${copyFrom().length ? '<button type="button" class="is-from" data-from aria-haspopup="dialog">前の案件から写す</button>' : ''}</div>`;
        main.querySelector('.kcx-keys').hidden = locked();
        drawRead();
        drawAi();
        refresh();
      };
      // メモから入れる：まだ何も打っていないときだけ出す
      const isFresh = () => !locked() && r.lines.every(l => !l.imported && !filled(l));
      const drawRead = () => {
        const el = $('kcx-read'), m = el && isFresh() ? readMemo(k.memo) : null;
        if (el) el.innerHTML = m ? `<button type="button" class="kbx-btn" data-readmemo>メモから入れる</button><small>${esc([m.note, m.type && `${m.type} ${m.thick}`, m.len && `${m.len}mm`, m.qty && `${m.qty}本`].filter(Boolean).join('・'))}</small>` : '';
      };
      // AI の読み取り候補：写真とメモを Claude に読ませて、空いている欄に薄く出す。確定は人が押す（Tab か［入れる］）
      const AI_KEY = 'kakoAi:' + k.id, AIF = ['note', 'len', 'qty', 'toriai', 'kosu', 'ana'];
      let ai = (() => { try { return JSON.parse(store.get(AI_KEY) || 'null'); } catch (e) { return null; } })(), aiBusy = null, aiErr = '';
      const aiLab = m => m[0] === '自社ｺｲﾙ' ? `${m[1]} ${m[2]}` : m[0], aiMats = KAKO_M.map(aiLab);
      const aiNs = () => window.__kakoAi || (window.__kakoAi = window.claude?.use ? window.claude.use('sample').catch(() => null) : Promise.resolve(null));
      const aiOk = () => !locked() && (src || k.memo);
      const aiText = c => [c.note, c.mat, isNum(c.len) && `${c.len}mm`, isNum(c.qty) && `${c.qty}本`, isNum(c.toriai) && `取合${c.toriai}`, isNum(c.ana) && `穴${c.ana}`].filter(Boolean).join('・');
      const aiFields = c => { const o = {}; AIF.forEach(x => { if (x === 'note' ? c.note : isNum(c[x])) o[x] = c[x]; }); const m = c.mat && KAKO_M.find(m => aiLab(m) === c.mat); if (m) Object.assign(o, { material: m[0], type: m[1], thick: String(m[2]) }); if (c.urgent) o.urgent = '即日'; return o; };
      const selfRows = () => r.lines.map((l, i) => [l, i]).filter(([l]) => l.sec === 'self' && !l.imported);
      // 候補 j は、自社加工の j 行目の空いている欄に薄く出す
      const aiGhost = () => {
        secs.querySelectorAll('[data-ai]').forEach(x => { x.removeAttribute('data-ai'); x.placeholder = ''; x.closest('.kf')?.classList.remove('is-ai'); });
        if (!ai || locked()) return;
        const rows = selfRows();
        ai.rows.forEach((c, j) => {
          const row = rows[j]; if (!row) return;
          const [l, i] = row;
          Object.entries(aiFields(c)).forEach(([x, v]) => {
            const inp = at(i, x);
            if (!inp || inp.value !== '' || !AIF.includes(x)) return;
            inp.dataset.ai = String(v); inp.placeholder = String(v); inp.closest('.kf')?.classList.add('is-ai');
          });
        });
      };
      const drawAi = async () => {
        const el = $('kcx-ai'); if (!el) return;
        const ns = aiOk() ? await aiNs() : null;
        if (!document.contains(el)) return;
        el.hidden = !ns;
        if (!ns) return;
        const rows = selfRows(), used = j => { const row = rows[j]; return row && Object.entries(aiFields(ai.rows[j])).every(([x, v]) => String(row[0][x] ?? '') === String(v)); };
        el.innerHTML = aiBusy ? `<p class="kcx-ai-head"><b class="kcx-ai-mark" aria-hidden="true">AI</b><span>写真とメモを読んでいます…</span><button type="button" class="kbx-btn" data-aistop>やめる</button></p>`
          : ai ? `<div class="kcx-ai-head"><b class="kcx-ai-mark" aria-hidden="true">AI</b><span>読み取りの候補 ${ai.rows.length}行<small>空いている欄に薄く出ています。Tab で入ります</small></span><span class="kcx-ai-act">${ai.rows.length ? '<button type="button" class="kbx-btn" data-aiall>全部入れる</button>' : ''}<button type="button" class="kbx-btn" data-airead>読み直す</button><button type="button" class="kbx-btn" data-aiclear aria-label="候補を消す">消す</button></span></div>
            ${ai.rows.length ? `<ol class="kcx-ai-rows">${ai.rows.map((c, j) => `<li class="${used(j) ? 'is-used' : ''}"><span>${esc(aiText(c) || '（読めませんでした）')}</span>${c.why ? `<small>${esc(c.why)}</small>` : ''}<button type="button" class="kl-plus" data-aione="${j}">${used(j) ? '入れた' : rows[j] ? `${j + 1}行目に入れる` : '行を足して入れる'}</button></li>`).join('')}</ol>` : ''}
            ${ai.note ? `<p class="kcx-ai-note">${esc(ai.note)}</p>` : ''}`
          : `<p class="kcx-ai-head"><b class="kcx-ai-mark" aria-hidden="true">AI</b><span>${src ? '写真とメモ' : 'メモ'}から候補を出します<small>${aiErr ? esc(aiErr) : '入る前に薄く出るので、見て選べます'}</small></span><button type="button" class="kbx-btn" data-airead>AI で読む</button></p>`;
        aiGhost();
      };
      const aiRead = async () => {
        const ns = await aiNs(); if (!ns || aiBusy) return;
        aiBusy = new AbortController(); aiErr = ''; drawAi();
        const sig = aiBusy.signal;
        try {
          const lim = await ns.limits?.().catch(() => ({})) || {};
          const images = src && lim.images ? [await (await fetch(src)).blob()] : [];
          const prompt = `あなたは板金工場の事務を手伝います。工場あての加工の依頼（手書きの写真や LINE のメモ）を読んで、請求の明細の候補を作ってください。
決まり：
- 読めないところは空にする。推測で数字を作らない。
- 1つの部材は1行。同じ部材の寸法メモが分かれて書いてあるだけなら、1行にまとめる。
- note は部材の名前だけ（12文字まで。寸法や材料は入れない）。例：ケラバ水切、FB、笠木。
- mat は次の一覧から、文字どおり1つ選ぶ。はっきりしないときは空：${aiMats.join(' / ')}
- why は、写真やメモのどこから読んだかを20文字くらいで。
- 全体の note は、人が確かめるべきことを2文まで。社内の人が読むやさしい日本語で、英語の項目名（urgent など）は書かない。
依頼のメモ：${k.memo || '（なし）'}
現場：${k.name || ''}
写真：${images.length ? 'あり（添付）' : 'なし'}
JSON だけで答える：{"rows":[{"note":"","mat":"","len":長さmm,"qty":本数,"toriai":取合,"kosu":工数,"ana":穴あけの数,"urgent":即日ならtrue,"why":""}],"note":""}`;
          const v = await ns.json(prompt, { images, signal: sig, modelTier: 'default' });
          const n = x => { const y = Number(String(x ?? '').replace(/[^0-9.]/g, '')); return x === '' || x == null || !isFinite(y) || y <= 0 ? '' : y; };
          ai = { at: Date.now(), note: String(v?.note || '').slice(0, 160), rows: (Array.isArray(v?.rows) ? v.rows : []).slice(0, 20).map(c => ({ note: String(c?.note || '').slice(0, 20), mat: aiMats.includes(String(c?.mat || '')) ? String(c.mat) : '', len: n(c?.len), qty: n(c?.qty), toriai: n(c?.toriai), kosu: n(c?.kosu), ana: n(c?.ana), urgent: c?.urgent === true, why: String(c?.why || '').slice(0, 60) })) };
          store.set(AI_KEY, JSON.stringify(ai));
        } catch (e) {
          aiErr = sig.aborted ? '' : e?.code === 'not_granted' ? 'AI を使う許可がありません' : e?.code === 'rate_limited' ? 'いまは混んでいます。少しあとでもう一度' : '読めませんでした。もう一度押してください';
        }
        aiBusy = null; drawAi();
      };
      const aiPut = j => {
        const c = ai?.rows[j]; if (!c) return;
        undoable(`AI の候補を${j + 1}行目に入れました。写真と見くらべてください`, () => {
          let row = selfRows()[j];
          while (!row) { r.lines.push(blank('self')); row = selfRows()[j]; }
          Object.assign(row[0], aiFields(c));
        });
      };
      // 前の案件から写す：同じ顧客を先に、新しい順で
      const copyFrom = () => M.kako.filter(x => x.id !== k.id && inCompany(x.company) && rec(x).lines.some(l => !l.imported && filled(l))).sort((a, b) => (b.customer === k.customer) - (a.customer === k.customer) || (a.id < b.id ? 1 : -1));
      const openFrom = btn => pop(btn, '<input class="kbx-pop-q" type="search" placeholder="現場・顧客・部材" aria-label="写す案件を探す" autofocus><div class="kbx-mats kbx-froms"></div>', (pp, close, place) => {
        pp.classList.add('is-mat');
        const box = pp.querySelector('.kbx-froms'), inp = pp.querySelector('input'), src2 = copyFrom().map(x => ({ x, ls: rec(x).lines.filter(l => !l.imported && filled(l)) }));
        const show = () => {
          const w = inp.value.normalize('NFKC').toLowerCase().trim();
          box.innerHTML = src2.filter(({ x, ls }) => [x.id, x.name, x.customer, ...ls.map(l => l.note)].join(' ').normalize('NFKC').toLowerCase().includes(w)).slice(0, 30).map(({ x, ls }) => `<button type="button" data-v="${esc(x.id)}"><span>${esc(x.name || x.id)}${x.customer === k.customer && k.customer ? '<em>同じ顧客</em>' : ''}<small>${esc(ls.slice(0, 2).map(l => [l.note, isNum(l.len) ? `${l.len}mm` : '', isNum(l.qty) ? `${l.qty}本` : ''].filter(Boolean).join(' ')).join('、'))}${ls.length > 2 ? ` ほか${ls.length - 2}行` : ''}</small></span><small>${ls.length}行</small></button>`).join('') || '<p>当てはまる案件はありません</p>';
        };
        inp.addEventListener('input', show);
        box.addEventListener('click', e => {
          const b = e.target.closest('[data-v]');
          if (!b) return;
          const { x, ls } = src2.find(s => s.x.id === b.dataset.v);
          close();
          undoable(`${x.id} から${ls.length}行を写しました。単価は今のものです`, () => { r.lines = r.lines.filter(l => l.imported || filled(l)); ls.forEach(l => { const n = { ...l }; delete n.id; delete n.mp; r.lines.push(n); }); });
        });
        show();
        place();
      });
      // 糸巾から取合の目安を出す。板の幅は選んだものを覚える
      const openIto = btn => {
        const i = Number(btn.dataset.ito), l = r.lines[i];
        pop(btn, `<p class="kbx-pop-t">糸巾から取合の目安</p><label class="kf"><span>糸巾 <i>mm</i></span><input type="text" inputmode="numeric" data-w autofocus></label><label class="kf"><span>材料の幅 <i>mm</i></span><input type="text" inputmode="numeric" data-cw value="${esc(store.get('kakoCoilW') || '')}" placeholder="例：1000"></label><p class="kcx-ito" role="status">糸巾と材料の幅を入れると出ます</p><button type="button" class="kbx-btn is-main" data-use disabled>取合に入れる</button>`, (pp, close) => {
          pp.classList.add('is-ito');
          let n = null;
          const show = () => {
            const a = parseNum(pp.querySelector('[data-w]').value), b = parseNum(pp.querySelector('[data-cw]').value), ok = isNum(a) && isNum(b) && a > 0 && b >= a;
            n = ok ? Math.floor(b / a) : null;
            pp.querySelector('.kcx-ito').innerHTML = ok ? `<b>${n}本取り</b>　残り ${Math.round((b - a * n) * 10) / 10}mm` : isNum(a) && isNum(b) && a > b ? '糸巾が材料の幅より大きいです' : '糸巾と材料の幅を入れると出ます';
            pp.querySelector('[data-use]').disabled = !ok;
          };
          const use = () => { if (!n) return; store.set('kakoCoilW', String(parseNum(pp.querySelector('[data-cw]').value))); close(); l.toriai = n; touched(); drawSecs(); at(i, 'toriai')?.focus(); };
          pp.addEventListener('input', show);
          pp.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); use(); } });
          pp.querySelector('[data-use]').addEventListener('click', use);
        });
      };
      const refresh = () => {
        const sub = {}, kinds = new Set(r.lines.filter(l => !l.imported).map(l => l.sec));
        r.lines.forEach((l, i) => {
          const x = calc(l);
          if (!l.imported) sub[l.sec] = (sub[l.sec] || 0) + (x.amount || 0);
          const li = secs.querySelector(`[data-row="${i}"]`);
          if (!li) return;
          li.querySelector('[data-o="amount"]').textContent = x.amount == null ? '—' : yen(x.amount);
          li.classList.toggle('is-empty', x.amount == null);
          li.querySelector('[data-price]').textContent = l.sec !== 'man' && x.price != null ? `${num(x.price)}円／${l.sec === 'out' ? '枚' : '本'}` : '';
          li.querySelector('[data-cost]').textContent = [x.unit == null ? '' : l.sec === 'man' ? `計算だと単価 ${num(x.unit)}` : `単価 ${num(x.unit)}`, x.cost != null && x.amount != null ? `原価 ${num(x.cost)}` : ''].filter(Boolean).join('・');
          const m = li.querySelector('[data-m]');
          if (m) { m.textContent = l.material ? `${x.m == null ? '単価なし' : `${num(x.m)}円／m`}${matShort(l) === l.material ? '' : `・${l.material}`}` : ''; m.classList.toggle('is-none', !!l.material && x.m == null); }
        });
        Object.entries(sub).forEach(([s, v]) => { const el = secs.querySelector(`[data-sub="${s}"]`); if (el) el.innerHTML = kinds.size > 1 && v ? `<b>${esc(yen(v))}</b>` : ''; });
        drawBar();
      };
      const drawForm = () => {
        const x = deadlineOf(k), f2 = (label, ctl) => `<label class="kf"><span>${label}</span>${ctl}</label>`, dis = locked() ? 'disabled' : '';
        const sel = (key, list, cur, dd = dis) => `<select data-f="${key}" ${dd}>${opts(list, cur, !list.includes(cur))}</select>`, txt = key => `<input type="text" data-f="${key}" value="${esc(r[key])}" ${dis}>`;
        $('kcx-form').innerHTML = f2(`計算期限${x.auto ? '<i title="締め日から自動で入れています">自動</i>' : ''}`, `<input type="date" data-f="deadline" value="${esc(x.v)}">`) + f2('加工区分', sel('kubun', ['自社加工', '外注'], r.kubun)) + f2('依頼者区分', sel('reqKind', ['社内', '社外'], r.reqKind)) + f2('納品方法', txt('delivery')) + f2('依頼登録者', txt('registrar')) + f2('事務入力者', txt('clerk'));
        $('kcx-dl').innerHTML = x.v && r.calc !== '計算済み' ? `<span class="${isLate(k) ? 'kbx-warn' : ''}">期限 ${esc(ymd(x.v))}${isLate(k) ? ' すぎ' : ''}</span>` : '';
        const sh = main.querySelector('[data-f="shipping"]');
        if (document.activeElement !== sh) sh.value = isNum(r.shipping) ? num(r.shipping) : '';
        sh.disabled = locked();
        $('kcx-tags').innerHTML = `<span class="kcx-tl">加工</span>${facTag(factoryOf(k))}<span class="kcx-tl">計算</span>${calcTag(r.calc)}<label class="kcx-bill"><span>請求</span>${sel('billing', BILLING.includes(r.billing) ? BILLING : [r.billing, ...BILLING], r.billing, '')}</label>`;
        $('kcx-lock').innerHTML = locked() ? '<p class="kcx-locked"><span>請求書作成済なので、明細は直せません。</span><button type="button" class="kbx-btn" data-unlock>未処理に戻して直す</button></p>' : '';
      };
      const drawQueue = () => {
        $('kcx-queue').innerHTML = queue ? `<nav class="kcx-queue" aria-label="続けて計算"><b>${queue.ids.length}件中 ${queue.done.length}件 済み</b><ol>${queue.ids.map(q => { const kk = M.kako.find(x => x.id === q); return `<li><a href="#/kako/${esc(q)}" class="${queue.done.includes(q) ? 'is-done' : ''}" ${q === k.id ? 'aria-current="step"' : ''} title="${esc(kk?.name || '')}">${esc(kk?.name || q)}</a></li>`; }).join('')}</ol><button type="button" class="kbx-text" data-qend>続けるのをやめる</button></nav>` : '';
      };
      // 次の計算：期限の近い順に、まだの案件を1件
      const upNext = () => M.kako.filter(x => x.id !== k.id && inCompany(x.company) && rec(x).calc !== '計算済み').sort((a, b) => ((deadlineOf(a).v || '9') + a.id < (deadlineOf(b).v || '9') + b.id ? -1 : 1))[0];
      const drawBar = () => {
        const s = sums(r), done = r.calc === '計算済み', t = r.at ? new Date(r.at) : null, nx = done && !queue ? upNext() : null;
        $('kcx-bar').innerHTML = `<p class="kcx-state ${err ? 'is-err' : ''}" role="status">${err ? esc(err) : done ? '計算済みです' : t ? `自動で保存しました ${String(t.getHours()).padStart(2, '0')}:${String(t.getMinutes()).padStart(2, '0')}` : '入れると自動で保存します'}</p><dl class="kcx-tot"><div><dt>加工金額</dt><dd>${money(s.amount)}</dd></div><div><dt>送料</dt><dd>${isNum(r.shipping) ? esc(yen(r.shipping)) : '<span class="dash">—</span>'}</dd></div><div class="is-main"><dt>請求合計（税抜）</dt><dd>${money(s.net)}</dd></div><div><dt>税込</dt><dd>${money(s.tax)}</dd></div><div><dt>原価</dt><dd>${money(s.cost)}</dd></div><div><dt>粗利</dt><dd>${money(s.gross)}${s.gross != null && s.amount ? `<small>${Math.round(s.gross / s.amount * 100)}%</small>` : ''}</dd></div></dl>
          <div class="kcx-go">${done ? (queue ? '<button type="button" class="kbx-btn is-main" data-next>このまま次へ</button>' : `<button type="button" class="kbx-btn ${nx ? '' : 'is-main'}" data-next>一覧へ戻る</button>${nx ? `<a class="kbx-btn is-main" href="#/kako/${esc(nx.id)}" title="${esc(nx.name || nx.id)}">次の計算へ</a>` : ''}`) : `<button type="button" class="kbx-btn" data-later>${queue ? '途中のまま次へ' : '途中で閉じる'}</button><button type="button" class="kbx-btn is-main" data-done title="Ctrl＋Enter でも完了できます">${queue ? '完了して次へ' : '計算完了'}</button>`}</div>`;
      };
      // 明細を直したら「計算途中」になる。完了を押すと「計算済み」
      const touched = () => {
        err = '';
        secs.querySelectorAll('.is-err').forEach(x => x.classList.remove('is-err'));
        if (r.deadline == null) { const a = deadlineOf(k); if (a.auto) r.deadline = a.v; }
        const was = r.calc;
        r.calc = '計算途中';
        save(k);
        if (was !== r.calc) drawForm();
        drawRead();
        refresh();
      };
      const back = json => { restore(k, json); r = rec(k); err = ''; drawSecs(); drawForm(); };
      const undoable = (text, run) => { const b = snap(k); run(); touched(); drawSecs(); drawForm(); toast(text, '元に戻す', () => back(b)); };
      const check = () => {
        const ls = r.lines.map((l, i) => [l, i]).filter(([l]) => filled(l));
        if (!ls.length) return ['明細を1行は入れてください', 0, 'note'];
        for (const [l, i] of ls) {
          if (l.imported) continue;
          const x = calc(l), no = `${SEC[l.sec]}の${r.lines.filter((y, j) => y.sec === l.sec && !y.imported && j <= i).length}行目：`;
          if (l.sec === 'out' && !l.note.trim()) return [`${no}品名を入れてください`, i, 'note'];
          if (l.sec === 'self' && x.m == null) return [`${no}この材料の単価が、材料単価にありません`, i, 'mat'];
          if (l.sec === 'self' && (!isNum(l.len) || l.len <= 0)) return [`${no}長さを入れてください`, i, 'len'];
          if (!isNum(l.qty) || l.qty <= 0) return [`${no}${l.sec === 'out' ? '数量' : '本数'}を入れてください`, i, 'qty'];
          if (l.sec === 'self' && (!isNum(l.toriai) || l.toriai <= 0)) return [`${no}取合は1以上にしてください`, i, 'toriai'];
          if (l.sec === 'out' && !isNum(l.gen)) return [`${no}原価を入れてください`, i, 'gen'];
          if (l.sec === 'man' && !isNum(l.price)) return [`${no}販売価格を入れてください`, i, 'price'];
        }
        return null;
      };
      const goNext = finished => {
        if (!queue) { location.hash = '#/kakobill'; return; }
        if (finished && !queue.done.includes(k.id)) queue.done.push(k.id);
        const i = queue.ids.indexOf(k.id), rest = [...queue.ids.slice(i + 1), ...queue.ids.slice(0, i)].filter(q => !queue.done.includes(q));
        const n = finished ? rest[0] : queue.ids.slice(i + 1).find(q => !queue.done.includes(q));
        store.set('kakoQueue', JSON.stringify(n ? queue : null));
        if (n) { location.hash = `#/kako/${n}`; return; }
        const left = queue.ids.length - queue.done.length;
        location.hash = '#/kakobill';
        toast(left ? `${queue.done.length}件を計算済みにしました。途中が${left}件あります` : `${queue.ids.length}件とも計算済みです`);
      };
      const at = (i, key) => secs.querySelector(`[data-row="${i}"] [data-k="${key}"]`);
      const complete = () => {
        const e = check();
        if (e) { err = e[0]; drawBar(); const el = at(e[1], e[2]); el?.closest('.kf').classList.add('is-err'); el?.focus(); return; }
        const b = snap(k);
        r.lines = r.lines.filter(filled);
        r.lines.forEach(l => { const x = calc(l); if (x.m != null) l.mp = x.m; });
        if (!r.clerk && meName()) r.clerk = meName();
        if (r.deadline == null) { const a = deadlineOf(k); if (a.auto) r.deadline = a.v; }
        r.calc = '計算済み';
        save(k);
        const s = sums(r), queued = !!queue;
        if (queued) goNext(true); else { drawSecs(); drawForm(); }
        if (queued && location.hash === '#/kakobill') return;
        toast(`${k.id} を計算済みにしました（税抜 ${yen(s.net)}）`, '元に戻す', () => {
          if (!queued) { back(b); return; }
          restore(k, b);
          const q = readJson('kakoQueue', null);
          if (q) { q.done = q.done.filter(x => x !== k.id); store.set('kakoQueue', JSON.stringify(q)); }
          location.hash = `#/kako/${k.id}`;
        });
      };
      const addRow = (sec, key) => {
        const same = r.lines.filter(l => l.sec === sec && !l.imported);
        r.lines.push(blank(sec, same[same.length - 1]));
        drawSecs();
        const el = at(r.lines.length - 1, key || 'note');
        el?.focus();
        el?.closest('.kl').scrollIntoView({ block: 'center' });
      };
      const dup = i => { undoable('同じ内容の行を足しました', () => { const x = { ...r.lines[i] }; delete x.id; delete x.mp; r.lines.splice(i + 1, 0, x); }); at(i + 1, 'note')?.focus(); };
      const rowMenu = btn => {
        const i = Number(btn.dataset.rowmenu), l = r.lines[i], same = r.lines.map((x, j) => [x, j]).filter(([x]) => x.sec === l.sec && !x.imported).map(([, j]) => j), pos = same.indexOf(i);
        pop(btn, `<div class="kbx-menu">${pos > 0 ? '<button type="button" data-m="up">上へ動かす</button>' : ''}${pos < same.length - 1 ? '<button type="button" data-m="down">下へ動かす</button>' : ''}<button type="button" data-m="del" class="is-del">この行を消す</button></div>`, (pp, close) => pp.addEventListener('click', e => {
          const m = e.target.closest('[data-m]')?.dataset.m;
          if (!m) return;
          close();
          const swap = j => { [r.lines[i], r.lines[j]] = [r.lines[j], r.lines[i]]; };
          if (m === 'up') undoable('上へ動かしました', () => swap(same[pos - 1]));
          if (m === 'down') undoable('下へ動かしました', () => swap(same[pos + 1]));
          if (m === 'del') undoable('1行消しました', () => { r.lines.splice(i, 1); if (!r.lines.length) r.lines.push(blank(l.sec)); });
        }));
      };
      // 材料：3つに分かれた選択を1回で。よく使うものを上に、文字でも探せる
      const openMat = btn => {
        const i = Number(btn.dataset.mat), l = r.lines[i], key = m => `${m[0]}|${m[1]}|${m[2]}`, cur = `${l.material}|${l.type}|${l.thick}`, use = new Map();
        M.kako.forEach(x => rec(x).lines.forEach(y => { if (y.material) { const z = `${y.material}|${y.type}|${y.thick}`; use.set(z, (use.get(z) || 0) + 1); } }));
        const often = [...use].sort((a, b) => b[1] - a[1]).slice(0, 4).map(([z]) => KAKO_M.find(m => key(m) === z)).filter(Boolean);
        const it = m => `<button type="button" data-v="${esc(key(m))}" ${key(m) === cur ? 'aria-current="true"' : ''}><span>${esc(matName(m))}</span><small>${esc(num(Number(m[3]) || 0))}円／m</small></button>`;
        pop(btn, '<input class="kbx-pop-q" type="search" placeholder="例：カラー 0.5" aria-label="材料を探す" autofocus><div class="kbx-mats"></div>', (pp, close, place) => {
          pp.classList.add('is-mat');
          const box = pp.querySelector('.kbx-mats'), inp = pp.querySelector('input');
          let hi = 0;
          const list = () => [...box.querySelectorAll('button')], mark = () => list().forEach((b, n) => { b.classList.toggle('is-hi', n === hi); if (n === hi && hi) b.scrollIntoView({ block: 'nearest' }); });
          const show = () => {
            const w = inp.value.normalize('NFKC').toLowerCase().split(/\s+/).filter(Boolean), hit = KAKO_M.filter(m => { const t = m.slice(0, 3).join(' ').normalize('NFKC').toLowerCase(); return w.every(x => t.includes(x)); }), gs = new Map();
            hit.forEach(m => { if (!gs.has(m[0])) gs.set(m[0], []); gs.get(m[0]).push(m); });
            box.innerHTML = `${!w.length && often.length ? `<p>よく使う</p>${often.map(it).join('')}` : ''}${[...gs].map(([g, ms]) => `<p>${esc(g)}</p>${ms.map(it).join('')}`).join('') || '<p>当てはまる材料はありません</p>'}${l.sec === 'man' && !w.length ? '<button type="button" data-v=""><span>材料なし（原価0円）</span></button>' : ''}`;
            hi = 0;
            mark();
          };
          const take = v => {
            close();
            const [a, b, t] = v.split('|');
            delete l.mp;
            Object.assign(l, v ? { material: a, type: b, thick: t } : { material: '', type: '', thick: '', len: '' });
            touched();
            drawSecs();
            at(i, v ? 'len' : 'qty')?.focus();
          };
          inp.addEventListener('input', show);
          pp.addEventListener('keydown', e => {
            if (e.isComposing) return;
            if (e.key === 'ArrowDown') { e.preventDefault(); hi = Math.min(list().length - 1, hi + 1); mark(); }
            if (e.key === 'ArrowUp') { e.preventDefault(); hi = Math.max(0, hi - 1); mark(); }
            if (e.key === 'Enter') { e.preventDefault(); const b = list()[hi]; if (b) take(b.dataset.v); }
          });
          box.addEventListener('click', e => { const b = e.target.closest('[data-v]'); if (b) take(b.dataset.v); });
          show();
          place();
        });
      };
      const put = (l, key, raw) => { if (!NUMF.has(key)) { l[key] = String(raw); return true; } const v = parseNum(raw); if (v === undefined) return false; l[key] = v; return true; };
      const fitMaterial = l => {
        delete l.mp; // 材料を選び直したら、今の単価表から取る
        if (!l.material) { l.type = ''; l.thick = ''; return; }
        const a = choices(l, 'type');
        if (!a.includes(l.type)) l.type = a[0];
        const b = choices(l, 'thick');
        if (!b.includes(String(l.thick))) l.thick = b[0] || '';
      };
      const plus = btn => {
        const i = Number(btn.dataset.plus), x = btn.dataset.x, l = r.lines[i];
        if (x === 'mat') { Object.assign(l, { material: '自社ｺｲﾙ', type: 'カラーGL', thick: '0.5' }); touched(); drawSecs(); at(i, 'len')?.focus(); return; }
        if (!opened.has(l)) opened.set(l, new Set());
        opened.get(l).add(x);
        if (['ana', 'te', 'pef', 'film', 'tema', 'kosu'].includes(x)) { l[x] = 1; touched(); } // 押したら1。違えば打ち直す
        drawSecs();
        at(i, x)?.focus();
      };

      const onInput = e => {
        const t = e.target;
        if (!t.matches('input[data-i]')) return;
        const ok = put(r.lines[t.dataset.i], t.dataset.k, t.value);
        if (ok) touched();
        t.closest('.kf').classList.toggle('is-err', !ok);
      };
      const onChange = e => {
        const t = e.target;
        if (t.matches('input[data-i]') && NUMF.has(t.dataset.k)) { const v = r.lines[t.dataset.i][t.dataset.k]; t.value = isNum(v) ? v : ''; t.closest('.kf').classList.remove('is-err'); }
        else if (t.matches('[data-f]')) {
          const key = t.dataset.f;
          if (key === 'billing') { setBilling([k], t.value, () => { r = rec(k); drawForm(); drawSecs(); }); if (rec(k).billing !== t.value) t.value = r.billing; return; }
          const v = key === 'shipping' ? parseNum(t.value) : t.value;
          if (v === undefined) { toast('送料は0以上の数字か、空欄にしてください'); t.value = isNum(r.shipping) ? num(r.shipping) : ''; return; }
          r[key] = v;
          save(k);
          drawBar();
          if (key === 'shipping') t.value = isNum(v) ? num(v) : '';
          if (key === 'deadline') drawForm();
        }
      };
      const onKey = e => {
        const t = e.target;
        if (e.isComposing || !document.contains(secs) || document.querySelector('.kbx-pop, dialog[open]')) return;
        if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { if (r.calc !== '計算済み' && !locked()) { e.preventDefault(); complete(); } return; }
        if (!t.matches?.('input[data-i]')) return;
        if (e.key === 'Tab' && !e.shiftKey && t.dataset.ai && t.value === '') { t.value = t.dataset.ai; t.dispatchEvent(new Event('input', { bubbles: true })); t.dispatchEvent(new Event('change', { bubbles: true })); }
        // Enter は右の欄へ。行の最後なら次の行へ（なければ足す）。↑↓ は同じ欄の上下の行へ
        if (e.key === 'Enter') {
          e.preventDefault();
          const kl = t.closest('.kl'), mains = [...kl.querySelectorAll('.kl-main input')], subs = [...kl.querySelectorAll('.kl-sub input')], line = mains.includes(t) ? mains : subs, n = line[line.indexOf(t) + (e.shiftKey ? -1 : 1)];
          if (n) { n.focus(); return; }
          if (e.shiftKey) { [...(kl.previousElementSibling?.querySelectorAll('.kl-main input') || [])].pop()?.focus(); return; }
          const next = kl.nextElementSibling?.querySelector('input[data-i]');
          if (next) next.focus();
          else if (filled(r.lines[t.dataset.i])) addRow(t.closest('.kcx-sec').dataset.sec);
        } else if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && !t.list) {
          const same = [...t.closest('.kcx-sec').querySelectorAll(`input[data-k="${t.dataset.k}"]`)], n = same[same.indexOf(t) + (e.key === 'ArrowDown' ? 1 : -1)];
          if (n) { e.preventDefault(); n.focus(); }
        }
      };
      // スプシや Excel からの貼り付け：選んだ欄から右と下へ入れる
      const onPaste = e => {
        const t = e.target, text = e.clipboardData?.getData('text/plain') || '';
        if (!t.matches?.('input[data-i]') || !/[\t\n]/.test(text.replace(/\r?\n$/, ''))) return;
        e.preventDefault();
        const sec = t.closest('.kcx-sec').dataset.sec, cols = PASTE[sec], c0 = cols.indexOf(t.dataset.k), i0 = Number(t.dataset.i);
        const rows = text.replace(/\r/g, '').replace(/\n$/, '').split('\n').map(x => x.split('\t'));
        let bad = 0;
        undoable(`${rows.length}行を貼りました`, () => {
          const idx = r.lines.map((l, i) => [l, i]).filter(([l]) => l.sec === sec && !l.imported).map(([, i]) => i), from = idx.indexOf(i0);
          rows.forEach((vals, n) => {
            let l = r.lines[idx[from + n]];
            if (!l) { l = blank(sec, r.lines[idx[idx.length - 1]]); r.lines.push(l); }
            vals.forEach((v, m) => {
              const key = cols[c0 + m], val = v.trim();
              if (!key) return;
              if (key === 'urgent') { if (val) l.urgent = val === '即日' ? '即日' : '通常'; }
              else if (['material', 'type', 'thick'].includes(key)) { const hit = choices(l, key).find(x => c.normText(x) === c.normText(val)); if (hit) { l[key] = hit; if (key === 'thick') delete l.mp; else fitMaterial(l); } else if (val) bad++; }
              else if (!put(l, key, val)) bad++;
            });
          });
        });
        if (bad) { err = `読めなかった欄が${bad}つあります。材料の名前や数字を確かめてください`; drawBar(); }
      };
      const bigPhoto = () => {
        const dlg = document.createElement('dialog');
        dlg.className = 'kcx-zoom';
        dlg.setAttribute('aria-label', '依頼の写真');
        dlg.innerHTML = '<div class="kcx-view"></div><button type="button" class="kbx-x" aria-label="閉じる">×</button>';
        document.body.append(dlg);
        dlg.querySelector('.kbx-x').addEventListener('click', () => dlg.close());
        dlg.addEventListener('close', () => dlg.remove());
        dlg.showModal();
        viewer(dlg.querySelector('.kcx-view'), src, `${k.id}:big`);
      };
      const onClick = e => {
        if (!document.contains(secs)) { off(); return; }
        const t = s => e.target.closest(s);
        let b;
        if ((b = t('[data-add]'))) addRow(b.dataset.add);
        else if ((b = t('[data-plus]'))) plus(b);
        else if ((b = t('[data-mat]'))) openMat(b);
        else if ((b = t('[data-ito]'))) openIto(b);
        else if ((b = t('[data-from]'))) openFrom(b);
        else if (t('[data-readmemo]')) { undoable('メモから入れました。写真と見くらべてください', () => { const m = readMemo(k.memo), l = r.lines.find(x => x.sec === 'self') || (r.lines.push(blank('self')), r.lines[r.lines.length - 1]); Object.assign(l, m); }); at(Math.max(0, r.lines.findIndex(x => x.sec === 'self')), 'toriai')?.focus(); }
        else if (t('[data-airead]')) aiRead();
        else if (t('[data-aistop]')) aiBusy?.abort();
        else if (t('[data-aiclear]')) { ai = null; store.set(AI_KEY, 'null'); drawAi(); }
        else if (t('[data-aiall]')) { undoable('AI の候補を全部入れました。写真と見くらべてください', () => { ai.rows.forEach((c, j) => { let row = selfRows()[j]; while (!row) { r.lines.push(blank('self')); row = selfRows()[j]; } Object.assign(row[0], aiFields(c)); }); }); }
        else if ((b = t('[data-aione]'))) aiPut(Number(b.dataset.aione));
        else if ((b = t('[data-urgent]'))) { const l = r.lines[b.dataset.urgent]; l.urgent = l.urgent === '通常' ? '即日' : '通常'; touched(); b.classList.toggle('is-now', l.urgent !== '通常'); b.setAttribute('aria-pressed', String(l.urgent !== '通常')); }
        else if ((b = t('[data-copyrow]'))) dup(Number(b.dataset.copyrow));
        else if ((b = t('[data-rowmenu]'))) rowMenu(b);
        else if (t('[data-redo]')) { undoable('kintone の合計を外しました', () => { r.lines = r.lines.filter(l => !l.imported); if (!r.lines.length) r.lines.push(blank(r.kubun === '外注' ? 'out' : 'self')); }); secs.querySelector('input')?.focus(); }
        else if (t('[data-unlock]')) setBilling([k], '未処理', () => { r = rec(k); drawForm(); drawSecs(); });
        else if (t('[data-done]')) complete();
        else if (t('[data-next]')) goNext(true);
        else if (t('[data-later]')) goNext(false);
        else if (t('[data-qend]')) { store.set('kakoQueue', 'null'); queue = null; drawQueue(); drawBar(); }
        else if (t('[data-photo]')) bigPhoto();
      };
      const onFocus = e => { if (e.target.matches?.('.kl input')) e.target.select(); };
      const evs = [['input', onInput], ['change', onChange], ['paste', onPaste], ['click', onClick], ['focusin', onFocus]];
      const off = () => { evs.forEach(([n, fn]) => main.removeEventListener(n, fn)); document.removeEventListener('keydown', onKey); };
      evs.forEach(([n, fn]) => main.addEventListener(n, fn));
      document.addEventListener('keydown', onKey);
      window.addEventListener('hashchange', off, { once: true });
      if (src) {
        viewer($('kcx-view'), src, k.id);
        // 左右のさかい目：つまんで幅を変える（←→キーでも）
        const wKey = 'kakoPhotoW';
        const body = $('kcx-body'), bar = main.querySelector('.kcx-split');
        const setW = v => { const w = Math.max(20, Math.min(60, v)); body.style.setProperty('--photo', `${w}%`); store.set(wKey, String(Math.round(w))); return w; };
        let w = setW(Number(store.get(wKey)) || 38);
        bar.addEventListener('pointerdown', e => {
          e.preventDefault();
          bar.setPointerCapture(e.pointerId);
          const mv = ev => { const b = body.getBoundingClientRect(); w = setW((ev.clientX - b.left) / b.width * 100); };
          bar.addEventListener('pointermove', mv);
          bar.addEventListener('pointerup', () => bar.removeEventListener('pointermove', mv), { once: true });
        });
        bar.addEventListener('keydown', e => { if (e.key === 'ArrowLeft') w = setW(w - 3); if (e.key === 'ArrowRight') w = setW(w + 3); });
      }
      drawQueue();
      drawForm();
      drawSecs();
    };
  };
  window.KAKO_CLOSING = CLOSING;
})();
