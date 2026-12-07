// =====================================================================
// ⚠️ 重要架構區隔說明：
// 本檔案為【N系列現場作業檢點 - 入庫核對系統】(Receiving & Inspection)
// 負責：箱標籤效期檢驗、現場桶槽進廠檢點、AZ出貨地卡控、批號/效期一致性比對。
// 嚴格禁止：請勿將本檔案邏輯與「N系列出貨核對系統」(Shipping Verification) 混淆！
// =====================================================================

// =====================================================================
// Google Apps Script v52.1 (Google Sheet 動態條碼規則 + 動態廠區 + 多長度提醒 + PWA/Cloudflare API)
// =====================================================================

function doGet(e) {
  var action = (e && e.parameter && e.parameter.action) ? e.parameter.action : '';
  if (action === 'rules') {
    return ContentService.createTextOutput(JSON.stringify({
      status: 'ok',
      version: 'v52.1',
      rules: getBarcodeRules(),
      locations: getWorkLocations()
    })).setMimeType(ContentService.MimeType.JSON);
  }
  if (action === 'search') {
    var searchParams = {
      type: e.parameter.type || 'date',
      dateStart: e.parameter.dateStart || '',
      dateEnd: e.parameter.dateEnd || '',
      batch: e.parameter.batch || e.parameter.keyword || ''
    };
    return ContentService.createTextOutput(JSON.stringify({
      status: 'ok',
      data: searchRecords(searchParams)
    })).setMimeType(ContentService.MimeType.JSON);
  }

  if (e && e.parameter && e.parameter.page == 'query') {
    return HtmlService.createHtmlOutputFromFile('Query')
        .setTitle('N系列現場作業紀錄查詢系統(入庫檢點)')
        .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL)
        .addMetaTag('viewport', 'width=device-width, initial-scale=1');
  }
  return HtmlService.createHtmlOutputFromFile('Index')
      .setTitle('N系列BARCODE現場作業檢點-入庫 (v52.1)')
      .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL)
      .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

function doPost(e) {
  try {
    var rawData = (e && e.postData && e.postData.contents) ? e.postData.contents : "";
    if (!rawData) {
      return ContentService.createTextOutput(JSON.stringify({
        status: "error",
        message: "❌ 未接收到任何資料"
      })).setMimeType(ContentService.MimeType.JSON);
    }

    var recordData;
    try {
      var json = JSON.parse(rawData);
      recordData = (json && typeof json.barcode === 'string') ? JSON.parse(json.barcode) : json;
    } catch (parseErr) {
      Logger.log("忽略非 JSON POST 請求: " + String(rawData).substring(0, 300));
      return ContentService.createTextOutput(JSON.stringify({
        status: "error",
        code: "INVALID_JSON",
        message: "❌ 資料格式錯誤：非合法 JSON"
      })).setMimeType(ContentService.MimeType.JSON);
    }

    if (!recordData || !Array.isArray(recordData.fields)) {
      Logger.log("忽略無效 POST 請求 (缺少 fields 陣列): " + String(rawData).substring(0, 300));
      return ContentService.createTextOutput(JSON.stringify({
        status: "error",
        code: "INVALID_PAYLOAD",
        message: "❌ 資料格式錯誤：缺少 fields 陣列"
      })).setMimeType(ContentService.MimeType.JSON);
    }

    var result = processAndSave(recordData);
    return ContentService.createTextOutput(JSON.stringify(result))
      .setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return ContentService.createTextOutput(JSON.stringify({
      status: "error",
      message: "❌ 雲端執行錯誤: " + err.toString()
    })).setMimeType(ContentService.MimeType.JSON);
  }
}

function getScriptUrl() { return ScriptApp.getService().getUrl(); }

// ==========================================
// 1. 基礎輔助函式庫
// ==========================================
function toStr(val) { 
  return (val === null || val === undefined) ? "" : val.toString(); 
}

function toHalfWidth(str) { 
  return toStr(str).replace(/[\uff01-\uff5e]/g, function(ch) { 
    return String.fromCharCode(ch.charCodeAt(0) - 0xfee0); 
  }).replace(/\u3000/g, ' '); 
}

function normalizeBatch(str) { 
  return toHalfWidth(str).replace(/[^a-zA-Z0-9]/g, ''); 
}

function extractRealBatch(fullString) { 
  var s = toStr(fullString); 
  if (s.indexOf('@') !== -1 && s.indexOf('+') !== -1) { 
    var parts = s.split('@'); 
    if (parts.length > 1) return parts[1]; 
  } 
  return s; 
}

