// ==========================================
// 1. 網頁入口 (路由控制)
// ==========================================
// ==========================================
// 1. 網頁開啟與查詢介面 (GET 請求)
// ==========================================
function doGet(e) {
  var action = (e && e.parameter && e.parameter.action) ? e.parameter.action : '';
  if (action === 'rules') {
    return ContentService.createTextOutput(JSON.stringify({
      status: 'ok',
      version: 'v35.1',
      rules: getBarcodeRules(),
      locations: getWorkLocations()
    })).setMimeType(ContentService.MimeType.JSON);
  }
  if (action === 'search') {
    var dStart = e.parameter.dateStart || '';
    var dEnd = e.parameter.dateEnd || '';
    var kw = e.parameter.keyword || '';
    var useSch = (e.parameter.useScheduleCheck === 'true');
    return ContentService.createTextOutput(JSON.stringify({
      status: 'ok',
      data: searchRecords(dStart, dEnd, kw, useSch)
    })).setMimeType(ContentService.MimeType.JSON);
  }

  var page = (e && e.parameter && e.parameter.page) ? e.parameter.page : '';
  if (page === 'query') {
    return HtmlService.createTemplateFromFile('Query').evaluate()
        .setTitle('出貨核對-歷史查詢')
        .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL)
        .addMetaTag('viewport', 'width=device-width, initial-scale=1');
  } else {
    return HtmlService.createTemplateFromFile('Index').evaluate()
        .setTitle('出貨核對系統 (v35.1)')
        .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL)
        .addMetaTag('viewport', 'width=device-width, initial-scale=1');
  }
}

// ==========================================
// 2. 接收手機 App 背景同步 (POST 請求)
// ==========================================
function doPost(e) {
  try {
    // 1. 取得 POST 請求的 Body 內容
    var rawData = (e && e.postData && e.postData.contents) ? e.postData.contents : "";
    if (!rawData) {
      return ContentService.createTextOutput(JSON.stringify({ 
        status: "error", 
        message: "❌ 未接收到任何資料" 
      })).setMimeType(ContentService.MimeType.JSON);
    }
    
    // 2. 解析 JSON (相容舊版 APK 包裝 { barcode: "..." } 與新版 PWA/Cloud 直傳 { fields, mode, location })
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

    // 2.5 過濾缺少 fields 陣列的無效/探測請求，僅記 Log 不發 Teams 假警報
    if (!recordData || !Array.isArray(recordData.fields)) {
      Logger.log("忽略無效 POST 請求 (缺少 fields 陣列): " + String(rawData).substring(0, 300));
      return ContentService.createTextOutput(JSON.stringify({
        status: "error",
        code: "INVALID_PAYLOAD",
        message: "❌ 資料格式錯誤：缺少 fields 陣列"
      })).setMimeType(ContentService.MimeType.JSON);
    }
    
    // 3. 呼叫現有的核心存檔法官邏輯 processAndSave(data)
    var result = processAndSave(recordData);
    
    // 4. 回傳執行結果給手機 App
    return ContentService.createTextOutput(JSON.stringify(result))
      .setMimeType(ContentService.MimeType.JSON);
      
  } catch (err) {
    try {
      var errLoc = (typeof recordData !== 'undefined' && recordData && recordData.location) ? recordData.location : "API 串接";
      var errMode = (typeof recordData !== 'undefined' && recordData && recordData.mode) ? recordData.mode : "API 串接";
      var errFields = (typeof recordData !== 'undefined' && recordData && recordData.fields) ? recordData.fields : [];
      sendTeamsErrorNotification("❌ API 雲端執行錯誤: " + err.toString(), errLoc, errMode, errFields);
    } catch (errTeams) {
      Logger.log("API 發送 Teams 通知錯誤: " + errTeams.toString());
    }
    return ContentService.createTextOutput(JSON.stringify({ 
      status: "error", 
      message: "❌ 雲端執行錯誤: " + err.toString() 
    })).setMimeType(ContentService.MimeType.JSON);
  }
}


// ==========================================
// 2. 輔助函式庫
// ==========================================
function toHalfWidth(str) {
  if (!str) return "";
  return str.toString().replace(/[\uff01-\uff5e]/g, function(ch) {
    return String.fromCharCode(ch.charCodeAt(0) - 0xfee0);
  }).replace(/\u3000/g, ' ');
}

function normalizeBatch(str) {
  if (!str) return "";
  var half = toHalfWidth(str); 
  return half.replace(/[^a-zA-Z0-9]/g, ''); 
}

function extractRealBatch(fullString) {
  if (!fullString) return "";
  var s = fullString.toString().trim();
  if (s.indexOf('@') !== -1 && s.indexOf('+') !== -1) {
    var parts = s.split('@');
    if (parts.length > 1) return parts[1]; 
  }
  return s;
}

function extractBatchForWarehouse(fullString) {
  var s = extractRealBatch(fullString);
  if (s.indexOf('+') !== -1) s = s.split('+')[0];
  if (s.indexOf(' ') !== -1) s = s.split(/\s+/)[0];
  return s;
}

