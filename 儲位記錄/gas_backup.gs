/**
 * 鴻勝倉儲儲位 PWA 記錄系統 — Google 試算表雙向備份腳本 (GAS Web App)
 * 使用步驟：
 * 1. 在 Google Drive 建立一份新試算表 →「擴充功能」→「Apps Script」
 * 2. 貼上本檔案全部內容並存檔
 * 3.「部署」→「新增部署作業」→「網頁應用程式」（執行身分：我、誰可以存取：所有人）
 * 4. 複製 https://script.google.com/macros/s/.../exec 網址貼回儲位系統「☁️ Google 雙向備份」即可！
 */

var LOC_HEADERS_ = ['倉別ID', '儲位編號', '儲區', '品號', '品名', '批號', '包裝', '數量', '備註', '最後同步時間'];
var LOG_HEADERS_ = ['時間', '倉別ID', '儲位編號', '動作', '品號', '品名', '批號', '包裝', '異動數量', '最新結存', '備註', '操作人員'];

function nowTw_() {
  return Utilities.formatDate(new Date(), 'Asia/Taipei', 'yyyy-MM-dd HH:mm:ss');
}

function jsonOut_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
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

function upsertLocations_(sh, rows, replaceWhId) {
  if (replaceWhId) {
    var last = sh.getLastRow();
    if (last > 1) {
      var all = sh.getRange(2, 1, last - 1, sh.getLastColumn()).getValues();
      var kept = all.filter(function (r) { return String(r[0]) !== String(replaceWhId); });
      sh.getRange(2, 1, last - 1, sh.getLastColumn()).clearContent();
      var merged = kept.concat(rows);
      if (merged.length) sh.getRange(2, 1, merged.length, merged[0].length).setValues(merged);
    } else if (rows.length) {
      sh.getRange(2, 1, rows.length, rows[0].length).setValues(rows);
    }
    return;
  }
  var lastRow = sh.getLastRow();
  var idxMap = {};
  if (lastRow > 1) {
    var keys = sh.getRange(2, 1, lastRow - 1, 2).getValues();
    for (var i = 0; i < keys.length; i++) {
      idxMap[keys[i][0] + '|' + keys[i][1]] = i + 2;
    }
  }
  var toAppend = [];
  for (var j = 0; j < rows.length; j++) {
    var r = rows[j];
    var k = r[0] + '|' + r[1];
    if (idxMap[k]) {
      sh.getRange(idxMap[k], 1, 1, r.length).setValues([r]);
    } else {
      toAppend.push(r);
      idxMap[k] = lastRow + toAppend.length;
    }
  }
  if (toAppend.length) {
    sh.getRange(sh.getLastRow() + 1, 1, toAppend.length, toAppend[0].length).setValues(toAppend);
  }
}

function doGet(e) {
  var action = (e && e.parameter && e.parameter.action) ? e.parameter.action : '';
  if (action === 'pull') {
    var whId = (e && e.parameter && e.parameter.wh_id) ? String(e.parameter.wh_id) : '';
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sh = ss.getSheetByName('即時儲位快照');
    var rows = [];
    if (sh && sh.getLastRow() > 1) {
      var vals = sh.getRange(2, 1, sh.getLastRow() - 1, 9).getValues();
      for (var i = 0; i < vals.length; i++) {
        var r = vals[i];
        if (!r[1]) continue;
        if (whId && String(r[0]) !== whId) continue;
        rows.push({
          wh_id: String(r[0]),
          location: String(r[1]),
          zone: String(r[2] || ''),
          item_no: String(r[3] || ''),
          item_name: String(r[4] || ''),
          lot_no: String(r[5] || ''),
          package: String(r[6] || ''),
          qty: Number(r[7]) || 0,
          note: String(r[8] || '')
        });
      }
    }
    return jsonOut_({ ok: true, action: 'pull', wh_id: whId, locations: rows });
  }
  return jsonOut_({ ok: true, service: 'storage-rack-gas-backup', time: new Date().toISOString() });
}

function doPost(e) {
  var lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    var req = JSON.parse((e && e.postData && e.postData.contents) ? e.postData.contents : '{}');
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var action = req.action || '';
    var ts = nowTw_();

    if (action === 'record') {
      var p = req.payload || {};
      var loc = req.updated_location || null;
      var shLog = getOrCreateSheet_(ss, '每日進出異動', LOG_HEADERS_);
      shLog.appendRow([
        ts, p.wh_id || '', p.location || '', p.action || '',
        p.item_no || '', p.item_name || '', p.lot_no || '', p.package || '',
        Number(p.qty) || 0, loc ? (Number(loc.qty) || 0) : (Number(p.qty) || 0),
        p.note || '', p.operator || '現場人員'
      ]);
      if (loc && loc.location) {
        var shLoc = getOrCreateSheet_(ss, '即時儲位快照', LOC_HEADERS_);
        upsertLocations_(shLoc, [[
          p.wh_id || loc.wh_id || '', loc.location, loc.zone || '',
          loc.item_no || '', loc.item_name || '', loc.lot_no || '',
          loc.package || '', Number(loc.qty) || 0, loc.note || '', ts
        ]], null);
      }
      return jsonOut_({ ok: true, action: 'record' });
    }

    if (action === 'fullSync') {
      var whId = req.wh_id || '';
      var list = req.locations || [];
      var shLoc2 = getOrCreateSheet_(ss, '即時儲位快照', LOC_HEADERS_);
      var rows = list.map(function (l) {
        return [whId || l.wh_id || '', l.location || '', l.zone || '', l.item_no || '', l.item_name || '', l.lot_no || '', l.package || '', Number(l.qty) || 0, l.note || '', ts];
      });
      upsertLocations_(shLoc2, rows, whId || null);
      return jsonOut_({ ok: true, action: 'fullSync', count: rows.length });
    }

    return jsonOut_({ ok: true, action: action });
  } catch (err) {
    return jsonOut_({ ok: false, error: String(err) });
  } finally {
    lock.releaseLock();
  }
}