function extractRealMat(fullString) { 
  var s = toStr(fullString); 
  if (s.indexOf('@') !== -1) { 
    var parts = s.split('@'); 
    return parts[0].length > 14 ? parts[0].substring(14) : parts[0]; 
  } 
  return s; 
}

function cleanMatMaster(str) { 
  return toStr(str).trim().split(/\s+/)[0]; 
}

function isSameDay(d1, d2) { 
  return d1.getFullYear() === d2.getFullYear() && 
         d1.getMonth() === d2.getMonth() && 
         d1.getDate() === d2.getDate(); 
}

// ==========================================
// 1.5 Google Sheet 驅動條碼規則與廠區引擎 (與出貨系統共用相同格式)
// ==========================================
var BARCODE_RULES_SHEET_NAME = "條碼規則設定";
var BARCODE_RULES_CACHE_KEY = "RECEIVING_BARCODE_RULES_V1";
var BARCODE_LOCATIONS_CACHE_KEY = "RECEIVING_BARCODE_LOCATIONS_V1";

function getDefaultLocations() {
  return ["彰濱一廠", "彰濱二廠"];
}

function getDefaultBarcodeRules() {
  return [
    {
      enabled: true,
      name: "1字頭通用預設",
      keywords: ["*"],
      prefix: "1",
      lengths: [20],
      suffixes: ["TS", "TW"],
      mustContain: [],
      reversePrefixCheck: false
    },
    {
      enabled: true,
      name: "1字頭-M76儲槽",
      keywords: ["M76"],
      prefix: "1",
      lengths: [24],
      suffixes: ["TS", "TW"],
      mustContain: [],
      reversePrefixCheck: false
    },
    {
      enabled: true,
      name: "7字頭通用預設",
      keywords: ["*"],
      prefix: "7",
      lengths: [29],
      suffixes: ["TS", "TW"],
      mustContain: ["-T0"],
      reversePrefixCheck: true
    },
    {
      enabled: true,
      name: "7字頭-L1400251",
      keywords: ["L1400251"],
      prefix: "7",
      lengths: [24, 29],
      suffixes: ["TS", "TW"],
      mustContain: ["-T0"],
      reversePrefixCheck: true
    }
  ];
}

function initBarcodeRulesSheet(ss) {
  var targetSs = ss || SpreadsheetApp.getActiveSpreadsheet();
  var sheet = targetSs.getSheetByName(BARCODE_RULES_SHEET_NAME);
  if (!sheet) {
    sheet = targetSs.insertSheet(BARCODE_RULES_SHEET_NAME);
  }
  if (sheet.getLastRow() === 0) {
    var header = ["啟用", "規則名稱", "適用產品/關鍵字", "條碼開頭", "允許長度", "允許結尾", "必須包含", "反向檢查開頭", "備註"];
    var rows = [
      ["Y", "1字頭通用預設", "*", "1", "20", "TS,TW", "", "N", "一般儲槽1開頭20碼，結尾TS或TW"],
      ["Y", "1字頭-M76儲槽", "M76", "1", "24", "TS,TW", "", "N", "批號含M76時，1開頭嚴格24碼"],
      ["Y", "7字頭通用預設", "*", "7", "29", "TS,TW", "-T0", "Y", "一般7開頭29碼，必含-T0，結尾TS或TW"],
      ["Y", "7字頭-L1400251", "L1400251", "7", "24,29", "TS,TW", "-T0", "Y", "NSE115A 允許24碼或29碼"],
      ["廠區", "廠區清單", "彰濱一廠,彰濱二廠", "", "", "", "", "", "動態廠區下拉選單，新增廠區用逗號加在C欄即可"]
    ];
    sheet.getRange(1, 1, 1, header.length).setValues([header]).setFontWeight("bold");
    sheet.getRange(2, 1, rows.length, header.length).setValues(rows);
    sheet.setFrozenRows(1);
  } else {
    var lastRow = sheet.getLastRow();
    if (lastRow >= 2) {
      var existing = sheet.getRange(2, 1, lastRow - 1, 2).getDisplayValues();
      var hasLocRow = false;
      for (var i = 0; i < existing.length; i++) {
        if (String(existing[i][0]).trim() === "廠區" || String(existing[i][1]).trim() === "廠區清單") {
          hasLocRow = true;
          break;
        }
      }
      if (!hasLocRow) {
        sheet.appendRow(["廠區", "廠區清單", "彰濱一廠,彰濱二廠", "", "", "", "", "", "動態廠區下拉選單，新增廠區用逗號加在C欄即可"]);
      }
    }
  }
  return sheet;
}