function cleanMatMaster(str) {
  if (!str) return "";
  var s = str.toString().trim().toUpperCase(); 
  if (s.indexOf(' ') > -1) s = s.split(' ')[0];
  s = s.replace(/^\d+L/, 'L');
  return s;
}

function extractRealMat(fullString) {
  if (!fullString) return "";
  var s = fullString.toString().trim();
  if (s.indexOf('@') !== -1) {
    var parts = s.split('@');
    var part1 = parts[0];
    if (part1.length > 14) return part1.substring(14); 
    return part1;
  }
  // 【2026-09-07 更新註記】：1 系列外箱條碼相容 20/24 碼料號自動截取 (20 碼前 9 碼，24 碼前 13 碼)
  if (s.startsWith("1") && (s.length === 20 || s.length === 24)) {
    var p1 = parse1SeriesBarcode(s);
    if (p1 && p1.mat) return cleanMatMaster(p1.mat);
  }
  return cleanMatMaster(s);
}

function isSameDay(d1, d2) {
  return d1.getFullYear() === d2.getFullYear() &&
         d1.getMonth() === d2.getMonth() &&
         d1.getDate() === d2.getDate();
}

function getBatchBase(str) {
  var s = String(str).trim();
  if (s.indexOf("+") !== -1) {
    return s.split("+")[0];
  } else if (s.indexOf(" ") !== -1) {
    return s.split(" ")[0];
  }
  return s;
}

// ==========================================
// 【v35.0 更新】：Google Sheet 驅動條碼規則引擎 (取代寫死 M76 儲槽判斷)
// 預設通用規則：
//   - 1 開頭：20 碼，結尾 TS 或 TW
//   - 7 開頭：29 碼，必含 -T0（反向檢查：含 -T0 必以 7 開頭）
// 擴充方式：在試算表「條碼規則設定」分頁新增列，可依產品料號/批號關鍵字覆蓋或新增前綴規則
// ==========================================
var BARCODE_RULES_SHEET_NAME = "條碼規則設定";
var BARCODE_RULES_CACHE_KEY = "BARCODE_RULES_V1";
var BARCODE_LOCATIONS_CACHE_KEY = "BARCODE_LOCATIONS_V1";

function getDefaultLocations() {
  return ["彰濱二廠", "彰濱一廠"];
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
      name: "7字頭通用預設",
      keywords: ["*"],
      prefix: "7",
      lengths: [29],
      suffixes: [],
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
      ["Y", "1字頭通用預設", "*", "1", "20", "TS,TW", "", "N", "統一1開頭20碼，結尾TS或TW（所有產品通用）"],
      ["Y", "7字頭通用預設", "*", "7", "29", "", "-T0", "Y", "統一7開頭29碼，必含-T0（所有產品通用）"],
      ["N", "特例範例-特定料號24碼", "L99999", "1", "24", "TS,TW", "", "N", "範例(預設停用)：若未來特定產品規則不同，啟用改Y並填品號/關鍵字即可覆蓋通用規則"],
      ["廠區", "廠區清單", "彰濱二廠,彰濱一廠", "", "", "", "", "", "動態廠區下拉選單，未來新增廠區直接用逗號加在C欄即可"]
    ];
    sheet.getRange(1, 1, 1, header.length).setValues([header]).setFontWeight("bold");
    sheet.getRange(2, 1, rows.length, header.length).setValues(rows);
    sheet.setFrozenRows(1);
  } else {
    var lastRow = sheet.getLastRow();
    var existing = sheet.getRange(2, 1, lastRow - 1, 2).getDisplayValues();
    var hasLocRow = false;
    for (var i = 0; i < existing.length; i++) {
      if (String(existing[i][0]).trim() === "廠區" || String(existing[i][1]).trim() === "廠區清單") {
        hasLocRow = true;
        break;
      }
    }
    if (!hasLocRow) {
      sheet.appendRow(["廠區", "廠區清單", "彰濱二廠,彰濱一廠", "", "", "", "", "", "動態廠區下拉選單，未來新增廠區直接用逗號加在C欄即可"]);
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
    if (!sheet) {
      sheet = initBarcodeRulesSheet(ss);
    }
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

  if (locations.length === 0) {
    locations = getDefaultLocations();
  }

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
    if (!sheet) {
      sheet = initBarcodeRulesSheet(ss);
    }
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

  if (rules.length === 0) {
    rules = getDefaultBarcodeRules();
  }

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
    if (candidates[j].prefix.length > best.prefix.length) {
      best = candidates[j];
    }
  }
  return best;
}

