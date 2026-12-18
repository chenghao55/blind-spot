# Gemini 延遲診斷 — LATENCY-01

日期：2026-12-19。使用者另行授權最多三次 Gemini 免費 API 實測，診斷工具等待上限 30 秒；遊戲原有逾時不變。三次已用完，沒有自動重試或後續呼叫。

## 結果

| 次數 | HTTP / 結果 | 標頭抵達 ms | 本體讀完 ms | 解析完成 ms | 總耗時 ms |
| --- | --- | ---: | ---: | ---: | ---: |
| 1 | 503 / SERVER_ERROR | 3849.053 | 3857.746 | — | 3859.050 |
| 2 | 200 / ACCEPTED | 10113.302 | 10121.230 | 10125.166 | 10125.453 |
| 3 | 200 / ACCEPTED | 1946.719 | 1949.441 | 1950.896 | 1951.088 |

兩次成功均取得七筆命令，形狀與敵人 ID 檢查通過；未套用至遊戲，也未做實際場景幾何驗證。完整毫秒資料、固定授權 context、雜湊與正規化結果見 [measurement ledger](measurements/latency-01.json)。

成功回應從本體讀完至解析完成分別為 3.936 / 1.455 ms。此數值包含沿用正式解析器的設定、輸入驗證等開銷，並非單獨 JSON.parse。第 1 次尚未加入 validationSettledMs 標記，不能補造；可推算讀完至錯誤處理結束為 1.304 ms。

延遲差異主要發生在收到標頭前，涵蓋 DNS、連線、TLS、服務端排隊與生成，這次不能進一步分離。第 2 次有效回應超過遊戲 provider 8 秒及外層 10 秒期限，支持「可能等不到有效回應」的判斷；沒有修改這些期限。三次未見 429，無直接配額耗盡訊號；503 本身不足以確定原因，也不能完全排除其他配額或服務可用性條件。使用者表示沒有其他執行中的程序，這次不以其他程序競用作主要解釋。

## 免費方案與邊界

- 呼叫前在登入的 AI Studio 核對本機金鑰對應 Default Gemini Project / Free tier；模型 gemini-3.5-flash-lite，顯示 15 RPM / 250K input TPM / 500 RPD。UI 為 28 天峰值視圖、可能延遲，不代表當日剩餘額度。
- 未啟用付費、未改帳務；沒有取得完整帳單，costUsd 保持 unknown。
- 兩次成功回應各回報 inputTokens 1899 / totalTokens 2307；保留小計為 3798 / 4614，僅涵蓋兩次成功。失敗用量與 outputTokens 未知，不把小計當整批用量。
- 本機仍為 Mock / live-disabled；金鑰只從忽略的 .env.local 讀取，未寫入報告、測試或 Git。
- 三次各為新的 CLI 程序／冷連線、同一固定請求，不構成常駐服務效能、可靠性或策略品質比較。M12.4 仍未執行。
- 舊 M10.3 六次帳本未修改；這次獨立三次授權也已耗盡。沒有更多實測額度。

## 工具與驗證

新增獨立工具 tools/gemini-latency-diagnostic.cjs。先持久化保留次數再呼叫，跨程序鎖定與 60 秒間隔、相同請求雜湊、最多三次；無自動重試。30 秒上限涵蓋取回標頭、本體及驗證，逾時取消並隔離晚到結果。重用正式 provider 建立請求與解析快取回應，快取重播不產生第二次網路呼叫。保留固定錯誤類別，捨棄原始錯誤、金鑰與簽章。

歷史執行命令（已執行三次，額度已滿；不是再次執行的授權）：

PowerShell: `node.exe --env-file=.env.local tools/gemini-latency-diagnostic.cjs --run --free-tier-verified`

Git Bash: `node.exe --env-file=.env.local tools/gemini-latency-diagnostic.cjs --run --free-tier-verified`

最終相關離線測試：

PowerShell: `node.exe --test tests/gemini-latency.test.cjs tests/gemini-provider.test.cjs tests/gemini-live-smoke.test.cjs tests/commander-default.test.cjs`

Git Bash: `node.exe --test tests/gemini-latency.test.cjs tests/gemini-provider.test.cjs tests/gemini-live-smoke.test.cjs tests/commander-default.test.cjs`

34 passed / 0 failed，18436.8021 ms，全為模擬網路。新增九項測試涵蓋明確授權、30 秒上限、實際 parser、非合作逾時、卡住本體、三次跨程序限制、鎖定、間隔、請求一致性、敏感資訊排除、429、無效編碼與大小上限。未重跑全套舊測試，不宣稱全套通過。

以 SHA-256 比對確認 production provider、server config、server、browser HTTP provider、scheduler、index.html 以及舊六次帳本均與本次前相同。原遊戲 provider 8000 ms、外層／瀏覽器／scheduler 10000 ms 保留。

後續建議：保留離線 Mock 預設；若要繼續辨識連線與上游等待，可另外規劃常駐服務量測，但需要新的實測授權。本次不延長遊戲期限、不自動啟用真實模型。