function clearRulesCache() {
  try {
    var cache = CacheService.getScriptCache();
    cache.remove(BARCODE_RULES_CACHE_KEY);
    cache.remove(BARCODE_LOCATIONS_CACHE_KEY);
  } catch (e) {}
}

function getWorkLocations() {
  var cache = null;
  try {
    cache = CacheService.getScriptCache();
    var cached = cache.get(BARCODE_LOCATIONS_CACHE_KEY);
    if (cached) {
      var parsed = JSON.parse(cached);
      if (parsed && parsed.length > 0) return parsed;
    }
  } catch (e) {}

  var locations = [];
  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sheet = ss.getSheetByName(BARCODE_RULES_SHEET_NAME);
    if (!sheet) sheet = initBarcodeRulesSheet(ss);
    var lastRow = sheet.getLastRow();
    if (lastRow >= 2) {
      var data = sheet.getRange(2, 1, lastRow - 1, 3).getDisplayValues();
      for (var i = 0; i < data.length; i++) {
        var colA = String(data[i][0]).trim();
        var colB = String(data[i][1]).trim();
        if (colA === "廠區" || colB === "廠區清單") {
          var parts = String(data[i][2]).split(/[,，;、]+/);
          for (var j = 0; j < parts.length; j++) {
            var loc = parts[j].trim();
            if (loc !== "" && locations.indexOf(loc) === -1) locations.push(loc);
          }
          break;
        }
      }
    }
  } catch (e) {
    Logger.log("讀取廠區清單失敗，改用預設廠區: " + e.toString());
  }

  if (locations.length === 0) locations = getDefaultLocations();

  try {
    if (cache) cache.put(BARCODE_LOCATIONS_CACHE_KEY, JSON.stringify(locations), 60);
  } catch (e) {}

  return locations;
}

function splitRuleList(val) {
  if (val === null || val === undefined) return [];
  var parts = String(val).split(/[,，;]+/);
  var out = [];
  for (var i = 0; i < parts.length; i++) {
    var item = parts[i].trim().toUpperCase();
    if (item !== "") out.push(item);
  }
  return out;
}

function getBarcodeRules() {
  var cache = null;
  try {
    cache = CacheService.getScriptCache();
    var cached = cache.get(BARCODE_RULES_CACHE_KEY);
    if (cached) {
      var parsedCache = JSON.parse(cached);
      if (parsedCache && parsedCache.length > 0) return parsedCache;
    }
  } catch (e) {}

  var rules = [];
  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sheet = ss.getSheetByName(BARCODE_RULES_SHEET_NAME);
    if (!sheet) sheet = initBarcodeRulesSheet(ss);
    var lastRow = sheet.getLastRow();
    if (lastRow >= 2) {
      var data = sheet.getRange(2, 1, lastRow - 1, 8).getDisplayValues();
      for (var i = 0; i < data.length; i++) {
        var row = data[i];
        var enabledStr = String(row[0]).trim().toUpperCase();
        var prefix = String(row[3]).trim().toUpperCase();
        if (enabledStr !== "Y" || prefix === "") continue;

        var keywords = splitRuleList(row[2]);
        if (keywords.length === 0) keywords = ["*"];

        var lenParts = splitRuleList(row[4]);
        var lengths = [];
        for (var l = 0; l < lenParts.length; l++) {
          var n = parseInt(lenParts[l], 10);
          if (!isNaN(n) && n > 0) lengths.push(n);
        }

        rules.push({
          enabled: true,
          name: String(row[1]).trim() || (prefix + "開頭規則"),
          keywords: keywords,
          prefix: prefix,
          lengths: lengths,
          suffixes: splitRuleList(row[5]),
          mustContain: splitRuleList(row[6]),
          reversePrefixCheck: String(row[7]).trim().toUpperCase() === "Y"
        });
      }
    }
  } catch (e) {
    Logger.log("讀取條碼規則設定失敗，改用預設規則: " + e.toString());
  }

  if (rules.length === 0) rules = getDefaultBarcodeRules();

  try {
    if (cache) cache.put(BARCODE_RULES_CACHE_KEY, JSON.stringify(rules), 60);
  } catch (e) {}

  return rules;
}