function checkBarcodeFormatByRules(code, allFieldsUpper, rules) {
  var s = String(code).trim();
  if (s === "") return "OK";
  var sUpper = s.toUpperCase();
  var len = s.length;

  var rule = resolveRuleForCode(s, allFieldsUpper, rules);
  if (rule) {
    if (rule.lengths && rule.lengths.length > 0 && rule.lengths.indexOf(len) === -1) {
      return "❌ 格式錯誤！\n👉 [" + rule.name + " / " + rule.prefix + "開頭] 長度需為 " + rule.lengths.join(" 或 ") + " 碼 (目前 " + len + " 碼)";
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
        return "❌ 格式錯誤！\n👉 [" + rule.name + " / " + rule.prefix + "開頭] 必須以 '" + rule.suffixes.join("' 或 '") + "' 結尾 (目前為 " + actualSuf + ")";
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
        return "❌ 格式錯誤！\n👉 [" + rule.name + " / " + rule.prefix + "開頭] 需包含 '" + rule.mustContain.join("' 或 '") + "'";
      }
    }
  }

  for (var rIdx = 0; rIdx < rules.length; rIdx++) {
    var revRule = rules[rIdx];
    if (!revRule.enabled || !revRule.reversePrefixCheck || !revRule.mustContain || revRule.mustContain.length === 0) continue;
    if (!ruleMatchesKeywords(revRule, allFieldsUpper)) continue;
    for (var m = 0; m < revRule.mustContain.length; m++) {
      var token = revRule.mustContain[m];
      if (sUpper.indexOf(token) !== -1 && sUpper.indexOf(revRule.prefix) !== 0) {
        return "❌ 格式錯誤！\n👉 含有 '" + token + "' 必須以 '" + revRule.prefix + "' 開頭";
      }
    }
  }

  return "OK";
}

// ==========================================
// 專門解析 1 系列外箱條碼 (相容 20 碼 & 24 碼)
// ==========================================
function parse1SeriesBarcode(boxBarcode) {
  if (!boxBarcode) return null;
  var s = String(boxBarcode).trim();
  var len = s.length;
  if (!s.startsWith("1") || (len !== 20 && len !== 24)) return null;

  var mat = (len === 24) ? s.substring(1, 14).trim() : s.substring(1, 10).trim();
  var expiry = (len === 24) ? s.substring(14, 22) : s.substring(10, 18);
  var suffix = s.substring(len - 2).toUpperCase();

  return {
    len: len,
    mat: mat,
    expiry: expiry,
    suffix: suffix
  };
}

// 【共用驗證函式：依試算表「條碼規則設定」執行格式與長度檢查】
function validate17Series(val, label, errors, allFieldsUpper, rules) {
  if (!val || String(val).trim() === "") return;
  var realVal = extractRealBatch(val);
  if (realVal.indexOf('+') !== -1) {
    realVal = realVal.split('+')[0];
  }
  var res = checkBarcodeFormatByRules(realVal, allFieldsUpper, rules);
  if (res !== "OK") errors.push('❌ [' + label + '] ' + res);
}

function verifyPairStrict(scanVal, masterVal, allFieldsUpper, rules) {
  var scan = String(scanVal).trim();
  var master = String(masterVal).trim();
  if (scan === "" || master === "") return { pass: false, msg: "資料空白" };

  var matchedRule = resolveRuleForCode(scan, allFieldsUpper, rules);
  var is1Series = scan.startsWith("1") && matchedRule && (checkBarcodeFormatByRules(scan, allFieldsUpper, rules) === "OK");

  if (is1Series) {
      if (scan === master) return { pass: true, msg: "OK" };
      if (scan.indexOf(master) !== -1 && master.length > 5) return { pass: true, msg: "OK" };
      return { pass: false, msg: "1字頭比對失敗\n現場: " + scan + "\n單據: " + master };
  }

  var isQr = (scan.indexOf("@") !== -1);
  if (isQr) {
    var processedScan = "";
    var parts = scan.split('@');
    if (parts.length > 1) processedScan = parts[1];
    else processedScan = scan;
    processedScan = processedScan.replace(/\+/g, '').replace(/\s+/g, '');
    
    var processedMaster = master;
    if (processedMaster.length > 0) processedMaster = processedMaster.substring(1);
    processedMaster = processedMaster.replace(/\s+/g, '');

    if (processedScan === processedMaster) return { pass: true, msg: "OK" };
    else return { pass: false, msg: "QR比對失敗\n現場(去+): " + processedScan + "\n單據(去首碼): " + processedMaster };
  }

  if (scan === master) return { pass: true, msg: "OK" };
  if (scan.replace(/\s+/g, '') === master.replace(/\s+/g, '')) return { pass: true, msg: "OK" };
  return { pass: false, msg: "數值不一致\n現場: " + scan + "\n單據: " + master };
}

function getBiMonthlySuffix() {
  var now = new Date();
  var year = now.getFullYear();
  var month = now.getMonth(); 
  var startMonthIdx = Math.floor(month / 2) * 2;
  var m1 = startMonthIdx + 1;
  var m2 = startMonthIdx + 2;
  var pad = function(n) { return (n < 10 ? '0' : '') + n; };
  return "_" + year + "-" + pad(m1) + "~" + pad(m2);
}

