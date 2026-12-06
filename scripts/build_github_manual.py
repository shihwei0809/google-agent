import os
import io
from PIL import Image
from docx import Document
from docx.shared import Inches, Pt
from docx.enum.text import WD_ALIGN_PARAGRAPH

doc = Document()

title = doc.add_heading('GitHub 從零到一完整操作手冊', 0)
title.alignment = WD_ALIGN_PARAGRAPH.CENTER

p_sub = doc.add_paragraph('涵蓋：基本觀念、網頁操作、本機同步指令、GitHub Pages 免費架站、Actions 自動化與 Secrets 管理')
p_sub.alignment = WD_ALIGN_PARAGRAPH.CENTER

def add_img(path, caption):
    if os.path.exists(path):
        buf = io.BytesIO()
        Image.open(path).convert('RGB').save(buf, format='PNG')
        buf.seek(0)
        doc.add_picture(buf, width=Inches(5.8))
        cap = doc.add_paragraph(caption)
        cap.alignment = WD_ALIGN_PARAGRAPH.CENTER
        cap.runs[0].italic = True
        cap.runs[0].font.size = Pt(9)

# 一、核心觀念
doc.add_heading('一、GitHub 核心觀念（3 分鐘看懂）', level=1)
doc.add_paragraph('• Repository（倉庫 / Repo）：就是一個專案資料夾，例如 shihwei0809/google-agent。可設為 Public（公開）或 Private（私人）。')
doc.add_paragraph('• Branch（分支）：預設主線叫 main。多人協作時可開新分支測試，沒問題再合併回 main。')
doc.add_paragraph('• Commit（提交存檔）：每次修改後的「存檔點」，會記錄誰在什麼時間改了哪些行，隨時可還原。')
doc.add_paragraph('• Push（推送上傳） / Pull（拉取下載）：把本機電腦的修改推上 GitHub 叫 Push；把 GitHub 最新的內容抓回本機叫 Pull。')

# 二、空間與額度
doc.add_heading('二、GitHub 免費版空間與額度速查', level=1)
table = doc.add_table(rows=5, cols=3)
table.style = 'Table Grid'
for i, h in enumerate(['項目', '免費版額度', '說明與建議']):
    table.rows[0].cells[i].text = h
for r_idx, r_data in enumerate([
    ['單一檔案上限', '100 MB', '超過會被拒絕推送'],
    ['單一倉庫 (Repo) 建議', '1 GB 以內（硬上限約 5 GB）', '程式碼與文字檔幾乎用不完'],
    ['Actions 備份暫存 (Artifacts)', '500 MB（共計）', '建議直接同步到 Google Drive，不佔此空間'],
    ['Actions 免費執行時間', '2,000 分鐘 / 月（Private）', 'Public 無限制；每週備份僅耗約 2 分鐘'],
], start=1):
    for c_idx, val in enumerate(r_data):
        table.rows[r_idx].cells[c_idx].text = val

# 三、倉庫首頁與網頁操作
doc.add_heading('三、網頁版基本操作（建立倉庫、新增/修改檔案）', level=1)
doc.add_paragraph('1. 建立新倉庫：登入 GitHub → 右上角「+」→「New repository」→ 輸入名稱 → 選 Public 或 Private → 按 Create repository。')
doc.add_paragraph('2. 倉庫常用直達網址（以 google-agent 為例）：')
doc.add_paragraph('   • 倉庫首頁：https://github.com/shihwei0809/google-agent')
doc.add_paragraph('   • 新增檔案：https://github.com/shihwei0809/google-agent/new/main')
doc.add_paragraph('   • Actions 自動化：https://github.com/shihwei0809/google-agent/actions')
doc.add_paragraph('   • Secrets 密碼庫：https://github.com/shihwei0809/google-agent/settings/secrets/actions')