function ruleMatchesKeywords(rule, allFieldsUpper) {
  if (!rule || !rule.keywords) return false;
  for (var i = 0; i < rule.keywords.length; i++) {
    var kw = rule.keywords[i];
    if (kw === "*") return true;
    if (allFieldsUpper && allFieldsUpper.indexOf(kw) !== -1) return true;
  }
  return false;
}

function resolveRuleForCode(code, allFieldsUpper, rules) {
  if (!code || !rules || rules.length === 0) return null;
  var sUpper = String(code).trim().toUpperCase();
  var specific = [];
  var generic = [];

  for (var i = 0; i < rules.length; i++) {
    var r = rules[i];
    if (!r.enabled || !r.prefix) continue;
    if (sUpper.indexOf(r.prefix) !== 0) continue;

    var isGeneric = (r.keywords.indexOf("*") !== -1);
    if (!isGeneric && ruleMatchesKeywords(r, allFieldsUpper)) {
      specific.push(r);
    } else if (isGeneric) {
      generic.push(r);
    }
  }

  var candidates = specific.length > 0 ? specific : generic;
  if (candidates.length === 0) return null;

  var best = candidates[0];
  for (var j = 1; j < candidates.length; j++) {
    if (candidates[j].prefix.length > best.prefix.length) best = candidates[j];
  }
  return best;
}

function checkBarcodeFormatByRules(code, allFieldsUpper, rules) {
  var s = String(code).trim();
  if (s === "") return "OK";
  var sUpper = s.toUpperCase();
  var len = s.length;

  var rule = resolveRuleForCode(s, allFieldsUpper, rules);
  if (!rule) {
    return "❌ [料號與保存期限條碼] 找不到對應的前綴規則 (首碼: " + sUpper.charAt(0) + ")";
  }

  if (rule.lengths && rule.lengths.length > 0 && rule.lengths.indexOf(len) === -1) {
    return "❌ [料號與保存期限條碼] 長度錯誤！<br>👉 [" + rule.name + " / " + rule.prefix + "開頭] 應為 " + rule.lengths.join(" 或 ") + " 碼 (目前長度: " + len + ")";
  }

  if (rule.suffixes && rule.suffixes.length > 0) {
    var suffixOk = false;
    for (var i = 0; i < rule.suffixes.length; i++) {
      var suf = rule.suffixes[i];
      if (len >= suf.length && sUpper.substring(len - suf.length) === suf) {
        suffixOk = true;
        break;
      }
    }
    if (!suffixOk) {
      var actualSuf = (len >= 2) ? sUpper.substring(len - 2) : sUpper;
      return "❌ [料號與保存期限條碼] 格式錯誤！<br>👉 [" + rule.name + "] 結尾必須是 " + rule.suffixes.join(" 或 ") + " (目前結尾: " + actualSuf + ")";
    }
  }

  if (rule.mustContain && rule.mustContain.length > 0) {
    var containOk = false;
    for (var c = 0; c < rule.mustContain.length; c++) {
      if (sUpper.indexOf(rule.mustContain[c]) !== -1) {
        containOk = true;
        break;
      }
    }
    if (!containOk) {
      return "❌ [料號與保存期限條碼] 格式錯誤！<br>👉 [" + rule.name + "] 必須包含 '" + rule.mustContain.join("' 或 '") + "'";
    }
  }

  for (var rIdx = 0; rIdx < rules.length; rIdx++) {
    var revRule = rules[rIdx];
    if (!revRule.enabled || !revRule.reversePrefixCheck || !revRule.mustContain || revRule.mustContain.length === 0) continue;
    if (!ruleMatchesKeywords(revRule, allFieldsUpper)) continue;
    for (var m = 0; m < revRule.mustContain.length; m++) {
      var token = revRule.mustContain[m];
      if (sUpper.indexOf(token) !== -1 && sUpper.indexOf(revRule.prefix) !== 0) {
        return "❌ [料號與保存期限條碼] 含有 '" + token + "' 必須以 '" + revRule.prefix + "' 開頭";
      }
    }
  }

  return "OK";
}