// ==========================================
// 3. 主程式 Logic
// ==========================================
function processAndSave(data) {
  var f = data.fields; 
  var mode = data.mode; 
  var location = data.location; 
  var allErrors = []; 
  var headers = [];
  var writeData = []; 

  // ==========================================
  // 【v35.0 更新】：載入試算表「條碼規則設定」，並彙整本次掃描內容供特例關鍵字比對
  // ==========================================
  var rules = getBarcodeRules();
  var allFieldsUpper = f.join(" ").toUpperCase();

  var tankMap = [
    { batch: 0, mat: 1, name: '第一桶', masterBatchIdx: 9 },
    { batch: 2, mat: 3, name: '第二桶', masterBatchIdx: 10 },
    { batch: 4, mat: 5, name: '第三桶', masterBatchIdx: 11 },
    { batch: 6, mat: 7, name: '第四桶', masterBatchIdx: 12 }
  ];

  if (mode === 'ship_az') {
    headers = ["日期時間", "作業場所", "桶1批號", "桶1料號", "桶2批號", "桶2料號", "桶3批號", "桶3料號", "桶4批號", "桶4料號", "判定結果"];
    var activeTankCount = 0;
    var firstTankMaterial = ""; 
    var rawBatches = [];
    var seenAz = {}; 

    for (var i = 0; i < tankMap.length; i++) {
      var item = tankMap[i];
      var rawBatch = f[item.batch].toString().trim();
      var rawMat = f[item.mat].toString().trim(); 
      
      if (rawBatch !== "" || rawMat !== "") {
        activeTankCount++;
        rawBatches.push(rawBatch);

        // 確保桶批號格式正確 (依試算表條碼規則設定檢驗)
        validate17Series(rawBatch, item.name + ' 批號', allErrors, allFieldsUpper, rules);
        
        // ==========================================
        // 【未來擴充區：AZ 模式桶槽料號 檢查】
        // 檢查邏輯：針對「AZ模式下掃描的料號」
        //          若值為「1開頭」，強制要求 20 碼且結尾為 TS。
        //          若值為「7開頭」，強制要求 29 碼且包含 -T0。
        // 啟用方法：刪除下方這行最前面的「//」符號。
        // ==========================================
        // validate17Series(rawMat, item.name + ' 料號', allErrors);

        var norm = normalizeBatch(rawBatch);
        if (norm !== "") {
            if (seenAz[norm]) allErrors.push('❌ [' + item.name + '] 重複掃描！(與 ' + seenAz[norm] + ' 相同)');
            else seenAz[norm] = item.name;
        }

        var cleanMat = cleanMatMaster(rawMat); 
        if (firstTankMaterial === "") firstTankMaterial = cleanMat;
        if (cleanMat !== firstTankMaterial) allErrors.push('❌ [' + item.name + '] 料號異常！與第一桶不同。');
        
        if (rawBatch.indexOf('@') !== -1) {
           var qrMat = extractRealMat(rawBatch);
           if (qrMat !== "" && qrMat !== cleanMat) allErrors.push('❌ [' + item.name + '] 貼紙錯誤！QR料號與掃描料號不符');
        }
      }
    }

    if (activeTankCount === 0) return { status: 'error', message: '⚠️ 未偵測到任何資料' };
    
    if (rawBatches.length > 1) {
       var base1 = getBatchBase(rawBatches[0]);
       var len1 = rawBatches[0].length; 

       for (var k=1; k<rawBatches.length; k++) {
          if (getBatchBase(rawBatches[k]) !== base1) {
             allErrors.push('❌ AZ批號不一致！第' + (k+1) + '桶與第1桶批號主體不同。');
          }
          var lenK = rawBatches[k].length;
          if (Math.abs(len1 - lenK) > 10) {
             allErrors.push('❌ AZ長度異常！\n👉 第1桶長度: ' + len1 + '\n👉 第' + (k+1) + '桶長度: ' + lenK + '\n(可能發生重複掃描或殘留字元)');
          }
       }
    }
    writeData = f.slice(0, 8); 

  } 
  else {
    headers = ["日期時間", "作業場所", "桶1批號", "桶1料號", "桶2批號", "桶2料號", "桶3批號", "桶3料號", "桶4批號", "桶4料號", "四合一料號", "4in1批1", "4in1批2", "4in1批3", "4in1批4", "繳庫料號", "繳庫批1", "繳庫批2", "繳庫批3", "判定結果"];

    var rawMasterMat = f[8].toString().trim();
    var masterMaterial = cleanMatMaster(rawMasterMat); 
    if (!masterMaterial) return { status: 'error', message: '❌ [四合一料號] 為必填項目！' };
    
    // 【重點】四合一料號強制檢查長度 (依試算表條碼規則設定檢驗)
    validate17Series(rawMasterMat, '四合一料號', allErrors, allFieldsUpper, rules);

    var activeTankCount = 0; 
    var activeBatchesShort = []; 
    var collectedBatchBases = []; 
    var seenDrumbatches = {}; 

    for (var i = 0; i < tankMap.length; i++) {
      var item = tankMap[i];
      var tankRawBatch = f[item.batch].toString().trim();
      var tankInputMat = f[item.mat].toString().trim();
      var masterBatchVal = f[item.masterBatchIdx].toString().trim();

      if (tankRawBatch !== "" || tankInputMat !== "") {
        activeTankCount++;

        // 確保桶批號格式正確 (依試算表條碼規則設定檢驗)
        validate17Series(tankRawBatch, item.name + ' 批號', allErrors, allFieldsUpper, rules);
        
        // ==========================================
        // 【未來擴充區：現場桶槽料號 檢查】
        // 檢查邏輯：針對「現場單獨桶槽掃描的料號」
        //          若值為「1開頭」，強制要求 20 碼且結尾為 TS。
        //          若值為「7開頭」，強制要求 29 碼且包含 -T0。
        // 啟用方法：刪除下方這行最前面的「//」符號。
        // ==========================================
        // validate17Series(tankInputMat, item.name + ' 料號', allErrors, isM76);

        // ==========================================
        // 【未來擴充區：四合一對應批號 檢查】
        // 檢查邏輯：針對「四合一單據上對應各桶的批號」
        //          若值為「1開頭」，強制要求 20 碼且結尾為 TS。
        //          若值為「7開頭」，強制要求 29 碼且包含 -T0。
        // 啟用方法：刪除下方這行最前面的「//」符號。
        // ==========================================
        // validate17Series(masterBatchVal, '四合一單據 (對應' + item.name + ')', allErrors, isM76);

        var normBatch = normalizeBatch(tankRawBatch);
        if (normBatch !== "") {
            if (seenDrumbatches[normBatch]) {
                allErrors.push('❌ [' + item.name + '] 重複掃描！(與' + seenDrumbatches[normBatch] + '相同)');
            } else {
                seenDrumbatches[normBatch] = item.name;
            }
        }

        var tankCleanMat = cleanMatMaster(tankInputMat);
        if (tankCleanMat !== masterMaterial) allErrors.push('❌ [' + item.name + '] 料號異常！\n👉 現場: ' + tankCleanMat + '\n👉 單據: ' + masterMaterial);

        if (tankRawBatch.indexOf('@') !== -1) {
           var qrMat = extractRealMat(tankRawBatch);
           if (qrMat !== "" && qrMat !== tankCleanMat) allErrors.push('❌ [' + item.name + '] 貼紙錯誤！\nQR內碼: ' + qrMat + '\n與掃描不符。');
        }

        if (masterBatchVal === "") {
           allErrors.push('❌ [' + item.name + '] 對應的「四合一單據批號」未輸入！');
        } else {
           var verifyResult = verifyPairStrict(tankRawBatch, masterBatchVal, allFieldsUpper, rules);
           if (!verifyResult.pass) {
              var detailedMsg = '❌ [' + item.name + '] 與四合一單據不符！\n👉 現場: ' + tankRawBatch + '\n👉 單據: ' + masterBatchVal;
              allErrors.push(detailedMsg);
           }
        }
        collectedBatchBases.push({ name: item.name, base: getBatchBase(tankRawBatch), raw: tankRawBatch });
        activeBatchesShort.push(extractBatchForWarehouse(tankRawBatch));
      }
    }

    if (activeTankCount === 0) return { status: 'error', message: '⚠️ 未偵測到任何現場桶槽資料！' };

    if (mode === 'ship_full' && collectedBatchBases.length > 1) {
       var standardBase = collectedBatchBases[0].base;
       for (var k = 1; k < collectedBatchBases.length; k++) {
          if (collectedBatchBases[k].base !== standardBase) allErrors.push('❌ 整板批號異常！不同批號不可混在同板');
       }
    }

    var activeMasterCount = 0;
    for (var m = 9; m <= 12; m++) if (f[m].toString().trim() !== "") activeMasterCount++;
    if (activeTankCount !== activeMasterCount) allErrors.push('❌ 數量異常！現場 ' + activeTankCount + ' 桶 vs 四合一 ' + activeMasterCount + ' 筆');

    var rawWhMat = f[13].toString().trim();
    var cleanWhMat = cleanMatMaster(rawWhMat); 
    
    // ==========================================
    // 【未來擴充區：繳庫單料號 檢查】
    // 檢查邏輯：針對「繳庫單掃描的料號」
    //          若值為「1開頭」，強制要求 20 碼且結尾為 TS。
    //          若值為「7開頭」，強制要求 29 碼且包含 -T0。
    // 啟用方法：刪除下方這行最前面的「//」符號。
    // ==========================================
    // validate17Series(rawWhMat, '繳庫單料號', allErrors);
    
    if (cleanWhMat !== masterMaterial) allErrors.push('❌ [繳庫單] 料號異常！');
    
    var whBatch1 = f[14].trim(); 
    var whBatch2 = f[15].trim();
    var whBatch3 = f[16].trim();

    // ==========================================
    // 【未來擴充區：繳庫單批號 檢查】
    // 檢查邏輯：針對「繳庫單掃描的各項批號」
    //          若值為「1開頭」，強制要求 20 碼且結尾為 TS。
    //          若值為「7開頭」，強制要求 29 碼且包含 -T0。
    // 啟用方法：刪除下方對應行數最前面的「//」符號。
    // ==========================================
    // validate17Series(whBatch1, '繳庫批號1', allErrors);
    // validate17Series(whBatch2, '繳庫批號2', allErrors);
    // validate17Series(whBatch3, '繳庫批號3', allErrors);

    if (whBatch1 === "" && whBatch2 === "" && whBatch3 === "") {
       allErrors.push('❌ [繳庫單] 未掃描任何批號！');
    } else {
      var tempBatches = activeBatchesShort.slice();
      var checkAndRemove = function(val) {
        if (val === "") return true;
        var whNorm = normalizeBatch(extractBatchForWarehouse(val)); 
        for (var i = 0; i < tempBatches.length; i++) {
           var fieldNorm = normalizeBatch(tempBatches[i]); 
           if (fieldNorm === whNorm || fieldNorm === "2"+whNorm || whNorm === "2"+fieldNorm) {
              tempBatches.splice(i, 1); return true; 
           }
        }
        return false;
      };
      
      if (!checkAndRemove(whBatch1)) allErrors.push('❌ [繳庫單批號1] 異常！現場沒掃到。');
      if (!checkAndRemove(whBatch2)) allErrors.push('❌ [繳庫單批號2] 異常！現場沒掃到。');
      if (!checkAndRemove(whBatch3)) allErrors.push('❌ [繳庫單批號3] 異常！現場沒掃到。');

      var whInputs = [];
      if (whBatch1 !== "") whInputs.push(normalizeBatch(extractBatchForWarehouse(whBatch1)));
      if (whBatch2 !== "") whInputs.push(normalizeBatch(extractBatchForWarehouse(whBatch2)));
      if (whBatch3 !== "") whInputs.push(normalizeBatch(extractBatchForWarehouse(whBatch3)));

      var uniqueScannedBatches = [];
      for (var b=0; b<activeBatchesShort.length; b++) {
         var bNorm = normalizeBatch(activeBatchesShort[b]);
         if (uniqueScannedBatches.indexOf(bNorm) === -1) uniqueScannedBatches.push(bNorm);
      }

      for (var u=0; u<uniqueScannedBatches.length; u++) {
         var needed = uniqueScannedBatches[u];
         var foundInWh = false;
         for (var w=0; w<whInputs.length; w++) {
            var input = whInputs[w];
            if (input === needed || input === "2"+needed || needed === "2"+input) {
               foundInWh = true; break;
            }
         }
         if (!foundInWh) allErrors.push('❌ 繳庫單漏打！現場有但繳庫單沒填。');
      }
    }
    writeData = f;
  }

  if (allErrors.length > 0) {
    var errorMsg = allErrors.join('\n\n');
    try {
      sendTeamsErrorNotification(errorMsg, location, mode, f);
    } catch (errTeams) {
      Logger.log("發送 Teams 通知錯誤: " + errTeams.toString());
    }
    return { status: 'error', message: errorMsg };
  }

  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var baseSheetName = "";
    if (mode === 'ship_full') baseSheetName = "整板出貨紀錄";
    else if (mode === 'ship_mixed') baseSheetName = "混板出貨紀錄";
    else if (mode === 'ship_az') baseSheetName = "AZ出貨紀錄";
    else baseSheetName = "散桶出貨紀錄";

    var targetSheetName = baseSheetName + getBiMonthlySuffix();
    var sheet = ss.getSheetByName(targetSheetName);
    
    if (!sheet) {
      sheet = ss.insertSheet(targetSheetName);
      sheet.appendRow(headers);
      sheet.setFrozenRows(1);
    }

    var now = new Date();
    sheet.appendRow([now, location].concat(writeData, ["批號一致 合格"]));
    
    var lastRow = sheet.getLastRow();
    var dailyCount = 0;
    if (lastRow > 1) {
      var dates = sheet.getRange(2, 1, lastRow - 1, 1).getValues();
      for (var i = 0; i < dates.length; i++) {
        if (dates[i][0] instanceof Date && isSameDay(dates[i][0], now)) dailyCount++;
      }
    }
    if (dailyCount === 0) dailyCount = 1;

    // 檢查本次是否有命中「多長度規格」規則（例如 24,29 碼），對刷合格後給予特別提醒
    var multiLengthNotices = [];
    var seenMultiKeys = {};
    var codesToCheck = (mode === 'ship_az')
      ? [f[0], f[2], f[4], f[6]]
      : [f[8], f[0], f[2], f[4], f[6]];
    for (var mcIdx = 0; mcIdx < codesToCheck.length; mcIdx++) {
      var rawCode = String(codesToCheck[mcIdx] || "").trim();
      if (!rawCode) continue;
      var realCode = extractRealBatch(rawCode);
      if (realCode.indexOf('+') !== -1) realCode = realCode.split('+')[0];
      var mRule = resolveRuleForCode(realCode, allFieldsUpper, rules);
      if (mRule && mRule.lengths && mRule.lengths.length > 1) {
        var mKey = mRule.name + "_" + realCode.length;
        if (!seenMultiKeys[mKey]) {
          seenMultiKeys[mKey] = true;
          multiLengthNotices.push("⚠️【多長度規格提醒】本次命中「" + mRule.name + "」（允許 " + mRule.lengths.join(" / ") + " 碼），實際刷入為 " + realCode.length + " 碼，請二次確認產品標籤與四合一條碼規格無誤！");
        }
      }
    }
    var multiLengthNotice = multiLengthNotices.join("\n");
    var successMsg = '✅ 紀錄成功！<br>已寫入: [' + targetSheetName + ']<br>(本日第 ' + dailyCount + ' 筆)';
    if (multiLengthNotice) {
      successMsg += '<div style="margin-top:10px;padding:10px;border-radius:8px;background:#fff8e1;border:2px solid #fbbc04;color:#9a5200;font-weight:bold;text-align:left;">' + multiLengthNotice.replace(/\n/g, '<br>') + '</div>';
    }

    return { status: 'success', message: successMsg, count: dailyCount, multiLengthNotice: multiLengthNotice };

  } catch (e) {
    var writeErrorMsg = '寫入錯誤: ' + e.toString();
    try {
      sendTeamsErrorNotification(writeErrorMsg, location, mode, f);
    } catch (errTeams) {
      Logger.log("發送 Teams 通知錯誤: " + errTeams.toString());
    }
    return { status: 'error', message: writeErrorMsg };
  }
}

