// 真實 .xlsx 匯出引擎 (ExcelJS) — 含框線、合併儲存格、透明手寫簽名 PNG 圖片嵌入
// 若離線未載入 ExcelJS，自動降級為 .xls HTML 表格匯出
window.exportRecordToXlsx = async function (rec) {
  const tpl = rec.templateSnapshot;
  const m = rec.meta || {};
  const fileName = `${tpl.formCode}_${rec.id}_${m.date || 'export'}.xlsx`;

  if (typeof ExcelJS === 'undefined') {
    const el = document.getElementById('a4-print-area');
    const html = `<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel"><head><meta charset="UTF-8"><style>table{border-collapse:collapse;}td,th{border:1px solid #000;padding:4px;font-size:11pt;}</style></head><body>${el ? el.innerHTML : ''}</body></html>`;
    const blob = new Blob([html], { type: 'application/vnd.ms-excel;charset=utf-8;' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = fileName.replace('.xlsx', '.xls');
    a.click();
    return { mode: 'xls-fallback', fileName: a.download };
  }

  const wb = new ExcelJS.Workbook();
  wb.creator = 'shihwei0809 SOP/WI 電子檢點系統';
  wb.created = new Date();
  const ws = wb.addWorksheet(tpl.shortCode + ' ' + tpl.title.slice(0, 18), {
    pageSetup: { paperSize: 9, orientation: 'portrait', fitToPage: true, fitToWidth: 1, fitToHeight: 1 }
  });

  const thinBorder = {
    top: { style: 'thin' }, left: { style: 'thin' },
    bottom: { style: 'thin' }, right: { style: 'thin' }
  };

  const isWi03 = tpl.formCode === 'C50110-INV-02-01(03)';
  if (isWi03) {
    const [yy, mm, dd] = (m.date || '').split('-');
    ws.columns = [{ width: 6 }, { width: 52 }, { width: 22 }, { width: 24 }];

    ws.mergeCells('A1:D1');
    ws.getCell('A1').value = tpl.company;
    ws.getCell('A1').font = { name: '標楷體', size: 13, bold: true };
    ws.getCell('A1').alignment = { horizontal: 'center', vertical: 'middle' };

    ws.mergeCells('A2:D2');
    ws.getCell('A2').value = tpl.title;
    ws.getCell('A2').font = { name: '標楷體', size: 15, bold: true, underline: true };
    ws.getCell('A2').alignment = { horizontal: 'center', vertical: 'middle' };

    ws.mergeCells('A3:D3');
    ws.getCell('A3').value = `運輸公司名稱：${m.carrier || ''}`;
    ws.getCell('A3').font = { name: '標楷體', size: 11 };

    ws.mergeCells('A4:D4');
    ws.getCell('A4').value = `貨車車牌號碼：${m.plateNo || ''}`;
    ws.getCell('A4').font = { name: '標楷體', size: 11 };

    ws.mergeCells('A5:B5');
    ws.getCell('A5').value = `料品名稱：${m.material || ''}`;
    ws.getCell('A5').font = { name: '標楷體', size: 11 };
    ws.mergeCells('C5:D5');
    ws.getCell('C5').value = `檢點日期：${yy || '    '} 年 ${mm || '  '} 月 ${dd || '  '} 日`;
    ws.getCell('C5').alignment = { horizontal: 'right' };
    ws.getCell('C5').font = { name: '標楷體', size: 11 };

    const fmtWi03Cell = (it, v, isLeft) => {
      if (isLeft && it.leftDisabled) return '';
      if (it.mode === 'num_only') return `${v || '___________'}${it.unit || ''}`;
      if (it.mode === 'single_double') return `單槽 ${v === '單槽' ? '☑' : '□'}   雙槽 ${v === '雙槽' ? '☑' : '□'}`;
      if (it.mode === 'yn_na') return `是${v === '是' ? '☑' : '□'}   無此項${v === '無此項' ? '☑' : '□'}`;
      return `是${v === '是' ? '☑' : '□'}       否${v === '否' ? '☑' : '□'}`;
    };

    let r = 6;
    const preItems = tpl.items.filter(it => it.section === '裝貨前檢查');
    const cleanItems = tpl.items.filter(it => it.section === '清潔度檢核項目');
    const midItems = tpl.items.filter(it => it.section === '裝貨中');
    const endItems = tpl.items.filter(it => it.section === '裝貨完成檢查');

    const writeSubHeader = (titleText) => {
      ws.getCell(`B${r}`).value = titleText;
      ws.getCell(`C${r}`).value = tpl.colLeftLabel || '運輸公司檢點';
      ws.getCell(`D${r}`).value = tpl.colRightLabel || '現場人員確認';
      for (let c = 1; c <= 4; c++) {
        const cell = ws.getRow(r).getCell(c);
        cell.border = thinBorder;
        cell.font = { name: '標楷體', size: 11, bold: true };
        cell.alignment = { horizontal: 'center', vertical: 'middle' };
      }
      r++;
    };

    const writeWi03Item = (it, forcePressureHint) => {
      const a = (rec.answers && rec.answers[it.id]) || {};
      const itemLabel = forcePressureHint && !/Kg\/cm2/i.test(it.name)
        ? `${it.name} _____Kg/cm2`
        : it.name;
      const rightBase = fmtWi03Cell(it, a.right, false);
      const rightText = it.mode === 'yn_num'
        ? `${rightBase}\n${a.num === '＼' ? '＼ (不適用)' : `${a.num || '___________'}${it.unit === 'Kg/cm²' ? 'Kg/cm2' : (it.unit || '')}`}`
        : rightBase;
      ws.getCell(`B${r}`).value = itemLabel;
      ws.getCell(`C${r}`).value = fmtWi03Cell(it, a.left, true);
      ws.getCell(`D${r}`).value = rightText;
      ws.getCell(`B${r}`).alignment = { vertical: 'middle', wrapText: true };
      ws.getCell(`C${r}`).alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
      ws.getCell(`D${r}`).alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
      if (it.mode === 'yn_num') ws.getRow(r).height = 30;
      for (let c = 1; c <= 4; c++) {
        const cell = ws.getRow(r).getCell(c);
        cell.border = thinBorder;
        cell.font = { name: '標楷體', size: 10.5 };
      }
      r++;
    };

    // 裝貨前檢查 (A6:A23 合併涵蓋安檢項目 1~11 + 清潔度檢核項目子表頭與 1~5)
    const preStart = r;
    writeSubHeader('安   檢   項   目');
    preItems.forEach(it => writeWi03Item(it, false));
    writeSubHeader('清   潔   度   檢   核   項   目');
    cleanItems.forEach(it => writeWi03Item(it, false));
    ws.mergeCells(`A${preStart}:A${r - 1}`);
    ws.getCell(`A${preStart}`).value = '裝\n\n貨\n\n前\n\n檢\n\n查';
    ws.getCell(`A${preStart}`).font = { name: '標楷體', size: 11, bold: true };
    ws.getCell(`A${preStart}`).alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
    ws.getCell(`A${preStart}`).border = thinBorder;

    // 裝貨中
    const midStart = r;
    midItems.forEach(it => writeWi03Item(it, it.mode === 'yn_num'));
    if (r - 1 >= midStart) {
      ws.mergeCells(`A${midStart}:A${r - 1}`);
      ws.getCell(`A${midStart}`).value = '裝\n貨\n中';
      ws.getCell(`A${midStart}`).font = { name: '標楷體', size: 11, bold: true };
      ws.getCell(`A${midStart}`).alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
      ws.getCell(`A${midStart}`).border = thinBorder;
    }

    // 裝貨完成檢查
    const endStart = r;
    endItems.forEach(it => writeWi03Item(it, false));
    if (r - 1 >= endStart) {
      ws.mergeCells(`A${endStart}:A${r - 1}`);
      ws.getCell(`A${endStart}`).value = '裝\n貨\n完\n成\n檢\n查';
      ws.getCell(`A${endStart}`).font = { name: '標楷體', size: 11, bold: true };
      ws.getCell(`A${endStart}`).alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
      ws.getCell(`A${endStart}`).border = thinBorder;
    }

    // 表單編號緊接在表格下方（簽核區上方）
    ws.mergeCells(`B${r}:D${r}`);
    ws.getCell(`B${r}`).value = tpl.formCode;
    ws.getCell(`B${r}`).alignment = { horizontal: 'right', vertical: 'middle' };
    ws.getCell(`B${r}`).font = { name: 'Consolas', size: 10, bold: true };
    r += 2;

    // 無框線 2欄×3列 簽核區
    const placeSigImg = (sigKey, colStart, rowNum) => {
      const sigData = rec.signatures && rec.signatures[sigKey];
      if (sigData && sigData.dataUrl && sigData.dataUrl.startsWith('data:image/png;base64,')) {
        const imgId = wb.addImage({ base64: sigData.dataUrl, extension: 'png' });
        ws.addImage(imgId, {
          tl: { col: colStart, row: rowNum - 1 + 0.08 },
          ext: { width: 88, height: 34 }
        });
      }
    };

    const sigRows = [
      { leftText: `出貨通知單號：${m.shipNotice || ''}`, leftKey: null, rightText: '駕駛員簽名：', rightKey: 'driver' },
      { leftText: '品管人員        ：', leftKey: 'qc', rightText: '現場人員  ：', rightKey: 'operator' },
      { leftText: '課(副)長    :', leftKey: 'manager', rightText: '組  長    ：', rightKey: 'leader' }
    ];
    sigRows.forEach(sr => {
      ws.getRow(r).height = 36;
      ws.getCell(`B${r}`).value = sr.leftText;
      ws.getCell(`B${r}`).font = { name: '標楷體', size: 11 };
      ws.getCell(`B${r}`).alignment = { vertical: 'middle' };
      ws.mergeCells(`C${r}:D${r}`);
      ws.getCell(`C${r}`).value = sr.rightText;
      ws.getCell(`C${r}`).font = { name: '標楷體', size: 11 };
      ws.getCell(`C${r}`).alignment = { vertical: 'middle' };
      if (sr.leftKey) placeSigImg(sr.leftKey, 1.35, r);
      if (sr.rightKey) placeSigImg(sr.rightKey, 2.55, r);
      r += 2;
    });
  } else if (tpl.formCode === 'C50110-INV-02-01(01)') {
    // 6.5 油罐車放櫃作業前檢點表 (對齊 WI 原表 250305v1)
    const [yy, mm, dd] = (m.date || '').split('-');
    ws.columns = [{ width: 6 }, { width: 52 }, { width: 22 }, { width: 24 }];

    ws.mergeCells('A1:D1');
    ws.getCell('A1').value = tpl.company;
    ws.getCell('A1').font = { name: '標楷體', size: 13, bold: true };
    ws.getCell('A1').alignment = { horizontal: 'center', vertical: 'middle' };

    ws.mergeCells('A2:D2');
    ws.getCell('A2').value = tpl.title;
    ws.getCell('A2').font = { name: '標楷體', size: 15, bold: true, underline: true };
    ws.getCell('A2').alignment = { horizontal: 'center', vertical: 'middle' };

    const opOpts = (tpl.opTypeOptions || ['充填作業', '卸料作業']).map(o => `${m.opType === o ? '☑' : '□'} ${o}`).join('      ');
    ws.mergeCells('A3:B3');
    ws.getCell('A3').value = `運輸公司名稱：${m.carrier || ''}`;
    ws.getCell('A3').font = { name: '標楷體', size: 11 };
    ws.mergeCells('C3:D3');
    ws.getCell('C3').value = opOpts;
    ws.getCell('C3').alignment = { horizontal: 'right' };
    ws.getCell('C3').font = { name: '標楷體', size: 11 };

    ws.mergeCells('A4:D4');
    ws.getCell('A4').value = `尾車車牌號碼：${m.plateNo || ''}`;
    ws.getCell('A4').font = { name: '標楷體', size: 11 };

    ws.mergeCells('A5:B5');
    ws.getCell('A5').value = `料品名稱：${m.material || ''}`;
    ws.getCell('A5').font = { name: '標楷體', size: 11 };
    ws.mergeCells('C5:D5');
    ws.getCell('C5').value = `日期：${yy || '    '} 年 ${mm || '  '} 月 ${dd || '  '} 日`;
    ws.getCell('C5').alignment = { horizontal: 'right' };
    ws.getCell('C5').font = { name: '標楷體', size: 11 };

    const fmtWi01Cell = (it, v) => {
      if (it.mode === 'num_only') return `${v || '___________'}${it.unit || ''}`;
      if (it.mode === 'single_double') return `單槽 ${v === '單槽' ? '☑' : '□'}   雙槽 ${v === '雙槽' ? '☑' : '□'}`;
      return `是${v === '是' ? '☑' : '□'}       否${v === '否' ? '☑' : '□'}`;
    };

    let r = 6;
    const preItems = tpl.items.filter(it => it.section === '充填/洩料前檢查');
    const cleanItems = tpl.items.filter(it => it.section === '充填清潔度檢核項目');
    const writeSubHdr = (titleText) => {
      ws.getCell(`B${r}`).value = titleText;
      ws.getCell(`C${r}`).value = tpl.colLeftLabel || '運輸公司檢點';
      ws.getCell(`D${r}`).value = tpl.colRightLabel || '現場人員確認';
      for (let c = 1; c <= 4; c++) {
        const cell = ws.getRow(r).getCell(c);
        cell.border = thinBorder;
        cell.font = { name: '標楷體', size: 11, bold: true };
        cell.alignment = { horizontal: 'center', vertical: 'middle' };
      }
      r++;
    };
    const writeWi01Item = (it) => {
      const a = (rec.answers && rec.answers[it.id]) || {};
      const rightBase = fmtWi01Cell(it, a.right);
      const rightText = it.mode === 'yn_num' ? `${rightBase}\n${a.num || '___________'}${it.unit || '歐姆'}` : rightBase;
      ws.getCell(`B${r}`).value = it.name;
      ws.getCell(`C${r}`).value = fmtWi01Cell(it, a.left);
      ws.getCell(`D${r}`).value = rightText;
      ws.getCell(`B${r}`).alignment = { vertical: 'middle', wrapText: true };
      ws.getCell(`C${r}`).alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
      ws.getCell(`D${r}`).alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
      if (it.mode === 'yn_num') ws.getRow(r).height = 30;
      for (let c = 1; c <= 4; c++) {
        const cell = ws.getRow(r).getCell(c);
        cell.border = thinBorder;
        cell.font = { name: '標楷體', size: 10.5 };
      }
      r++;
    };

    const startR = r;
    writeSubHdr('安   檢   項   目');
    preItems.forEach(writeWi01Item);
    writeSubHdr('充  填  清  潔  度  檢  核  項  目');
    cleanItems.forEach(writeWi01Item);
    ws.mergeCells(`A${startR}:A${r - 1}`);
    ws.getCell(`A${startR}`).value = '充\n填\n/\n洩\n料\n前\n檢\n查';
    ws.getCell(`A${startR}`).font = { name: '標楷體', size: 11, bold: true };
    ws.getCell(`A${startR}`).alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
    ws.getCell(`A${startR}`).border = thinBorder;

    ws.mergeCells(`B${r}:D${r}`);
    ws.getCell(`B${r}`).value = tpl.formCode;
    ws.getCell(`B${r}`).alignment = { horizontal: 'right', vertical: 'middle' };
    ws.getCell(`B${r}`).font = { name: 'Consolas', size: 10, bold: true };
    r += 2;

    const placeSigImg01 = (sigKey, colStart, rowNum) => {
      const sigData = rec.signatures && rec.signatures[sigKey];
      if (sigData && sigData.dataUrl && sigData.dataUrl.startsWith('data:image/png;base64,')) {
        const imgId = wb.addImage({ base64: sigData.dataUrl, extension: 'png' });
        ws.addImage(imgId, { tl: { col: colStart, row: rowNum - 1 + 0.08 }, ext: { width: 88, height: 34 } });
      }
    };
    ws.getRow(r).height = 36;
    ws.getCell(`B${r}`).value = '駕駛員簽名：';
    ws.getCell(`B${r}`).font = { name: '標楷體', size: 11 };
    ws.getCell(`B${r}`).alignment = { vertical: 'middle' };
    ws.mergeCells(`C${r}:D${r}`);
    ws.getCell(`C${r}`).value = '現場人員  ：';
    ws.getCell(`C${r}`).font = { name: '標楷體', size: 11 };
    ws.getCell(`C${r}`).alignment = { vertical: 'middle' };
    placeSigImg01('driver', 1.35, r);
    placeSigImg01('operator', 2.55, r);
    r += 2;

    ws.getRow(r).height = 36;
    ws.mergeCells(`C${r}:D${r}`);
    ws.getCell(`C${r}`).value = '主        管    ：';
    ws.getCell(`C${r}`).font = { name: '標楷體', size: 11 };
    ws.getCell(`C${r}`).alignment = { vertical: 'middle' };
    placeSigImg01('manager', 2.55, r);
  } else if (tpl.layoutType === 'before_after') {
    // 6.3 / 6.4 ISO TANK 檢點表 (對齊 WI 原表 250305v3 / Sheet1)
    const [yy, mm, dd] = (m.date || '').split('-');
    const hasTankNo = (tpl.extraHeaderFields || []).some(f => f.key === 'tankNo');
    ws.columns = [{ width: 10 }, { width: 42 }, { width: 10 }, { width: 14 }, { width: 14 }, { width: 18 }];

    ws.mergeCells('A1:F1');
    ws.getCell('A1').value = tpl.company;
    ws.getCell('A1').font = { name: '標楷體', size: 13, bold: true };
    ws.getCell('A1').alignment = { horizontal: 'center', vertical: 'middle' };

    ws.mergeCells('A2:F2');
    ws.getCell('A2').value = tpl.title;
    ws.getCell('A2').font = { name: '標楷體', size: 15, bold: true, underline: true };
    ws.getCell('A2').alignment = { horizontal: 'center', vertical: 'middle' };

    ws.mergeCells('A3:F3');
    ws.getCell('A3').value = `檢查日期：${yy || '    '} 年 ${mm || '  '} 月 ${dd || '  '} 日`;
    ws.getCell('A3').alignment = { horizontal: 'right', vertical: 'middle' };
    ws.getCell('A3').font = { name: '標楷體', size: 11 };

    const hdrStart = 4;
    const hdrEnd = hasTankNo ? 8 : 7;
    ws.mergeCells(`A${hdrStart}:A${hdrEnd}`);
    ws.getCell(`A${hdrStart}`).value = '設備名稱';
    ws.mergeCells(`B${hdrStart}:B${hdrEnd}`);
    ws.getCell(`B${hdrStart}`).value = '檢 查 項 目';
    ws.mergeCells(`C${hdrStart}:C${hdrEnd}`);
    ws.getCell(`C${hdrStart}`).value = '狀 態';

    let hr = hdrStart;
    if (hasTankNo) {
      ws.getCell(`D${hr}`).value = '槽　　別';
      ws.mergeCells(`E${hr}:F${hr}`);
      ws.getCell(`E${hr}`).value = m.tankNo || '';
      hr++;
    }
    ws.getCell(`D${hr}`).value = '品　　名';
    ws.mergeCells(`E${hr}:F${hr}`);
    ws.getCell(`E${hr}`).value = m.material || '';
    hr++;
    ws.mergeCells(`D${hr}:D${hr + 1}`);
    ws.getCell(`D${hr}`).value = 'ISO TANK\n號　　碼';
    ws.mergeCells(`E${hr}:F${hr + 1}`);
    ws.getCell(`E${hr}`).value = m.isoNo || '';
    hr += 2;
    ws.getCell(`D${hr}`).value = '接合前';
    ws.getCell(`E${hr}`).value = '拆卸後';
    ws.getCell(`F${hr}`).value = '備 註';

    for (let rr = hdrStart; rr <= hdrEnd; rr++) {
      for (let c = 1; c <= 6; c++) {
        const cell = ws.getRow(rr).getCell(c);
        cell.border = thinBorder;
        cell.font = { name: '標楷體', size: 10.5, bold: (c <= 4 || rr === hdrEnd) };
        cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
      }
    }

    let r = hdrEnd + 1;
    const bodyStart = r;
    tpl.items.forEach(it => {
      const a = (rec.answers && rec.answers[it.id]) || {};
      ws.getCell(`B${r}`).value = it.name;
      ws.getCell(`C${r}`).value = it.stateLabel || '';
      ws.getCell(`D${r}`).value = it.beforeDisabled ? '＼' : (a.before || '');
      ws.getCell(`E${r}`).value = a.after || '';
      ws.getCell(`F${r}`).value = a.note || '';
      ws.getCell(`B${r}`).alignment = { vertical: 'middle', wrapText: true };
      ['C', 'D', 'E'].forEach(col => { ws.getCell(`${col}${r}`).alignment = { horizontal: 'center', vertical: 'middle' }; });
      ws.getCell(`F${r}`).alignment = { vertical: 'middle', wrapText: true };
      for (let c = 1; c <= 6; c++) {
        ws.getRow(r).getCell(c).border = thinBorder;
        ws.getRow(r).getCell(c).font = { name: '標楷體', size: 10 };
      }
      r++;
    });
    ws.mergeCells(`A${bodyStart}:A${r - 1}`);
    ws.getCell(`A${bodyStart}`).value = 'ISO\nTANK';
    ws.getCell(`A${bodyStart}`).font = { name: '標楷體', size: 11, bold: true };
    ws.getCell(`A${bodyStart}`).alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
    ws.getCell(`A${bodyStart}`).border = thinBorder;

    const placeIsoSig = (sigKey, colStart, rowNum) => {
      const sigData = rec.signatures && rec.signatures[sigKey];
      if (sigData && sigData.dataUrl && sigData.dataUrl.startsWith('data:image/png;base64,')) {
        const imgId = wb.addImage({ base64: sigData.dataUrl, extension: 'png' });
        ws.addImage(imgId, { tl: { col: colStart, row: rowNum - 1 + 0.08 }, ext: { width: 92, height: 34 } });
      }
    };
    const styleRow = (rr, boldCols) => {
      for (let c = 1; c <= 6; c++) {
        const cell = ws.getRow(rr).getCell(c);
        cell.border = thinBorder;
        cell.font = { name: '標楷體', size: 10.5, bold: boldCols.includes(c) };
        cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
      }
    };

    // 實施者(簽名) 接合前
    ws.getRow(r).height = 38;
    ws.mergeCells(`A${r}:B${r}`); ws.getCell(`A${r}`).value = '實施者(簽名)';
    ws.getCell(`C${r}`).value = '接合前';
    ws.mergeCells(`D${r}:F${r}`);
    styleRow(r, [1, 2, 3]);
    placeIsoSig('opBefore', 3.4, r);
    r++;

    // ISO TANK內部判定合格(附註3) | 品管人員簽章
    ws.getRow(r).height = 40;
    ws.mergeCells(`A${r}:C${r}`); ws.getCell(`A${r}`).value = 'ISO TANK內部判定合格(附註3)';
    ws.getCell(`D${r}`).value = '品管人員\n簽　　章';
    ws.mergeCells(`E${r}:F${r}`);
    styleRow(r, [1, 2, 3, 4]);
    placeIsoSig('qc', 4.3, r);
    r++;

    // 實施者(簽名) 拆卸後
    ws.getRow(r).height = 38;
    ws.mergeCells(`A${r}:B${r}`); ws.getCell(`A${r}`).value = '實施者(簽名)';
    ws.getCell(`C${r}`).value = '拆卸後';
    ws.mergeCells(`D${r}:F${r}`);
    styleRow(r, [1, 2, 3]);
    placeIsoSig('opAfter', 3.4, r);
    r++;

    // 課(副)長 | 組長確認
    ws.getRow(r).height = 38;
    ws.getCell(`A${r}`).value = '課(副)長';
    ws.getCell(`C${r}`).value = '組長確認';
    ws.mergeCells(`D${r}:F${r}`);
    styleRow(r, [1, 3]);
    placeIsoSig('manager', 1.25, r);
    placeIsoSig('leader', 3.4, r);
    r++;

    // 備註
    const itemNotesIso = tpl.items.map(it => {
      const a = rec.answers && rec.answers[it.id];
      return a && a.note ? `【${it.name}】${a.note}` : '';
    }).filter(Boolean);
    const fullRemarkIso = [m.remark, ...itemNotesIso].filter(Boolean).join('；');
    ws.getRow(r).height = 28;
    ws.getCell(`A${r}`).value = '備註';
    ws.mergeCells(`B${r}:F${r}`);
    ws.getCell(`B${r}`).value = fullRemarkIso;
    styleRow(r, [1]);
    ws.getCell(`B${r}`).alignment = { horizontal: 'left', vertical: 'middle', wrapText: true };
    r++;

    // 附註
    if (tpl.footnotes && tpl.footnotes.length) {
      ws.getRow(r).height = 68;
      ws.getCell(`A${r}`).value = '附註';
      ws.mergeCells(`B${r}:F${r}`);
      ws.getCell(`B${r}`).value = tpl.footnotes.join('\n');
      styleRow(r, [1]);
      ws.getCell(`B${r}`).font = { name: '標楷體', size: 9.5 };
      ws.getCell(`B${r}`).alignment = { horizontal: 'left', vertical: 'middle', wrapText: true };
      r++;
    }

    ws.mergeCells(`A${r}:F${r}`);
    ws.getCell(`A${r}`).value = tpl.formCode;
    ws.getCell(`A${r}`).alignment = { horizontal: 'right' };
    ws.getCell(`A${r}`).font = { name: 'Consolas', size: 10, bold: true };
  } else {

  ws.columns = [
    { width: 6 }, { width: 32 }, { width: 14 }, { width: 16 }, { width: 16 }, { width: 18 }
  ];

  // Title
  ws.mergeCells('A1:F1');
  ws.getCell('A1').value = tpl.company;
  ws.getCell('A1').font = { name: '標楷體', size: 13, bold: true };
  ws.getCell('A1').alignment = { horizontal: 'center', vertical: 'middle' };

  ws.mergeCells('A2:F2');
  ws.getCell('A2').value = tpl.title;
  ws.getCell('A2').font = { name: '標楷體', size: 15, bold: true, underline: true };
  ws.getCell('A2').alignment = { horizontal: 'center', vertical: 'middle' };

  // Plant & Date
  const plantStr = tpl.plantDisplayMode === 'text'
    ? `廠區：${m.plant || ''}`
    : (tpl.plants || []).map(p => `${m.plant === p ? '☑' : '☐'}${p}`).join('  ');
  ws.mergeCells('A3:D3');
  ws.getCell('A3').value = plantStr;
  ws.getCell('A3').font = { name: '標楷體', size: 10 };
  ws.mergeCells('E3:F3');
  ws.getCell('E3').value = `檢查日期：${m.date || ''}`;
  ws.getCell('E3').alignment = { horizontal: 'right' };
  ws.getCell('E3').font = { name: '標楷體', size: 10 };

  let rowIdx = 4;

  // Layout-specific header & body
  if (tpl.layoutType === 'single_stage') {
    ws.mergeCells(`A${rowIdx}:F${rowIdx}`);
    ws.getCell(`A${rowIdx}`).value = `儲槽編號：${m.tankNo || ''}    卸貨泵浦編號：${m.pumpNo || ''}    儲存料品名稱：${m.material || ''}`;
    ws.getCell(`A${rowIdx}`).border = thinBorder;
    rowIdx++;

    ws.mergeCells(`A${rowIdx}:F${rowIdx}`);
    ws.getCell(`A${rowIdx}`).value = `(A)最大容積：${m.volA || 0} KL － (B)目前容積：${m.volB || 0} KL ＝ (C)可存容積：${m.volC || 0} KL ｜ 可存：${m.mtAvail || 0} M/T (約${m.trucks || 0}車)，預定入槽：${m.mtPlan || 0} M/T`;
    ws.getCell(`A${rowIdx}`).border = thinBorder;
    rowIdx++;

    ws.mergeCells(`A${rowIdx}:D${rowIdx}`);
    ws.getCell(`A${rowIdx}`).value = '檢查項目';
    ws.getCell(`A${rowIdx}`).alignment = { horizontal: 'center' };
    ws.getCell(`A${rowIdx}`).font = { bold: true };
    ws.mergeCells(`E${rowIdx}:F${rowIdx}`);
    ws.getCell(`E${rowIdx}`).value = '檢查結果';
    ws.getCell(`E${rowIdx}`).alignment = { horizontal: 'center' };
    ws.getCell(`E${rowIdx}`).font = { bold: true };
    for (let c = 1; c <= 6; c++) ws.getRow(rowIdx).getCell(c).border = thinBorder;
    rowIdx++;

    const sections = {};
    tpl.items.forEach(it => { (sections[it.section] = sections[it.section] || []).push(it); });
    Object.entries(sections).forEach(([sec, list]) => {
      const startR = rowIdx;
      list.forEach(it => {
        const a = (rec.answers && rec.answers[it.id]) || {};
        ws.mergeCells(`B${rowIdx}:D${rowIdx}`);
        ws.getCell(`B${rowIdx}`).value = it.name;
        ws.mergeCells(`E${rowIdx}:F${rowIdx}`);
        let res = '';
        if (it.mode === 'num_only') res = a.choice === '＼' ? '＼ (不適用)' : `${a.num || ''} ${it.unit || ''}`;
        else {
          res = `${a.choice === '是' ? '☑是' : '☐是'}  ${a.choice === '否' ? '☑否' : '☐否'}${a.choice === '＼' ? ' (＼)' : ''}`;
          if (it.mode === 'yn_num' && a.num) res += a.num === '＼' ? ' (數值：＼ 不適用)' : ` (${a.num} ${it.unit || ''})`;
        }
        ws.getCell(`E${rowIdx}`).value = res;
        ws.getCell(`E${rowIdx}`).alignment = { horizontal: 'center' };
        for (let c = 1; c <= 6; c++) ws.getRow(rowIdx).getCell(c).border = thinBorder;
        rowIdx++;
      });
      if (rowIdx - 1 >= startR) {
        ws.mergeCells(`A${startR}:A${rowIdx - 1}`);
        ws.getCell(`A${startR}`).value = sec;
        ws.getCell(`A${startR}`).alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
        ws.getCell(`A${startR}`).border = thinBorder;
      }
    });
  } else if (tpl.layoutType === 'dual_compare') {
    const infoStr = (tpl.extraHeaderFields || []).map(f => `${f.label}：${m[f.key] || ''}`).join('   ');
    ws.mergeCells(`A${rowIdx}:F${rowIdx}`);
    ws.getCell(`A${rowIdx}`).value = infoStr + (m.opType ? `   作業別：${m.opType}` : '');
    ws.getCell(`A${rowIdx}`).border = thinBorder;
    rowIdx++;

    ws.mergeCells(`A${rowIdx}:C${rowIdx}`);
    ws.getCell(`A${rowIdx}`).value = '安檢 / 清潔度檢核項目';
    ws.getCell(`D${rowIdx}`).value = tpl.colLeftLabel || '運輸公司檢點';
    ws.mergeCells(`E${rowIdx}:F${rowIdx}`);
    ws.getCell(`E${rowIdx}`).value = tpl.colRightLabel || '現場人員確認';
    for (let c = 1; c <= 6; c++) {
      ws.getRow(rowIdx).getCell(c).border = thinBorder;
      ws.getRow(rowIdx).getCell(c).font = { bold: true };
      ws.getRow(rowIdx).getCell(c).alignment = { horizontal: 'center' };
    }
    rowIdx++;

    tpl.items.forEach(it => {
      const a = (rec.answers && rec.answers[it.id]) || {};
      ws.getCell(`A${rowIdx}`).value = it.section;
      ws.mergeCells(`B${rowIdx}:C${rowIdx}`);
      ws.getCell(`B${rowIdx}`).value = it.name;
      ws.getCell(`D${rowIdx}`).value = it.leftDisabled ? '＼' : (a.left || '');
      ws.mergeCells(`E${rowIdx}:F${rowIdx}`);
      ws.getCell(`E${rowIdx}`).value = (a.right || '') + (a.num ? ` (${a.num} ${it.unit || ''})` : '');
      ws.getCell(`D${rowIdx}`).alignment = { horizontal: 'center' };
      ws.getCell(`E${rowIdx}`).alignment = { horizontal: 'center' };
      for (let c = 1; c <= 6; c++) ws.getRow(rowIdx).getCell(c).border = thinBorder;
      rowIdx++;
    });
  } else {
    // before_after (6.3 / 6.4)
    const infoStr = (tpl.extraHeaderFields || []).map(f => `${f.label}：${m[f.key] || ''}`).join('   ');
    ws.mergeCells(`A${rowIdx}:F${rowIdx}`);
    ws.getCell(`A${rowIdx}`).value = infoStr;
    ws.getCell(`A${rowIdx}`).border = thinBorder;
    rowIdx++;

    ['設備', '檢查項目', '狀態', '接合前', '拆卸後', '備註'].forEach((h, i) => {
      const cell = ws.getRow(rowIdx).getCell(i + 1);
      cell.value = h;
      cell.font = { bold: true };
      cell.alignment = { horizontal: 'center' };
      cell.border = thinBorder;
    });
    rowIdx++;

    tpl.items.forEach(it => {
      const a = (rec.answers && rec.answers[it.id]) || {};
      ws.getCell(`A${rowIdx}`).value = 'ISO TANK';
      ws.getCell(`B${rowIdx}`).value = it.name;
      ws.getCell(`C${rowIdx}`).value = it.stateLabel || '';
      ws.getCell(`D${rowIdx}`).value = it.beforeDisabled ? '＼' : (a.before || '');
      ws.getCell(`E${rowIdx}`).value = a.after || '';
      ws.getCell(`F${rowIdx}`).value = a.note || '';
      for (let c = 1; c <= 6; c++) ws.getRow(rowIdx).getCell(c).border = thinBorder;
      rowIdx++;
    });
  }

  // Remark row
  const itemNotes = tpl.items.map(it => {
    const a = rec.answers && rec.answers[it.id];
    return a && a.note ? `【${it.name}】${a.note}` : '';
  }).filter(Boolean);
  const fullRemark = [m.remark, ...itemNotes].filter(Boolean).join('；');
  ws.getCell(`A${rowIdx}`).value = '備註';
  ws.mergeCells(`B${rowIdx}:F${rowIdx}`);
  ws.getCell(`B${rowIdx}`).value = (tpl.footerNote ? tpl.footerNote + '\n' : '') + (fullRemark || '');
  ws.getCell(`B${rowIdx}`).alignment = { wrapText: true };
  for (let c = 1; c <= 6; c++) ws.getRow(rowIdx).getCell(c).border = thinBorder;
  ws.getRow(rowIdx).height = 34;
  rowIdx++;

  // Signatures row + real PNG image embedding!
  let codeRow;
  if (tpl.layoutType === 'single_stage') {
    const sigRow = rowIdx;
    ws.getRow(sigRow).height = 56;
    const wi05Pairs = [
      { labelCol: 1, sigCol: 2, label: '課\n(副)\n長', key: 'manager' },
      { labelCol: 3, sigCol: 4, label: '組\n\n長', key: 'leader' },
      { labelCol: 5, sigCol: 6, label: '檢\n查\n員', key: 'inspector' }
    ];
    wi05Pairs.forEach(p => {
      const lCell = ws.getRow(sigRow).getCell(p.labelCol);
      lCell.value = p.label;
      lCell.font = { name: '標楷體', size: 10, bold: true };
      lCell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
      lCell.border = thinBorder;

      const sCell = ws.getRow(sigRow).getCell(p.sigCol);
      sCell.border = thinBorder;
      const sigData = rec.signatures && rec.signatures[p.key];
      if (sigData && sigData.dataUrl && sigData.dataUrl.startsWith('data:image/png;base64,')) {
        const imgId = wb.addImage({ base64: sigData.dataUrl, extension: 'png' });
        ws.addImage(imgId, {
          tl: { col: p.sigCol - 1 + 0.08, row: sigRow - 1 + 0.08 },
          ext: { width: 92, height: 42 }
        });
        sCell.value = sigData.signedAt ? `${sigData.name || ''} ${sigData.signedAt}` : (sigData.name || '');
        sCell.alignment = { vertical: 'bottom', horizontal: 'center' };
        sCell.font = { size: 8, color: { argb: 'FF555555' } };
      }
    });
    codeRow = sigRow + 1;
  } else {
    const sigHeaderRow = rowIdx;
    const sigImgRow = rowIdx + 1;
    ws.getRow(sigImgRow).height = 56;
    const signers = tpl.signers || [];
    signers.forEach((s, idx) => {
      const col = Math.min(idx + 1, 6);
      const hdr = ws.getRow(sigHeaderRow).getCell(col);
      hdr.value = s.label;
      hdr.font = { bold: true };
      hdr.alignment = { horizontal: 'center' };
      hdr.border = thinBorder;

      const sigCell = ws.getRow(sigImgRow).getCell(col);
      sigCell.border = thinBorder;
      const sigData = rec.signatures && rec.signatures[s.key];
      if (sigData && sigData.dataUrl && sigData.dataUrl.startsWith('data:image/png;base64,')) {
        const imgId = wb.addImage({ base64: sigData.dataUrl, extension: 'png' });
        ws.addImage(imgId, {
          tl: { col: col - 1 + 0.08, row: sigImgRow - 1 + 0.08 },
          ext: { width: 92, height: 42 }
        });
        sigCell.value = sigData.signedAt ? `${sigData.name || ''} ${sigData.signedAt}` : (sigData.name || '');
        sigCell.alignment = { vertical: 'bottom', horizontal: 'center' };
        sigCell.font = { size: 8, color: { argb: 'FF555555' } };
      }
    });
    codeRow = sigImgRow + 1;
  }

  // Form code footer
  ws.mergeCells(`A${codeRow}:F${codeRow}`);
  ws.getCell(`A${codeRow}`).value = tpl.formCode;
  ws.getCell(`A${codeRow}`).alignment = { horizontal: 'right' };
  ws.getCell(`A${codeRow}`).font = { name: 'Consolas', size: 10, bold: true };
  }

  // Optional 2nd sheet: Site Photo Evidence (embedded JPEG images)
  const photoList = (tpl.items || []).map(it => {
    const a = rec.answers && rec.answers[it.id];
    return a && a.photo ? { name: it.name, photo: a.photo, photoAt: a.photoAt || '' } : null;
  }).filter(Boolean);
  if (photoList.length > 0) {
    const pws = wb.addWorksheet('現場佐證照片', {
      pageSetup: { paperSize: 9, orientation: 'portrait', fitToPage: true, fitToWidth: 1, fitToHeight: 1 }
    });
    pws.columns = [{ width: 38 }, { width: 22 }, { width: 42 }];
    pws.mergeCells('A1:C1');
    pws.getCell('A1').value = `${tpl.title} — 現場安全確認佐證照片 (${rec.id})`;
    pws.getCell('A1').font = { name: '標楷體', size: 13, bold: true };
    pws.getCell('A1').alignment = { horizontal: 'center', vertical: 'middle' };
    ['檢點項目', '拍攝／紀錄時間', '現場照片'].forEach((h, i) => {
      const cell = pws.getRow(2).getCell(i + 1);
      cell.value = h;
      cell.font = { bold: true };
      cell.alignment = { horizontal: 'center', vertical: 'middle' };
      cell.border = thinBorder;
    });
    photoList.forEach((p, idx) => {
      const r = idx + 3;
      pws.getRow(r).height = 135;
      pws.getCell(`A${r}`).value = p.name;
      pws.getCell(`A${r}`).alignment = { vertical: 'middle', wrapText: true };
      pws.getCell(`B${r}`).value = p.photoAt || '';
      pws.getCell(`B${r}`).alignment = { horizontal: 'center', vertical: 'middle' };
      for (let c = 1; c <= 3; c++) pws.getRow(r).getCell(c).border = thinBorder;
      if (p.photo.startsWith('data:image/')) {
        const ext = p.photo.startsWith('data:image/png') ? 'png' : 'jpeg';
        const imgId = wb.addImage({ base64: p.photo, extension: ext });
        pws.addImage(imgId, {
          tl: { col: 2.08, row: r - 1 + 0.06 },
          ext: { width: 230, height: 165 }
        });
      }
    });
  }

  const buffer = await wb.xlsx.writeBuffer();
  const blob = new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  return { mode: 'xlsx', fileName };
};
