# 🎬 《雨停後的信》30 秒 MV — Google Flow `Storyboard Studio + @引用` 實戰指令包

> 本實驗專案用來與昨天 `story_30s_demo`（Agent 雙鎖首尾幀版）做 **A/B 對比**，完全不改動原專案。
> **核心策略**：用 `Storyboard Studio` 一鍵生成定妝照與 6 鏡分鏡圖 → 用 `Characters` + `@引用` 鎖死主角與道具 → 用 **Omni 1.2 Flash 360p (5s, x1)** 省點出片（下載時免費升頻 720p）→ 交回本機 `.bat` 合成 `chorus_30s.mp3` 與字幕，並自動產出左右 A/B 對比片。

---

## Step 1｜開啟 Storyboard Studio 並選風格

1. 開啟 https://flow.google.com/ → 新建專案（New Project）。
2. 左側欄點 **Tools → Templates → Storyboard Studio**。
3. 風格選擇：**Photorealistic / Realistic**（寫實電影風格），點 **Get Started**。

---

## Step 2｜貼上故事大綱（建議貼英文版，Flow 拆鏡最準）

> 若想讓主角臉型與昨天完全一致，可在 `Assets` 生成後，把 `RuoQing` 的圖手動替換／上傳為本機固定演員定妝照：
> `c:\GOOGLE ANGET\blender_3d_demo\actor_library\refs\f25_ref.jpg`

### 英文版故事大綱（推薦直接複製貼上）
```text
Title: Letter After the Rain (30-Second Music Video)
Style: 35mm warm cinematic Taiwanese urban romance, cozy amber cafe interior contrasting with rainy blue dusk turning into golden-hour sunset, anamorphic bokeh, photorealistic, NO dialogue (pure visual acting for a music video).

Main Character:
- RuoQing: A 25-year-old Taiwanese woman, tall slender build, long straight silky dark-brown hair past her shoulders, delicate refined facial features with a tiny subtle beauty mark beneath her right eye, wearing a classic beige trench coat over a cream knit top.

Key Props:
- KraftEnvelope: A sealed warm brown kraft-paper envelope resting on the wooden table.
- LetterCard: A cream handwritten letter card pulled from the envelope.
- CoffeeCup: A warm white ceramic coffee cup on a saucer.

Locations:
- RainyCafeEntrance: A cozy Taiwanese wooden-glass cafe entrance seen from a rainy blue twilight street.
- WindowTable: A warm amber-lit corner wooden table beside rain-speckled floor-to-ceiling glass.
- GoldenSunsetStreet: A glistening rain-washed Taiwanese city sidewalk bathed in golden-hour sunset light.

6-Beat Story Arc (exactly 6 shots, 5 seconds each):
1. RuoQing pushes open the wooden glass door of RainyCafeEntrance from the rainy blue twilight street, steps inside, and looks toward WindowTable on the right.
2. RuoQing walks calmly across the warm amber cafe to WindowTable and gently leans forward to touch KraftEnvelope resting beside CoffeeCup.
3. RuoQing sits into the wooden chair by the rain-speckled glass, opens KraftEnvelope with both hands, and draws out LetterCard to read softly.
4. Finishing LetterCard, RuoQing places one hand gently on her chest with a warm relieved smile and turns toward the window as the rain stops and golden sunset rays flood her face.
5. RuoQing tucks LetterCard into her beige trench coat pocket, rises from WindowTable, and walks to the cafe door, pushing the brass handle open into the golden sunlight.
6. RuoQing steps out onto GoldenSunsetStreet, walking forward peacefully along the glistening sidewalk as the camera gently pulls back into a serene wide closing shot.
```

### 中文對照版（參考用）
```text
片名：雨停後的信（30 秒 MV）
風格：35mm 溫暖電影感台灣都會浪漫寫實風格，微雨藍調黃昏轉為雨停金色夕陽，純視覺演出無對白。
主角 RuoQing：25 歲台灣女性，長直深棕黑髮過肩，右眼下有一顆精緻小痣，身穿米色經典風衣與米白針織上衣。
關鍵道具：KraftEnvelope（牛皮紙信封）、LetterCard（奶油色手寫卡片）、CoffeeCup（白色陶瓷咖啡杯）。
場景：RainyCafeEntrance（微雨咖啡廳木門入口）、WindowTable（雨點窗邊琥珀暖光木桌）、GoldenSunsetStreet（雨後金色夕陽台灣街道）。
6 鏡劇情（每鏡 5 秒）：
1. RuoQing 從微雨藍調黃昏推開木門走進咖啡廳，轉身望向右側靠窗木桌。
2. RuoQing 走近靠窗木桌，微傾身伸手輕觸咖啡杯旁的牛皮紙信封。
3. RuoQing 在窗邊木椅坐下，雙手拆開牛皮紙信封並抽出手寫卡片低頭閱讀。
4. 讀完信後 RuoQing 將手輕按胸口露出釋懷微笑，轉頭望向窗外，雨勢停歇、金色夕陽灑落臉龐。
5. RuoQing 將卡片收進風衣口袋、起身走向門口，微笑推開金色夕陽灑入的木門。
6. RuoQing 步出咖啡廳踏上雨後反光的台灣街道，迎著金色夕陽前行，鏡頭緩緩拉遠收尾。
```

---

## Step 3｜Autofill 出圖＋檢查＋⚠️ 務必 Save Story