// ==========================================
// 4. 查詢功能 (支援排程開關參數)
// ==========================================
function searchRecords(dateStart, dateEnd, keyword, useScheduleCheck) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheets = ss.getSheets();
  var allData = [];
  
  var dStart = new Date(dateStart); dStart.setHours(0,0,0,0);
  var dEnd = new Date(dateEnd); dEnd.setHours(23,59,59,999);
  var hasKeyword = (keyword && keyword.toString().trim() !== "");
  var keyUpper = hasKeyword ? keyword.toString().toUpperCase().trim() : "";

  var scheduleBatches = [];
  if (useScheduleCheck === true) {
    var scheduleSheet = ss.getSheetByName("出貨排程");
    if (scheduleSheet && scheduleSheet.getLastRow() > 0) {
      var sData = scheduleSheet.getDataRange().getDisplayValues();
      for (var sr = 0; sr < sData.length; sr++) {
        for (var sc = 0; sc < sData[sr].length; sc++) {
          var val = normalizeBatch(sData[sr][sc]);
          if (val !== "") scheduleBatches.push(val);
        }
      }
    }
  }

  for (var i = 0; i < sheets.length; i++) {
    var sheet = sheets[i];
    var sName = sheet.getName();
    
    if (sName.indexOf("出貨紀錄") !== -1) {
      var isAZ = (sName.indexOf("AZ") !== -1);
      var modeLabel = "散桶";
      if (sName.indexOf("整板") !== -1) modeLabel = "整板";
      else if (sName.indexOf("混板") !== -1) modeLabel = "混板";
      else if (isAZ) modeLabel = "AZ";

      var lastRow = sheet.getLastRow();
      if (lastRow < 2) continue;

      var rangeData = sheet.getRange(2, 1, lastRow - 1, 21).getValues();

      for (var r = rangeData.length - 1; r >= 0; r--) {
        var row = rangeData[r];
        var rowDate = new Date(row[0]);
        if (rowDate < dStart || rowDate > dEnd) continue;

        var record = {};
        record.date = Utilities.formatDate(rowDate, Session.getScriptTimeZone(), "yyyy-MM-dd");
        record.time = Utilities.formatDate(rowDate, Session.getScriptTimeZone(), "HH:mm");
        record.location = row[1] || "-";
        record.mode = modeLabel;
        record.tanks = [
            { batch: row[2], mat: row[3] },
            { batch: row[4], mat: row[5] },
            { batch: row[6], mat: row[7] },
            { batch: row[8], mat: row[9] }
        ];

        var mainBatch = "";

        if (isAZ) {
            record.master = { mat: "", batches: [] }; 
            record.wh = { mat: "", batches: [] };
            record.result = row[10] || "未知"; 
            mainBatch = extractBatchForWarehouse(row[2] || ""); 
        } else {
            record.master = { mat: row[10], batches: [row[11], row[12], row[13], row[14]] };
            record.wh = { mat: row[15], batches: [row[16], row[17], row[18]] };
            record.result = row[19] || "未知";
            var whB = row[16] ? row[16].toString().trim() : "";
            mainBatch = extractBatchForWarehouse(whB !== "" ? whB : (row[2] || "")); 
        }

        var inSch = null;
        if (useScheduleCheck === true && mainBatch !== "") {
            inSch = false; 
            var target = normalizeBatch(mainBatch);
            if (target.startsWith("2") && target.length > 8) target = target.substring(1);
            for (var sb = 0; sb < scheduleBatches.length; sb++) {
                if (scheduleBatches[sb] === target || scheduleBatches[sb].indexOf(target) !== -1) {
                    inSch = true; break;
                }
            }
        }
        record.inSchedule = inSch; 

        if (hasKeyword) {
          var rowString = JSON.stringify(record).toUpperCase();
          if (rowString.indexOf(keyUpper) === -1) continue;
        }
        allData.push(record);
      }
    }
  }
  return allData;
}

