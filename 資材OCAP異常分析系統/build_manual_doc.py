"""一鍵產生《資材 OCAP 異常通報與常態化分析系統_操作手冊.docx》"""
from pathlib import Path
from docx import Document
from docx.shared import Pt

OUT_PATH = Path(__file__).resolve().parent / "資材OCAP異常分析系統_操作手冊.docx"


def main():
    doc = Document()
    style = doc.styles["Normal"]
    style.font.name = "Microsoft JhengHei"
    style.font.size = Pt(11)

    doc.add_heading("資材 OCAP 異常通報與常態化分析系統 操作手冊", level=0)
    doc.add_paragraph("版本：v1.2.0 ｜ 製作人：shihwei0809")
    doc.add_paragraph("雲端正式網址：https://material-ocap-pwa.pages.dev")
    doc.add_paragraph("共用 D1 資料庫：hs-material-report-db（資料表前綴：ocap_）")

    doc.add_heading("1. 系統定位與防呆設計理念", level=1)
    for line in [
        "納入 L0 虛驚／SOP 偏離與 L1～L3 洩漏四級分類，在零歷史資料起步階段即能穩定累積預警樣本。",
        "禁止只勾選「人員未照 SOP／再教育」結案：強制拆解 6 大現場系統性真因，並標記永久對策防呆等級（L1 軟對策～L4 物理防呆）。",
        "預設區域：IPA 卸料區、回收液區、倉庫、68區入料、F02CCB；預設物料：IPA、HF (桶裝氫氟酸)、回收液、包材/容器、其他（皆支援原地新增、改名、刪除）。",
        "桶裝 HF（氫氟酸）專屬預防性 OCAP：內建 6 大桶裝 HF 觸發情境矩陣（PPE/雙人停工、堆高機破桶/Overpack 套桶、開蓋正壓噴濺、防溢棧板鼓脹、空桶殘液以空換滿、人員暴露急救）與導入前 5 項 L3/L4 防呆檢核表。",
        "品保 OCAP 流程圖（v1.2.0）：內建通用 OCAP（QP-MAT-OCAP-01）與桶裝 HF 專屬（QP-MAT-OCAP-02）雙套互動流程圖，點擊節點即顯示權責/時限 SLA/留存紀錄，並支援 2x 白底 PNG 下載與 A4 橫式品保簽核列印。",
    ]:
        doc.add_paragraph(line, style="List Bullet")

    doc.add_heading("2. 三軌啟動與安裝方式", level=1)
    doc.add_paragraph("• 1_Web_網頁版：直接開啟 1_Web_網頁版/index.html 即可離線體驗。")
    doc.add_paragraph("• 2_PWA_App版：雙擊 啟動PWA本機測試.bat，自動啟用區網自簽 HTTPS（含區網 IP SAN），手機／平板可安裝至桌面並使用拍照與語音輸入。")
    doc.add_paragraph("• 3_Cloudflare_D1版：雙擊 一鍵自動部署上雲端.bat，自動套用 schema.sql 並部署至 Cloudflare Pages。")

    doc.add_heading("3. 標準作業流程（快報 → 追蹤結案 → 常態分析）", level=1)
    doc.add_paragraph("1) 現場快報：選擇嚴重度 (L0~L3)、區域、物料、SOP/WI 編號與現象分類，可語音描述並拍攝最多 4 張現場照片；斷網時自動暫存離線佇列，連網秒補傳。")
    doc.add_paragraph("2) 追蹤與結案：點選案件「處置 / 結案」，填寫偏離 SOP 真因、5-Why 補充、防呆等級 (L1~L4) 與永久對策後始可結案。")
    doc.add_paragraph("3) 常態化分析儀表板：檢視 6 大 KPI（含 MTTD/MTTR、90 天再發率、L1 軟對策紅燈警示）、海因里希冰山圖、真因柏拉圖、區域×現象熱點矩陣與未結案 Aging 清單，並可一鍵匯出雙分頁 Excel 報表。")

    doc.save(OUT_PATH)
    print(f"已產生操作手冊：{OUT_PATH}")


if __name__ == "__main__":
    main()
