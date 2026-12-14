/**
 * 儲槽作業日報長期趨勢分析系統 — Google 試算表備份腳本 (GAS Web App)
 * 使用步驟：
 * 1. 建立一份新的 Google 試算表 → 點上方「擴充功能」→「Apps Script」
 * 2. 貼上本檔案全部內容並存檔
 * 3. 右上角「部署」→「新增部署作業」→ 類型選「網頁應用程式」
 *    - 執行身分：我
 *    - 誰可以存取：所有人
 * 4. 複製 https://script.google.com/macros/s/.../exec 網址，貼回儲槽趨勢系統「☁️ Google 備份」設定即可！
 */

function doGet(e) {
  var action = (e && e.parameter && e.parameter.action) ? e.parameter.action : '';
  if (action === 'pull') {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sh = ss.getSheetByName('儲槽日報備份');
    var rows = [];
    if (sh && sh.getLastRow() > 1) {
      var vals = sh.getRange(2, 1, sh.getLastRow() - 1, 12).getValues();
      for (var i = 0; i < vals.length; i++) {
        var r = vals[i];
        if (!r[1] || !r[2]) continue;
        rows.push({
          plant: String(r[0]) === '崙尾' ? 'lunwei' : 'plant1',
          tank: String(r[1]), date: String(r[2]), prod: String(r[3] || ''),
          am_lvl: r[4] === '' ? null : Number(r[4]), am_kg: r[5] === '' ? null : Number(r[5]), am_temp: r[6] === '' ? null : Number(r[6]),
          pm_lvl: r[7] === '' ? null : Number(r[7]), pm_kg: r[8] === '' ? null : Number(r[8]), pm_temp: r[9] === '' ? null : Number(r[9]),
          edited: String(r[10]) === '是', editNote: String(r[11] || '')
        });
      }
    }
    return jsonOut_({ ok: true, action: 'pull', rows: rows });
  }
  return ContentService
    .createTextOutput(JSON.stringify({ ok: true, service: 'tank-trend-gas-backup', time: new Date().toISOString() }))
    .setMimeType(ContentService.MimeType.JSON);
}

var TT_HEADERS_ = ['廠區', '槽別', '日期', '品名', '上午液位', '上午數量(kg)', '上午溫度(℃)', '下午液位', '下午數量(kg)', '下午溫度(℃)', '手動修正', '修正備註', '同步時間'];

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

function upsertTankRows_(sh, rows) {
  if (!rows.length) return;
  var lastRow = sh.getLastRow();
  var idxMap = {};
  if (lastRow > 1) {
    var existing = sh.getRange(2, 1, lastRow - 1, 3).getValues();
    for (var i = 0; i < existing.length; i++) {
      var k = existing[i][0] + '|' + existing[i][1] + '|' + existing[i][2];
      idxMap[k] = i + 2;
    }
  }
  var toAppend = [];
  for (var j = 0; j < rows.length; j++) {
    var r = rows[j];
    var rk = r[0] + '|' + r[1] + '|' + r[2];
    if (idxMap[rk]) {
      sh.getRange(idxMap[rk], 1, 1, r.length).setValues([r]);
    } else {
      toAppend.push(r);
      idxMap[rk] = lastRow + toAppend.length;
    }
  }
  if (toAppend.length) {
    sh.getRange(sh.getLastRow() + 1, 1, toAppend.length, toAppend[0].length).setValues(toAppend);
  }
}

function doPost(e) {
  var lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    var req = JSON.parse((e && e.postData && e.postData.contents) ? e.postData.contents : '{}');
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var action = req.action || '';
    var ts = nowTw_();

    if (action === 'edit') {
      var r = req.record || {};
      var shEdit = getOrCreateSheet_(ss, '異常校正紀錄', TT_HEADERS_);
      var pName = r.plant === 'lunwei' ? '崙尾' : '鴻勝一廠';
      var row = [pName, r.tank || '', r.date || '', r.prod || '', r.am_lvl, r.am_kg, r.am_temp, r.pm_lvl, r.pm_kg, r.pm_temp, r.edited ? '是' : '否', r.editNote || '', ts];
      upsertTankRows_(shEdit, [row]);
      // 同步寫入主備份表
      var shMain = getOrCreateSheet_(ss, '儲槽日報備份', TT_HEADERS_);
      upsertTankRows_(shMain, [row]);
      return jsonOut_({ ok: true, action: 'edit' });
    }

    if (action === 'import' || action === 'syncChart') {
      var list = req.rows || [];
      var sheetName = action === 'syncChart' && req.chartTitle ? ('圖表_' + String(req.chartTitle).slice(0, 20)) : '儲槽日報備份';
      var sh = getOrCreateSheet_(ss, sheetName, TT_HEADERS_);
      var rows = list.map(function (r) {
        var pName = r.plant === 'lunwei' ? '崙尾' : '鴻勝一廠';
        return [pName, r.tank || '', r.date || '', r.prod || '', r.am_lvl, r.am_kg, r.am_temp, r.pm_lvl, r.pm_kg, r.pm_temp, r.edited ? '是' : '', r.editNote || '', ts];
      });
      upsertTankRows_(sh, rows);
      return jsonOut_({ ok: true, action: action, count: rows.length });
    }

    return jsonOut_({ ok: true, action: action });
  } catch (err) {
    return jsonOut_({ ok: false, error: String(err) });
  } finally {
    lock.releaseLock();
  }
}

function jsonOut_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