// ==========================================
// 2. 日期解析與效期推算
// ==========================================
function decodeBatchDate(batchStr) {
  var cleanBatch = normalizeBatch(batchStr); 
  var currentYear = new Date().getFullYear();
  
  var tryParse = function(str) {
      if (str.length < 5) return null; 
      var yy = parseInt(str.substring(0, 2), 10); 
      var mChar = str.charAt(2).toUpperCase(); 
      var dd = parseInt(str.substring(3, 5), 10); 
      var mm = -1;
      
      if (/[0-9]/.test(mChar)) { 
        mm = parseInt(mChar, 10); 
        if (mm < 1) return null; 
      } else { 
        if (mChar === 'A') mm = 10; 
        else if (mChar === 'B') mm = 11; 
        else if (mChar === 'C') mm = 12; 
      }
      
      if (isNaN(yy) || mm === -1 || isNaN(dd) || dd < 1 || dd > 31) return null;
      var fullYear = 2000 + yy; 
      if (fullYear > currentYear + 5) return null;
      return new Date(fullYear, mm - 1, dd);
  };
  
  var d1 = tryParse(cleanBatch); 
  var d2 = (cleanBatch.length > 5) ? tryParse(cleanBatch.substring(1)) : null; 
  return (d1 && d2) ? (d2.getTime() > d1.getTime() ? d2 : d1) : (d1 || d2);
}

function calculateExpectedExpiry(prodDate) { 
  if (!prodDate) return ""; 
  var d = new Date(prodDate); 
  d.setFullYear(d.getFullYear() + 1); 
  d.setDate(d.getDate() - 1); 
  return Utilities.formatDate(d, Session.getScriptTimeZone(), "yyyyMMdd"); 
}

