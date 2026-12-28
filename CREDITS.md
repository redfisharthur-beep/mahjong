# 素材授權出處 CREDITS

查證日期：2026-12-28。incompetech 直連音檔帶 `Content-Disposition: attachment`
標頭，瀏覽器 `<audio>` 元素無法直接播放，故不熱連原站：空間版自架下載音檔
（Eastminster 節錄前 3:03 淡出、96kbps；Guzheng City 全曲 112kbps；CC BY 允許改作，
已標示），Cloudflare 版由 Worker `/audio/` 路徑代理串流同一授權來源並改為
`audio/mpeg` inline。
遊戲內「牌型計分」頁與首頁亦有出處標示；首次點擊畫面後才播放，可靜音。

## 背景音樂（CC BY 4.0，需標示作者）

| 用途 | 曲名 | 作者 | 授權 | 來源頁 | 直連音檔 |
|---|---|---|---|---|---|
| 首頁／大廳 BGM | Eastminster（6:45，koto 撥弦＋雨聲氛圍） | Kevin MacLeod (incompetech.com) | Creative Commons Attribution 4.0 | https://incompetech.com/music/royalty-free/index.html?isrc=USUAN1100719 | https://incompetech.com/music/royalty-free/mp3-royaltyfree/Eastminster.mp3 |
| 對局 BGM | Guzheng City（1:54，古箏＋打擊） | Kevin MacLeod (incompetech.com) | Creative Commons Attribution 4.0 | https://incompetech.com/music/royalty-free/index.html?isrc=USUAN2100001 | https://incompetech.com/music/royalty-free/mp3-royaltyfree/Guzheng%20City.mp3 |

授權條文：https://creativecommons.org/licenses/by/4.0/
標示文字：`"Eastminster" / "Guzheng City" Kevin MacLeod (incompetech.com), Licensed under Creative Commons: By Attribution 4.0 License`

備援 BGM（主來源載入失敗時）：「Jaoan」by Tozan，OpenGameArt，CC0，
https://opengameart.org/content/jaoan ，直連 https://opengameart.org/sites/default/files/Jaoan.ogg

## 摸牌／打牌／吃牌音效（CC0）

| 用途 | 名稱 | 作者 | 授權 | 來源頁 | 直連音檔 |
|---|---|---|---|---|---|
| 摸、打、吃牌木牌聲（以播放速率區分高低） | Wood_Block_Percussion_Ui_Click_1_Processed_3 | SignatureSoundsOrg | CC0 1.0（公眾領域） | https://freesound.org/people/SignatureSoundsOrg/sounds/882369/ | https://cdn.freesound.org/previews/882/882369_19205925-lq.mp3 |

胡牌／流局／胡牌決策提示為程式合成的五聲音階撥弦音（無外部素材）；
木牌聲載入失敗時亦自動退回合成撥弦音，不影響遊玩。

## 字型

霞鶩文楷 TC（LXGW WenKai TC）子集化 woff2，SIL Open Font License 1.1。
空間版以 `assets/` 檔案載入，repo 版內嵌 base64（repo 只能推送文字檔）。
