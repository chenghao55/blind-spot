# M10.3 Gemini 免費方案實測

日期：2026-12-19。狀態：**有限實測完成；6 次授權額度已用完，不再呼叫**。
使用 gemini-3.5-flash-lite；這不是穩定性、勝率或完整線上遊戲驗收。
原始去秘密紀錄：[measurements/m10-3.json](measurements/m10-3.json)。

## 金鑰與免費配額查核

透過已登入的 [AI Studio API Keys](https://aistudio.google.com/api-keys) 與
[Rate Limit](https://aistudio.google.com/rate-limit) 頁面，確認 Default Gemini Project
為 Free tier。使用者自行建立 blind spot 金鑰並存入原專案的 .env.local；
以可見金鑰末碼與本機值核對相符。未顯示或提交完整金鑰、未建立／調整 billing。
配額畫面顯示此模型上限 15 RPM、250K input TPM、500 RPD。28 Days 數據是
峰值，不是今日剩餘額度，且頁面註明資料可能延遲 15 分鐘。

.env.local 已由 Git 忽略；預設仍為 Mock、live/free-tier 旗標仍為 false。
實測工具只在單次測試程序中明確啟用伺服器 Gemini adapter，不修改持久啟用設定。
六次包括拒絕、解析失敗及逾時，沒有自動重試；人工檢查與離線修正後的新呼叫也
計入同一累計。工具先持久寫入 reservation 再送出，跨程序鎖、60 秒間隔、六次
上限、失敗／未完成 reservation 停止；人工 reviewed-fix 不能重設額度或越過六次。

## 實際結果

| 次數 | 情境 | 結果 | 端到端時間 | 套用／拒絕訂單 | 可用 Token 數 |
|---|---|---|---|---|---|
| 1 | 新樓層 | CONFIG | 0.848s | 0／0 | 未取得 |
| 2 | 新樓層；簡化 schema 後 | HTTP 200，但 MALFORMED_RESPONSE | 3.021s | 0／0 | 未保留 |
| 3 | 新樓層；簽章相容修正後 | TIMEOUT | 8.341s | 0／0 | 未取得 |
| 4 | 新樓層；明確 MINIMAL／不回傳思考文字 | 成功，HTTP 200 | 8.346s | 7／0 | input 1895、total 2306 |
| 5 | 受控合法目擊 | 成功，HTTP 200 | 3.414s | 7／0 | input 2128、total 2601 |
| 6 | 全域失去視線、保留歷史 LKP | TIMEOUT | 8.337s | 0／0 | 未取得 |

時間包含 context／傳輸／驗證與派送，不等於單獨模型推論時間；outbound 8 秒與
外層 10 秒預設未放寬。因此成功案例的端到端時間可略高於 outbound deadline。
兩次成功共 14 筆訂單通過 shipped live geometry/identity validator 並套用到 NPC
TaskController；六次都確認等待中模擬時間前進。測試使用實際遊戲 VM、生成房間
與原有 HTTP pipeline，目擊／失去視線是明確受控的授權觀察 fixture，不是假稱
真人遊玩或自然 sensor 效果；未讀隱藏玩家位置來製作模型輸入。

僅兩次成功保留了 input 合計 4023／total 合計 4907；output 欄位未具備完整的
候選與思考計數，所以保持未知。這不是六次的總用量。逾時後遠端可能仍完成；
未查詢帳務金額，costUsd 保持 null，不能把缺少資料當成零。確認的事實是所用
專案顯示 Free tier，且本次沒有啟用付費。

## 相容修正、證據與限制

- 首次 CONFIG 的原始 HTTP status／body 未保留；adapter 的遠端 CONFIG 對應
  400／404，不能斷言唯一原因。依官方 schema 複雜度建議移除生成 grammar 中
  的 maxItems:128，prompt 與 parseDecision 的 128 筆硬上限仍在，隨後取得 HTTP 200。
- 首次 HTTP200 解析拒絕的 part 形狀與用量未保留，無法事後判定精確原因。
  成功第 4 次確實含 thoughtSignature；adapter 現在接受並丟棄合法文字 part 的
  opaque signature／thought:false，仍拒絕 thought:true、工具或未知 part。
  不保留／重送簽章或思考文字，也不依賴供應商對話記憶。
- 明確指定 thinkingLevel:MINIMAL 與 includeThoughts:false；MINIMAL 本來就是
  此模型的官方預設，不能宣稱完全關閉思考或保證較低延遲。
- 成功紀錄保留 context/hash、簡短 intent、每筆套用結果／task ID 與可信用量，
  沒有保留完整正規化訂單本體。工具已補上未來 appliedOrders 保存與離線驗證；
  本次歷史資料不補造，也不為補資料超過六次呼叫。
- 最終設定的三次試驗為兩次成功、一次逾時；樣本太小，無法估計連續遊玩可靠度。
  Estimated sound／task result／new floor 額外情境只有離線 fixture 驗證，未實際送出。
  M12.4 尚未比較，且沒有剩餘實際呼叫授權。

官方核對來源：[REST 與 thinkingConfig](https://aistudio.google.com/api-reference/generate-content/generate-content)、
[Part metadata](https://aistudio.google.com/api-reference/generate-content)、
[JSON schema 複雜度](https://aistudio.google.com/docs/structured-output)、
[模型思考設定](https://aistudio.google.com/docs/thinking)、
[現行 API key 類型](https://aistudio.google.com/docs/api-key)。

## 離線驗證與接續

PowerShell: `node.exe --test tests/gemini-live-smoke.test.cjs tests/gemini-provider.test.cjs tests/order-validator.test.cjs tests/server-provider.test.cjs tests/commander-server.test.cjs tests/http-provider.test.cjs`

Git Bash: `node.exe --test tests/gemini-live-smoke.test.cjs tests/gemini-provider.test.cjs tests/order-validator.test.cjs tests/server-provider.test.cjs tests/commander-server.test.cjs tests/http-provider.test.cjs`

49 passed／0 failed，7885ms。全部 upstream 為假回應，不使用本機真實金鑰。
本輪未重跑完整 220-case M10.2 regression；該證據仍是先前 checkpoint。
下一步若要 M12.4 或擴大延遲／完整 session 比較，須另行給定新實測授權與上限；
不得刪除／重設 ledger 來重用本次六次額度。保持 Mock/off 可用，不自動啟用線上遊玩。