// ==========================================
// 3. 入庫檢點核心存檔邏輯 (依「條碼規則設定」動態驗證)
// ==========================================
function processAndSave(data) {
  var f = data.fields; 
  var mode = data.mode; 
  var location = data.location || ""; 
  var errorList = [];
  var boxBarcode = toStr(f[0]).trim(); 
  var boxMat = ""; 
  var boxExpiry = ""; 

  // 彙整所有欄位供試算表規則關鍵字比對 (如 M76 / L1400251)
  var rules = getBarcodeRules();
  var allFieldsUpper = f.map(function(v) { return toStr(v); }).join(" ").toUpperCase();

  // --------------------------------------------------------
  // A. 料號與保存期限條碼檢核 (外箱標籤)
  // --------------------------------------------------------
  var multiLengthNotice = "";
  if (boxBarcode !== "") {
    var fmtRes = checkBarcodeFormatByRules(boxBarcode, allFieldsUpper, rules);
    if (fmtRes !== "OK") {
      errorList.push(fmtRes);
    } else {
      var matchedRule = resolveRuleForCode(boxBarcode, allFieldsUpper, rules);
      if (matchedRule && matchedRule.lengths && matchedRule.lengths.length > 1) {
        multiLengthNotice = "⚠️【多長度規格提醒】本次命中「" + matchedRule.name + "」（允許 " + matchedRule.lengths.join(" / ") + " 碼），實際刷入為 " + boxBarcode.length + " 碼，請二次確認產品標籤與四合一條碼規格無誤！";
      }
      var len = boxBarcode.length;
      var prefix = boxBarcode.charAt(0);
      // 通用結構：[料號][空白][8碼效期YYYYMMDD][2碼結尾TS/TW]
      // 支援 20 / 24 / 29 及任何新增長度
      if (len >= 12) {
        var rD = boxBarcode.substring(len - 10, len - 2);
        var mStr = (prefix === "1")
          ? boxBarcode.substring(1, len - 10).trim()
          : boxBarcode.substring(0, len - 10).trim();

        if (/^\d{8}$/.test(rD)) {
          boxExpiry = rD;
          boxMat = mStr;
        } else {
          errorList.push('❌ 日期解析失敗！(抓取到的日期碼: ' + rD + ')');
        }
      } else {
        errorList.push('❌ 條碼過短，無法解析料號與效期 (目前長度: ' + len + ')');
      }
    }
  }

  // --------------------------------------------------------
  // B. 表頭定義與現場桶槽檢驗
  // --------------------------------------------------------
  var headers = [];
  if (mode === 'field_az') {
    headers = ["日期時間", "作業場所", "料號與保存期限條碼", "桶1批號", "桶1出貨地", "桶1料號", "桶2批號", "桶2出貨地", "桶2料號", "桶3批號", "桶3出貨地", "桶3料號", "桶4批號", "桶4出貨地", "桶4料號", "四合一料號", "4in1批1", "4in1批2", "4in1批3", "4in1批4", "判定結果"];
  } else {
    headers = ["日期時間", "作業場所", "料號與保存期限條碼", "桶1批號", "桶1料號", "桶2批號", "桶2料號", "桶3批號", "桶3料號", "桶4批號", "桶4料號", "四合一料號", "4in1批1", "4in1批2", "4in1批3", "4in1批4", "判定結果"];
  }

  var tankMap = [
    { b: 1, d: 2, m: 3, mb: 14, n: '第一桶' },
    { b: 4, d: 5, m: 6, mb: 15, n: '第二桶' },
    { b: 7, d: 8, m: 9, mb: 16, n: '第三桶' },
    { b: 10, d: 11, m: 12, mb: 17, n: '第四桶' }
  ];

  var idxMasterMat = 13; 
  var masterMaterial = cleanMatMaster(f[idxMasterMat]); 
  var seenMasterBatches = [];

  if (mode === 'field_full' && !masterMaterial) {
    return { status: 'error', message: '❌ [四合一料號] 為必填項目！' };
  }
  
  var activeTankCount = 0; 
  var seenTankBatches = [];

  for (var i = 0; i < tankMap.length; i++) {
    var item = tankMap[i]; 
    var rawB = toStr(f[item.b]).trim(); 
    var rawM = toStr(f[item.m]).trim(); 
    var rawD = toStr(f[item.d]).trim(); 
    var rawMB = toStr(f[item.mb]).trim();

    if (mode === 'field_az' && (rawB !== "" || rawM !== "")) { 
      if (rawD === "") errorList.push('❌ [' + item.n + '] 漏掃出貨地！'); 
      else if (rawD !== "310651601") errorList.push('❌ [' + item.n + '] 出貨地錯誤！(應為310651601)'); 
    }

    if (mode === 'field_full' && rawMB !== "") { 
      var nm = normalizeBatch(rawMB); 
      if (seenMasterBatches.some(function(b) { return normalizeBatch(b) === nm; })) {
        errorList.push('❌ [四合一] 批號重複'); 
      } else {
        seenMasterBatches.push(rawMB); 
      }
    }

    if (rawB !== "" || rawM !== "") {
      activeTankCount++;
      if (rawM === "" && rawB !== "") errorList.push('❌ [' + item.n + '] 漏掃料號！');
      if (rawM !== "" && rawB === "") errorList.push('❌ [' + item.n + '] 漏掃批號！');
      
      if (rawB !== "") {
        var rb = extractRealBatch(rawB); 
        var nrb = normalizeBatch(rb);
        
        if (seenTankBatches.some(function(b) { return normalizeBatch(extractRealBatch(b)) === nrb; })) {
          errorList.push('❌ [' + item.n + '] 重複掃描！'); 
        } else {
          seenTankBatches.push(rawB);
        }

        // 外箱條碼效期與批號解碼比對
        if (boxMat !== "" && boxExpiry !== "") {
           if (rawM !== boxMat && rawM.substring(1) !== boxMat) errorList.push('❌ [' + item.n + '] 料號不符！');
           var pd = decodeBatchDate(rb); 
           if (pd) { 
             var ee = calculateExpectedExpiry(pd); 
             if (ee !== boxExpiry) errorList.push('❌ [' + item.n + '] 效期異常！(推算:' + ee + ')'); 
           }
        }
      }

      if (mode === 'field_full' && rawM !== "" && rawM !== masterMaterial) {
        errorList.push('❌ [' + item.n + '] 4in1料號不符！');
      }

      if ((mode === 'field_full' || mode === 'field_az') && rawB.indexOf('@') !== -1 && rawM !== "") { 
        var qm = extractRealMat(rawB); 
        if (qm !== rawM && qm !== rawM.substring(1)) errorList.push('❌ [' + item.n + '] 貼紙錯誤！'); 
      }

      if (mode === 'field_full' && rawB !== "") {
         if (rawMB === "") {
           errorList.push('❌ [' + item.n + '] 缺4in1批號！');
         } else { 
           var rb2 = extractRealBatch(rawB); 
           var sc = normalizeBatch(rb2).toUpperCase(); 
           var mc = normalizeBatch(rawMB).toUpperCase(); 
           var im = false; 
           if (sc === mc) im = true; 
           else if (mc.length > 1 && sc === mc.substring(1)) im = true; 
           if (!im) errorList.push('❌ [' + item.n + '] 批號不一致！'); 
         }
      }
    }
  }

  // --------------------------------------------------------
  // C. 數量防呆卡控
  // --------------------------------------------------------
  if (activeTankCount === 0) return { status: 'error', message: '⚠️ 無資料！' };

  if (mode === 'field_full') { 
    var amc = 0; 
    for (var m = 14; m <= 17; m++) if (toStr(f[m]).trim() !== "") amc++; 
    if (activeTankCount !== amc) errorList.push('❌ 數量異常！'); 
    if (activeTankCount < 4) errorList.push('❌ [整板] 需掃滿4桶！'); 
  }
  if (mode === 'field_az' && activeTankCount < 4) errorList.push('❌ [AZ] 需掃滿4桶！');
  if (mode === 'field_loose' && activeTankCount > 3) errorList.push('❌ [散桶] 最多3桶！');

  if (errorList.length > 0) return { status: 'error', message: errorList.join('\n') };

  // --------------------------------------------------------
  // D. 寫入試算表存檔
  // --------------------------------------------------------
  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet(); 
    var now = new Date(); 
    var year = now.getFullYear(); 
    var month = now.getMonth(); 
    var startM = Math.floor(month / 2) * 2 + 1; 
    var endM = startM + 1; 
    var pad = function(n) { return (n < 10 ? '0' : '') + n; };
    var dateSuffix = "_" + year + "-" + pad(startM) + "~" + pad(endM);
    
    var baseName = mode === 'field_full' ? "現場整板紀錄" : (mode === 'field_az' ? "現場AZ紀錄" : "現場散桶紀錄");
    var targetSheetName = baseName + dateSuffix;
    var sheet = ss.getSheetByName(targetSheetName);
    
    if (!sheet) { 
      sheet = ss.insertSheet(targetSheetName); 
      sheet.appendRow(headers); 
      sheet.setFrozenRows(1); 
    }

    var dataToWrite = [toStr(f[0])];
    for (var i = 0; i < 4; i++) {
       var idxBase = i * 3 + 1; 
       dataToWrite.push(toStr(f[idxBase])); 
       if (mode === 'field_az') dataToWrite.push(toStr(f[idxBase + 1])); 
       dataToWrite.push(toStr(f[idxBase + 2])); 
    }
    for (var i = 13; i <= 17; i++) dataToWrite.push(toStr(f[i]));
    
    var resultText = mode === 'field_full' ? '批號/效期一致 合格' : (mode === 'field_az' ? 'AZ檢查 合格' : '散桶紀錄完成');
    sheet.appendRow([now, location].concat(dataToWrite).concat([resultText]));
    
    var lastRow = sheet.getLastRow(); 
    var dailyCount = 1;
    if (lastRow > 1) { 
      var dts = sheet.getRange(Math.max(2, lastRow - 200), 1, Math.min(lastRow - 1, 201), 1).getValues(); 
      var tc = 0; 
      for (var i = 0; i < dts.length; i++) {
        if (dts[i][0] instanceof Date && isSameDay(dts[i][0], now)) tc++; 
      }
      if (tc > 0) dailyCount = tc; 
    }

    var successHtml = '✅ [' + targetSheetName + '] 成功！<br>(本日第 ' + dailyCount + ' 筆)';
    if (multiLengthNotice) {
      successHtml += '<div style="margin-top:10px;padding:10px;border-radius:8px;background:#fff8e1;border:2px solid #fbbc04;color:#b06000;font-weight:bold;text-align:left;">' + multiLengthNotice + '</div>';
    }

    return { 
      status: 'success', 
      message: successHtml, 
      count: dailyCount,
      multiLengthNotice: multiLengthNotice
    };
  } catch (e) { 
    return { status: 'error', message: '寫入錯誤: ' + e.toString() }; 
  }
}

