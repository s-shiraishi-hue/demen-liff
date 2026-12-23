// シートの行を、画面で使う形にそろえる。おかしな値は checks に集める。
(function () {
  const COMPANY = { 1: '白石', 3: '中嶋', 5: '山下' };
  const STATUSES = ['見積中', '見積完了', '契約確定', '準備中', '工事中', '工事完了', '失注'];
  const s = v => String(v ?? '').trim();
  const money = v => {
    const t = s(v).normalize('NFKC').replace(/[¥,\s]/g, '');
    if (!t) return null;
    const n = Number(t);
    return Number.isFinite(n) ? n : null;
  };
  const date = v => {
    const t = s(v);
    let m = t.match(/^(\d{2})\/(\d{1,2})\/(\d{1,2})$/);
    if (m) return `20${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
    m = t.match(/^(\d{4})[\/-](\d{1,2})[\/-](\d{1,2})/);
    if (m) return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
    return null;
  };
  const key = v => s(v).normalize('NFKC').replace(/株式会社|有限会社|合同会社|\(株\)|\(有\)|\(同\)|\s/g, '');
  const parts = v => s(v) ? s(v).split(/\s*,\s*/) : [];
  const parseWork = v => [...s(v).matchAll(/([^,]+?)×([0-9.]+)\(残([0-9]+)分\)/g)]
    .map(m => ({ name: m[1].trim(), ninku: Number(m[2]), ot: Number(m[3]) }));
  const sum = (a, f) => a.reduce((t, x) => t + (f(x) || 0), 0);
  // 協力会社の名前がグループの会社なら、その短い名前（中嶋・山下・白石）。ちがえば空
  const groupOf = v => { const t = s(v).normalize('NFKC'); return /中嶋板金/.test(t) ? '中嶋' : /山下板金/.test(t) ? '山下' : /白石工業/.test(t) ? '白石' : ''; };

  window.buildModel = function (raw, today) {
    const checks = [];
    const addCheck = (kind, level, target, message, link) => checks.push({ kind, level, target, message, link });

    // 案件
    const projects = [];
    raw.ledger.forEach(r => {
      const no = s(r['案件ID']);
      if (!no || no === '000001') return;
      const addr = s(r['現場住所']);
      const isUrl = /^https?:\/\//.test(addr);
      const code = `${no}-${s(r['枝番']) || '00'}`;
      const p = {
        code, no, company: no[0], companyName: COMPANY[no[0]] || '不明',
        customer: s(r['顧客名（受注元）']), customerKey: key(r['顧客名（受注元）']),
        site: s(r['現場名']), name: s(r['案件名']), owner: s(r['担当区分']),
        folderId: (s(r['📁']).match(/([-_A-Za-z0-9]{20,})$/) || [])[1] || '',
        postal: (addr.match(/〒(\d{3}-\d{4})/) || [])[1] || '',
        address: isUrl ? '' : addr.replace(/^〒\d{3}-\d{4}\s*/, ''), mapUrl: isUrl ? addr : '',
        contractType: s(r['契約種類']), workTypes: parts(r['工事内容']), workStyles: parts(r['勤務形態']),
        start: date(r['工期（自）']), end: date(r['工期（至）']), status: s(r['契約・工事進捗']),
        quoteDue: date(r['見積納期']), quote: money(r['見積金額']), contract: money(r['契約金額']),
        hasOrder: s(r['注文書']), prep: date(r['準備開始予定日']), startPlan: date(r['施工開始予定日']),
      };
      projects.push(p);
      const link = `#/projects/${code}`, label = `${code} ${p.site}`;
      if (p.quote > 0 && p.contract > 0 && (p.quote / p.contract >= 5 || p.contract / p.quote >= 5))
        addCheck('金額の桁', '確認', label, `見積 ${p.quote.toLocaleString()}円と契約 ${p.contract.toLocaleString()}円が5倍以上ちがう`, link);
      if (p.status === '工事中' && p.end && p.end < today)
        addCheck('工期', '確認', label, `工事中なのに工期の終わりが過ぎている（${p.end}）`, link);
      if (p.start && p.end && p.end < p.start)
        addCheck('工期', '確認', label, '工期の終わりが始まりより前', link);
      if (['工事中', '工事完了', '契約確定'].includes(p.status) && p.contract == null)
        addCheck('契約金額なし', '確認', label, `${p.status}なのに契約金額がない`, link);
      if (isUrl) addCheck('住所', '参考', label, '住所がなく地図のリンクだけ', link);
      else if (!addr) addCheck('住所', '参考', label, '住所も地図もない', link);
      if (p.customer === '加工') addCheck('顧客', '確認', label, '顧客名が「加工」（社内用の工事かもしれない）', link);
    });
    const byCode = Object.fromEntries(projects.map(p => [p.code, p]));

    // 顧客
    const custMap = new Map();
    projects.forEach(p => {
      if (!custMap.has(p.customerKey)) custMap.set(p.customerKey, { key: p.customerKey, name: p.customer, aliases: new Set(), projects: [] });
      const c = custMap.get(p.customerKey);
      c.aliases.add(p.customer);
      c.projects.push(p);
      if (p.customer.length > c.name.length) c.name = p.customer;
    });
    const customers = [...custMap.values()].map(c => ({ ...c, aliases: [...c.aliases] }));
    customers.filter(c => c.aliases.length > 1).forEach(c =>
      addCheck('顧客の表記', '確認', c.name, `同じ会社とみなした表記：${c.aliases.join(' ／ ')}`, '#/m/customers'));

    // 出面
    const reports = raw.daily.map(r => {
      const memo = s(r['MEMO']);
      return {
        id: s(r['報告ID']), date: date(r['日付']), month: s(r['請求月']), code: s(r['工事ID']), site: s(r['現場名']),
        reporter: s(r['報告者']), foreman: s(r['職長']), kind: s(r['報告区分']), end: s(r['終了区分']), memo,
        cars: Number(r['車']) || 0, unic: Number(r['ユニック']) || 0,
        isTest: memo.includes('テスト'), company: s(r['工事ID'])[0],
        reportCo: groupOf(r['会社']) || COMPANY[s(r['工事ID'])[0]] || '',
        members: parseWork(r['自社(人工/残業)']), partners: parseWork(r['協力会社(人工/残業)']),
        rawOwn: Number(r['自社人工']) || 0, rawPartner: Number(r['協力人工(合計)']) || 0,
      };
    });
    reports.forEach(d => {
      d.own = sum(d.members, m => m.ninku); d.partner = sum(d.partners, m => m.ninku);
      d.people = raw.partnerDetail.filter(x => s(x['報告ID']) === d.id).map(x => ({ company: s(x['協力会社']), no: s(x['番号']), name: s(x['名前']) }));
      const link = `#/demen?q=${encodeURIComponent(d.id)}`;
      if (d.isTest) addCheck('テストの報告', '除外', d.id, `MEMOに「テスト」：集計から外した（${d.reporter}・${d.site}）`, link);
      if (!byCode[d.code]) addCheck('案件なし', '確認', d.id, `工事ID ${d.code} が台帳にない`, link);
      if (d.own !== d.rawOwn) addCheck('人工の合計', '確認', d.id, `自社人工：元 ${d.rawOwn} / 分けたあと ${d.own}`, link);
      if (d.partner !== d.rawPartner) addCheck('人工の合計', '確認', d.id, `協力人工：元 ${d.rawPartner} / 分けたあと ${d.partner}`, link);
      // グループの応援（中嶋・山下・白石の人）は、協力明細の名前で一人ずつ数える。名前のない分は会社のまま（2026-12-17 白石さん）
      const detail = raw.partnerDetail.filter(x => s(x['報告ID']) === d.id);
      d.partners.forEach(m => { m.group = groupOf(m.name); });
      d.helpers = detail.filter(x => groupOf(x['協力会社']) && s(x['名前']))
        .map(x => ({ name: s(x['名前']), company: groupOf(x['協力会社']), ninku: Number(x['人工']) || 0, ot: Number(x['残業(分)']) || 0 }));
      d.groupNinku = sum(d.partners.filter(m => m.group), m => m.ninku);
      d.outsideNinku = d.partner - d.groupNinku;
      // 明細の名前が、まとめの人数を超えていないか（超えていたら、どちらかの書き間違い）
      d.partners.filter(m => m.group).forEach(m => {
        const named = sum(d.helpers.filter(h => h.company === m.group), h => h.ninku);
        if (named > m.ninku) addCheck('応援の人工', '確認', d.id, `${m.name}：まとめ ${m.ninku} / 名前つきの明細 ${named}`, link);
      });
    });
    const perDay = new Map();
    reports.filter(d => !d.isTest).forEach(d => d.members.forEach(m => {
      const k = `${m.name}|${d.date}`;
      perDay.set(k, (perDay.get(k) || 0) + m.ninku);
    }));
    perDay.forEach((v, k) => {
      if (v > 1) {
        const [n, d] = k.split('|');
        addCheck('1日の人工', '確認', `${n} ${d}`, `合計 ${v} 人工（テストを除く）。試しの報告が混ざっている可能性がある`, `#/demen?q=${encodeURIComponent(n)}`);
      }
    });

    // 協力会社・作業員（今は出面に出てきた名前だけ）
    const partnerMap = new Map();
    reports.forEach(d => d.partners.forEach(m => {
      const k = key(m.name);
      if (!partnerMap.has(k)) partnerMap.set(k, { key: k, name: m.name, reports: 0, ninku: 0, last: '' });
      const x = partnerMap.get(k);
      if (!d.isTest) { x.reports++; x.ninku += m.ninku; }
      if (d.date > x.last) x.last = d.date;
    }));
    const partners = [...partnerMap.values()].map(x => ({ ...x, alsoCustomer: custMap.has(x.key) }));
    customers.forEach(c => { c.alsoPartner = partnerMap.has(c.key); });
    const workerMap = new Map();
    reports.forEach(d => d.members.forEach(m => {
      if (!workerMap.has(m.name)) workerMap.set(m.name, { name: m.name, reports: 0, ninku: 0, last: '' });
      const x = workerMap.get(m.name);
      if (!d.isTest) { x.reports++; x.ninku += m.ninku; }
      if (d.date > x.last) x.last = d.date;
    }));
    const workers = [...workerMap.values()];

    // 加工
    const kako = raw.kako.map(r => {
      const code = s(r['案件ID']);
      const customerKey = key(r['顧客名']);
      const o = {
        id: s(r['加工ＩＤ']), status: s(r['加工進捗']), due: date(r['納期']), requester: s(r['依頼者']), code,
        name: s(r['案件名']), memo: s(r['現場名メモ']), customer: s(r['顧客名']), billing: s(r['請求進捗']),
        amount: money(r['請求金額小計(税抜)']), amountTax: money(r['請求小計(税込)']), cost: money(r['原価小計']),
        company: code ? code[0] : '1',
      };
      if (!code) addCheck('加工の案件ID', '確認', o.id, `案件IDが空：請求につなげない（${o.name || '名前なし'}）`, `#/kako?q=${encodeURIComponent(o.id)}`);
      if (!o.customer) addCheck('顧客', '確認', o.id, `顧客名が空（${o.name || '名前なし'}）`, `#/kako?q=${encodeURIComponent(o.id)}`);
      o.customerKey = customerKey;
      o.lines = raw.kakoLines.filter(l => s(l['加工ID']) === o.id).map(l => ({
        no: s(l['管理番号']), price: money(l['価格(1本あたり)']), qty: money(l['本数']), amount: money(l['請求金額']), cost: money(l['原価']), note: s(l['備考']),
      }));
      return o;
    });

    // 請求予定（案件タブ）
    const billing = raw.billing.map(r => ({
      code: s(r['案件']), status: s(r['ステータス']), item: s(r['項目']), plan: date(r['請求予定日']),
      amount: money(r['請求額']), billed: date(r['請求日']), by: s(r['請求者']),
    }));
    projects.forEach(p => {
      p.bills = billing.filter(b => b.code === p.code);
      p.billed = sum(p.bills.filter(b => b.billed), b => b.amount);
      p.info = (raw.caseInfo || {})[p.code] || {};
      p.additional = money(p.info.additional) || 0;
      p.remaining = p.contract == null ? null : p.contract + p.additional - p.billed;
      p.cover = (raw.covers || {})[p.code] || '';
      p.reports = reports.filter(d => d.code === p.code);
      p.kako = kako.filter(k => k.code === p.code);
      p.checks = checks.filter(c => c.link === `#/projects/${p.code}`);
    });

    // 車両
    const vehicles = raw.vehicles.map(r => {
      const owner = s(r['所有者']), name = s(r['車両名称']);
      const group = /白石工業|中嶋板金|山下板金/.test(owner);
      return { name, owner, kind: name.includes('ダミー') ? 'ダミー' : group ? '自社グループ' : '協力会社' };
    });
    vehicles.filter(v => v.kind === 'ダミー').forEach(v => addCheck('車両', '確認', v.name, 'ダミーの車両が一覧に入っている', '#/m/vehicles'));

    return { plan: raw.plan || { days: [], rows: [] }, projects, byCode, customers, partners, workers, reports, kako, billing, vehicles, checks, STATUSES, COMPANY };
  };
})();
