# 象棋麻將爭霸 🀄

32 張象棋牌（紅：帥仕相俥傌炮兵×5；黑：將士象車馬包卒×5）的麻將式對戰：
每人 4 張，輪流摸牌或吃上家棄牌湊 5 張成牌胡牌，共 10 局。

## 玩法與計分
- 車馬包／俥傌炮＋對子＝3 分；將士象／帥仕相＋對子＝4 分；三兵／三卒＋對子＝3 分
- 兵兵卒卒卒（或反之）＝4 分；帥＋將為特殊對子，成牌至少 6 分；五兵／五卒＝10 分
- 全紅／全黑 +1 分；自摸 ×2，放槍者扣分；牌庫摸完流局

## 模式
- **單機挑戰**：你＋3 AI（簡單／普通／高手、速度可調、聽牌與建議打牌提示、戰績存 localStorage）
- **音樂音效**：首頁「Eastminster」、對局「Guzheng City」（Kevin MacLeod，CC BY 4.0 古風 BGM，畫面切換淡入淡出）＋ CC0 木牌摸打吃牌聲；首次點擊才播放、🔊 可靜音，出處見 `CREDITS.md` 與遊戲內牌型計分頁
- **牌組不閃爍**：手牌／棄牌區增量更新 DOM（重用既有牌、只有新牌播一次進場動畫），無任何循環脈動／浮動動畫，支援 `prefers-reduced-motion`
- **真人連線**：2～4 人房間大廳（點房加入或一鍵開房），Cloudflare Durable Objects + WebSocket 權威伺服器，只傳自己的手牌，15 秒回合倒數逾時自動打牌，斷線同暱稱／token 重連接回座位
- **房間治理**：全服上限 **5 間**（滿房回 409 並提示加入現有房間）、同一玩家重複開房回傳既有房間、空房立即／90 秒回收、等待 10 分鐘未開局自動關閉、15 分鐘無心跳殭屍房清理、列表去重並即時顯示人數與房主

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
- `public/index.html` — 遊戲本體（單檔，全介面統一楷書字體：霞鶩文楷 TC（LXGW WenKai TC，SIL OFL 1.1，子集化 woff2 內嵌約 83KB，牌面字車馬包將士象帥仕相兵卒俥傌炮全有、不拼字）；牌面與和風紋樣（青海波、麻葉紋、櫻花、雲紋）為 inline SVG 向量圖檔、無外部圖片；單機模式任何靜態主機可玩）
- `worker/index.js` — Cloudflare Worker + Lobby/Room Durable Objects（真人連線）
- `test/rules.test.mjs` — 胡牌計分測試；`test/lobby.test.mjs` — 房間上限／重用／清理測試
- `CREDITS.md` — 音樂、音效、字型授權出處
- 舊版 Express + Socket.io（`server.js`）已退役，保留為說明 stub；舊 PNG 牌圖不再使用
