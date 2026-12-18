# M10.1 provider／model 評估與測試額度建議

查核日期：2026-12-18。狀態：**SELECTED — Gemini 免費方案**。
使用者已選定 Google Gemini 免費方案，授權 M10.2 離線實作；原 M10.2 範圍禁止實際 API
呼叫。後續 M10.3 已獲最多六次免費實測授權並用完；付費仍禁止。
目標為 gemini-3.5-flash-lite；結果見 LIVE_TEST_M10_3.md：兩次成功／六次嘗試。

## 已確認選擇與限制（取代下方歷史建議）

採用 Gemini Developer API generateContent REST。模型支援結構化 JSON，免費層
輸入／輸出免費。配額依專案及模型，以 AI Studio 實際顯示為準；無實測延遲、
品質或持續遊玩容量保證。免費層內容可用於改善產品，只傳必要授權遊戲狀態。
[模型與價格](https://aistudio.google.com/docs/models/gemini-3.5-flash-lite)、
[配額](https://aistudio.google.com/docs/rate-limits)、[資料條款](https://aistudio.google.com/docs/terms)。

付費授權為零；原 Luna 的 US$0.10 建議未採用。預設 Mock、真實連線關閉。
未來實測前須另獲授權並確認所屬專案的 Free Tier、帳務及實際配額；REST 沒有
強制免費參數，本機確認旗標不能驗證 Google 帳務，不能保證錯用付費金鑰也免費。
不得改用付費專案或自動付費 fallback。M10.2 當時未讀金鑰／帳號；後續 M10.3 僅執行已授權查核與六次實測，皆未啟用 billing。

M10.2 離線保護上限：每個 provider instance（CLI 每 process）最多六次嘗試、
單一 in-flight、至少 60 秒間隔、完整請求 64KiB、輸出 4096 tokens、8 秒 deadline。
這不是六次實測授權，也不保證符合個別帳號配額；重啟會重設本機計數，未來
M10.3/M12.4 仍須共同手動累計授權額度。64KiB 是 bytes，取代舊 Luna 16K tokens
提案，不能宣稱為等值 token 上限。免費專案配額用盡時停止，不轉付費。

## 歷史建議與理由（未採用）

首選建議為 **OpenAI 直接 API / `gpt-6-luna` / Responses API**。本案只需要
當前樓層的結構化文字決策，沒有圖片、語音、工具執行或長時間代理工作需求。
官方模型頁確認支援 Structured Outputs，且可設 `reasoning.effort: none`。
選它是低成本、可限制輸出與減少推理延遲的工程起點；不是已驗證的遊戲能力排名。
[模型能力](https://developers.openai.com/api/docs/models/gpt-6-luna)、
[推理與成本控制](https://developers.openai.com/api/docs/guides/reasoning)。

同價的 **Anthropic / `claude-haiku-5-5`** 是合理備選；若已有該供應商帳號，
可優先考慮。它支援結構化輸出，thinking 預設開啟、可在支援的 effort 範圍關閉。
需要獨立 Messages adapter，不能把 OpenAI 的請求欄位直接搬過去。
[Haiku 規格](https://platform.claude.com/docs/en/models/haiku-5-5/overview)、
[結構化輸出](https://platform.claude.com/docs/en/build-with-claude/structured-outputs)、
[thinking 設定](https://platform.claude.com/docs/en/build-with-claude/thinking)。

Google 的穩定版 **`gemini-3.5-flash-lite`** 可作跨供應商對照；官方列有結構化
輸出支援，但以下付費文字價格高於前兩者，因此不建議為這輪專門多接一家。
它有免費方案，但本評估不把免費配額、帳號可用性或資料使用條件視為已確認。
[模型頁](https://aistudio.google.com/docs/models/gemini-3.5-flash-lite)、
[結構化輸出](https://aistudio.google.com/docs/structured-output)。

`gpt-6.1-terra` 可列為日後同供應商較高價對照候選；沒有本案比較資料支持
自動升級或失敗後自動切換。任何第二模型都須另定測試額度。
[Terra 模型頁](https://developers.openai.com/api/docs/models/gpt-6.1-terra)。

## 價格與算術比較

單位：**USD／每 1,000,000 token**，付費 Standard 文字輸入／輸出；不採 Batch、
Flex、Fast、區域加價、折扣或免費額度。OpenAI 表為短上下文價格；Haiku 表為
輸入不超過 100K token 的價格。本輪建議 16K 輸入上限低於這些級距。
來源：[OpenAI 價格](https://developers.openai.com/api/docs/pricing)、
[Haiku 價格](https://platform.claude.com/docs/en/models/haiku-5-5/overview#pricing)、
[Gemini 價格](https://aistudio.google.com/docs/pricing#gemini-3.5-flash-lite)。

| Provider / model | 輸入 / 輸出單價 | 示例單次：8K in / 1.5K out | 示例 6 次 | 6 次都達 16K in / 4096 out |
|---|---:|---:|---:|---:|
| OpenAI `gpt-6-luna` | $0.10 / $0.50 | $0.00155 | $0.00930 | $0.021888 |
| Anthropic `claude-haiku-5-5` | $0.10 / $0.50 | $0.00155 | $0.00930 | $0.021888 |
| Google `gemini-3.5-flash-lite` | $0.30 / $2.50 | $0.00615 | $0.03690 | $0.090240 |
| OpenAI `gpt-6.1-terra` | $1.00 / $5.00 | $0.01550 | $0.09300 | $0.218880 |

公式：`(inputTokens * inputRate + outputTokens * outputRate) / 1_000_000`。
8K／1.5K 是說明用假設，不是目前遊戲或模型的實測分布。表內末欄也只有在完整
輸入計數已受控時才成立；JSON 字元／UTF-8 byte 與 token 不可當成固定比例。
稅、匯差、最低儲值及帳戶費用未包含，實際帳單需依帳號確認。

對 Luna 額外採每百萬輸入 $0.125 的 30m cache-write 費率做保守預留，不先假設
cache hit 折扣：`6 * (16000 * .125 + 4096 * .50) / 1e6 = $0.024288`。
預留假設只有單一 30m cache-write；不開多重 breakpoint、12h、prewarm 或付費工具。
這是符合條件的單批 token 費預留，不是已花費或供應商帳戶硬性扣款上限。
[快取與級距費率](https://developers.openai.com/api/docs/pricing)。

## 建議的首輪上限（尚未授權）

- 模型：Luna 一個模型；**最多 6 次送出嘗試，總 API token 費預算 US$0.10**。
  M10.3 首次 smoke 與 M12.4 六情境共用同一批額度，不能各再跑六次。
- 同時僅 1 次請求；手動有限批次；禁止自動遊戲排程、SDK 自動重試、修復回覆
  再呼叫、模型 fallback、搜尋／工具／背景代理。錯誤與逾時也消耗一次嘗試。
- 每次總輸入上限 16,000 token，**包括固定 prompt、schema、context 及協定開銷**；
  輸出上限 4,096 token。必須先取得可信的模型特定輸入上界；不能確認就不送。
  既有 64KiB context cap 不能代替 token cap，較大測試情境應跳過／另製較小合法
  fixture，而不是偷偷擴大預算。這不更動正式 context 上限。
- M10.2 先實作 server-side 嘗試計數及費用預留：送出前預扣最壞額度，取得 usage
  後再核對；中斷／逾時或 usage 不明時維持該次預留並停止，不假設取消可免計費。
  任何價格、tier、模型或費用欄位不明確，都停止後續呼叫。
- 原有 client/server 10 秒期限不變；建議 outbound adapter 最多 8 秒，預留解析
  與回傳時間。冷啟動 schema 及網路延遲可能超時，不能自動放寬。
- 六次足以做契約／小樣本觀察，不能推論勝率、p95 SLA 或最優戰術。所有實際
  latency、合法命令比例、usage、cost 目前都是 **未量測**。

本輪以 Luna 為單一候選；若改 Gemini 或 Terra，不沿用此保守費率與額度推算。
較大後續遊戲 autorun 必須另議。例如僅以 300 次、每次 8K／1.5K 計算，Luna
為 $0.465；這不是「10 分鐘遊戲必然花費」或本輪已授權的執行量。

## M10.2 的接線設計檢查點

這些是待實作的設計，沒有在本次啟用：

| 項目 | 建議 |
|---|---|
| Endpoint | 伺服器端 `POST https://api.openai.com/v1/responses`；browser 仍只連既有 loopback server |
| 模型／推理 | `model: gpt-6-luna`、`reasoning.effort: none`；先不做其他 effort 掃描 |
| 計費 tier | 明確 Standard，提案 `service_tier: default`，避免繼承專案 Fast 設定；M10.2 再核對實際 tier 欄位 |
| 輸出格式 | `text.format` 使用 `json_schema`、`strict:true`，仍通過既有 parser／live validator |
| 狀態／工具 | `store:false`，每次完整重建當前樓層 context；不接 conversation／previous response／工具 |
| 回覆 | 要求 completed；拒絕 refusal、incomplete、無有效 JSON、錯誤 schema、超限／未知 usage；不補救再呼叫 |

Responses guide、模型頁與 Structured Outputs 文件可直接讀取；API reference 網頁
開啟失敗，官方搜尋索引提供 tier/cache 欄位說明，故參數細節仍須於 M10.2 重核，
並先以 injected fetch fixtures 驗證，不能視作 live compatibility 證據。
[Responses 欄位參考](https://developers.openai.com/api/reference/resources/responses/methods/create)、
[Standard/Fast tier 說明](https://developers.openai.com/api/docs/guides/fast-mode)、
[Structured Outputs](https://developers.openai.com/api/docs/guides/structured-outputs)。

Schema 以頂層 object 包住 `tacticalIntent`／`orders`。物件禁止額外欄位，已宣告
欄位都需 required；將各命令的 union 放在 orders item 下。MOVE 的 room-only 與
room+position 可分兩個完整分支，保留原有「省略 position」語意；不要擅自改成
傳送 null。IDLE 的 target 維持 null。不得讓 schema 合法性取代敵人身分、合法
位置、可達性、聲音線索／時效、重複指令、session/floor/request 的本地驗證。
[支援的 schema 子集](https://developers.openai.com/api/docs/guides/structured-outputs#supported-schemas)。

`max_output_tokens` 包含模型產生的推理及其他輸出開銷，不只可見 JSON；預算估計
不能只數可見文字。[推理 token 與上限](https://developers.openai.com/api/docs/guides/reasoning#controlling-costs)。
金鑰只用未追蹤的伺服器本機設定；`store:false` 不等於零保留，供應商監控／快取
政策仍需理解。[資料控制](https://developers.openai.com/api/docs/guides/your-data)。
目前 config 仍只接受 mock/off，任何 openai 環境設定皆尚未支援。

另有一個待補的使用量接縫：目前 server 只回傳 requestId／decision，沒有把 provider
usage 傳到 HTTP 回覆。M10.2 應透過可信的 server metadata／wrapper 映射成既有
browser 支援的可選 usage 欄位；不能把 usage 塞進模型 decision，或以估算冒充
真實 usage。原 decision 的精確鍵集合與 local validator 不變。
原生 fetch 的 REST 回覆也必須依 output/message/content 類型擷取 JSON，不能直接
假設具備 SDK 的 output_text 便利屬性；先用離線 fixtures 驗證完整與拒絕路徑。

## 採用條件與本次驗證

建議先由使用者選定是否採 Luna，再進 M10.2 的離線 adapter 實作；實際金鑰與
M10.3／M12.4 執行額度須另獲明確授權。本次不要求立即開通帳號、充值或提供秘密。
模型可用性／實際帳戶配額／價格須在真正執行前重核，無合適的既有 paid account
時不推定可使用 Free tier。Luna 模型頁目前列 Free 不支援。

PowerShell: `node.exe --test tests/server-provider.test.cjs tests/commander-server.test.cjs`

Git Bash: `node.exe --test tests/server-provider.test.cjs tests/commander-server.test.cjs`

結果：16 passed／0 failed，712ms；僅離線 mock/config/loopback tests。
Node 離線算術核對四模型費率及上述 cache-write 預留，斷言 $0.024288 < $0.10 通過。
未新增 runtime／測試程式，未重跑無關完整套件；最近完整回歸仍為 M12.3 的 206/206。