// ==========================================
// 5. 系統功能
// ==========================================
function getScriptUrl() {
  return ScriptApp.getService().getUrl();
}

// ==========================================
// 6. 排程更新與讀取功能
// ==========================================
function updateScheduleData(tsvData) {
  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sheet = ss.getSheetByName("出貨排程");
    
    if (!sheet) {
      sheet = ss.insertSheet("出貨排程");
    }

    var rows = tsvData.split('\n');
    var dataToWrite = [];
    var maxCols = 0;

    for (var i = 0; i < rows.length; i++) {
      var cols = rows[i].split('\t');
      for(var j=0; j<cols.length; j++) {
         cols[j] = cols[j].replace(/\r/g, '').trim();
      }
      
      if (cols.join('').trim() !== '') {
         dataToWrite.push(cols);
         if (cols.length > maxCols) maxCols = cols.length;
      }
    }

    if (dataToWrite.length === 0) {
      return { success: false, msg: "資料空白，請確認是否有複製到內容！" };
    }

    for (var k = 0; k < dataToWrite.length; k++) {
      while (dataToWrite[k].length < maxCols) {
        dataToWrite[k].push("");
      }
    }

    sheet.clearContents();
    sheet.getRange(1, 1, dataToWrite.length, maxCols).setValues(dataToWrite);

    return { success: true, msg: "✅ 排程更新成功！\n共寫入 " + dataToWrite.length + " 筆最新資料。" };
    
  } catch (e) {
    return { success: false, msg: "更新失敗發生錯誤: " + e.toString() };
  }
}

