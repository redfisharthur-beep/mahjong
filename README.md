# 象棋麻將爭霸 🀄

32 張象棋牌（紅：帥仕相俥傌炮兵×5；黑：將士象車馬包卒×5）的麻將式對戰：
每人 4 張，輪流摸牌或吃上家棄牌湊 5 張成牌胡牌，共 10 局。

## 玩法與計分
- 車馬包／俥傌炮＋對子＝3 分；將士象／帥仕相＋對子＝4 分；三兵／三卒＋對子＝3 分
- 兵兵卒卒卒（或反之）＝4 分；帥＋將為特殊對子，成牌至少 6 分；五兵／五卒＝10 分
- 全紅／全黑 +1 分；自摸 ×2，放槍者扣分；牌庫摸完流局

## 模式
- **單機挑戰**：你＋3 AI（簡單／普通／高手、速度可調、聽牌與建議打牌提示、合成音效、戰績存 localStorage）
- **真人連線**：2～4 人房間大廳（點房加入或一鍵開房），Cloudflare Durable Objects + WebSocket 權威伺服器，只傳自己的手牌，15 秒回合倒數逾時自動打牌，斷線同暱稱重連接回座位

## Cloudflare 部署（連 GitHub 自動部署）
1. Cloudflare Dashboard → Workers & Pages → Create → Connect to Git，選 `redfisharthur-beep/mahjong` repo
2. 設定：
   - Build command：`npm run build:cf`（或 `bun run build:cf`）
   - Deploy command：`npx wrangler deploy`
   - Root directory：`/`
3. `wrangler.toml` 已設定：靜態資產 `public/`、Worker `worker/index.js`、Durable Objects（Lobby／Room，SQLite migration v1）
4. 之後每次 push 到 main，Cloudflare 自動重新部署

本機開發：`npm run dev`（wrangler dev）；測試規則：`npm test`

## 結構
- `public/index.html` — 遊戲本體（單檔，全介面統一隸書書法字體：教育部隸書字形檔 TW-MOE-Li v3.00（中華民國教育部，CC BY-ND 3.0 臺灣版，完整未改作、未子集化，經 CDN 鏡像載入；亦可自行上傳官方 MoeLI.ttf 至 `public/assets/` 自架），缺字（俥、傌以隸書部件拼字，罕字）以 Noto Serif TC 補字；牌面與和風紋樣（青海波、麻葉紋、櫻花、雲紋）為 inline SVG 向量圖檔、無外部圖片；單機模式任何靜態主機可玩）
- `worker/index.js` — Cloudflare Worker + Lobby/Room Durable Objects（真人連線）
- `test/rules.test.mjs` — 胡牌計分測試
- 舊版 Express + Socket.io（`server.js`）已退役，保留為說明 stub；舊 PNG 牌圖不再使用