1. 點進 **Assets** → 點 **Autofill**（一鍵生成主角 `RuoQing`、道具 `KraftEnvelope` / `LetterCard` / `CoffeeCup` 與 3 個場景定妝照）。
   - **檢查重點**：若 `RuoQing` 不像台灣女生，立即改提示詞重刷或上傳 `actor_library\refs\f25_ref.jpg` 替換。
2. 點進 **Storyboard** → 點 **Autofill Scene**，讓 Flow 依 6-Beat 產出分鏡圖（如超過或不足 6 鏡，手動調整或挑最貼合的 6 格）。
3. **⚠️ 關鍵防坑（一定要做！）**：
   - 確認分鏡後，立刻點 **`Save Story`**，將 JSON 存到本機：
     `c:\GOOGLE ANGET\blender_3d_demo\story_30s_storyboard_studio\flow_story.json`
   - （Storyboard Studio 不會自動存雲端！存下來除了防遺失，之後也能讓我們反推 JSON Schema 做出一鍵匯出器。）
   - 若想同時保留分鏡圖片供 Fallback，也可順手把 6 張分鏡圖存進 `storyboard_frames\s01.png` .. `s06.png`。

---

## Step 4｜綁定 `Characters` 並用 `@引用` 逐鏡生片（Omni 1.2 Flash 360p 省點）

1. 左側欄點 **Characters → New Character → Add from Project**：
   - 選取 `RuoQing` 的定妝圖，命名為 **`RuoQing`**（聲音隨便選即可，成片會直接替換為 `chorus_30s.mp3`）。
2. 逐一生成 6 支影片（引擎選 **Omni 1.2 Flash**、解析度 **360p**、秒數 **5 秒**、數量 **x1**；下載時點 Flow **免費升頻 720p**）：
   - **操作法**：在提示詞列加入該鏡的分鏡圖，貼上對應 Prompt，並用 **`@`** 選單把 `@RuoQing`、`@KraftEnvelope`、`@LetterCard`、`@CoffeeCup` 替換成專案內的角色／道具資產！

| 鏡號 | 貼入生片 Prompt（記得把 `@...` 換成 Flow 資產選單標籤） | 存檔路徑 |
|---|---|---|
| **s01** | `Smooth 35mm Steadicam tracking shot: @RuoQing pushes open the warm wooden glass cafe door from the rainy blue twilight street and steps inside, camera gliding smoothly inward as she turns her gaze toward the corner window table on the right. No dialogue, pure visual acting, photorealistic 24fps 35mm film look, no text.` | `flow_clips/s01_flow.mp4` |
| **s02** | `Smooth 35mm continuous follow shot: @RuoQing walks calmly across the warm amber-lit wooden cafe toward the corner window table and gently leans forward, reaching her right hand out to touch @KraftEnvelope resting beside @CoffeeCup. No dialogue, pure visual acting, photorealistic 24fps 35mm film look, no text.` | `flow_clips/s02_flow.mp4` |
| **s03** | `Smooth 35mm dolly-in shot: @RuoQing sits gracefully into the wooden chair at the corner window table beside the rain-speckled glass, opens @KraftEnvelope with both hands, and draws out @LetterCard while lowering her eyes softly to read it. No dialogue, pure visual acting, photorealistic 24fps 35mm film look, no text.` | `flow_clips/s03_flow.mp4` |
| **s04** | `Intimate 35mm cinematic close-up: finishing @LetterCard, @RuoQing brings one hand gently to her chest with a warm relieved smile and slowly turns her head toward the right glass window just as the outside rain stops and radiant golden-hour sunset rays flood across the glass and her face. No dialogue, pure visual acting, photorealistic 24fps 35mm film look, no text.` | `flow_clips/s04_flow.mp4` |
| **s05** | `Smooth 35mm tracking shot: @RuoQing tucks @LetterCard into her beige trench coat pocket, rises from the window table, walks toward the wooden cafe entrance with a radiant hopeful smile, and pushes the brass door handle open as warm golden sunset sunlight pours into the interior. No dialogue, pure visual acting, photorealistic 24fps 35mm film look, no text.` | `flow_clips/s05_flow.mp4` |
| **s06** | `Smooth 35mm cinematic pull-back shot: @RuoQing steps out of the wooden cafe doorway onto the glistening rain-washed Taiwanese city sidewalk bathed in warm golden-hour sunset glow, walking forward peacefully as the camera follows and gently pulls back into a serene wide closing shot. No dialogue, pure visual acting, photorealistic 24fps 35mm film look, no text.` | `flow_clips/s06_flow.mp4` |

---

## Step 5｜一鍵合成 1080p MV ＋ 產出 A/B 對比影片

6 支影片存進 `flow_clips\s01_flow.mp4` .. `s06_flow.mp4` 後，雙擊執行：
- `一鍵組裝_StoryboardStudio版MV.bat`

腳本會自動完成：
1. 合成 `雨停後的信_30秒_Storyboard_Studio_版_MV_1080p.mp4`（自動對拍、壓印同步歌詞字幕）。
2. 若昨天 `story_30s_demo` 的成片存在，自動產出左右並排對比影片：
   `AB對比_Agent雙鎖_vs_StoryboardStudio.mp4`（左：昨天 Agent 雙鎖版｜右：今天 Storyboard Studio + `@引用` 版）。
