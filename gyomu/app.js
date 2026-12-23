(async function () {
  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const yen = v => v == null ? '—' : `${Number(v).toLocaleString('ja-JP')}円`;
  const num = v => Number(v || 0).toLocaleString('ja-JP');
  const d = v => v ? v.replaceAll('-', '/') : '—';
  const main = document.getElementById('main');
  const live = document.getElementById('live');
  const store = { get(k) { try { return localStorage.getItem(k); } catch { return null; } }, set(k, v) { try { localStorage.setItem(k, v); } catch { /* 保存できなくても動く */ } } };

  let M;
  try {
    M = buildModel(await DataSource.load(), new Date().toISOString().slice(0, 10));
  } catch (e) {
    main.removeAttribute('aria-busy');
    main.innerHTML = `<div class="dads-notification-banner" data-style="standard" data-type="error"><h1 class="dads-notification-banner__heading"><span class="dads-notification-banner__heading-text">データを読めませんでした</span></h1><div class="dads-notification-banner__body"><p>${esc(e.message)}</p><p>通信を確かめて、もう一度開いてください。</p></div></div>`;
    return;
  }
  // 説明の1行は読んだら閉じられる。閉じたあとは「試作」の札にポインタを置くと読める
  document.getElementById('source-text').textContent = DataSource.label;
  document.getElementById('source-text-m').textContent = DataSource.label; // スマホはメニューの中に置く
  document.getElementById('proto-chip').title = DataSource.label;
  document.getElementById('source').hidden = store.get('sourceHidden') === '1';
  document.getElementById('source-close').addEventListener('click', () => {
    document.getElementById('source').hidden = true;
    store.set('sourceHidden', '1');
    document.getElementById('company').focus();
  });
  // 明るい表示とダーク表示の切り替え。選んだほうを覚える（最初はPCの設定に合わせる。head の中で先に当てている）
  const themeBtn = document.getElementById('theme-toggle');
  const showTheme = () => {
    const dark = document.documentElement.dataset.theme === 'dark';
    themeBtn.setAttribute('aria-pressed', String(dark));
    themeBtn.title = dark ? '明るい表示にする' : 'ダーク表示にする';
  };
  showTheme();
  themeBtn.addEventListener('click', () => {
    const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    document.documentElement.dataset.theme = next;
    store.set('theme', next);
    showTheme();
    live.textContent = next === 'dark' ? 'ダーク表示にしました' : '明るい表示にしました';
  });
  // 言葉を「工事」にそろえたので、覚えている列の幅を新しい名前へ移す
  [['案件一覧', '工事一覧'], ['請求_案件ごと', '請求_工事ごと']].forEach(([a, b]) => {
    const v = store.get(`colWidths:${a}`);
    if (v && !store.get(`colWidths:${b}`)) store.set(`colWidths:${b}`, v);
  });

  // 会社の切り替え
  const companySel = document.getElementById('company');
  companySel.value = store.get('company') || '';
  // 値を変えただけではフォーカスを動かさない
  companySel.addEventListener('change', () => { store.set('company', companySel.value); route(false); });
  const inCompany = c => !companySel.value || c === companySel.value;
  // 確認の件数も、選んでいる会社に合わせる。会社が決まらないもの（人や顧客の表記）は全社に出す
  const checkCompany = c => {
    const m = c.link?.match(/projects\/(\d)/);
    if (m) return m[1];
    const r = M.reports.find(x => x.id === c.target);
    if (r) return r.company;
    const k = M.kako.find(x => x.id === c.target);
    return k ? k.company : '';
  };
  const checksIn = () => M.checks.filter(c => { const co = checkCompany(c); return !co || inCompany(co); });

  // 写真がない案件の仮の絵：工事内容に合わせた形。「仮」と入れて、実物の写真と間違えないようにする
  function placeholderPic(p) {
    const w = p.workTypes[0] || '';
    const shape = {
      屋根: '<path d="M8 38 32 16l24 22v4H8z" fill="#7096f8"/><rect x="16" y="38" width="32" height="14" fill="#c5d7fb"/>',
      外壁: '<rect x="14" y="14" width="36" height="38" fill="#c5d7fb"/><path d="M14 23h36M14 32h36M14 41h36" stroke="#7096f8" stroke-width="2"/>',
      樋: '<path d="M10 20h44v6H22v26h-6V26h-6z" fill="#7096f8"/>',
      板金: '<path d="M10 42 24 20l10 10 8-12 12 24z" fill="#7096f8"/><rect x="10" y="44" width="44" height="6" fill="#c5d7fb"/>',
      解体: '<path d="M12 52V30l12-6v12l10-6v22zM40 52V36h12v16z" fill="#7096f8"/>',
      補修: '<rect x="12" y="20" width="40" height="30" fill="#c5d7fb"/><path d="m22 42 18-18 6 6-18 18h-6z" fill="#7096f8"/>',
    }[w] || '<rect x="16" y="18" width="32" height="34" fill="#c5d7fb"/><path d="M23 26h6v6h-6zM35 26h6v6h-6zM23 38h6v6h-6zM35 38h6v14h-6z" fill="#7096f8"/>';
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" fill="#e8f1fe"/>${shape}<text x="60" y="13" text-anchor="end" font-size="10" font-family="sans-serif" fill="#333">仮</text></svg>`;
    return `data:image/svg+xml,${encodeURIComponent(svg)}`;
  }
  const driveThumb = (id, size) => `https://drive.google.com/thumbnail?id=${encodeURIComponent(id)}&sz=w${size}`;
  // covers/ で始まるものは案件フォルダの写真から作った画像。それ以外は Drive のファイルID
  const coverSrc = p => !p.cover ? placeholderPic(p) : p.cover.startsWith('covers/') ? p.cover : driveThumb(p.cover, 160);
  const coverImg = p => `<img class="b-thumb" alt="" loading="lazy" draggable="false" width="64" height="64" src="${esc(coverSrc(p))}" data-fallback="${esc(placeholderPic(p))}">`;
  // Drive の写真を読めないとき（権限がない・ログインしていない）は仮の絵に戻す
  document.addEventListener('error', e => {
    const img = e.target;
    if (img.tagName === 'IMG' && img.dataset.fallback && img.src !== img.dataset.fallback) img.src = img.dataset.fallback;
  }, true);

  // 色は意味ごとに絞る：進行中＝青、完了・確定＝緑、確認＝赤、それ以外＝灰。文字でも必ず状態が分かる
  const CHIP = { 工事中: 'blue', 加工中: 'blue', 外注中: 'blue', 入金待ち: 'blue', 契約確定: 'green', 工事完了: 'green', 納品済: 'green', 確認: 'red' };
  const chip = (s, style = 'filled-1') => `<span class="dads-chip-label" data-style="${s === '失注' ? 'outlined' : style}" data-color="${CHIP[s] || 'gray'}">${esc(s)}</span>`;
  const statusTag = s => s ? chip(s) : '<span class="muted">未入力</span>';
  const levelTag = s => chip(s, 'outlined');
  const link = (href, text) => `<a class="dads-link" href="${esc(href)}">${esc(text)}</a>`;
  const projLink = code => M.byCode[code] ? link(`#/projects/${code}`, code) : esc(code || '—');
  const button = (label, attrs = '', type = 'outline', size = 'sm') => `<button type="button" class="dads-button" data-type="${type}" data-size="${size}" ${attrs}>${label}</button>`;
  const field = (id, label, control, support, cls = '') => `<div class="dads-form-control-label ${cls}" data-size="md">
      <label class="dads-form-control-label__label" for="${id}">${esc(label)}</label>
      ${support ? `<p id="${id}-support" class="dads-form-control-label__support-text">${esc(support)}</p>` : ''}
      <div class="dads-form-control-label__field">${control}</div></div>`;
  const textControl = (id, value = '', type = 'text', support = false) => `<span class="dads-input-text"><input id="${id}" class="dads-input-text__input" type="${type}" data-size="sm" value="${esc(value)}" autocomplete="off" ${support ? `aria-describedby="${id}-support"` : ''}></span>`;
  const selectControl = (id, options) => `<span class="dads-select"><span class="dads-select__control"><select id="${id}" class="dads-select__select" data-size="sm">${options}</select><svg class="dads-select__chevron" width="16" height="16" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 17L3 8L4 7L12 15L20 7L21 8L12 17Z" fill="currentcolor"/></svg></span></span>`;
  const checkbox = (id, label, checked = false, attrs = '') => `<label class="dads-checkbox" data-size="sm"><span class="dads-checkbox__checkbox"><input ${id ? `id="${id}"` : ''} class="dads-checkbox__input" type="checkbox" ${checked ? 'checked' : ''} ${attrs}></span><span class="dads-checkbox__label">${esc(label)}</span></label>`;
  // 同じ主題を見方で切り替えるタブ。画面は移動しない
  const viewTabs = (items, attr, current) => `<div class="dads-tab view-tabs"><ul class="dads-tab__list">${items.map(([k, l]) => `<li><button type="button" class="dads-tab__tab" data-${attr}="${k}" ${k === current ? 'aria-current="true"' : ''}><span>${esc(l)}</span></button></li>`).join('')}</ul></div>`;
  const markTabs = (attr, current) => document.querySelectorAll(`[data-${attr}]`).forEach(b => { if (b.dataset[attr] === current) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current'); });
  const SORT_ICON = {
    none: 'M17 18.11L21.27 14L22 14.7L16.5 20L11 14.7L11.73 14L16 18.12V4H17V18.12ZM8 5.88L12.27 10L13 9.3L7.5 4L2 9.3L2.73 10L7 5.88V20H8V5.88Z',
    sorted: 'M17 18.12L21.27 14L22 14.7L16.5 20L11 14.7L11.73 14L16 18.12V4H17V18.12ZM14 8.92L11.73 11L9 8.52V20H6V8.52L3.27 11L1 8.93L7.5 3L14 8.93Z',
  };

  // ===== その場で編集（今はこのブラウザの中だけ。シートにはまだ書かない） =====
  const FIELDS = {
    status: { label: '進捗', type: 'select', options: M.STATUSES, show: p => statusTag(p.status) },
    contract: { label: '契約金額', type: 'money', show: p => esc(yen(p.contract)) },
    quote: { label: '見積金額', type: 'money', show: p => esc(yen(p.quote)) },
    start: { label: '工期の始まり', type: 'date', show: p => esc(d(p.start)) },
    end: { label: '工期の終わり', type: 'date', show: p => esc(d(p.end)) },
    startPlan: { label: '施工開始予定', type: 'date', show: p => esc(d(p.startPlan)) },
    quoteDue: { label: '見積納期', type: 'date', show: p => esc(d(p.quoteDue)) },
    owner: { label: '担当', type: 'select', options: ['', '社長', '専務'], show: p => esc(p.owner || '—') },
    contractType: { label: '契約種類', type: 'select', options: ['材工・請負', '手間・請負', '材料のみ', '応援', '自社・請負'], show: p => esc(p.contractType || '—') },
  };
  const editLog = [];
  let edits = {};
  try { edits = JSON.parse(store.get('projectEdits')) || {}; } catch { edits = {}; }
  const originals = {};
  const applyEdit = (p, key, value) => {
    originals[p.code] = originals[p.code] || {};
    if (!(key in originals[p.code])) originals[p.code][key] = p[key];
    p[key] = value;
    if (key === 'contract' || key === 'quote') p.remaining = p.contract == null ? null : p.contract + p.additional - p.billed;
  };
  Object.entries(edits).forEach(([code, vals]) => { const p = M.byCode[code]; if (p) Object.entries(vals).forEach(([k, v]) => applyEdit(p, k, v)); });
  const editCount = () => Object.values(edits).reduce((t, v) => t + Object.keys(v).length, 0);
  const saveEdits = () => store.set('projectEdits', JSON.stringify(edits));
  const resetEdits = () => {
    Object.entries(originals).forEach(([code, vals]) => { const p = M.byCode[code]; Object.entries(vals).forEach(([k, v]) => { p[k] = v; }); p.remaining = p.contract == null ? null : p.contract + p.additional - p.billed; });
    edits = {};
    Object.keys(originals).forEach(k => delete originals[k]);
    editLog.length = 0;
    saveEdits();
  };
  const editCell = (p, key) => `<button type="button" class="cell-edit${edits[p.code] && key in edits[p.code] ? ' edited' : ''}" data-edit="${key}" data-code="${esc(p.code)}" aria-label="${esc(FIELDS[key].label)}を編集">${FIELDS[key].show(p)}</button>`;
  // 下書きを1件記録する。batch が同じものは「元に戻す」でまとめて戻る
  function commitEdit(p, key, v, batch) {
    const code = p.code, F = FIELDS[key];
    if (v === (p[key] ?? (typeof v === 'string' ? '' : null))) return false;
    editLog.push({ code, key, prev: p[key] ?? null, hadEdit: !!(edits[code] && key in edits[code]), label: `${p.site}の${F.label}`, batch });
    applyEdit(p, key, v);
    edits[code] = edits[code] || {};
    edits[code][key] = v;
    return true;
  }
  // 貼り付けた文字を項目の形に直す。読めないときは undefined
  function parseCell(key, raw) {
    const F = FIELDS[key], t = String(raw).trim();
    if (F.type === 'money') {
      if (!t) return null;
      const n = Number(t.normalize('NFKC').replace(/[¥,円\s]/g, ''));
      return Number.isFinite(n) ? n : undefined;
    }
    if (F.type === 'date') {
      if (!t) return null;
      const m = t.normalize('NFKC').match(/^(\d{2}|\d{4})[\/\-.年](\d{1,2})[\/\-.月](\d{1,2})日?$/);
      if (!m) return undefined;
      const iso = `${m[1].length === 2 ? `20${m[1]}` : m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
      const dt = new Date(`${iso}T00:00:00`);
      return !Number.isNaN(dt.getTime()) && dt.getMonth() + 1 === Number(m[2]) ? iso : undefined;
    }
    return F.options.includes(t) ? t : undefined;
  }
  function startEdit(btn, done, seed) {
    const { edit: key, code } = btn.dataset, F = FIELDS[key], p = M.byCode[code];
    let c;
    if (F.type === 'select') {
      c = document.createElement('select');
      F.options.forEach(o => { const op = document.createElement('option'); op.value = o; op.textContent = o || '（なし）'; if (o === (p[key] || '')) op.selected = true; c.append(op); });
    } else {
      c = document.createElement('input');
      c.type = F.type === 'date' ? 'date' : 'text';
      if (F.type === 'money') c.inputMode = 'numeric';
      c.value = seed != null && F.type === 'money' ? seed : (p[key] ?? '');
    }
    c.className = 'cell-input';
    c.setAttribute('aria-label', F.label);
    btn.replaceWith(c);
    c.focus();
    let finished = false;
    const finish = save => {
      if (finished) return;
      if (save) {
        let v = c.value.trim();
        if (F.type === 'money') {
          const n = v === '' ? null : Number(v.normalize('NFKC').replace(/[¥,円\s]/g, ''));
          if (n !== null && !Number.isFinite(n)) { c.setCustomValidity('数字で入れてください'); c.reportValidity(); c.addEventListener('input', () => c.setCustomValidity(''), { once: true }); c.focus(); return; }
          v = n;
        } else if (v === '') v = F.type === 'date' ? null : '';
        if (commitEdit(p, key, v)) {
          saveEdits();
          live.textContent = `${F.label}を変更しました。台帳にはまだ反映されていません`;
        }
      }
      finished = true;
      done(key, code);
    };
    let arrowKey = false;
    c.addEventListener('keydown', e => {
      if (e.isComposing) return; // 日本語入力の確定の Enter では閉じない
      if (e.key === 'Enter') { e.preventDefault(); nextRow = e.shiftKey ? -1 : 1; finish(true); }
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); finish(false); }
      if (e.key === 'Tab') { e.preventDefault(); nextDir = e.shiftKey ? -1 : 1; finish(true); }
      arrowKey = e.key.startsWith('Arrow');
    });
    // 矢印キーで選んでいる途中では確定しない
    if (F.type === 'select') c.addEventListener('change', () => { if (!arrowKey) finish(true); arrowKey = false; });
    c.addEventListener('blur', () => finish(true));
  }
  let nextDir = 0, nextRow = 0;
  // 表のセルの上下の移動先。同じ項目の、上または下の行
  const cellInRow = (from, dir) => {
    const trs = [...from.closest('tbody').querySelectorAll('tr')].filter(t => t.querySelector('[data-edit]'));
    const tr = trs[trs.indexOf(from.closest('tr')) + dir];
    return tr?.querySelector(`[data-edit="${from.dataset.edit}"]`) || null;
  };
  // 確定したあと、同じセル（Tab なら隣、表の Enter なら下のセル）へ戻る
  function focusAfterEdit(root, key, code) {
    const all = [...root.querySelectorAll('[data-edit]')];
    const i = all.findIndex(b => b.dataset.edit === key && b.dataset.code === code);
    let target = all[i + nextDir] || all[i];
    if (nextRow && all[i]?.closest('tbody')) target = cellInRow(all[i], nextRow) || all[i];
    nextDir = 0;
    nextRow = 0;
    all[i]?.classList.add('just-saved');
    target?.focus();
  }
  const undoLast = () => {
    const last = editLog[editLog.length - 1];
    if (!last) return null;
    // 貼り付けのようにまとめて入れた分は、まとめて戻す
    do {
      const e = editLog.pop(), p = M.byCode[e.code];
      p[e.key] = e.prev;
      p.remaining = p.contract == null ? null : p.contract + p.additional - p.billed;
      if (e.hadEdit) edits[e.code][e.key] = e.prev;
      else { delete edits[e.code][e.key]; if (!Object.keys(edits[e.code]).length) delete edits[e.code]; }
    } while (last.batch && editLog[editLog.length - 1]?.batch === last.batch);
    saveEdits();
    return last;
  };

  // 表の大きさ（文字と行の高さをまとめて変える）。70〜130%を5%刻み
  let tableZoom = 100;
  const setTableZoom = v => {
    tableZoom = Math.min(130, Math.max(70, v));
    document.documentElement.style.setProperty('--table-zoom', tableZoom / 100);
    store.set('tableZoom', String(tableZoom));
  };
  setTableZoom(Number(store.get('tableZoom')) || 100);

  // 見出しを押すと出るメニュー
  function openColMenu(anchor, items) {
    document.getElementById('col-menu')?.remove();
    const menu = document.createElement('div');
    menu.id = 'col-menu';
    menu.className = 'col-menu';
    menu.setAttribute('role', 'menu');
    items.forEach(([label, run]) => {
      const it = document.createElement('button');
      it.type = 'button';
      it.setAttribute('role', 'menuitem');
      it.textContent = label;
      it.addEventListener('click', () => { close(); run(); });
      menu.append(it);
    });
    (anchor.closest('dialog') || document.body).append(menu);
    const r = anchor.getBoundingClientRect();
    menu.style.left = `${Math.min(r.left, innerWidth - menu.offsetWidth - 8)}px`;
    menu.style.top = `${Math.min(r.bottom + 4, innerHeight - menu.offsetHeight - 8)}px`;
    const close = () => {
      menu.remove();
      document.removeEventListener('pointerdown', outside, true);
      window.removeEventListener('hashchange', close);
    };
    const outside = e => { if (!menu.contains(e.target)) close(); };
    document.addEventListener('pointerdown', outside, true);
    window.addEventListener('hashchange', close);
    menu.addEventListener('keydown', e => {
      const list = [...menu.children], i = list.indexOf(document.activeElement);
      if (e.key === 'ArrowDown') { e.preventDefault(); list[(i + 1) % list.length].focus(); }
      if (e.key === 'ArrowUp') { e.preventDefault(); list[(i - 1 + list.length) % list.length].focus(); }
      if (e.key === 'Escape') { e.preventDefault(); close(); anchor.focus(); }
      if (e.key === 'Tab') close();
    });
    menu.firstChild.focus();
  }

  // スマホ幅かどうか（CSSの切り替えと同じ幅）
  const narrowQuery = matchMedia('(max-width: 47.99rem)');
  const isNarrow = () => narrowQuery.matches;

  // 一覧の共通部品：見出しのメニュー、幅の変更、合計行、CSV。card があるとスマホでは1枚ずつのカードにする
  function dataTable(el, opts) {
    const { columns, rows, sort, total, csvName, reorder, onHide, onFilter, afterDraw, barNote, groupBy, card, cardSorts, sortColumns, empty = '該当するものはありません' } = opts;
    const widthKey = `colWidths:${csvName || columns.map(c => c.key).join()}`;
    let widths = {};
    try { widths = JSON.parse(store.get(widthKey)) || {}; } catch { widths = {}; }
    const hasWidths = Object.keys(widths).length > 0;
    const state = el._sort || sort || {};
    el._sort = state;
    const col = (sortColumns || columns).find(c => c.key === state.key);
    let sorted = col ? [...rows].sort((a, b) => {
      const x = (col.sortVal || (r => r[col.key]))(a), y = (col.sortVal || (r => r[col.key]))(b);
      if (x == null || x === '') return 1;
      if (y == null || y === '') return -1;
      return (x > y ? 1 : x < y ? -1 : 0) * (state.dir === 'desc' ? -1 : 1);
    }) : rows;
    // 種類ごとにまとめる：件数の多い種類から。中の並びは見出しの並べ替えに従う
    const groups = new Map();
    if (groupBy) {
      sorted.forEach(r => { const g = r[groupBy.key]; if (!groups.has(g)) groups.set(g, []); groups.get(g).push(r); });
      const ordered = [...groups.entries()].sort((a, b) => b[1].length - a[1].length);
      groups.clear();
      ordered.forEach(([g, list]) => groups.set(g, list));
      sorted = ordered.flatMap(([, list]) => list);
    }
    const rowHtml = r => `<tr>${columns.map(c => { const raw = c.html ? c.html(r) : esc(r[c.key] ?? '—'); const body = String(raw).replace(/>—</, '><span class="dash">—</span><').replace(/^—$/, '<span class="dash">—</span>'); return `<td class="${c.num ? 'num' : ''}${c.wrap ? ' wrap' : ''}" ${c.wrap ? '' : `title="${esc(String(body).replace(/<[^>]+>/g, ''))}"`}>${body}</td>`; }).join('')}</tr>`;
    if (!rows.length) { if (el._tab) { try { el._tab.destroy(); } catch { /* もう無い */ } el._tab = null; } el.innerHTML = `<p class="empty">${esc(empty)}</p>`; return; }
    const exportCsv = () => {
      const safe = v => { let t = String(v ?? ''); if (/^[=+\-@\t\r]/.test(t)) t = `'${t}`; return `"${t.replaceAll('"', '""')}"`; };
      const csvCols = groupBy ? [{ key: groupBy.key, label: groupBy.label }, ...columns] : columns.filter(c => !c.noCsv);
      const text = [csvCols.map(c => safe(c.label)).join(','), ...sorted.map(r => csvCols.map(c => safe((c.csv || (x => x[c.key]))(r))).join(','))].join('\r\n');
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob(['﻿' + text], { type: 'text/csv' }));
      a.download = `${csvName}.csv`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    };
    if (card !== false && isNarrow()) {
      const sortValue = `${state.key || ''}:${state.dir || 'asc'}`;
      // 専用の形がない一覧は、1列目（IDなら2列目まで）を題にして、残りを「項目 値」で並べる。空の項目は出さない
      const cell = (c, r) => (c.html ? String(c.html(r)) : esc(r[c.key] ?? ''));
      const autoCard = r => {
        const headCount = /^(code|id)$/.test(columns[0].key) && columns[1] ? 2 : 1;
        const rest = columns.slice(headCount).map(c => [c, cell(c, r)]).filter(([, v]) => v && v !== '—' && v !== '-');
        return `<div class="m-card"><span class="m-top"><strong>${cell(columns[headCount - 1], r) || cell(columns[0], r)}</strong></span>${headCount === 2 ? `<span class="muted">${cell(columns[0], r)}</span>` : ''}${rest.length ? `<dl class="m-dl">${rest.map(([c, v]) => `<dt>${esc(c.label)}</dt><dd class="${c.num ? 'num' : ''}">${v}</dd>`).join('')}</dl>` : ''}</div>`;
      };
      const makeCard = card || autoCard;
      const list = items => `<ul class="m-list">${items.map(r => `<li>${makeCard(r)}</li>`).join('')}</ul>`;
      el.innerHTML = `
        <div class="table-bar"><span>${rows.length.toLocaleString()}件</span><span class="table-tools">
          ${cardSorts ? `<label class="m-sort"><span class="dads-u-visually-hidden">並び順</span><select data-cardsort>${cardSorts.map(s => `<option value="${s.key}:${s.dir}" ${`${s.key}:${s.dir}` === sortValue ? 'selected' : ''}>${esc(s.label)}</option>`).join('')}</select></label>` : ''}
          ${csvName ? button('CSVで出す', 'data-csv', 'text', 'xs') : ''}</span></div>
        ${total ? `<p class="m-total">合計 ${Object.entries(total).filter(([k]) => columns.some(c => c.key === k)).map(([k, v]) => `<span class="m-total-item"><span class="m-total-label">${esc(columns.find(c => c.key === k).label)}</span> ${v.html ?? esc(v)}</span>`).join(' ')}</p>` : ''}
        ${groupBy ? [...groups.entries()].map(([g, items]) => `<h2 class="m-group">${esc(g)}<small>${items.length}件</small></h2>${list(items)}`).join('') : list(sorted)}`;
      el.querySelector('[data-cardsort]')?.addEventListener('change', e => {
        const [key, dir] = e.target.value.split(':');
        el._sort = { key, dir };
        dataTable(el, opts);
        el.querySelector('[data-cardsort]').focus();
      });
      el.querySelector('[data-csv]')?.addEventListener('click', exportCsv);
      afterDraw?.();
      return;
    }
    // PC の表は出来合いの部品（Tabulator）で描く。うまく作れないときだけ、下の自前の表に戻る（2026-12-23）
    const tabTable = () => {
      let keepTop = 0, keepLeft = 0;
      if (el._tab) { try { const h = el._tab.element.querySelector('.tabulator-tableholder'); if (h && h.isConnected) { keepTop = h.scrollTop; keepLeft = h.scrollLeft; } el._tab.destroy(); } catch { /* 前の表がもう無い */ } el._tab = null; }
      const filterOn = store.get('dtFilter') === '1';
      const strip = v => String(v ?? '').replace(/<[^>]+>/g, '');
      const plain = (c, r) => String(c.csv ? c.csv(r) ?? '' : c.html ? strip(c.html(r)) : r[c.key] ?? '');
      el.innerHTML = `
        <div class="table-bar dt-bar"><span><span data-dt-count>${rows.length.toLocaleString()}件</span>${barNote ? `<small class="bar-note">${esc(barNote)}</small>` : ''}</span><span class="table-tools"><button type="button" class="dt-tool${filterOn ? ' is-on' : ''}" data-dt-filter aria-pressed="${filterOn}">列でしぼる</button><span class="zoom" role="group" aria-label="表の大きさ"><button type="button" data-zoom="-1" aria-label="表を小さくする" title="表を小さくする">−</button><button type="button" data-zoom="0" class="zoom-v" title="押すと100%に戻す">${tableZoom}%</button><button type="button" data-zoom="1" aria-label="表を大きくする" title="表を大きくする">＋</button></span>${csvName ? '<button type="button" class="dt-tool" data-csv>CSV</button>' : ''}</span></div>
        <div class="dt-wrap${filterOn ? ' dt-filter-on' : ''}"><div class="dt-table"></div></div>`;
      const rerender = () => dataTable(el, opts);
      const movable = columns.filter(x => !x.fixed);
      const menuOf = c => {
        const mi = movable.findIndex(x => x.key === c.key), items = [];
        if (onFilter) items.push({ label: 'この項目で絞り込む', action: () => onFilter(c.key) });
        if (reorder && !c.fixed && mi > 0) items.push({ label: '← 左へ移す', action: () => reorder(c.key, movable[mi - 1].key) });
        if (reorder && !c.fixed && mi >= 0 && mi < movable.length - 1) items.push({ label: '→ 右へ移す', action: () => reorder(c.key, movable[mi + 1].key) });
        if (Object.keys(widths).length) items.push({ label: '全部の列の幅を元に戻す', action: () => { store.set(widthKey, '{}'); rerender(); } });
        if (onHide && !c.fixed) items.push({ label: 'この項目を隠す', action: () => onHide(c.key) });
        return items.length ? items : undefined;
      };
      const val = (c, r) => (c.sortVal || (x => x[c.key]))(r);
      const tcols = columns.map((c, i) => ({
        title: c.label, field: c.key, hozAlign: c.num ? 'right' : 'left', headerHozAlign: c.num ? 'right' : 'left', minWidth: 56,
        ...(widths[c.key] ? { width: widths[c.key] } : {}),
        cssClass: [c.num && 'num', c.wrap && 'wrap'].filter(Boolean).join(' '),
        formatter: cell => { const r = cell.getData(); const raw = c.html ? c.html(r) : esc(r[c.key] ?? '—'); return String(raw).replace(/>—</, '><span class="dash">—</span><').replace(/^—$/, '<span class="dash">—</span>'); },
        sorter: (a, b, ar, br, column, dir) => { const x = val(c, ar.getData()), y = val(c, br.getData()), last = dir === 'asc' ? 1 : -1; if (x == null || x === '') return (y == null || y === '') ? 0 : last; if (y == null || y === '') return -last; return x > y ? 1 : x < y ? -1 : 0; },
        headerFilter: 'input', headerFilterPlaceholder: 'しぼる', headerFilterFunc: (head, v, r) => normName(plain(c, r)).includes(normName(head)),
        headerMenu: menuOf(c),
        ...(total ? { topCalc: () => i === 0 ? '合計' : (total[c.key] != null ? (total[c.key].html ?? esc(total[c.key])) : ''), topCalcFormatter: cell => cell.getValue() } : {}),
      }));
      const box = el.querySelector('.dt-table');
      const top = el.getBoundingClientRect().top + 44;
      const t = new Tabulator(box, {
        data: sorted, columns: tcols, layout: 'fitDataStretch', placeholder: empty,
        maxHeight: `${Math.max(320, Math.round(window.innerHeight - Math.max(0, top) - 28))}px`,
        renderVertical: rows.length > 600 && !afterDraw ? 'virtual' : 'basic',
        columnDefaults: { headerSortTristate: true, vertAlign: 'middle', resizable: 'header' },
        ...(col && columns.some(c => c.key === state.key) ? { initialSort: [{ column: state.key, dir: state.dir === 'desc' ? 'desc' : 'asc' }] } : {}),
        ...(groupBy ? { groupBy: groupBy.key, groupValues: [[...groups.keys()]], groupHeader: (v, n) => `${esc(v)}<small>${n}件</small>` } : {}),
      });
      el._tab = t;
      let built = false;
      t.on('tableBuilt', () => { if (!box.isConnected) return; built = true; const h = box.querySelector('.tabulator-tableholder'); if (h) { h.scrollTop = keepTop; h.scrollLeft = keepLeft; } afterDraw?.(); });
      t.on('dataSorted', sorters => { if (!built) return; el._sort = sorters[0] ? { key: sorters[0].field, dir: sorters[0].dir } : {}; });
      t.on('columnResized', column => { widths[column.getField()] = Math.round(column.getWidth()); store.set(widthKey, JSON.stringify(widths)); });
      t.on('dataFiltered', (f, list) => { const n = el.querySelector('[data-dt-count]'); if (n) n.textContent = `${list.length.toLocaleString()}件`; });
      el.querySelectorAll('[data-zoom]').forEach(z => z.addEventListener('click', () => {
        const dir = Number(z.dataset.zoom);
        setTableZoom(dir === 0 ? 100 : tableZoom + dir * 5);
        el.querySelectorAll('.zoom-v').forEach(v => { v.textContent = `${tableZoom}%`; });
        live.textContent = `表の大きさ ${tableZoom}%`;
        t.redraw(true);
      }));
      el.querySelector('[data-dt-filter]').addEventListener('click', e => {
        const on = !el.querySelector('.dt-wrap').classList.contains('dt-filter-on');
        store.set('dtFilter', on ? '1' : '0');
        el.querySelector('.dt-wrap').classList.toggle('dt-filter-on', on);
        e.currentTarget.classList.toggle('is-on', on); e.currentTarget.setAttribute('aria-pressed', String(on));
        if (!on) t.clearHeaderFilter();
        t.redraw(true);
      });
      el.querySelector('[data-csv]')?.addEventListener('click', exportCsv);
    };
    if (window.Tabulator && store.get('oldTable') !== '1') { try { tabTable(); return; } catch (e) { console.warn('表の部品で描けませんでした', e); el._tab = null; } }
    const sortName = c => state.key === c.key ? (state.dir === 'desc' ? 'descending' : 'ascending') : '';
    const oldBox = el.querySelector('dads-scroll-shadow');
    const keep = oldBox ? [oldBox.scrollTop, oldBox.scrollLeft] : null;
    el.innerHTML = `
      <div class="table-bar"><span>${rows.length.toLocaleString()}件${barNote ? `<small class="bar-note">${esc(barNote)}</small>` : ''}</span><span class="table-tools"><span class="zoom" role="group" aria-label="表の大きさ"><button type="button" data-zoom="-1" aria-label="表を小さくする" title="表を小さくする">−</button><button type="button" data-zoom="0" class="zoom-v" title="押すと100%に戻す">${tableZoom}%</button><button type="button" data-zoom="1" aria-label="表を大きくする" title="表を大きくする">＋</button></span>${csvName ? button('CSVで出す', 'data-csv', 'text', 'xs') : ''}</span></div>
      <dads-scroll-shadow style="--scroll-shadow-padding: 0px;" role="region" aria-label="一覧の表"><div class="dads-table" data-size="dense" data-row-hover-highlight><table class="dads-table__table" data-cell-border="bottom" ${hasWidths ? `style="table-layout:fixed;width:${columns.reduce((t, c) => t + (widths[c.key] || 120), 0)}px"` : ''}>
        ${hasWidths ? `<colgroup>${columns.map(c => `<col data-col-key="${esc(c.key)}" style="width:${widths[c.key] || 120}px">`).join('')}</colgroup>` : ''}
        <thead><tr>${columns.map(c => `<th scope="col" class="dads-table__sort-header col-th ${c.num ? 'num' : ''}${reorder && !c.fixed ? ' can-drag' : ''}" data-th="${esc(c.key)}" ${reorder && !c.fixed ? `draggable="true" data-drag="${esc(c.key)}"` : ''} ${sortName(c) ? `aria-sort="${sortName(c)}"` : ''}><button type="button" class="col-head" data-colmenu="${esc(c.key)}" aria-haspopup="menu" title="押すと並べ替えなどのメニューが出ます">${esc(c.label)}${sortName(c) ? `<span class="sort-mark" aria-hidden="true">${state.dir === 'desc' ? '↓' : '↑'}</span>` : ''}</button><span class="col-resize" data-resize="${esc(c.key)}" title="ドラッグで幅を変更。ダブルクリックで中身に合わせる"></span></th>`).join('')}</tr></thead>
        <tbody>
        ${total ? `<tr class="total">${columns.map((c, i) => i === 0 ? `<th scope="row">合計</th>` : `<td class="${c.num ? 'num' : ''}">${total[c.key] != null ? (total[c.key].html ?? esc(total[c.key])) : ''}</td>`).join('')}</tr>` : ''}
        ${groupBy
          ? [...groups.entries()].map(([g, list]) => `<tr class="group-row"><th scope="rowgroup" colspan="${columns.length}">${esc(g)}<small>${list.length}件</small></th></tr>${list.map(rowHtml).join('')}`).join('')
          : sorted.map(rowHtml).join('')}</tbody>
      </table></div></dads-scroll-shadow>`;
    if (keep) { const box = el.querySelector('dads-scroll-shadow'); box.scrollTop = keep[0]; box.scrollLeft = keep[1]; }
    el.querySelectorAll('[data-zoom]').forEach(z => z.addEventListener('click', () => {
      const dir = Number(z.dataset.zoom);
      setTableZoom(dir === 0 ? 100 : tableZoom + dir * 5);
      el.querySelectorAll('.zoom-v').forEach(v => { v.textContent = `${tableZoom}%`; });
      live.textContent = `表の大きさ ${tableZoom}%`;
    }));
    const rerender = focusKey => {
      dataTable(el, opts);
      if (focusKey) el.querySelector(`[data-colmenu="${CSS.escape(focusKey)}"]`)?.focus();
    };
    const table = el.querySelector('table');
    const saveWidths = () => store.set(widthKey, JSON.stringify(widths));
    const applyWidths = () => {
      let cg = table.querySelector('colgroup');
      if (!cg) {
        cg = document.createElement('colgroup');
        columns.forEach(c => { const col = document.createElement('col'); col.dataset.colKey = c.key; cg.append(col); });
        table.prepend(cg);
      }
      cg.querySelectorAll('col').forEach(col => { col.style.width = `${widths[col.dataset.colKey]}px`; });
      table.style.tableLayout = 'fixed';
      table.style.width = `${columns.reduce((t, c) => t + widths[c.key], 0)}px`;
    };
    // いったん全部の列の今の幅を覚えてから、1列だけ動かす
    const freeze = () => columns.forEach(c => { if (!widths[c.key]) widths[c.key] = Math.ceil(table.querySelector(`[data-th="${CSS.escape(c.key)}"]`).getBoundingClientRect().width); });
    const setWidth = (k, w) => { freeze(); widths[k] = Math.max(56, Math.round(w)); applyWidths(); saveWidths(); };
    const fitWidth = k => {
      freeze();
      const i = columns.findIndex(c => c.key === k);
      let w = table.querySelector(`[data-th="${CSS.escape(k)}"] .col-head`).scrollWidth + 24;
      table.querySelectorAll('tbody tr').forEach(tr => { const td = tr.children[i]; if (td) w = Math.max(w, td.scrollWidth + 4); });
      setWidth(k, Math.min(w, 480));
    };
    el.querySelectorAll('[data-resize]').forEach(h => {
      h.addEventListener('pointerdown', e => {
        e.preventDefault();
        e.stopPropagation();
        const k = h.dataset.resize;
        const th = h.closest('th'), wasDraggable = th.draggable;
        th.draggable = false; // 幅を変えている間は列の移動を止める
        freeze();
        applyWidths();
        const startX = e.clientX, startW = widths[k];
        try { h.setPointerCapture(e.pointerId); } catch { /* 取れなくても動く */ }
        h.classList.add('active');
        const move = ev => setWidth(k, startW + ev.clientX - startX);
        const up = () => { th.draggable = wasDraggable; h.classList.remove('active'); h.removeEventListener('pointermove', move); h.removeEventListener('pointerup', up); h.removeEventListener('pointercancel', up); };
        h.addEventListener('pointermove', move);
        h.addEventListener('pointerup', up);
        h.addEventListener('pointercancel', up);
      });
      h.addEventListener('click', e => e.stopPropagation());
      h.addEventListener('dblclick', e => { e.stopPropagation(); fitWidth(h.dataset.resize); });
    });
    el.querySelectorAll('[data-colmenu]').forEach(b => b.addEventListener('click', () => {
      const k = b.dataset.colmenu, c = columns.find(x => x.key === k);
      const movable = columns.filter(x => !x.fixed), mi = movable.findIndex(x => x.key === k);
      const items = [
        ['↑ 昇順に並べる', () => { el._sort = { key: k, dir: 'asc' }; rerender(k); }],
        ['↓ 降順に並べる', () => { el._sort = { key: k, dir: 'desc' }; rerender(k); }],
      ];
      if (state.key) items.push(['並べ替えをやめる', () => { el._sort = {}; rerender(k); }]);
      if (onFilter) items.push(['この項目で絞り込む', () => onFilter(k)]);
      if (reorder && !c.fixed && mi > 0) items.push(['← 左へ移す', () => reorder(k, movable[mi - 1].key)]);
      if (reorder && !c.fixed && mi < movable.length - 1) items.push(['→ 右へ移す', () => reorder(k, movable[mi + 1].key)]);
      items.push(['幅を広げる', () => { freeze(); setWidth(k, widths[k] + 40); b.focus(); }]);
      items.push(['幅を狭める', () => { freeze(); setWidth(k, widths[k] - 40); b.focus(); }]);
      items.push(['中身に合わせる', () => { fitWidth(k); b.focus(); }]);
      if (hasWidths || Object.keys(widths).length) items.push(['全部の列の幅を元に戻す', () => { store.set(widthKey, '{}'); rerender(k); }]);
      if (onHide && !c.fixed) items.push(['この項目を隠す', () => onHide(k)]);
      openColMenu(b, items);
    }));
    if (reorder) {
      el.querySelectorAll('[data-drag]').forEach(th => {
        th.addEventListener('dragstart', e => {
          if (e.target.closest?.('.col-resize')) { e.preventDefault(); return; }
          e.dataTransfer.setData('text/plain', th.dataset.drag);
          e.dataTransfer.effectAllowed = 'move';
        });
        th.addEventListener('dragover', e => { e.preventDefault(); th.classList.add('drop'); });
        th.addEventListener('dragleave', () => th.classList.remove('drop'));
        th.addEventListener('drop', e => {
          e.preventDefault();
          th.classList.remove('drop');
          const from = e.dataTransfer.getData('text/plain');
          if (from && from !== th.dataset.drag) reorder(from, th.dataset.drag);
        });
      });
    }
    el.querySelector('[data-csv]')?.addEventListener('click', exportCsv);
    afterDraw?.();
  }

  let moveFocus = true;
  function page(title, lead, body, crumbs = '') {
    document.title = `${title}｜白石グループ 業務管理`;
    // 一覧の画面は上を1列に詰めて、表に場所を使う。説明は見出しにポインタを置くと出る
    const compact = !crumbs && /id="area"/.test(body);
    main.className = compact ? 'compact' : crumbs ? 'detail' : '';
    main.removeAttribute('aria-busy');
    const leadText = String(lead || '').replace(/<[^>]+>/g, '');
    main.innerHTML = `${crumbs}<h1 tabindex="-1" ${compact && leadText ? `title="${esc(leadText)}"` : ''}>${esc(title)}</h1>${lead ? `<p class="lead">${lead}</p>` : ''}${body}`;
    if (moveFocus) { main.querySelector('h1').focus({ preventScroll: true }); window.scrollTo(0, 0); }
  }
  const SEP = '<span class="dads-breadcrumb__separator"><svg class="dads-breadcrumb__separator-icon" width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><path d="M4.5 11L4 10.5L8 6.5L4 2.5L4.5 2L9 6.5L4.5 11Z" fill="currentcolor"/></svg></span>';
  const breadcrumb = (items, current) => `<nav class="dads-breadcrumb" aria-labelledby="crumb-label"><span id="crumb-label" class="dads-u-visually-hidden">現在位置</span><p class="dads-breadcrumb__list">${items.map(([h, l]) => `<span class="dads-breadcrumb__item"><a class="dads-breadcrumb__link" href="${esc(h)}">${esc(l)}</a>${SEP}</span>`).join('')}<span class="dads-breadcrumb__item" aria-current="page">${esc(current)}</span></p></nav>`;

  // 入力例は欄の中に薄く出さず、説明文として常に見せる
  const searchField = (q = '', help = '') => field('q', '探す', textControl('q', q, 'search', true), `${help}で探せます`, 'grow');
  const hit = (q, ...vals) => !q || vals.join(' ').normalize('NFKC').toLowerCase().includes(q.normalize('NFKC').toLowerCase());

  // ===== 加工の材料単価。計算と請求の画面は kakobill.js =====
  const KAKO_M = [['自社ｺｲﾙ', 'GL素地', '0.35', 975], ['自社ｺｲﾙ', 'GL素地', '0.4', 1065], ['自社ｺｲﾙ', 'GL素地', '0.5', 1210], ['自社ｺｲﾙ', 'GL素地', '0.6', 1410], ['自社ｺｲﾙ', 'GL素地', '0.8', 1850], ['自社ｺｲﾙ', 'GL素地', '1', 2310], ['自社ｺｲﾙ', 'GL素地', '1.2', 3500], ['自社ｺｲﾙ', 'GL素地', '1.6', 4900], ['自社ｺｲﾙ', 'カラーGL', '0.35', 1110], ['自社ｺｲﾙ', 'カラーGL', '0.4', 1250], ['自社ｺｲﾙ', 'カラーGL', '0.5', 1310], ['自社ｺｲﾙ', 'カラーGL', '0.6', 1510], ['自社ｺｲﾙ', 'カラーGL', '0.8', 1960], ['FB', 'エスロコイル_FB', 'エスロコイル_FB', 2800], ['エスロコイル918', 'エスロコイル_FB', 'エスロコイル_FB', 2700], ['エスロコイル1200', 'エスロコイル_FB', 'エスロコイル_FB', 3950], ['預かりｺｲﾙ', '（すべて）', '—', 0]];
  // ===== マスタ：スプシのように直す。直した名前は工事・加工・人員配置・出面にも反映する =====
  const normName = s => String(s || '').replace(/[\s　]/g, '').replace(/株式会社|有限会社|\(株\)|（株）|\(有\)|（有）|㈱|㈲/g, '');
  const MS = window.MASTERS || (window.MASTERS = { customers: [], partners: [], employees: [] });   // 写しが無い所では空で始めて、本番の表を読めたら next.js が中身を入れる
  // 材料単価は直すと加工の計算にそのまま効く。元の値は「すべて戻す」のために取っておく
  const KAKO_M_BASE = KAKO_M.map(m => [...m]);
  const applyMaterialPrice = (key, v) => { const row = KAKO_M.find(m => `${m[0]}|${m[1]}|${m[2]}` === key); if (row) { const n = Number(String(v).normalize('NFKC').replace(/[¥,円\s]/g, '')); row[3] = Number.isFinite(n) ? n : 0; } };
  const MS_DEF = {
    customers: { title: '顧客', noun: '顧客', cols: [{ k: 'id', l: 'ID', ro: true, w: 6 }, { k: 'company', l: '自社', w: 11, list: () => [...new Set(MS.customers.map(r => r[1]))] }, { k: 'name', l: '会社名', w: 18 }, { k: 'short', l: '略称', w: 14 }, { k: 'closing', l: '締め日', w: 7, list: () => ['5日締め', '10日締め', '15日締め', '20日締め', '25日締め', '月末締め', '都度'] }],
      base: () => MS.customers.map(r => ({ key: `${r[0]}|${r[1]}`, id: r[0], company: r[1], name: r[2], short: r[3], closing: (window.KAKO_CLOSING || {})[r[2]] || '' })), useLabel: '工事' },
    partners: { title: '協力会社', noun: '協力会社', cols: [{ k: 'id', l: 'ID', ro: true, w: 5 }, { k: 'name', l: '会社名', w: 20 }, { k: 'short', l: '略称', w: 10 }],
      base: () => MS.partners.map(r => ({ key: r[0], id: r[0], name: r[1], short: r[2] })), useLabel: '作業員' },
    workers: { title: '作業員', noun: '作業員', cols: [{ k: 'id', l: 'ID', ro: true, w: 6 }, { k: 'name', l: '氏名', w: 12 }, { k: 'short', l: '短縮名', w: 9 }, { k: 'company', l: '所属', w: 16, list: () => MS.partners.map(r => r[1]) }],
      base: () => MS.employees.map(r => ({ key: r[0], id: r[0], name: r[1], short: r[2], company: r[3] })), useLabel: '配置' },
    vehicles: { title: '車両', noun: '車両', cols: [{ k: 'name', l: '車両名', w: 16 }, { k: 'owner', l: '所有者', w: 14 }, { k: 'kind', l: '区分', w: 9, list: () => ['自社グループ', '協力会社', 'ダミー'] }],
      base: () => M.vehicles.map(v => ({ key: v.name, name: v.name, owner: v.owner, kind: v.kind })), useLabel: '' },
    materials: { title: '材料単価', noun: '材料', cols: [{ k: 'material', l: '材料', ro: true, w: 9 }, { k: 'name', l: '材質', ro: true, w: 12 }, { k: 'thick', l: '板厚', ro: true, w: 5 }, { k: 'price', l: 'ｍ単価（円）', w: 7 }],
      base: () => KAKO_M_BASE.map(m => ({ key: `${m[0]}|${m[1]}|${m[2]}`, material: m[0], name: m[1], thick: String(m[2]), price: String(m[3]) })), useLabel: '' },
  };
  const readJson = (key, fallback) => { try { return JSON.parse(store.get(key)) || fallback; } catch { return fallback; } };
  const msEdits = readJson('masterEdits', {}), msAdded = readJson('masterAdded', {}), msChecked = readJson('masterChecked', {});
  Object.entries(msEdits.materials || {}).forEach(([key, vals]) => { if ('price' in vals) applyMaterialPrice(key, vals.price); });
  const saveMs = () => { store.set('masterEdits', JSON.stringify(msEdits)); store.set('masterAdded', JSON.stringify(msAdded)); store.set('masterChecked', JSON.stringify(msChecked)); };
  // 名前が変わったら、その名前を使っている画面の値も置きかえる。返り値は置きかえた数
  const reflectRename = (kind, col, from, to) => {
    if (kind === 'materials') return 0;
    if (!from || from === to) return 0;
    let n = 0;
    const same = v => normName(v) === normName(from);
    if (kind === 'customers' && (col === 'name' || col === 'short')) {
      [...M.projects, ...M.kako].forEach(x => { if (same(x.customer)) { x.customer = to; n++; } });
    } else if (kind === 'partners' && col === 'name') {
      MS.employees.forEach(e => { if (same(e[3])) { e[3] = to; n++; } });
      (M.plan.rows || []).forEach(r => { if (same(r[0])) { r[0] = to; n++; } });
      M.reports.forEach(r => r.partners.forEach(m => { if (same(m.name)) { m.name = to; n++; } }));
    } else if (kind === 'workers' && (col === 'name' || col === 'short')) {
      (M.plan.rows || []).forEach(r => { if (r[1] === from) { r[1] = to; n++; } });
      M.reports.forEach(r => { if (r.reporter === from) { r.reporter = to; n++; } r.members.forEach(m => { if (m.name === from) { m.name = to; n++; } }); });
    }
    return n;
  };
  Object.entries(msEdits).forEach(([kind, rows]) => {
    const def = MS_DEF[kind];
    if (!def) return;
    const byKey = new Map(def.base().map(r => [r.key, r]));
    Object.entries(rows).forEach(([key, vals]) => Object.entries(vals).forEach(([col, v]) => { const b = byKey.get(key); if (b) reflectRename(kind, col, b[col], v); }));
  });
  const msRows = kind => {
    const edited = msEdits[kind] || {};
    const rows = [...(msAdded[kind] || []).map(r => ({ ...r, isNew: true })), ...MS_DEF[kind].base()];
    return rows.map(r => ({ ...r, ...(edited[r.key] || {}), orig: r }));
  };
  // 自動のチェック：同じ名前が別ID、空欄、ほかのマスタにない
  const msInspect = (kind, rows) => {
    const groups = new Map();
    rows.forEach(r => { const n = normName(r.name); if (n) { if (!groups.has(n)) groups.set(n, []); groups.get(n).push(r); } });
    const partnerNames = new Set(msRows('partners').map(r => normName(r.name)));
    const uses = r => {
      if (kind === 'customers') { const a = normName(r.name), b = normName(r.short); return M.projects.filter(p => { const n = normName(p.customer); return n && (n === a || n === b); }).length; }
      if (kind === 'partners') { const a = normName(r.name); return MS.employees.filter(e => normName(e[3]) === a).length; }
      if (kind === 'workers') return (M.plan.rows || []).filter(x => x[1] && (x[1] === r.name || x[1] === r.short)).length;
      return null;
    };
    rows.forEach(r => {
      r.flags = [];
      if (!String(r.name || '').trim()) r.flags.push('名前が空');
      if (kind !== 'materials' && (groups.get(normName(r.name)) || []).length > 1) r.flags.push(kind === 'workers' ? '同じ人が別ID？' : '同じ名前が別ID');
      if (kind === 'workers' && r.company && !partnerNames.has(normName(r.company))) r.flags.push('所属が外注先にない');
      if (kind === 'vehicles' && r.kind === 'ダミー') r.flags.push('ダミー');
      r.uses = uses(r);
    });
    return rows;
  };

  // ===== 地図：住所や現場名から市区町村を読み、そのあたりにピンを立てる（番地までは見ない） =====
  const SPOTS = [
    ['響町', 130.75, 33.94], ['門司', 130.96, 33.93], ['小倉北', 130.88, 33.88], ['小倉南', 130.89, 33.82], ['若松', 130.81, 33.91], ['八幡東', 130.81, 33.86], ['八幡西', 130.76, 33.86], ['八幡', 130.79, 33.86], ['戸畑', 130.83, 33.89], ['北九州', 130.86, 33.87],
    ['千早', 130.44, 33.65], ['箱崎', 130.42, 33.63], ['東区', 130.45, 33.63], ['博多', 130.42, 33.59], ['中央区', 130.39, 33.58], ['南区', 130.43, 33.56], ['城南', 130.37, 33.57], ['早良', 130.34, 33.57], ['マリノア', 130.32, 33.59], ['西区', 130.30, 33.57],
    ['古賀', 130.47, 33.73], ['福津', 130.49, 33.78], ['宗像', 130.55, 33.81], ['岡垣', 130.61, 33.85], ['水巻', 130.69, 33.85], ['遠賀', 130.66, 33.84], ['芦屋', 130.66, 33.88], ['中間', 130.71, 33.82], ['直方', 130.73, 33.74], ['鞍手', 130.67, 33.79], ['宮若', 130.67, 33.72], ['飯塚', 130.69, 33.65], ['田川', 130.81, 33.64], ['行橋', 130.98, 33.73], ['苅田', 130.97, 33.78], ['築上', 131.05, 33.65], ['豊前', 131.13, 33.60], ['筑紫野', 130.52, 33.50], ['太宰府', 130.52, 33.52], ['大野城', 130.48, 33.54], ['春日', 130.46, 33.53], ['糸島', 130.20, 33.56], ['粕屋', 130.48, 33.61], ['新宮', 130.45, 33.71], ['久山', 130.50, 33.65], ['篠栗', 130.53, 33.62], ['志免', 130.48, 33.59], ['那珂川', 130.42, 33.50], ['嘉麻', 130.71, 33.56], ['朝倉', 130.67, 33.43], ['小郡', 130.56, 33.40], ['鳥栖', 130.51, 33.38], ['久留米', 130.51, 33.32], ['佐賀', 130.30, 33.26], ['下関', 130.94, 33.96], ['福岡', 130.40, 33.59],
  ];
  const OUT_SPOTS = ['長崎', '佐世保', '宮崎', '唐津', '大分', '熊本', '鹿児島', '山口'];
  const BASE_SPOT = { lng: 130.76, lat: 33.87, key: '八幡西' };
  const siteSpot = (site, project) => {
    if (site === '加工') return { ...BASE_SPOT, base: true };
    const text = [project && askAnswers[`loc|${project.code}`]?.v, project?.address, site, project?.site, project?.name].filter(Boolean).join(' ').normalize('NFKC');
    const hit = SPOTS.find(s => text.includes(s[0]));
    const out = OUT_SPOTS.find(s => text.includes(s));
    // 住所に県外の地名があれば地図の外。現場名の「福岡」などより先に見る
    if (out && (!hit || hit[0] === '福岡')) return { out };
    return hit ? { key: hit[0], lng: hit[1], lat: hit[2] } : null;
  };
  const MAP_W = 130.05, MAP_E = 131.22, MAP_N = 34.02, MAP_S = 33.35;
  const mapX = lng => (lng - MAP_W) / (MAP_E - MAP_W) * 1000;
  const mapY = lat => (MAP_N - lat) / (MAP_N - MAP_S) * 690;
  const mapPath = pts => `M${pts.map(([a, b]) => `${mapX(a).toFixed(1)} ${mapY(b).toFixed(1)}`).join('L')}Z`;
  // 海岸線は形が分かる程度に手で簡略化したもの。正確な地図ではない
  const LAND = [[130.02, 33.50], [130.09, 33.56], [130.13, 33.60], [130.20, 33.62], [130.24, 33.60], [130.28, 33.59], [130.33, 33.60], [130.36, 33.62], [130.40, 33.61], [130.42, 33.63], [130.39, 33.66], [130.31, 33.665], [130.30, 33.69], [130.37, 33.685], [130.44, 33.685], [130.47, 33.73], [130.48, 33.78], [130.52, 33.84], [130.55, 33.88], [130.61, 33.89], [130.66, 33.905], [130.73, 33.95], [130.80, 33.94], [130.83, 33.905], [130.77, 33.885], [130.80, 33.875], [130.85, 33.91], [130.89, 33.905], [130.93, 33.93], [130.96, 33.96], [131.01, 33.955], [131.00, 33.88], [131.01, 33.83], [130.99, 33.78], [131.02, 33.73], [131.06, 33.68], [131.13, 33.62], [131.26, 33.60], [131.26, 33.30], [130.02, 33.30]];
  const LAND2 = [[130.86, 34.08], [130.91, 33.98], [130.97, 33.975], [131.05, 34.0], [131.26, 34.03], [131.26, 34.08]];
  const ISLES = [[130.30, 33.63, 7], [130.43, 33.90, 9], [130.26, 33.78, 3]];
  const MAP_TOWNS = [['北九州', 130.86, 33.845], ['福岡', 130.40, 33.545], ['宗像', 130.57, 33.785], ['古賀', 130.50, 33.71], ['行橋', 130.95, 33.70], ['直方', 130.76, 33.72], ['飯塚', 130.72, 33.62], ['糸島', 130.20, 33.52], ['久留米方面', 130.55, 33.385], ['下関', 131.03, 34.035]];
  const MAP3D_TOWNS = [['北九州', 130.87, 33.85], ['福岡', 130.40, 33.59], ['宗像', 130.55, 33.80], ['古賀', 130.48, 33.72], ['行橋', 130.98, 33.72], ['直方', 130.73, 33.74], ['飯塚', 130.69, 33.64], ['田川', 130.81, 33.63], ['糸島', 130.20, 33.56], ['久留米', 130.51, 33.32], ['佐賀', 130.30, 33.26], ['下関', 130.95, 34.0], ['玄界灘', 130.40, 33.96, 'sea'], ['周防灘', 131.14, 33.80, 'sea']];
  const MAP_ROAD = [[130.96, 33.88], [130.85, 33.84], [130.75, 33.82], [130.63, 33.75], [130.48, 33.70], [130.47, 33.61], [130.52, 33.50], [130.50, 33.36]];

  // ===== 確認：足りないものと、AIから人に聞きたいこと。何について聞いているかを分ける =====
  const ASK_TOPICS = ['台帳', '安全書類', '加工', '請求', '出面', 'マスタ', 'アルコール'];
  const askAnswers = readJson('askAnswers', {});
  const askFromCheck = c => {
    const code = c.link?.match(/projects\/([^/?]+)/)?.[1], p = code ? M.byCode[code] : null;
    const base = { id: `c|${c.kind}|${c.target}|${c.message}`, target: c.target, link: c.link, note: c.message, kindName: c.kind, topic: '台帳', type: 'AI', q: c.message, choices: ['確認した'], company: checkCompany(c) };
    switch (c.kind) {
      case '契約金額なし': return { ...base, topic: p?.status === '工事完了' ? '請求' : '台帳', type: '足りない', q: '契約金額はいくらですか？', input: 'money', choices: null, code };
      case '工期': return /過ぎて/.test(c.message) ? { ...base, q: '工期を過ぎています。まだ工事中ですか？', choices: ['まだ工事中', 'もう終わった'] } : { ...base, q: '工期の日付が前後しています。正しい日付は？', input: 'text', choices: null };
      case '金額の桁': return { ...base, q: '見積と契約の金額は合っていますか？', choices: ['合っている', 'どちらかが違う'] };
      case '顧客': return c.target.startsWith('K-') ? { ...base, topic: '加工', type: '足りない', q: '顧客はどこですか？', input: 'text', choices: null } : { ...base, q: '顧客名が「加工」です。社内用の工事ですか？', choices: ['社内用', '違う'] };
      case '顧客の表記': return { ...base, topic: 'マスタ', q: 'この表記は同じ会社ですか？', choices: ['同じ会社', '別の会社'] };
      case '加工の案件ID': return { ...base, topic: '加工', type: '足りない', q: 'どの工事につなげますか？', input: 'text', choices: null };
      case '1日の人工': return { ...base, topic: '出面', q: '1日の人工が多すぎます。試しの報告が混ざっていますか？', choices: ['混ざっている', 'このままで正しい'] };
      case '案件なし': case '人工の合計': return { ...base, topic: '出面' };
      case '車両': return { ...base, topic: 'マスタ', q: 'ダミーの車両を一覧に残しますか？', choices: ['残す', '消す'] };
      default: return base;
    }
  };
  const askExtras = (() => {
    let cache = null;
    return () => {
      if (cache) return cache;
      cache = [];
      const groupDup = (rows, key) => { const g = new Map(); rows.forEach(r => { const n = normName(r[key]); if (n) { if (!g.has(n)) g.set(n, []); g.get(n).push(r); } }); return [...g.values()].filter(x => x.length > 1); };
      groupDup(msRows('customers'), 'name').forEach(list => cache.push({ id: `m|c|${normName(list[0].name)}`, topic: 'マスタ', type: 'AI', kindName: '顧客の重複', target: list[0].name, link: `#/m/customers?q=${encodeURIComponent(normName(list[0].name))}`, q: `「${list[0].name}」のIDが${list.length}つあります。同じ会社ですか？`, note: list.map(r => `${r.id}（${r.company}）`).join(' ／ '), choices: ['同じ会社', '別の会社'] }));
      groupDup(msRows('workers'), 'name').forEach(list => cache.push({ id: `m|w|${normName(list[0].name)}`, topic: 'マスタ', type: 'AI', kindName: '作業員の重複', target: list[0].name, link: `#/m/workers?q=${encodeURIComponent(normName(list[0].name))}`, q: `「${list[0].name}」のIDが${list.length}つあります。同じ人ですか？`, note: list.map(r => `${r.id}（${r.company || '所属なし'}）`).join(' ／ '), choices: ['同じ人', '別の人'] }));
      const partnerNames = new Set(msRows('partners').map(r => normName(r.name)));
      const unknown = new Map();
      msRows('workers').forEach(r => { if (r.company && !partnerNames.has(normName(r.company))) unknown.set(r.company, (unknown.get(r.company) || 0) + 1); });
      unknown.forEach((n, name) => cache.push({ id: `m|co|${normName(name)}`, topic: 'マスタ', type: 'AI', kindName: '所属の不一致', target: name, link: `#/m/workers?q=${encodeURIComponent(name)}`, q: `所属「${name}」は外注先DBのどの会社ですか？`, note: `作業員${n}人の所属`, input: 'text', choices: null }));
      (window.ALCOHOL || []).forEach(r => { const v = Number(r[5]); if (v >= 1) cache.push({ id: `a|${r[0]}|${r[2]}`, topic: 'アルコール', type: 'AI', kindName: '数値', target: r[2], link: '#/alcohol', q: `数値が ${r[5]} mg/L です。入力ミスですか？`, note: `${r[0]} ／ ${r[2]}`, choices: ['入力ミス', '確認して対応した'] }); });
      if ((window.ALCOHOL || []).some(r => r[10] === '1')) cache.push({ id: 'a|phase', topic: 'アルコール', type: 'AI', kindName: '前後の推定', target: 'kintone の記録', link: '#/alcohol', q: 'kintone の行は運転前後の欄がありません。12時前を運転前と見ていいですか？', note: '今はそう推定して表示しています', choices: ['それでいい', '違う'] });
      // 安全書類の仕組みを読んで、人に聞かないと分からなかったこと
      [
        ['tool', '今、安全書類を実際に作っているのはどちらですか？', 'スプレッドシートと、今月も更新されている Excel の両方があります', ['労働安全書類（シート）', 'Excel の標準ブック', '両方']],
        ['box', '②書類作成は10月以降も動いていますか？', 'ボタンは案件フォルダの「10 安全書類」を探しますが、今のフォルダは51件中44件が「12 安全書類」です（コードからの判断）', ['動いている', '止まっている', '使っていない']],
        ['row', '126042以降の案件タブで、会社名がずれて読まれていませんか？', '「現場駐車場」の行が増えて1行ずれ、読み込み設定は古い位置のままです（未実行）', ['ずれている', 'ずれていない', '使っていない']],
        ['kind', '機械使用届、持込機械等使用届、火気使用願、危険物使用届は、どんなときに出しますか？', '判断の基準が資料に見つかりません。答えると自動で候補を出せます', null],
        ['prime', '主な元請ごとの提出方法、指定様式、追加書類を教えてください', '', null],
        ['verdy', '「ヴェルディ」は何のサービスですか？', '案件の提出方法の選択肢にあります', null],
        ['receipt', '提出したあと、元請の「受理」まで管理しますか？', '今はどこにも記録がありません。画面には受理と差戻を入れてあります', ['管理する', '提出まででいい']],
        ['group', '中嶋、山下の案件の安全書類も、同じ画面で管理しますか？', '今の仕組みは白石の台帳だけを読みます', ['同じ画面で', '白石だけ']],
      ].forEach(([key, q, note, choices]) => cache.push({ id: `sf|${key}`, topic: '安全書類', type: 'AI', kindName: '安全書類の仕組み', target: '安全書類', link: '#/safety', q, note, choices, input: choices ? undefined : 'text' }));
      // 動いている工事で場所が読めないもの。答えると地図にピンが立つ
      M.projects.filter(p => ['工事中', '準備中', '契約確定'].includes(p.status) && p.site !== '加工' && !siteSpot(p.site, p)).forEach(p => {
        cache.push({ id: `loc|${p.code}`, topic: '台帳', type: '足りない', kindName: '現場の場所', target: `${p.code} ${p.site}`, link: `#/projects/${p.code}/info`, q: '現場はどの市区町村ですか？', note: p.mapUrl ? '地図のリンクだけ入っています' : '住所が入っていません', input: 'text', choices: null, company: p.company });
      });
      return cache;
    };
  })();
  const allAsks = () => [...checksIn().filter(c => c.level === '確認').map(askFromCheck), ...askExtras().filter(a => !a.company || inCompany(a.company))];
  const openAskCount = () => allAsks().filter(a => !askAnswers[a.id]).length;
  const drawNavCount = () => { const n = openAskCount(); document.querySelectorAll('.nav-count').forEach(el => { el.textContent = n; el.setAttribute('aria-label', `${n}件`); el.hidden = !n; }); };

  // ===== 工事ごとの安全書類 =====
  // 書類の種類は、労働安全書類・車両管理・新規入所シートの実物から。元請ごとの決まりはまだ持っていない
  const SAFETY_DOCS = [
    { name: '安全衛生誓約書', short: '誓約書', group: '毎回', form: '様式第1号', always: true },
    { name: '労務及び安全衛生管理に関する誓約書', short: '労務誓約書', group: '毎回', form: '安衛-1', always: true },
    { name: '安全衛生責任者選任報告', short: '選任報告', group: '毎回', always: true },
    { name: '協力会社編成表', short: '編成表', group: '毎回', form: '3号乙', always: true },
    { name: '再下請負通知書', short: '通知書', group: '会社ごと', form: '全建統一様式第1号-甲' },
    { name: '作業員名簿', short: '名簿', group: '会社ごと', form: '全建統一様式第5号', people: true },
    { name: '社会保険の加入状況', short: '社保', group: '会社ごと', form: '第5号別紙' },
    { name: '新規入所教育受講報告書', short: '新規入所', group: '人・車', form: '1人1枚', people: true },
    { name: '工事車両届', short: '車両届', group: '人・車', form: '車1台ごと' },
    { name: '機械使用届', short: '機械', group: '届' },
    { name: '持込機械等使用届', short: '持込機械', group: '届' },
    { name: '火気使用願', short: '火気', group: '届' },
    { name: '危険物使用届', short: '危険物', group: '届' },
  ];
  // 元請によって足すもの。工事ごとに必要なときだけ足す
  const SAFETY_OPTIONAL = ['新規入場者アンケート', '施工体制台帳の添付', '年少者の就労報告書', '高齢者の就労報告書', '元請指定様式', '入場カード', '管理計画書', '工具使用届'];
  const SAFETY_DEFAULT = SAFETY_DOCS.map(d => d.name);
  const SAFETY_GROUPS = ['毎回', '会社ごと', '人・車', '届', '追加'];
  const safetyDocOf = name => SAFETY_DOCS.find(d => d.name === name) || { name, short: name, group: '追加' };
  const SAFETY_STATE = [['none', 'いらない'], ['todo', 'これから'], ['made', '作成'], ['sent', '提出'], ['ok', '受理'], ['back', '差戻']];
  const SAFETY_TO = ['Buildee', 'グリーンサイト', 'ヴェルディ', 'メール', '持参', '無'];
  // 安全書類の進み具合は、社内のみんなで共有する（2026-12-17 白石さん）。共有が使えないときは、今までどおりこのブラウザの中だけ
  const SF_SHARED = { db: null, docs: {}, ready: false, writing: {}, next: {} };
  Promise.resolve(window.claude && typeof window.claude.use === 'function' ? window.claude.use('db') : null).catch(() => null).then(db => {
    if (!db) return;
    SF_SHARED.db = db;
    try {
      db.collection('safety').onSnapshot(snap => {
        const docs = {};
        snap.docs.forEach(x => { const v = x.data(); if (v && Array.isArray(v.items)) docs[x.id] = v; });
        SF_SHARED.docs = docs; SF_SHARED.ready = true;
        document.dispatchEvent(new CustomEvent('safety-shared'));
      }, () => { SF_SHARED.db = null; SF_SHARED.ready = false; document.dispatchEvent(new CustomEvent('safety-shared')); });
    } catch { SF_SHARED.db = null; }
  });
  const sfPut = code => {
    if (SF_SHARED.writing[code] || !SF_SHARED.next[code]) return;
    const body = SF_SHARED.next[code]; delete SF_SHARED.next[code];
    SF_SHARED.writing[code] = true;
    SF_SHARED.db.doc(`safety/${code}`).set(body).catch(() => { live.textContent = '安全書類をみんなの所へ保存できませんでした。このブラウザには残っています'; })
      .finally(() => { SF_SHARED.writing[code] = false; sfPut(code); });
  };
  const safetyOf = code => {
    const saved = (SF_SHARED.ready && SF_SHARED.docs[code] && JSON.parse(JSON.stringify(SF_SHARED.docs[code]))) || readJson(`safetyDocs:${code}`, null) || { items: [], log: [] };
    const base = SAFETY_DOCS.map(d => saved.items.find(i => i.name === d.name) || { name: d.name, state: d.always ? 'todo' : '', to: '' });
    return { ...saved, log: saved.log || [], items: [...base, ...saved.items.filter(i => !SAFETY_DEFAULT.includes(i.name))] };
  };
  const saveSafety = (code, s) => {
    store.set(`safetyDocs:${code}`, JSON.stringify(s));
    if (!SF_SHARED.db || !/^[0-9A-Za-z_-]+$/.test(code)) return;
    const body = { items: s.items, log: (s.log || []).slice(-300), method: s.method ?? null, due: s.due || '', primeForm: !!s.primeForm, form: s.form || '', req: s.req || '' };
    SF_SHARED.docs[code] = body;
    SF_SHARED.next[code] = body; sfPut(code);
  };
  const safetyShared = () => !!(SF_SHARED.db && SF_SHARED.ready);
  const safetyProgress = s => {
    const need = s.items.filter(x => ['todo', 'made', 'sent', 'ok', 'back'].includes(x.state)), sent = need.filter(x => x.state === 'sent' || x.state === 'ok'), undecided = s.items.filter(x => !x.state).length;
    return { need: need.length, sent: sent.length, undecided, back: need.filter(x => x.state === 'back').length, done: !undecided && need.length === sent.length };
  };

  // ===== 自分：ログインができるまで、名前を選んでこのブラウザに覚える =====
  const meName = () => store.get('me') || '';
  const familyName = n => String(n || '').split(/[\s　]/)[0];
  const OWN_PEOPLE = () => { const seen = new Set(); return msRows('workers').filter(r => /白石工業|中嶋板金|山下板金/.test(r.company || '') && r.name).filter(r => { if (seen.has(r.name)) return false; seen.add(r.name); return true; }); };
  function chooseMe() {
    let dlg = document.getElementById('me-dlg');
    if (!dlg) { dlg = document.createElement('dialog'); dlg.id = 'me-dlg'; dlg.className = 'me-dlg'; dlg.setAttribute('aria-labelledby', 'me-title'); document.body.append(dlg); }
    // 作業員のマスタが無い所（GitHub）では、人員配置に出ている名前から選ぶ
    // 名前の一覧は、描くたびに作り直す（マスタがあとから届くため）
    let people = [];
    const loadPeople = () => { people = OWN_PEOPLE();
    if (!people.length) { const seen = new Set(); people = ((M.plan && M.plan.rows) || []).filter(r => r && r[1] && /白石|中嶋|山下/.test(r[0] || '') && !seen.has(r[1]) && seen.add(r[1])).map(r => ({ name: r[1], company: r[0] })); } };
    dlg.innerHTML = `<h2 id="me-title">あなたの名前を選んでください</h2>
      <input id="me-q" type="search" placeholder="名前で探す" aria-label="名前で探す" autocomplete="off">
      <ul id="me-list" class="me-list"></ul>
      <button type="button" class="me-later" id="me-later">あとで</button>`;
    const list = dlg.querySelector('#me-list');
    const draw = () => {
      loadPeople();
      const q = normName(dlg.querySelector('#me-q').value);
      const shown = people.filter(r => !q || normName(r.name).includes(q));
      list.innerHTML = shown.length ? shown.map(r => `<li><button type="button" data-me="${esc(r.name)}"><span>${esc(r.name)}</span><small>${esc(r.company)}</small></button></li>`).join('') : (q && !people.length ? `<li><button type="button" data-me="${esc(dlg.querySelector('#me-q').value.trim())}"><span>${esc(dlg.querySelector('#me-q').value.trim())}</span><small>この名前で入る</small></button></li>` : '<li class="me-none">見つかりません</li>');
    };
    draw();
    dlg.querySelector('#me-q').addEventListener('input', draw);
    dlg.querySelector('#me-later').addEventListener('click', () => { store.set('meSkip', '1'); dlg.close(); });
    list.addEventListener('click', e => { const b = e.target.closest('[data-me]'); if (!b) return; store.set('me', b.dataset.me); store.set('meSkip', ''); dlg.close(); route(false); });
    dlg.showModal();
  }

  // ===== 請求書：工事の材料を集めて、パターンで組み立てる。今はこのブラウザの中だけに保存する =====
  let invoices = readJson('invoices', []);
  const saveInvoices = () => store.set('invoices', JSON.stringify(invoices));
  const BILL_PATTERNS = [['isshiki', '一式'], ['dekidaka', '出来高'], ['ninku', '人工'], ['kako', '加工'], ['zairyo', '材料'], ['mix', '組み合わせ']];
  const patternName = k => k === 'batch' ? '元請まとめ' : (BILL_PATTERNS.find(x => x[0] === k) || [k, k])[1];
  const INV_STATE = { draft: '下書き', checked: '確認済み', issued: '発行済み', cancelled: '取消' };
  const NINKU_RATE = 25000; // 仮の単価。単価マスタができたらそこから読む
  const defaultPattern = p => /応援/.test(p.contractType) ? 'ninku' : /材料/.test(p.contractType) ? 'zairyo' : /請負/.test(p.contractType) ? 'dekidaka' : 'mix';
  const invoicesOf = code => invoices.filter(x => x.code === code || (x.codes || []).includes(code));
  // 消費税は実物の請求書と同じ見え方（1円未満は四捨五入）
  const invSum = x => { const sub = x.lines.reduce((t, l) => t + (Number(l.amount) || 0), 0), tax = Math.round(sub * 0.1); return { sub, tax, total: sub + tax }; };
  // 1枚に複数の工事が入るときは、その工事の行だけを数える
  const linesFor = (x, code) => x.codes ? x.lines.filter(l => l.code === code) : x.lines;
  const invMoney = p => {
    const live = invoicesOf(p.code).filter(x => x.status === 'issued');
    const imported = p.bills.filter(b => b.billed && !b.added).reduce((t, b) => t + (b.amount || 0), 0);
    const partSub = x => linesFor(x, p.code).reduce((t, l) => t + (Number(l.amount) || 0), 0);
    const share = x => { const all = invSum(x).sub; return all ? partSub(x) / all : 0; };
    const issued = live.reduce((t, x) => t + partSub(x), 0), paid = Math.round(live.reduce((t, x) => t + (Number(x.paidAmount) || 0) * share(x), 0));
    const total = (p.contract || 0) + (p.additional || 0), billed = imported + issued;
    return { total, imported, issued, billed, paid, remaining: Math.max(0, total - billed), issuedTotal: Math.round(live.reduce((t, x) => t + invSum(x).total * share(x), 0)) };
  };
  // よく出る明細（実物の請求書から）。単価が空のものはその都度入れる
  const BILL_ITEMS = [['現場応援', '人工', NINKU_RATE], ['加工賃', '式', ''], ['交通費(諸経費含む)', '式', ''], ['材料費', '式', ''], ['運搬費', '式', ''], ['ユニック利用料', '台', 20000]];
  const billItemChips = attr => `<div class="inv-chips">${BILL_ITEMS.map((it, i) => `<button type="button" class="inv-chip" ${attr} data-item="${i}">${esc(it[0])}</button>`).join('')}<button type="button" class="inv-chip" ${attr} data-item="free">自由に1行</button><button type="button" class="inv-chip inv-chip-head" ${attr} data-item="head">見出し</button></div>`;
  const newManual = key => { if (key === 'head') return { head: true, name: '' }; if (key === 'free') return { name: '', spec: '', qty: 1, unit: '式', rate: '' }; const it = BILL_ITEMS[Number(key)]; return { name: it[0], spec: '', qty: 1, unit: it[1], rate: it[2] }; };
  // 金額は実物の式と同じ：数量×単価の小数点以下を切り捨て。値引きなどマイナスも入れられる
  const manualLine = m => { if (m.head) return m.name ? { head: true, name: m.name, amount: 0 } : null; if (!m.name && !m.qty && !m.rate) return null; return { name: m.name || '（名前なし）', spec: m.spec || '', qty: Number(m.qty) || 0, unit: m.unit || '', rate: Number(m.rate) || 0, amount: Math.floor((Number(m.qty) || 0) * (Number(m.rate) || 0)) }; };
  const manualLi = (m, i, attr, delAttr) => m.head
    ? `<li class="inv-man-head"><input ${attr}="${i}" data-f="name" value="${esc(m.name)}" placeholder="見出し（例：7/16引き取り）" aria-label="見出し"><button type="button" ${delAttr}="${i}" aria-label="この行を消す">×</button></li>`
    : `<li><input ${attr}="${i}" data-f="name" value="${esc(m.name)}" placeholder="品名" aria-label="品名"><input ${attr}="${i}" data-f="spec" value="${esc(m.spec || '')}" placeholder="規格" aria-label="規格"><input ${attr}="${i}" data-f="qty" type="number" step="any" value="${esc(m.qty)}" placeholder="数量" aria-label="数量"><input ${attr}="${i}" data-f="unit" value="${esc(m.unit)}" placeholder="単位" aria-label="単位"><input ${attr}="${i}" data-f="rate" type="number" step="any" value="${esc(m.rate)}" placeholder="単価" aria-label="単価"><button type="button" ${delAttr}="${i}" aria-label="この行を消す">×</button></li>`;
  // 出面と加工から明細を作る。請求書に自社・協力の区別は出さない
  const matLine = (m, rate) => m.kind === 'demen'
    ? { src: m.id, name: '現場応援', spec: `${m.name.split(' ')[0]}分`, qty: m.qty, unit: '人工', rate, amount: Math.floor(m.qty * rate) }
    : { src: m.id, name: '加工賃', spec: m.name.replace(/^加工\s*/, ''), qty: 1, unit: '式', rate: m.amount, amount: m.amount };
  // 工事に集まっている請求の材料。使用中のものは二重に請求できない
  const billMaterials = (p, exceptId) => {
    const used = new Set(invoicesOf(p.code).filter(x => x.status !== 'cancelled' && x.id !== exceptId).flatMap(x => linesFor(x, p.code).map(l => l.src).filter(Boolean)));
    const out = [], months = new Map();
    p.reports.filter(r => !r.isTest).forEach(r => { const m = String(r.date || '').slice(0, 7); if (!m) return; if (!months.has(m)) months.set(m, { own: 0, partner: 0 }); months.get(m).own += r.own; months.get(m).partner += r.partner; });
    [...months].sort().forEach(([m, v]) => {
      const label = `${Number(m.slice(5))}月`;
      if (v.own) out.push({ id: `d|${m}|own`, kind: 'demen', who: 'own', name: `${label} 自社の人工`, qty: v.own, used: used.has(`d|${m}|own`) });
      if (v.partner) out.push({ id: `d|${m}|partner`, kind: 'demen', who: 'partner', name: `${label} 協力会社の人工`, qty: v.partner, used: used.has(`d|${m}|partner`) });
    });
    p.kako.filter(k => k.amount).forEach(k => out.push({ id: `k|${k.id}`, kind: 'kako', name: `加工 ${k.id} ${k.memo || k.name || ''}`.trim(), amount: k.amount, used: used.has(`k|${k.id}`) }));
    return out;
  };
  const nextInvoiceNo = () => { const n = new Date(), head = `BILL-${n.getFullYear()}${String(n.getMonth() + 1).padStart(2, '0')}`; const c = invoices.filter(x => String(x.no || '').startsWith(head)).length + 1; return `${head}-${String(c).padStart(3, '0')}`; };
  const todayText = () => { const n = new Date(); return `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, '0')}-${String(n.getDate()).padStart(2, '0')}`; };
  const ISSUERS = {
    1: { name: '有限会社  白石工業', en: 'Shiraishi Industry Co.,Ltd.', addr: '〒806-0053  北九州市八幡西区大畑町13-2', tel: 'TEL 093-643-6755  FAX 093-643-6071' },
    3: { name: '株式会社  中嶋板金工業' },
    5: { name: '有限会社  山下板金工作所' },
  };
  const jpDate = v => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(v || ''); return m ? `${Number(m[1])}年${Number(m[2])}月${Number(m[3])}日` : ''; };
  const invoicePaper = (x, p) => {
    const { sub, tax, total } = invSum(x), who = ISSUERS[p.company] || { name: M.COMPANY[p.company] || '' };
    const blank = Math.max(0, 13 - x.lines.length);
    return `<article class="inv-paper" aria-label="請求書">
      <h3 class="inv-title">請　　求　　書</h3>
      <div class="inv-parties">
        <div class="inv-to"><p class="inv-name">${esc(x.billTo || '宛先 未入力')}  御中</p><p class="inv-say">下記の通り御請求申し上げます。</p><p class="inv-total">請求金額　　<b>${esc(yen(total).replace(/円$/, '').replace(/^/, '¥'))}＊</b></p></div>
        <div class="inv-from"><p class="inv-date">${esc(jpDate(x.date))}</p>${x.no ? `<p class="inv-no">${esc(x.no)}</p>` : ''}<b>${esc(who.name)}</b>${who.en ? `<small>${esc(who.en)}</small>` : ''}${who.addr ? `<small>${esc(who.addr)}</small><small>${esc(who.tel)}</small>` : '<small class="inv-unset">住所・電話は未設定</small>'}</div>
      </div>
      <table class="inv-lines"><thead><tr><th class="c">NO</th><th>品　　名</th><th>規　　格</th><th class="num">数 量</th><th class="c">単位</th><th class="num">単 価</th><th class="num">金　額</th></tr></thead>
        <tbody>${x.lines.map((l, i) => l.head ? `<tr class="inv-headrow"><td class="c">${i + 1}</td><td colspan="6">${esc(l.name)}</td></tr>` : `<tr><td class="c">${i + 1}</td><td>${esc(l.name)}</td><td>${esc(l.spec || '')}</td><td class="num">${esc(l.qty ?? '')}</td><td class="c">${esc(l.unit || '')}</td><td class="num">${l.rate ? esc(yen(l.rate).replace(/円$/, '')) : ''}</td><td class="num">${esc(yen(Number(l.amount) || 0).replace(/円$/, ''))}</td></tr>`).join('')}${Array.from({ length: blank }, (_, i) => `<tr><td class="c">${x.lines.length + i + 1}</td><td></td><td></td><td></td><td></td><td></td><td></td></tr>`).join('')}
          <tr class="inv-sumrow"><td colspan="2" class="inv-sumcell" rowspan="3"></td><td colspan="4">小　　計</td><td class="num">${esc(yen(sub).replace(/円$/, '').replace(/^/, '¥'))}</td></tr>
          <tr class="inv-sumrow"><td colspan="3">消 費 税</td><td class="c">10%</td><td class="num">${esc(yen(tax).replace(/円$/, '').replace(/^/, '¥'))}</td></tr>
          <tr class="inv-sumrow big"><td colspan="4">合　　計</td><td class="num">${esc(yen(total).replace(/円$/, '').replace(/^/, '¥'))}</td></tr></tbody></table>
      <p class="inv-bank">《振込先》発行するときに差し込みます（口座番号はこの画面に持たせていません）</p>
      ${x.status === 'draft' || x.status === 'checked' ? `<p class="inv-mark">${esc(INV_STATE[x.status])}・まだ発行していません</p>` : x.status === 'cancelled' ? '<p class="inv-mark">取り消し済み</p>' : ''}
    </article>`;
  };
  // 配置表の現場名から台帳の工事を探す。表記が少し違ってもつなぐ
  const findProject = site => {
    const key = String(site || '').normalize('NFKC').replace(/\s/g, '');
    if (!key) return null;
    const norm = p => String(p.site || '').normalize('NFKC').replace(/\s/g, '');
    return M.projects.find(p => norm(p) === key) || M.projects.find(p => { const n = norm(p); return n.length >= 3 && (n.includes(key) || key.includes(n)); }) || null;
  };
  const siteHref = site => { const p = findProject(site); return p ? `#/projects/${p.code}` : `#/site/${encodeURIComponent(site)}`; };

  // ===== 画面 =====
  const views = {
    // 台帳に工事がない現場（配置表にだけある現場）のページ
    site([name]) {
      const p = findProject(name);
      if (p) { location.replace(`#/projects/${p.code}`); return; }
      const { days, rows } = M.plan, list = rows.filter(r => r[2].includes(name));
      const n = new Date(), today = `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, '0')}-${String(n.getDate()).padStart(2, '0')}`;
      const label = r => (r[1] && !/^[0-9０-９]+$/.test(r[1]) ? r[1] : r[0]);
      const rowsHtml = days.map(([date, wd], i) => ({ date, wd, people: list.filter(r => r[2][i] === name) })).filter(x => x.people.length && x.date >= today);
      page(name, '台帳に工事がない現場', `
        <div class="room-alert"><b>台帳に工事がありません</b><ul><li>配置表にだけある現場です。台帳に登録すると、請求や写真を含む管理部屋が使えます。</li></ul></div>
        <section class="pp-sec"><h2>これからの配置<small>${rowsHtml.length}日</small></h2>
        ${rowsHtml.length ? `<ul class="site-days">${rowsHtml.map(x => `<li class="${x.wd === '日' ? 'is-sun' : ''}"><b>${Number(x.date.slice(5, 7))}/${Number(x.date.slice(8))}<small>${esc(x.wd)}</small></b><span>${x.people.map(r => esc(familyName(label(r)))).join('、')}</span><em>${x.people.length}人</em></li>`).join('')}</ul>` : '<p class="ask-empty">これからの配置はありません</p>'}</section>`, breadcrumb([['#/', 'ホーム'], ['#/plan', '人員配置']], name));
    },
    home() {
      const ps = M.projects.filter(p => inCompany(p.company));
      const now = new Date();
      const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
      const soon = new Date(now.getTime() + 3 * 86400000).toISOString().slice(0, 10);
      const overdue = ps.filter(p => p.status === '工事中' && p.end && p.end < today);
      const dueSoon = ps.filter(p => p.status === '見積中' && p.quoteDue && p.quoteDue <= soon);
      const noContract = ps.filter(p => ['工事中', '工事完了', '契約確定'].includes(p.status) && p.contract == null);
      // 件数の横に中身を出す。開かなくても何のことか分かるように
      const siteNames = list => { const names = list.map(p => p.site || p.code); return names.slice(0, 3).join('、') + (names.length > 3 ? ` ほか${names.length - 3}件` : ''); };
      const close20 = new Date(now.getFullYear(), now.getMonth() + (now.getDate() > 20 ? 1 : 0), 20);
      const daysTo20 = Math.ceil((close20 - new Date(now.getFullYear(), now.getMonth(), now.getDate())) / 86400000);
      const task = (label, n, href, note = '', unit = '件') => `<li><a class="task${n ? '' : ' is-zero'}" href="${href}"><span class="task-label">${esc(label)}</span><span class="task-note">${esc(note)}</span><b>${n}<small>${unit}</small></b></a></li>`;
      const steps = M.STATUSES.filter(s => s !== '失注');
      const scope = companySel.value ? `${M.COMPANY[companySel.value]}のみ` : '3社';
      // 今日の配置から、現場ごとのカードを作る（編集した分も反映）
      const planRows = M.plan.rows || [], planDays = M.plan.days || [];
      if (!M.planEditsApplied) {
        M.planEditsApplied = true;
        let saved = {};
        try { saved = JSON.parse(store.get('planEdits')) || {}; } catch { saved = {}; }
        planRows.forEach((r, ri) => { const e = saved[`${r[0]}|${r[1]}|${ri}`]; if (e) planDays.forEach(([date], i) => { if (e[date]) r[2][i] = e[date].site; }); });
      }
      const iToday = planDays.findIndex(x => x[0] === today);
      const OWN_CO = { 白石工業: '1', 中嶋板金: '3', 山下板金: '5' };
      const nfkc = s => String(s || '').normalize('NFKC').replace(/\s/g, '');
      const projectOf = findProject;
      const siteMap = new Map();
      if (iToday >= 0) planRows.forEach(r => { const s = r[2][iToday]; if (!s) return; if (!siteMap.has(s)) siteMap.set(s, []); siteMap.get(s).push(r); });
      const foremanName = (site, rows) => {
        const log = (window.FOREMAN_LOG || []).filter(l => l[1] === site && l[0] <= today);
        for (const l of log) { const hit2 = rows.find(r => { const [fam, giv = ''] = String(r[1]).split(/\s+/); return l[2] === fam || l[2] === `${fam}(${giv[0] || ''})`; }); if (hit2) return hit2[1]; }
        return '';
      };
      const todaySites = [...siteMap].map(([site, rows]) => ({ site, rows, n: rows.length, project: projectOf(site), named: rows.filter(r => r[1] && !/^[0-9０-９]+$/.test(r[1])) }))
        .filter(x => !companySel.value || (x.project ? x.project.company === companySel.value : x.rows.some(r => OWN_CO[r[0]] === companySel.value)))
        .sort((a, b) => b.n - a.n);
      const peopleToday = todaySites.reduce((t, s) => t + s.n, 0);
      const hello = now.getHours() < 11 ? 'おはようございます' : now.getHours() < 18 ? 'おつかれさまです' : '今日もおつかれさまでした';
      const lead2 = todaySites.length ? `今日は ${todaySites.length} 現場に ${peopleToday} 人が出ています` : '今日の配置はまだ入っていません';
      // 写真がない現場は、地理院の空中写真でそのあたりを見せる（仮）
      const mercY = lat => Math.log(Math.tan(Math.PI / 4 + lat * Math.PI / 360));
      const aerialStyle = spot => {
        const S = 1.3, X = (spot.lng - 129.95) / 1.35 * 3932 * S, Y = (mercY(34.10) - mercY(spot.lat)) / (mercY(34.10) - mercY(33.20)) * 3149 * S;
        return `background-image:url(map3d/photo.jpg);background-size:${Math.round(3932 * S)}px ${Math.round(3149 * S)}px;background-position:${Math.round(150 - X)}px ${Math.round(110 - Y)}px`;
      };
      const siteCard = s => {
        const wide = window.COVERS_WIDE || {}, code = s.project?.code;
        const kakoPhoto = '';
        const cover = wide[code] || wide[s.site] || kakoPhoto || (s.project?.cover?.startsWith('covers/') ? s.project.cover : '');
        const spot = cover ? null : siteSpot(s.site, s.project);
        const fm = foremanName(s.site, s.named);
        const href = siteHref(s.site);
        const shown = s.named.slice(0, 4);
        return `<a class="h-site${cover ? '' : ' no-photo'}${s.project?.company ? ` co-${s.project.company}` : ''}" href="${href}">
          ${cover ? `<img src="${esc(cover)}" alt="" loading="lazy">` : spot && !spot.out ? `<span class="h-site-aerial" style="${aerialStyle(spot)}"></span><span class="h-site-kari">仮</span>` : ''}
          <span class="h-site-num"><b>${s.n}</b>人</span>
          <span class="h-site-body"><strong>${esc(s.site)}</strong>
            ${s.project?.customer ? `<small>${esc(s.project.customer)}</small>` : ''}
            <span class="h-faces">${shown.map(r => `<i title="${esc(r[1])}">${esc(r[1][0])}</i>`).join('')}${s.n > shown.length ? `<em>+${s.n - shown.length}</em>` : ''}${fm ? `<span class="h-fm">職長 ${esc(fm.split(/\s+/)[0])}</span>` : ''}</span>
          </span></a>`;
      };
      // これからの人数（今日から14日）
      const span = iToday >= 0 ? planDays.slice(iToday, iToday + 14) : [];
      const counts = span.map((_, k) => planRows.filter(r => r[2][iToday + k]).length);
      const maxN = Math.max(1, ...counts);
      const total = ps.filter(p => p.status !== '失注').length || 1;
      const STEP_TONE = ['#9db7f9', '#7096f8', '#4979f5', '#264af4', '#0017c1', '#71c598'];
      // 地図のピン：今日の現場は大きく人数つき、動いている工事は小さく
      const todayNames = new Set(todaySites.map(s => s.site));
      let pinData = [
        ...todaySites.map(s => ({ today: true, site: s.site, n: s.n, project: s.project, people: s.named, foreman: foremanName(s.site, s.named) })),
        ...ps.filter(p => p.status !== '失注' && p.site !== '加工' && !todayNames.has(p.site) && !todaySites.some(s => s.project === p)).map(p => ({ today: false, active: ['工事中', '準備中', '契約確定'].includes(p.status), site: p.site, n: 0, project: p, people: [], foreman: '' })),
      ];
      // これから2週間の配置にだけ出てくる現場も、小さいピンを用意しておく（日付を動かしたときに使う）
      if (iToday >= 0) [...new Set(planRows.flatMap(r => r[2].slice(iToday, iToday + 14)).filter(Boolean))].forEach(site => {
        const p = projectOf(site);
        if (pinData.some(x => x.site === site || (p && x.project === p))) return;
        if (companySel.value && !(p ? p.company === companySel.value : planRows.some(r => OWN_CO[r[0]] === companySel.value && r[2].slice(iToday, iToday + 14).includes(site)))) return;
        pinData.push({ today: false, active: false, site, n: 0, project: p, people: [], foreman: '' });
      });
      pinData.forEach(x => { x.spot = siteSpot(x.site, x.project); });
      const onMap = pinData.filter(x => x.spot && !x.spot.out);
      const outMap = pinData.filter(x => x.spot?.out && (x.today || x.active));
      const noSpot = pinData.filter(x => !x.spot && (x.today || x.active));
      // 同じ市区町村に重なるときは、少しずつ渦巻き状にずらす
      const spotCount = new Map();
      onMap.sort((a, b) => b.today - a.today || (b.active ? 1 : 0) - (a.active ? 1 : 0) || b.n - a.n).forEach(x => {
        const k = x.spot.key, i = spotCount.get(k) || 0;
        spotCount.set(k, i + 1);
        const ang = i * 2.4, r = i ? 9 * Math.sqrt(i) : 0;
        x.px = mapX(x.spot.lng) + Math.cos(ang) * r;
        x.py = mapY(x.spot.lat) + Math.sin(ang) * r;
      });
      const baseX = mapX(BASE_SPOT.lng), baseY = mapY(BASE_SPOT.lat);
      const landLayer = (cls, style = '') => `<svg class="h-land ${cls}" viewBox="0 0 1000 690" style="${style}" aria-hidden="true"><path d="${mapPath(LAND)}"/><path d="${mapPath(LAND2)}"/>${ISLES.map(([a, b, r]) => `<circle cx="${mapX(a).toFixed(1)}" cy="${mapY(b).toFixed(1)}" r="${r}"/>`).join('')}</svg>`;
      const mapHtml = `<div class="h-plane" id="h-plane">
        ${[8, 7, 6, 5, 4, 3, 2, 1].map(i => landLayer('h-land-side', `transform:translateZ(${-i * 3}px)`)).join('')}
        <svg class="h-land h-land-top" viewBox="0 0 1000 690" aria-hidden="true">
          <defs><pattern id="h-grid" width="40" height="40" patternUnits="userSpaceOnUse"><path d="M40 0H0V40" fill="none" stroke="#7fa6ff" stroke-opacity=".2" stroke-width="1"/></pattern></defs>
          <path d="${mapPath(LAND)}"/><path d="${mapPath(LAND2)}"/>${ISLES.map(([a, b, r]) => `<circle cx="${mapX(a).toFixed(1)}" cy="${mapY(b).toFixed(1)}" r="${r}"/>`).join('')}
          <path d="${mapPath(LAND)}" fill="url(#h-grid)" stroke="none"/>
          <polyline class="h-road" points="${MAP_ROAD.map(([a, b]) => `${mapX(a).toFixed(1)},${mapY(b).toFixed(1)}`).join(' ')}"/>
          ${MAP_TOWNS.map(([t, a, b]) => `<text x="${mapX(a).toFixed(1)}" y="${mapY(b).toFixed(1)}">${esc(t)}</text>`).join('')}
          ${onMap.filter(x => x.today).map(x => `<circle class="h-ring" cx="${x.px.toFixed(1)}" cy="${x.py.toFixed(1)}" r="${14 + Math.min(x.n, 20)}"/><circle class="h-foot" cx="${x.px.toFixed(1)}" cy="${x.py.toFixed(1)}" r="5"/>`).join('')}
          ${onMap.filter(x => !x.today).map(x => `<circle class="h-foot sm" cx="${x.px.toFixed(1)}" cy="${x.py.toFixed(1)}" r="3"/>`).join('')}
        </svg>
        ${MAP3D_TOWNS.map(([t, a, b, c]) => `<span class="h-town${c ? ' is-sea' : ''}" data-lng="${a}" data-lat="${b}" aria-hidden="true">${esc(t)}</span>`).join('')}
        <span class="h-pin is-base" data-lng="${BASE_SPOT.lng}" data-lat="${BASE_SPOT.lat}" style="left:${baseX / 10}%;top:${baseY / 6.9}%;--h:14px" aria-hidden="true"><span class="h-pin-stem"></span><span class="h-pin-head">本社</span></span>
        ${onMap.map(x => { const i = pinData.indexOf(x); return `<button type="button" class="h-pin${x.today ? ' is-today' : ''}${x.active ? ' is-active' : ''}${x.project?.company ? ` co-${x.project.company}` : ''}" data-pin="${i}" data-lng="${(MAP_W + x.px / 1000 * (MAP_E - MAP_W)).toFixed(4)}" data-lat="${(MAP_N - x.py / 690 * (MAP_N - MAP_S)).toFixed(4)}" style="left:${(x.px / 10).toFixed(2)}%;top:${(x.py / 6.9).toFixed(2)}%;--h:${x.today ? Math.round(30 + Math.min(x.n, 20) * 2.4) : 16}px" aria-label="${esc(x.site)}${x.n ? ` ${x.n}人` : ''}"><span class="h-pin-stem"></span><span class="h-pin-head">${x.today ? `<b>${esc(x.site)}</b><em>${x.n}<small>人</small></em>` : ''}</span>${x.today ? '' : `<span class="h-pin-name">${esc(x.site)}</span>`}</button>`; }).join('')}
      </div>
      <div class="h-legend" aria-hidden="true"><span class="co-1">白石</span><span class="co-3">中嶋</span><span class="co-5">山下</span></div>
      <div class="h-card" id="h-card" hidden></div>
      <div class="h-layers" id="h-layers" hidden role="group" aria-label="地図の見た目"><button type="button" data-layer="relief">立体</button><button type="button" data-layer="map">地図</button><button type="button" data-layer="photo">写真</button></div>
      <div class="h-views" id="h-views" hidden role="group" aria-label="地図の見る場所"><button type="button" data-view="all">全体</button><button type="button" data-view="kita">北九州</button><button type="button" data-view="fuku">福岡</button><button type="button" data-view="earth">地球</button><button type="button" data-zoom="0.8" aria-label="近づく">＋</button><button type="button" data-zoom="1.25" aria-label="離れる">−</button></div>
      <p class="h-credit" id="h-credit" hidden>出典：国土地理院（地理院タイルを加工）<span class="h-credit-world">　Images on 世界衛星モザイク画像 obtained from site https://lpdaac.usgs.gov/data_access maintained by the NASA Land Processes Distributed Active Archive Center (LP DAAC), USGS/Earth Resources Observation and Science (EROS) Center, Sioux Falls, South Dakota. Shoreline data is derived from: United States. National Imagery and Mapping Agency. "Vector Map Level 0 (VMAP0)." Bethesda, MD: Denver, CO: The Agency; USGS Information Services, 1997.</span></p>
      ${outMap.length || noSpot.length ? `<div class="h-map-notes">${outMap.map(x => `<button type="button" class="h-map-out" data-pin="${pinData.indexOf(x)}">${esc(x.spot.out)}方面：${esc(x.site)}${x.n ? ` ${x.n}人` : ''}</button>`).join('')}${noSpot.length ? `<span class="h-map-out">場所が未登録 ${noSpot.length}件</span>` : ''}</div>` : ''}`;
      const drawCard = (x, anchor) => {
        const card = document.getElementById('h-card'), stage = document.getElementById('h-map');
        const cover = x.project?.cover?.startsWith('covers/') ? x.project.cover : '';
        const href = siteHref(x.site);
        const names = x.people.slice(0, 8).map(r => r[1]);
        card.innerHTML = `${cover ? `<img src="${esc(cover)}" alt="">` : ''}<div class="h-card-body">
          <p class="h-card-top">${x.today ? `<b>今日 ${x.n}人</b>` : `<span>${esc(x.project?.status || '')}</span>`}${x.project?.company ? `<span class="h-card-co co-${x.project.company}">${esc(M.COMPANY[x.project.company] || '')}</span>` : ''}${x.foreman ? `<em>職長 ${esc(familyName(x.foreman))}</em>` : ''}</p>
          <h3>${esc(x.site)}</h3>
          ${x.project?.customer ? `<p class="h-card-sub">${esc(x.project.customer)}</p>` : ''}
          ${names.length ? `<p class="h-card-people">${names.map(n => esc(familyName(n))).join('、')}${x.n > names.length ? ` ほか${x.n - names.length}人` : ''}</p>` : ''}
          <dl>${x.project?.end ? `<div><dt>工期の終わり</dt><dd>${esc(d(x.project.end))}</dd></div>` : ''}${x.project?.contract != null ? `<div><dt>契約</dt><dd>${esc(yen(x.project.contract))}</dd></div>` : ''}<div><dt>場所</dt><dd>${esc(x.spot?.out ? `${x.spot.out}方面` : x.project?.address ? x.project.address.replace(/^福岡県/, '') : `${x.spot?.key || ''}あたり`)}</dd></div></dl>
          <a href="${href}">${x.project ? '管理部屋を開く' : '現場のページを開く'}</a></div>`;
        card.hidden = false;
        const sr = stage.getBoundingClientRect(), ar = anchor.getBoundingClientRect(), cr = card.getBoundingClientRect();
        let left = ar.right - sr.left + 14, top = ar.top - sr.top - 20;
        if (left + cr.width > sr.width - 8) left = ar.left - sr.left - cr.width - 14;
        card.style.left = `${Math.max(8, left)}px`;
        card.style.top = `${Math.max(8, Math.min(top, sr.height - cr.height - 8))}px`;
      };
      // 追加機能（next.js）が、日付を変えて地図と現場カードを作り直すための入口
      const sitesOn = i => { const mp = new Map(); if (i >= 0) planRows.forEach(r => { const s = r[2][i]; if (!s) return; if (!mp.has(s)) mp.set(s, []); mp.get(s).push(r); }); return [...mp].map(([site, rows]) => ({ site, rows, n: rows.length, project: projectOf(site), named: rows.filter(r => r[1] && !/^[0-9０-９]+$/.test(r[1])) })).filter(x => !companySel.value || (x.project ? x.project.company === companySel.value : x.rows.some(r => OWN_CO[r[0]] === companySel.value))).sort((a, b) => b.n - a.n); };
      M.homeApi = { pinData, sitesOn, siteCard, planDays, iToday, closeCard: () => { const c = document.getElementById('h-card'); if (c) c.hidden = true; document.querySelector('.h-pin.is-open')?.classList.remove('is-open'); } };
      page(`${now.getMonth() + 1}月${now.getDate()}日の帳場`, `${esc(scope)}。今の数字は試作に入れた台帳の写しからです。`, `
        <section class="h-hero" aria-label="今日のようす">
          <div class="h-map-stage" id="h-map">${mapHtml}</div>
          <div class="h-over">
          <div class="h-hero-date" aria-hidden="true"><span class="h-mon">${now.getMonth() + 1}</span><span class="h-slash">/</span><span class="h-day">${now.getDate()}</span><span class="h-wd">${'日月火水木金土'[now.getDay()]}曜日</span></div>
          <div class="h-hero-text"><p class="h-hello">${esc(hello)}${meName() ? `、${esc(familyName(meName()))}さん` : ''}<button type="button" class="h-me" id="h-me">${meName() ? '切り替え' : '名前を選ぶ'}</button></p><p class="h-lead">${esc(lead2)}</p>
            <button type="button" class="h-search" id="h-search"><svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><path d="M10.500 3a7.500 7.500 0 0 1 5.900 12.100l4.800 4.800-1.300 1.300-4.800-4.800A7.500 7.500 0 1 1 10.500 3Zm0 1.800a5.700 5.700 0 1 0 0 11.400 5.700 5.700 0 0 0 0-11.400Z" fill="currentcolor"/></svg>現場や人の名前で探す<kbd>Ctrl＋K</kbd></button></div>
          <dl class="h-kpi">
            <div><dt>工事中</dt><dd>${ps.filter(p => p.status === '工事中').length}</dd></div>
            <div><dt>見積中</dt><dd>${ps.filter(p => p.status === '見積中').length}</dd></div>
            <div><dt>確認が必要</dt><dd>${openAskCount()}</dd></div>
            <div><dt>20日締めまで</dt><dd>${daysTo20}<small>日</small></dd></div>
          </dl>
          </div>
        </section>
        <section class="h-sec"><header class="h-sec-head"><h2>今日の現場</h2></header>
          ${todaySites.length ? `<div class="h-sites">${todaySites.map(s => siteCard(s)).join('')}</div>` : '<p class="empty">今日の配置はありません</p>'}
        </section>
        <div class="h-two">
        <section class="h-sec desk">
          <header class="h-sec-head"><h2>今日やること</h2></header>
          <ul class="tasks">
            ${task('工期を過ぎた工事中', overdue.length, '#/checks?kind=' + encodeURIComponent('工期'), siteNames(overdue))}
            ${task('見積の納期が3日以内（過ぎたものも）', dueSoon.length, '#/projects?status=' + encodeURIComponent('見積中'), siteNames(dueSoon))}
            ${task('契約金額が入っていない工事', noContract.length, '#/checks?kind=' + encodeURIComponent('契約金額なし'), siteNames(noContract))}
            ${task('確認が必要なもの（全部）', openAskCount(), '#/checks', ASK_TOPICS.map(t => [t, allAsks().filter(a => a.topic === t && !askAnswers[a.id]).length]).filter(x => x[1]).slice(0, 4).map(([t, n]) => `${t} ${n}件`).join('、'))}
            ${task('次の20日締めまで', daysTo20, '#/billing', `${close20.getMonth() + 1}月20日`, '日')}
          </ul>
        </section>
        <div class="h-col">
          <section class="h-sec"><header class="h-sec-head"><h2>これからの人数</h2><small>今日から${span.length}日</small></header>
            ${span.length ? `<div class="h-bars" role="img" aria-label="日ごとの人数。多い日は${maxN}人">${span.map(([date, wd], k) => `<a href="#/plan" class="${k === 0 ? 'is-today' : ''}${wd === '日' ? ' is-off' : ''}" title="${Number(date.slice(5, 7))}/${Number(date.slice(8))}（${wd}） ${counts[k]}人"><b>${counts[k] || ''}</b><i style="height:${Math.round(counts[k] / maxN * 100)}%"></i><small>${Number(date.slice(8))}</small></a>`).join('')}</div>` : '<p class="empty">配置表の範囲外です</p>'}
          </section>
          <section class="h-sec"><header class="h-sec-head"><h2>工事の流れ</h2><a href="#/projects">工事管理を開く</a></header>
            <div class="h-pipe" aria-hidden="true">${steps.map((s, n) => { const c = ps.filter(p => p.status === s).length; return c ? `<i style="flex:${c};background:${STEP_TONE[n]}"></i>` : ''; }).join('')}</div>
            <ol class="h-steps">${steps.map((s, n) => `<li><a href="#/projects?status=${encodeURIComponent(s)}"><i style="background:${STEP_TONE[n]}"></i><span>${esc(s)}</span><b>${ps.filter(p => p.status === s).length}</b></a></li>`).join('')}</ol>
          </section>
        </div>
        </div>`);
      main.classList.add('home-page');
      document.getElementById('h-search')?.addEventListener('click', () => document.getElementById('search-open').click());
      document.getElementById('h-me')?.addEventListener('click', chooseMe);
      // 地図：ピンに触れると詳細、地図の上でマウスを動かすと少し傾く
      const stage = document.getElementById('h-map'), plane = document.getElementById('h-plane'), card = document.getElementById('h-card');
      const canHover = matchMedia('(hover: hover)').matches, calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
      let hideTimer = 0, openPin = null;
      const closeCard = () => { card.hidden = true; openPin?.classList.remove('is-open'); openPin = null; };
      const showPin = el => {
        clearTimeout(hideTimer);
        if (openPin === el) return;
        openPin?.classList.remove('is-open');
        openPin = el;
        el.classList.add('is-open');
        drawCard(pinData[Number(el.dataset.pin)], el.querySelector('.h-pin-head') || el);
      };
      const hideSoon = () => { clearTimeout(hideTimer); hideTimer = setTimeout(closeCard, 220); };
      stage.addEventListener('pointerover', e => { const p = e.target.closest('[data-pin]'); if (p && e.pointerType === 'mouse') showPin(p); if (e.target.closest('#h-card')) clearTimeout(hideTimer); });
      stage.addEventListener('pointerout', e => { if (e.pointerType === 'mouse' && e.target.closest('[data-pin], #h-card')) hideSoon(); });
      stage.addEventListener('focusin', e => { const p = e.target.closest('[data-pin]'); if (p) showPin(p); });
      stage.addEventListener('click', e => {
        const talk = e.target.closest('.h-pin-talk');
        if (talk) { location.hash = talk.dataset.href; return; }
        const p = e.target.closest('[data-pin]');
        if (p) {
          const x = pinData[Number(p.dataset.pin)];
          // マウスは押すと管理部屋へ。指は1回目で詳細、もう一度で閉じる
          if (canHover) { location.hash = siteHref(x.site); return; }
          if (openPin === p && !canHover) closeCard(); else showPin(p);
          return;
        }
        if (!e.target.closest('#h-card')) closeCard();
      });
      stage.addEventListener('keydown', e => { if (e.key === 'Escape' && openPin) { const p = openPin; closeCard(); p.focus(); } });
      // 使えるときは本物の地形の立体地図にする。使えないときは今の板の地図のまま
      if (window.Map3D?.supported()) {
        let mapLayer = 'photo';   // 2026-12-23 白石さん「しゃしんだけでいい」：立体・地図の切り替えはやめて、写真だけにする
        // 地球から降りてくるのは、開いた最初の1回だけ
        let firstOpen = !M.earthIntroDone;
        try { if (sessionStorage.getItem('earthIntroDone')) firstOpen = false; sessionStorage.setItem('earthIntroDone', '1'); } catch (e) { /* 覚えられなくても動く */ }
        M.earthIntroDone = true;
        const map3d = window.Map3D.create({ stage, plane, intro: firstOpen, paused: () => !!openPin, onMove: closeCard, layer: mapLayer, onView: () => document.querySelectorAll('#h-views [data-view]').forEach(b => b.classList.remove('is-on')) });
        plane.classList.add('is-3d');
        stage.classList.add('is-3d');
        const views = document.getElementById('h-views');
        views.hidden = false;
        document.getElementById('h-credit').hidden = false;
        views.addEventListener('click', e => {
          const v = e.target.closest('[data-view]'), z = e.target.closest('[data-zoom]');
          closeCard();
          if (v) { map3d.flyTo(v.dataset.view); views.querySelectorAll('[data-view]').forEach(b => b.classList.toggle('is-on', b === v)); }
          if (z) map3d.zoom(Number(z.dataset.zoom));
        });
        views.querySelector('[data-view="all"]').classList.add('is-on');
        // 現場の LINE の会話が、ピンの上にポンと出る（受信箱の「会話ログ」から。読み方は next.js の lineFeed。2026-11-26 白石さん）
        let talkTimer = 0;
        const popTalk = () => {
          if (!stage.isConnected) return;
          talkTimer = setTimeout(popTalk, M.lineFeed?.state === 'ok' ? 9000 : 1500);
          const feed = M.lineFeed;
          if (!feed || document.hidden || openPin || stage.classList.contains('is-space') || stage.querySelector('.h-pin-talk')) return;
          // 見えていないピン（地図の外）の話なら、次の会話にする
          let m = null, el = null;
          for (let k = 0; k < 6 && !el; k++) {
            m = feed.nextFor(pinData);
            if (!m) return;
            el = stage.querySelector(`.h-pin[data-pin="${m.pin}"]`);
            if (el && el.style.visibility === 'hidden') el = null;
          }
          if (!el) return;
          const x = pinData[m.pin];
          const body = m.text.replace(/\s*\n\s*/g, ' ').trim();
          const b = document.createElement('span');
          b.className = 'h-pin-talk';
          b.dataset.href = x.project ? `#/projects/${x.project.code}/history` : siteHref(x.site);
          b.innerHTML = `<small><i></i>LINE<em>${esc(m.time)}　${esc(m.who)}</em></small>${esc(body.length > 54 ? `${body.slice(0, 54)}…` : body)}${m.photos ? `<span class="h-pin-talk-ph">写真 ${m.photos}枚</span>` : ''}`;
          el.append(b);
          // 上の日付・あいさつに隠れるときはピンの下に出す。地図の左右からはみ出すときは内側へ寄せる
          const er = el.getBoundingClientRect(), sr = stage.getBoundingClientRect(), ov = stage.parentElement?.querySelector('.h-over');
          const top = er.bottom - parseFloat(getComputedStyle(b).bottom) - b.offsetHeight;
          if (top < (ov ? ov.getBoundingClientRect().bottom - 24 : sr.top + 8)) b.classList.add('is-below');
          const half = b.offsetWidth / 2, dx = Math.max(sr.left + 8 - (er.left - half), 0) + Math.min(sr.right - 8 - (er.left + half), 0);
          if (dx) { b.style.marginLeft = `${dx}px`; b.style.setProperty('--dx', `${dx}px`); }
          el.classList.add('is-talking');
          setTimeout(() => { b.classList.add('is-out'); setTimeout(() => { b.remove(); el.classList.remove('is-talking'); }, 260); }, 6500);
        };
        M.lineFeed?.start();
        talkTimer = setTimeout(popTalk, firstOpen ? 5000 : 1800);
        const layers = document.getElementById('h-layers');
        const markLayer = () => { layers.querySelectorAll('[data-layer]').forEach(b => { const on = b.dataset.layer === mapLayer; b.classList.toggle('is-on', on); b.setAttribute('aria-pressed', String(on)); }); stage.dataset.layer = mapLayer; };
        layers.hidden = false;
        markLayer();
        layers.addEventListener('click', e => {
          const b = e.target.closest('[data-layer]');
          if (!b || b.dataset.layer === mapLayer) return;
          mapLayer = b.dataset.layer;
          store.set('mapLayer', mapLayer);
          markLayer();
          closeCard();
          stage.classList.add('is-loading');
          map3d.setLayer(mapLayer).then(() => stage.classList.remove('is-loading'));
        });
      } else if (canHover && !calm) {
        let frame = 0;
        stage.addEventListener('mousemove', e => {
          if (frame || openPin) return;
          frame = requestAnimationFrame(() => {
            frame = 0;
            const r = stage.getBoundingClientRect(), mx = (e.clientX - r.left) / r.width - .5, my = (e.clientY - r.top) / r.height - .5;
            plane.style.setProperty('--rx', `${(54 - my * 5).toFixed(2)}deg`);
            plane.style.setProperty('--rz', `${(-16 + mx * 7).toFixed(2)}deg`);
          });
        });
      }
    },

    projects(_, query) {
      const ORDER = M.STATUSES; // ホームと同じ、仕事の流れの順
      const customerName = p => M.customers.find(c => c.key === p.customerKey)?.name || p.customer;
      const allCols = [
        { key: 'code', label: '案件ID', fixed: true, html: p => `<span class="id-text">${esc(p.code)}</span>` },
        { key: 'site', label: '現場名', fixed: true, html: p => `<button type="button" class="link-btn" data-peek="${esc(p.code)}">${esc(p.site || p.code)}</button>` },
        { key: 'customer', label: '顧客' },
        { key: 'status', label: '進捗', html: p => editCell(p, 'status'), sortVal: p => ORDER.indexOf(p.status) },
        { key: 'contract', label: '契約金額', num: true, html: p => editCell(p, 'contract') },
        { key: 'end', label: '工期の終わり', html: p => editCell(p, 'end') },
        { key: 'companyName', label: '会社' },
        { key: 'owner', label: '担当', html: p => editCell(p, 'owner') },
        { key: 'contractType', label: '契約種類', html: p => editCell(p, 'contractType') },
        { key: 'workText', label: '工事内容', sortVal: p => p.workTypes.join(), html: p => esc(p.workTypes.join('、') || '—'), csv: p => p.workTypes.join(' / ') },
        { key: 'start', label: '工期の始まり', html: p => editCell(p, 'start') },
        { key: 'startPlan', label: '施工開始予定', html: p => editCell(p, 'startPlan') },
        { key: 'quote', label: '見積金額', num: true, html: p => editCell(p, 'quote') },
        { key: 'quoteDue', label: '見積納期', html: p => editCell(p, 'quoteDue') },
        { key: 'checkCount', label: '確認', num: true, sortVal: p => confirmCount(p), html: p => confirmCount(p) ? `${confirmCount(p)}件` : '—', csv: p => confirmCount(p) },
      ];
      const GROUPS = { status: ['進捗', p => p.status || '未入力'], customer: ['顧客', customerName], companyName: ['会社', p => p.companyName], owner: ['担当', p => p.owner || '未入力'], contractType: ['契約種類', p => p.contractType || '未入力'] };
      const DEFAULT_COLS = ['customer', 'status', 'contract', 'end', 'companyName'];
      const confirmCount = p => p.checks.filter(c => c.level === '確認').length;
      const loadJson = (k, fb) => { try { return JSON.parse(store.get(k)) ?? fb; } catch { return fb; } };
      // 写真の出し方：all＝仮の絵も出す、real＝実物の写真だけ、none＝出さない（前の true/false も読む）
      const photoMode = v => v === false ? 'none' : (v === 'real' || v === 'none') ? v : 'all';
      const st = { type: 'table', group: 'status', cols: DEFAULT_COLS, q: '', status: '', photos: 'all', ...loadJson('projectsState', {}) };
      st.photos = photoMode(st.photos);
      const showsThumb = p => st.photos === 'all' || (st.photos === 'real' && p.cover);
      st.filters = Array.isArray(st.filters) ? st.filters : [];
      if (st.type !== 'board') st.type = 'table'; // 前の不具合で変な値が残っていても直す
      // リンク（URL）に書いてある表示を優先する。送られたリンクで同じ表示が開く
      let urlFilters = null;
      try { urlFilters = query.f ? JSON.parse(query.f) : null; } catch { urlFilters = null; }
      if (query.view) st.view = query.view;
      else if (['status', 'q', 'type', 'group', 'cols', 'f', 'co', 'sort'].some(k => query[k] != null)) st.view = '';
      if (query.status != null || query.q != null) { st.status = query.status || ''; st.q = query.q || ''; st.filters = []; }
      if (query.type === 'table' || query.type === 'board') st.type = query.type;
      if (query.group && GROUPS[query.group]) st.group = query.group;
      if (query.cols) st.cols = query.cols.split(',').filter(k => allCols.some(c => c.key === k && !c.fixed));
      if (Array.isArray(urlFilters)) st.filters = urlFilters.filter(f => f && allCols.some(c => c.key === f.k));
      if (query.co != null && ['', ...Object.keys(M.COMPANY)].includes(query.co)) { companySel.value = query.co; store.set('company', query.co); }
      // 列ごとの絞り込み
      const FILTER_TYPE = { contract: 'num', quote: 'num', checkCount: 'num', start: 'date', end: 'date', startPlan: 'date', quoteDue: 'date' };
      const fType = k => FILTER_TYPE[k] || 'text';
      const FILTER_OPS = {
        text: [['has', 'を含む'], ['not', 'を含まない'], ['eq', 'と同じ'], ['empty', 'が空'], ['filled', 'が空でない']],
        num: [['gte', '以上'], ['lte', '以下'], ['empty', 'が空'], ['filled', 'が空でない']],
        date: [['gte', '以降'], ['lte', '以前'], ['empty', 'が空'], ['filled', 'が空でない']],
      };
      const fVal = (p, k) => k === 'customer' ? customerName(p) : k === 'workText' ? p.workTypes.join('、') : k === 'checkCount' ? confirmCount(p) : p[k];
      const fPass = (p, f) => {
        const v = fVal(p, f.k), isEmpty = v == null || v === '';
        if (f.op === 'empty') return isEmpty;
        if (f.op === 'filled') return !isEmpty;
        if (f.op === 'gte' || f.op === 'lte') {
          if (isEmpty) return false;
          const w = fType(f.k) === 'num' ? Number(String(f.v).normalize('NFKC').replace(/[¥,円\s]/g, '')) : f.v;
          return f.op === 'gte' ? v >= w : v <= w;
        }
        if (f.op === 'eq') return normKey(v) === normKey(f.v);
        const has = normKey(v).includes(normKey(f.v));
        return f.op === 'not' ? !has : has;
      };
      const normKey = t => String(t ?? '').normalize('NFKC').toLowerCase().trim();
      const fLabel = f => { const c = allCols.find(x => x.key === f.k), o = FILTER_OPS[fType(f.k)].find(x => x[0] === f.op); return `${c?.label || f.k}${f.op === 'empty' || f.op === 'filled' ? '' : `：${fType(f.k) === 'date' ? d(f.v) : f.v}`} ${o?.[1] || ''}`; };
      // 自分で足すタブ。中身（表示の形・絞り込み・並び順・会社）はタブごとに覚える
      let saved = loadJson('projectsViews', []);
      saved.forEach((v, i) => { if (!v.id) v.id = `v${Date.now()}${i}`; });
      if (!saved.some(v => v.id === st.view)) st.view = '';

      page('工事管理', '工事管理台帳の内容です。セルを押すと下書きとして直せます。台帳にはまだ入りません。', `
        ${viewTabs([['table', isNarrow() ? '一覧' : 'テーブル'], ['board', 'ボード']], 'type', st.type)}
        <form class="filters" onsubmit="return false">
          ${searchField(st.q, '案件ID・現場名・顧客名')}
          ${field('status', '進捗', selectControl('status', `<option value="">すべて</option>${M.STATUSES.map(s => `<option ${st.status === s ? 'selected' : ''}>${s}</option>`).join('')}`))}
          <div class="more" id="more"><button type="button" class="more-btn" id="more-btn" aria-expanded="false" aria-controls="more-body">表示設定</button><div class="more-body" id="more-body">
          <div id="group-field">${field('group', 'まとめ方', selectControl('group', Object.entries(GROUPS).map(([k, g]) => `<option value="${k}" ${st.group === k ? 'selected' : ''}>${g[0]}</option>`).join('')))}</div>
          <div id="photo-field">${field('photos', '写真', selectControl('photos', [['all', '仮の絵も出す'], ['real', '実物だけ'], ['none', '出さない']].map(([v, l]) => `<option value="${v}" ${st.photos === v ? 'selected' : ''}>${l}</option>`).join('')))}</div>
          <details class="pop" id="filter-pop"><summary class="dads-button" data-type="outline" data-size="sm">絞り込み</summary><div class="pop-body">
            ${field('f-key', '項目', selectControl('f-key', allCols.map(c => `<option value="${c.key}">${esc(c.label)}</option>`).join('')))}
            ${field('f-op', '条件', selectControl('f-op', ''))}
            <div id="f-val-box">${field('f-val', '値', `<span class="dads-input-text"><input id="f-val" class="dads-input-text__input" type="text" data-size="sm" autocomplete="off" list="f-values"></span><datalist id="f-values"></datalist>`)}</div>
            <p id="f-error" class="dads-form-control-label__error-text" hidden></p>
            ${button('条件を足す', 'id="f-add"', 'solid-fill', 'sm')}</div></details>
          <details class="pop" id="cols-pop"><summary class="dads-button" data-type="outline" data-size="sm">表示する項目</summary><div class="pop-body" id="cols-body"></div></details>
          ${button('リンクをコピー', 'id="copy-link" title="今の表示を開くリンクをコピーします"', 'outline', 'sm')}
          </div></div>
        </form><div id="saved" class="db-tabs" role="group" aria-label="工事のタブ"></div><div id="filter-row" class="filter-row" hidden></div><div id="edit-bar" class="edit-bar" hidden></div><div id="area"></div>`);
      const area = document.getElementById('area');
      if (query.sort) { const [key, dir] = query.sort.split(':'); if (allCols.some(c => c.key === key)) area._sort = { key, dir: dir === 'desc' ? 'desc' : 'asc' }; }
      // 今の表示をURLに残す。画面は読み直さない
      const syncUrl = () => {
        // 自分のタブを開いているときは、変えた内容をそのタブに覚える
        const cur = saved.find(v => v.id === st.view);
        if (cur) {
          Object.assign(cur, { type: st.type, group: st.group, cols: st.cols, status: st.status, q: st.q, photos: st.photos, filters: st.filters, co: companySel.value, sort: area._sort });
          store.set('projectsViews', JSON.stringify(saved));
        }
        const u = new URLSearchParams();
        if (st.view) u.set('view', st.view);
        if (st.type !== 'table') u.set('type', st.type);
        if (st.q) u.set('q', st.q);
        if (st.status) u.set('status', st.status);
        if (st.type === 'board' && st.group !== 'status') u.set('group', st.group);
        if (st.cols.join() !== DEFAULT_COLS.join()) u.set('cols', st.cols.join());
        if (st.filters.length) u.set('f', JSON.stringify(st.filters));
        if (companySel.value) u.set('co', companySel.value);
        if (area._sort?.key && !(area._sort.key === 'status' && area._sort.dir === 'asc')) u.set('sort', `${area._sort.key}:${area._sort.dir || 'asc'}`);
        const qs = u.toString().replace(/\+/g, '%20');
        history.replaceState(null, '', `#/projects${qs ? `?${qs}` : ''}`);
      };
      // 絞り込みの入力欄
      const fKey = document.getElementById('f-key'), fOp = document.getElementById('f-op'), fValEl = document.getElementById('f-val');
      const setFilterForm = () => {
        const k = fKey.value, t = fType(k);
        fOp.innerHTML = FILTER_OPS[t].map(([v, l]) => `<option value="${v}">${esc(l)}</option>`).join('');
        fValEl.type = t === 'date' ? 'date' : 'text';
        fValEl.inputMode = t === 'num' ? 'numeric' : 'text';
        fValEl.value = '';
        const values = t === 'text' ? [...new Set(M.projects.map(p => fVal(p, k)).filter(Boolean))].sort().slice(0, 100) : [];
        document.getElementById('f-values').innerHTML = values.map(v => `<option value="${esc(v)}"></option>`).join('');
        document.getElementById('f-val-box').hidden = false;
        document.getElementById('f-error').hidden = true;
      };
      setFilterForm();
      fKey.addEventListener('change', setFilterForm);
      fOp.addEventListener('change', () => { document.getElementById('f-val-box').hidden = ['empty', 'filled'].includes(fOp.value); });
      const addFilter = () => {
        const f = { k: fKey.value, op: fOp.value, v: fValEl.value.trim() };
        const err = document.getElementById('f-error'), noValue = ['empty', 'filled'].includes(f.op);
        let problem = !noValue && !f.v ? '＊値を入れてください' : '';
        if (!problem && !noValue && fType(f.k) === 'num' && !Number.isFinite(Number(f.v.normalize('NFKC').replace(/[¥,円\s]/g, '')))) problem = '＊数字で入れてください';
        err.textContent = problem;
        err.hidden = !problem;
        if (problem) { fValEl.focus(); return; }
        if (noValue) delete f.v;
        st.filters = [...st.filters, f];
        fValEl.value = '';
        document.getElementById('filter-pop').open = false;
        draw();
        document.querySelector('#filter-pop summary').focus();
      };
      document.getElementById('f-add').addEventListener('click', addFilter);
      fValEl.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); addFilter(); } });
      document.getElementById('filter-row').addEventListener('click', e => {
        const del = e.target.closest('[data-fdel]');
        if (del) { st.filters = st.filters.filter((_, i) => i !== Number(del.dataset.fdel)); draw(); (document.querySelector('[data-fdel]') || document.querySelector('#filter-pop summary')).focus(); }
        if (e.target.closest('[data-fclear]')) { st.filters = []; draw(); document.querySelector('#filter-pop summary').focus(); }
      });
      document.getElementById('copy-link').addEventListener('click', async e => {
        const b = e.currentTarget, label = b.textContent;
        syncUrl();
        try { await navigator.clipboard.writeText(location.href); b.textContent = 'コピーしました'; live.textContent = 'リンクをコピーしました'; }
        catch { b.textContent = 'コピーできません'; live.textContent = 'リンクをコピーできませんでした。アドレス欄からコピーしてください'; }
        setTimeout(() => { if (b.isConnected) b.textContent = label; }, 1800);
      });
      // スマホの「…」。PCでは中身がそのまま横に並ぶ
      const more = document.getElementById('more'), moreBtn = document.getElementById('more-btn');
      const setMore = open => { more.classList.toggle('open', open); moreBtn.setAttribute('aria-expanded', String(open)); };
      moreBtn.addEventListener('click', () => setMore(!more.classList.contains('open')));
      more.addEventListener('keydown', e => { if (e.key === 'Escape' && more.classList.contains('open')) { setMore(false); moreBtn.focus(); } });
      const closeMore = e => {
        if (!document.contains(more)) { document.removeEventListener('pointerdown', closeMore, true); return; }
        if (!more.contains(e.target)) setMore(false);
      };
      document.addEventListener('pointerdown', closeMore, true);

      // ボードで運べるのは、編集できる項目でまとめているときだけ（会社や顧客は運べない）
      const BOARD_FIELD = { status: 'status', owner: 'owner', contractType: 'contractType' };
      const boardValue = (name, key) => { const v = name === '未入力' ? '' : name; return FIELDS[key].options.includes(v) ? v : undefined; };
      // 列の中の並びは、まとめ方と列ごとにこのブラウザへ覚える（台帳には書かない）
      const boardOrder = loadJson('boardOrder', {});
      const placeInOrder = (groupName, code, before) => {
        const shown = [...area.querySelectorAll(`.b-col[data-group="${CSS.escape(groupName)}"] .b-card`)].map(c => c.dataset.peek).filter(c => c !== code);
        const i = before ? shown.indexOf(before) : -1;
        shown.splice(i < 0 ? shown.length : i, 0, code);
        const byGroup = boardOrder[st.group] = boardOrder[st.group] || {};
        // 絞り込みで隠れているカードの順番も消さない
        byGroup[groupName] = [...shown, ...(byGroup[groupName] || []).filter(c => !shown.includes(c))];
        store.set('boardOrder', JSON.stringify(boardOrder));
      };
      // before：このカードの上に入れる（null は列の一番下、undefined は並びを変えない）
      function moveCard(code, groupName, before) {
        const key = BOARD_FIELD[st.group], p = M.byCode[code];
        const cross = (GROUPS[st.group] || GROUPS.status)[1](p) !== groupName;
        let v;
        if (cross) {
          v = key ? boardValue(groupName, key) : undefined;
          if (v === undefined) { live.textContent = 'この列へは運べません'; return false; }
          commitEdit(p, key, v);
          saveEdits();
          pasteNote = '';
        }
        if (before !== undefined) placeInOrder(groupName, code, before);
        draw();
        area.querySelector(`.b-card[data-peek="${CSS.escape(code)}"]`)?.focus();
        live.textContent = cross ? `${p.site}の${FIELDS[key].label}を「${v || 'なし'}」にしました。台帳にはまだ反映されていません` : `${p.site}の順番を変えました`;
        return true;
      }

      const STATUS_TONE = { 見積中: '#9db7f9', 見積完了: '#7096f8', 契約確定: '#4979f5', 準備中: '#264af4', 工事中: '#0017c1', 工事完了: '#71c598' };
      const OWNER_MARK = { 社長: ['社', 'is-pres'], 専務: ['専', 'is-vp'] };
      function board(rows) {
        const [, getGroup] = GROUPS[st.group] || GROUPS.status;
        const map = new Map();
        if (st.group === 'status') ORDER.forEach(s => map.set(s, []));
        rows.forEach(p => { const g = getGroup(p); if (!map.has(g)) map.set(g, []); map.get(g).push(p); });
        const cols = [...map.entries()].filter(([, list]) => st.group === 'status' ? (!st.status || list.length) : list.length);
        if (st.group !== 'status') cols.sort((a, b) => b[1].length - a[1].length);
        cols.forEach(([name, list]) => {
          const ord = boardOrder[st.group]?.[name];
          if (!ord) return;
          const at = p => { const i = ord.indexOf(p.code); return i < 0 ? ord.length : i; };
          list.sort((a, b) => at(a) - at(b));
        });
        if (!rows.length) { area.innerHTML = '<p class="empty">該当するものはありません</p>'; return; }
        area.innerHTML = `<div class="table-bar"><span>${rows.length.toLocaleString()}件</span></div>
        <div class="board movable" tabindex="0" role="region" aria-label="工事のボード">${cols.map(([name, list]) => `
          <section class="b-col${st.group === 'status' && STATUS_TONE[name] ? ' has-tone' : ''}" ${st.group === 'status' && STATUS_TONE[name] ? `style="--st:${STATUS_TONE[name]}"` : ''} data-group="${esc(name)}" aria-label="${esc(name)} ${list.length}件">
            <header class="b-head"><h2>${esc(name)}</h2><span>${list.length}件</span><small>${list.some(p => p.contract) ? esc(yen(list.reduce((t, p) => t + (p.contract || 0), 0))) : '金額なし'}</small></header>
            <ul>${list.map(p => `<li><button type="button" class="b-card${showsThumb(p) ? ' has-thumb' : ''}" data-peek="${esc(p.code)}">
              <span class="b-text"><strong>${esc(p.site || p.code)}</strong>
              <span class="muted b-idline">${esc(p.code)}${OWNER_MARK[p.owner] ? `<i class="owner-mark ${OWNER_MARK[p.owner][1]}" title="担当 ${esc(p.owner)}" aria-label="担当 ${esc(p.owner)}">${OWNER_MARK[p.owner][0]}</i>` : ''}</span>
              ${st.group === 'customer' ? '' : `<span>${esc(p.customer)}</span>`}
              ${st.group !== 'status' ? statusTag(p.status) : ''}
              ${confirmCount(p) ? `<span>${levelTag('確認')} ${confirmCount(p)}件</span>` : ''}
              ${edits[p.code] ? '<span class="b-draft">下書き</span>' : ''}</span>
              ${showsThumb(p) ? coverImg(p) : ''}
              ${p.contract != null || p.end ? `<span class="b-row"><span>${esc(yen(p.contract))}</span><span>${p.end ? `〜${esc(d(p.end))}` : ''}</span></span>` : ''}
            </button></li>`).join('')}</ul>
          </section>`).join('')}</div>`;
      }

      let peekFrom = null, peekCode = null;
      function openPeek(code, from) {
        // 半分の画面は出さず、工事の管理部屋へそのまま移る
        location.hash = `#/projects/${code}`;
        if (location.hash) return;
        const p = M.byCode[code];
        if (!p) return;
        peekFrom = from;
        const dlg = document.getElementById('peek');
        const row = (k, v) => `<dt>${esc(k)}</dt><dd>${v || '<span class="muted">未入力</span>'}</dd>`;
        const er = key => row(FIELDS[key].label, editCell(p, key));
        const own = p.reports.filter(r => !r.isTest);
        dlg.querySelector('.peek-body').innerHTML = `
          <a class="peek-full" href="#/projects/${esc(p.code)}" title="この工事の管理部屋を全画面で開く"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 9V4h5"/><path d="M20 9V4h-5"/><path d="M4 15v5h5"/><path d="M20 15v5h-5"/></svg>全画面で開く</a>
          <h2 id="peek-title" tabindex="-1">${esc(p.site || p.code)}</h2>
          <p class="muted">${esc(p.code)} ／ ${esc(p.customer)}</p>
          <dl class="info one">
            ${er('status')}${row('案件名', esc(p.name))}${er('contract')}${er('quote')}${er('start')}${er('end')}${er('startPlan')}${er('contractType')}
            ${row('現場住所', p.address ? esc(p.address) : (p.mapUrl ? `<a class="dads-link" href="${esc(p.mapUrl)}" target="_blank" rel="noopener">地図を開く（新しいタブ）</a>` : ''))}
            ${er('owner')}${row('工事内容', esc(p.workTypes.join('、')))}
            ${row('出面', `${own.length}件（試作は一部だけ）`)}${row('加工', `${p.kako.length}件（試作は一部だけ）`)}
          </dl>
          ${p.checks.filter(c => c.level === '確認').length ? `<h3>確認が必要</h3><ul class="plain">${p.checks.filter(c => c.level === '確認').map(c => `<li>${esc(c.message)}</li>`).join('')}</ul>` : ''}
          <p class="peek-actions"><a class="dads-button" data-type="solid-fill" data-size="md" href="#/projects/${esc(p.code)}">管理部屋を開く</a>${p.folderId ? `<a class="dads-button" data-type="outline" data-size="md" href="https://drive.google.com/drive/folders/${encodeURIComponent(p.folderId)}" target="_blank" rel="noopener">案件フォルダ（新しいタブ）</a>` : ''}</p>`;
        peekCode = code;
        if (!dlg.open) { dlg.showModal(); document.getElementById('peek-title').focus(); }
      }

      function drawSaved() {
        const box = document.getElementById('saved');
        const count = co => M.projects.filter(p => !co || p.company === co).length;
        const tab = (attrs, label, cur, n) => `<button type="button" class="db-tab" ${attrs} ${cur ? 'aria-current="true"' : ''}>${esc(label)}${n != null ? `<small>${n}</small>` : ''}</button>`;
        box.innerHTML = [['', '全部'], ...Object.entries(M.COMPANY)].map(([co, l]) => tab(`data-co="${co}"`, l, !st.view && companySel.value === co, count(co))).join('')
          + (saved.length ? '<span class="db-sep" aria-hidden="true"></span>' : '')
          + saved.map(v => tab(`data-view="${esc(v.id)}" title="${v.id === st.view ? 'もう一度押すと、名前を変える・消すなどができます' : ''}"`, v.name, st.view === v.id)).join('')
          + `<button type="button" class="db-tab db-add" data-addtab title="今の表示を新しいタブにします">＋ タブ</button>`
          + (lastDeleted ? `<span class="db-undo">「${esc(lastDeleted.name)}」を消しました ${button('元に戻す', 'data-undo', 'text', 'xs')}</span>` : '');
      }
      let lastDeleted = null;
      // タブの名前を、その場で入れる
      function askTabName(anchor, initial, done) {
        const input = document.createElement('input');
        input.className = 'db-name';
        input.value = initial;
        input.maxLength = 20;
        input.setAttribute('aria-label', 'タブの名前（20文字まで）');
        input.placeholder = 'タブの名前';
        anchor.replaceWith(input);
        input.focus();
        input.select();
        let closed = false;
        const close = save => {
          if (closed) return;
          closed = true;
          const name = input.value.trim();
          done(save && name ? name : null);
        };
        input.addEventListener('keydown', e => {
          if (e.isComposing) return;
          if (e.key === 'Enter') { e.preventDefault(); close(true); }
          if (e.key === 'Escape') { e.preventDefault(); close(false); }
        });
        input.addEventListener('blur', () => close(true));
      }
      const saveTabs = () => store.set('projectsViews', JSON.stringify(saved));
      function openTab(v) {
        st.view = v.id;
        Object.assign(st, { type: v.type || 'table', group: v.group || 'status', cols: v.cols || DEFAULT_COLS, status: v.status || '', q: v.q || '', photos: photoMode(v.photos), filters: v.filters || [] });
        if (v.co != null) { companySel.value = v.co; store.set('company', v.co); }
        area._sort = v.sort || undefined;
        document.getElementById('q').value = st.q;
        document.getElementById('status').value = st.status;
        document.getElementById('group').value = st.group;
        document.getElementById('photos').value = st.photos;
        drawCols();
        draw();
        drawSaved();
      }

      let pasteNote = '';
      const draw = () => {
        st.q = document.getElementById('q').value;
        st.status = document.getElementById('status').value;
        st.group = document.getElementById('group').value;
        st.photos = document.getElementById('photos').value;
        store.set('projectsState', JSON.stringify({ ...st, q: '' }));
        markTabs('type', st.type);
        document.getElementById('group-field').hidden = st.type !== 'board';
        document.getElementById('photo-field').hidden = st.type !== 'board';
        document.getElementById('cols-pop').hidden = st.type !== 'table';
        const rows = M.projects.filter(p => inCompany(p.company) && (!st.status || p.status === st.status) && hit(st.q, p.code, p.site, p.name, p.customer) && st.filters.every(f => fPass(p, f)));
        const fRow = document.getElementById('filter-row');
        fRow.hidden = !st.filters.length;
        fRow.innerHTML = st.filters.map((f, i) => `<span class="f-chip">${esc(fLabel(f))}<button type="button" data-fdel="${i}" aria-label="条件「${esc(fLabel(f))}」をはずす" title="はずす">×</button></span>`).join('') + (st.filters.length > 1 ? button('全部はずす', 'data-fclear', 'text', 'xs') : '');
        const bar = document.getElementById('edit-bar'), n = editCount();
        const lastEdit = editLog[editLog.length - 1];
        bar.hidden = n === 0; // 下書きがないときは表に場所を譲る
        bar.classList.toggle('draft', n > 0);
        bar.innerHTML = n
          ? `<span>直した ${n}件（台帳にはまだ入っていません）${pasteNote ? esc(pasteNote) : lastEdit ? `直前：${esc(lastEdit.label)}を変更` : ''}</span><span class="edit-actions">${lastEdit ? button('元に戻す', 'id="edit-undo"', 'text', 'xs') : ''}${button('すべて戻す', 'id="edit-reset"', 'text', 'xs')}</span>`
          : '<span>台帳のままです（試作に入れた写し）</span>';
        if (st.type === 'board') board(rows);
        else dataTable(area, {
          rows, csvName: '工事一覧', sort: { key: 'status', dir: 'asc' },
          sortColumns: allCols,
          afterDraw: syncUrl,
          onFilter: k => {
            fKey.value = k;
            setFilterForm();
            const pop = document.getElementById('filter-pop');
            pop.open = true;
            fValEl.focus();
          },
          cardSorts: [{ label: '進捗の順', key: 'status', dir: 'asc' }, { label: '工期の終わりが近い順', key: 'end', dir: 'asc' }, { label: '契約金額の大きい順', key: 'contract', dir: 'desc' }, { label: '現場名の順', key: 'site', dir: 'asc' }],
          card: p => `<button type="button" class="m-card" data-peek="${esc(p.code)}">
            <span class="m-top"><strong>${esc(p.site || p.code)}</strong>${statusTag(p.status)}</span>
            <span class="muted">${esc(p.code)} ／ ${esc(customerName(p))}</span>
            ${p.contract != null || p.end ? `<span class="m-row"><span>${esc(yen(p.contract))}</span><span>${p.end ? `〜${esc(d(p.end))}` : ''}</span></span>` : ''}
            ${confirmCount(p) || edits[p.code] ? `<span class="m-flags">${confirmCount(p) ? `${levelTag('確認')} ${confirmCount(p)}件` : ''}${edits[p.code] ? '<span class="m-draft">下書きあり</span>' : ''}</span>` : ''}
          </button>`,
          total: st.cols.includes('contract') ? { contract: { html: `${esc(yen(rows.reduce((t, p) => t + (p.contract || 0), 0)))}${rows.some(p => p.contract == null) ? `<small class="total-note">未入力 ${rows.filter(p => p.contract == null).length}件を除く</small>` : ''}` } } : undefined,
          columns: [...allCols.filter(c => c.fixed), ...st.cols.map(k => allCols.find(c => c.key === k)).filter(Boolean)],
          onHide: k => {
            st.cols = st.cols.filter(x => x !== k);
            if (area._sort?.key === k) area._sort = undefined;
            drawCols();
            draw();
            live.textContent = '項目を隠しました。「表示する項目」から戻せます';
          },
          reorder: (from, to) => {
            const list = st.cols.filter(k => k !== from);
            list.splice(list.indexOf(to) + (st.cols.indexOf(from) < st.cols.indexOf(to) ? 1 : 0), 0, from);
            st.cols = list;
            drawCols();
            draw();
            live.textContent = '列の順番を変えました';
          },
        });
        syncUrl();
        live.textContent = `${rows.length}件`;
      };
      main.insertAdjacentHTML('beforeend', `<dialog id="peek" class="dads-drawer peek" data-placement="right" aria-labelledby="peek-title"><div class="dads-drawer__header"><button type="button" class="dads-hamburger-menu-button" id="peek-close"><svg class="dads-hamburger-menu-button__icon" width="24" height="24" viewBox="0 0 120 120" aria-hidden="true"><path d="M32 95L25 88L53 60L25 32L32 25L60 53L88 25L95 32L67 60L95 88L88 95L60 67L32 95Z" fill="currentcolor"/></svg>閉じる</button></div><div class="dads-drawer__body"><div class="peek-body"></div></div></dialog>`);
      const dlg = document.getElementById('peek');
      document.getElementById('peek-close').addEventListener('click', () => dlg.close());
      dlg.addEventListener('click', e => { if (e.target === dlg) dlg.close(); });
      dlg.addEventListener('close', () => peekFrom?.isConnected && peekFrom.focus());
      const refocus = focusAfterEdit;
      // ボードのカードを押したまま運ぶ。マウスは少し動かすと、タッチは長押しで持ち上がる
      let justDragged = false;
      { // 「表示する項目」の並べ替えにも drag があるので、ここだけの範囲にする
      let drag = null;
      const dragEnd = dropped => {
        if (!drag) return;
        const { card, ghost, over, code, timer, raf, target, before } = drag;
        clearTimeout(timer);
        cancelAnimationFrame(raf);
        ghost?.remove();
        card.classList.remove('b-lifted');
        over?.classList.remove('b-over');
        clearIns();
        document.body.classList.remove('b-dragging');
        const lifted = !!ghost;
        drag = null;
        document.removeEventListener('pointermove', dragMove);
        document.removeEventListener('pointerup', dragUp);
        document.removeEventListener('pointercancel', dragCancel);
        document.removeEventListener('keydown', dragKey, true);
        if (lifted) { justDragged = true; setTimeout(() => { justDragged = false; }, 60); }
        if (lifted && dropped && target) moveCard(code, target.dataset.group, before ?? null);
      };
      const clearIns = () => area.querySelectorAll('.b-ins, .b-ins-end').forEach(li => li.classList.remove('b-ins', 'b-ins-end'));
      const dragLift = () => {
        if (!drag || drag.ghost) return;
        const r = drag.card.getBoundingClientRect();
        const g = drag.card.cloneNode(true);
        g.classList.add('b-ghost');
        g.removeAttribute('data-peek');
        g.setAttribute('aria-hidden', 'true');
        g.tabIndex = -1;
        g.style.width = `${r.width}px`;
        document.body.append(g);
        drag.ghost = g;
        drag.dx = drag.x - r.left;
        drag.dy = drag.y - r.top;
        drag.card.classList.add('b-lifted');
        document.body.classList.add('b-dragging');
        getSelection()?.removeAllRanges();
        navigator.vibrate?.(15);
        dragPlace();
        // 端に近づいたらボードと画面を動かす
        const tick = () => {
          if (!drag) return;
          const box = area.querySelector('.board'), b = box?.getBoundingClientRect(), edge = 56;
          if (b) {
            if (drag.x > b.right - edge) box.scrollLeft += 12;
            else if (drag.x < b.left + edge) box.scrollLeft -= 12;
          }
          if (drag.y > innerHeight - edge) scrollBy(0, 12);
          else if (drag.y < edge) scrollBy(0, -12);
          dragPlace();
          drag.raf = requestAnimationFrame(tick);
        };
        drag.raf = requestAnimationFrame(tick);
      };
      const dragPlace = () => {
        if (!drag?.ghost) return;
        drag.ghost.style.transform = `translate(${drag.x - drag.dx}px, ${drag.y - drag.dy}px)`;
        const col = document.elementFromPoint(drag.x, drag.y)?.closest?.('.b-col') || null;
        const same = col && col.dataset.group === drag.from;
        const key = BOARD_FIELD[st.group];
        const allowed = col && (same || (key && boardValue(col.dataset.group, key) !== undefined));
        const other = allowed && !same ? col : null; // 別の列だけ面の色を変える
        if (other !== drag.over) {
          drag.over?.classList.remove('b-over');
          other?.classList.add('b-over');
          drag.over = other;
        }
        // 入る位置を線で見せる
        clearIns();
        drag.target = allowed ? col : null;
        drag.before = null;
        if (allowed) {
          const items = [...col.querySelectorAll('li')].filter(li => !li.querySelector('.b-lifted'));
          const next = items.find(li => { const r = li.getBoundingClientRect(); return drag.y < r.top + r.height / 2; });
          if (next) { next.classList.add('b-ins'); drag.before = next.querySelector('.b-card').dataset.peek; }
          else items[items.length - 1]?.classList.add('b-ins-end');
        }
      };
      const dragMove = e => {
        if (!drag || e.pointerId !== drag.id) return;
        const far = Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy) > 6;
        drag.x = e.clientX;
        drag.y = e.clientY;
        if (!drag.ghost) {
          if (!far) return;
          if (drag.touch) { dragEnd(false); return; } // 長押しの前に指が動いたらスクロール
          dragLift();
        }
        dragPlace();
      };
      const dragUp = e => { if (drag && e.pointerId === drag.id) dragEnd(true); };
      const dragCancel = e => { if (drag && e.pointerId === drag.id) dragEnd(false); };
      const dragKey = e => { if (e.key === 'Escape' && drag?.ghost) { e.preventDefault(); e.stopPropagation(); dragEnd(false); live.textContent = '運ぶのをやめました'; } };
      area.addEventListener('pointerdown', e => {
        const card = e.target.closest('.b-card');
        if (!card || e.button !== 0 || drag) return;
        const touch = e.pointerType !== 'mouse';
        drag = { card, code: card.dataset.peek, from: card.closest('.b-col').dataset.group, id: e.pointerId, touch, sx: e.clientX, sy: e.clientY, x: e.clientX, y: e.clientY };
        if (touch) drag.timer = setTimeout(dragLift, 280);
        document.addEventListener('pointermove', dragMove);
        document.addEventListener('pointerup', dragUp);
        document.addEventListener('pointercancel', dragCancel);
        document.addEventListener('keydown', dragKey, true);
      });
      // 持ち上げたあとはスクロールさせない。長押しのメニューや、絵の標準のドラッグも止める
      area.addEventListener('touchmove', e => { if (drag?.ghost) e.preventDefault(); }, { passive: false });
      area.addEventListener('contextmenu', e => { if (drag && e.target.closest('.b-card')) e.preventDefault(); });
      area.addEventListener('dragstart', e => { if (e.target.closest?.('.board')) e.preventDefault(); });
      }
      // キーボードでも運べる：Shift＋左右の矢印、Ctrl＋Z で戻す
      area.addEventListener('keydown', e => {
        const card = e.target.closest?.('.b-card');
        if (!card) return;
        const code = card.dataset.peek;
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
          e.preventDefault();
          const last = undoLast();
          draw();
          area.querySelector(`.b-card[data-peek="${CSS.escape(code)}"]`)?.focus();
          live.textContent = last ? `${last.label}を元に戻しました` : '';
          return;
        }
        if (e.shiftKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
          e.preventDefault();
          const cards = [...card.closest('.b-col').querySelectorAll('.b-card')], i = cards.indexOf(card);
          const j = e.key === 'ArrowUp' ? i - 1 : i + 2; // 下へは「2つ下の上」に入れる
          if (e.key === 'ArrowUp' ? i > 0 : i < cards.length - 1) moveCard(code, card.closest('.b-col').dataset.group, cards[j]?.dataset.peek ?? null);
          return;
        }
        if (!e.shiftKey || !BOARD_FIELD[st.group] || (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight')) return;
        e.preventDefault();
        const cols = [...area.querySelectorAll('.b-col')].filter(c => boardValue(c.dataset.group, BOARD_FIELD[st.group]) !== undefined);
        const next = cols[cols.indexOf(card.closest('.b-col')) + (e.key === 'ArrowLeft' ? -1 : 1)];
        if (next) moveCard(code, next.dataset.group);
      });
      area.addEventListener('click', e => {
        if (justDragged) { justDragged = false; return; } // 運んだあとに詳細を開かない
        const ed = e.target.closest('[data-edit]');
        if (ed) { startEdit(ed, (key, code) => { pasteNote = ''; draw(); refocus(area, key, code); }); return; }
        const b = e.target.closest('[data-peek]');
        if (b) openPeek(b.dataset.peek, b);
      });
      // スプレッドシートのような操作：矢印で移動、打ち始めると編集、Delete で空に、Ctrl+Z で戻す
      area.addEventListener('keydown', e => {
        const cell = e.target.closest?.('[data-edit]');
        if (!cell || e.isComposing || !cell.closest('tbody')) return;
        const go = target => { if (target) { e.preventDefault(); target.focus(); } };
        if (e.key === 'ArrowUp') return go(cellInRow(cell, -1) || cell);
        if (e.key === 'ArrowDown') return go(cellInRow(cell, 1) || cell);
        if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
          const list = [...cell.closest('tr').querySelectorAll('[data-edit]')];
          return go(list[list.indexOf(cell) + (e.key === 'ArrowLeft' ? -1 : 1)] || cell);
        }
        const { edit: key, code } = cell.dataset, p = M.byCode[code];
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
          e.preventDefault();
          const last = undoLast();
          pasteNote = '';
          draw();
          area.querySelector(`[data-edit="${key}"][data-code="${CSS.escape(code)}"]`)?.focus();
          live.textContent = last ? `${last.label}を元に戻しました` : '';
          return;
        }
        if ((e.key === 'Delete' || e.key === 'Backspace') && key !== 'status') {
          e.preventDefault();
          const empty = FIELDS[key].type === 'select' ? '' : null;
          if (FIELDS[key].type === 'select' && !FIELDS[key].options.includes('')) return;
          if (commitEdit(p, key, empty)) { saveEdits(); pasteNote = ''; draw(); refocus(area, key, code); live.textContent = `${FIELDS[key].label}を空にしました。台帳にはまだ反映されていません`; }
          return;
        }
        if (e.key.length === 1 && e.key !== ' ' && !e.ctrlKey && !e.metaKey && !e.altKey && FIELDS[key].type === 'money') {
          e.preventDefault();
          startEdit(cell, (k, c) => { pasteNote = ''; draw(); refocus(area, k, c); }, e.key);
        }
      });
      area.addEventListener('copy', e => {
        const cell = e.target.closest?.('[data-edit]');
        if (!cell || String(getSelection())) return;
        e.preventDefault();
        e.clipboardData.setData('text/plain', String(M.byCode[cell.dataset.code][cell.dataset.edit] ?? ''));
        live.textContent = 'セルの値をコピーしました';
      });
      // 押したセルを左上にして、スプレッドシートからまとめて貼り付ける。入るのは下書きだけ
      area.addEventListener('paste', e => {
        const cell = e.target.closest?.('[data-edit]');
        if (!cell || !cell.closest('tbody')) return;
        e.preventDefault();
        const grid = e.clipboardData.getData('text/plain').replace(/\r?\n$/, '').split(/\r?\n/).map(l => l.split('\t'));
        const trs = [...cell.closest('tbody').querySelectorAll('tr')].filter(t => t.querySelector('[data-edit]'));
        const rowStart = trs.indexOf(cell.closest('tr'));
        const colStart = [...cell.closest('tr').querySelectorAll('[data-edit]')].indexOf(cell);
        const batch = `paste-${Date.now()}`;
        let done = 0, bad = 0, over = 0;
        grid.forEach((line, r) => line.forEach((raw, c) => {
          const b = trs[rowStart + r]?.querySelectorAll('[data-edit]')[colStart + c];
          if (!b) { over++; return; }
          const v = parseCell(b.dataset.edit, raw);
          if (v === undefined) { bad++; return; }
          if (commitEdit(M.byCode[b.dataset.code], b.dataset.edit, v, batch)) done++;
        }));
        if (done) saveEdits();
        pasteNote = `貼り付け：${done}セル入れました${bad ? `、${bad}セルは形が合わず飛ばしました` : ''}${over ? `、${over}セルは編集できる場所がなく飛ばしました` : ''}。`;
        const { edit: key, code } = cell.dataset;
        draw();
        area.querySelector(`[data-edit="${key}"][data-code="${CSS.escape(code)}"]`)?.focus();
        if (!done) { const bar = document.getElementById('edit-bar'); bar.hidden = false; bar.classList.add('draft'); if (!editCount()) bar.innerHTML = `<span>${esc(pasteNote)}</span>`; }
        live.textContent = pasteNote;
      });
      dlg.querySelector('.peek-body').addEventListener('click', e => {
        const ed = e.target.closest('[data-edit]');
        if (ed) startEdit(ed, (key, code) => { nextRow = 0; pasteNote = ''; openPeek(code, peekFrom); draw(); refocus(dlg, key, code); });
      });
      document.getElementById('edit-bar').addEventListener('click', e => {
        if (e.target.closest('#edit-undo')) {
          const last = undoLast();
          draw();
          live.textContent = last ? `${last.label}を元に戻しました` : '';
          (document.getElementById('edit-undo') || document.getElementById('q')).focus();
          return;
        }
        if (!e.target.closest('#edit-reset')) return;
        resetEdits();
        draw();
        live.textContent = '変更を取り消しました';
        document.getElementById('q').focus();
      });
      // 部品のボタンにも data-type があるので、切り替えのタブだけに付ける
      document.querySelectorAll('.view-tabs [data-type]').forEach(b => b.addEventListener('click', () => { st.type = b.dataset.type; draw(); }));
      const colsBody = document.getElementById('cols-body');
      function drawCols() {
        const others = allCols.filter(c => !c.fixed && !st.cols.includes(c.key)).map(c => c.key);
        colsBody.innerHTML = `<p class="muted small">⠿ をドラッグして順番を変えられます</p>` + [...st.cols, ...others].map(k => {
          const c = allCols.find(x => x.key === k), on = st.cols.includes(k);
          return `<div class="col-row" ${on ? `data-row="${k}"` : ''}>${on ? `<button type="button" class="handle" data-handle="${k}" title="ドラッグで移動" aria-label="${esc(c.label)}の順番を変える。上下の矢印キーでも動かせます">⠿</button>` : '<span class="handle-space"></span>'}${checkbox('', c.label, on, `data-col="${k}"`)}</div>`;
        }).join('');
      }
      const moveCol = (k, index) => {
        const list = st.cols.filter(x => x !== k);
        list.splice(index, 0, k);
        if (list.join() === st.cols.join()) return false;
        st.cols = list;
        drawCols();
        draw();
        live.textContent = '列の順番を変えました';
        return true;
      };
      let drag = null;
      const clearMarks = () => colsBody.querySelectorAll('.ins-before,.ins-after,.dragging').forEach(x => x.classList.remove('ins-before', 'ins-after', 'dragging'));
      colsBody.addEventListener('pointerdown', e => {
        const h = e.target.closest('[data-handle]');
        if (!h || e.button > 0) return;
        e.preventDefault();
        h.focus();
        try { h.setPointerCapture(e.pointerId); } catch { /* 取れなくても動く */ }
        drag = { key: h.dataset.handle, index: null };
        h.closest('.col-row').classList.add('dragging');
      });
      colsBody.addEventListener('pointermove', e => {
        if (!drag) return;
        const box = colsBody.getBoundingClientRect();
        if (e.clientY < box.top + 28) colsBody.scrollTop -= 8;
        if (e.clientY > box.bottom - 28) colsBody.scrollTop += 8;
        const rows = [...colsBody.querySelectorAll('[data-row]')];
        let at = rows.findIndex(r => { const b = r.getBoundingClientRect(); return e.clientY < b.top + b.height / 2; });
        if (at < 0) at = rows.length;
        drag.index = at;
        rows.forEach(r => r.classList.remove('ins-before', 'ins-after'));
        if (at < rows.length) rows[at].classList.add('ins-before'); else rows[rows.length - 1].classList.add('ins-after');
      });
      const endDrag = apply => {
        if (!drag) return;
        const { key, index } = drag;
        drag = null;
        clearMarks();
        if (apply && index != null) {
          const from = st.cols.indexOf(key);
          moveCol(key, index > from ? index - 1 : index);
          colsBody.querySelector(`[data-handle="${key}"]`)?.focus();
        }
      };
      colsBody.addEventListener('pointerup', () => endDrag(true));
      colsBody.addEventListener('pointercancel', () => endDrag(false));
      colsBody.addEventListener('keydown', e => {
        const h = e.target.closest('[data-handle]');
        if (!h || !['ArrowUp', 'ArrowDown'].includes(e.key)) return;
        e.preventDefault();
        const k = h.dataset.handle, i = st.cols.indexOf(k) + (e.key === 'ArrowUp' ? -1 : 1);
        if (i < 0 || i >= st.cols.length) return;
        moveCol(k, i);
        colsBody.querySelector(`[data-handle="${k}"]`)?.focus();
      });
      colsBody.addEventListener('change', e => {
        const k = e.target.dataset.col;
        if (!k) return;
        st.cols = e.target.checked ? [...st.cols, k] : st.cols.filter(x => x !== k);
        if (area._sort?.key === k && !e.target.checked) area._sort = undefined;
        drawCols();
        colsBody.querySelector(`[data-col="${k}"]`)?.focus();
        draw();
      });
      drawCols();
      document.getElementById('saved').addEventListener('click', e => {
        const co = e.target.closest('[data-co]'), use = e.target.closest('[data-view]'), add = e.target.closest('[data-addtab]'), undo = e.target.closest('[data-undo]');
        if (co) {
          // 会社のタブ。自分のタブから戻るときは、絞り込みのない状態にする
          if (st.view) {
            st.view = '';
            st.filters = [];
            st.status = '';
            st.q = '';
            document.getElementById('q').value = '';
            document.getElementById('status').value = '';
            area._sort = undefined;
          }
          companySel.value = co.dataset.co;
          store.set('company', co.dataset.co);
          draw();
          drawSaved();
          document.querySelector(`[data-co="${co.dataset.co}"]`)?.focus();
          // メニューの「確認」の件数も会社に合わせる
          drawNavCount();
        } else if (add) {
          askTabName(add, '', name => {
            if (name) {
              const v = { id: `v${Date.now()}`, name, type: st.type, group: st.group, cols: st.cols, status: st.status, q: st.q, photos: st.photos, filters: st.filters, co: companySel.value, sort: area._sort };
              saved = [...saved, v];
              saveTabs();
              st.view = v.id;
              draw();
              live.textContent = `タブ「${name}」を作りました`;
            }
            drawSaved();
            document.querySelector(name ? `[data-view="${st.view}"]` : '[data-addtab]')?.focus();
          });
        } else if (undo) {
          saved = [...saved, lastDeleted];
          lastDeleted = null;
          saveTabs();
          drawSaved();
          document.querySelector('[data-view]')?.focus();
        } else if (use) {
          const v = saved.find(x => x.id === use.dataset.view), i = saved.indexOf(v);
          if (st.view !== v.id) { openTab(v); document.querySelector(`[data-view="${v.id}"]`)?.focus(); return; }
          const swap = j => { const list = [...saved]; [list[i], list[j]] = [list[j], list[i]]; saved = list; saveTabs(); drawSaved(); document.querySelector(`[data-view="${v.id}"]`)?.focus(); };
          const items = [['名前を変える', () => {
            const el = document.querySelector(`[data-view="${v.id}"]`);
            askTabName(el, v.name, name => { if (name) { v.name = name; saveTabs(); } drawSaved(); document.querySelector(`[data-view="${v.id}"]`)?.focus(); });
          }]];
          if (i > 0) items.push(['左へ移す', () => swap(i - 1)]);
          if (i < saved.length - 1) items.push(['右へ移す', () => swap(i + 1)]);
          items.push(['このタブを消す', () => {
            lastDeleted = v;
            saved = saved.filter(x => x !== v);
            saveTabs();
            st.view = '';
            draw();
            drawSaved();
            document.querySelector('[data-undo]')?.focus();
          }]);
          openColMenu(use, items);
        }
      });
      document.getElementById('q').addEventListener('input', draw);
      document.getElementById('status').addEventListener('change', draw);
      document.getElementById('group').addEventListener('change', draw);
      document.getElementById('photos').addEventListener('change', draw);
      drawSaved();
      draw();
    },

    project([code, tabName = 'room']) {
      const tab = tabName === 'summary' || tabName === 'billing' ? 'invoice' : tabName;
      const p = M.byCode[code];
      if (!p) return page('工事が見つかりません', `案件ID ${esc(code)} は台帳にありません。<a href="#/projects">工事の一覧へ</a>`, '');
      // タブは6つにまとめた（2026-11-26 白石さん）。履歴・工事情報・材料・ファイル・確認のページは残していて、概要や名札から開ける
      const tabs = [['room', '概要'], ['demen', `人と出面（${p.reports.filter(r => !r.isTest).length}）`], ['kako', `加工（${p.kako.length}）`], ['invoice', 'お金'], ['docs', '書類'], ['photos', `写真・ファイル（${((window.SITE_PHOTOS || {})[code] || []).length}）`]];
      const steps = M.STATUSES.filter(s => s !== '失注');
      const cur = steps.indexOf(p.status);
      const own = p.reports.filter(r => !r.isTest);
      const metric = (label, value, cls = '') => `<div class="${cls}"><dt>${esc(label)}</dt><dd>${esc(value)}</dd></div>`;
      const draftCount = Object.keys(edits[code] || {}).length;
      page(p.site || p.code, `${esc(p.code)} ／ ${esc(p.customer)}`, `
        ${p.status === '失注' ? `<p class="p-lost">${statusTag('失注')} この工事は失注です。</p>` : `<ol class="progress">${steps.map((s, i) => `<li class="${i < cur ? 'done' : i === cur ? 'now' : ''}" ${i === cur ? 'aria-current="step"' : ''}>${s}</li>`).join('')}</ol>`}
        <dl class="metrics" ${tab === 'room' || tab === 'history' || tab === 'invoice' || tab === 'docs' ? 'hidden' : ''}>
          ${metric('契約金額', yen(p.contract))}
          ${metric('追加金額', Object.keys(p.info).length ? yen(p.additional) : '未取込', Object.keys(p.info).length ? '' : 'off')}
          ${metric('請求累計', p.bills.length ? yen(p.billed) : '未取込', p.bills.length ? '' : 'off')}
          ${metric('残請求', p.bills.length ? yen(p.remaining) : '未取込', p.bills.length ? (p.remaining < 0 ? 'alert' : '') : 'off')}
          ${metric('人工', `自社 ${num(own.reduce((t, r) => t + r.own, 0))}／協力 ${num(own.reduce((t, r) => t + r.partner, 0))}`)}
        </dl>
        ${draftCount ? `<p class="p-draft">下書き ${draftCount}件。台帳にはまだ入っていません。戻すときは<a class="dads-link" href="#/projects">工事の一覧</a>から。</p>` : ''}
        <div class="dads-tab project-tabs"><ul class="dads-tab__list">${tabs.map(([k, l]) => `<li><a class="dads-tab__tab" href="#/projects/${esc(code)}/${k}" ${k === tab || (k === 'photos' && tab === 'files') || (k === 'room' && tab === 'history') ? 'aria-current="page"' : ''}><span>${esc(l)}</span></a></li>`).join('')}</ul>
        <div class="dads-tab__panels"><div class="dads-tab__panel" id="tab"></div></div></div>`, breadcrumb([['#/', 'ホーム'], ['#/projects', '工事管理']], p.site || p.code));
      const box = document.getElementById('tab');
      const dl = rows => `<dl class="info">${rows.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${v || '<span class="muted">未入力</span>'}</dd>`).join('')}</dl>`;
      const i = p.info;
      if (tab === 'room' || tab === 'history' || tab === 'docs') {
        // ===== 工事の管理部屋：流れ（会話と出来事）を真ん中に、お金・進捗・人・写真を横に =====
        const now = new Date();
        const todayISO = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
        const postKey = `roomPosts:${code}`;
        let posts = [];
        try { posts = JSON.parse(store.get(postKey)) || []; } catch { posts = []; }
        const KIND = { talk: '会話', safety: '安全書類', demen: '出面', kako: '加工', bill: '請求', plan: '予定' };
        let filter = 'all';
        let safety = safetyOf(code);
        const events = () => {
          const list = [];
          safety.log.forEach(x => list.push({ kind: 'safety', date: x.at.slice(0, 10), time: x.at.slice(11, 16), title: `${x.name}：${x.label}`, text: [x.to ? `提出先 ${x.to}` : '', x.by ? familyName(x.by) : ''].filter(Boolean).join(' ／ ') }));
          posts.forEach(x => list.push({ kind: 'talk', date: x.at.slice(0, 10), time: x.at.slice(11, 16), title: x.by || '自分', text: x.text }));
          own.forEach(r => list.push({ kind: 'demen', date: r.date, title: `${r.reporter || '報告'}の出面`, text: `自社 ${num(r.own)}人工、協力 ${num(r.partner)}人工${r.memo ? `。${r.memo}` : ''}`, href: `#/projects/${code}/demen` }));
          p.kako.forEach(k => list.push({ kind: 'kako', date: k.due, title: `加工 ${k.id}`, text: `${k.status || '進捗なし'}${k.amount != null ? `、${yen(k.amount)}` : ''}`, href: `#/projects/${code}/kako` }));
          invoicesOf(code).forEach(x => (x.log || []).forEach(l => list.push({ kind: 'bill', date: l.at.slice(0, 10), time: l.at.slice(11, 16), title: `請求書 ${x.no || '下書き'}：${l.label}`, text: `${yen(invSum(x).total)}（税込）${l.by ? ` ／ ${familyName(l.by)}` : ''}`, href: `#/projects/${code}/invoice` })));
          p.bills.forEach(b => {
            if (b.billed) list.push({ kind: 'bill', date: b.billed, title: `${b.item}を請求`, text: `${yen(b.amount)}。${b.status}`, href: `#/projects/${code}/invoice` });
            else if (b.plan) list.push({ kind: 'bill', date: b.plan, title: `${b.item}の請求予定`, text: yen(b.amount), href: `#/projects/${code}/invoice` });
          });
          [[p.quoteDue, '見積の納期'], [p.startPlan, '施工開始の予定'], [p.start, '工期の始まり'], [p.end, '工期の終わり']].forEach(([dt, t]) => { if (dt) list.push({ kind: 'plan', date: dt, title: t, text: '' }); });
          return list.filter(e => e.date).sort((a, b) => (a.date === b.date ? (b.time || '').localeCompare(a.time || '') : b.date.localeCompare(a.date)));
        };
        const dayText = iso => { const dt = new Date(`${iso}T00:00:00`); return `${dt.getMonth() + 1}月${dt.getDate()}日（${'日月火水木金土'[dt.getDay()]}）${iso === todayISO ? ' 今日' : ''}`; };
        const drawFlow = () => {
          const el = document.getElementById('room-flow'), all = events(), shown = all.filter(e => filter === 'all' || e.kind === filter);
          // 管理部屋は最近の動きだけ。全部は履歴のタブで見る
          const future = tab === 'room' ? [] : shown.filter(e => e.date > todayISO).reverse(), past = shown.filter(e => e.date <= todayISO).slice(0, tab === 'room' ? 3 : Infinity);
          const item = e => `<li class="flow-item k-${e.kind}"><span class="flow-dot" aria-hidden="true"></span><div class="flow-body"><p class="flow-head"><b>${esc(e.title)}</b><small>${esc(KIND[e.kind])}${e.time ? ` ${esc(e.time)}` : ''}</small>${e.href ? `<a class="flow-link" href="${e.href}">開く</a>` : ''}</p>${e.text ? `<p class="flow-text">${esc(e.text)}</p>` : ''}</div></li>`;
          const byDay = list => { const out = []; let day = ''; list.forEach(e => { if (e.date !== day) { day = e.date; out.push(`<li class="flow-day">${esc(dayText(day))}</li>`); } out.push(item(e)); }); return out.join(''); };
          el.innerHTML = shown.length ? `${future.length ? `<h3 class="flow-sec">これから</h3><ol class="flow-river">${byDay(future)}</ol>` : ''}${past.length ? `${tab === 'room' ? '' : '<h3 class="flow-sec">これまで</h3>'}<ol class="flow-river">${byDay(past)}</ol>` : ''}` : '<p class="room-empty">まだ何もありません。最初のひとことを書いてみてください。</p>';
          document.querySelectorAll('[data-flow]').forEach(b => { const on = b.dataset.flow === filter; b.classList.toggle('is-on', on); if (on) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current'); });
        };
        // お金
        const money = invMoney(p), total = money.total, hasBills = money.billed > 0, rate = total && hasBills ? Math.min(100, Math.round(money.billed / total * 100)) : 0;
        // 工期
        let termText = '工期は未入力です', termRate = null;
        if (p.start && p.end) {
          const s = new Date(`${p.start}T00:00:00`), e = new Date(`${p.end}T00:00:00`), t = new Date(`${todayISO}T00:00:00`);
          const left = Math.round((e - t) / 86400000);
          termRate = Math.max(0, Math.min(100, Math.round((t - s) / Math.max(1, e - s) * 100)));
          termText = left < 0 ? `工期を${-left}日過ぎています` : left === 0 ? '今日が工期の終わりです' : `工期の終わりまで${left}日`;
        } else if (p.end) termText = `工期の終わり ${d(p.end)}`;
        // 人：今日と、前後の配置
        const planRows = M.plan.rows || [], planDays = M.plan.days || [];
        const iToday = planDays.findIndex(x => x[0] === todayISO);
        const at = idx => planRows.filter(r => r[2][idx] === p.site);
        const people = iToday >= 0 ? at(iToday) : [];
        const avatarOf = n => `<span class="pg-avatar" aria-hidden="true">${esc(!n || /^[0-9０-９]+$/.test(n) ? '協' : n[0])}</span>`;
        // 今日の前後だけ棒にする（配置表は1か月分あるので）
        const weekFrom = Math.max(0, iToday >= 0 ? iToday - 3 : 0);
        const week = planDays.slice(weekFrom, weekFrom + 14).map((x, idx) => ({ date: x[0], wd: x[1], n: at(weekFrom + idx).length }));
        const gallery = ((window.SITE_PHOTOS || {})[code] || []).slice(0, 6).map(x => x[0]).concat(); if (!gallery.length && p.cover && p.cover.startsWith('covers/')) gallery.push(p.cover);
        const folder = p.folderId ? `https://drive.google.com/drive/folders/${encodeURIComponent(p.folderId)}` : '';
        const checks = p.checks.filter(c => c.level === '確認');
        // 2026-11-26 白石さん「完璧な工事管理ページ」：概要は 左＝現場の今（LINE・出面・加工・請求を1本の流れ）、右＝今週の配置・お金・書類・写真。
        // 「現場の今」と「今週の配置」の中身は next.js（本番の LINE・配置表を読む）。書類は自分のタブへ
        const leftDocs = safety.items.filter(x => !['sent', 'ok'].includes(x.state));
        const prog0 = safetyProgress(safety);
        const docsMini = `<section class="room-card nx-docs-mini"><h2>書類<small>${prog0.need ? `${prog0.sent} / ${prog0.need} 提出` : '未定'}</small></h2>
              ${prog0.need ? `<div class="room-meter" role="img" aria-label="提出 ${Math.round(prog0.sent / prog0.need * 100)}%"><span style="width:${Math.round(prog0.sent / prog0.need * 100)}%"></span></div>` : ''}
              ${leftDocs.length ? `<ul class="nx-docs-left">${leftDocs.slice(0, 4).map(x => `<li>${esc(x.name)}</li>`).join('')}</ul>${leftDocs.length > 4 ? `<p class="room-more-text">ほか ${leftDocs.length - 4}件</p>` : ''}` : '<p class="room-empty">出す書類は全部そろいました。</p>'}
              <a class="room-more" href="#/projects/${esc(code)}/docs">書類を開く</a></section>`;
        const moneyCard = `<section class="room-card room-money"><h2>お金</h2>
              <p class="room-big">${esc(yen(p.contract))}<small>契約金額${p.additional ? `＋追加 ${esc(yen(p.additional))}` : ''}</small></p>
              ${hasBills ? `<div class="room-meter" role="img" aria-label="請求済み ${rate}%"><span style="width:${rate}%"></span></div>
                <dl class="room-dl"><div><dt>請求累計</dt><dd>${esc(yen(money.billed))}</dd></div><div><dt>残請求</dt><dd>${esc(yen(money.remaining))}</dd></div></dl>
                <ul class="room-bills">${p.bills.map(b => `<li><span>${esc(b.item)}</span><span class="room-bill-status">${esc(b.status)}</span><b>${esc(yen(b.amount))}</b></li>`).join('')}</ul>` : '<p class="room-empty">請求はまだ入っていません。</p>'}
              <a class="room-more" href="#/projects/${esc(code)}/invoice">お金を開く</a>
            </section>`;
        const photoCard = `<section class="room-card"><h2>写真</h2>
              ${gallery.length ? `<a href="#/projects/${esc(code)}/photos" class="room-photos" aria-label="写真を見る">${gallery.map(src => `<img src="${esc(src)}" alt="" loading="lazy">`).join('')}</a>` : '<p class="room-empty">案件フォルダに写真がまだありません。</p>'}
              <a class="room-more" href="#/projects/${esc(code)}/photos">写真・ファイルを開く</a>
            </section>`;
        if (tab === 'docs') {
          box.innerHTML = `<div class="room is-docs"><section class="room-main" aria-label="書類"><section class="sf" id="safety" aria-label="安全書類"></section><div id="room-flow" hidden></div></section></div>`;
        } else box.innerHTML = `<div class="room${tab === 'room' ? ' is-v2' : ''}">
          <section class="room-main" aria-label="この工事の流れ">
            <form class="room-post" id="room-post" onsubmit="return false">
              <label class="dads-u-visually-hidden" for="room-text">ひとこと</label>
              <textarea id="room-text" rows="2" placeholder="現場のこと、段取り、気づいたことを書く"></textarea>
              <button type="button" class="room-send" id="room-send">送る</button>
            </form>
            ${tab === 'room' ? `<section class="nx-now" id="nx-now" aria-label="現場の今"><header class="nx-now-head"><h2>現場の今</h2><small id="nx-now-st">LINE を読んでいます…</small><a href="#/projects/${esc(code)}/history">履歴をすべて見る</a></header><div id="nx-now-list"></div></section><div id="room-flow" hidden></div>` : `<div class="flow-filter" role="group" aria-label="履歴の絞り込み">${[['all', 'すべて'], ...Object.entries(KIND)].map(([k, l]) => `<button type="button" class="flow-chip" data-flow="${k}">${esc(l)}</button>`).join('')}</div>
            <div id="room-flow"></div>`}
          </section>
          <aside class="room-side">
            ${tab === 'room' ? '' : `<section class="room-card nx-status-card"><h2>進捗</h2><p class="room-status">${editCell(p, 'status')}</p><p class="room-term">${esc(termText)}</p></section>`}
            ${tab === 'room' ? '<section class="room-card nx-week" id="nx-week" aria-label="今週の配置"></section>' : ''}
            ${moneyCard}
            ${tab === 'room' ? docsMini : ''}
            ${photoCard}
          </aside>
        </div>`;
        M.roomApi = { code, p, events: () => events(), dayText, posts: () => posts, KIND, edited: key => !!(edits[code] && key in edits[code]), edit: ed => startEdit(ed, () => route(false)) };
        drawFlow();
        const sfBox = document.getElementById('safety');
        const stamp = () => { const n = new Date(), pad = x => String(x).padStart(2, '0'); return `${n.getFullYear()}-${pad(n.getMonth() + 1)}-${pad(n.getDate())} ${pad(n.getHours())}:${pad(n.getMinutes())}`; };
        const planPeople = [...new Set(planRows.filter(r => r[2].includes(p.site)).map(r => r[1]).filter(n => n && !/^[0-9０-９]+$/.test(n)))];
        const drawSafety = () => {
          if (!sfBox) return;
          const prog = safetyProgress(safety), rate = prog.need ? Math.round(prog.sent / prog.need * 100) : 0, method = safety.method ?? (SAFETY_TO.includes(i.safety) ? i.safety : '');
          const noteOf = d => [d.form, d.people && planPeople.length ? `配置 ${planPeople.length}人` : ''].filter(Boolean).join(' ／ ');
          sfBox.innerHTML = `<header class="sf-head"><h2>安全書類</h2><p>${prog.need ? `<b>${prog.sent}</b> / ${prog.need} 提出` : '何を出すか決める'}${prog.back ? `<span class="sf-back">差戻 ${prog.back}</span>` : ''}${prog.undecided ? `<span class="sf-left">未定 ${prog.undecided}</span>` : ''}</p></header>
            ${prog.need ? `<div class="room-meter" role="img" aria-label="提出 ${rate}%"><span style="width:${rate}%"></span></div>` : ''}
            <div class="sf-settings"><label>提出方法<select id="sf-method"><option value="">未定</option>${SAFETY_TO.map(t => `<option ${method === t ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select></label>
              <label>提出期限<input id="sf-due" type="date" value="${esc(safety.due || '')}"></label>
              <label class="sf-check"><input id="sf-form" type="checkbox" ${safety.primeForm ? 'checked' : ''}>元請様式</label></div>
            ${SAFETY_GROUPS.map(g => { const list = safety.items.map((x, n) => ({ x, n })).filter(({ x }) => safetyDocOf(x.name).group === g); return list.length ? `<h3 class="sf-group">${esc(g)}</h3><ul class="sf-list">${list.map(({ x, n }) => { const d = safetyDocOf(x.name), note = noteOf(d); return `<li class="sf-row st-${x.state || 'ask'}">
              <span class="sf-name">${esc(x.name)}${note ? `<small>${esc(note)}</small>` : ''}</span>
              ${x.state === 'sent' || x.state === 'ok' ? `<select class="sf-to" data-sfto="${n}" aria-label="${esc(x.name)}の提出先"><option value="">提出先</option>${SAFETY_TO.map(t => `<option ${(x.to || method) === t ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select>` : '<span></span>'}
              <div class="sf-seg" role="group" aria-label="${esc(x.name)}の状態">${SAFETY_STATE.map(([k, l]) => `<button type="button" data-sfitem="${n}" data-sfstate="${k}" class="${x.state === k ? 'is-on' : ''}" aria-pressed="${x.state === k}">${esc(l)}</button>`).join('')}</div></li>`; }).join('')}</ul>` : ''; }).join('')}
            <form class="sf-add" id="sf-add" onsubmit="return false"><input id="sf-new" list="sf-opts" placeholder="元請の追加書類を足す" aria-label="書類を足す"><datalist id="sf-opts">${SAFETY_OPTIONAL.filter(n => !safety.items.some(x => x.name === n)).map(n => `<option value="${esc(n)}">`).join('')}</datalist><button type="submit">足す</button></form>`;
        };
        drawSafety();
        const logSafety = (name, label, to) => { safety.log.push({ at: stamp(), name, label, to: to || '', by: meName() }); saveSafety(code, safety); drawSafety(); drawFlow(); };
        sfBox?.addEventListener('click', e => {
          const b = e.target.closest('[data-sfstate]');
          if (!b) return;
          const n = Number(b.dataset.sfitem), x = safety.items[n], st = b.dataset.sfstate, method = safety.method ?? (SAFETY_TO.includes(i.safety) ? i.safety : '');
          x.state = x.state === st ? '' : st;
          if ((x.state === 'sent') && !x.to) x.to = method;
          logSafety(x.name, x.state ? SAFETY_STATE.find(s => s[0] === x.state)[1] : '未定に戻した', x.state === 'sent' ? x.to : '');
          sfBox.querySelector(`[data-sfitem="${n}"][data-sfstate="${st}"]`)?.focus();
        });
        sfBox?.addEventListener('change', e => {
          const s = e.target.closest('[data-sfto]');
          if (s) { const x = safety.items[Number(s.dataset.sfto)]; x.to = s.value; logSafety(x.name, '提出先を記録', x.to); return; }
          if (e.target.id === 'sf-method') { safety.method = e.target.value; logSafety('提出方法', e.target.value || '未定'); }
          if (e.target.id === 'sf-due') { safety.due = e.target.value; logSafety('提出期限', e.target.value ? d(e.target.value) : '未定'); }
          if (e.target.id === 'sf-form') { safety.primeForm = e.target.checked; logSafety('元請様式', e.target.checked ? 'あり' : 'なし'); }
        });
        sfBox?.addEventListener('submit', e => { e.preventDefault(); const inp = document.getElementById('sf-new'), name = inp.value.trim(); if (!name) { inp.focus(); return; } if (safety.items.some(x => x.name === name)) { inp.value = ''; return; } safety.items.push({ name, state: 'todo', to: '' }); logSafety(name, 'リストに足した'); document.getElementById('sf-new').focus(); });
        const send = () => {
          const ta = document.getElementById('room-text'), text = ta.value.trim();
          if (!text) { ta.focus(); return; }
          const n = new Date(), pad = x => String(x).padStart(2, '0');
          posts = [...posts, { at: `${n.getFullYear()}-${pad(n.getMonth() + 1)}-${pad(n.getDate())} ${pad(n.getHours())}:${pad(n.getMinutes())}`, text, by: meName() }];
          store.set(postKey, JSON.stringify(posts));
          ta.value = '';
          filter = 'all';
          drawFlow();
          M.roomApi?.onPost?.(); // 「現場の今」にもすぐ出す
          ta.focus();
          live.textContent = '流れに書きました';
        };
        document.getElementById('room-send')?.addEventListener('click', send);
        document.getElementById('room-text')?.addEventListener('keydown', e => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && !e.isComposing) { e.preventDefault(); send(); } });
        box.addEventListener('click', e => {
          const fb = e.target.closest('[data-flow]');
          if (fb) { filter = fb.dataset.flow; drawFlow(); fb.focus(); return; }
          const ed = e.target.closest('[data-edit]');
          if (ed) startEdit(ed, (key, c) => { route(false); focusAfterEdit(document.getElementById('tab'), key, c); });
        });
      } else if (tab === 'invoice') {
        const stamp = () => { const n = new Date(), pad = x => String(x).padStart(2, '0'); return `${todayText()} ${pad(n.getHours())}:${pad(n.getMinutes())}`; };
        const logTo = (x, label) => { (x.log = x.log || []).push({ at: stamp(), label, by: meName() }); };
        const newDraft = () => ({ id: `inv${Date.now()}`, code, pattern: defaultPattern(p), pct: 0, rateOwn: NINKU_RATE, ratePartner: NINKU_RATE, picks: {}, manual: [], date: todayText(), status: 'draft', billTo: p.customer || '', lines: [], log: [] });
        let current = null;
        const stateNow = () => invMoney(p);
        const buildLines = x => {
          if (x.status === 'issued' || x.status === 'cancelled') return; // 発行したものは組み直さない
          const st = stateNow(), mats = billMaterials(p, x.id), lines = [];
          const useContract = x.pattern === 'isshiki', useProgress = x.pattern === 'dekidaka' || x.pattern === 'mix';
          const useDemen = x.pattern === 'ninku' || x.pattern === 'mix', useKako = x.pattern === 'kako' || x.pattern === 'mix';
          const workName = p.workTypes?.length ? `${p.workTypes[0]}工事` : '工事一式';
          if (useContract && st.remaining > 0) lines.push({ src: 'contract', name: workName, qty: 1, unit: '式', rate: st.remaining, amount: st.remaining });
          if (useProgress && Number(x.pct) > 0) { const amount = Math.max(0, Math.round(st.total * Number(x.pct) / 100) - st.billed); if (amount) lines.push({ name: '工事出来高', spec: `累計${x.pct}%`, qty: 1, unit: '式', rate: amount, amount }); }
          mats.filter(m => !m.used && x.picks[m.id] !== false && x.picks[m.id] !== undefined).forEach(m => {
            if (m.kind === 'demen' && useDemen) lines.push(matLine(m, Number(m.who === 'own' ? x.rateOwn : x.ratePartner) || 0));
            if (m.kind === 'kako' && useKako) lines.push(matLine(m));
          });
          x.manual.forEach(m => { const l = manualLine(m); if (l) lines.push(l); });
          if (lines.length) lines.unshift({ head: true, name: `【${p.site || p.code}】`, amount: 0 });
          x.lines = lines;
        };
        const drawPaper = () => { if (!current) return; buildLines(current); const el = document.getElementById('inv-paper'); if (el) el.innerHTML = invoicePaper(current, p); };
        const row = (m, x) => `<li class="inv-mat${m.used ? ' is-used' : ''}"><label><input type="checkbox" data-pick="${esc(m.id)}" ${x.picks[m.id] ? 'checked' : ''} ${m.used ? 'disabled' : ''}><span>${esc(m.name)}</span></label><b>${m.kind === 'demen' ? `${esc(num(m.qty))}人工` : esc(yen(m.amount))}</b>${m.used ? '<small>請求に使用中</small>' : ''}</li>`;
        const drawInvoiceTab = () => {
          const st = stateNow(), list = invoicesOf(code).slice().reverse();
          const tiles = [['契約金額', p.contract != null ? yen(p.contract) : '未入力'], ['追加', yen(p.additional || 0)], ['請求済み（税抜）', yen(st.billed)], ['残り', yen(st.remaining)], ['入金済み', yen(st.paid)], ['未入金（税込）', yen(Math.max(0, st.issuedTotal - st.paid))]];
          const listHtml = `<ul class="inv-list">${list.map(x => { const s = invSum(x); return `<li class="st-${x.status}"><span class="inv-state">${esc(INV_STATE[x.status])}</span><b>${esc(x.no || '番号はまだ')}</b><span>${esc(patternName(x.pattern))}</span><span>${esc(d(x.date))}</span><span class="num">${esc(yen(s.total))}<small>税込</small></span><span>${x.paidAmount ? `入金 ${esc(yen(x.paidAmount))}` : ''}</span><button type="button" class="ms-btn" ${x.codes ? `data-open-batch="${esc(x.id)}"` : `data-open="${esc(x.id)}"`}>開く</button></li>`; }).join('')}${p.bills.map(b => `<li class="st-imported"><span class="inv-state">台帳から</span><b>${esc(b.item || '')}</b><span>${esc(b.status || '')}</span><span>${esc(d(b.billed || b.plan))}</span><span class="num">${esc(yen(b.amount))}<small>税抜</small></span><span></span><span></span></li>`).join('')}</ul>`;
          let builder = '';
          if (current) {
            const x = current, locked = x.status === 'issued' || x.status === 'cancelled', mats = billMaterials(p, x.id);
            const showDemen = x.pattern === 'ninku' || x.pattern === 'mix', showKako = x.pattern === 'kako' || x.pattern === 'mix', showProgress = x.pattern === 'dekidaka' || x.pattern === 'mix';
            const demen = mats.filter(m => m.kind === 'demen'), kako = mats.filter(m => m.kind === 'kako');
            const left = locked ? `<div class="inv-box"><h3>${esc(INV_STATE[x.status])}の請求書</h3>
                ${x.status === 'issued' ? `<div class="inv-pay"><label>入金日<input type="date" id="inv-paid-date" value="${esc(x.paidDate || '')}"></label><label>入金額<input type="number" id="inv-paid-amount" min="0" value="${esc(x.paidAmount ?? '')}" placeholder="${esc(invSum(x).total)}"></label><button type="button" class="room-send" id="inv-paid-save">入金を記録</button></div>
                ${window.self === window.top ? '<button type="button" class="ms-btn" id="inv-print">印刷・PDF</button> ' : ''}<button type="button" class="ms-btn inv-danger" id="inv-cancel">取り消す</button>
                <p class="inv-help">発行した請求書は直せません。直すときは取り消して作り直します。</p>` : ''}</div>` : `
              <div class="inv-box"><h3>パターン</h3><div class="pg-seg inv-patterns" role="group" aria-label="請求のパターン">${BILL_PATTERNS.map(([k, l]) => `<button type="button" class="${x.pattern === k ? 'is-on' : ''}" data-pattern="${k}">${l}</button>`).join('')}</div>
                <div class="inv-fields"><label>宛先<input id="inv-to" value="${esc(x.billTo)}"></label><label>請求日<input id="inv-date" type="date" value="${esc(x.date)}"></label></div></div>
              ${x.pattern === 'isshiki' ? `<div class="inv-box"><h3>一式</h3><p class="inv-help">残りの ${esc(yen(st.remaining))} を1行で請求します。</p></div>` : ''}
              ${showProgress ? `<div class="inv-box"><h3>出来高</h3><div class="inv-range"><input type="range" id="inv-pct-r" min="0" max="100" step="5" value="${esc(x.pct)}" aria-label="工事全体の進み具合"><label><input type="number" id="inv-pct" min="0" max="100" value="${esc(x.pct)}">%</label></div><p class="inv-help">工事全体の累計の進み具合です。前回までの ${esc(yen(st.billed))} を引いた分を請求します。</p></div>` : ''}
              ${showDemen ? `<div class="inv-box"><h3>出面の人工</h3>${demen.length ? `<ul class="inv-mats">${demen.map(m => row(m, x)).join('')}</ul><div class="inv-fields"><label>自社の単価（仮）<input type="number" id="inv-rate-own" value="${esc(x.rateOwn)}"></label><label>協力の単価（仮）<input type="number" id="inv-rate-partner" value="${esc(x.ratePartner)}"></label></div>` : '<p class="inv-help">この工事の出面はまだありません。</p>'}</div>` : ''}
              ${showKako ? `<div class="inv-box"><h3>加工</h3>${kako.length ? `<ul class="inv-mats">${kako.map(m => row(m, x)).join('')}</ul>` : '<p class="inv-help">金額の入った加工はまだありません。</p>'}</div>` : ''}
              <div class="inv-box"><h3>${x.pattern === 'zairyo' ? '材料' : 'そのほかの行'}</h3><ul class="inv-manual">${x.manual.map((m, i) => manualLi(m, i, 'data-man', 'data-mandel')).join('')}</ul>${billItemChips('data-man-add')}</div>
              <div class="inv-actions"><button type="button" class="ms-btn" id="inv-save">下書きを保存</button>${x.status === 'draft' ? '<button type="button" class="room-send" id="inv-check">確認済みにする</button>' : '<button type="button" class="ms-btn" id="inv-uncheck">下書きに戻す</button><button type="button" class="room-send" id="inv-issue">発行する</button>'}<button type="button" class="ms-btn inv-danger" id="inv-delete">やめる</button></div>`;
            builder = `<div class="inv-work"><div class="inv-left">${left}</div><div class="inv-right" id="inv-paper"></div></div>`;
          }
          box.innerHTML = `<div class="kb-sum">${tiles.map(([l, v]) => `<div><span>${esc(l)}</span><b>${esc(v)}</b></div>`).join('')}</div>
            <div class="inv-head"><h2>請求書</h2>${current ? '' : '<button type="button" class="room-send" id="inv-new">新しい請求を作る</button>'}</div>
            ${list.length || p.bills.length ? listHtml : '<p class="inv-help">まだ請求はありません。</p>'}${builder}`;
          drawPaper();
        };
        const bindNum = (id, key) => { const el = document.getElementById(id); if (el) el.addEventListener('input', () => { current[key] = el.value; if (id === 'inv-pct') { const r = document.getElementById('inv-pct-r'); if (r) r.value = el.value; } if (id === 'inv-pct-r') { const n = document.getElementById('inv-pct'); if (n) n.value = el.value; } drawPaper(); }); };
        const keep = () => { buildLines(current); const at = invoices.findIndex(x => x.id === current.id); if (at >= 0) invoices[at] = current; else invoices.push(current); saveInvoices(); };
        const rerender = () => { drawInvoiceTab(); ['inv-pct', 'inv-pct-r'].forEach(id => bindNum(id, 'pct')); bindNum('inv-rate-own', 'rateOwn'); bindNum('inv-rate-partner', 'ratePartner'); bindNum('inv-to', 'billTo'); bindNum('inv-date', 'date'); };
        box.addEventListener('input', e => { const m = e.target.closest('[data-man]'); if (m) { current.manual[Number(m.dataset.man)][m.dataset.f] = m.value; drawPaper(); } });
        box.addEventListener('change', e => { const c = e.target.closest('[data-pick]'); if (c) { current.picks[c.dataset.pick] = c.checked; drawPaper(); } });
        box.addEventListener('click', e => {
          const hit = s => e.target.closest(s);
          if (hit('[data-open-batch]')) { store.set('billingMode', 'batch'); store.set('batchOpen', hit('[data-open-batch]').dataset.openBatch); location.hash = '#/billing'; }
          else if (hit('#inv-new')) {
            current = newDraft();
            billMaterials(p).forEach(m => { current.picks[m.id] = !m.used; });
            rerender();
          } else if (hit('[data-open]')) { current = invoices.find(x => x.id === hit('[data-open]').dataset.open); rerender(); }
          else if (hit('[data-pattern]')) { current.pattern = hit('[data-pattern]').dataset.pattern; rerender(); }
          else if (hit('[data-man-add]')) { current.manual.push(newManual(hit('[data-man-add]').dataset.item)); rerender(); }
          else if (hit('[data-mandel]')) { current.manual.splice(Number(hit('[data-mandel]').dataset.mandel), 1); rerender(); }
          else if (hit('#inv-save')) { logTo(current, '下書きを保存'); keep(); rerender(); }
          else if (hit('#inv-check')) { buildLines(current); if (!current.lines.length) { live.textContent = '請求に載せるものがありません'; return; } current.status = 'checked'; logTo(current, '確認済み'); keep(); rerender(); }
          else if (hit('#inv-uncheck')) { current.status = 'draft'; logTo(current, '下書きに戻した'); keep(); rerender(); }
          else if (hit('#inv-issue')) { buildLines(current); current.no = nextInvoiceNo(); current.status = 'issued'; logTo(current, '発行'); keep(); rerender(); }
          else if (hit('#inv-delete')) { invoices = invoices.filter(x => x.id !== current.id); saveInvoices(); current = null; rerender(); }
          else if (hit('#inv-cancel')) { current.status = 'cancelled'; logTo(current, '取り消し'); keep(); rerender(); }
          else if (hit('#inv-print')) { window.print(); }
          else if (hit('#inv-paid-save')) { const amount = document.getElementById('inv-paid-amount').value, date = document.getElementById('inv-paid-date').value; current.paidAmount = Number(amount) || 0; current.paidDate = date; logTo(current, `入金 ${yen(current.paidAmount)}`); keep(); rerender(); }
        });
        rerender();
      } else if (tab === 'material') {
        box.innerHTML = '<p class="empty">材料はこれから取り込みます。材料の見積・注文と仕入の金額がここに入り、集計・請求にもつながる想定です（イメージ）。</p>';
      } else if (tab === 'info') {
        const v = x => x ? esc(x) : '';
        const er = key => [FIELDS[key].label, editCell(p, key), true];
        // 入っている項目と押して直せる項目を先に。空の項目はたたむ
        const block = (title, rows) => {
          const filled = rows.filter(r => r[1] || r[2]), blank = rows.filter(r => !r[1] && !r[2]);
          return `<section><h2>${esc(title)}</h2>${filled.length ? dl(filled) : ''}${blank.length ? `<details class="blank-rows"><summary>未入力・未取込 ${blank.length}項目</summary>${dl(blank)}</details>` : ''}</section>`;
        };
        box.innerHTML = `<div class="section-grid two">${block('工事', [
          er('status'), ['案件名', esc(p.name)], ['顧客名', esc(p.customer)], ['会社', esc(p.companyName)], er('owner'), er('contractType'),
          ['工事内容', esc(p.workTypes.join('、'))], ['勤務形態', esc(p.workStyles.join('、'))],
          er('contract'), er('quote'), er('quoteDue'), er('start'), er('end'), er('startPlan'), ['注文書', esc(p.hasOrder)],
        ])}${block('現場', [
          ['現場名', esc(p.site)], ['現場住所', p.address ? `${p.postal ? `〒${esc(p.postal)} ` : ''}${esc(p.address)}` : (p.mapUrl ? `<a class="dads-link" href="${esc(p.mapUrl)}" target="_blank" rel="noopener">地図を開く（新しいタブ）</a>` : '')],
          ['出発地', v(i.start)], ['距離', v(i.distance)], ['顧客指定案件番号', v(i.customerNo)], ['取引先窓口担当者', v(i.contact)],
          ['安全書類', v(i.safety)], ['一次会社名', v(i.first)], ['二次会社名', v(i.second)], ['三次会社名', v(i.third)],
          ['雇用管理責任者', v(i.employment)], ['現場代理人・安全衛生責任者', v(i.agent)], ['主任技術者', v(i.engineer)], ['事務担当者', v(i.clerk)],
        ])}${block('顧客', [
          ['代表者名', v(i.rep)], ['フリガナ', v(i.kana)], ['CCUS事業者ID', v(i.ccus)], ['締め日', v(i.closing)], ['支払方法', v(i.method)], ['郵便番号', v(i.zip)], ['住所', v(i.addr)], ['電話番号', v(i.tel)], ['FAX', v(i.fax)],
          ['名前・役職', v(i.title)], ['会社メール', v(i.mail)], ['担当者', v(i.person)], ['担当者メール', v(i.personMail)], ['請求先1〜3', v(i.billTo)],
        ])}</div>`;
        box.addEventListener('click', e => {
          const ed = e.target.closest('[data-edit]');
          if (ed) startEdit(ed, (key, c) => { route(false); focusAfterEdit(document.getElementById('tab'), key, c); });
        });
      } else if (tab === 'demen') {
        dataTable(box, {
          rows: p.reports, sort: { key: 'date', dir: 'desc' }, empty: '出面の報告はありません（試作には一部の報告だけ入っています）',
          columns: reportColumns(false),
        });
      } else if (tab === 'kako') {
        dataTable(box, { rows: p.kako, sort: { key: 'id', dir: 'desc' }, empty: 'この工事の加工はありません（試作には一部だけ入っています）', columns: kakoColumns(false) });
      } else if (tab === 'billing') {
        dataTable(box, {
          rows: p.bills, empty: '請求予定はまだ取り込んでいません',
          total: { amount: yen(p.bills.reduce((t, b) => t + (b.amount || 0), 0)) },
          columns: [
            { key: 'status', label: 'ステータス', html: b => statusTag(b.status) },
            { key: 'item', label: '項目' },
            { key: 'plan', label: '請求予定日', html: b => esc(d(b.plan)) },
            { key: 'amount', label: '請求額', num: true, html: b => esc(yen(b.amount)) },
            { key: 'billed', label: '請求日', html: b => esc(d(b.billed)) },
            { key: 'by', label: '請求者' },
            { key: 'paid', label: '入金日', html: () => '—' },
            { key: 'paidAmount', label: '入金額', num: true, html: () => '—' },
            { key: 'account', label: '入金口座', html: () => '—' },
            { key: 'way', label: '入金方法', html: () => '—' },
            { key: 'diff', label: '差額', num: true, html: () => '—' },
          ],
        });
      } else if (tab === 'photos') {
        const real = (window.SITE_PHOTOS || {})[code] || [];
        // 写真がない工事は、ほかの現場の写真を「仮」で並べて見え方を確かめられるようにする
        const others = Object.entries(window.COVERS_WIDE || {}).filter(([k]) => k !== code).map(([, v]) => v);
        const offset = [...code].reduce((t, c) => t + c.charCodeAt(0), 0);
        const items = real.length ? real.map(([src, date]) => ({ src, date })) : others.map((_, i) => others[(i + offset) % others.length]).slice(0, 8).map(src => ({ src, kari: true }));
        const folder = p.folderId ? `https://drive.google.com/drive/folders/${encodeURIComponent(p.folderId)}` : '';
        const dateText = x => x.date ? `${Number(x.date.slice(0, 4))}/${Number(x.date.slice(5, 7))}/${Number(x.date.slice(8))}` : '';
        box.innerHTML = `<div class="ph-bar"><p>${real.length ? `${real.length}枚` : 'この工事の写真がまだないので、ほかの現場の写真を仮で並べています'}</p>${folder ? `<a href="${folder}" target="_blank" rel="noopener">案件フォルダを開く（新しいタブ）</a>` : ''}</div>
          <ul class="ph-grid">${items.map((x, i) => `<li><button type="button" class="ph-item" data-photo="${i}" aria-label="写真 ${i + 1} を大きく見る${x.kari ? '（仮）' : ''}"><img src="${esc(x.src)}" alt="" loading="lazy">${x.kari ? '<span class="h-site-kari">仮</span>' : ''}${x.date ? `<small>${esc(dateText(x))}</small>` : ''}</button></li>`).join('')}</ul>
          <dialog class="ph-box" id="ph-box" aria-label="写真を大きく見る"><img id="ph-img" alt=""><p id="ph-cap"></p><button type="button" class="ph-nav prev" data-nav="-1" aria-label="前の写真">‹</button><button type="button" class="ph-nav next" data-nav="1" aria-label="次の写真">›</button><button type="button" class="ph-close" aria-label="閉じる">×</button></dialog>`;
        const dlg = document.getElementById('ph-box');
        let at = 0;
        const show = i => { at = (i + items.length) % items.length; const x = items[at]; document.getElementById('ph-img').src = x.src; document.getElementById('ph-cap').textContent = `${at + 1} / ${items.length}${x.date ? `　${dateText(x)}` : ''}${x.kari ? '　仮の写真' : ''}`; };
        box.addEventListener('click', e => {
          const b = e.target.closest('[data-photo]');
          if (b) { show(Number(b.dataset.photo)); dlg.showModal(); return; }
          const n = e.target.closest('[data-nav]');
          if (n) { show(at + Number(n.dataset.nav)); return; }
          if (e.target.closest('.ph-close') || e.target === dlg) dlg.close();
        });
        dlg.addEventListener('keydown', e => { if (e.key === 'ArrowRight') show(at + 1); if (e.key === 'ArrowLeft') show(at - 1); });
      } else if (tab === 'files') {
        box.innerHTML = p.folderId
          ? `<p>図面や書類は今までどおり Google ドライブに置きます。</p><p><a class="dads-button" data-type="solid-fill" data-size="md" href="https://drive.google.com/drive/folders/${encodeURIComponent(p.folderId)}" target="_blank" rel="noopener">案件フォルダを開く（新しいタブ）</a></p>`
          : '<p class="empty">案件フォルダのリンクがありません。</p>';
      } else {
        dataTable(box, { rows: p.checks, empty: 'この工事に確認事項はありません', columns: checkColumns(false) });
      }
    },

    // 携帯は見やすさ優先。自分の予定とその日の現場を出し、編集は切り替えてから
    planPhone() {
      const { days, rows: planRows } = M.plan;
      if (!M.planEditsApplied) {
        M.planEditsApplied = true;
        const saved = readJson('planEdits', {});
        planRows.forEach((r, ri) => { const e = saved[`${r[0]}|${r[1]}|${ri}`]; if (e) days.forEach(([date], i) => { if (e[date]) r[2][i] = e[date].site; }); });
      }
      const n = new Date(), today = `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, '0')}-${String(n.getDate()).padStart(2, '0')}`;
      const GROUP = { 白石工業: '1', 中嶋板金: '3', 山下板金: '5' };
      // 会社で絞っても、その会社の現場に入っている協力会社や応援の人は出す
      const rowsIn = planRows.filter(r => !companySel.value || GROUP[r[0]] === companySel.value || r[2].some(x => x && findProject(x)?.company === companySel.value));
      const HUES = ['blue', 'green', 'orange', 'purple', 'cyan', 'magenta', 'yellow', 'lime', 'light-blue'];
      const allSites = [...new Set(planRows.flatMap(r => r[2]).filter(Boolean))].filter(x => x !== '加工');
      const siteColor = site => { if (site === '加工') return '--site-bg:var(--color-neutral-solid-gray-100);--site-line:var(--color-neutral-solid-gray-600)'; const at = allSites.indexOf(site); const hue = HUES[(at >= 0 ? at : [...site].reduce((t, c) => t + c.charCodeAt(0), 0)) % HUES.length]; return `--site-bg:var(--color-primitive-${hue}-100);--site-line:var(--color-primitive-${hue}-600)`; };
      const nfkc = x => String(x || '').normalize('NFKC').replace(/\s/g, '');
      const projectOf = site => M.projects.find(p => p.site === site) || M.projects.find(p => nfkc(p.site) === nfkc(site));
      const foremanOn = (site, list, date) => {
        const log = (window.FOREMAN_LOG || []).filter(l => l[1] === site && l[0] <= date).sort((a, b) => b[0].localeCompare(a[0]));
        for (const l of log) { const hit2 = list.find(r => { const [fam, giv = ''] = String(r[1]).split(/\s+/); return l[2] === fam || l[2] === `${fam}(${giv[0] || ''})`; }); if (hit2) return hit2[1]; }
        return '';
      };
      const isName = x => x && !/^[0-9０-９]+$/.test(x);
      const start = Math.max(0, days.findIndex(([date]) => date === today));
      let idx = start;
      const meRow = planRows.find(r => r[1] && r[1] === meName());
      const mapLink = p => p?.mapUrl || (p?.address ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(p.address)}` : '');
      const dayText = i => { const [date, wd] = days[i]; return `${Number(date.slice(5, 7))}月${Number(date.slice(8))}日（${wd}）`; };
      page('人員配置', '', `
        <div class="pp-top"><div class="pp-seg" role="group" aria-label="見ると編集"><button type="button" class="is-on" aria-pressed="true">見る</button><button type="button" id="pp-edit" aria-pressed="false">編集</button></div></div>
        <div id="area"></div>`);
      const area = document.getElementById('area');
      const draw = () => {
        document.querySelectorAll('#pp-days [data-day]').forEach(b => { const on = Number(b.dataset.day) === idx; b.classList.toggle('is-on', on); if (on) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current'); });
        const mySite = meRow?.[2][idx] || '';
        const myNote = meRow?.[3]?.[idx] || '';
        const myProject = mySite ? projectOf(mySite) : null;
        const mates = mySite ? rowsIn.filter(r => r[2][idx] === mySite && r !== meRow && isName(r[1])) : [];
        const meCard = !meName()
          ? `<button type="button" class="pp-pick" id="pp-pick"><b>名前を選ぶ</b><span>自分の予定がここに出ます</span></button>`
          : !meRow ? `<section class="pp-me is-none"><h2>${esc(familyName(meName()))}さんの予定</h2><p>配置表に名前がありません</p><button type="button" class="pp-link" id="pp-pick">名前を選び直す</button></section>`
          : `<section class="pp-me" ${mySite ? `style="${siteColor(mySite)}"` : ''}>
              <header><h2>${esc(familyName(meName()))}さんの${idx === start ? '今日' : esc(dayText(idx))}</h2><button type="button" class="pp-link" id="pp-pick">切り替え</button></header>
              ${mySite ? `<p class="pp-me-site">${esc(mySite)}</p>
                ${mates.length ? `<p class="pp-mates">${mates.map(r => esc(familyName(r[1]))).join('、')}</p>` : ''}
                ${myProject?.address ? `<p class="pp-addr">${esc(myProject.address)}</p>` : ''}
                ${mapLink(myProject) ? `<a class="pp-map" href="${esc(mapLink(myProject))}" target="_blank" rel="noopener">地図を開く</a>` : ''}`
              : `<p class="pp-me-site is-off">${esc(myNote || '予定なし')}</p>`}
            </section>`;
        // 横に流して見る表。自分を先頭に、同じ現場の続きはつなげる
        const span = days.slice(start, start + 14);
        const tableRows = [...(meRow ? [meRow] : []), ...rowsIn.filter(r => r !== meRow)];
        const rowCells = r => {
          const out = [];
          for (let k = 0; k < span.length;) {
            const i = start + k, site = r[2][i] || '', note = r[3]?.[i] || '', main = site || note;
            let n = 1;
            if (main) while (k + n < span.length && (r[2][start + k + n] || r[3]?.[start + k + n] || '') === main) n++;
            out.push(`<td colspan="${n}">${main ? `<span class="pp-bar${site ? '' : ' is-note'}" ${site ? `style="${siteColor(site)}"` : ''} title="${esc(main)}">${esc(main)}</span>` : ''}</td>`);
            k += n;
          }
          return out.join('');
        };
        const peopleTable = `<section class="pp-sec"><h2>みんなの予定<small>横に動かせます</small></h2><div class="pp-scroll" id="pp-scroll" tabindex="0" role="region" aria-label="人ごとの予定"><table class="pp-table">
          <colgroup><col class="pp-name-col">${span.map(([, wd]) => `<col class="${wd === '日' ? 'is-sun' : ''}">`).join('')}</colgroup>
          <thead><tr><th scope="col" class="pp-corner">名前</th>${span.map(([date, wd], k) => `<th scope="col"><button type="button" class="pp-head${start + k === idx ? ' is-on' : ''}${wd === '日' ? ' is-sun' : ''}" data-day="${start + k}"><small>${k === 0 ? '今日' : esc(wd)}</small><b>${Number(date.slice(8))}</b></button></th>`).join('')}</tr></thead>
          <tbody>${tableRows.map(r => `<tr class="${r === meRow ? 'is-me' : ''}"><th scope="row">${esc(!isName(r[1]) ? r[0] : rowsIn.filter(x => isName(x[1]) && familyName(x[1]) === familyName(r[1])).length > 1 ? `${familyName(r[1])}(${(String(r[1]).split(/\s+/)[1] || '')[0] || ''})` : familyName(r[1]))}</th>${rowCells(r)}</tr>`).join('')}</tbody></table></div></section>`;
        const siteMap = new Map();
        rowsIn.forEach(r => { const site = r[2][idx]; if (!site) return; if (!siteMap.has(site)) siteMap.set(site, []); siteMap.get(site).push(r); });
        const sites = [...siteMap].sort((a, b) => b[1].length - a[1].length);
        const offN = rowsIn.filter(r => !r[2][idx]).length;
        area.innerHTML = `${meCard}
          ${peopleTable}
          <section class="pp-sec"><h2>${esc(dayText(idx))}の現場<small>${sites.length}現場 ${sites.reduce((t, s) => t + s[1].length, 0)}人</small></h2>
            ${sites.length ? `<ul class="pp-sites">${sites.map(([site, list]) => {
              const named = list.filter(r => isName(r[1])), p = projectOf(site), others = list.length - named.length;
              return `<li class="pp-site" style="${siteColor(site)}"><div class="pp-site-head"><strong>${esc(site)}</strong><b>${list.length}<small>人</small></b></div>
                <p class="pp-people">${named.map(r => `<span class="${r[1] === meName() ? 'is-me' : ''}">${esc(familyName(r[1]))}</span>`).join('')}${others ? `<span class="is-more">協力 ${others}人</span>` : ''}</p>
                ${mapLink(p) ? `<a class="pp-map sm" href="${esc(mapLink(p))}" target="_blank" rel="noopener">地図</a>` : ''}</li>`;
            }).join('')}</ul>` : '<p class="ask-empty">この日の配置はありません</p>'}
            ${offN ? `<p class="pp-off">配置なし ${offN}人</p>` : ''}
          </section>`;
        document.getElementById('pp-pick')?.addEventListener('click', chooseMe);
      };
      // 日付を押すと、その日の自分の予定と現場に変わる。表の横の位置はそのまま
      area.addEventListener('click', e => { const b = e.target.closest('[data-day]'); if (!b) return; const x = document.getElementById('pp-scroll')?.scrollLeft || 0; idx = Number(b.dataset.day); draw(); const sc = document.getElementById('pp-scroll'); if (sc) sc.scrollLeft = x; });
      document.getElementById('pp-edit').addEventListener('click', () => { store.set('planPhoneEdit', '1'); route(false); });
      draw();
    },

    plan(_, query) {
      if (isNarrow() && store.get('planPhoneEdit') !== '1') return views.planPhone();
      const { days, rows: planRows } = M.plan;
      const GROUP = { 白石工業: '1', 中嶋板金: '3', 山下板金: '5' };
      const today = (() => { const n = new Date(); return `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, '0')}-${String(n.getDate()).padStart(2, '0')}`; })();
      const dayLabel = ([date, wd]) => `${Number(date.slice(5, 7))}/${Number(date.slice(8))}（${wd}）${date === today ? ' 今日' : ''}`;
      let mode = store.get('planMode') || 'people';
      page('人員配置', '人員配置表の写しです。今は見るだけで、配置を変えるときは人員配置表で変えます。', `
        ${viewTabs([['people', '人ごと'], ['sites', '現場ごと'], ['day', '日ごとの現場']], 'pmode', mode)}
        ${isNarrow() ? '<div class="pp-top"><div class="pp-seg" role="group" aria-label="見ると編集"><button type="button" id="pp-view" aria-pressed="false">見る</button><button type="button" class="is-on" aria-pressed="true">編集</button></div></div>' : ''}<form class="filters" onsubmit="return false"><div class="pg-span" id="plan-span-field" role="group" aria-label="表示する期間"><div class="pg-seg pg-mode" id="plan-mode-seg" role="group" aria-label="見ると編集"><button type="button" data-viewmode="view">見る</button><button type="button" data-viewmode="edit">編集</button></div><div class="pg-seg"><button type="button" data-span="week">2週間</button><button type="button" data-span="month">月間</button></div><span id="plan-nav" class="pg-nav"><button type="button" data-shift="-7" aria-label="1週間前へ">‹</button><b id="plan-range"></b><button type="button" data-shift="7" aria-label="1週間先へ">›</button><button type="button" data-shift="0" class="pg-today-btn">今日</button></span></div>${searchField(query.q, '名前・会社・現場名')}
          <div class="check-field" id="plan-names-field">${checkbox('plan-names', '名前も出す', true)}</div>
          <span class="fm-legend"><b class="fm-mark">職長</b>報告から <b class="fm-mark guess">職長</b>配置から仮</span>
          <div id="plan-day-field" class="day-chips" role="group" aria-label="日付">${days.map(([date, wd], i) => `<button type="button" class="day-chip${wd === '日' ? ' is-off' : ''}" data-day="${i}"><small>${wd}</small>${Number(date.slice(5, 7))}/${Number(date.slice(8))}</button>`).join('')}</div>
        </form><div id="plan-edit-bar" class="edit-bar draft" hidden></div><div id="area"></div>`);
      const area = document.getElementById('area');
      document.getElementById('pp-view')?.addEventListener('click', () => { store.set('planPhoneEdit', ''); route(false); });
      let dayIdx = Math.max(0, days.findIndex(([date]) => date === today));
      // ===== 配置の編集：今はこのブラウザの中だけ。人員配置表には書き込まない =====
      const rowKey = ri => `${planRows[ri][0]}|${planRows[ri][1]}|${ri}`;
      let planEdits = {};
      try { planEdits = JSON.parse(store.get('planEdits')) || {}; } catch { planEdits = {}; }
      if (!M.planEditsApplied) {
        M.planEditsApplied = true;
        planRows.forEach((r, ri) => { const e = planEdits[rowKey(ri)]; if (e) days.forEach(([date], i) => { if (e[date]) r[2][i] = e[date].site; }); });
      }
      const planUndo = [];
      const planChanged = (ri, i) => !!planEdits[rowKey(ri)]?.[days[i][0]];
      const planChangeCount = () => Object.values(planEdits).reduce((t, e) => t + Object.keys(e).length, 0);
      // 複数のマスをまとめて変える。元に戻すは1操作ぶん戻る
      const setCells = changes => {
        const batch = [];
        changes.forEach(({ r: ri, d: i, site }) => {
          const r = planRows[ri], prev = r[2][i] || '', date = days[i][0], key = rowKey(ri);
          if (prev === site) return;
          batch.push({ r: ri, d: i, prev });
          const e = planEdits[key] = planEdits[key] || {};
          const orig = e[date] ? e[date].orig : prev;
          r[2][i] = site;
          if (site === orig) { delete e[date]; if (!Object.keys(e).length) delete planEdits[key]; } else e[date] = { site, orig };
        });
        if (batch.length) { planUndo.push(batch); store.set('planEdits', JSON.stringify(planEdits)); }
        return batch.length;
      };
      const undoPlan = () => {
        const batch = planUndo.pop();
        if (!batch) return false;
        batch.reverse().forEach(({ r: ri, d: i, prev }) => {
          const key = rowKey(ri), date = days[i][0], e = planEdits[key] = planEdits[key] || {}, orig = e[date] ? e[date].orig : planRows[ri][2][i] || '';
          planRows[ri][2][i] = prev;
          if (prev === orig) delete e[date]; else e[date] = { site: prev, orig };
          if (!Object.keys(e).length) delete planEdits[key];
        });
        store.set('planEdits', JSON.stringify(planEdits));
        return true;
      };
      const resetPlan = () => {
        planRows.forEach((r, ri) => { const e = planEdits[rowKey(ri)]; if (e) days.forEach(([date], i) => { if (e[date]) r[2][i] = e[date].orig; }); });
        planEdits = {};
        planUndo.length = 0;
        store.set('planEdits', '{}');
      };
      // 一覧の上の行：件数、表の大きさ、CSV
      let planCsv = { name: '', rows: [] };
      const planBar = text => `<div class="table-bar"><span>${esc(text)}</span><span class="table-tools"><span class="zoom" role="group" aria-label="表の大きさ"><button type="button" data-pzoom="-1" aria-label="表を小さくする" title="表を小さくする">−</button><button type="button" data-pzoom="0" class="zoom-v" title="押すと100%に戻す">${tableZoom}%</button><button type="button" data-pzoom="1" aria-label="表を大きくする" title="表を大きくする">＋</button></span>${button('CSVで出す', 'data-pcsv data-csv', 'text', 'xs')}</span></div>`;
      // 短期（2週間）と長期（月間）。月間は全体の絵を見るためのもので、編集は2週間で行う
      let span = store.get('planSpan') === 'month' ? 'month' : 'week';
      // PCは見る画面が基本。編集は切り替えてから。携帯でここに来るのは編集を選んだときだけ
      let viewMode = isNarrow() ? 'edit' : 'view';   // PC は見るだけ。直すのは埋め込んだスプレッドシートで（2026-12-23）
      if (viewMode === 'edit' && span === 'month') viewMode = 'view';
      const merged = () => span === 'month' || viewMode === 'view';
      const todayIdx = Math.max(0, days.findIndex(([date]) => date === today));
      const WEEK_LEN = Math.min(14, days.length);
      let winFrom = Math.min(todayIdx, Math.max(0, days.length - WEEK_LEN));
      // 月間は1か月ずつ。開いたときは今日の月
      const months = [...new Set(days.map(([date]) => date.slice(0, 7)))];
      let monthAt = Math.max(0, months.indexOf(today.slice(0, 7)));
      const visIdx = () => { const all = days.map((_, i) => i); return span === 'month' ? all.filter(i => days[i][0].slice(0, 7) === months[monthAt]) : all.slice(winFrom, winFrom + WEEK_LEN); };
      const planCols = () => `<colgroup><col class="pg-name-col">${visIdx().map(i => { const [date, wd] = days[i]; return `<col class="${date === today ? 'is-today' : ''}${wd === '日' ? ' is-off pg-off-col' : ''}">`; }).join('')}</colgroup>`;
      // 列の幅を決めるために、表全体の幅も数えておく（日曜は細い）
      const planWidth = () => { const v = visIdx().map(i => days[i]); return `calc(var(--pg-name) + var(--pg-day) * ${v.filter(d => d[1] !== '日').length} + var(--pg-off) * ${v.filter(d => d[1] === '日').length})`; };
      const tableAttr = () => merged() || mode === 'sites' ? 'style="width:100%"' : `style="width:${planWidth()}"`;
      const tableKind = () => span === 'month' ? ' pg-month' : viewMode === 'view' || mode === 'sites' ? ' pg-view' : ' pg-week';
      // 開いたら今日の列が見える位置へ
      const showToday = () => {
        if (span === 'month' || !isNarrow()) { const b = area.querySelector('.pg-scroll'); if (b) b.scrollLeft = 0; return; }
        const box = area.querySelector('.pg-scroll'), th = area.querySelector('.pg-day-head.is-today'), first = area.querySelector('.pg-corner');
        if (box && th && first) { box.scrollLeft = 0; box.scrollLeft = Math.max(0, th.getBoundingClientRect().left - first.getBoundingClientRect().right - 8); }
      };
      const planHead = first =>`<thead><tr><th scope="col" class="pg-corner">${esc(first)}</th>${visIdx().map(i => days[i]).map(([date, wd]) => `<th scope="col" class="pg-day-head${date === today ? ' is-today' : ''}${wd === '日' ? ' is-off' : ''}${wd === '土' ? ' is-sat' : ''}"><span class="pg-wd">${wd}</span><span class="pg-date">${span === 'month' ? Number(date.slice(8)) : `${Number(date.slice(5, 7))}/${Number(date.slice(8))}`}</span></th>`).join('')}</tr></thead>`;
      const avatar = name => `<span class="pg-avatar" aria-hidden="true">${esc(/^[0-9０-９]+$/.test(name) || !name ? '協' : name[0])}</span>`;
      // 会社で絞っても、その会社の現場に入っている協力会社や応援の人は出す
      const rowsIn = planRows.filter(r => !companySel.value || GROUP[r[0]] === companySel.value || r[2].some(x => x && findProject(x)?.company === companySel.value));
      const assigned = (r, i) => r[2][i] ? [r[2][i], ...(r[3]?.[i] ? [r[3][i]] : [])] : (r[3]?.[i] ? [r[3][i]] : []);
      // 現場ごとの色。同じ現場はどの画面でも同じ色。赤はエラーの色なので使わない
      const HUES = ['blue', 'green', 'orange', 'purple', 'cyan', 'magenta', 'yellow', 'lime', 'light-blue'];
      const allSites = [...new Set(planRows.flatMap(r => r[2]).filter(Boolean))];
      const siteColor = site => {
        if (site === '加工') return '--site-bg:var(--color-neutral-solid-gray-100);--site-line:var(--color-neutral-solid-gray-600)';
        const at = allSites.filter(s => s !== '加工').indexOf(site);
        // 編集で新しく入った現場は、名前から色を決める
        const hue = HUES[(at >= 0 ? at : [...site].reduce((t, c) => t + c.charCodeAt(0), 0)) % HUES.length];
        return `--site-bg:var(--color-primitive-${hue}-100);--site-line:var(--color-primitive-${hue}-600)`;
      };
      // 同じ名字の人がいれば、下の名前の1文字を足す
      const short = name => {
        const [family, given = ''] = name.split(/\s+/);
        const same = planRows.filter(r => (r[1] || '').split(/\s+/)[0] === family).length > 1;
        return same && given ? `${family}(${given[0]})` : family;
      };
      // 職長：画面で選んだ人を優先。なければ、その現場のいちばん新しい出面の職長
      let foremen = {};
      try { foremen = JSON.parse(store.get('planForeman')) || {}; } catch { foremen = {}; }
      const LOG = window.FOREMAN_LOG || [];
      const OWN = ['白石工業', '中嶋板金', '山下板金'];
      const sameName = (name, fm) => { const [family, given = ''] = name.split(/\s+/); return fm === family || fm === `${family}(${given[0] || ''})`; };
      // 職長の自動判定。上から順に見る
      // 1 画面で選んだ人 → 2 その日の報告の職長 → 3 それ以前の報告の職長 → 4 その現場に配置が多い自社の人（仮）
      // どれも、その日にその現場に配置されている人だけを選ぶ。加工に職長は置かない
      const foremanCache = new Map();
      const foremanOf = (site, i) => {
        const key = `${site}|${i}|${foremen[site] || ''}`;
        if (foremanCache.has(key)) return foremanCache.get(key);
        const here = planRows.filter(r => r[2][i] === site && r[1] && !/^[0-9０-９]+$/.test(r[1]));
        const date = days[i][0];
        let result = null;
        if (site !== '加工') {
          if (foremen[site]) {
            result = foremen[site] === '（なし）' ? { none: true } : (here.some(r => r[1] === foremen[site]) ? { name: foremen[site], source: '指定' } : null);
          }
          const pick = rows => { for (const [, , fm] of rows) { const r = here.find(x => sameName(x[1], fm)); if (r) return r[1]; } return ''; };
          if (!result) { const n = pick(LOG.filter(l => l[1] === site && l[0] === date)); if (n) result = { name: n, source: 'その日の報告' }; }
          if (!result) { const n = pick(LOG.filter(l => l[1] === site && l[0] < date)); if (n) result = { name: n, source: '前の報告' }; }
          if (!result) {
            const own = here.filter(r => OWN.includes(r[0])).map(r => ({ name: r[1], d: r[2].filter(s => s === site).length })).sort((a, b) => b.d - a.d)[0];
            if (own) result = { name: own.name, source: '配置から仮', guess: true };
          }
          if (result?.none) result = null;
        }
        foremanCache.set(key, result);
        return result;
      };
      const isForeman = (site, name, i) => foremanOf(site, i)?.name === name;
      const fmMark = (site, i) => { const f = foremanOf(site, i); return f?.guess ? '<b class="fm-mark guess" title="配置から自動で仮に判定">職長</b>' : `<b class="fm-mark" title="${esc(f?.source || '')}">職長</b>`; };
      // その日その現場にいる人。職長を先頭に、番号だけの協力会社は「望 3人」とまとめる
      const peopleAt = (site, i) => {
        const named = [], grouped = new Map();
        rowsIn.filter(r => r[2][i] === site).forEach(r => {
          if (!r[1] || /^[0-9０-９]+$/.test(r[1])) grouped.set(r[0], (grouped.get(r[0]) || 0) + 1);
          else named.push({ company: r[0], name: r[1], foreman: isForeman(site, r[1], i) });
        });
        named.sort((a, b) => b.foreman - a.foreman);
        return { named, grouped: [...grouped] };
      };
      const namesText = (site, i) => {
        const { named, grouped } = peopleAt(site, i);
        return [...named.map(x => short(x.name)), ...grouped.map(([c, n]) => `${c} ${n}人`)].join('、');
      };
      const namesHtml = (site, i) => {
        const { named, grouped } = peopleAt(site, i);
        return [...named.map(x => esc(short(x.name))), ...grouped.map(([c, n]) => esc(`${c} ${n}人`))].join('、');
      };
      const draw = () => {
        markTabs('pmode', mode);
        foremanCache.clear();
        const n = planChangeCount(), ebar = document.getElementById('plan-edit-bar');
        ebar.hidden = !n;
        ebar.innerHTML = n ? `<span>変更 ${n}マス（配置表は未反映）</span><span class="edit-actions">${planUndo.length ? button('元に戻す', 'id="plan-undo"', 'text', 'xs') : ''}${button('すべて戻す', 'id="plan-reset"', 'text', 'xs')}</span>` : '';
        const q = document.getElementById('q').value;
        const showNames = document.getElementById('plan-names').checked;
        document.getElementById('plan-names-field').hidden = mode !== 'sites';
        document.getElementById('plan-day-field').hidden = mode !== 'day';
        document.getElementById('plan-span-field').hidden = mode === 'day';
        const modeSeg = document.getElementById('plan-mode-seg');
        modeSeg.hidden = true;   // 「見る／編集」は出さない（2026-12-23）
        modeSeg.querySelectorAll('[data-viewmode]').forEach(b => { const on = b.dataset.viewmode === (mode === 'people' ? viewMode : 'view'); b.classList.toggle('is-on', on); b.setAttribute('aria-pressed', String(on)); });
        document.querySelector('.fm-legend')?.toggleAttribute('hidden', span === 'month' || mode !== 'people');
        document.querySelectorAll('[data-span]').forEach(b => { const on = b.dataset.span === span; b.classList.toggle('is-on', on); b.setAttribute('aria-pressed', String(on)); });
        document.querySelectorAll('#plan-nav [data-shift]').forEach(b => {
          const d = Number(b.dataset.shift), month = span === 'month';
          if (d) b.setAttribute('aria-label', month ? (d < 0 ? '前の月へ' : '次の月へ') : (d < 0 ? '1週間前へ' : '1週間先へ'));
          b.disabled = month && !!d && !months[monthAt + Math.sign(d)];
          b.style.opacity = b.disabled ? '.35' : '';
        });
        { const v = visIdx(), md = x => `${Number(days[x][0].slice(5, 7))}/${Number(days[x][0].slice(8))}`; document.getElementById('plan-range').textContent = !v.length ? '' : span === 'month' ? `${Number(months[monthAt].slice(0, 4))}年${Number(months[monthAt].slice(5))}月` : `${md(v[0])}〜${md(v[v.length - 1])}`; }
        if (mode === 'day') {
          const i = dayIdx;
          document.querySelectorAll('[data-day]').forEach(b => { const on = Number(b.dataset.day) === i; b.classList.toggle('is-on', on); if (on) { b.setAttribute('aria-current', 'true'); b.scrollIntoView({ block: 'nearest', inline: 'center' }); } else b.removeAttribute('aria-current'); });
          const sites =[...new Set(rowsIn.map(r => r[2][i]).filter(Boolean))]
            .map(site => ({ site, n: rowsIn.filter(r => r[2][i] === site).length, ...peopleAt(site, i), project: M.projects.find(p => p.site === site) }))
            .filter(x => hit(q, x.site, x.named.map(p => `${p.name} ${p.company}`).join(' '), x.grouped.map(g => g[0]).join(' ')))
            .sort((a, b) => b.n - a.n);
          const off = rowsIn.filter(r => !r[2][i]).length;
          area._sort = undefined;
          area.innerHTML = sites.length ? `<div class="table-bar"><span>${sites.length}現場、${sites.reduce((t, s) => t + s.n, 0)}人。配置なし ${off}人</span></div>
            <div class="plan-board">${sites.map(s => `<section class="plan-site" style="${siteColor(s.site)}"><header><h2>${s.project ? link(`#/projects/${s.project.code}/summary`, s.site) : esc(s.site)}</h2><b>${s.n}人</b></header>
              ${s.named.some(p => p.foreman) || s.site === '加工' ? '' : '<p class="fm-none">職長：判定できません（名前の「職長にする」で選べます）</p>'}
              <ul>${s.named.map(p => `<li class="${p.foreman ? 'is-fm' : ''}"><span class="pg-person">${avatar(p.name)}<span class="pg-person-name" title="${esc(p.name)}">${esc(p.name)}</span>${p.foreman ? fmMark(s.site, i) : ''}</span><span class="fm-right"><small>${esc(p.company)}</small><button type="button" class="fm-btn" data-foreman="${esc(s.site)}" data-name="${esc(p.name)}" aria-label="${esc(p.name)}を${esc(s.site)}の職長${p.foreman ? 'から外す' : 'にする'}">${p.foreman ? '外す' : '職長にする'}</button></span></li>`).join('')}${s.grouped.map(([c, n]) => `<li><span class="pg-person">${avatar('')}<span class="pg-person-name">${esc(c)}</span></span><span class="fm-right"><small>${n}人</small></span></li>`).join('')}</ul></section>`).join('')}</div>`
            : '<p class="empty">この日の配置はありません。</p>';
          live.textContent = `${sites.length}現場`;
          return;
        }
        if (mode === 'people') {
          const rows = rowsIn.filter(r => hit(q, r[0], r[1], ...r[2]));
          // 縦に見てその日の配置が読めるように、1日ずつ独立させる
          const segments = r => {
            const out = [];
            const keyOf = i => { const site = r[2][i], [main, note] = assigned(r, i), f = site && isForeman(site, r[1], i) ? (foremanOf(site, i).guess ? 'g' : 'f') : ''; return main ? `${site}|${main}|${note || ''}|${f}` : ''; };
            const v = visIdx(), end = v[v.length - 1] + 1;
            for (let i = v[0]; i < end;) {
              let j = i + 1;
              // 月間だけ同じ現場の続きをつなげて、長期の流れが見えるようにする。2週間は1日ずつ（つなげないほうが見やすい 12/17）
              if (span === 'month') { const main = assigned(r, i)[0]; while (main && j < end && assigned(r, j)[0] === main) j++; }
              out.push({ from: i, span: j - i, site: r[2][i], parts: assigned(r, i), foreman: r[2][i] && isForeman(r[2][i], r[1], i) });
              i = j;
            }
            return out;
          };
          // マスは全部ボタン。押すと現場を選べる。バーは運べて、右端の丸で右へ伸ばせる
          const bar = (r, s) => {
            const [main, note] = s.parts, ri = planRows.indexOf(r), i = s.from, who = r[1] || r[0];
            const attrs = `data-r="${ri}" data-d="${i}"`, label = `${days[i][0].slice(5).replace('-', '/')} ${who}`;
            const changed = planChanged(ri, i) ? ' is-changed' : '';
            if (merged()) return `<td class="pg-cell" colspan="${s.span}">${main ? `<span class="pg-bar${s.site ? '' : ' ghost'}${s.span === 1 ? ' is-short' : ''}" style="${s.site ? siteColor(s.site) : ''}" title="${esc(`${main}${s.span > 1 ? ` ${s.span}日` : ''}`)}"><span class="pg-bar-text">${esc(main)}</span>${note && span !== 'month' ? `<small>${esc(note)}</small>` : ''}${s.foreman && s.site && span !== 'month' ? fmMark(s.site, s.from).replace('>職長<', ' aria-label="職長">職<') : ''}</span>` : ''}</td>`;
            if (!main) return `<td class="pg-cell" ${attrs}><button type="button" class="pg-empty${changed}" data-cell aria-label="${esc(label)} 配置を足す"></button></td>`;
            if (!s.site) return `<td class="pg-cell" ${attrs}><button type="button" class="pg-bar ghost${changed}" data-cell title="${esc(main)}" aria-label="${esc(label)} ${esc(main)}">${esc(main)}</button></td>`;
            return `<td class="pg-cell" ${attrs}><button type="button" class="pg-bar${changed}" data-cell data-drag-bar style="${siteColor(s.site)}" title="${esc(`${s.foreman ? '職長 ／ ' : ''}${main}${note ? ` ／ ${note}` : ''}`)}" aria-label="${esc(label)} ${esc(main)}">${s.foreman ? fmMark(s.site, s.from).replace('>職長<', ' aria-label="職長">職<') : ''}<span class="pg-bar-text">${esc(main)}</span>${note ? `<small>${esc(note)}</small>` : ''}<i class="pg-fill" data-fill aria-hidden="true"></i></button></td>`;
          };
          const groups = new Map();
          rows.forEach(r => { if (!groups.has(r[0])) groups.set(r[0], []); groups.get(r[0]).push(r); });
          planCsv = { name: '人員配置_人ごと', rows: [['会社', '名前', ...days.map(dayLabel)], ...rows.map(r => [r[0], r[1] || '（名前なし）', ...days.map((_, i) => assigned(r, i).join(' / '))])] };
          area._sort = undefined;
          area.innerHTML = rows.length ? `${planBar(`${rows.length}人`)}
            <div class="pg-scroll" tabindex="0" role="region" aria-label="人ごとの配置"><table class="pg-table${tableKind()}" ${tableAttr()}>${planCols()}${planHead('名前')}
              ${[...groups].map(([company, list]) => `<tbody><tr class="pg-group"><th scope="rowgroup"><span>${esc(company)}<small>${list.length}人</small></span></th>${visIdx().map(i => days[i]).map(([date, wd]) => `<td class="${date === today ? 'is-today' : ''}${wd === '日' ? ' is-off' : ''}"></td>`).join('')}</tr>
                ${list.map(r => `<tr><th scope="row" class="pg-name">${avatar(r[1])}<span>${esc(r[1] || '（名前なし）')}</span></th>${segments(r).map(s => bar(r, s)).join('')}</tr>`).join('')}</tbody>`).join('')}
            </table></div>` : '<p class="empty">該当するものはありません</p>';
          live.textContent = `${rows.length}人`;
          showToday();
          return;
        }
        const map = new Map();
        rowsIn.forEach(r => r[2].forEach((s, i) => { if (!s) return; if (!map.has(s)) map.set(s, { site: s, n: days.map(() => 0) }); map.get(s).n[i]++; }));
        const rows = [...map.values()].filter(x => hit(q, x.site, days.map((_, i) => namesText(x.site, i)).join(' '))).map(x => ({ ...x, total: x.n.reduce((a, b) => a + b, 0), project: M.projects.find(p => p.site === x.site) }));
        rows.sort((a, b) => b.total - a.total);
        planCsv = { name: '人員配置_現場ごと', rows: [['現場', '延べ（人）', ...days.map(dayLabel)], ...rows.map(x => [x.site, x.total, ...days.map((_, i) => x.n[i] ? `${x.n[i]}人 ${namesText(x.site, i)}` : '')])] };
        area._sort = undefined;
        const dayTotal = i => rows.reduce((a, x) => a + x.n[i], 0);
        // 延べ人数は、表に見えている日だけを足す（携帯の人員配置と同じ数え方）
        const seen = visIdx(), seenTotal = x => seen.reduce((a, i) => a + x.n[i], 0);
        const seenLabel = span === 'month' && months.length ? `${Number(months[monthAt].slice(5))}月` : 'この2週間';
        // 見えている期間に配置のある現場だけを、多い順に出す
        const shown = rows.filter(x => seenTotal(x)).sort((a, b) => seenTotal(b) - seenTotal(a));
        // 人員配置表の上の段（現場×日の人数）と同じ見方。1日ずつのマスに人数と、その日の人の名前
        const maxTotal = Math.max(1, ...seen.map(dayTotal));
        // 現場ごとの表は、出ている順に色を配る（色の数より現場が多いと同じ色が並ぶため）
        const RUN_COLORS = ['#2563eb', '#059669', '#ea580c', '#7c3aed', '#0891b2', '#c026d3', '#ca8a04', '#65a30d', '#4f46e5', '#0d9488', '#b45309', '#db2777', '#0284c7', '#16a34a', '#9333ea', '#a16207'];
        const runOrder = shown.filter(x => x.site !== '加工').map(x => x.site);
        const siteColor = site => site === '加工' ? '--site-line:#6b7280' : `--site-line:${RUN_COLORS[Math.max(0, runOrder.indexOf(site)) % RUN_COLORS.length]}`;
        const runCells = x => seen.map(d => x.n[d]
          ? `<td class="pg-cell"><div class="pg-day-card" style="${siteColor(x.site)}"><button type="button" class="pg-run-day" data-goday="${d}" title="${esc(`${dayLabel(days[d])} ${x.n[d]}人：${namesText(x.site, d)}`)}" aria-label="${esc(`${dayLabel(days[d])} ${x.site} ${x.n[d]}人。押すとこの日の現場を開く`)}"><b>${num(x.n[d])}</b><small>人</small></button>${showNames && span !== 'month' ? `<p>${namesHtml(x.site, d)}</p>` : ''}</div></td>`
          : '<td class="pg-cell"></td>').join('');
        area.innerHTML = shown.length ? `${planBar(`${shown.length}現場、${seenLabel} 延べ${num(rows.reduce((a, x) => a + seenTotal(x), 0))}人`)}
          <div class="pg-scroll" tabindex="0" role="region" aria-label="現場ごとの配置"><table class="pg-table pg-sites pg-runs${showNames && span !== 'month' ? '' : ' pg-compact'}${tableKind()}" ${tableAttr()}>${planCols()}${planHead('現場')}
            <tbody><tr class="pg-sum"><th scope="row" class="pg-name">合計</th>${seen.map(i => `<td>${dayTotal(i) ? `<span class="pg-tot"><span>${num(dayTotal(i))}<small>人</small></span><i style="width:${Math.round(dayTotal(i) / maxTotal * 100)}%"></i></span>` : ''}</td>`).join('')}</tr>
            ${shown.map(x => `<tr><th scope="row" class="pg-name pg-site-name" style="${siteColor(x.site)}"><i class="pg-dot" aria-hidden="true"></i><span>${x.project ? link(`#/projects/${x.project.code}/summary`, x.site) : esc(x.site)}<small><span style="white-space:nowrap">延べ${num(seenTotal(x))}人</span>・${seen.filter(i => x.n[i]).length}日</small></span></th>
              ${runCells(x)}</tr>`).join('')}</tbody>
          </table></div>` : '<p class="empty">該当するものはありません</p>';
        live.textContent = `${shown.length}現場`;
        showToday();
      };
      document.querySelectorAll('[data-pmode]').forEach(b => b.addEventListener('click', () => { mode = b.dataset.pmode; store.set('planMode', mode); area._sort = undefined; draw(); }));
      // 現場ごとの人数を押すと、その日の「日ごとの現場」を開く
      area.addEventListener('click', e => { const b = e.target.closest('[data-goday]'); if (!b) return; dayIdx = Number(b.dataset.goday); mode = 'day'; store.set('planMode', mode); draw(); window.scrollTo({ top: 0 }); });
      document.querySelectorAll('[data-span]').forEach(b => b.addEventListener('click', () => { span = b.dataset.span; store.set('planSpan', span); if (span === 'month' && !isNarrow()) viewMode = 'view'; draw(); }));
      document.querySelectorAll('[data-viewmode]').forEach(b => b.addEventListener('click', () => { viewMode = b.dataset.viewmode; store.set('planPcMode', viewMode); if (viewMode === 'edit') { span = 'week'; store.set('planSpan', 'week'); mode = 'people'; store.set('planMode', mode); markTabs('pmode', mode); } draw(); }));
      document.querySelectorAll('[data-shift]').forEach(b => b.addEventListener('click', () => {
        const d = Number(b.dataset.shift), last = Math.max(0, days.length - WEEK_LEN);
        if (span === 'month') monthAt = d ? Math.max(0, Math.min(months.length - 1, monthAt + Math.sign(d))) : Math.max(0, months.indexOf(today.slice(0, 7)));
        else winFrom = d ? Math.max(0, Math.min(last, winFrom + d)) : Math.min(todayIdx, last);
        draw();
      }));
      // 描き直しても、今見ている位置とマスから動かない
      const redrawKeep = focus => {
        const box = area.querySelector('.pg-scroll'), pos = box ? [box.scrollLeft, box.scrollTop] : null;
        draw();
        const nb = area.querySelector('.pg-scroll');
        if (nb && pos) { nb.scrollLeft = pos[0]; nb.scrollTop = pos[1]; }
        if (focus) area.querySelector(`td[data-r="${focus.r}"][data-d="${focus.d}"] [data-cell]`)?.focus({ preventScroll: true });
      };
      const applyCells = (changes, focus, msg) => {
        if (setCells(changes)) { redrawKeep(focus); live.textContent = msg; }
        else if (focus) area.querySelector(`td[data-r="${focus.r}"][data-d="${focus.d}"] [data-cell]`)?.focus({ preventScroll: true });
      };
      document.getElementById('plan-edit-bar').addEventListener('click', e => {
        if (e.target.closest('#plan-undo')) { undoPlan(); redrawKeep(); live.textContent = '元に戻しました'; }
        if (e.target.closest('#plan-reset')) { resetPlan(); redrawKeep(); live.textContent = '変更をすべて戻しました'; }
      });
      // 現場を選ぶ小窓
      const closePicker = () => { document.getElementById('pg-picker')?.remove(); document.removeEventListener('pointerdown', pickerOutside, true); };
      const pickerOutside = e => { if (!e.target.closest('#pg-picker')) closePicker(); };
      window.addEventListener('hashchange', closePicker, { once: true });
      const openPicker = (cellBtn, ri, i) => {
        closePicker();
        const r = planRows[ri], current = r[2][i] || '';
        const used = new Map();
        planRows.forEach(x => x[2].forEach(s => { if (s) used.set(s, (used.get(s) || 0) + 1); }));
        const inPlan = [...used.entries()].sort((a, b) => b[1] - a[1]).map(([s]) => s);
        const nearby = [...new Set([r[2][i - 1], r[2][i + 1]].filter(Boolean))];
        const others = M.projects.filter(p => inCompany(p.company) && ['工事中', '契約確定', '準備中'].includes(p.status) && p.site && !used.has(p.site)).map(p => p.site);
        const box = document.createElement('div');
        box.id = 'pg-picker';
        box.className = 'pg-picker';
        box.setAttribute('role', 'dialog');
        box.setAttribute('aria-label', `${days[i][0].slice(5).replace('-', '/')} ${r[1] || r[0]} の現場を選ぶ`);
        box.innerHTML = `<p class="pg-picker-head"><b>${esc(r[1] || r[0])}</b> ${Number(days[i][0].slice(5, 7))}/${Number(days[i][0].slice(8))}（${esc(days[i][1])}）</p><input type="text" id="pg-picker-q" placeholder="現場名を探す、または入力" aria-label="現場名" autocomplete="off"><div class="pg-picker-list" id="pg-picker-list"></div>`;
        document.body.append(box);
        const rect = cellBtn.getBoundingClientRect();
        box.style.left = `${Math.max(8, Math.min(rect.left, innerWidth - box.offsetWidth - 8))}px`;
        box.style.top = `${rect.bottom + box.offsetHeight + 8 > innerHeight ? Math.max(8, rect.top - box.offsetHeight - 4) : rect.bottom + 4}px`;
        const input = box.querySelector('input'), list = box.querySelector('#pg-picker-list');
        const choose = site => {
          closePicker();
          applyCells([{ r: ri, d: i, site }], { r: ri, d: i }, site ? `${r[1] || r[0]}を${site}に配置しました` : `${r[1] || r[0]}の配置を外しました`);
        };
        let active = 0;
        const drawList = () => {
          const t = normalizeSite(input.value);
          const match = s => !t || normalizeSite(s).includes(t);
          const groups = [['前後の日', nearby.filter(match)], ['配置表の現場', inPlan.filter(s => match(s) && !nearby.includes(s))], ['工事中などの現場', others.filter(match)]].filter(g => g[1].length);
          const typed = input.value.trim();
          const exact = typed && [...inPlan, ...others].some(s => normalizeSite(s) === t);
          list.innerHTML = groups.map(([g, items]) => `<p class="pg-picker-group">${esc(g)}</p>${items.map(s => `<button type="button" class="pg-opt${s === current ? ' is-current' : ''}" data-site="${esc(s)}" style="${siteColor(s)}"><i class="pg-dot"></i>${esc(s)}</button>`).join('')}`).join('')
            + (typed && !exact ? `<button type="button" class="pg-opt" data-site="${esc(typed)}">「${esc(typed)}」で入れる</button>` : '')
            + (current ? '<button type="button" class="pg-opt pg-clear" data-site="">配置を外す</button>' : '');
          active = 0;
          markActive();
        };
        const opts = () => [...list.querySelectorAll('.pg-opt')];
        const markActive = () => opts().forEach((o, n) => { o.classList.toggle('is-active', n === active); if (n === active) o.scrollIntoView({ block: 'nearest' }); });
        input.addEventListener('input', drawList);
        list.addEventListener('click', e => { const o = e.target.closest('[data-site]'); if (o) choose(o.dataset.site); });
        box.addEventListener('keydown', e => {
          if (e.isComposing) return;
          if (e.key === 'Escape') { e.preventDefault(); closePicker(); cellBtn.isConnected && cellBtn.focus({ preventScroll: true }); }
          if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); const n = opts().length; if (n) { active = (active + (e.key === 'ArrowDown' ? 1 : -1) + n) % n; markActive(); } }
          if (e.key === 'Enter') { e.preventDefault(); const o = opts()[active]; if (o) choose(o.dataset.site); }
        });
        drawList();
        document.addEventListener('pointerdown', pickerOutside, true);
        input.focus();
      };
      const normalizeSite = t => String(t ?? '').normalize('NFKC').toLowerCase().replace(/\s/g, '');
      // 押したまま運ぶ（別のマスへ移す）。Ctrl を押しながらならコピー。右端の丸は右へ伸ばす（日曜は飛ばす）
      let pgDrag = null, pgJustDragged = false;
      const cellAt = (x, y) => document.elementFromPoint(x, y)?.closest?.('td[data-r]') || null;
      const clearMarks = () => area.querySelectorAll('.pg-drop, .pg-fill-range').forEach(td => td.classList.remove('pg-drop', 'pg-fill-range'));
      const fillRange = (from, to) => { const out = []; for (let i = Math.min(from, to); i <= Math.max(from, to); i++) if (i !== from && days[i][1] !== '日') out.push(i); return out; };
      const pgMove = e => {
        if (!pgDrag || e.pointerId !== pgDrag.id) return;
        pgDrag.x = e.clientX; pgDrag.y = e.clientY;
        if (!pgDrag.on) {
          if (Math.hypot(e.clientX - pgDrag.sx, e.clientY - pgDrag.sy) < 6) return;
          pgDrag.on = true;
          document.body.classList.add('b-dragging');
          if (!pgDrag.fill) {
            const g = pgDrag.el.cloneNode(true);
            g.classList.add('pg-ghost');
            g.style.width = `${pgDrag.el.offsetWidth}px`;
            g.removeAttribute('data-cell');
            document.body.append(g);
            pgDrag.ghost = g;
            pgDrag.el.classList.add('pg-lifted');
          }
          // 端にしばらく置いたときだけ動かす。短く運ぶ途中で表が勝手に動かないように
          const me = pgDrag;
          const tick = () => {
            if (pgDrag !== me || !me.on) return;
            const box = area.querySelector('.pg-scroll'), b = box.getBoundingClientRect(), edge = 48;
            const name = area.querySelector('.pg-corner')?.getBoundingClientRect().right ?? b.left;
            const head = area.querySelector('.pg-corner')?.getBoundingClientRect().bottom ?? b.top;
            const dx = me.x > b.right - edge && me.x <= b.right ? 1 : me.x < name + edge && me.x >= b.left ? -1 : 0;
            const dy = me.y > b.bottom - edge && me.y <= b.bottom ? 1 : me.y < head + edge && me.y >= b.top ? -1 : 0;
            if (dx || dy) {
              me.edgeSince = me.edgeSince || performance.now();
              if (performance.now() - me.edgeSince > 350) { box.scrollLeft += dx * 12; box.scrollTop += dy * 10; }
            } else me.edgeSince = 0;
            pgPlace();
            me.raf = requestAnimationFrame(tick);
          };
          pgDrag.raf = requestAnimationFrame(tick);
        }
        pgPlace();
      };
      const pgPlace = () => {
        if (!pgDrag?.on) return;
        if (pgDrag.ghost) pgDrag.ghost.style.transform = `translate(${pgDrag.x + 8}px, ${pgDrag.y + 8}px)`;
        clearMarks();
        const td = cellAt(pgDrag.x, pgDrag.y);
        pgDrag.target = td;
        if (!td) return;
        if (pgDrag.fill) {
          const row = area.querySelector(`td[data-r="${pgDrag.r}"]`)?.parentElement;
          fillRange(pgDrag.d, Number(td.dataset.d)).forEach(i => row?.querySelector(`td[data-d="${i}"]`)?.classList.add('pg-fill-range'));
        } else if (!(Number(td.dataset.r) === pgDrag.r && Number(td.dataset.d) === pgDrag.d)) td.classList.add('pg-drop');
      };
      const pgEnd = (e, drop) => {
        if (!pgDrag || (e && e.pointerId !== pgDrag.id)) return;
        const dr = pgDrag;
        pgDrag = null;
        document.removeEventListener('pointermove', pgMove);
        document.removeEventListener('pointerup', pgUp);
        document.removeEventListener('pointercancel', pgCancel);
        document.removeEventListener('keydown', pgKey, true);
        cancelAnimationFrame(dr.raf);
        dr.ghost?.remove();
        dr.el.classList.remove('pg-lifted');
        document.body.classList.remove('b-dragging');
        clearMarks();
        if (!dr.on) return;
        pgJustDragged = true;
        setTimeout(() => { pgJustDragged = false; }, 60);
        if (!drop || !dr.target) return;
        const tr = Number(dr.target.dataset.r), td = Number(dr.target.dataset.d), site = planRows[dr.r][2][dr.d];
        if (dr.fill) {
          const list = fillRange(dr.d, td).map(i => ({ r: dr.r, d: i, site }));
          applyCells(list, { r: dr.r, d: dr.d }, `${site}を${list.length}日に広げました`);
        } else if (tr !== dr.r || td !== dr.d) {
          const copy = e && (e.ctrlKey || e.metaKey);
          applyCells(copy ? [{ r: tr, d: td, site }] : [{ r: dr.r, d: dr.d, site: '' }, { r: tr, d: td, site }], { r: tr, d: td }, copy ? `${site}をコピーしました` : `${site}を移しました`);
        }
      };
      const pgUp = e => pgEnd(e, true);
      const pgCancel = e => pgEnd(e, false);
      const pgKey = e => { if (e.key === 'Escape' && pgDrag?.on) { e.preventDefault(); e.stopPropagation(); pgEnd(null, false); live.textContent = '運ぶのをやめました'; } };
      area.addEventListener('pointerdown', e => {
        const b = e.target.closest('[data-drag-bar]');
        if (!b || e.button !== 0 || e.pointerType === 'touch') return;
        const td = b.closest('td');
        pgDrag = { el: b, id: e.pointerId, r: Number(td.dataset.r), d: Number(td.dataset.d), sx: e.clientX, sy: e.clientY, x: e.clientX, y: e.clientY, fill: !!e.target.closest('[data-fill]') };
        document.addEventListener('pointermove', pgMove);
        document.addEventListener('pointerup', pgUp);
        document.addEventListener('pointercancel', pgCancel);
        document.addEventListener('keydown', pgKey, true);
      });
      area.addEventListener('dragstart', e => { if (e.target.closest?.('.pg-table')) e.preventDefault(); });
      // キーボード：矢印で移動、Enter で選ぶ、Delete で外す、Ctrl+C と Ctrl+V、Ctrl+Z で戻す
      // 範囲の選択：Shift＋矢印か Shift＋クリック。行は画面の並びで数える
      const visibleRows = () => [...area.querySelectorAll('tbody tr')].map(t => t.querySelector('td[data-r]')).filter(Boolean).map(td => Number(td.dataset.r));
      let sel = null; // { a: 始まりの行, d0: 始まりの日, b: 終わりの行, d1: 終わりの日 }（行は planRows の番号）
      const selCells = () => {
        if (!sel) return null;
        const rows = visibleRows(), p = rows.indexOf(sel.a), q = rows.indexOf(sel.b);
        if (p < 0 || q < 0) return null;
        const list = rows.slice(Math.min(p, q), Math.max(p, q) + 1), from = Math.min(sel.d0, sel.d1), to = Math.max(sel.d0, sel.d1);
        return { rows: list, from, to };
      };
      const markSel = () => {
        area.querySelectorAll('.pg-sel').forEach(td => td.classList.remove('pg-sel'));
        const c = selCells(), n = c ? c.rows.length * (c.to - c.from + 1) : 0;
        if (c) c.rows.forEach(r => { for (let d = c.from; d <= c.to; d++) area.querySelector(`td[data-r="${r}"][data-d="${d}"]`)?.classList.add('pg-sel'); });
        // 2マス以上を選んだら、下に操作のバーを出す
        let bar = document.getElementById('pg-sel-bar');
        if (n < 2) { bar?.remove(); return; }
        if (!bar) {
          bar = document.createElement('div');
          bar.id = 'pg-sel-bar';
          bar.className = 'pg-sel-bar';
          bar.setAttribute('role', 'toolbar');
          bar.setAttribute('aria-label', '選んだマスの操作');
          document.body.append(bar);
          bar.addEventListener('pointerdown', e => e.stopPropagation());
          bar.addEventListener('click', e => {
            const a = e.target.closest('[data-act]')?.dataset.act, cell = selAnchorTd();
            if (!a) return;
            if (a === 'copy') copyCells(cell);
            if (a === 'paste') pasteFromClip(cell);
            if (a === 'clear') clearCells(cell);
            if (a === 'close') clearSel();
          });
          window.addEventListener('hashchange', () => document.getElementById('pg-sel-bar')?.remove(), { once: true });
        }
        bar.innerHTML = `<b>${n}マス</b><button type="button" data-act="copy">コピー</button><button type="button" data-act="paste">貼り付け</button><button type="button" data-act="clear">クリア</button><button type="button" data-act="close" aria-label="選択をやめる">×</button>`;
      };
      const selAnchorTd = () => { const c = selCells(); return c ? area.querySelector(`td[data-r="${c.rows[0]}"][data-d="${c.from}"]`) : null; };
      const extendSel = (ar, ad, br, bd) => { sel = { a: sel ? sel.a : ar, d0: sel ? sel.d0 : ad, b: br, d1: bd }; markSel(); };
      const clearSel = () => { sel = null; markSel(); };
      const targetRange = cellTd => {
        const c = selCells();
        if (c && (c.rows.length > 1 || c.from !== c.to)) return c;
        const r = Number(cellTd.dataset.r), d = Number(cellTd.dataset.d);
        return { rows: [r], from: d, to: d };
      };
      // コピーと貼り付け：ブラウザの標準の仕組みを使う。タブ区切りなのでスプシや Excel とそのまま行き来できる
      // 画面の中のコピーも持っておく。ブラウザの貼り付けが届かないときや、ボタンから貼るときに使う
      let planClip = null, pasteTimer = 0;
      const cellsText = c => c.rows.map(r => { const out = []; for (let d = c.from; d <= c.to; d++) out.push(planRows[r][2][d] || ''); return out.join('\t'); }).join('\n');
      const flash = msg => {
        live.textContent = msg;
        let t = document.getElementById('pg-toast');
        if (!t) { t = document.createElement('div'); t.id = 'pg-toast'; t.className = 'pg-toast'; t.setAttribute('aria-hidden', 'true'); document.body.append(t); }
        t.textContent = msg;
        clearTimeout(t._h);
        t._h = setTimeout(() => t.remove(), 1600);
      };
      const copyCells = td => {
        const c = targetRange(td), text = cellsText(c);
        planClip = text;
        navigator.clipboard?.writeText(text).catch(() => {});
        flash(`${c.rows.length * (c.to - c.from + 1)}マスをコピーしました`);
        return text;
      };
      const clearCells = td => {
        const c = targetRange(td), list = [];
        c.rows.forEach(r => { for (let d = c.from; d <= c.to; d++) list.push({ r, d, site: '' }); });
        applyCells(list, { r: c.rows[0], d: c.from }, list.length > 1 ? `${list.length}マスをクリアしました` : 'クリアしました');
        markSel();
        flash(list.length > 1 ? `${list.length}マスをクリアしました` : 'クリアしました');
      };
      const pasteFromClip = td => {
        if (planClip == null) { flash('先にコピーしてください'); return; }
        pasteText(td, planClip);
      };
      area.addEventListener('copy', e => {
        const btn = e.target.closest?.('[data-cell]');
        if (!btn) return;
        e.preventDefault();
        e.clipboardData.setData('text/plain', copyCells(btn.closest('td')));
      });
      area.addEventListener('paste', e => {
        const btn = e.target.closest?.('[data-cell]');
        if (!btn) return;
        e.preventDefault();
        clearTimeout(pasteTimer);
        pasteText(btn.closest('td'), e.clipboardData.getData('text/plain'));
      });
      const pasteText = (cellTd, raw) => {
        const text = String(raw ?? '').replace(/\r\n/g, '\n').replace(/\n$/, '');
        const grid = text.split('\n').map(l => l.split('\t').map(v => v.trim()));
        const c = targetRange(cellTd), rows = visibleRows(), start = rows.indexOf(c.rows[0]);
        const changes = [];
        let over = 0;
        if (grid.length === 1 && grid[0].length === 1) {
          // 1つの値は、選んだ範囲の全部へ入れる
          c.rows.forEach(r => { for (let d = c.from; d <= c.to; d++) changes.push({ r, d, site: grid[0][0] }); });
        } else {
          grid.forEach((line, y) => line.forEach((site, x) => {
            const r = rows[start + y], d = c.from + x;
            if (r === undefined || d >= days.length) { over++; return; }
            changes.push({ r, d, site });
          }));
        }
        const focus = { r: c.rows[0], d: c.from };
        const msg = `${changes.length}マスに貼り付けました${over ? `。表からはみ出た${over}マスは入れていません` : ''}`;
        applyCells(changes, focus, msg);
        markSel();
        flash(msg);
      };
      // 右クリックのメニュー
      area.addEventListener('contextmenu', e => {
        const btn = e.target.closest?.('[data-cell]');
        if (!btn) return;
        e.preventDefault();
        const td = btn.closest('td'), r = Number(td.dataset.r), d = Number(td.dataset.d);
        if (!td.classList.contains('pg-sel')) clearSel();
        btn.focus({ preventScroll: true });
        const c = targetRange(td), n = c.rows.length * (c.to - c.from + 1);
        const items = [
          ['コピー', () => copyCells(td)],
          ['貼り付け', () => pasteFromClip(td)],
          [n > 1 ? `クリア（${n}マス）` : 'クリア', () => clearCells(td)],
        ];
        if (n === 1) items.push(['現場を選ぶ', () => openPicker(btn, r, d)]);
        openColMenu(btn, items);
      });
      // 空きマスから引っ張ると範囲を選ぶ
      let pgRange = null;
      area.addEventListener('pointerdown', e => {
        const b = e.target.closest('.pg-empty');
        if (!b || e.button !== 0 || e.pointerType === 'touch' || e.shiftKey) return;
        const td = b.closest('td');
        pgRange = { r: Number(td.dataset.r), d: Number(td.dataset.d), sx: e.clientX, sy: e.clientY, on: false };
        const move = ev => {
          if (!pgRange) return;
          if (!pgRange.on && Math.hypot(ev.clientX - pgRange.sx, ev.clientY - pgRange.sy) < 6) return;
          pgRange.on = true;
          const t = cellAt(ev.clientX, ev.clientY);
          if (t) { sel = { a: pgRange.r, d0: pgRange.d, b: Number(t.dataset.r), d1: Number(t.dataset.d) }; markSel(); }
        };
        const up = () => {
          document.removeEventListener('pointermove', move);
          document.removeEventListener('pointerup', up);
          if (pgRange?.on) { pgJustDragged = true; setTimeout(() => { pgJustDragged = false; }, 60); }
          pgRange = null;
        };
        document.addEventListener('pointermove', move);
        document.addEventListener('pointerup', up);
      });
      area.addEventListener('keydown', e => {
        const btn = e.target.closest?.('[data-cell]');
        if (!btn || e.isComposing) return;
        const td = btn.closest('td'), ri = Number(td.dataset.r), i = Number(td.dataset.d);
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'c') { planClip = cellsText(targetRange(td)); return; }
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'x') { e.preventDefault(); copyCells(td); clearCells(td); return; }
        // ブラウザの貼り付けが届かないときは、画面の中のコピーで貼る
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'v') { clearTimeout(pasteTimer); pasteTimer = setTimeout(() => { if (td.isConnected) pasteFromClip(td); }, 80); return; }
        if (e.key.startsWith('Arrow') && e.shiftKey) {
          e.preventDefault();
          const rows = visibleRows();
          if (!sel) sel = { a: ri, d0: i, b: ri, d1: i };
          const y = rows.indexOf(sel.b) + (e.key === 'ArrowUp' ? -1 : e.key === 'ArrowDown' ? 1 : 0);
          const x = sel.d1 + (e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0);
          if (rows[y] !== undefined && x >= 0 && x < days.length) { sel.b = rows[y]; sel.d1 = x; markSel(); }
          return;
        }
        if (e.key === 'Escape' && sel) { clearSel(); return; }
        if (e.key.startsWith('Arrow')) {
          e.preventDefault();
          clearSel();
          const tr = td.parentElement;
          let next = null;
          if (e.key === 'ArrowLeft') next = tr.querySelector(`td[data-d="${i - 1}"]`);
          if (e.key === 'ArrowRight') next = tr.querySelector(`td[data-d="${i + 1}"]`);
          if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
            const all = [...area.querySelectorAll('td[data-d="' + i + '"]')], at = all.indexOf(td);
            next = all[at + (e.key === 'ArrowUp' ? -1 : 1)];
          }
          next?.querySelector('[data-cell]')?.focus();
          return;
        }
        const site = planRows[ri][2][i] || '';
        if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); clearCells(td); return; }
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); if (undoPlan()) { redrawKeep({ r: ri, d: i }); live.textContent = '元に戻しました'; } }
      });
      document.getElementById('plan-day-field').addEventListener('click', e => {
        const b = e.target.closest('[data-day]');
        if (!b) return;
        dayIdx = Number(b.dataset.day);
        draw();
        document.querySelector(`[data-day="${dayIdx}"]`)?.focus();
      });
      area.addEventListener('click', e => {
        const cell = e.target.closest('[data-cell]');
        if (cell) {
          if (pgJustDragged) { pgJustDragged = false; return; }
          const td = cell.closest('td');
          if (e.shiftKey) {
            // Shift＋クリックは範囲を広げるだけ。始まりは今いるマス
            const cur = document.activeElement?.closest?.('td[data-r]');
            if (!sel && cur && cur !== td) sel = { a: Number(cur.dataset.r), d0: Number(cur.dataset.d), b: Number(cur.dataset.r), d1: Number(cur.dataset.d) };
            extendSel(Number(td.dataset.r), Number(td.dataset.d), Number(td.dataset.r), Number(td.dataset.d));
            return;
          }
          clearSel();
          openPicker(cell, Number(td.dataset.r), Number(td.dataset.d));
          return;
        }
        const z = e.target.closest('[data-pzoom]');
        if (z) {
          const dir = Number(z.dataset.pzoom);
          setTableZoom(dir === 0 ? 100 : tableZoom + dir * 5);
          area.querySelectorAll('.zoom-v').forEach(v => { v.textContent = `${tableZoom}%`; });
          live.textContent = `表の大きさ ${tableZoom}%`;
          return;
        }
        if (e.target.closest('[data-pcsv]')) {
          const safe = v => { let t = String(v ?? ''); if (/^[=+\-@\t\r]/.test(t)) t = `'${t}`; return `"${t.replaceAll('"', '""')}"`; };
          const a = document.createElement('a');
          a.href = URL.createObjectURL(new Blob(['﻿' + planCsv.rows.map(r => r.map(safe).join(',')).join('\r\n')], { type: 'text/csv' }));
          a.download = `${planCsv.name}.csv`;
          a.click();
          setTimeout(() => URL.revokeObjectURL(a.href), 1000);
          return;
        }
        const b = e.target.closest('[data-foreman]');
        if (!b) return;
        const { foreman: site, name } = b.dataset;
        if (isForeman(site, name, dayIdx)) foremen[site] = '（なし）'; else foremen[site] = name;
        store.set('planForeman', JSON.stringify(foremen));
        draw();
        live.textContent = `${site}の職長を変更しました。この画面の中だけの変更です`;
        area.querySelector(`[data-foreman="${CSS.escape(site)}"][data-name="${CSS.escape(name)}"]`)?.focus();
      });
      document.getElementById('plan-names').addEventListener('change', draw);
      document.getElementById('q').addEventListener('input', draw);
      draw();
    },

    alcohol() {
      // 「アルコールチェック履歴」シートの写し。kintone の行は運転前・運転後の欄がないので、12時前を運転前として推定する
      const iso = v => { const m = String(v).match(/(\d{4})\/(\d{1,2})\/(\d{1,2})/); return m ? `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}` : ''; };
      const recs = (window.ALCOHOL || []).map(r => ({ at: r[0], date: iso(r[0]), time: (String(r[0]).split(' ')[1] || '').padStart(5, '0'), phase: r[1], name: r[2], car: r[3], used: r[4], value: Number(r[5]) || 0, drunk: r[6], how: r[7], by: r[8], src: r[9], guess: r[10] === '1' }));
      const now = new Date(), todayISO = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
      const alerts = recs.filter(r => r.value > 0 || r.drunk === '有');
      let mode = store.get('alcoholMode') || 'day';
      if (!['day', 'history', 'people'].includes(mode)) mode = 'day';
      const dates = [...new Set(recs.map(r => r.date))].sort();
      if (!dates.includes(todayISO)) dates.push(todayISO);
      let day = todayISO;
      const dayShort = v => `${Number(v.slice(5, 7))}/${Number(v.slice(8))}`;
      const wd = v => '日月火水木金土'[new Date(`${v}T00:00:00`).getDay()];
      page('アルコール', 'アルコールチェック履歴のシートの写しです。', `
        ${viewTabs([['day', '日ごとの点検'], ['history', '履歴'], ['people', '人ごと']], 'amode', mode)}
        <form class="filters" onsubmit="return false">${searchField('', '運転者・車両')}
          <div id="a-days" class="day-chips" role="group" aria-label="日付">${dates.slice(-21).map(v => `<button type="button" class="day-chip" data-aday="${v}"><small>${wd(v)}</small>${dayShort(v)}</button>`).join('')}</div>
        </form>
        ${alerts.length ? `<div class="al-alert"><b>確かめてほしい記録 ${alerts.length}件</b>${alerts.map(r => `<span>${esc(r.at)} ${esc(r.name)} 数値 ${r.value} mg/L</span>`).join('')}</div>` : ''}
        <div id="area"></div>`);
      const area = document.getElementById('area');
      const valueCell = r => r.value > 0 ? `<b class="al-bad">${r.value}</b>` : '0';
      const mark = list => list.length ? `<span class="al-ok">${list.map(r => esc(r.time)).join('、')}</span>` : '<span class="al-none">なし</span>';
      const draw = () => {
        markTabs('amode', mode);
        const q = document.getElementById('q').value;
        document.getElementById('a-days').hidden = mode !== 'day';
        const shown = recs.filter(r => hit(q, r.name, r.car));
        if (mode === 'history') {
          dataTable(area, { rows: shown, csvName: 'アルコール履歴', sort: { key: 'at', dir: 'desc' }, empty: '該当する記録はありません',
            columns: [
              { key: 'at', label: '確認日時', sortVal: r => `${r.date} ${r.time}` },
              { key: 'phase', label: '前後', html: r => `${esc(r.phase)}${r.guess ? '<small class="al-guess">時刻で推定</small>' : ''}` },
              { key: 'name', label: '運転者' }, { key: 'car', label: '車両' }, { key: 'used', label: '検知器' },
              { key: 'value', label: '数値（mg/L）', num: true, html: valueCell, csv: r => r.value },
              { key: 'by', label: '確認者' }, { key: 'src', label: '元の記録' },
            ] });
          return;
        }
        if (mode === 'people') {
          const map = new Map();
          shown.forEach(r => {
            if (!map.has(r.name)) map.set(r.name, { name: r.name, count: 0, before: 0, after: 0, days: new Map(), last: '', bad: 0 });
            const x = map.get(r.name);
            x.count++; if (r.phase === '運転前') x.before++; else x.after++;
            if (r.value > 0) x.bad++;
            if (`${r.date} ${r.time}` > x.last) x.last = `${r.date} ${r.time}`;
            const dd = x.days.get(r.date) || new Set(); dd.add(r.phase); x.days.set(r.date, dd);
          });
          const rows = [...map.values()].map(x => ({ ...x, oneSide: [...x.days.values()].filter(s => s.size < 2).length, dayCount: x.days.size }));
          dataTable(area, { rows, csvName: 'アルコール_人ごと', sort: { key: 'count', dir: 'desc' }, empty: '該当する記録はありません',
            columns: [
              { key: 'name', label: '運転者' }, { key: 'dayCount', label: '記録した日', num: true }, { key: 'count', label: '回数', num: true },
              { key: 'before', label: '運転前', num: true }, { key: 'after', label: '運転後', num: true },
              { key: 'oneSide', label: '片方だけの日', num: true },
              { key: 'bad', label: '数値あり', num: true, html: x => x.bad ? `<b class="al-bad">${x.bad}</b>` : '—', csv: x => x.bad },
              { key: 'last', label: '最後の記録', html: x => esc(x.last.replaceAll('-', '/')) },
            ] });
          return;
        }
        document.querySelectorAll('[data-aday]').forEach(b => { const on = b.dataset.aday === day; b.classList.toggle('is-on', on); if (on) { b.setAttribute('aria-current', 'true'); b.scrollIntoView({ block: 'nearest', inline: 'center' }); } else b.removeAttribute('aria-current'); });
        const dayRecs = shown.filter(r => r.date === day);
        const i = (M.plan.days || []).findIndex(x => x[0] === day);
        const planned = i >= 0 ? (M.plan.rows || []).filter(r => r[2][i] && ['白石工業', '中嶋板金', '山下板金'].includes(r[0]) && r[1]).map(r => r[1]) : [];
        const names = [...new Set([...dayRecs.map(r => r.name), ...planned.filter(n => hit(q, n))])];
        const rows = names.map(name => { const list = dayRecs.filter(r => r.name === name); return { name, before: list.filter(r => r.phase === '運転前'), after: list.filter(r => r.phase === '運転後'), cars: [...new Set(list.map(r => r.car))].join('、'), value: list.reduce((a, r) => Math.max(a, r.value), 0), planned: planned.includes(name) }; });
        const both = rows.filter(r => r.before.length && r.after.length).length, one = rows.filter(r => !!r.before.length !== !!r.after.length).length, none = rows.filter(r => !r.before.length && !r.after.length).length;
        const state = r => r.value > 0 ? '<span class="al-tag bad">数値あり</span>' : r.before.length && r.after.length ? '<span class="al-tag ok">前後あり</span>' : r.before.length || r.after.length ? '<span class="al-tag one">片方だけ</span>' : '<span class="al-tag">記録なし</span>';
        area.innerHTML = `<div class="table-bar"><span>${dayShort(day)}（${wd(day)}） 前後あり ${both}人、片方だけ ${one}人、記録なし ${none}人</span></div>
          ${rows.length ? `<ul class="al-list">${rows.map(r => `<li><span class="pg-person"><span class="pg-avatar" aria-hidden="true">${esc(r.name[0])}</span><span class="pg-person-name">${esc(r.name)}</span></span>
            <span class="al-col"><small>運転前</small>${mark(r.before)}</span><span class="al-col"><small>運転後</small>${mark(r.after)}</span>
            <span class="al-car">${esc(r.cars)}</span>${state(r)}</li>`).join('')}</ul>` : '<p class="empty">この日の記録も配置もありません</p>'}`;
      };
      document.querySelectorAll('[data-amode]').forEach(b => b.addEventListener('click', () => { mode = b.dataset.amode; store.set('alcoholMode', mode); area._sort = undefined; draw(); }));
      document.getElementById('a-days').addEventListener('click', e => { const b = e.target.closest('[data-aday]'); if (b) { day = b.dataset.aday; draw(); } });
      document.getElementById('q').addEventListener('input', draw);
      draw();
    },

    kintai() {
      const all = (window.KINTAI || []).map(r => ({ date: r[0], wd: r[1], name: r[2], site: r[3], fm: !!r[4], gen: r[5], fac: r[6], holi: !!r[7], late: !!r[8] }));
      if (!all.length && !(M.sb && M.sb.mcp)) return page('勤怠', '', '<p class="empty">勤怠はまだ入っていません。</p>');   // 写しが無くても、月集計は本番から読めるので先へ進む
      const hours = m => `${(m / 60).toFixed(1)}h`;
      const siteName = s => String(s).replace(/（仮称）|新築工事/g, '').replace(/^Landport/, 'LP').replace(/\(.*?\)|（.*?）/g, '');
      const dates = [...new Set(all.map(x => x.date))].sort();
      let mode = ['people', 'days'].includes(store.get('kintaiMode')) ? store.get('kintaiMode') : 'sum', day = dates[dates.length - 1];
      // 勤怠【白石】の「月集計」と同じ並び（社員番号・氏名）。勤怠アプリで入れた分がここに集計される
      const KT_STAFF = [];
      // 2026-12-17 白石さん：入力は GitHub の勤怠画面、集計は「勤怠【白石】v2」（前は針崎さんの古いフォームと 1zB65X7x… の古いシート）
      const KT_FORM = 'https://s-shiraishi-hue.github.io/demen-liff/kintai.html';
      const KT_SHEET = 'https://docs.google.com/spreadsheets/d/1rHrmt-01H-27vg_NEPWD-3ymdkxusf1lTwSisNYSuYU/edit';
      const monthText = dates[0] ? `${Number(dates[0].slice(0, 4))}年${Number(dates[0].slice(5, 7))}月` : `${new Date().getFullYear()}年${new Date().getMonth() + 1}月`;
      page('勤怠', '勤怠アプリで入れた内容が、スプレッドシート「勤怠【白石】v2」の月集計にまとまります。スプレッドシートを読めたときはその中身を、読めないときは仮の中身（10月の試作シートの写し）を出します。', `
        <div class="kt-head"><span class="dads-chip-label" id="kt-chip" data-style="outlined" data-color="gray">仮</span><b id="kt-month">${esc(monthText)}</b><small>白石工業のみ</small></div>
        <p class="kt-links" style="display:flex;flex-wrap:wrap;gap:8px 24px;margin:8px 0 16px"><a class="dads-link" href="${KT_FORM}" target="_blank" rel="noopener">勤怠の入力画面を開く</a><a class="dads-link" href="${KT_SHEET}" target="_blank" rel="noopener">スプレッドシート「勤怠【白石】v2」を開く</a></p>
        <p id="kt-live" aria-live="polite" style="margin:0 0 12px;font-size:.875rem"></p>
        <div class="kb-sum" id="kt-sum"></div>
        ${viewTabs([['sum', '月集計'], ['people', '人ごと'], ['days', '日ごと']], 'ktmode', mode)}
        <div class="day-chips" id="kt-days" role="group" aria-label="日付" hidden>${dates.map(v => { const wd = all.find(x => x.date === v).wd; return `<button type="button" class="day-chip${wd === '日' ? ' is-off' : ''}" data-ktday="${v}"><small>${esc(wd)}</small>${Number(v.slice(8))}</button>`; }).join('')}</div>
        <div id="area"></div>`);
      const area = document.getElementById('area'), total = all.reduce((t, x) => t + x.gen + x.fac, 0);
      const snapTiles = [['出勤のべ', `${all.length}日`], ['残業の合計', hours(total)], ['現場残業', hours(all.reduce((t, x) => t + x.gen, 0))], ['工場残業', hours(all.reduce((t, x) => t + x.fac, 0))], ['休日出勤', `${all.filter(x => x.holi).length}日`], ['遅刻', `${all.filter(x => x.late).length}回`]];
      // スプレッドシート「勤怠【白石】」の月集計を、見ている人の Google Sheets のつなぎで読む。読めたらこちらを出す
      let live = null;
      const liveEl = document.getElementById('kt-live');
      const setHead = on => {
        document.getElementById('kt-chip').textContent = on ? 'スプレッドシート' : '仮';
        document.getElementById('kt-month').textContent = on && live.month ? live.month : monthText;
        document.getElementById('kt-sum').innerHTML = (on ? live.tiles : snapTiles).map(([l, v]) => `<div><span>${esc(l)}</span><b>${esc(v)}</b></div>`).join('');
      };
      const parseLive = payload => {
        const v = payload && payload.values;
        if (!Array.isArray(v)) return null;
        const hi = v.findIndex(r => r && r[0] === '社員番号');
        if (hi < 0) return null;
        const head = v[hi].map(h => String(h ?? ''));
        const body = v.slice(hi + 1).filter(r => r && r[0] != null && r[0] !== '');
        const totalRow = body.find(r => r[0] === '合計');
        const rows = body.filter(r => r[0] !== '合計').map((r, i) => { const o = { order: i }; head.forEach((_, c) => { o['c' + c] = r[c] == null ? '' : String(r[c]); }); return o; });
        const monthRow = v.find(r => r && r[0] === '対象月');
        const cell = name => { const c = head.indexOf(name); return totalRow && c >= 0 && totalRow[c] != null ? String(totalRow[c]) : '—'; };
        return { head, rows, month: monthRow && monthRow[1] ? String(monthRow[1]) : '', tiles: [['出勤のべ', cell('出勤日数') + '日'], ['残業の合計', cell('残業合計(時間)')], ['現場残業', cell('現場残業(分)') + '分'], ['工場残業', cell('工場残業(分)') + '分'], ['休日出勤', cell('休日出勤') + '日'], ['遅刻', cell('遅刻') + '回']] };
      };
      const draw = () => {
        markTabs('ktmode', mode);
        setHead(mode === 'sum' && !!live);
        const chips = document.getElementById('kt-days');
        chips.hidden = mode !== 'days';
        area._sort = undefined;
        if (mode === 'sum' && live) {
          const columns = live.head.map((h, c) => ({ key: 'c' + c, label: h, num: c >= 2 }));
          dataTable(area, { rows: live.rows, csvName: '勤怠_月集計_' + (live.month || 'スプレッドシート'), sort: { key: 'order', dir: 'asc' }, sortColumns: [{ key: 'order' }, ...columns], barNote: 'スプレッドシートの「月集計」をそのまま出しています。', columns });
        } else if (mode === 'sum') {
          const blank = (key, label) => ({ key, label, num: true, html: () => '—', csv: () => '' });
          const rows = KT_STAFF.map(([code, name], i) => { const mine = all.filter(x => x.name === name); const gen = mine.reduce((t, x) => t + x.gen, 0), fac = mine.reduce((t, x) => t + x.fac, 0); return { order: i, code, name, days: mine.length, gen, fac, sum: gen + fac, holi: mine.filter(x => x.holi).length, late: mine.filter(x => x.late).length }; });
          dataTable(area, { rows, csvName: `勤怠_月集計_${monthText}`, sort: { key: 'order', dir: 'asc' }, sortColumns: [{ key: 'order' }, { key: 'code' }, { key: 'name' }, { key: 'days' }, { key: 'sum' }, { key: 'gen' }, { key: 'fac' }, { key: 'holi' }, { key: 'late' }], barNote: '並びはスプレッドシートの「月集計」と同じです。「—」の列は金額などで、スプレッドシートで見ます。', columns: [
            { key: 'code', label: '社員番号' }, { key: 'name', label: '氏名' }, { key: 'days', label: '出勤日数', num: true },
            blank('fmPay', '職長手当'), blank('move', '移動手当'), blank('cut', '減額'), blank('trip', '出張手当'), blank('tripN', '出張回数'),
            { key: 'sum', label: '残業合計(時間)', num: true, html: p => esc(hours(p.sum)), csv: p => (p.sum / 60).toFixed(1) },
            { key: 'gen', label: '現場残業(分)', num: true }, { key: 'fac', label: '工場残業(分)', num: true },
            { key: 'holi', label: '休日出勤', num: true }, { key: 'late', label: '遅刻', num: true }, blank('paid', '有給日数'),
          ] });
        } else if (mode === 'people') {
          const map = new Map();
          all.forEach(x => { if (!map.has(x.name)) map.set(x.name, { name: x.name, days: 0, gen: 0, fac: 0, holi: 0, late: 0, fm: 0 }); const p = map.get(x.name); p.days++; p.gen += x.gen; p.fac += x.fac; p.holi += x.holi; p.late += x.late; p.fm += x.fm; });
          const rows = [...map.values()].map(p => ({ ...p, sum: p.gen + p.fac }));
          const top = Math.max(1, ...rows.map(p => p.sum));
          dataTable(area, { rows, csvName: `勤怠_${monthText}`, sort: { key: 'sum', dir: 'desc' }, columns: [
            { key: 'name', label: '氏名' }, { key: 'days', label: '出勤日数', num: true },
            { key: 'sum', label: '残業', html: p => `<span class="kt-bar"><i style="width:${Math.round(p.sum / top * 100)}%"></i><b>${esc(hours(p.sum))}</b></span>`, csv: p => (p.sum / 60).toFixed(1) },
            { key: 'gen', label: '現場残業', num: true, html: p => esc(hours(p.gen)), csv: p => (p.gen / 60).toFixed(1) }, { key: 'fac', label: '工場残業', num: true, html: p => esc(hours(p.fac)), csv: p => (p.fac / 60).toFixed(1) },
            { key: 'fm', label: '職長の日', num: true }, { key: 'holi', label: '休日出勤', num: true }, { key: 'late', label: '遅刻', num: true },
          ] });
        } else {
          chips.querySelectorAll('[data-ktday]').forEach(b => { const on = b.dataset.ktday === day; b.classList.toggle('is-on', on); if (on) { b.setAttribute('aria-current', 'true'); b.scrollIntoView({ block: 'nearest', inline: 'center' }); } else b.removeAttribute('aria-current'); });
          const rows = all.filter(x => x.date === day).map(x => ({ ...x, sum: x.gen + x.fac, siteShort: siteName(x.site) }));
          dataTable(area, { rows, csvName: `勤怠_${day}`, sort: { key: 'siteShort', dir: 'asc' }, columns: [
            { key: 'name', label: '氏名' }, { key: 'siteShort', label: '現場' }, { key: 'fm', label: '職長', html: x => x.fm ? '<span class="pg-fm-chip">職長</span>' : '', csv: x => x.fm ? '職長' : '' },
            { key: 'sum', label: '残業', num: true, html: x => x.sum ? esc(hours(x.sum)) : '—', csv: x => (x.sum / 60).toFixed(1) }, { key: 'gen', label: '現場残業', num: true, html: x => x.gen ? esc(hours(x.gen)) : '—', csv: x => (x.gen / 60).toFixed(1) }, { key: 'fac', label: '工場残業', num: true, html: x => x.fac ? esc(hours(x.fac)) : '—', csv: x => (x.fac / 60).toFixed(1) },
            { key: 'holi', label: '休日出勤', html: x => x.holi ? '休日' : '', csv: x => x.holi ? '休日' : '' },
          ] });
        }
      };
      document.querySelectorAll('[data-ktmode]').forEach(b => b.addEventListener('click', () => { mode = b.dataset.ktmode; store.set('kintaiMode', mode); draw(); }));
      document.getElementById('kt-days').addEventListener('click', e => { const b = e.target.closest('[data-ktday]'); if (b) { day = b.dataset.ktday; draw(); } });
      draw();
      let mcp = null, busy = false;
      const say = (text, retry) => {
        liveEl.textContent = text;
        if (!retry) return;
        const b = document.createElement('button');
        b.type = 'button'; b.className = 'dads-link'; b.textContent = retry;
        b.style.cssText = 'margin-left:12px;padding:0;border:0;background:none;font:inherit;cursor:pointer';
        b.addEventListener('click', () => load(true));
        liveEl.append(b);
      };
      const load = async fresh => {
        if (!mcp || busy) return;
        busy = true;
        say('スプレッドシートを読んでいます…');
        try {
          const res = await mcp.callTool('Google Sheets', 'get_values', { spreadsheetId: '1rHrmt-01H-27vg_NEPWD-3ymdkxusf1lTwSisNYSuYU', range: '月集計!A1:P80' }, { cache: fresh ? { refresh: true, staleTime: 60000, gcTime: 600000 } : { staleTime: 60000, gcTime: 600000 } });
          if (!liveEl.isConnected) return;
          const parsed = parseLive(res && res.payload);
          if (!parsed) say('スプレッドシートの月集計の形が読めませんでした。下は仮の中身です。', '読み直す');
          else {
            live = parsed;
            const at = new Date(res.cache && res.cache.storedAt ? res.cache.storedAt : Date.now());
            say('スプレッドシート「勤怠【白石】v2」の月集計を出しています（' + at.getHours() + ':' + String(at.getMinutes()).padStart(2, '0') + ' に読みました）。', '読み直す');
            draw();
          }
        } catch (e) {
          if (!liveEl.isConnected) return;
          const code = e && e.code;
          const denied = ['needs_reauth', 'server_not_connected', 'selection_required', 'server_not_found', 'not_in_manifest', 'blocked_by_policy', 'approval_required', 'consent_required', 'not_granted'].includes(code);
          if (denied && live) { live = null; draw(); }
          if (code === 'needs_reauth') say('Google Sheets のつなぎ直しが必要です（claude.ai の 設定 → コネクタ）。下は仮の中身です。', '読み直す');
          else if (['server_not_connected', 'selection_required', 'server_not_found'].includes(code)) say('Google Sheets のコネクタがつながっていません（claude.ai の 設定 → コネクタ で追加できます）。下は仮の中身です。', '読み直す');
          else if (['not_in_manifest', 'approval_required', 'consent_required'].includes(code)) say('このページから Google Sheets を読む許可がまだありません。下は仮の中身です。', '許可して読む');
          else if (code === 'blocked_by_policy') say('組織の設定で、このページから Google Sheets を読めません。下は仮の中身です。');
          else if (['not_granted', 'capability_disabled', 'capability_removed'].includes(code)) say('');
          else if (code === 'tool_error') say('スプレッドシートを読めませんでした（開く権限がないかもしれません）。下は仮の中身です。', '読み直す');
          else say('いまはスプレッドシートを読めませんでした。下は仮の中身です。', '読み直す');
        } finally { busy = false; }
      };
      Promise.resolve(M.sb && M.sb.mcp ? M.sb.mcp() : (window.claude && typeof window.claude.use === 'function' ? window.claude.use('mcp') : null)).then(m => { mcp = m; if (m && liveEl.isConnected) load(false); }).catch(() => {});
    },

    demen(_, query) {
      page('出面', '日報データの報告です。テストの報告は、ふだん集計から外します。', `
        ${viewTabs([['reports', '報告'], ['people', '人ごと'], ['sites', '現場ごと']], 'mode', '')}
        <form class="filters" onsubmit="return false">${searchField(query.q, '報告ID・人の名前・現場名')}
        ${field('month', '請求月', selectControl('month', `<option value="">すべて</option>${[...new Set(M.reports.map(r => r.month).filter(Boolean))].sort().reverse().map(m => `<option>${esc(m)}</option>`).join('')}`))}
        <div class="check-field">${checkbox('test', 'テストの報告も入れる')}</div>
        <div class="check-field" id="partner-field">${checkbox('with-partner', '協力会社も出す')}</div></form><div id="area"></div>`);
      const area = document.getElementById('area');
      let mode = query.q ? 'reports' : (store.get('demenMode') || 'reports');
      const time = m => m ? `${Math.floor(m / 60) ? `${Math.floor(m / 60)}時間` : ''}${m % 60 ? `${m % 60}分` : ''}` : '—';
      const draw = () => {
        const q = document.getElementById('q').value, t = document.getElementById('test').checked, month = document.getElementById('month').value, withP = document.getElementById('with-partner').checked;
        markTabs('mode', mode);
        document.getElementById('partner-field').hidden = mode !== 'people';
        const base = M.reports.filter(r => inCompany(r.company) && (!month || r.month === month) && (t || !r.isTest || (mode === 'reports' && q)));
        if (mode === 'reports') {
          const rows = base.filter(r => hit(q, r.id, r.reporter, r.site, r.code, r.members.map(m => m.name).join(' '), r.partners.map(m => m.name).join(' '), (r.helpers || []).map(m => m.name).join(' ')));
          dataTable(area, {
            rows, csvName: '出面一覧', sort: { key: 'id', dir: 'desc' },
            total: { own: num(rows.filter(r => !r.isTest).reduce((a, r) => a + r.own, 0)), partner: num(rows.filter(r => !r.isTest).reduce((a, r) => a + r.partner, 0)) },
            columns: reportColumns(true),
          });
          live.textContent = `${rows.length}件`;
          return;
        }
        if (mode === 'people') {
          // 一人を1行にまとめる。自社として出た日も、グループの応援として出た日（協力明細の名前）も同じ人に足す（2026-12-17 白石さん）
          const map = new Map();
          const add = (name, kind, co, m, r) => {
            const k = kind === '協力会社' ? `協力|${name}` : String(name).normalize('NFKC').replace(/\s/g, '');
            if (!map.has(k)) map.set(k, { name, kinds: new Set(), co: '', ninku: 0, help: 0, ot: 0, dates: new Set(), sites: new Map(), last: '' });
            const x = map.get(k);
            x.kinds.add(kind);
            if (co && (kind !== '自社' || !x.co)) x.co = co; // 応援の明細に書かれた会社を所属として優先する
            x.ninku += m.ninku; x.ot += m.ot; x.dates.add(r.date);
            if (kind === '応援') x.help += m.ninku;
            x.sites.set(r.site, (x.sites.get(r.site) || 0) + m.ninku);
            if (r.date > x.last) x.last = r.date;
          };
          base.forEach(r => {
            r.members.forEach(m => add(m.name, '自社', r.reportCo, m, r));
            (r.helpers || []).forEach(m => add(m.name, '応援', m.company, m, r));
            if (withP) r.partners.forEach(m => {
              if (!m.group) { add(m.name, '協力会社', '', m, r); return; }
              // グループの応援で、名前が明細にない分だけ「中嶋（名前なし）」として出す
              const rest = m.ninku - (r.helpers || []).filter(h => h.company === m.group).reduce((a, h) => a + h.ninku, 0);
              if (rest > 0) add(`${m.group}（名前なし）`, '応援', m.group, { ninku: rest, ot: 0 }, r);
            });
          });
          const kindText = x => x.kinds.has('協力会社') ? '協力会社' : x.kinds.has('応援') ? (x.kinds.has('自社') ? '自社・応援' : '応援') : '自社';
          const rows = [...map.values()].map(x => ({ ...x, kind: kindText(x) })).filter(x => hit(q, x.name, x.co, [...x.sites.keys()].join(' ')));
          dataTable(area, {
            rows, csvName: '出面_人ごと', sort: { key: 'ninku', dir: 'desc' },
            total: { ninku: num(rows.reduce((a, x) => a + x.ninku, 0)), help: num(rows.reduce((a, x) => a + x.help, 0)), ot: time(rows.reduce((a, x) => a + x.ot, 0)) },
            columns: [
              { key: 'name', label: '名前', html: x => x.kind === '協力会社' || x.name.endsWith('（名前なし）') ? esc(x.name) : link(`#/demen?q=${encodeURIComponent(x.name)}`, x.name) },
              { key: 'co', label: '所属', html: x => esc(x.co || '—') },
              { key: 'kind', label: '区分' },
              { key: 'days', label: '日数', num: true, sortVal: x => x.dates.size, html: x => num(x.dates.size), csv: x => x.dates.size },
              { key: 'ninku', label: '人工', num: true, html: x => num(x.ninku) },
              { key: 'help', label: 'うち応援', num: true, html: x => x.help ? num(x.help) : '—' },
              { key: 'ot', label: '残業', num: true, html: x => esc(time(x.ot)), csv: x => x.ot },
              { key: 'sitesText', label: '現場（人工）', sortVal: x => x.sites.size, html: x => esc([...x.sites].map(([s, n]) => `${s} ${n}`).join('、')), csv: x => [...x.sites].map(([s, n]) => `${s} ${n}`).join(' / ') },
              { key: 'last', label: '最後の報告', html: x => esc(d(x.last)) },
            ],
          });
          live.textContent = `${rows.length}人`;
          return;
        }
        const map = new Map();
        base.forEach(r => {
          if (!map.has(r.code)) map.set(r.code, { code: r.code, site: r.site, reports: 0, own: 0, ownOt: 0, partner: 0, help: 0, partnerOt: 0, cars: 0, unic: 0, last: '' });
          const x = map.get(r.code);
          x.reports++; x.own += r.own; x.partner += r.partner; x.help += r.groupNinku || 0; x.cars += r.cars; x.unic += r.unic;
          x.ownOt += r.members.reduce((a, m) => a + m.ot, 0); x.partnerOt += r.partners.reduce((a, m) => a + m.ot, 0);
          if (r.date > x.last) x.last = r.date;
        });
        const rows = [...map.values()].filter(x => hit(q, x.code, x.site));
        dataTable(area, {
          rows, csvName: '出面_現場ごと', sort: { key: 'own', dir: 'desc' },
          total: { own: num(rows.reduce((a, x) => a + x.own, 0)), partner: num(rows.reduce((a, x) => a + x.partner, 0)), help: num(rows.reduce((a, x) => a + x.help, 0)), cars: num(rows.reduce((a, x) => a + x.cars, 0)) },
          columns: [
            { key: 'code', label: '案件ID', html: x => projLink(x.code) }, { key: 'site', label: '現場名' },
            { key: 'reports', label: '報告', num: true },
            { key: 'own', label: '自社人工', num: true }, { key: 'ownOt', label: '自社残業', num: true, html: x => esc(time(x.ownOt)) },
            { key: 'partner', label: '協力人工', num: true }, { key: 'help', label: 'うちグループ応援', num: true, html: x => x.help ? num(x.help) : '—' }, { key: 'partnerOt', label: '協力残業', num: true, html: x => esc(time(x.partnerOt)) },
            { key: 'cars', label: '車', num: true }, { key: 'unic', label: 'ユニック', num: true },
            { key: 'last', label: '最後の報告', html: x => esc(d(x.last)) },
          ],
        });
        live.textContent = `${rows.length}現場`;
      };
      document.querySelectorAll('[data-mode]').forEach(b => b.addEventListener('click', () => {
        mode = b.dataset.mode; store.set('demenMode', mode); area._sort = undefined; draw();
      }));
      document.getElementById('q').addEventListener('input', draw);
      ['test', 'month', 'with-partner'].forEach(id => document.getElementById(id).addEventListener('change', draw));
      draw();
    },

    kako([kakoId], query = {}) {
      if (kakoId) return views.kakoRoom(kakoId);
      // 加工の状況（2026-11-26 白石さん）：工場長・職人さん共通の新しい画面を、この画面いっぱいに出す。前のボードは #/kako?old=1 で残す
      if (query.old == null) {
        page('加工の状況', '', '<iframe class="kako-frame" src="kako/kakou-new.html" title="加工の状況"></iframe>');
        main.classList.add('kako-full');
        // 枠の中の「業務管理にもどる」は要らないので隠し、横幅いっぱいに広げる（同じ置き場所のファイルなので中に書ける）
        const fr = main.querySelector('.kako-frame');
        fr.addEventListener('load', () => { try { const d = fr.contentDocument, st = d.createElement('style'); st.textContent = '.kback{display:none!important}.nop:has(> .kback:only-child){display:none!important}.wrap{max-width:none!important}'; d.head.append(st); } catch (e) { /* 読めなくてもそのまま出す */ } });
        return;
      }
      let mode = store.get('kakoMode') === 'board' ? 'board' : 'table';
      page('加工管理', '加工管理台帳の依頼です。今の加工の数字はまだ kintone にあり、ここには一部だけ入っています。', `
        ${viewTabs([['table', isNarrow() ? '一覧' : 'テーブル'], ['board', 'ボード']], 'kmode', mode)}
        <form class="filters" onsubmit="return false">${searchField(query.q, '加工ID・案件名・顧客名')}</form><div id="area"></div>`);
      const area = document.getElementById('area');
      const KAKO_ORDER = ['未着手', '加工中', '外注中', '加工完了', '納品済'];
      const nowISO = (() => { const n = new Date(); return `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, '0')}-${String(n.getDate()).padStart(2, '0')}`; })();
      const noPhoto = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 100"><rect width="160" height="100" fill="#e8f1fe"/><path d="M28 66 62 34h70L98 66z" fill="#c5d7fb"/><path d="M28 66v8h70l34-32v-8L98 66z" fill="#7096f8"/><text x="152" y="16" text-anchor="end" font-size="11" font-family="sans-serif" fill="#333">仮</text></svg>')}`;
      const kakoBoard = rows => {
        const names = [...new Set([...KAKO_ORDER, ...rows.map(k => k.status || '未入力')])];
        const cols = names.map(n => [n, rows.filter(k => (k.status || '未入力') === n)]).filter(([n, list]) => list.length || KAKO_ORDER.includes(n));
        area._sort = undefined;
        area.innerHTML = rows.length ? `<div class="table-bar"><span>${rows.length}件</span></div>
          <div class="board kako-board" tabindex="0" role="region" aria-label="加工のボード">${cols.map(([name, list]) => `<section class="b-col" aria-label="${esc(name)} ${list.length}件"><header class="b-head"><h2>${esc(name)}</h2><span>${list.length}件</span></header>
            <ul>${list.map(k => {
              const src = (window.KAKO_COVERS || {})[k.id], late = k.due && k.due < nowISO && k.status !== '納品済' && k.status !== '加工完了';
              return `<li><article class="kb-card"><a href="#/kako/${esc(k.id)}" tabindex="-1" aria-hidden="true"><img class="kb-photo" src="${esc(src || noPhoto)}" alt="" loading="lazy"></a>
                <div class="kb-body"><p class="kb-title"><a class="kb-open" href="#/kako/${esc(k.id)}"><strong>${esc(k.name || k.id)}</strong></a></p>
                <p class="muted">${esc(k.id)}${k.requester ? ` ／ ${esc(k.requester)}` : ''}</p>
                ${k.memo ? `<p class="kb-memo">${esc(k.memo)}</p>` : ''}
                <p class="kb-row"><span class="${late ? 'kb-late' : ''}">${k.due ? `納期 ${esc(d(k.due))}` : '納期なし'}</span><span>${k.amount != null ? esc(yen(k.amount)) : ''}</span></p>
                ${k.code ? `<a class="kb-link" href="#/projects/${esc(k.code)}">工事の管理部屋を開く</a>` : `<p class="kb-warn">案件IDが空です</p>`}</div></article></li>`;
            }).join('')}</ul></section>`).join('')}</div>` : '<p class="empty">該当するものはありません</p>';
      };
      const draw = () => {
        markTabs('kmode', mode);
        const q = document.getElementById('q').value;
        const rows = M.kako.filter(k => inCompany(k.company) && hit(q, k.id, k.name, k.customer, k.code, k.memo));
        if (mode === 'board') kakoBoard(rows);
        else dataTable(area, { rows, csvName: '加工一覧', sort: { key: 'id', dir: 'desc' }, columns: kakoColumns(true) });
        live.textContent = `${rows.length}件`;
      };
      document.querySelectorAll('[data-kmode]').forEach(b => b.addEventListener('click', () => { mode = b.dataset.kmode; store.set('kakoMode', mode); area._sort = undefined; draw(); }));
      document.getElementById('q').addEventListener('input', draw);
      draw();
    },

    billing() {
      const rows = M.projects.filter(p => inCompany(p.company) && (p.contract != null || p.reports.length || p.kako.length));
      let mode = store.get('billingMode') || 'month';
      if (mode === 'projects') mode = 'month';
      page('請求', '締めごとの請求、発行した請求書、入金待ちを見ます。', `<div class="kb-sum" id="bill-sum"></div>${viewTabs([['month', '今月の請求'], ['batch', '元請ごとに1枚'], ['invoices', '請求書'], ['wait', '入金待ち'], ['customers', '元請ごと'], ['items', '項目ごと'], ['manage', '請求管理']], 'bmode', mode)}<div id="area"></div>`);
      const area = document.getElementById('area');
      const ownN = p => p.reports.filter(r => !r.isTest).reduce((t, r) => t + r.own + r.partner, 0);
      const kakoY = p => p.kako.reduce((t, k) => t + (k.amount || 0), 0);
      const loadBill = (k, fb) => { try { return JSON.parse(store.get(k)) ?? fb; } catch { return fb; } };
      const billId = b => `${b.code}|${b.item}`;
      const recalcBills = () => M.projects.forEach(p => {
        p.bills = M.billing.filter(b => b.code === p.code);
        p.billed = p.bills.filter(b => b.billed).reduce((t, b) => t + (b.amount || 0), 0);
        p.remaining = p.contract == null ? null : p.contract + p.additional - p.billed;
      });
      // 請求管理で変えた分を、一度だけ重ねる（このブラウザの中だけ）
      // 印は請求の並びそのものに付ける（データを読み直すと並びが新しくなるので、そのときはもう一度重ねる）
      if (!M.billing._draftsApplied) {
        M.billing._draftsApplied = true;
        const drafts = loadBill('billDrafts', {});
        M.billing.forEach(b => Object.assign(b, drafts[billId(b)] || {}));
        M.billing.push(...loadBill('billAdded', []).filter(b => M.byCode[b.code]));
      }
      recalcBills();
      const saveBills = () => {
        const added = M.billing.filter(b => b.added);
        store.set('billAdded', JSON.stringify(added));
        const drafts = loadBill('billDrafts', {});
        store.set('billDrafts', JSON.stringify(drafts));
      };
      const drawItems = () => {
        const RATE = 25000; // 仮の単価。「集計・請求」のタブと同じ
        const own = rows.reduce((t, p) => t + p.reports.filter(r => !r.isTest).reduce((a, r) => a + r.own, 0), 0);
        const partner = rows.reduce((t, p) => t + p.reports.filter(r => !r.isTest).reduce((a, r) => a + r.partner, 0), 0);
        const withBills = rows.filter(p => p.bills.length);
        const bills = M.billing.filter(b => inCompany(b.code[0]));
        const sumBy = f => bills.filter(f).reduce((t, b) => t + (b.amount || 0), 0);
        const countP = f => rows.filter(f).length;
        const list = [
          { group: '請求のもと', item: '契約金額', qty: `${countP(p => p.contract != null)}工事`, amount: rows.reduce((t, p) => t + (p.contract || 0), 0), note: `金額が入っていない工事 ${countP(p => p.contract == null)}件を除く` },
          { group: '請求のもと', item: '追加金額', qty: `${countP(p => Object.keys(p.info).length)}工事`, amount: rows.reduce((t, p) => t + (p.additional || 0), 0), note: '案件タブを読んだ工事だけ' },
          { group: '請求のもと', item: '人工（自社）', qty: `${num(own)}人工`, amount: own * RATE, note: `単価は仮の ${num(RATE)}円` },
          { group: '請求のもと', item: '人工（協力）', qty: `${num(partner)}人工`, amount: partner * RATE, note: `単価は仮の ${num(RATE)}円` },
          { group: '請求のもと', item: '加工', qty: `${rows.reduce((t, p) => t + p.kako.length, 0)}件`, amount: rows.reduce((t, p) => t + kakoY(p), 0), note: '加工DBができたら読み先を変える' },
          { group: '請求のもと', item: '材料', qty: '—', amount: null, note: 'まだ取り込む先がない' },
          { group: '請求の状態', item: '請求予定', qty: `${bills.filter(b => b.status === '請求予定').length}件`, amount: sumBy(b => b.status === '請求予定'), note: '' },
          { group: '請求の状態', item: '入金待ち', qty: `${bills.filter(b => b.status === '入金待ち').length}件`, amount: sumBy(b => b.status === '入金待ち'), note: '' },
          { group: '請求の状態', item: '入金済', qty: `${bills.filter(b => b.status === '入金済').length}件`, amount: sumBy(b => b.status === '入金済'), note: '入金の記録はまだ取り込んでいない' },
          { group: '請求の状態', item: '残請求', qty: `${withBills.length}工事`, amount: withBills.reduce((t, p) => t + (p.remaining || 0), 0), note: '請求を入れた工事だけ' },
        ];
        dataTable(area, {
          rows: list, csvName: '請求_項目ごと', groupBy: { key: 'group', label: '区分' }, card: false,
          columns: [
            { key: 'item', label: '項目', html: x => `<b class="item-name">${esc(x.item)}</b>` },
            { key: 'qty', label: '数量', num: true },
            { key: 'amount', label: '金額', num: true, html: x => x.amount == null ? '未取込' : esc(yen(x.amount)), csv: x => x.amount ?? '未取込' },
            { key: 'note', label: 'メモ', wrap: true },
          ],
        });
      };
      let billState = '', billQ = '';
      const drawManage = () => {
        const inScope = M.billing.filter(b => inCompany(b.code[0]));
        const sum = f => inScope.filter(f).reduce((t, b) => t + (b.amount || 0), 0);
        const now = new Date(), ym = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
        const noBill = M.projects.filter(p => inCompany(p.company) && p.contract != null && !p.bills.length).length;
        if (!document.getElementById('bill-table')) {
          area.innerHTML = `<dl class="metrics bill-metrics" id="bill-metrics"></dl>
            <form class="filters bill-filters" onsubmit="return false">
              ${field('bill-q', '探す', textControl('bill-q', billQ, 'search'), '', 'grow')}
              ${field('bill-state', '状態', selectControl('bill-state', ['', '請求予定', '入金待ち', '入金済'].map(s => `<option value="${s}" ${s === billState ? 'selected' : ''}>${s || 'すべて'}</option>`).join('')))}
              <details class="pop" id="bill-add-pop"><summary class="dads-button" data-type="outline" data-size="sm">＋ 請求を足す</summary><div class="pop-body">
                ${field('ba-code', '工事', selectControl('ba-code', M.projects.filter(p => inCompany(p.company)).map(p => `<option value="${esc(p.code)}">${esc(p.site || p.code)}（${esc(p.code)}）</option>`).join('')))}
                ${field('ba-item', '項目', textControl('ba-item', ''))}
                ${field('ba-plan', '請求予定日', textControl('ba-plan', '', 'date'))}
                ${field('ba-amount', '請求額', textControl('ba-amount', ''))}
                <p id="ba-error" class="dads-form-control-label__error-text" hidden></p>
                ${button('足す', 'id="ba-add"', 'solid-fill', 'sm')}</div></details>
              ${button('変えた分を戻す', 'id="bill-reset"', 'text', 'xs')}
            </form><div id="bill-table"></div>`;
          const redraw = () => { billQ = document.getElementById('bill-q').value; billState = document.getElementById('bill-state').value; drawManage(); };
          document.getElementById('bill-q').addEventListener('input', redraw);
          document.getElementById('bill-state').addEventListener('change', redraw);
          document.getElementById('bill-reset').addEventListener('click', () => { store.set('billDrafts', '{}'); store.set('billAdded', '[]'); location.reload(); });
          document.getElementById('ba-add').addEventListener('click', () => {
            const code = document.getElementById('ba-code').value, item = document.getElementById('ba-item').value.trim(), plan = document.getElementById('ba-plan').value;
            const raw = document.getElementById('ba-amount').value.normalize('NFKC').replace(/[¥,円\s]/g, ''), amount = raw === '' ? NaN : Number(raw);
            const err = document.getElementById('ba-error');
            const problem = !item ? '＊項目を入れてください（例：5回目）' : M.billing.some(b => b.code === code && b.item === item) ? '＊同じ工事に同じ項目があります' : !Number.isFinite(amount) ? '＊請求額を数字で入れてください' : '';
            err.textContent = problem;
            err.hidden = !problem;
            if (problem) return;
            M.billing.push({ code, item, plan: plan || null, amount, billed: null, by: '', status: '請求予定', paid: null, added: true });
            recalcBills();
            saveBills();
            ['ba-item', 'ba-plan', 'ba-amount'].forEach(id => { document.getElementById(id).value = ''; });
            document.getElementById('bill-add-pop').open = false;
            drawManage();
            document.querySelector('#bill-add-pop summary').focus();
            live.textContent = '請求を足しました';
          });
          document.getElementById('bill-table').addEventListener('change', e => {
            const c = e.target.closest('[data-bf]');
            if (!c) return;
            const b = M.billing.find(x => billId(x) === c.dataset.bid), f = c.dataset.bf;
            let v = c.value;
            if (f === 'amount') {
              const n = Number(v.normalize('NFKC').replace(/[¥,円\s]/g, ''));
              if (v.trim() === '' || !Number.isFinite(n)) { c.setCustomValidity('数字で入れてください'); c.reportValidity(); c.addEventListener('input', () => c.setCustomValidity(''), { once: true }); return; }
              v = n;
            }
            b[f] = v === '' ? null : v;
            // 入金日を入れたら入金済、請求日を入れたら入金待ちへ進める
            if (f === 'paid' && v && b.status !== '入金済') b.status = '入金済';
            if (f === 'billed' && v && b.status === '請求予定') b.status = '入金待ち';
            if (!b.added) {
              const drafts = loadBill('billDrafts', {});
              drafts[billId(b)] = { ...(drafts[billId(b)] || {}), status: b.status, amount: b.amount, billed: b.billed, paid: b.paid ?? null };
              store.set('billDrafts', JSON.stringify(drafts));
            }
            recalcBills();
            saveBills();
            const { bid, bf } = c.dataset;
            drawManage();
            document.querySelector(`[data-bid="${CSS.escape(bid)}"][data-bf="${bf}"]`)?.focus();
          });
        }
        document.getElementById('bill-metrics').innerHTML = [
          ['請求予定', sum(b => b.status === '請求予定')],
          ['今月の請求予定', sum(b => b.status === '請求予定' && (b.plan || '').startsWith(ym))],
          ['入金待ち', sum(b => b.status === '入金待ち')],
          ['入金済', sum(b => b.status === '入金済')],
        ].map(([l, v]) => `<div><dt>${esc(l)}</dt><dd>${esc(yen(v))}</dd></div>`).join('') + `<div><dt>請求を入れていない工事</dt><dd>${noBill}件</dd></div>`;
        const shown = inScope.filter(b => (!billState || b.status === billState) && hit(billQ, b.code, b.item, M.byCode[b.code]?.site, M.byCode[b.code]?.customer));
        const input = (b, f, type, val) => `<input class="bill-in" type="${type}" data-bid="${esc(billId(b))}" data-bf="${f}" value="${esc(val ?? '')}" aria-label="${esc(M.byCode[b.code]?.site || b.code)} ${esc(b.item)}の${f === 'amount' ? '請求額' : f === 'billed' ? '請求日' : '入金日'}">`;
        dataTable(document.getElementById('bill-table'), {
          rows: shown, csvName: '請求管理', sort: { key: 'plan', dir: 'desc' },
          empty: '当てはまる請求はありません。「＋ 請求を足す」で入れられます',
          total: { amount: yen(shown.reduce((t, b) => t + (b.amount || 0), 0)) },
          columns: [
            { key: 'site', label: '現場名', sortVal: b => M.byCode[b.code]?.site, html: b => link(`#/projects/${b.code}/invoice`, M.byCode[b.code]?.site || b.code), csv: b => M.byCode[b.code]?.site },
            { key: 'customer', label: '顧客', sortVal: b => M.byCode[b.code]?.customer, html: b => esc(M.byCode[b.code]?.customer || ''), csv: b => M.byCode[b.code]?.customer },
            { key: 'item', label: '項目' },
            { key: 'status', label: '状態', html: b => `<select class="bill-in" data-bid="${esc(billId(b))}" data-bf="status" aria-label="${esc(M.byCode[b.code]?.site || b.code)} ${esc(b.item)}の状態">${['請求予定', '入金待ち', '入金済'].map(s => `<option ${s === b.status ? 'selected' : ''}>${s}</option>`).join('')}</select>` },
            { key: 'plan', label: '請求予定日', html: b => esc(d(b.plan)) },
            { key: 'amount', label: '請求額', num: true, html: b => input(b, 'amount', 'text', b.amount == null ? '' : Number(b.amount).toLocaleString('ja-JP')), csv: b => b.amount },
            { key: 'billed', label: '請求日', html: b => input(b, 'billed', 'date', b.billed) },
            { key: 'paid', label: '入金日', html: b => input(b, 'paid', 'date', b.paid) },
            { key: 'by', label: '請求者' },
          ],
        });
      };
      let batch = null;
      const draw = () => {
        markTabs('bmode', mode);
        area.onclick = area.oninput = area.onchange = null;
        if (mode === 'items' || mode === 'manage') document.getElementById('bill-sum').innerHTML = '';
        if (mode === 'items') { area._sort = undefined; return drawItems(); }
        if (mode === 'manage') return drawManage();
        const inScope = x => { const p = M.byCode[x.code]; return p && inCompany(p.company); };
        const allInv = invoices.filter(inScope);
        const now = new Date(), close = new Date(now.getFullYear(), now.getMonth() + (now.getDate() > 20 ? 1 : 0), 20);
        const activeRows = M.projects.filter(p => inCompany(p.company) && p.status !== '失注' && ['契約確定', '準備中', '工事中', '工事完了'].includes(p.status)).map(p => {
          const st = invMoney(p), mats = billMaterials(p).filter(m => !m.used);
          return { p, st, site: p.site, customer: p.customer, pattern: patternName(defaultPattern(p)), status: p.status, kako: mats.filter(m => m.kind === 'kako').reduce((t, m) => t + m.amount, 0), ninku: mats.filter(m => m.kind === 'demen').reduce((t, m) => t + m.qty, 0), remaining: st.remaining, drafts: invoicesOf(p.code).filter(x => x.status === 'draft' || x.status === 'checked').length };
        });
        const waitList = allInv.filter(x => x.status === 'issued' && (Number(x.paidAmount) || 0) < invSum(x).total);
        document.getElementById('bill-sum').innerHTML = [['次の締め', `${close.getMonth() + 1}月20日`], ['残りのある工事', `${activeRows.filter(x => x.remaining > 0).length}件`], ['作成中の請求書', `${allInv.filter(x => x.status === 'draft' || x.status === 'checked').length}件`], ['発行済み（税込）', yen(allInv.filter(x => x.status === 'issued').reduce((t, x) => t + invSum(x).total, 0))], ['入金待ち（税込）', yen(waitList.reduce((t, x) => t + invSum(x).total - (Number(x.paidAmount) || 0), 0))]].map(([l, v]) => `<div><span>${esc(l)}</span><b>${esc(v)}</b></div>`).join('');
        if (mode === 'batch') {
          const stamp = () => { const n = new Date(), pad = v => String(v).padStart(2, '0'); return `${todayText()} ${pad(n.getHours())}:${pad(n.getMinutes())}`; };
          const logTo = (x, label) => { (x.log = x.log || []).push({ at: stamp(), label, by: meName() }); };
          const openId = store.get('batchOpen');
          if (openId) { batch = invoices.find(x => x.id === openId) || null; store.set('batchOpen', ''); }
          const groups = new Map();
          activeRows.filter(r => r.customer).forEach(r => { const k = `${r.p.company}|${r.customer}`; if (!groups.has(k)) groups.set(k, { key: k, company: r.p.company, customer: r.customer, rows: [] }); groups.get(k).rows.push(r); });
          const draftOf = g => invoices.find(x => x.codes && x.batchKey === g.key && (x.status === 'draft' || x.status === 'checked'));
          const newBatch = g => { const parts = {}; g.rows.forEach(r => { parts[r.p.code] = { on: false, mode: 'none', pct: '', direct: '', picks: {}, manual: [] }; billMaterials(r.p).forEach(m => { parts[r.p.code].picks[m.id] = !m.used; }); }); return { id: `inv${Date.now()}`, code: g.rows[0].p.code, codes: g.rows.map(r => r.p.code), batchKey: g.key, company: g.company, pattern: 'batch', billTo: g.customer, date: todayText(), rateOwn: NINKU_RATE, ratePartner: NINKU_RATE, parts, status: 'draft', lines: [], log: [] }; };
          const build = x => {
            if (x.status === 'issued' || x.status === 'cancelled') return;
            const lines = [];
            x.codes.forEach(code => {
              const p = M.byCode[code], part = x.parts[code]; if (!p || !part || !part.on) return;
              const st = invMoney(p), rows = [];
              if (part.mode === 'pct' && Number(part.pct) > 0) { const amount = Math.max(0, Math.round(st.total * Number(part.pct) / 100) - st.billed); if (amount) rows.push({ name: '工事出来高', spec: `累計${part.pct}%`, qty: 1, unit: '式', rate: amount, amount }); }
              if (part.mode === 'direct' && Number(part.direct)) rows.push({ name: p.workTypes?.length ? `${p.workTypes[0]}工事` : '工事代金', spec: '', qty: 1, unit: '式', rate: Number(part.direct), amount: Number(part.direct) });
              billMaterials(p, x.id).filter(m => !m.used && part.picks[m.id]).forEach(m => rows.push(matLine(m, Number(m.who === 'own' ? x.rateOwn : x.ratePartner) || 0)));
              part.manual.forEach(m => { const l = manualLine(m); if (l) rows.push(l); });
              if (rows.length) [{ head: true, name: `【${p.site || code}】`, amount: 0 }, ...rows].forEach(l => lines.push({ ...l, code }));
            });
            x.lines = lines;
          };
          const paperOf = x => ({ company: x.company });
          const drawPaper = () => { build(batch); const el = document.getElementById('inv-paper'); if (el) el.innerHTML = invoicePaper(batch, paperOf(batch)); };
          const keep = () => { build(batch); const at = invoices.findIndex(x => x.id === batch.id); if (at >= 0) invoices[at] = batch; else invoices.push(batch); saveInvoices(); };
          const partHtml = (x, code, locked) => {
            const p = M.byCode[code], part = x.parts[code], st = invMoney(p), mats = billMaterials(p, x.id);
            const free = mats.filter(m => !m.used);
            const head = `<label class="inv-part-on"><input type="checkbox" data-part-on="${esc(code)}" ${part.on ? 'checked' : ''}><b>${esc(p.site || code)}</b></label><span class="inv-part-meta">${st.total ? `残り ${esc(yen(st.remaining))}` : '契約金額なし'}${free.length ? ` ／ 未請求 ${free.length}件` : ''}</span>`;
            if (!part.on) return `<li class="inv-part">${head}</li>`;
            return `<li class="inv-part is-on">${head}
              <div class="pg-seg inv-patterns" role="group" aria-label="工事代金の請求"><button type="button" class="${part.mode === 'none' ? 'is-on' : ''}" data-part-mode="none" data-code="${esc(code)}">請求なし</button><button type="button" class="${part.mode === 'pct' ? 'is-on' : ''}" data-part-mode="pct" data-code="${esc(code)}">出来高率</button><button type="button" class="${part.mode === 'direct' ? 'is-on' : ''}" data-part-mode="direct" data-code="${esc(code)}">直接額</button></div>
              ${part.mode === 'pct' ? `<div class="inv-fields"><label>累計の出来高率（%）<input type="number" min="0" max="100" data-part-f="pct" data-code="${esc(code)}" value="${esc(part.pct)}"></label></div>` : ''}
              ${part.mode === 'direct' ? `<div class="inv-fields"><label>今回の請求額（税抜）<input type="number" step="any" data-part-f="direct" data-code="${esc(code)}" value="${esc(part.direct)}"></label></div>` : ''}
              ${mats.length ? `<ul class="inv-mats">${mats.map(m => `<li class="inv-mat${m.used ? ' is-used' : ''}"><label><input type="checkbox" data-part-pick="${esc(m.id)}" data-code="${esc(code)}" ${part.picks[m.id] && !m.used ? 'checked' : ''} ${m.used ? 'disabled' : ''}><span>${esc(m.name)}</span></label><b>${m.kind === 'demen' ? `${esc(num(m.qty))}人工` : esc(yen(m.amount))}</b>${m.used ? '<small>請求に使用中</small>' : ''}</li>`).join('')}</ul>` : ''}
              <ul class="inv-manual">${part.manual.map((m, i) => manualLi(m, i, `data-code="${esc(code)}" data-pman`, `data-code="${esc(code)}" data-pdel`)).join('')}</ul>
              ${billItemChips(`data-code="${esc(code)}" data-padd`)}</li>`;
          };
          const drawBuilder = () => {
            const x = batch, locked = x.status === 'issued' || x.status === 'cancelled';
            const left = locked ? `<div class="inv-box"><h3>${esc(INV_STATE[x.status])}の請求書</h3>${x.status === 'issued' ? `<div class="inv-pay"><label>入金日<input type="date" id="bt-paid-date" value="${esc(x.paidDate || '')}"></label><label>入金額<input type="number" id="bt-paid-amount" min="0" value="${esc(x.paidAmount ?? '')}" placeholder="${esc(invSum(x).total)}"></label><button type="button" class="room-send" id="bt-paid-save">入金を記録</button></div><button type="button" class="ms-btn inv-danger" id="bt-cancel">取り消す</button>` : ''}</div>`
              : `<div class="inv-box"><div class="inv-fields"><label>宛先<input id="bt-to" value="${esc(x.billTo)}"></label><label>請求日<input id="bt-date" type="date" value="${esc(x.date)}"></label><label>人工の単価（自社）<input type="number" id="bt-rate-own" value="${esc(x.rateOwn)}"></label><label>人工の単価（協力）<input type="number" id="bt-rate-partner" value="${esc(x.ratePartner)}"></label></div></div>
                <ul class="inv-parts">${x.codes.map(c => partHtml(x, c, locked)).join('')}</ul>
                <div class="inv-actions"><button type="button" class="ms-btn" id="bt-save">下書きを保存</button>${x.status === 'draft' ? '<button type="button" class="room-send" id="bt-check">確認済みにする</button>' : '<button type="button" class="ms-btn" id="bt-uncheck">下書きに戻す</button><button type="button" class="room-send" id="bt-issue">発行する</button>'}<button type="button" class="ms-btn inv-danger" id="bt-delete">やめる</button></div>`;
            area.innerHTML = `<div class="inv-head"><h2>${esc(x.billTo)} の請求書</h2><button type="button" class="ms-btn" id="bt-back">元請の一覧へ</button></div><div class="inv-work"><div class="inv-left">${left}</div><div class="inv-right" id="inv-paper"></div></div>`;
            drawPaper();
          };
          const drawList = () => {
            const list = [...groups.values()].map(g => ({ g, customer: g.customer, issuer: M.COMPANY[g.company] || '', count: g.rows.length, ninku: g.rows.reduce((t, r) => t + r.ninku, 0), kako: g.rows.reduce((t, r) => t + r.kako, 0), remaining: g.rows.reduce((t, r) => t + r.remaining, 0), draft: draftOf(g) }));
            dataTable(area, { rows: list, csvName: '元請ごとの未請求', sort: { key: 'remaining', dir: 'desc' }, empty: '請求する工事はありません', columns: [
              { key: 'customer', label: '元請' }, { key: 'issuer', label: '発行する会社' }, { key: 'count', label: '工事', num: true },
              { key: 'remaining', label: '残り（契約）', num: true, html: r => esc(yen(r.remaining)) }, { key: 'ninku', label: '未請求の人工', num: true, html: r => r.ninku ? num(r.ninku) : '—' }, { key: 'kako', label: '未請求の加工', num: true, html: r => r.kako ? esc(yen(r.kako)) : '—' },
              { key: 'act', label: '', html: r => `<button type="button" class="ms-btn" data-batch="${esc(r.g.key)}">${r.draft ? '続きを開く' : '1枚にまとめる'}</button>`, csv: () => '' },
            ] });
          };
          const showBatch = () => { if (batch) drawBuilder(); else drawList(); };
          area.onclick = e => {
            const hit = s => e.target.closest(s);
            if (hit('[data-batch]')) { const g = groups.get(hit('[data-batch]').dataset.batch); batch = draftOf(g) || newBatch(g); return drawBuilder(); }
            if (!batch) return;
            const code = hit('[data-code]')?.dataset.code, part = code ? batch.parts[code] : null;
            if (hit('#bt-back')) { batch = null; return draw(); }
            if (hit('[data-part-mode]')) { part.mode = hit('[data-part-mode]').dataset.partMode; return drawBuilder(); }
            if (hit('[data-padd]')) { part.manual.push(newManual(hit('[data-padd]').dataset.item)); return drawBuilder(); }
            if (hit('[data-pdel]')) { part.manual.splice(Number(hit('[data-pdel]').dataset.pdel), 1); return drawBuilder(); }
            if (hit('#bt-save')) { logTo(batch, '下書きを保存'); keep(); return drawBuilder(); }
            if (hit('#bt-check')) { build(batch); if (!batch.lines.length) { live.textContent = '請求に載せるものがありません'; return; } batch.status = 'checked'; logTo(batch, '確認済み'); keep(); return drawBuilder(); }
            if (hit('#bt-uncheck')) { batch.status = 'draft'; logTo(batch, '下書きに戻した'); keep(); return drawBuilder(); }
            if (hit('#bt-issue')) { build(batch); batch.no = nextInvoiceNo(); batch.status = 'issued'; logTo(batch, '発行'); keep(); return draw(); }
            if (hit('#bt-delete')) { invoices = invoices.filter(x => x.id !== batch.id); saveInvoices(); batch = null; return draw(); }
            if (hit('#bt-cancel')) { batch.status = 'cancelled'; logTo(batch, '取り消し'); keep(); return draw(); }
            if (hit('#bt-paid-save')) { batch.paidAmount = Number(document.getElementById('bt-paid-amount').value) || 0; batch.paidDate = document.getElementById('bt-paid-date').value; logTo(batch, `入金 ${yen(batch.paidAmount)}`); keep(); return draw(); }
          };
          area.oninput = e => {
            if (!batch) return;
            const t = e.target, code = t.dataset.code, part = code ? batch.parts[code] : null;
            if (t.id === 'bt-to') batch.billTo = t.value; else if (t.id === 'bt-date') batch.date = t.value; else if (t.id === 'bt-rate-own') batch.rateOwn = t.value; else if (t.id === 'bt-rate-partner') batch.ratePartner = t.value;
            else if (t.dataset.partF) part[t.dataset.partF] = t.value; else if (t.dataset.pman !== undefined) part.manual[Number(t.dataset.pman)][t.dataset.f] = t.value; else return;
            drawPaper();
          };
          area.onchange = e => {
            if (!batch) return;
            const t = e.target, code = t.dataset.code;
            if (t.dataset.partOn) { batch.parts[t.dataset.partOn].on = t.checked; drawBuilder(); }
            else if (t.dataset.partPick) { batch.parts[code].picks[t.dataset.partPick] = t.checked; drawPaper(); }
          };
          showBatch();
          return;
        }
        if (mode === 'month') {
          dataTable(area, { rows: activeRows, csvName: '今月の請求', sort: { key: 'remaining', dir: 'desc' }, columns: [
            { key: 'site', label: '現場名', html: x => link(`#/projects/${x.p.code}/invoice`, x.site || x.p.code) }, { key: 'customer', label: '元請' }, { key: 'status', label: '進捗', html: x => statusTag(x.status) },
            { key: 'pattern', label: 'パターン' }, { key: 'remaining', label: '残り（契約）', num: true, html: x => x.st.total ? esc(yen(x.remaining)) : '—', csv: x => x.remaining },
            { key: 'ninku', label: '未請求の人工', num: true, html: x => x.ninku ? num(x.ninku) : '—' }, { key: 'kako', label: '未請求の加工', num: true, html: x => x.kako ? esc(yen(x.kako)) : '—' },
            { key: 'drafts', label: '作成中', num: true, html: x => x.drafts || '—' },
          ] });
          return;
        }
        if (mode === 'invoices' || mode === 'wait') {
          const list = (mode === 'wait' ? waitList : allInv).map(x => ({ x, sum: invSum(x), site: x.codes ? `${M.byCode[x.code]?.site || x.code}${x.lines.filter(l => l.head).length > 1 ? ` ほか${x.lines.filter(l => l.head).length - 1}件` : ''}` : M.byCode[x.code]?.site, no: x.no || '', state: INV_STATE[x.status], date: x.date, billTo: x.billTo, total: invSum(x).total, unpaid: invSum(x).total - (Number(x.paidAmount) || 0) }));
          dataTable(area, { rows: list, csvName: mode === 'wait' ? '入金待ち' : '請求書', sort: { key: 'date', dir: 'desc' }, empty: mode === 'wait' ? '入金待ちはありません' : '請求書はまだありません。工事の「請求」タブから作ります', columns: [
            { key: 'no', label: '番号', html: r => `<span class="id-text">${esc(r.no || '—')}</span>`, csv: r => r.no }, { key: 'site', label: '現場名', html: r => link(`#/projects/${r.x.code}/invoice`, r.site || r.x.code) }, { key: 'billTo', label: '宛先' },
            { key: 'pattern', label: 'パターン', sortVal: r => r.x.pattern, html: r => esc(patternName(r.x.pattern)), csv: r => patternName(r.x.pattern) }, { key: 'state', label: '状態' }, { key: 'date', label: '請求日', html: r => esc(d(r.date)) },
            { key: 'total', label: '請求額（税込）', num: true, html: r => esc(yen(r.total)) }, { key: 'unpaid', label: '未入金', num: true, html: r => r.x.status === 'issued' ? esc(yen(r.unpaid)) : '—', csv: r => r.unpaid },
          ] });
          return;
        }
        if (mode === 'projects') {
          dataTable(area, {
            rows, csvName: '請求_工事ごと', sort: { key: 'contract', dir: 'desc' },
            total: { contract: yen(rows.reduce((t, p) => t + (p.contract || 0), 0)), people: num(rows.reduce((t, p) => t + ownN(p), 0)), kakoSum: yen(rows.reduce((t, p) => t + kakoY(p), 0)) },
            columns: [
              { key: 'code', label: '案件ID', html: p => link(`#/projects/${p.code}/summary`, p.code) },
              { key: 'site', label: '現場名' }, { key: 'customer', label: '顧客' },
              { key: 'status', label: '進捗', html: p => statusTag(p.status) },
              { key: 'contract', label: '契約金額', num: true, html: p => esc(yen(p.contract)) },
              { key: 'people', label: '人工', num: true, sortVal: ownN, html: p => ownN(p) ? num(ownN(p)) : '—', csv: ownN },
              { key: 'kakoSum', label: '加工', num: true, sortVal: kakoY, html: p => kakoY(p) ? esc(yen(kakoY(p))) : '—', csv: kakoY },
              { key: 'billed', label: '請求累計', num: true, sortVal: p => p.bills.length ? p.billed : null, html: p => p.bills.length ? esc(yen(p.billed)) : '未取込', csv: p => p.bills.length ? p.billed : '未取込' },
              { key: 'remaining', label: '残請求', num: true, sortVal: p => p.bills.length ? p.remaining : null, html: p => p.bills.length ? esc(yen(p.remaining)) : '未取込', csv: p => p.bills.length ? p.remaining : '未取込' },
            ],
          });
          return;
        }
        const list = M.customers.map(c => {
          const ps = rows.filter(p => p.customerKey === c.key);
          return { name: c.name, count: ps.length, closing: ps.map(p => p.info.closing).find(Boolean) || '', contract: ps.reduce((t, p) => t + (p.contract || 0), 0), people: ps.reduce((t, p) => t + ownN(p), 0), kakoSum: ps.reduce((t, p) => t + kakoY(p), 0), imported: true, billed: ps.reduce((t, p) => t + invMoney(p).billed, 0) };
        }).filter(x => x.count);
        dataTable(area, {
          rows: list, csvName: '請求_元請ごと', sort: { key: 'contract', dir: 'desc' },
          total: { contract: yen(list.reduce((t, x) => t + x.contract, 0)), people: num(list.reduce((t, x) => t + x.people, 0)), kakoSum: yen(list.reduce((t, x) => t + x.kakoSum, 0)) },
          columns: [
            { key: 'name', label: '元請' }, { key: 'count', label: '工事数', num: true },
            { key: 'closing', label: '締め日', html: x => x.closing ? esc(x.closing) : '未取込' },
            { key: 'contract', label: '契約金額', num: true, html: x => x.contract ? esc(yen(x.contract)) : '—' },
            { key: 'people', label: '人工', num: true, html: x => x.people ? num(x.people) : '—' },
            { key: 'kakoSum', label: '加工', num: true, html: x => x.kakoSum ? esc(yen(x.kakoSum)) : '—' },
            { key: 'billed', label: '請求累計', num: true, html: x => x.imported ? esc(yen(x.billed)) : '未取込', csv: x => x.imported ? x.billed : '未取込' },
          ],
        });
      };
      document.querySelectorAll('[data-bmode]').forEach(b => b.addEventListener('click', () => { mode = b.dataset.bmode; store.set('billingMode', mode); area._sort = undefined; draw(); }));
      draw();
    },

    checks(_, query) {
      let topic = ASK_TOPICS.includes(query.topic) ? query.topic : '';
      let kindName = query.kind || '';
      let mode = 'open'; // open / short / ai / done
      page('確認が必要', '足りない項目と、AIから聞きたいことをまとめています。答えはまだこのブラウザの中だけで、元のシートは変わりません。', `
        <div class="ask-tiles" id="ask-tiles" role="group" aria-label="何についてか"></div>
        <div class="ask-bar" role="group" aria-label="絞り込み" id="ask-bar"></div>
        <div id="area"></div>`);
      const area = document.getElementById('area');
      const tiles = document.getElementById('ask-tiles'), bar = document.getElementById('ask-bar');
      const control = a => {
        const ans = askAnswers[a.id];
        if (ans) return `<div class="ask-answer"><b>${esc(ans.v)}</b><small>${esc(ans.at.slice(5).replace('-', '/'))}</small><button type="button" class="ask-undo" data-undo="${esc(a.id)}">取り消す</button></div>`;
        if (a.choices) return `<div class="ask-choices">${a.choices.map(c => `<button type="button" data-answer="${esc(a.id)}" data-v="${esc(c)}">${esc(c)}</button>`).join('')}</div>`;
        return `<form class="ask-input" data-form="${esc(a.id)}" onsubmit="return false"><input type="text" ${a.input === 'money' ? 'inputmode="numeric" placeholder="金額（円）"' : 'placeholder="ここに書く"'} aria-label="${esc(a.q)}"><button type="submit">入れる</button></form>`;
      };
      const draw = () => {
        const asks = allAsks();
        const open = asks.filter(a => !askAnswers[a.id]);
        tiles.innerHTML = [['', 'すべて', open.length], ...ASK_TOPICS.map(t => [t, `${t}について`, open.filter(a => a.topic === t).length])].map(([t, l, n]) => `<button type="button" class="ask-tile${t === topic ? ' is-on' : ''}" data-topic="${esc(t)}" ${t === topic ? 'aria-current="true"' : ''}><span>${esc(l)}</span><b>${n}</b></button>`).join('');
        const inTopic = asks.filter(a => (!topic || a.topic === topic) && (!kindName || a.kindName === kindName));
        const openT = inTopic.filter(a => !askAnswers[a.id]);
        const modes = [['open', 'まだ', openT.length], ['short', '足りない', openT.filter(a => a.type === '足りない').length], ['ai', 'AIから', openT.filter(a => a.type === 'AI').length], ['done', '答えた', inTopic.length - openT.length]];
        bar.innerHTML = `${modes.map(([k, l, n]) => `<button type="button" class="flow-chip${k === mode ? ' is-on' : ''}" data-mode="${k}" ${k === mode ? 'aria-current="true"' : ''}>${esc(l)} ${n}</button>`).join('')}${kindName ? `<button type="button" class="flow-chip is-on" data-clearkind>${esc(kindName)} ×</button>` : ''}`;
        const shown = mode === 'done' ? inTopic.filter(a => askAnswers[a.id]) : mode === 'short' ? openT.filter(a => a.type === '足りない') : mode === 'ai' ? openT.filter(a => a.type === 'AI') : openT;
        const row = a => `<li class="ask-row"><span class="ask-badge ${a.type === 'AI' ? 'is-ai' : 'is-short'}">${a.type === 'AI' ? 'AIから' : '足りない'}</span>
          <div class="ask-main"><p class="ask-q">${esc(a.q)}</p><p class="ask-meta"><a href="${esc(a.link || '#/checks')}">${esc(a.target)}</a>${a.note && a.note !== a.q ? `<span>${esc(a.note)}</span>` : ''}</p></div>${control(a)}</li>`;
        const groups = (topic ? [topic] : ASK_TOPICS).map(t => [t, shown.filter(a => a.topic === t)]).filter(([, l]) => l.length);
        area.innerHTML = groups.length ? groups.map(([t, l]) => `<section class="ask-group"><h2>${esc(t)}について<small>${l.length}件</small></h2><ul class="ask-list">${l.map(row).join('')}</ul></section>`).join('') : `<p class="ask-empty">${mode === 'done' ? 'まだ答えたものはありません' : 'ここはぜんぶ片付きました'}</p>`;
        drawNavCount();
      };
      const answer = (id, v) => {
        const a = allAsks().find(x => x.id === id);
        if (!a) return;
        if (a.input === 'money') {
          const n = parseCell('contract', v);
          if (n == null) { live.textContent = '金額の形で入れてください'; const el = area.querySelector(`[data-form="${CSS.escape(id)}"] input`); el?.setAttribute('aria-invalid', 'true'); el?.focus(); return; }
          if (a.code && M.byCode[a.code]) { commitEdit(M.byCode[a.code], 'contract', n, `ask-${Date.now()}`); saveEdits(); }
          v = yen(n);
        }
        const dt = new Date();
        askAnswers[id] = { v, at: `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}` };
        store.set('askAnswers', JSON.stringify(askAnswers));
        draw();
        live.textContent = `答えました。残り ${openAskCount()}件`;
      };
      main.addEventListener('click', function onClick(e) {
        if (!document.body.contains(area)) { main.removeEventListener('click', onClick); return; }
        const t = e.target.closest('[data-topic]');
        if (t) { topic = t.dataset.topic; kindName = ''; history.replaceState(null, '', `#/checks${topic ? `?topic=${encodeURIComponent(topic)}` : ''}`); draw(); return; }
        const m = e.target.closest('#ask-bar [data-mode]');
        if (m) { mode = m.dataset.mode; draw(); return; }
        if (e.target.closest('[data-clearkind]')) { kindName = ''; history.replaceState(null, '', '#/checks'); draw(); return; }
        const b = e.target.closest('[data-answer]');
        if (b) { answer(b.dataset.answer, b.dataset.v); return; }
        const u = e.target.closest('[data-undo]');
        if (u) {
          const a = allAsks().find(x => x.id === u.dataset.undo);
          if (a?.input === 'money' && a.code && edits[a.code]) { const p = M.byCode[a.code]; if (originals[a.code] && 'contract' in originals[a.code]) applyEdit(p, 'contract', originals[a.code].contract); delete edits[a.code].contract; if (!Object.keys(edits[a.code]).length) delete edits[a.code]; saveEdits(); }
          delete askAnswers[u.dataset.undo];
          store.set('askAnswers', JSON.stringify(askAnswers));
          draw();
        }
      });
      area.addEventListener('submit', e => { const f = e.target.closest('[data-form]'); if (!f) return; e.preventDefault(); const v = f.querySelector('input').value.trim(); if (v) answer(f.dataset.form, v); else f.querySelector('input').focus(); });
      draw();
    },

    // 工事ごとの安全書類を1枚で。押すたびに 未定→これから→作成済→提出済→いらない と進む
    safety(_, query) {
      let filter = 'open';
      const LABEL = { '': '未定', todo: 'これから', made: '作成済', sent: '提出済', ok: '受理', back: '差戻', none: 'いらない' };
      const NEXT = { '': 'todo', todo: 'made', made: 'sent', sent: 'ok', ok: 'none', back: 'sent', none: '' };
      page('安全書類', '動いている工事で、何を出すか、何を出したかの一覧です。内容はこのブラウザの中だけに残ります。', `
        <div class="sd-bar" id="sd-bar" role="group" aria-label="絞り込み"></div>
        <input class="ms-search" id="q" type="search" value="${esc(query.q || '')}" placeholder="現場名で探す" aria-label="現場名で探す">
        <div id="area"></div>`);
      const area = document.getElementById('area'), now = () => { const n = new Date(), p = x => String(x).padStart(2, '0'); return `${n.getFullYear()}-${p(n.getMonth() + 1)}-${p(n.getDate())} ${p(n.getHours())}:${p(n.getMinutes())}`; };
      const STEPS = ['工事中', '準備中', '契約確定'];
      const draw = () => {
        const q = normName(document.getElementById('q').value.normalize('NFKC'));
        const all = M.projects.filter(p => inCompany(p.company) && STEPS.includes(p.status)).map(p => {
          const s = safetyOf(p.code);
          return { p, s, ...safetyProgress(s) };
        }).sort((a, b) => STEPS.indexOf(a.p.status) - STEPS.indexOf(b.p.status) || a.p.code.localeCompare(b.p.code));
        const counts = { open: all.filter(x => !x.done).length, done: all.filter(x => x.done).length, all: all.length };
        document.getElementById('sd-bar').innerHTML = [['open', 'まだ残っている'], ['done', '出し終わった'], ['all', 'すべて']].map(([k, l]) => `<button type="button" class="flow-chip${filter === k ? ' is-on' : ''}" data-sdf="${k}" ${filter === k ? 'aria-current="true"' : ''}>${esc(l)} ${counts[k]}</button>`).join('');
        const rows = all.filter(x => (filter === 'all' || (filter === 'done') === x.done) && (!q || normName(x.p.site.normalize('NFKC')).includes(q)));
        const extraNames = [...new Set(rows.flatMap(x => x.s.items.map(i => i.name)))].filter(n => !SAFETY_DEFAULT.includes(n));
        const columns = [...SAFETY_DEFAULT, ...extraNames];
        const short = n => safetyDocOf(n).short;
        const groupHead = n => { const g = safetyDocOf(n).group, at = columns.indexOf(n); return at === 0 || safetyDocOf(columns[at - 1]).group !== g ? g : ''; };
        area.innerHTML = rows.length ? `<div class="sd-wrap" tabindex="0" role="region" aria-label="安全書類の一覧"><table class="sd-table"><thead><tr><th scope="col" class="sd-site">現場</th><th scope="col">提出</th><th scope="col">方法</th>${columns.map(n => `<th scope="col" class="${groupHead(n) ? 'sd-start' : ''}" title="${esc(n)}"><small>${esc(groupHead(n))}</small>${esc(short(n))}</th>`).join('')}</tr></thead>
          <tbody>${rows.map(x => `<tr><th scope="row" class="sd-site"><a href="#/projects/${esc(x.p.code)}">${esc(x.p.site || x.p.code)}</a><small>${esc(x.p.status)} ／ ${esc(x.p.customer || '')}</small></th><td class="sd-prog">${x.need ? `${x.sent}/${x.need}` : '—'}</td><td class="sd-method">${esc(x.s.method ?? (SAFETY_TO.includes(x.p.info?.safety) ? x.p.info.safety : ''))}</td>${columns.map(n => { const it = x.s.items.find(i => i.name === n); return `<td class="${groupHead(n) ? 'sd-start' : ''}">${it ? `<button type="button" class="sd-cell st-${it.state || 'ask'}" data-code="${esc(x.p.code)}" data-doc="${esc(n)}" aria-label="${esc(x.p.site)} ${esc(n)}：${LABEL[it.state || '']}">${LABEL[it.state || '']}</button>` : ''}</td>`; }).join('')}</tr>`).join('')}</tbody></table></div>` : `<p class="ask-empty">${filter === 'done' ? 'まだ出し終わった工事はありません' : '当てはまる工事はありません'}</p>`;
      };
      main.querySelector('#sd-bar').addEventListener('click', e => { const b = e.target.closest('[data-sdf]'); if (b) { filter = b.dataset.sdf; draw(); } });
      document.getElementById('q').addEventListener('input', draw);
      area.addEventListener('click', e => {
        const b = e.target.closest('[data-doc]');
        if (!b) return;
        const code = b.dataset.code, doc = b.dataset.doc, s = safetyOf(code), it = s.items.find(i => i.name === doc);
        it.state = NEXT[it.state || ''];
        s.log.push({ at: now(), name: doc, label: LABEL[it.state], to: '', by: meName() });
        saveSafety(code, s);
        const top = area.querySelector('.sd-wrap')?.scrollTop || 0, left = area.querySelector('.sd-wrap')?.scrollLeft || 0;
        draw();
        const w = area.querySelector('.sd-wrap');
        if (w) { w.scrollTop = top; w.scrollLeft = left; }
        area.querySelector(`[data-code="${CSS.escape(code)}"][data-doc="${CSS.escape(doc)}"]`)?.focus();
        live.textContent = `${doc}を${LABEL[it.state]}にしました`;
      });
      draw();
    },

    // 加工の新しい画面（仮。白石さん 2026-11-25「業務管理にも PC 版を入れておいて」）。工場長・職人さん共通の新しい画面の見本を枠の中に出す。
    // データは見本の絵だけ（本物の写真は入れない。業務管理は「リンクを知っている全員」が見られるため）。元は C:\Users\k-office\.claude\gas\kojocho-mihon\kojocho-an-1.html
    kakonew() {
      if (location.hash.startsWith('#/kakonew')) { location.replace('#/kako'); return; } // 「加工の状況」にまとめた
      page('加工（新しい画面・仮）', '工場長・職人さん共通の、新しい加工の画面の見本です（仮）。データは見本の絵で、本物の加工台帳にはつながっていません。', '<iframe class="kakonew-frame" src="kako/kakou-new.html" title="加工の新しい画面（見本）" style="display:block;width:100%;height:calc(100vh - 190px);min-height:560px;border:1px solid #c9ccd2;border-radius:8px;background:#f1f2f4"></iframe>');
    },
    m([kind], query = {}) {
      if (MS_DEF[kind]) return views.masterSheet(kind, query);
      return page('ページが見つかりません', '<a href="#/">ホームへ</a>', '');
    },

    // スプシのように：マスを選ぶ、打つ、Enterで下へ、コピー・貼り付け、Ctrl+Zで戻す
    vehicleGallery() {
      const OWN = { 白石: 0x5aa9ff, 中嶋: 0x3ddc97, 山下: 0xff9d4d };
      const ownerKey = v => /白石/.test(v.owner) ? '白石' : /中嶋/.test(v.owner) ? '中嶋' : /山下/.test(v.owner) ? '山下' : '協力';
      const ownerColor = v => OWN[ownerKey(v)] || 0x9aa7c2;
      let filter = store.get('vehicleOwner') || '全部', fig = null;
      page('車両', '車種の形で見分ける模型のギャラリーです。形は車種ごとの共通の模型で、実車そのものではありません。', `
        <div class="vg-top"><div class="pp-seg" role="group" aria-label="表示の切り替え"><button type="button" class="is-on" aria-pressed="true">ギャラリー</button><button type="button" id="vg-table" aria-pressed="false">テーブル</button></div>
          <div class="ms-chips" id="vg-owner" role="group" aria-label="持ち主"></div></div>
        <div class="vg" id="area"><div class="vg-stage" id="vg-stage"><div class="vg-labels" id="vg-labels"></div></div><aside class="vg-card" id="vg-card"></aside></div>`);
      const stage = document.getElementById('vg-stage'), labels = document.getElementById('vg-labels'), card = document.getElementById('vg-card');
      const showCard = v => {
        if (!v) { card.innerHTML = `<p class="vg-empty">車を押すと詳細が出ます</p>`; return; }
        const own = (window.VEHICLE_PHOTOS || {})[v.name];
        // 写真がない車は、近い車種の写真を仮に出す
        const similar = /[WＷ]キャブ/.test(v.name) ? 'covers/vehicles/v2.jpg' : /ハイエース|ロング/.test(v.name) ? 'covers/vehicles/v5.jpg' : /軽/.test(v.name) ? 'covers/vehicles/v7.jpg' : /AD|プリウス/.test(v.name) ? 'covers/vehicles/v6.jpg' : 'covers/vehicles/v4.jpg';
        const photo = own || similar;
        card.innerHTML = `<div class="vg-photo"><img src="${esc(photo)}" alt="${esc(v.name)}${own ? 'の写真' : 'に近い車種の仮の写真'}">${own ? '' : '<span class="h-site-kari">仮</span>'}</div>
          <div class="vg-card-body"><h2>${esc(v.name)}</h2><dl class="room-dl"><div><dt>所有者</dt><dd>${esc(v.owner)}</dd></div><div><dt>区分</dt><dd>${esc(v.kind)}</dd></div></dl>
          <p class="vg-note">車検、保険、運転できる免許はまだ取り込んでいません。</p></div>`;
      };
      const draw = () => {
        document.getElementById('vg-owner').innerHTML = ['全部', '白石', '中嶋', '山下', '協力'].map(k => `<button type="button" class="flow-chip${filter === k ? ' is-on' : ''}" data-owner="${k}">${k}</button>`).join('');
        fig?.destroy();
        labels.innerHTML = '';
        stage.querySelector('canvas')?.remove();
        const list = msRows('vehicles').map(r => ({ name: r.name, owner: r.owner, kind: r.kind })).filter(v => v.kind !== 'ダミー' && (filter === '全部' || ownerKey(v) === filter));
        fig = window.Figures3D.create({ stage, labels, vehicles: list, ownerColor, onPick: showCard });
        showCard(null);
      };
      document.getElementById('vg-owner').addEventListener('click', e => { const b = e.target.closest('[data-owner]'); if (b) { filter = b.dataset.owner; store.set('vehicleOwner', filter); draw(); } });
      document.getElementById('vg-table').addEventListener('click', () => { store.set('vehicleMode', 'table'); route(false); });
      draw();
    },

    // マスタの表（出来合いの部品版）。表は Tabulator、上の道具は Shoelace。直した内容の持ち方は masterSheet と同じ（2026-12-23）
    masterTab(kind, query) {
      const def = MS_DEF[kind], cols = def.cols, undoStack = [];
      let filter = 'all', table = null;
      const edited = () => msEdits[kind] = msEdits[kind] || {};
      const checked = () => msChecked[kind] = msChecked[kind] || {};
      page(def.title, '', `
        <div class="mt-top">
          <sl-radio-group id="mt-filter" size="small" value="all" aria-label="絞り込み"></sl-radio-group>
          <sl-input id="mt-q" size="small" type="search" clearable placeholder="${esc(def.noun)}を探す" value="${esc(query.q || '')}" aria-label="${esc(def.noun)}を探す"></sl-input>
          <span class="mt-count" id="mt-count" aria-live="polite"></span>
          <span class="mt-note" id="mt-note" aria-live="polite"></span>
          <span class="mt-actions">
            ${kind === 'vehicles' ? '<sl-button id="mt-gallery" size="small" variant="default" outline>ギャラリー</sl-button>' : ''}
            <sl-button id="mt-undo" size="small" variant="text" hidden>元に戻す</sl-button>
            <sl-button id="mt-reset" size="small" variant="text" hidden>すべて戻す</sl-button>
            <sl-button id="mt-add" size="small" variant="primary">＋ 行を足す</sl-button>
            <sl-button id="mt-csv" size="small" variant="default" outline>CSV</sl-button>
          </span>
        </div>
        <div class="mt-wrap"><div id="mt-table"></div></div>`);
      const $ = id => document.getElementById(id);
      const note = t => { $('mt-note').textContent = t; };
      $('mt-gallery')?.addEventListener('click', () => { store.set('vehicleMode', 'gallery'); route(false); });
      const build = () => msInspect(kind, msRows(kind)).map(r => ({ ...r, _ok: !!checked()[r.key], _flags: r.flags.join('、'), _chg: r.isNew ? '*' : Object.keys(edited()[r.key] || {}).join(',') }));
      const isChanged = (d, k) => d.isNew || (edited()[d.key] && k in edited()[d.key]);
      const setVal = (r, col, v) => {
        const k = col.k, before = String(r[k] ?? '');
        if (before === v) return null;
        if (r.isNew) { const a = (msAdded[kind] || []).find(x => x.key === r.key); if (a) a[k] = v; }
        else {
          const e = edited(); e[r.key] = e[r.key] || {};
          if (String(r.orig[k] ?? '') === v) { delete e[r.key][k]; if (!Object.keys(e[r.key]).length) delete e[r.key]; } else e[r.key][k] = v;
        }
        if (kind === 'materials' && k === 'price') applyMaterialPrice(r.key, v);
        return { r: r.key, k, before, n: reflectRename(kind, k, before, v) };
      };
      const pass = d => {
        if (filter === 'flag' && !d.flags.length) return false;
        if (filter === 'changed' && !(d.isNew || edited()[d.key])) return false;
        if (filter === 'todo' && checked()[d.key]) return false;
        const q = normName($('mt-q').value || '');
        return !q || cols.some(c => normName(d[c.k]).includes(q));
      };
      const chips = () => {
        const all = table ? table.getData() : build();
        const n = { all: all.length, flag: all.filter(r => r.flags.length).length, changed: all.filter(r => r.isNew || edited()[r.key]).length, todo: all.filter(r => !checked()[r.key]).length };
        const g = $('mt-filter');
        g.innerHTML = [['all', 'すべて'], ['flag', '要チェック'], ['changed', '直した'], ['todo', '未確認']].map(([k, l]) => `<sl-radio-button value="${k}">${l}<span class="mt-n">${n[k]}</span></sl-radio-button>`).join('');
        g.value = filter;
        $('mt-undo').hidden = !undoStack.length;
        $('mt-reset').hidden = !n.changed;
      };
      const refresh = () => table.replaceData(build()).then(() => { table.refreshFilter(); chips(); });
      const tick = '<svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true"><path d="M3 8.500 6.500 12 13 4.500" fill="none" stroke="currentColor" stroke-width="2.200" stroke-linecap="round" stroke-linejoin="round"/></svg>';
      const columns = [
        { title: '', field: '_ok', width: 44, hozAlign: 'center', headerSort: false, resizable: false, cssClass: 'mt-okcol',
          formatter: cell => `<span class="mt-ok${cell.getValue() ? ' is-on' : ''}" role="checkbox" aria-checked="${!!cell.getValue()}" aria-label="確認済み">${tick}</span>`,
          cellClick: (e, cell) => { const d = cell.getData(); if (checked()[d.key]) delete checked()[d.key]; else checked()[d.key] = new Date().toISOString().slice(0, 10); saveMs(); cell.getRow().update({ _ok: !!checked()[d.key] }).then(() => { table.refreshFilter(); chips(); }); } },
        ...cols.map(c => {
          const values = c.list ? [...new Set(c.list())].filter(Boolean).sort((x, y) => x.localeCompare(y, 'ja')) : null;
          return { title: c.l, field: c.k, width: Math.round(c.w * 16), cssClass: c.ro ? 'mt-ro' : '',
            editor: c.ro ? false : values ? 'list' : 'input',
            editorParams: values ? { values, autocomplete: true, freetext: true, allowEmpty: true, listOnEmpty: true, clearable: true } : { selectContents: true },
            headerFilter: values ? 'list' : 'input', headerFilterPlaceholder: 'しぼる',
            headerFilterParams: values ? { values, clearable: true } : {},
            sorter: (x, y) => String(x ?? '').localeCompare(String(y ?? ''), 'ja', { numeric: true }),
            formatter: cell => { cell.getElement().classList.toggle('is-changed', !c.ro && !!isChanged(cell.getData(), c.k)); return esc(cell.getValue() ?? ''); } };
        }),
        ...(def.useLabel ? [{ title: def.useLabel, field: 'uses', width: 92, hozAlign: 'right', sorter: 'number', cssClass: 'mt-num', formatter: cell => cell.getValue() ? num(cell.getValue()) : '<span class="mt-zero">0</span>' }] : []),
        { title: 'チェック', field: '_flags', minWidth: 160, headerFilter: 'input', headerFilterPlaceholder: 'しぼる', formatter: cell => String(cell.getValue() || '').split('、').filter(Boolean).map(f => `<span class="mt-flag">${esc(f)}</span>`).join('') },
      ];
      table = new Tabulator('#mt-table', {
        data: build(), index: 'key', columns, layout: 'fitColumns', height: '100%', placeholder: '該当するものはありません',
        columnDefaults: { headerSortTristate: true, vertAlign: 'middle' },
        editTriggerEvent: 'dblclick', selectableRange: 1, selectableRangeColumns: false, selectableRangeRows: false, selectableRangeClearCells: false,
        clipboard: 'copy', clipboardCopyStyled: false, clipboardCopyRowRange: 'range', clipboardCopyConfig: { columnHeaders: false, rowHeaders: false },
        rowFormatter: row => row.getElement().classList.toggle('is-new', !!row.getData().isNew),
      });
      table.on('tableBuilt', () => { if (!$('mt-filter')) return; table.setFilter(pass); chips(); });   // 作っている間に別の画面へ移ったときは何もしない
      table.on('dataFiltered', (f, rows) => { const n = $('mt-count'); if (n) n.textContent = `${num(rows.length)}件`; });
      table.on('cellEdited', cell => {
        const c = cols.find(x => x.k === cell.getField());
        if (!c) return;
        const d = cell.getData(), v = String(cell.getValue() ?? ''), ch = setVal({ ...d, [c.k]: cell.getOldValue() }, c, v);
        if (!ch) return;
        undoStack.push([ch]); saveMs(); drawNavCount();
        refresh();
        note(ch.n ? `${c.l}を直しました。ほかの画面の${ch.n}か所にも反映しました` : `${c.l}を直しました`);
      });
      $('mt-filter').addEventListener('sl-change', e => { filter = e.currentTarget.value; table.refreshFilter(); });
      $('mt-q').addEventListener('sl-input', () => table.refreshFilter());
      $('mt-q').addEventListener('sl-clear', () => table.refreshFilter());
      $('mt-undo').addEventListener('click', () => {
        const rec = undoStack.pop();
        if (!rec) return;
        const byKey = new Map(msRows(kind).map(r => [r.key, r]));
        rec.reverse().forEach(x => { const r = byKey.get(x.r); if (r) setVal(r, cols.find(c => c.k === x.k), x.before); });
        saveMs(); refresh(); note('元に戻しました');
      });
      $('mt-reset').addEventListener('click', () => {
        msRows(kind).forEach(r => { if (!r.isNew) Object.keys(edited()[r.key] || {}).forEach(k => { reflectRename(kind, k, r[k], r.orig[k]); if (kind === 'materials') applyMaterialPrice(r.key, r.orig[k]); }); });
        delete msEdits[kind]; delete msAdded[kind]; undoStack.length = 0; saveMs(); refresh(); note('すべて戻しました');
      });
      $('mt-add').addEventListener('click', () => {
        const key = `new-${Date.now()}`, row = { key };
        cols.forEach(c => { row[c.k] = c.k === 'id' ? '新規' : ''; });
        msAdded[kind] = [row, ...(msAdded[kind] || [])];
        saveMs();
        filter = 'all'; $('mt-q').value = ''; table.clearHeaderFilter(); table.clearSort();
        refresh().then(() => table.scrollToRow(key, 'top', false)).then(() => { const f = (cols.find(c => !c.ro && c.k === 'name') || cols.find(c => !c.ro)).k; table.getRow(key).getCell(f).edit(true); }).catch(() => {});
        note('行を足しました。そのまま打てます');
      });
      $('mt-csv').addEventListener('click', () => {
        const safe = v => `"${String(v ?? '').replace(/"/g, '""')}"`;
        const text = [cols.map(c => safe(c.l)).join(','), ...table.getData('active').map(r => cols.map(c => safe(r[c.k])).join(','))].join('\r\n');
        const a = document.createElement('a');
        a.href = URL.createObjectURL(new Blob(['\ufeff' + text], { type: 'text/csv' }));
        a.download = `${def.title}マスタ.csv`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 1000);
      });
    },

    masterSheet(kind, query) {
      if (window.Tabulator && !isNarrow() && store.get('oldTable') !== '1') return views.masterTab(kind, query);
      if (kind === 'vehicles' && (query || {}).old != null && store.get('vehicleMode') !== 'table' && window.Figures3D?.supported()) return views.vehicleGallery();
      const def = MS_DEF[kind];
      const cols = def.cols;
      let filter = 'all', sort = null, sel = null, editing = false, shown = [];
      const undoStack = [];
      page(def.title, 'マスタを直すと、同じ名前を使っている工事・加工・人員配置・出面にも反映します。元のシートにはまだ書き込みません。', `
        <div class="ms-top">
          ${kind === 'vehicles' ? '<div class="pp-seg" role="group" aria-label="表示の切り替え"><button type="button" id="ms-gallery" aria-pressed="false">ギャラリー</button><button type="button" class="is-on" aria-pressed="true">テーブル</button></div>' : ''}
          <div class="ms-chips" id="ms-chips" role="group" aria-label="絞り込み"></div>
          <input class="ms-search" id="q" type="search" value="${esc(query.q || '')}" placeholder="${esc(def.noun)}を探す" aria-label="${esc(def.noun)}を探す">
          <button type="button" class="ms-btn" id="ms-add">＋ 行を足す</button>
          <button type="button" class="ms-btn" id="ms-csv">CSVで出す</button>
        </div>
        <div class="ms-status" id="ms-status" aria-live="polite"></div>
        <div class="ms-wrap" id="area" tabindex="-1"><table class="ms-grid"><colgroup><col style="width:2.75rem">${cols.map(c => `<col style="width:${c.w}rem">`).join('')}${def.useLabel ? '<col style="width:5rem">' : ''}<col></colgroup>
          <thead id="ms-head"></thead><tbody id="ms-body"></tbody></table><input id="ms-proxy" class="ms-proxy" type="text" autocomplete="off" spellcheck="false" aria-label="マスの入力"></div>
        ${cols.filter(c => c.list).map(c => `<datalist id="ms-list-${c.k}">${[...new Set(c.list())].map(v => `<option value="${esc(v)}">`).join('')}</datalist>`).join('')}`);
      document.getElementById('ms-gallery')?.addEventListener('click', () => { store.set('vehicleMode', 'gallery'); route(false); });
      const body = document.getElementById('ms-body'), head = document.getElementById('ms-head'), wrap = document.getElementById('area');
      const edited = () => msEdits[kind] = msEdits[kind] || {};
      const checked = () => msChecked[kind] = msChecked[kind] || {};
      const cellVal = (r, c) => String(r[cols[c].k] ?? '');
      const isChanged = (r, k) => r.isNew || (edited()[r.key] && k in edited()[r.key]);
      const setVal = (r, col, v) => {
        // 新しい値を入れる。返り値は反映した数
        const k = col.k, before = String(r[k] ?? '');
        if (before === v) return null;
        if (r.isNew) { const a = (msAdded[kind] || []).find(x => x.key === r.key); if (a) a[k] = v; }
        else {
          const e = edited(); e[r.key] = e[r.key] || {};
          if (String(r.orig[k] ?? '') === v) { delete e[r.key][k]; if (!Object.keys(e[r.key]).length) delete e[r.key]; } else e[r.key][k] = v;
        }
        if (kind === 'materials' && k === 'price') applyMaterialPrice(r.key, v);
        return { r: r.key, k, before, n: reflectRename(kind, k, before, v) };
      };
      const applyBatch = (changes, note) => {
        const rec = changes.filter(Boolean);
        if (!rec.length) return;
        undoStack.push(rec);
        saveMs();
        const n = rec.reduce((t, x) => t + x.n, 0);
        draw();
        const t = n ? `${note}。ほかの画面の${n}か所にも反映しました` : note;
        document.getElementById('ms-note').textContent = t;
        drawNavCount();
      };
      const undo = () => {
        const rec = undoStack.pop();
        if (!rec) return;
        const rows = msRows(kind), byKey = new Map(rows.map(r => [r.key, r]));
        rec.reverse().forEach(x => { const r = byKey.get(x.r); if (r) setVal(r, cols.find(c => c.k === x.k), x.before); r && (r[x.k] = x.before); });
        saveMs();
        draw();
        document.getElementById('ms-note').textContent = '元に戻しました';
      };
      const headDraw = rows => {
        const allOn = rows.length && rows.every(r => checked()[r.key]);
        const arrow = k => sort?.k === k ? (sort.dir === 'asc' ? ' ↑' : ' ↓') : '';
        head.innerHTML = `<tr><th class="ms-check"><input type="checkbox" id="ms-all" ${allOn ? 'checked' : ''} aria-label="表示中をすべて確認済みにする"></th>${cols.map(c => `<th scope="col"><button type="button" data-sort="${c.k}">${esc(c.l)}${arrow(c.k)}</button></th>`).join('')}${def.useLabel ? `<th scope="col" class="num"><button type="button" data-sort="uses">${esc(def.useLabel)}${arrow('uses')}</button></th>` : ''}<th scope="col">チェック</th></tr>`;
      };
      const draw = () => {
        const all = msInspect(kind, msRows(kind));
        const q = normName(document.getElementById('q').value);
        const has = r => !q || cols.some(c => normName(r[c.k]).includes(q));
        const counts = { all: all.length, flag: all.filter(r => r.flags.length).length, changed: all.filter(r => r.isNew || edited()[r.key]).length, todo: all.filter(r => !checked()[r.key]).length };
        document.getElementById('ms-chips').innerHTML = [['all', 'すべて'], ['flag', '要チェック'], ['changed', '直した'], ['todo', '未確認']].map(([k, l]) => `<button type="button" class="flow-chip${filter === k ? ' is-on' : ''}" data-f="${k}" ${filter === k ? 'aria-current="true"' : ''}>${esc(l)} ${counts[k]}</button>`).join('');
        shown = all.filter(has).filter(r => filter === 'flag' ? r.flags.length : filter === 'changed' ? (r.isNew || edited()[r.key]) : filter === 'todo' ? !checked()[r.key] : true);
        if (sort) { const m = sort.dir === 'asc' ? 1 : -1; shown.sort((a, b) => (sort.k === 'uses' ? ((a.uses || 0) - (b.uses || 0)) : String(a[sort.k] ?? '').localeCompare(String(b[sort.k] ?? ''), 'ja', { numeric: true })) * m); }
        headDraw(shown);
        body.innerHTML = shown.length ? shown.map((r, ri) => `<tr class="${checked()[r.key] ? 'is-checked' : ''}"><td class="ms-check"><input type="checkbox" data-check="${esc(r.key)}" ${checked()[r.key] ? 'checked' : ''} aria-label="${esc(r.name || r.key)}を確認済みにする"></td>${cols.map((c, ci) => `<td data-r="${ri}" data-c="${ci}" class="${c.ro ? 'is-ro' : ''}${isChanged(r, c.k) && !c.ro ? ' is-changed' : ''}" tabindex="-1">${esc(r[c.k] ?? '')}</td>`).join('')}${def.useLabel ? `<td class="num ms-uses">${r.uses || '<span class="muted">0</span>'}</td>` : ''}<td class="ms-flags">${r.flags.map(f => `<span class="ms-flag">${esc(f)}</span>`).join('')}</td></tr>`).join('') : `<tr><td colspan="${cols.length + 3}" class="ms-none">当てはまるものはありません</td></tr>`;
        const changedN = counts.changed;
        const st = document.getElementById('ms-status');
        const noteOld = document.getElementById('ms-note')?.textContent || '';
        st.innerHTML = `<span>${shown.length}件${changedN ? ` ／ <b>直した ${changedN}行</b>（元のシートにはまだ入っていません）` : ''}</span><span id="ms-note">${esc(noteOld)}</span><span class="ms-actions">${undoStack.length ? '<button type="button" id="ms-undo">元に戻す</button>' : ''}${changedN ? '<button type="button" id="ms-reset">すべて戻す</button>' : ''}</span>`;
        paint();
      };
      const cellEl = (r, c) => body.querySelector(`td[data-r="${r}"][data-c="${c}"]`);
      // 入力はマスの上に重ねた1つの欄で受ける。日本語入力の1文字目から落とさないため
      const proxy = document.getElementById('ms-proxy');
      const placeProxy = () => {
        const a = sel && cellEl(sel.r, sel.c);
        if (!a) { proxy.style.width = '1px'; proxy.style.height = '1px'; return; }
        const wr = wrap.getBoundingClientRect(), ar = a.getBoundingClientRect();
        proxy.style.left = `${ar.left - wr.left + wrap.scrollLeft - wrap.clientLeft}px`;
        proxy.style.top = `${ar.top - wr.top + wrap.scrollTop - wrap.clientTop}px`;
        proxy.style.width = `${ar.width}px`;
        proxy.style.height = `${ar.height}px`;
        const col = cols[sel.c];
        proxy.readOnly = !!col.ro;
        if (col.list) proxy.setAttribute('list', `ms-list-${col.k}`); else proxy.removeAttribute('list');
        proxy.setAttribute('aria-label', `${col.l}：${cellVal(shown[sel.r], sel.c) || '空'}`);
      };
      const paint = (focus = false) => {
        body.querySelectorAll('.is-sel,.is-active').forEach(td => td.classList.remove('is-sel', 'is-active'));
        if (sel) {
          const r0 = Math.min(sel.r, sel.r2), r1 = Math.max(sel.r, sel.r2), c0 = Math.min(sel.c, sel.c2), c1 = Math.max(sel.c, sel.c2);
          for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) cellEl(r, c)?.classList.add('is-sel');
          const a = cellEl(sel.r, sel.c);
          if (a) { a.classList.add('is-active'); if (focus) a.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }
        }
        placeProxy();
        if (focus && sel && !isNarrow()) proxy.focus({ preventScroll: true });
      };
      const select = (r, c, extend) => {
        if (!shown.length) return;
        r = Math.max(0, Math.min(shown.length - 1, r)); c = Math.max(0, Math.min(cols.length - 1, c));
        sel = extend && sel ? { ...sel, r2: r, c2: c } : { r, c, r2: r, c2: c };
        paint(true);
      };
      let editRow = null, editCol = null, editOld = '';
      const beginEdit = value => {
        if (!sel || editing) return;
        const col = cols[sel.c], row = shown[sel.r];
        if (!row || col.ro) return;
        editing = true; editRow = row; editCol = col; editOld = String(row[col.k] ?? '');
        proxy.classList.add('is-on');
        if (value != null) { proxy.value = value; proxy.focus(); proxy.select(); }
      };
      const finishEdit = (save, move) => {
        if (!editing) return;
        editing = false;
        const val = proxy.value, row = editRow, col = editCol, old = editOld, r = sel.r, c = sel.c;
        proxy.classList.remove('is-on');
        proxy.value = '';
        if (save && val !== old) { const ch = setVal(row, col, val); row[col.k] = val; applyBatch([ch], `${col.l}を直しました`); }
        if (move === 'down') select(r + 1, c);
        else if (move === 'right') select(r, c + 1);
        else if (move === 'left') select(r, c - 1);
        else if (move === 'stay') select(r, c);
      };
      const selText = () => {
        const r0 = Math.min(sel.r, sel.r2), r1 = Math.max(sel.r, sel.r2), c0 = Math.min(sel.c, sel.c2), c1 = Math.max(sel.c, sel.c2), out = [];
        for (let r = r0; r <= r1; r++) { const line = []; for (let c = c0; c <= c1; c++) line.push(cellVal(shown[r], c)); out.push(line.join('\t')); }
        return out.join('\n');
      };
      const eachSel = fn => { const r0 = Math.min(sel.r, sel.r2), r1 = Math.max(sel.r, sel.r2), c0 = Math.min(sel.c, sel.c2), c1 = Math.max(sel.c, sel.c2); for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) fn(r, c); };
      let dragging = false;
      body.addEventListener('mousedown', e => {
        const td = e.target.closest('td[data-c]');
        if (!td) return;
        // スマホは同じマスをもう一度タップで編集。指で表を動かせるよう、選ぶのはタップのときだけ
        if (isNarrow()) return;
        e.preventDefault();
        finishEdit(true);
        dragging = true;
        select(Number(td.dataset.r), Number(td.dataset.c), e.shiftKey);
      });
      body.addEventListener('click', e => {
        if (!isNarrow()) return;
        const td = e.target.closest('td[data-c]');
        if (!td) return;
        finishEdit(true);
        const r = Number(td.dataset.r), c = Number(td.dataset.c);
        if (sel && sel.r === r && sel.c === c) beginEdit(cellVal(shown[r], c)); else select(r, c);
      });
      body.addEventListener('mouseover', e => { if (!dragging) return; const td = e.target.closest('td[data-c]'); if (td && !editing) select(Number(td.dataset.r), Number(td.dataset.c), true); });
      const stopDrag = () => { dragging = false; };
      document.addEventListener('mouseup', stopDrag);
      body.addEventListener('dblclick', e => { const td = e.target.closest('td[data-c]'); if (td && sel) beginEdit(cellVal(shown[sel.r], sel.c)); });
      proxy.addEventListener('focus', () => { if (!sel && shown.length) select(0, cols.findIndex(c => !c.ro)); });
      proxy.addEventListener('compositionstart', () => { if (!editing) beginEdit(); });
      proxy.addEventListener('input', () => { if (!editing) beginEdit(); });
      proxy.addEventListener('blur', () => finishEdit(true));
      proxy.addEventListener('keydown', e => {
        if (e.isComposing || e.key === 'Process') return;
        if (editing) {
          if (e.key === 'Enter') { e.preventDefault(); finishEdit(true, 'down'); }
          else if (e.key === 'Tab') { e.preventDefault(); finishEdit(true, e.shiftKey ? 'left' : 'right'); }
          else if (e.key === 'Escape') { e.preventDefault(); finishEdit(false, 'stay'); }
          return;
        }
        if (!sel) return;
        const ctrl = e.ctrlKey || e.metaKey, moves = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] };
        if (moves[e.key]) { e.preventDefault(); const [dr, dc] = moves[e.key]; const b = e.shiftKey ? { r: sel.r2, c: sel.c2 } : sel; select(b.r + dr, b.c + dc, e.shiftKey); return; }
        if (e.key === 'Tab') { e.preventDefault(); select(sel.r, sel.c + (e.shiftKey ? -1 : 1)); return; }
        if (e.key === 'Enter' || e.key === 'F2') { e.preventDefault(); beginEdit(cellVal(shown[sel.r], sel.c)); return; }
        if (ctrl && e.key.toLowerCase() === 'z') { e.preventDefault(); undo(); return; }
        if (ctrl && e.key.toLowerCase() === 'c') { e.preventDefault(); navigator.clipboard?.writeText(selText()).catch(() => {}); document.getElementById('ms-note').textContent = 'コピーしました'; return; }
        if (ctrl && e.key.toLowerCase() === 'a') { e.preventDefault(); sel = { r: 0, c: 0, r2: shown.length - 1, c2: cols.length - 1 }; paint(); return; }
        if (e.key === 'Delete' || e.key === 'Backspace') {
          e.preventDefault();
          const ch = [];
          eachSel((r, c) => { if (!cols[c].ro) { ch.push(setVal(shown[r], cols[c], '')); shown[r][cols[c].k] = ''; } });
          const s = { ...sel };
          applyBatch(ch, '空にしました');
          sel = s; paint(true);
        }
        // それ以外の文字はそのまま欄に入り、input で編集が始まる
      });
      proxy.addEventListener('paste', e => {
        if (editing || !sel) return;
        e.preventDefault();
        const grid = e.clipboardData.getData('text/plain').replace(/\r?\n$/, '').split(/\r?\n/).map(l => l.split('\t'));
        const ch = [], r0 = Math.min(sel.r, sel.r2), c0 = Math.min(sel.c, sel.c2);
        const single = grid.length === 1 && grid[0].length === 1;
        const put = (r, c, v) => { if (r < shown.length && c < cols.length && !cols[c].ro) { ch.push(setVal(shown[r], cols[c], v)); shown[r][cols[c].k] = v; } };
        if (single) eachSel((r, c) => put(r, c, grid[0][0]));
        else grid.forEach((line, y) => line.forEach((v, x) => put(r0 + y, c0 + x, v)));
        const s = { ...sel };
        applyBatch(ch, `${ch.filter(Boolean).length}マス貼り付けました`);
        sel = s; paint(true);
      });
      wrap.addEventListener('change', e => {
        const c = e.target.closest('[data-check]');
        if (c) { if (c.checked) checked()[c.dataset.check] = new Date().toISOString().slice(0, 10); else delete checked()[c.dataset.check]; saveMs(); const s = sel; draw(); sel = s; paint(); return; }
        if (e.target.id === 'ms-all') { shown.forEach(r => { if (e.target.checked) checked()[r.key] = new Date().toISOString().slice(0, 10); else delete checked()[r.key]; }); saveMs(); draw(); }
      });
      head.addEventListener('click', e => { const b = e.target.closest('[data-sort]'); if (!b) return; const k = b.dataset.sort; sort = sort?.k === k ? (sort.dir === 'asc' ? { k, dir: 'desc' } : null) : { k, dir: 'asc' }; sel = null; draw(); });
      document.getElementById('ms-chips').addEventListener('click', e => { const b = e.target.closest('[data-f]'); if (b) { filter = b.dataset.f; sel = null; draw(); } });
      document.getElementById('q').addEventListener('input', () => { sel = null; draw(); });
      document.getElementById('ms-status').addEventListener('click', e => {
        if (e.target.id === 'ms-undo') undo();
        if (e.target.id === 'ms-reset') {
          const rows = msRows(kind);
          rows.forEach(r => { if (!r.isNew) Object.keys(edited()[r.key] || {}).forEach(k => { reflectRename(kind, k, r[k], r.orig[k]); if (kind === 'materials') applyMaterialPrice(r.key, r.orig[k]); }); });
          delete msEdits[kind]; delete msAdded[kind]; undoStack.length = 0; saveMs(); sel = null; draw();
          document.getElementById('ms-note').textContent = 'すべて戻しました';
        }
      });
      document.getElementById('ms-add').addEventListener('click', () => {
        const key = `new-${Date.now()}`, row = { key };
        cols.forEach(c => { row[c.k] = c.k === 'id' ? '新規' : ''; });
        msAdded[kind] = [row, ...(msAdded[kind] || [])];
        saveMs();
        filter = 'all'; sort = null; document.getElementById('q').value = '';
        draw();
        wrap.scrollTop = 0;
        select(0, cols.findIndex(c => !c.ro && (c.k === 'name' || c.k === 'company')));
        document.getElementById('ms-note').textContent = '行を足しました。そのまま打てます';
      });
      document.getElementById('ms-csv').addEventListener('click', () => {
        const safe = v => `"${String(v ?? '').replace(/"/g, '""')}"`;
        const text = [cols.map(c => safe(c.l)).join(','), ...shown.map(r => cols.map(c => safe(r[c.k])).join(','))].join('\r\n');
        const a = document.createElement('a');
        a.href = URL.createObjectURL(new Blob(['﻿' + text], { type: 'text/csv' }));
        a.download = `${def.title}マスタ.csv`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 1000);
      });
      draw();
    },

  };

  function partnerText(r, sep = '、') {
    return r.partners.map(m => {
      const names = m.group ? (r.helpers || []).filter(h => h.company === m.group).map(h => h.name) : [];
      return `${m.name} ${m.ninku}${names.length ? `（${names.join('・')}）` : ''}`;
    }).join(sep);
  }
  function reportColumns(withSite) {
    return [
      { key: 'date', label: '日付', html: r => esc(d(r.date)) },
      ...(withSite ? [{ key: 'code', label: '案件ID', html: r => `<span class="id-text">${esc(r.code || '—')}</span>` }, { key: 'site', label: '現場名', html: r => M.byCode[r.code] ? link(`#/projects/${r.code}`, r.site || r.code) : esc(r.site || '—') }] : []),
      { key: 'reporter', label: '報告者' },
      { key: 'membersText', label: '自社', sortVal: r => r.members.length, html: r => esc(r.members.map(m => `${m.name} ${m.ninku}${m.ot ? `（残${m.ot}分）` : ''}`).join('、')), csv: r => r.members.map(m => `${m.name} ${m.ninku}`).join(' / ') },
      { key: 'own', label: '自社人工', num: true },
      // グループの応援は、協力明細の名前を添える
      { key: 'partnersText', label: '協力会社', sortVal: r => r.partners.length, html: r => r.partners.length ? esc(partnerText(r)) : '—', csv: r => partnerText(r, ' / ') },
      { key: 'partner', label: '協力人工', num: true },
      { key: 'memo', label: 'MEMO', html: r => `${r.isTest ? levelTag('テスト') + ' ' : ''}${esc(r.memo || '')}` },
      { key: 'id', label: '報告ID' },
    ];
  }
  function kakoColumns(withSite) {
    return [
      { key: 'id', label: '加工ID', html: k => withSite ? `<span class="id-text">${esc(k.id)}</span>` : link(`#/kako/${k.id}`, k.id) },
      { key: 'status', label: '進捗', html: k => statusTag(k.status) },
      { key: 'due', label: '納期', html: k => esc(d(k.due)) },
      ...(withSite ? [{ key: 'code', label: '案件ID', html: k => k.code ? `<span class="id-text">${esc(k.code)}</span>` : levelTag('確認') + ' 空' }, { key: 'name', label: '案件名', html: k => link(`#/kako/${k.id}`, k.name || k.id) }, { key: 'customer', label: '顧客', html: k => k.customer ? esc(k.customer) : levelTag('確認') + ' 空' }] : []),
      { key: 'requester', label: '依頼者' },
      { key: 'amount', label: '請求（税抜）', num: true, html: k => esc(yen(k.amount)) },
      { key: 'cost', label: '原価', num: true, html: k => esc(yen(k.cost)) },
      { key: 'billing', label: '請求進捗' },
    ];
  }
  function checkColumns(withTarget) {
    return [
      { key: 'kind', label: '種類' },
      { key: 'level', label: '扱い', html: c => levelTag(c.level) },
      ...(withTarget ? [{ key: 'target', label: '対象', html: c => link(c.link, c.target) }] : []),
      { key: 'message', label: '内容', wrap: true },
    ];
  }

  // ===== 道案内 =====
  const NAV = [
    [null, [['#/', 'home', 'ホーム']]], // 「確認が必要」「しろに聞く」はメニューから外した（2026-11-26 白石さん）
    ['工事管理', [['#/projects', 'projects', '工事管理'], ['#/plan', 'plan', '人員配置'], ['#/safety', 'safety', '安全書類']]],
    ['加工', [['#/kako', 'kako', '加工の状況'], ['#/kakobill', 'kakobill', '加工の請求']]], // 状況と請求に分けた（2026-11-26 白石さん）
    ['請求管理', [['#/billing', 'billing', '請求'], ['#/demen', 'demen', '出面'], ['#/kintai', 'kintai', '勤怠']]],
    ['その他', [['#/alcohol', 'alcohol', 'アルコール']]],
    ['マスタ', [['#/m/customers', 'm/customers', '顧客'], ['#/m/partners', 'm/partners', '協力会社'], ['#/m/workers', 'm/workers', '作業員'], ['#/m/vehicles', 'm/vehicles', '車両'], ['#/m/materials', 'm/materials', '材料単価']]],
  ];
  // メニューの線画アイコン（18px・線の太さ1.6で統一）
  const NAV_ICON = {
    shiro: '<path d="M12 3.500 13.800 9l5.700 1.800-5.700 1.800L12 18l-1.800-5.400L4.500 10.800 10.200 9z"/><path d="M18.500 15.500v4"/><path d="M16.500 17.500h4"/>',
    home: '<path d="M3 11 12 4l9 7"/><path d="M5.5 9.5V20h13V9.5"/><path d="M10 20v-5.5h4V20"/>',
    checks: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5v5.5"/><path d="M12 16.2v.1"/>',
    projects: '<path d="M3 20h18"/><path d="M5 20V9l7-5 7 5v11"/><path d="M9.5 20v-6h5v6"/>',
    plan: '<rect x="3.5" y="5" width="17" height="15" rx="2"/><path d="M3.5 10h17"/><path d="M8 3v4"/><path d="M16 3v4"/><path d="M8 14h3"/><path d="M13 14h3"/>',
    kako: '<path d="M4 18 14 8"/><path d="m12 6 2.5-2.5 6 6L18 12"/><path d="m12 6 6 6"/><path d="M3 21l3-1-2-2z"/>',
    safety: '<path d="M12 3 4.500 6v5.500c0 4.500 3.200 7.800 7.500 9.500 4.300-1.700 7.500-5 7.500-9.500V6z"/><path d="m8.800 12 2.200 2.200 4.200-4.400"/>',
    'm/materials': '<path d="M3 8.500 12 4l9 4.500-9 4.500z"/><path d="m3 12.500 9 4.500 9-4.500"/><path d="m3 16.500 9 4.500 9-4.500"/>',
    kakonew: '<rect x="3.500" y="5" width="17" height="12" rx="1.500"/><path d="M8 21h8"/><path d="M12 17v4"/><path d="m9 11 2 2 4-4"/>',
    kakobill: '<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M8.500 7h7"/><path d="M8.500 12h.1"/><path d="M12 12h.1"/><path d="M15.500 12h.1"/><path d="M8.500 16.500h.1"/><path d="M12 16.500h.1"/><path d="M15.500 16.500h.1"/>',
    billing: '<path d="M6 3h12v18l-3-1.8L12 21l-3-1.8L6 21z"/><path d="M9.5 8 12 11.5 14.5 8"/><path d="M9.5 12h5"/><path d="M12 11.5V16"/>',
    demen: '<rect x="5" y="4.5" width="14" height="16.5" rx="2"/><path d="M9 3h6v3H9z"/><path d="m9 13 2 2 4-4.5"/>',
    kintai: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7v5l3.5 2"/>',
    alcohol: '<path d="M12 3.5c3.5 4.5 6 7.5 6 11a6 6 0 0 1-12 0c0-3.5 2.500-6.500 6-11Z"/>',
    'm/customers': '<path d="M4 21V5.500L12 3v18"/><path d="M12 9.500 20 12v9"/><path d="M2.500 21h19"/><path d="M7.500 9h1"/><path d="M7.500 13h1"/><path d="M7.500 17h1"/>',
    'm/partners': '<circle cx="9" cy="8" r="3.500"/><path d="M3 20c.5-4 3-6 6-6s5.500 2 6 6"/><path d="M16 4.800a3.500 3.500 0 0 1 0 6.400"/><path d="M18 14.500c1.800.7 2.800 2.700 3 5.500"/>',
    'm/workers': '<path d="M4.500 13a7.500 7.500 0 0 1 15 0"/><path d="M3 13.500h18"/><path d="M10 6v4"/><path d="M14 6v4"/><path d="M7 17c1 2.500 2.800 3.500 5 3.500s4-1 5-3.500"/>',
    'm/vehicles': '<path d="M2.500 6h11v11h-11z"/><path d="M13.500 10H18l3.500 3.500V17h-8"/><circle cx="7" cy="18" r="2"/><circle cx="17" cy="18" r="2"/>',
  };
  const navIcon = k => `<svg class="nav-icon" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${NAV_ICON[k] || ''}</svg>`;
  const navList = items => `<ul class="dads-menu-list">${items.map(([h, k, l, n]) => `<li><a class="dads-menu-list__item" data-type="standard" data-size="regular" data-nav="${k}" href="${h}" title="${esc(l)}">${navIcon(k)}<span class="dads-menu-list__label">${esc(l)}</span>${n ? `<span class="nav-count" aria-label="${n}件">${n}</span>` : ''}</a></li>`).join('')}</ul>`;
  const navHtml = NAV.map(([title, items]) => `${title ? `<h2>${esc(title)}</h2>` : ''}${navList(items)}`).join('');
  document.getElementById('nav').innerHTML = navHtml;
  document.getElementById('nav-m').innerHTML = navHtml;
  // 左のメニューをたたんでアイコンだけにする。表を広く使いたいとき用
  const layoutEl = document.querySelector('.layout'), railBtn = document.getElementById('nav-rail');
  const setRail = on => {
    layoutEl.classList.toggle('rail', on);
    railBtn.setAttribute('aria-expanded', String(!on));
    railBtn.setAttribute('aria-label', on ? 'メニューを開く' : 'メニューをたたむ');
    railBtn.title = on ? 'メニューを開く' : 'メニューをたたむ';
  };
  setRail(store.get('navRail') === '1');
  railBtn.addEventListener('click', () => {
    const on = !layoutEl.classList.contains('rail');
    setRail(on);
    store.set('navRail', on ? '1' : '0');
  });
  const drawer = document.getElementById('nav-drawer');
  document.getElementById('menu').addEventListener('click', () => drawer.showModal());
  document.getElementById('nav-close').addEventListener('click', () => drawer.close());
  drawer.addEventListener('click', e => { if (e.target === drawer || e.target.closest('[data-nav]')) drawer.close(); });

  // ===== どこからでも探す =====
  const searchDlg = document.getElementById('search-dlg'), searchInput = document.getElementById('search-input'), searchList = document.getElementById('search-list');
  // 全角半角と、ひらがな・カタカナの違いを無視して比べる
  const normText = t => String(t ?? '').normalize('NFKC').toLowerCase().replace(/[ぁ-ゖ]/g, c => String.fromCharCode(c.charCodeAt(0) + 0x60));
  const searchItems = () => {
    const items = [];
    const add = (group, title, sub, href, extra = '') => items.push({ group, title, sub, href, text: normText(`${title} ${sub} ${extra}`), head: normText(title) });
    NAV.forEach(([, list]) => list.forEach(([h, , l]) => add('画面', l, '', h)));
    M.projects.filter(p => inCompany(p.company)).forEach(p => add('工事', p.site || p.code, `${p.code} ／ ${p.customer} ／ ${p.status || '進捗なし'}`, `#/projects/${p.code}`, p.name));
    M.workers.forEach(w => add('人', w.name, `出面 ${w.reports}件`, `#/demen?q=${encodeURIComponent(w.name)}`));
    M.partners.forEach(x => add('協力会社', x.name, `出面 ${x.reports}件`, `#/demen?q=${encodeURIComponent(x.name)}`));
    M.customers.filter(c => c.projects.some(p => inCompany(p.company))).forEach(c => add('顧客', c.name, `工事 ${c.projects.length}件`, `#/projects?q=${encodeURIComponent(c.name)}`, c.aliases.join(' ')));
    M.kako.filter(k => inCompany(k.company)).forEach(k => add('加工', k.id, `${k.name} ／ ${k.customer}`, `#/kako?q=${encodeURIComponent(k.id)}`));
    M.vehicles.forEach(v => add('車両', v.name, v.owner, '#/m/vehicles'));
    window.AppNextCtx?.searchExtra?.(add, items);
    return items;
  };
  let searchPool = [], searchActive = 0;
  const drawSearch = () => {
    const words = normText(searchInput.value).split(/\s+/).filter(Boolean);
    let groups;
    if (!words.length) {
      // 何も入れていないときは、よく開く「工事中」を出す
      groups = [...(window.AppNextCtx?.searchEmpty?.(searchPool) || []), ['工事中', searchPool.filter(i => i.group === '工事' && i.sub.endsWith('工事中')).slice(0, 8)]];
    } else {
      const hits = searchPool.filter(i => words.every(w => i.text.includes(w)));
      const order = i => (i.head.startsWith(words[0]) ? 0 : i.head.includes(words[0]) ? 1 : 2);
      // 操作は下に置く。Enter をすぐ押しても、開くだけで何も変わらないように
      groups = ['画面', '工事', '人', '協力会社', '顧客', '加工', '車両', '操作', 'しろに聞く'].map(g => [g, hits.filter(i => i.group === g).sort((a, b) => order(a) - order(b)).slice(0, 6)]);
    }
    let n = 0;
    const html = groups.filter(([, list]) => list.length).map(([g, list]) => `<div role="group" aria-label="${esc(g)}"><p class="search-group">${esc(g)}</p>${list.map(i => `<a role="option" id="search-opt-${n++}" class="search-opt" href="${esc(i.href)}" aria-selected="false"><span class="search-title">${esc(i.title)}</span>${i.sub ? `<span class="search-sub">${esc(i.sub)}</span>` : ''}</a>`).join('')}</div>`).join('');
    searchList.innerHTML = html || '<p class="search-none">見つかりませんでした。言葉を短くすると見つかることがあります。</p>';
    searchActive = 0;
    markSearch();
    live.textContent = `${n}件`;
  };
  const markSearch = () => {
    const opts = [...searchList.querySelectorAll('[role="option"]')];
    opts.forEach((o, i) => o.setAttribute('aria-selected', String(i === searchActive)));
    if (opts[searchActive]) { searchInput.setAttribute('aria-activedescendant', opts[searchActive].id); opts[searchActive].scrollIntoView({ block: 'nearest' }); }
    else searchInput.removeAttribute('aria-activedescendant');
  };
  const openSearch = () => {
    if (searchDlg.open || document.querySelector('dialog[open]')) return;
    searchPool = searchItems();
    searchInput.value = '';
    searchDlg.showModal();
    searchInput.focus();
    drawSearch();
  };
  searchInput.addEventListener('input', drawSearch);
  searchInput.addEventListener('keydown', e => {
    if (e.isComposing) return;
    const opts = [...searchList.querySelectorAll('[role="option"]')];
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (opts.length) { searchActive = (searchActive + (e.key === 'ArrowDown' ? 1 : -1) + opts.length) % opts.length; markSearch(); }
    }
    if (e.key === 'Enter' && opts[searchActive]) {
      e.preventDefault();
      opts[searchActive].click();
    }
  });
  searchList.addEventListener('click', e => { if (e.target.closest('a')) searchDlg.close(); });
  searchDlg.addEventListener('click', e => { if (e.target === searchDlg) searchDlg.close(); });
  document.getElementById('search-close').addEventListener('click', () => searchDlg.close());
  document.getElementById('search-open').addEventListener('click', openSearch);
  document.addEventListener('keydown', e => {
    if (e.isComposing) return;
    const typing = e.target.closest?.('input, textarea, select, [contenteditable]');
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); openSearch(); }
    else if (e.key === '/' && !typing && !e.ctrlKey && !e.metaKey && !e.altKey) { e.preventDefault(); openSearch(); }
  });

  function route(focus = true) {
    moveFocus = focus !== false;
    const [pathPart, queryPart = ''] = (location.hash.slice(1) || '/').split('?');
    const path = pathPart.split('/').filter(Boolean).map(decodeURIComponent);
    const query = Object.fromEntries(new URLSearchParams(queryPart));
    const top = path[0] || 'home';
    drawNavCount();
    document.querySelectorAll('[data-nav]').forEach(a => {
      const on = a.dataset.nav === (top === 'm' ? `m/${path[1]}` : top);
      a.toggleAttribute('data-current', on);
      if (on) { a.setAttribute('aria-current', 'page'); const group = a.closest('details'); if (group) group.open = true; } else a.removeAttribute('aria-current');
    });
    if (top === 'projects' && path[1]) return views.project(path.slice(1));
    if (top === 'm') return views.m(path.slice(1), query);
    (views[top] || (() => page('ページが見つかりません', '<a href="#/">ホームへ</a>', '')))(path.slice(1), query);
  }
  // マウスで切り替えただけなら太い枠を出さない（キーボードの操作では出る）
  main.addEventListener('mousedown', e => { if (e.target.closest('.view-tabs .dads-tab__tab')) e.preventDefault(); });
  window.addEventListener('hashchange', () => route());
  narrowQuery.addEventListener('change', () => route(false)); // 幅が変わったら表とカードを切り替える
  // 追加機能（next.js）へ、画面を作る道具を渡す。next.js がなくても今までどおり動く
  window.AppNextCtx = { M, views, page, esc, yen, num, d, store, live, main, route, inCompany, companySel, allAsks, askAnswers, openAskCount, drawNavCount, ASK_TOPICS, commitEdit, saveEdits, parseCell, applyEdit, originals, getEdits: () => edits, safetyOf, saveSafety, safetyShared, safetyProgress, safetyDocOf, SAFETY_TO, SAFETY_GROUPS, SAFETY_STATE, meName, familyName, chooseMe, findProject, siteHref, siteSpot, invMoney, invoicesOf, breadcrumb, isNarrow, readJson, statusTag, openSearch, normText, FIELDS };
  // 加工の請求・加工計算（kakobill.js）。next.js が画面を包む前に入れる
  window.AppKako?.({ ...window.AppNextCtx, dataTable, viewTabs, markTabs, link, KAKO_M, MS, msRows, normName });
  try { window.AppNext?.(window.AppNextCtx); } catch (e) { console.error('追加機能を読めませんでした', e); }
  route();
  if (!meName() && store.get('meSkip') !== '1') chooseMe();
})();
