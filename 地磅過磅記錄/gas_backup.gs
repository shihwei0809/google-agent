/**
 * 鴻勝地磅過磅記錄系統 — Google 試算表雙重備份腳本 (GAS Web App)
 * 使用步驟：
 * 1. 建立一份新的 Google 試算表 → 點上方「擴充功能」→「Apps Script」
 * 2. 貼上本檔案全部內容並存檔
 * 3. 右上角「部署」→「新增部署作業」→ 類型選「網頁應用程式」
 *    - 執行身分：我
 *    - 誰可以存取：所有人
 * 4. 複製產生的 https://script.google.com/macros/s/.../exec 網址，貼回地磅系統「Google 試算表雙重備份」欄位即可！
 */

function doGet() {
  return ContentService
    .createTextOutput(JSON.stringify({ ok: true, service: 'weighbridge-gas-backup', time: new Date().toISOString() }))
    .setMimeType(ContentService.MimeType.JSON);
}

function doPost(e) {
  var lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    var raw = (e && e.postData && e.postData.contents) ? e.postData.contents : '{}';
    var req = JSON.parse(raw);
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var action = req.action || '';
    var p = req.payload || {};

    if (action === 'fullSync') {
      syncRecordsSheet_(ss, req.records || [], true);
      syncTanksSheet_(ss, req.tanks || [], true);
      syncCustomersSheet_(ss, req.customers || [], true);
      syncPkgSheet_(ss, req.pkgPresets || [], true);
      return jsonOut_({ ok: true, action: 'fullSync', count: (req.records || []).length });
    }
    if (action === 'upsertRecord') {
      syncRecordsSheet_(ss, [p], false);
    } else if (action === 'deleteRecord') {
      deleteByKey_(getOrCreateSheet_(ss, '過磅紀錄', RECORD_HEADERS_), 1, p.id);
    } else if (action === 'upsertTank') {
      syncTanksSheet_(ss, [p], false);
    } else if (action === 'deleteTank') {
      deleteByKey_(getOrCreateSheet_(ss, '空櫃主檔', TANK_HEADERS_), 1, p.tankNo);
    } else if (action === 'upsertCustomer') {
      syncCustomersSheet_(ss, [p], false);
    } else if (action === 'deleteCustomer') {
      deleteByKey_(getOrCreateSheet_(ss, '客戶主檔', CUST_HEADERS_), 1, p.name);
    } else if (action === 'upsertPkgPreset') {
      syncPkgSheet_(ss, [p], false);
    } else if (action === 'deletePkgPreset') {
      deleteByKey_(getOrCreateSheet_(ss, '包材棧板主檔', PKG_HEADERS_), 1, p.name);
    }
    return jsonOut_({ ok: true, action: action });
  } catch (err) {
    return jsonOut_({ ok: false, error: String(err) });
  } finally {
    lock.releaseLock();
  }
}

var RECORD_HEADERS_ = ['ID', '狀態', '進出別', '模式', '客戶', '品名', '槽號/櫃號', '進廠時間', '進廠車號', '進廠總重', '進廠車頭', '出廠時間', '出廠車號', '出廠總重', '出廠車頭', '扣重', '淨重(kg)', '備註/拆單JSON', '最後同步時間'];
var TANK_HEADERS_ = ['櫃號/槽號', '所屬廠商', '常用品名', '基準空重(kg)', '更新時間'];
var CUST_HEADERS_ = ['客戶名稱', '預設品名', '預設模式', '更新時間'];
var PKG_HEADERS_ = ['名稱', '類型', '單重(kg)', '空桶重(kg)', '綁定棧板', '每板數量', '備註', '更新時間'];

function nowTw_() {
  return Utilities.formatDate(new Date(), 'Asia/Taipei', 'yyyy-MM-dd HH:mm:ss');
}

function getOrCreateSheet_(ss, name, headers) {
  var sh = ss.getSheetByName(name);
  if (!sh) {
    sh = ss.insertSheet(name);
    sh.appendRow(headers);
    sh.setFrozenRows(1);
  }
  return sh;
}

function upsertRows_(sh, rows, keyColIdx, replaceAll) {
  if (replaceAll) {
    if (sh.getLastRow() > 1) sh.getRange(2, 1, sh.getLastRow() - 1, sh.getLastColumn()).clearContent();
    if (rows.length) sh.getRange(2, 1, rows.length, rows[0].length).setValues(rows);
    return;
  }
  var lastRow = sh.getLastRow();
  var indexMap = {};
  if (lastRow > 1) {
    var keys = sh.getRange(2, keyColIdx, lastRow - 1, 1).getValues();
    for (var i = 0; i < keys.length; i++) {
      var k = String(keys[i][0] || '');
      if (k) indexMap[k] = i + 2;
    }
  }
  for (var j = 0; j < rows.length; j++) {
    var r = rows[j];
    var rk = String(r[keyColIdx - 1] || '');
    if (rk && indexMap[rk]) {
      sh.getRange(indexMap[rk], 1, 1, r.length).setValues([r]);
    } else {
      sh.appendRow(r);
    }
  }
}

function deleteByKey_(sh, keyColIdx, keyVal) {
  var lastRow = sh.getLastRow();
  if (lastRow <= 1 || !keyVal) return;
  var keys = sh.getRange(2, keyColIdx, lastRow - 1, 1).getValues();
  for (var i = keys.length - 1; i >= 0; i--) {
    if (String(keys[i][0]) === String(keyVal)) sh.deleteRow(i + 2);
  }
}

function syncRecordsSheet_(ss, list, replaceAll) {
  var sh = getOrCreateSheet_(ss, '過磅紀錄', RECORD_HEADERS_);
  var ts = nowTw_();
  var rows = list.map(function (r) {
    var extra = (r.pkgItems && r.pkgItems.length) ? JSON.stringify(r.pkgItems) : (r.note || '');
    return [
      r.id || '', r.status || '', r.flow || '', r.mode || '', r.cust || '', r.prod || '', r.tankNo || '',
      r.inTime || '', r.inTruck || '', r.inGross || '', r.inHead || '',
      r.outTime || '', r.outTruck || '', r.outGross || '', r.outHead || '',
      r.deduct || 0, r.netWeight || '', extra, ts
    ];
  });
  upsertRows_(sh, rows, 1, replaceAll);
}

function syncTanksSheet_(ss, list, replaceAll) {
  var sh = getOrCreateSheet_(ss, '空櫃主檔', TANK_HEADERS_);
  var rows = list.map(function (t) { return [t.tankNo || '', t.vendor || '', t.prod || '', t.emptyWeight || 0, t.updated || nowTw_()]; });
  upsertRows_(sh, rows, 1, replaceAll);
}

function syncCustomersSheet_(ss, list, replaceAll) {
  var sh = getOrCreateSheet_(ss, '客戶主檔', CUST_HEADERS_);
  var rows = list.map(function (c) { return [c.name || '', c.defaultProd || '', c.defaultMode || '', c.updated || nowTw_()]; });
  upsertRows_(sh, rows, 1, replaceAll);
}

function syncPkgSheet_(ss, list, replaceAll) {
  var sh = getOrCreateSheet_(ss, '包材棧板主檔', PKG_HEADERS_);
  var rows = list.map(function (p) { return [p.name || '', p.kind || '', p.unitWeight || 0, p.tareWeight || 0, p.palletName || '', p.perPalletQty || 0, p.note || '', p.updated || nowTw_()]; });
  upsertRows_(sh, rows, 1, replaceAll);
}

function jsonOut_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