add_img(
    r'C:/Users/C606/.gemini/antigravity/brain/c76d0220-81c6-4fa6-b4aa-f706f73dd877/.user_uploaded/media_1796530957497_94807bb7.jpg',
    '圖 1：GitHub 倉庫首頁（上方分頁可切換 Code / Actions / Settings）'
)

doc.add_paragraph('3. 新增或修改檔案：點進新增網址或檔案右上角的「鉛筆圖示」，編輯完後點擊右上角綠色「Commit changes...」。')
add_img(
    r'C:/Users/C606/.gemini/antigravity/brain/c76d0220-81c6-4fa6-b4aa-f706f73dd877/.user_uploaded/media_1796531161551_c33ae137.jpg',
    '圖 2：網頁版編輯檔案畫面'
)
doc.add_paragraph('4. 在跳出的確認視窗中，保持「Commit directly to the main branch」，再按一次綠色「Commit changes」即存檔完成。')
add_img(
    r'C:/Users/C606/.gemini/antigravity/brain/c76d0220-81c6-4fa6-b4aa-f706f73dd877/.user_uploaded/media_1796531220871_221dbd70.jpg',
    '圖 3：確認提交至 main 主分支'
)

# 四、用 GitHub 免費架設網站 (GitHub Pages)
doc.add_heading('四、如何用 GitHub 免費架設網站（GitHub Pages）', level=1)
doc.add_paragraph('只要您的專案是純前端網頁（HTML / CSS / JS），就可以免費變成公開網址（例如 https://shihwei0809.github.io/倉庫名/）：')
doc.add_paragraph('1. 確保倉庫根目錄有一個名為 index.html 的首頁檔案。')
doc.add_paragraph('2. 進入倉庫的「Settings」分頁 → 左側選單點「Pages」。')
doc.add_paragraph('3. 在「Build and deployment」→ Source 選「Deploy from a branch」。')
doc.add_paragraph('4. Branch 選擇「main」，資料夾選「/ (root)」，按下「Save」。')
doc.add_paragraph('5. 等待約 1~2 分鐘，頁面最上方就會顯示您的網站網址（每次只要 Commit 新程式碼，網站就會自動更新）。')

# 五、本機電腦與 GitHub 同步常用指令
doc.add_heading('五、本機電腦與 GitHub 同步常用指令（PowerShell / 終端機）', level=1)
doc.add_paragraph('• 第一次把雲端倉庫下載到新電腦：')
doc.add_paragraph('  git clone https://github.com/shihwei0809/google-agent.git')
doc.add_paragraph('• 把雲端最新進度抓回本機（開工前必做）：')
doc.add_paragraph('  git pull origin main')
doc.add_paragraph('• 把本機修改推上雲端（收工前必做）：')
doc.add_paragraph('  git add .')
doc.add_paragraph('  git commit -m "這裡寫這次修改了什麼"')
doc.add_paragraph('  git push origin main')

# 六、Secrets 與 Actions 自動化
doc.add_heading('六、Secrets 密碼庫與 Actions 自動化排程', level=1)
doc.add_paragraph('1. Secrets（密碼庫）：存放於 Settings → Secrets and variables → Actions。用來安全存放 API Token、R2 金鑰、Google Drive 授權等敏感資料，不會暴露在程式碼中。')
doc.add_paragraph('2. Actions（自動化機器人）：透過 .github/workflows/*.yml 設定排程或觸發條件（例如每週日 12:00 自動備份 Cloudflare D1 與 R2 至 Google Drive）。')
doc.add_paragraph('3. 手動觸發與查看結果：進入 Actions 分頁 → 點左側任務名稱 → 右側點「Run workflow」即可立即執行；綠色勾勾 ✅ 代表成功，紅色叉叉 ❌ 代表失敗。')

out_path = r'C:\GOOGLE ANGET\說明書\第三類_AI代理與指南企劃\GitHub_完整操作與自動化備份手冊.docx'
doc.save(out_path)
print('UPDATED:', out_path)