// ==========================================
// 4. 結構化查詢邏輯 (通用動態長度相容)
// ==========================================
function searchRecords(params) {
  var ss = SpreadsheetApp.getActiveSpreadsheet(); 
  var sheets = ss.getSheets(); 
  var results = [];
  var searchType = params.type; 
  var targetSheets = [];
  
  sheets.forEach(function(sheet) { 
    if (sheet.getName().indexOf("現場") !== -1 && sheet.getName().indexOf("紀錄") !== -1) {
      targetSheets.push(sheet); 
    }
  });

  for (var i = 0; i < targetSheets.length; i++) {
    var sheet = targetSheets[i]; 
    var lastRow = sheet.getLastRow(); 
    if (lastRow < 2) continue; 
    var sheetName = sheet.getName();
    
    var modeBadge = "field_loose"; 
    var modeLabel = "散桶";
    if (sheetName.indexOf("整板") !== -1) { modeBadge = "field_full"; modeLabel = "整板"; }
    else if (sheetName.indexOf("AZ") !== -1) { modeBadge = "field_az"; modeLabel = "AZ"; }

    var header = sheet.getRange(1, 1, 1, 25).getValues()[0];
    
    var hasLoc = (header[1] && toStr(header[1]).indexOf("場所") !== -1);
    var idxLoc = hasLoc ? 1 : -1;
    var idxBox = hasLoc ? 2 : -1;

    var hE = toStr(header[4]); 
    var hF = toStr(header[5]); 
    var hasDest = (hE.indexOf("出貨地") !== -1 || hF.indexOf("出貨地") !== -1);

    var step = (hasDest) ? 3 : 2;
    var offsetDest = 1; 
    var offsetMat = 2;  
    
    if (hasDest) {
       if (hF.indexOf("出貨地") !== -1) {
          offsetMat = 1;
          offsetDest = 2;
       } 
    }

    var data = sheet.getRange(2, 1, lastRow - 1, 30).getValues(); 

    for (var r = 0; r < data.length; r++) {
      var row = data[r]; 
      var rawDate = row[0]; 
      var rowDate = null;
      if (rawDate instanceof Date) rowDate = rawDate;
      else if (typeof rawDate === 'string') rowDate = new Date(rawDate.replace("上午", "AM").replace("下午", "PM"));
      if (!rowDate || isNaN(rowDate.getTime())) continue;

      var isMatch = false; 
      var qStr = toStr(params.batch).trim().toUpperCase();
      
      if (searchType === 'date') {
        var qDateStart = new Date(params.dateStart); 
        var qDateEnd = new Date(params.dateEnd);
        qDateStart.setHours(0, 0, 0, 0); 
        qDateEnd.setHours(23, 59, 59, 999);
        if (rowDate >= qDateStart && rowDate <= qDateEnd) isMatch = true;
      }
      if (searchType === 'batch') {
        var rowStr = row.join(" ").toUpperCase();
        if (rowStr.indexOf(qStr) !== -1) isMatch = true;
      }

      if (isMatch) {
        var dateStr = Utilities.formatDate(rowDate, Session.getScriptTimeZone(), "yyyy/MM/dd HH:mm:ss");
        var locStr = (idxLoc !== -1) ? toStr(row[idxLoc]) : "未紀錄";
        var boxStr = (idxBox !== -1) ? toStr(row[idxBox]).trim() : "";
        var boxMat = "";
        
        if (boxStr.length >= 12) {
          if (boxStr.startsWith("1")) {
            boxMat = boxStr.substring(1, boxStr.length - 10).trim();
          } else if (boxStr.startsWith("7")) {
            boxMat = boxStr.substring(0, boxStr.length - 10).trim();
          }
        }

        var tanks = [];
        for (var t = 0; t < 4; t++) {
           var startOffset = hasLoc ? 3 : 1; 
           var base = startOffset + (t * step);
           var bVal = toStr(row[base]); 
           if (!bVal) continue;
           
           var dVal = ""; 
           var mVal = "";
           if (hasDest) { 
             dVal = toStr(row[base + offsetDest]); 
             mVal = toStr(row[base + offsetMat]); 
           } else { 
             mVal = toStr(row[base + 1]); 
           }
           tanks.push({ id: t + 1, batch: bVal, dest: dVal, mat: mVal });
        }

        var master = null;
        if (modeBadge === "field_full") {
           var mmIdx = (hasDest) ? 15 : 11; 
           if (row[mmIdx]) {
              var mMat = toStr(row[mmIdx]); 
              var mBatches = [];
              for (var k = 1; k <= 4; k++) {
                if (row[mmIdx + k]) mBatches.push(toStr(row[mmIdx + k]));
              }
              master = { mat: mMat, batches: mBatches };
           }
        }
        var resultStr = toStr(row[row.length - 1]); 

        results.push({ 
          id: i, 
          date: dateStr, 
          location: locStr, 
          mode: modeBadge, 
          modeLabel: modeLabel, 
          box: boxStr, 
          boxMat: boxMat, 
          tanks: tanks, 
          master: master, 
          result: resultStr 
        });
      }
    }
  }
  results.sort(function(a, b) { return b.date.localeCompare(a.date); });
  return results;
}