function getScheduleRawText() {
  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sheet = ss.getSheetByName("出貨排程");
    if (!sheet || sheet.getLastRow() === 0) return "";
    
    var data = sheet.getDataRange().getDisplayValues();
    var text = "";
    for (var i = 0; i < data.length; i++) {
      text += data[i].join('\t') + "\n";
    }
    return text.trim();
  } catch(e) {
    return "";
  }
}

function clearScheduleData() {
  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sheet = ss.getSheetByName("出貨排程");
    if (sheet) {
      sheet.clearContents();
    }
    return { success: true, msg: "🗑️ 排程資料已完全清空！" };
  } catch(e) {
     return { success: false, msg: "清空失敗: " + e.toString() };
  }
}

// ==========================================
// 7. Teams Webhook 異常通知功能
// ==========================================
function sendTeamsErrorNotification(errorsText, location, mode, fields) {
  var url = PropertiesService.getScriptProperties().getProperty("TEAMS_WEBHOOK_URL");
  if (!url) {
    try {
      var ss = SpreadsheetApp.getActiveSpreadsheet();
      var sheet = ss.getSheetByName("系統設定");
      if (sheet) {
        var data = sheet.getDataRange().getValues();
        for (var i = 0; i < data.length; i++) {
          var key = String(data[i][0]).trim();
          var val = String(data[i][1]).trim();
          if (key.toLowerCase().indexOf("teams") > -1 || key.toLowerCase().indexOf("webhook") > -1) {
            url = val;
            break;
          }
        }
      }
    } catch(e) {
      Logger.log("讀取系統設定失敗: " + e.toString());
    }
  }

  if (!url || url.indexOf("http") !== 0) {
    Logger.log("未設定 Teams Webhook URL 或格式不正確。");
    return;
  }

  var notifySubject = "⚠️ 出貨核對異常";
  var header = "";
  if (errorsText.indexOf("寫入錯誤") > -1 || errorsText.indexOf("雲端執行錯誤") > -1) {
    header = "系統執行錯誤 (場所: " + (location || "未指定") + ", 模式: " + (mode || "未知") + ")";
  } else {
    header = "巡檢核對失敗 (場所: " + (location || "未指定") + ", 模式: " + (mode || "未知") + ")";
  }
  
  var textMessage = header + "\n\n" + errorsText;

  try {
    var payload = {
      "@type": "MessageCard",
      "@context": "http://schema.org/extensions",
      "themeColor": "D9534F",
      "summary": notifySubject,
      "title": notifySubject,
      "text": textMessage
    };
    var options = {
      "method": "post",
      "contentType": "application/json",
      "payload": JSON.stringify(payload),
      "muteHttpExceptions": true
    };
    var response = UrlFetchApp.fetch(url, options);
    Logger.log("Teams Webhook 發送成功！狀態碼: " + response.getResponseCode());
  } catch(e) {
    Logger.log("Teams Webhook 發送異常: " + e.toString());
  }
}

// 測試 Teams Webhook 功能
function testTeamsNotification() {
  var testErrors = "❌ [桶2] 與四合一單據不符！\n現場: 720260707-T001\n單據: 720260707-T002";
  var testFields = [
    "720260707-T001", "L12345", // 桶1
    "720260707-T001", "L12345", // 桶2
    "", "", // 桶3
    "", "", // 桶4
    "L12345", "720260707-T001", "720260707-T002", "", "", // 四合一料號/批1~4
    "L12345", "720260707-T001", "", "" // 繳庫料號/批1~3
  ];
  sendTeamsErrorNotification(testErrors, "崙尾一廠", "ship_full", testFields);
}