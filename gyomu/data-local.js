// データを読む部分。ここだけ差し替えれば、Apps Script や Supabase に移れる。
// 返す形：表の名前 → [{見出し名: 値, ...}, ...]。列の位置ではなく見出しの名前で読む。
(function () {
  const rows = (head, list) => list.map(r => Object.fromEntries(head.map((h, i) => [h, r[i] ?? ''])));
  window.DataSource = {
    label: '工事台帳は 11/7 に読んだ3社の実データ、ほかは一部です（画面を開いても社外に送りません）',
    async load() {
      return {
        ledger: rows(LEDGER_HEAD, LEDGER_ALL),
        daily: rows(DAILY_HEAD, DAILY),
        partnerDetail: rows(PARTNER_HEAD, PARTNER),
        kako: rows(KAKO_HEAD, KAKO),
        kakoLines: rows(KAKO_LINE_HEAD, KAKO_LINE),
        billing: rows(BILL_HEAD, BILL),
        vehicles: rows(VEHICLE_HEAD, VEHICLE),
        caseInfo: window.CASE_INFO,
        plan: window.PLAN,
        // 案件ごとの代表写真。案件フォルダの「04 工事写真」から作った小さい画像。ない案件は仮の絵になる
        covers: window.COVERS || {},
      };
    },
  };
})();
