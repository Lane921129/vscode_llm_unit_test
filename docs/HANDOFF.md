# 交接紀錄（HANDOFF）

> 這個專案會輪流交給 Claude Code、Codex、Antigravity 執行。**本檔是各 agent 之間唯一的交接來源。**
> 每個 agent 開始時先完整讀本檔，結束時更新本檔。各節的最新內容放最上面。

---

## 0. 固定資訊

**PR #34 實作與驗證完成（2026-11-30，Antigravity）**：從 `lane_edition = 447eddb` 開獨立 worktree `d:\read\專題\vscode_llm_unit_test_pr34`、分支 `pr/34-teacher-flow`。新增 `llmUnitTest.oracleMode`（預設 `"teacher"`／`"hybrid"`，個別設定覆寫）、每列 `expectedSource` 與報告中文統計、修正遞迴自我呼叫誤判依賴（`sf15` 離線檢查 15/15 適用，含 `qb_gcd`、`qb_kth`）、實作單列 `capture-timeout` 隔離與 `confirmation_queue.json` `timeout` 項目及 `eval_seeded_bugs.py` `timeoutSignal`（不計入列層偵測）。新增 `bmi-teacher-mode.json` 與 `row-timeout.json` 兩份 golden，既有 golden 零差異；`compile`、`test:webview`、`test:fast`（Node 850/850、Python 56/56）、唯讀 `test:golden`、完整 `test:python`（1085 案＋密鑰掃描）全數通過。未合併、未 push、未跑真模型、未動 `.aoci/`／`.codex/`／提示詞／計畫文件（AOCI 留待監督對齊）。詳 `docs/PR34_結報_2026_11_30.md`。

**PR33 Windows 完整驗證（2026-11-30，Codex）**：凍結 `c6ced1d`；Node 2177（2137 pass／38 fail／2 skip）、Python 1083（1075 pass／2 Git error／6 skip），對 PR31 逐案新增失敗均 0。首輪新增 2 個拒絕報告欄位預期已保留原斷言補 rawExcerpt，4/4 後整套重跑；原失敗仍保留，Git 另補測 2/2。17 份 golden 全過、既有 16 份 bytes 零差異；快檢／建置／掃描通過。完整結報與逐案 proof 已完成，不合併主線、不 push；PR32 在獨立工作樹補修診斷後重跑。

**PR33 實作與相關驗證（2026-11-30，Codex）**：從完成 Windows 驗證的 PR31 `57f4107` 開 `pr/33-multiline-inputs`／獨立 worktree，堆疊依優先順序 **31→33→32**。已做拒絕摘錄先遮蔽再限 4000 字元、三種格式修復與 parseRepair、唯一核准條件提示句；相關 31/31、真實摘錄整合 1/1，新 ConDef golden 1/1（6 列交付、100% 行覆蓋、87.5% 突變）。完整 Node／Python、既有 golden 只讀核對待執行。主線另由外部工作推進至 `9b0033c`（PR29b），本輪未改或合併主線；既有 PR30 比較的 `92ea9cf` 是當時實跑基底。PR32 尚未開始，不 push，詳 PR33 結報。

**PR31 Windows 完整比對（2026-11-30，Codex）**：受測 `0eed21d`；完整 Node 2170（2130 pass／38 fail／2 skip）對 PR30 2161，Python 1083（1075 pass／2 Git error／6 skip）對同數，失敗逐案完全相同，新增均 0；Git 兩案另補跑 2/2。v1 5 份、v2 11 份 golden 全過且零差異，型別／lint／compile／Webview／快速驗證／正式建置通過。原失敗與不完整診斷紀錄保留，不稱全套通過。逐案證據見 PR31 結報第 7 節與 docs/validation/PR31_Windows_full_verification_2026_11_30.json；完成本機文件提交後依優先順序 31→33→32，不合併主線、不 push。

**PR31 Windows 補修與重新驗證（2026-11-30，Codex）**：原生 Python 1083 案／同 PR30 的 2 Git error／6 skip，新增失敗 0，Git 兩案另補跑 2/2；前兩輪非完整程序紀錄保留、不算通過。新增報告 email 遮蔽的長字串效能問題已重現，改為不反覆回掃；509 案維持舊規則，12 萬字元超過 5 秒→約 0.1 秒，相關 Node 12/12、lint 通過。首輪 PR31 Windows 腳本在 full 前保存並停止，v1 golden 11 標記通過、v2 未完成；修補後重新跑，不推定 full 已通過。仍只修改報告與驗證紀錄，不改提示詞、判定或突變算子；不合併主線、不 push。結報第 6 節、PR31 Windows redaction performance JSON 有證據。

**PR30 Windows 已驗證（2026-11-30，Codex）**：bc0014e 核准政策快照 14 處，ad35599 補齊舊品質判定 fixture（保留原 10 案斷言，另加 4 案，相關 15/15）。修正後完整 Node 2161／38 fail／2 skip，主線 92ea9cf 2142／同 38 fail／2 skip，逐案新增失敗 0；Python 1083 對 1070，同 2 個 Git 環境 error／6 skip，新增失敗 0，兩個 Git 案例各補跑 2/2。v1 5 份只差核准政策 14 處，v2 11 份零差異；型別／lint／Webview／正式建置／歷史密鑰掃描通過，1105 個受測檔案前後雜湊相同。首輪 48 fail 原始紀錄保留，不宣稱全套通過。完整逐案清單及雜湊見 docs/validation/PR30_Windows_full_verification_2026_11_30.json，結報第 9 節。主線乾淨、仍為 92ea9cf；不合併主線、不 push。接續 PR31 Windows 驗證，再依優先順序 31→33→32。AOCI 禁寫待監督對齊。

**PR31 寫入前遮蔽補修（2026-11-30，Codex）**：逐次攔截真實管線的 `final_report.md` 寫入，重現原修補只在最後整理才移除已知密鑰；現在成功與失敗報告首次落盤前即遮蔽，原始 capture／JSON 不改。相關 Node 10/10、完整 lint 通過；完整 Node／golden 尚未開始，Python 完整進行中。已在 PR31 整合 PR30 的 bc0014e／ad35599（本機 merge b6ab261），保留兩份交接的所有內容；不合併主線、不 push、不動 .aoci／.codex。詳 PR31 結報第 6 節。

**PR31 報告寫入補修（2026-11-30，Codex）**：先以同名資料夾重現報告與備援均無法寫入會令 `finish()` 拋錯，修為靜態警示並保留原批次結果／摘要。相關 Node 13/13、完整 lint 通過；尚待完整 Windows 驗證，不宣稱全套通過。詳 PR31 結報第 6 節。

**PR31 Windows 補修（2026-11-30，Codex，進行中）**：新增報告與錯誤備援沿用既有密鑰／email 遮蔽，已知金鑰暫存傳入，不寫 journal；原始 JSON、判決、數值與相對連結不變。先重現失敗，再跑相關 Node 16/16、變更檔 lint 通過；完整 Windows 驗證尚待 PR30 及其 lane_edition 基線結束後依序執行。不合併主線、不 push；AOCI 明確禁寫仍待監督對齊。詳 PR31 結報第 6 節。

**PR31 實作完成（2026-11-30，Claude Code，VM 非正式）**：新worktree `D:\read\專題\test\pr31-readable-reports`、分支pr/31-readable-reports，基底pr/30=0eeb7b4。批次 `報告.md`、v2 final_report 結論先行、batch_summary v2 改讀 v2_result.json；只改 Markdown。PR32／PR33 與四個 PR 的 Windows 驗證交由 Codex 接續（見專案文件 `claude/PR32-33_Codex接續_prompt.md`）。不合併、不push。

**PR30 Windows 驗證（2026-11-30，Codex，進行中）**：核准的 full 8／stub 6 個政策欄位保存為 bc0014e，v2 11 份零差異。首輪完整 Node 2157 案／48 fail／2 skip，受測 1105 檔前後雜湊相同；10 個新增品質判定案例因舊 fixture 缺完整計數，首輪結束後才補齊並保留全部原斷言，再新增 4 個分支回歸，相關 15/15、lint 通過。修正版本及 lane_edition=92ea9cf 的完整比對接續。Python 1083 對主線 1070，均同 2 個 Git 環境錯誤／6 skip，新增失敗 0，兩個 Git 案例各補跑 2/2。未合併、不 push；AOCI 禁寫待監督對齊。詳 PR30 結報第 9 節。

**PR30 實作完成（2026-11-29～30，Claude Code，VM 非正式）**：新worktree `D:\read\專題\test\pr30-mutation-scoring`、分支pr/30-mutation-scoring，基底lane_edition=92ea9cf。mutation-score-v2（逾時算被殺、error/notRun另計、分母0不適用）統一 v1／v2／純LLM／兩引擎；v1 依監督 11/29 23:50 核准新增 quality-policy-v2.json（v1 契約保留可讀）；離線重算工具與 x28 結果；超過 64 檔分組規劃與白話原因。VM：v2 golden 11/11 零差異、v1 stub 只差核准的 6 個政策欄位、Python 完整與 Node fast 新增失敗 0。**待使用者在 Windows 執行 `D:\read\專題\test\pr30-mutation-scoring\log\pr30-windows-verify.cmd`**（v1 golden full、Node 完整與基底逐案比較）。詳 docs/PR30_結報_2026_11_29.md。不合併、不push。

**PR29 已完成（2026-11-28）**：新worktree `D:\read\專題\test\pr29-spec-first`、分支pr/29-spec-first，從監督已合併PR28的lane_edition=1c19ba3開出。設定54e84c2、盲規格角色06093b5、隔離工具79a8b0d、雙路由整合fd15390、新golden／離線證據03d18c5；最後提交另補驗證清單與完整結報。Node完整2142案原始40fail，其中2個清單73→74固定斷言已修、該檔16/16補跑；最終未解決38案皆同基線，新增未解決失敗0，沒有第二次fresh full。Python1070案原2個Git error／6skip，新失敗0；原Git案例單獨2/2。15份舊golden零差異，新1份也通過，共22個golden測試標記。型別／lint／建置／Webview／密鑰掃描／diff通過。指定舊BMI28列離線14相符／13待確認／1無capture；精確24交界bug由新golden C3確認，實測行覆蓋100%、突變58/78=74.36%，usable不是80%品質通過。詳docs/PR29_結報_2026_11_28.md及validation/PR29_full_verification_2026_11_28.json。specFirst預設off，實驗設定auto與samples3；不自行合併、不push、不改既有提示詞／計畫／.aoci／.codex。真模型與VS Code/Mocha待實驗室，AOCI依禁寫待監督對齊。

**PR28 最新進度（2026-11-27）**：worktree `D:\read\專題\test\pr28-precision-and-fixes`、分支 `pr/28-precision-and-fixes`，基底lane_edition=d95c8be與52dfffd同tree。第1弱證據降級a77811a、第2兩票unknown停f8e8900、受限golden ab5ffe9、第3例外／重現a7e5d84、第4有界差分與工具耗時ee042ab、離線精度／省票75a2f75。五個screening／seeded重播均24/24正式測試、100%行覆蓋、builtin突變有量測，terminal=usable；假說差分partial誠實標示。bug_10首次突變120秒未完成仍保留failed證據，診斷重跑明確給240秒後完成148個變異體、82.43%，整個函式243.93秒，原900秒不續期。離線clean三批14→6、5→2、19→8；省200票，原列級抓到seeded9／historical1全保留。Python完整1059案，新增失敗0；同兩個Git環境錯誤，允許的相同權限補跑2/2。Node完整／golden正在進行，最終逐案比較見PR28結報與validation JSON，尚不能宣稱全套通過。保留不合併、不push、不改提示詞／計畫文件／.aoci／.codex；CodeGraph工作樹未索引未init，AOCI依禁寫待監督對齊。PR27收尾文件仍在67f47dd，未由本agent合併。

**PR27 第 1～5 部分進度（2026-11-27）**：前四部分本機提交 dab328f、9dd7955、4c584d8、0aece09；第五部分非可疑列掃描完成，相關 Node 41/41。掃描位於全部 row stage（含 coverage followup）之後，排除的新 mismatch 會重建正式測試並重測 coverage/mutation。第1～3部分全部 golden 21/21、零差異。三份受限提案驗算：43→43（0+0+0）、52→119（scan19+prediction0+pairwise48）、17→33（0+0+16），其餘角色、測資／測試／舊 finding 前綴完全相同；正式重錄與最終完整 Node/Python 進行中。離線九個函式皆完成真實 mutatest，slug 僅2列、部分時間函式低覆蓋／低分，完整數據會列在結報。仍不合併、不 push，禁止範圍未修改。

**PR27 取代規格（2026-11-27 00:30）**：使用者擴為「測試交付與抓錯強化」，已從 `pr/27-mock-glue` 改名 `pr/27-delivery-and-scan`，worktree 路徑沿用。第 1 部分完成，接續 immutable patch 逐列失敗、generator list 化、pairwiseBudget=32 與 v2 128/256 請求上限、非可疑列 1 票盲測掃描。第 1～3 部分 golden 零差異；第 4～5 部分僅允許三份 bugPatterns golden 在新規格限定欄位變更，必附逐欄與新判定證據。尚待釐清原快照僅存 modelRequests 總數、沒有 byStep 的授權相容問題。原第 1 部分完整 Node 因規格擴充中止，最終必須重新完整驗證，主線基線繼續保留。不合併、不 push，不改提示詞、候選排序、計畫文件或 .aoci/.codex。

**PR27 最新工作（規格日期 2026-11-27）**：依使用者指示從目前 `lane_edition=39e51fb` 建立獨立 worktree `D:\read\專題\test\pr27-mock-glue`、分支 `pr/27-mock-glue`；另以同一 commit 的 detached worktree 取得完整測試基線。不得合併或 push，不改提示詞、golden、計畫文件、`.codex/` 或 `.aoci/`。共用驗證器與 host 已加入 mock 膠合段正規化，Python 26／26、相關 Node 24／24 通過；真實串接 fixture 會產生 dict 並通過測試。離線重播無模型請求，三個 vehicle_db 函式均恢復 8 個有效 analyst 列、100% 行覆蓋，mutatest 12/13、14/15、6/7。完整 Node／Python 與唯讀全部 golden 正在執行；結報 `docs/PR27_結報_2026_11_27.md` 將補齊相對基線新增失敗數。get_app_dir 屬性 mock 與 _func_args_as_dict 函式物件輸入不在本次範圍；AOCI 維護因禁寫而留待監督對齊。

**2026-11-26 下午 PR25c 最新授權**：接續 `pr/25b-followup`，16:30 前交付、每項獨立提交、不合併、不 push。SStuB 上限 200 並按模式輪流取，guard 12 不變。`32cc7fb` 與 QA auto 保留；三份 bugPatterns golden（bmi-bug-patterns、bmi-suspicious-first、bmi-comment-spec）只准候選統計、finding rowId／候選編號／differingRows 差異及純新增 equivalentCandidates；判決、請求數、測資、測試檔、突變分數不變。使用者拒絕新增代表排序規則，改為顯示同列同結果的所有其他候選，讓使用者選；BMI 驗收為 C3 mismatch，且代表或等效清單含 `< 24`。不改提示詞、突變引擎、計畫文件、`.codex/` 或 `.aoci/`。

**2026-11-26 PR25c 第 4 項結果**：通用修正跨列合併候選被錯誤跳過的問題；排序與 16 組不變。finding、spec_mismatch.md、confirmation_queue.json 均保留等效候選。指定 BMI/R1 四列實跑 C3 mismatch，P82 `< 24` 在 P124 的等效清單；量到覆蓋 60%、突變 58.33%，不是高品質通過。Node 39／39、型別／相關 lint 通過，實測輸出見 `docs/validation/PR25c_BMI_demo_2026_11_26/`；完整驗證見下一段結報。AOCI 因使用者明確禁寫 `.aoci/` 未做維護，認知索引仍需監督後續對齊。

**2026-11-26 PR25c 已完成驗證**：三份指定 golden 以 UPDATE_CASE_TABLE_GOLDEN=1 受限重錄 3／3；全部 golden 套件 21／21，涵蓋 15 份快照。61 處差異與 32cc7fb 原已核准 22 處逐欄表見 `docs/PR25c_收尾結報_2026_11_26.md`；判決／請求數／測資／測試檔／突變不變，其他 12 份零差異。完整 Node 2065 案：2025 pass／38 fail／2 skipped，主線 2042 案／40 fail；新增失敗 0，PR26 確認迴圈與無規格路由兩案轉通過。兩個原始診斷字串差異已逐欄核實為暫存／計時／run ID／fixture 路徑 hash。Python 1038 案同主線兩個 Git 環境錯誤、6 skipped；相同允許 Git 的環境下兩案各重跑 2／2 通過，未改全域政策。型別／lint／建置／歷史密鑰掃描通過。full 因既有 Node 失敗停止，Python 與後段檢查另行執行；未合併、未 push。

**2026-11-26 最新工作規格**：使用者提供「PR25 剩餘工作」；已核對最新 `lane_edition=6919ae2`，包含 PR25 合併 `cfc5cd2` 與 PR26 合併 `6919ae2`。本次在原資料夾建立 `pr/25b-followup`，依序完成候選排序、連續比較、註解規格與 mutant-pairwise，每項完整驗證後各提交；golden 如需更新另提交。不得操作 `../vscode_llm_unit_test_pr26`，不自行合併、不 push，不改計畫文件、`.codex/` 或 `.aoci/`。

**2026-11-26 補充裁決**：使用者核准「允許開啟並逐項列明差異」：`bmi-suspicious-first` 明確設 `qualityAnalyst: auto`，補固定回覆並獨立提交逐欄 golden 差異。這項核准不涵蓋另一則 `bmi-bug-patterns` 的兩個統計欄位例外；後者仍待裁決。

**2026-11-25 最新授權**：使用者核准「本機合併，接續 PR25」。PR23 實作提交 `b5edbc5` 已以 `dab047d` 合併到本機 `lane_edition`，目前在 `pr/25-suspicious-first`；PR24 已包含於基底，沒有重做。仍遵守「先保留本機提交，驗收後再 push」，本次不 push，也不自行合併 PR25。以下較舊「PR23 尚未核准合併」說明只保留作歷史。

- **執行計畫**：`docs/三週改版架構_2026_11_04.md`（第 0 節：規則；第 9 節：PR 清單）
- **已被取代**：`docs/重構與改善計畫_2026_11_04.md`，只保留其中的 golden 安全網
- **分支**：主線是 `lane_edition`。每個 PR 開一個分支 `pr/NN-簡短名稱`；PR #1 沿用 `codex/pr1-regression-baseline`
- **Push**：PR 經使用者驗收後才合併到 `lane_edition` 並 push。WIP commit 只能留在 PR 分支
- **AOCI**：只有 Codex 有 AOCI MCP（設定在 `.codex/config.toml`）。其他 agent 不要呼叫或假裝呼叫 AOCI，改在第 4 節記一筆待辦。`AGENTS.md` 的 AOCI 流程只適用於有 AOCI 工具的 agent
- **CodeGraph**：如果可用，找符號、呼叫者、被呼叫者時優先使用

### 指令與大約耗時（Windows 原生執行）

| 指令 | 耗時 | 備註 |
| --- | --- | --- |
| `npm run check-types` | 約 25 秒 | |
| `npm run lint` | 約 1 分鐘 | |
| `npm run test:fast` | 數分鐘 | 包含 check-types、lint、Webview |
| `npm run test:related -- --node <名稱> --python <名稱>` | 依範圍 | 只跑相關測試 |
| `npm run test:golden` | 數分鐘 | 會實際跑突變測試 |
| `npm run test:python` | 較久 | |
| `npm run test:integration` | **約 37 分鐘** | 在背景執行，輸出導到 `log/`，只讀摘要 |

### 使用者已確認的決策（不需再問）

**2026-11-25 使用者接續 PR #23／#24／#25**：Downloads 三份新規格為本輪工作依據；PR24 已在基底 `f5ad845` 合併，不重做。使用者確認「先保留本機提交，驗收後再 push」，覆蓋歷史每次 commit 後 push 的要求。依 PR25 首段，PR23 未合併 `lane_edition` 前不開始 PR25；本輪先完成可驗收的 PR23，保留於 `pr/23-bug-patterns`，不代替使用者驗收或直接合併。三份規格禁止修改 `.codex/`、`.aoci/`；認知增量維護另列第 4 節待辦。

**2026-11-19 使用者指定 PR #20**：從最新 `lane_edition=origin/lane_edition=6961ceb` 開 `pr/20-readable-folders`，檔案／目標結果資料夾改用 label 與 `_2`、`_3` 流水號；來源核對仍使用 source.json 完整身分，target.json 內容不變，批次根名稱與撞名規則不變。保留 label 截斷與非法字元規則、原有路徑上限／預檢餘裕；舊雜湊目錄可讀。對照組命名不改；不改提示詞／預算／重試／停止／通過標準，不合併、不 push、不碰 main。只准更新純資料夾名稱差異的 golden，其他差異即停止；一個中英雙語 commit。

**2026-11-16 使用者指定 PR #17**：從 `lane_edition=2581ec6` 開 `pr/17-port-11-9-14`，依序移植 #11（87c18ea）、#9（e90c1e5）、新增 v2 quality-passed、移植 #14（b9f045e／9b65391）並補 hist_09／hist_10。不合併、不 push、不碰 main；每階段一個中英雙語 commit 並先完成指定驗證。報告沿 #16 短名稱與路徑預檢；保留 #15／#15b／#16 行為。#9 設定整合六區側欄與 demo，套件 JSON 只加設定、不重新排版。quality-passed 重用 standard policy：usable、完整目標行／分支、突變門檻、審查完成且無未處理標記；審查 off 不能升級。既有 hist_01～08 不動，09／10 witness 必須真實跑兩版。計畫文件禁止修改；既有 golden 差異、新增 integration 失敗、缺分支證據或需要動 v1 品質判定即停止。舊 v2 golden 只有階段 2 明確允許 caseTableReview=off，另保留開啟 Reviewer 的新情境。固定回覆測試不得稱真實模型驗收。

**2026-11-15 使用者指定 PR #16**：從 `lane_edition=origin/lane_edition=1cdae96` 開 `pr/16-short-paths`，不合併、不 push。只縮短 v2 執行產物名稱並保留舊結果讀取；v1 輸出資料夾／檔名不變。批次加入路徑估算與 60 字暫存餘裕，Windows 超過 250 字在開始前停止，其他平台只記錄。對照組在任何模型請求前檢查直譯器、coverage、所選突變引擎與路徑；失敗不建立逐目標失敗 manifest。可只為檔名差異重錄 v2 golden，但必須逐項證明其餘內容一致；v1 golden 不得改。架構計畫文件由監督維護，本輪禁止修改；預設值、提示詞、判定均不改，完成後停止。

**2026-11-14 使用者指定 PR #15b**：從 `lane_edition=origin/lane_edition=b1963eb` 開 `pr/15b-runner-diagnostics`，不合併、不 push。C 類：runner 診斷保存 operation、rowId、exitCode、signal、timedOut、經既有 v1 去密規則處理的 stdout／stderr 尾端最多 1500 字與 runner.json 存在狀態。A 類：v2 每個 model-request 記錄實際 thinking／context／output 設定；demo 明確套用 thinking=disabled 並更新中英文確認框、標籤與選項。全域預設值、提示詞、預算、重試、通過標準不變；本輪完成後停止。

**2026-11-12 使用者指定 PR #15（C 類修復）**：從 `lane_edition=origin/lane_edition=5fc43b6` 建立 `pr/15-v2-setup-guard`，不合併、不 push。v2 Writer setup 重用既有結構檢查，禁止環境／模組修改；違反列為 capture-failed／setup-forbidden-mutation，不找 Bug Fixer。runner 逾時或異常結束須落 failed 與 reasonCode，後續目標仍須能核對報告。v1、提示詞、預算、預設值與 golden 均不改。

PR #11／#9／#14 的既有成果仍各在 `87c18ea`／`e90c1e5`／`9b65391`，尚未合併至主線；本 PR 依使用者要求從 `5fc43b6` 獨立開始，不帶入該三 PR 的程式。

**2026-11-09 22:45 使用者決定（過夜任務四階段）**：
1. `usable` 的標準在 v1、v2、對照組完全相同：測試通過、確實呼叫真實目標、且量到突變分數。（已實作於 `57acf0d`）
2. 對照組提示詞在原始碼前加一行「檔案：<檔名>.py」，其餘照架構 6.3 原文。（即原第 3 節「對照組提示詞沒有模組名稱」的選項 (B)；已實作於 `57acf0d`，11/11 自第 3 節移除）
3. 對照組沒有輸出長度上限、v1／v2 有：只在 `eval/README.md` 註明，不改設定。
4. PR #13 側欄精簡照使用者核准配置做（主要控制常駐、進階設定收合、移除事先資格勾選框、測試連線顯示角色結果、「已選 N／M」即時計數）。摺疊狀態記住使用者上次的選擇；Webview 重建時的還原錯誤已於 11/11 修正（`b994811`）。
5. PR #10 授權依架構第 5 節撰寫 Quality Analyst 存活突變提示詞（只放在新的 v2 函式），全文加進 `docs/v2_提示詞_待審.md`，標為「待審（PR #10）」，使用者審閱前不可用於實驗室；每個目標最多處理 3 個存活突變（沿用已核准的 qualityNoImprovementLimit=3）。
仍然禁止：修改 v1 的提示詞、預算、重試、停止條件、通過標準或預設值；更新 v1 golden；修改 PR #6～#8 已核准的 v2 提示詞。

**2026-11-09 使用者決定**：
- 21:17 使用者已審閱並**核准 v2 提示詞用於實驗室**（`docs/v2_提示詞_待審.md`，檔名不改，開頭狀態已改為「已核准（2026-11-09 使用者）」）。
- 22:15 使用者驗收 PR #5～#8；監督已在本機以四個 no-ff 等效合併 commit 併入 `lane_edition`：#5 `29b4c9d`、#6 `674dab1`、#7 `a52900f`、#8 `8126f94`（內容等於 `d79f3fa`），並刪除已合併的本機 `pr/*` 分支。
- 實驗室的 v1／v2 比較**依序執行、不並行**。
**2026-11-09 監督核對 PR #6～#8 後的決定（在 `pr/08-spec-oracle` 上修正）**：
1. （C 類）單列 Bug Fixer 修正後必須同時滿足：(a) 對被測目標的每一次呼叫（名稱與全部參數）與修正前 AST 相同；(b) 每個 `self.assert*` 呼叫整個（含第一個參數）與修正前 AST 相同、數量相同；(c) 所有 patch／mock 設定相同；(d) 不可新增包住被測呼叫或斷言的 try／except、if 或 return。只允許改 setup、import 等周邊程式；違反任一項就拒絕，照舊算在 2 次額度內。
2. （B 類，使用者 11/09 核准）規格預測請求使用 temperature 0.7，其他角色維持原本設定；`requestModel` 可帶單次請求選項，v1 呼叫路徑與預設值不變。
3. （B 類，使用者 11/09 核准）規格預測提示詞（含修正提示詞）拿掉 Scenario 行，只保留呼叫、mock 與規格來源。
4. （B 類，使用者 11/09 核准）規格提示詞的呼叫寫成一般寫法，例如 `f(70, 1.75)`、`f(1, key='a')`，kwargs 為空時不顯示。
5. （A 類）v2 合併後的正式測試檔用既有 coverage 工具量行與分支覆蓋，寫入結果與報告；覆蓋率失敗只記原因碼，不影響 usable。
6. （A 類）結果卡片顯示終態層級、可用列數／總列數、規格不符數。
7. （A 類）補 capture 的 patch 位置測試：`from pkg import dep` 與 `import pkg` 兩種寫法都要 patch 在受測模組實際查找的位置。
8. 改完重新產生 `docs/v2_提示詞_待審.md`；v2 golden 若因 1～5 改變可用 `UPDATE_CASE_TABLE_GOLDEN=1` 重錄，但要逐項列出差異與原因；v1 golden 一律不准動。

**2026-11-09 13:00 監督追加（C 類，單列修正契約加嚴）**：
1. 從方法中第一個「含有被測呼叫的陳述式」到方法結尾，所有陳述式必須與修正前 AST 逐一相同；違反為 `post-call-changed`。
2. 第一個被測呼叫之前的 setup 可以修改，但不准：對 `target_module` 或被測類別屬性做指定／刪除／augmented assignment、`setattr`／`delattr`、重新指定被測函式名稱、新增指向被測目標的 `mock.patch`／`patch.object`、import 被測模組後重新綁定；違反為 `target-rebound`。
3. 原本的 `target-call-changed`、`assertion-changed`、`mock-changed`、`control-flow-added` 保留。
4. 沒有執行真實目標的方法不可算 `test-passed`。

**2026-11-09 13:45 監督追加（C 類）**：`target-rebound` 再加一條：第一個被測呼叫之前的 setup，不准把 `target_module`、被測函式名稱、`instance.<method>`，或從受測模組 import 進來的名稱，指定給任何其他名稱（含 tuple unpacking、walrus、for 目標、with ... as、`getattr(target_module, ...)` 的結果）。

**2026-11-08 23:50 使用者授權：PR #6～#8 連續進行（疊加分支）**：
- 可以不等驗收，連續做完 PR #6、#7、#8。分支疊加：`pr/06-v2-scenario` 從 `pr/05-case-table` 開，`pr/07-capture-rows` 從 `pr/06` 開，`pr/08-spec-oracle` 從 `pr/07` 開。不合併到 `lane_edition`，不 push。PR #8 完成後不開始 PR #9～#12。
- 提示詞授權：可依架構第 5 節自行撰寫 v2 新提示詞（Analyst-情境、單列 setup、單列 Bug Fixer、Analyst-規格），但只能放在新的 v2 函式；`llmUnitTest.pipelineVersion` 預設 `"v1"`。每份提示詞全文（system＋user 範本＋唯一範例）整理到 `docs/v2_提示詞_待審.md`，註明檔案與函式名稱；使用者審閱前不可用於實驗室。
- 架構文件已寫明的數值視為已核准：最多 8 列、規格預測 k=3、單列 Bug Fixer 最多 2 次、格式錯誤只針對那一行重問 1 次。
- 仍然禁止：修改 v1 的提示詞、預算、重試、停止條件、通過標準或預設值；更新 v1 golden（`test/fixtures/golden/*.json`）；在 `src/orchestrator.ts` 加入「依 `pipelineVersion` 分流」以外的邏輯。

**2026-11-08 PR #5 案例表設計決策（監督審查 `c7e17fe` 後決定）**：
1. `kwargs`、`mocks`、`requirement` 可空；`scenario`、`category`、`args` 必填。維持。
2. **（使用者 11/08 核准，B 類）** `args` 解析出來不是 tuple 時，由驗證器包成單元素 tuple 再做簽名綁定。驗證結果回傳 `normalizedArgs`（例如 `"(70,)"`）與 `normalizations: ["args-wrapped-single"]`；TS 端套用到 `CaseRow.call.args`，並在列上保留 `normalizations`。tuple 照舊不動；不是字面值的仍拒為 `args-not-literal`。
3. `mocks` 只在「字串字面值與括號之外」的 `;` 切段，值裡的 `;` 與 `->` 不能切壞；格式契約不變。
4. 列數上限留給 PR #6，PR #5 不做。
5. PR #5 補做架構第 4 節第 2 列的兩項：`case_table.json` 讀寫（`{version: "case-table-v1", target, rows}`，以 `renameAtomicSync` 原子寫入；讀取驗證版本與欄位，壞檔拋出明確錯誤，不回傳空表），以及狀態轉移純函式（只允許 `proposed→invalid|captured|capture-failed`、`captured→test-generated`、`test-generated→test-passed|test-failed`，其他拋錯）。不接 orchestrator。
6. 有裝飾器的目標維持用 `def` 參數判斷，驗證報告加上 `decorated: true`（不寫入裝飾器名稱）。

**2026-11-08 23:30 監督確認 PR #5 第二版的三項解讀（維持）**：
7. `decorated` 不計 `staticmethod`／`classmethod`，其他任何裝飾器一律 `true`。
8. 列轉到 `invalid`／`capture-failed`／`test-failed` 必須給原因碼，否則拋錯；轉到其他狀態清掉舊原因。
9. `case_table.json` 讀取採嚴格模式（未知欄位拋錯），並以「所有選填欄位＋needsSetup call」的一列做 write→read 往返 deepEqual 測試保護。

**2026-11-08 模型篩選結果（詳見 `docs/模型篩選結果_2026_11_08.md`）**：主力模型 **gpt-oss:20b**（26 個目標中完整通過 6、可執行 25、平均覆蓋率 90%），備援 **ministral-3:14b**。之後的開發驗證與評估都以 gpt-oss:20b 為準。
- PR #3 追加需求：保留下來的可執行基線也要跑突變測試，不論 Reviewer 是否核准；否則「可用」層幾乎無法達成。
- PR #3 追加 C 類修正：工具受阻 `Review revision requires the current method inventory.`（篩選中出現 4 次）。
- PR #3 追加 Reviewer 修改（使用者 11/08 核准）：Reviewer 回覆若只是 `basis` 引用格式不合，改把 findings 當建議傳給 Writer，不反覆退回，也不扣目標失敗額度；與實際執行結果或來源事實矛盾的主張照舊擋下。依據：篩選中 31 個審查阻擋目標有 24 個是回覆被格式驗證退回，例如 gpt-oss 的 `html_escape` 正確指出缺少特殊字元情境卻被退回 4 次。詳見架構文件第 9 節 PR #3。
- 待實驗：gpt-oss:20b 的 `localThinkingMode` A/B（provider-default vs disabled）。這批有 64 次輸出截斷，輸出 tokens 是其他模型的 6～12 倍。


0. **2026-11-04 15:30 方向調整（與指導教授討論後，優先於下列舊項目）**：不做錯誤定位。原本的兩種模式合併成單一流程，「預期值以規格為準」：有規格來源時，由模型依規格預測預期值，預測提示中不含函式本體與任何執行結果；與實際結果不一致時，不寫進正式測試，改列入 `test_spec_mismatch.py` 和規格不符報告。設定改為 `llmUnitTest.specOracle: auto | off`，不再有 `generationGoal`。詳見架構文件 0.1、1.3 節。
1. 分層成功（`usable` / `quality-passed`）、允許模型依規格預測預期值、只使用非中國大陸的模型。詳見架構文件 0.1 節。
2. `050f969` 的停止政策保留：`failureLimit=5`、`qualityNoImprovementLimit=3`、`batchFailureLimit=0`。環境受阻、工具受阻和 HTTP 重試不扣額度。
3. supplemental probe：連續的 positional-or-keyword 參數放進 args；中間有參數被省略時，之後改用 kwargs；keyword-only 參數用 kwargs，positional-only 參數用 args。
4. 新版 Reviewer 提示只用於 Reviewer；Analyst-規格的提示不得出現「已驗證」說法、函式本體或任何執行觀察值。
5. runner 診斷證據損壞時歸類為 `tool`；若是候選測試本身造成的損壞，則維持 `validation`。
6. 處理規則分三類：
   - **A 類，直接做**：只讓分類更準確，或只新增診斷資訊。
   - **B 類，先問使用者**：改變重試次數、預算、停止條件、通過或失敗的標準、預設行為或提示詞內容。
   - **C 類，確定是 bug**：直接修產品。
7. 評估以「本系統 vs 同一模型直接寫 unittest」為主軸：只給函式原始碼、單次請求、不修訂，使用同一套隔離執行與量測。
8. **2026-11-05 測試上限調整規則**：先檢查 token 估算是否受路徑長度影響；有關時先固定短路徑，不以提高上限掩蓋。無關時，測試上限增加不超過現值約 5%、產品設定不變且寫明原因，視為 A 類，不逐項詢問。dependencyMockRepair 的 2000→2300 超過 5%，是使用者另行附條件批准的這一項例外，不擴張為其他測試的通用批准。

9. **2026-11-06 評估容量 fixture 規則**：測試容量僅調整為架構文件 6.2 的 num_ctx=8192，且產品預設不變時，視為 A 類，可直接處理。BMI full-file 的 8192 已附條件批准：保留完整函式／caller 證據，核對實際輸入預算與容量事件；若證據截斷即停下回報。6982 是最低總 context，最大完整輸入估算為 5446，兩者不可混稱。

10. **2026-11-07 Windows 原子改名 B 類已批准**：只在 Windows 的 EPERM／EACCES／EBUSY 重試；依四段 20／40／80／160ms 退避採最多五次總嘗試，合計等待 300ms，重試窗口小於 0.5 秒且不重設原期限。每次重試記錄 journal，最後失敗仍拋原錯誤。此決策已實作並驗證，不再列第 3 節。
11. **2026-11-07 PR #1 第 4 步的新完成標準（優先於本檔歷史與原全綠要求）**：目前版不得比乾淨 050f969 副本多出任何新的 integration 失敗，須完整執行並逐一比對 Node／Python 失敗清單。050f969 原本就失敗的測試盡量在 11/7 結束前修好；未修完者列第 5 節「既有失敗清單」與基準實際狀態，不阻擋 PR #1。達成後執行第 4.5、5 步並 commit；第 6 步 AOCI 可延後，不阻擋 PR #2。其他驗證／隔離／golden 標準不變。

---

## 1. PR 進度總表

| PR | 內容 | 狀態 | 分支 | 最後更新 |
| --- | --- | --- | --- | --- |
| 1 | 修復 050f969 回歸、golden 安全網、決策寫入 PROJECT_RULES | **完成：使用者驗收通過，已合併主線；第6步AOCI保留待辦** | `lane_edition`（來源 `codex/pr1-regression-baseline`） | 2026-11-07 Codex |
| 2a | **側欄目標選擇改善**（字母排序、多選累加、批次範圍連動、目標清單匯出入）。規格：`docs/側欄目標選擇改善規格_2026_11_07.md` | **完成：使用者驗收通過，已合併主線並 push** | `lane_edition`（來源 `pr/02a-target-selection`） | 2026-11-08 Antigravity |
| 2 | 模型篩選工具與評估集 | **完成：使用者驗收通過，已合併主線並 push** | `lane_edition`（來源 `pr/02-model-screening`） | 2026-11-08 Antigravity |
| 3 | 成功分層與批次失敗彙總 | 已驗收並合併至主線（5fc43b6） | `lane_edition` | 2026-11-12 使用者確認 |
| 4 | 測試範圍預設排除備份與副本 | 延後（使用者 11/08 決定） | | |
| 5 | case-table-v1 結構與驗證 | **完成：使用者驗收（11/09 22:15），已合併主線（`29b4c9d`）** | `lane_edition` | 2026-11-09 監督 |
| 6 | 設定分流、Analyst-情境提示、UI 設定 | **完成：使用者驗收（11/09 22:15），已合併主線（`674dab1`）** | `lane_edition` | 2026-11-09 監督 |
| 7 | Capture run、列轉測試、逐方法執行、Bug Fixer 單列修正 | **完成：使用者驗收（11/09 22:15），已合併主線（`a52900f`）** | `lane_edition` | 2026-11-09 監督 |
| 8 | **規格預測**（規格來源、Analyst-規格、比對分級、規格不符報告） | **完成：使用者驗收（11/09 22:15），已合併主線（`8126f94`）** | `lane_edition` | 2026-11-09 監督 |
| 9 | Reviewer 改審案例表 | PR #17 階段 2 已移植，待四階段一次驗收 | `pr/09-case-table-review`（e90c1e5） | 2026-11-12 Codex |
| 10 | Quality Analyst 存活突變轉案例列 | 已驗收並合併至主線（5fc43b6） | `lane_edition` | 2026-11-12 使用者確認 |
| 11 | 需求涵蓋表與設計疑點 | PR #17 階段 1 已移植，待四階段一次驗收 | `pr/11-requirements-coverage`（87c18ea） | 2026-11-12 Codex |
| 12a | 評估紀錄與一般 LLM 對照組 | 已驗收並合併至主線（5fc43b6） | `lane_edition` | 2026-11-12 使用者確認 |
| 12b | 埋 bug 評估 | 已驗收並合併至主線（5fc43b6） | `lane_edition` | 2026-11-12 使用者確認 |
| 13 | 側欄精簡與進階設定收合 | 已驗收並合併至主線（5fc43b6） | `lane_edition` | 2026-11-12 使用者確認 |
| 13b | 側欄重排、demo 與 v2 測試重點 | 已驗收合併主線（b1963eb） | `lane_edition` | 2026-11-14 核對 Git |
| 14 | 真實歷史 bug 候選與 10 個已轉換案例 | PR #17 階段 4 已移植並補齊 hist_09／hist_10，待四階段一次驗收 | `pr/14-historical-bugs`（9b65391） | 2026-11-16 Antigravity |
| 15 | v2 setup 守門與失敗收尾 | 已驗收合併主線（89be1ce） | `lane_edition` | 2026-11-14 核對 Git |
| 15b | runner 診斷、v2 請求設定紀錄、demo thinking | 已驗收合併主線（1cdae96） | `lane_edition` | 2026-11-15 核對 Git |
| 16 | v2 短檔名、批次路徑診斷、對照組預檢 | 已合併至本次基底 2581ec6（Git 祖先核對） | `lane_edition` | 2026-11-16 Codex |
| 17 | 移植 #11／#9／#14 與 v2 高品質層 | 已驗收合併主線（06e3e85） | `lane_edition` | 2026-11-17 核對 Git |
| 18 | 修主線 7 個未列管整合失敗、v2 單列修正、存活突變與 setup 提示補強、已核准提示詞措辭修訂 | **可送驗收**：11/18 過夜 Windows 驗證 golden v1 11/11、v2 5/5（A/B 各 3 次全過），integration 只剩既有 14 個（＋3 父）、HEAD 專屬失敗 0、階段 0 的 7 個全過；未合併、未 push | `pr/18-v2-prompt-fixes`（基底 06e3e85） | 2026-11-17 Claude Code |
| 19 | 目標清單匯入路徑、開始測試不再隱性跑整個資料夾、單檔勾選、全部清空 | 實作完成；VM 非正式驗證通過，**待使用者 Windows 執行 `log\pr19-windows-verify.cmd`**；未合併、未 push | `pr/19-target-selection`（基底 a16a925） | 2026-11-18 Claude Code |
| 21 | 429／503 退避加長（Retry-After、5／10／20 秒、最多 4 次）、v2 規格預測與其他選用模型請求失敗只影響該列或該輪 | **已驗收並合併至主線（1001e7f）** | `lane_edition` | 2026-11-21 Claude Code |
| 22 | 常見遺忘邊界清單、docstring 範例、關係比對與逐列偵測評估 | 已合併主線（`28224f9`，為目前基底祖先），歷史階段記錄保留於下方 | `lane_edition` | 2026-11-25 Codex 核對 Git |
| 23 | 固定 20 種 SStuB 模式、受控差異與規格二選一 | 使用者核准本機合併，`b5edbc5` 已以 `dab047d` 合併主線；未 push | `lane_edition` | 2026-11-25 Codex |
| 24 | 擴充輸入、呼叫／靜態檢查、防護候選 | 已合併主線（`f5ad845`）；本輪補齊原先缺少的中英文側欄設定 | `lane_edition`／介面補充在 PR23 | 2026-11-25 Codex 核對 Git |
| 25 | 可疑列優先判定與共享二選一預算 | 實作及驗證完成，可送驗收；既有失敗保留，新增回歸 0。僅本機提交，未合併／push | `pr/25-suspicious-first`（基底 `dab047d`） | 2026-11-26 Codex |
| 20 | 結果資料夾流水號、舊結果相容讀取 | 完成，Windows 指定回歸通過，待使用者驗收；未合併／push | `pr/20-readable-folders`（基底 6961ceb） | 2026-11-19 Codex |
| 30 | 突變計分 mutation-score-v2、v1 品質政策 v2、離線重算、超過 64 檔分組規劃 | Windows 完整 Node 2161／Python 1083，相對 92ea9cf 逐案新增失敗 0；原 38 Node fail、2 Python Git error 保留；golden 只差核准政策 14 處，v2 零差異；待使用者驗收，不合併、不 push | `pr/30-mutation-scoring`（補修 bc0014e、ad35599，結報本分支 HEAD） | 2026-11-30 Codex |
| 31 | 報告重寫（報告.md、batch_summary v2、final_report 結論先行） | Windows Node 2170／Python 1083，相對 PR30 逐案新增失敗 0；golden v1 5／v2 11 份零差異，既有 38 Node fail 與 2 Python Git error 保留；待使用者驗收，未合併、未 push | `pr/31-readable-reports`（原基底 0eeb7b4，已整合 PR30 Windows 補修；結報以本分支 HEAD 為準） | 2026-11-30 Codex |
| 33 | 多行字串輸入與安全拒絕摘錄 | Windows 完整 Node／Python 逐案新增失敗 0；17 golden 全過、既有 16 零差異；未合併／push | `pr/33-multiline-inputs`（實跑 c6ced1d） | 2026-11-30 Codex |

評估集以架構文件 6.1 節為準：BMI、add、markupsafe、validators、learn-python、bottle、車輛管理主程式（排除副本與 `old backup/`）。

---

## 2. PR #25c 收尾（最新）

- 第 1 項完成：`sstub_candidates.py` 預設 200，去重後依模式輪流取；TS 呼叫與數量檢查 200，guard 12。候選 Python 12／12、隔離差異 6／6、相關 Node 31／31、型別通過。`log/pr25c-item1-*` 留證。
- 第 2 項先實跑提案並核對白名單欄位，禁止改寫其他 golden；`32cc7fb` 的 QA auto 與 22 處既有差異保留。第 3 項確認迴圈、第 4 項指定 BMI 示範及最終全量接續。
- 使用者補充核准三份開啟 bugPatterns 的 golden（bmi-bug-patterns／bmi-suspicious-first／bmi-comment-spec），僅候選統計與 finding rowId／候選編號／differingRows 可變；判決、請求、測資、測試檔、突變分數須相同。已加入錄製白名單與非白名單差異停止檢查，正用 UPDATE_CASE_TABLE_GOLDEN=1 實跑。
- 第 3 項完成：確認需求已讀取，測試因預設 suspicious-first 不對普通 Analyst 列值預測而失敗。第二與第三次同選 all-rows，所有既有斷言保留，完整端到端及相關路由 31／31 通過。另修確認清單讀取正式 finding 的 decision=alternative-supported，保留舊 verdict schema；pattern-fix 建議修正新增回歸。
- 之前 PR25b 的 Node 全量仍在跑，使用編譯好的 out；本輪相關測試先從來源記憶體編譯，避免改寫該輪 out。之後須以 PR25c 最終來源再跑完整驗證。

### PR #25b 已驗收歷史

- 分支 `pr/25b-followup`，基底 `6919ae2`；主線與 PR26 worktree 都不操作。
- 第 1 項：`oracleRouting.ts:planPatternComparisons` 依每個候選的不同列數、目錄 rank 排序，選列按 Analyst／docstring／其他情境／變化列及同類原序；每候選與該列合併候選共用一次判定，跨補列記憶已消耗的候選 ID。`patternSource.ts` 保留合併候選的真實來源，finding 新增 `differingRows`。不把單列合併當作所有輸入上的全域等價。
- 第 1 項單元 25 案通過；正式 related 入口（3 個 Node 檔）28/28 通過，包含真實 Python／coverage／builtin 突變（log/pr25b-item1-related-final.txt）。本項獨立本機提交；PR26 的草稿功能使舊 Oracle 專項多一次請求，該專項明確設定 `specDrafts: 'off'`，PR26 產品行為不改。
- 第 2 項完成：連續比較逐鏈運算子與左右運算元的單點候選，原行 token 改寫保留註解／Unicode／CRLF。候選 11 案、真實隔離差異 6 案通過（`log/pr25b-item2-{python,differential}.txt`）。未改其他候選規則、排序或 limit；第 3～4 項依序接續。
- 第 3 項完成：註解靜態篩選／600 字上限、`commentSpec` 全接線、三組原提示逐字比對、投票來源／註解列標記與報告、排除註解偵測指標、PR26 草稿篩選判斷。Node 36／36、既有相關 9／9、facts Python 9／9、評估 Python 17／17、型別／相關 lint／Webview 通過；新 `bmi-comment-spec` golden 真實 coverage／builtin 量測通過。`log/pr25b-item3-*` 留證。
- 第 4 項完成：Quality Analyst 真實雙觀測後，suspicious-first 直接比較原版／突變體結果，`mutant-pairwise` 不占 16 組預算；替代勝出產生獨立差異測試及碼差建議並接 PR26 確認清單。原版／無規格／all-rows 保留原品質採納流程。Node 29／29，真實 Python／coverage／builtin 四條整合路徑 4／4（`log/pr25b-item4-*`），未改其他角色提示或迴圈限制。
- 側欄與 PR26 回歸 21 通過、1 個端到端測試在「confirmed requirements 應產生 You predict 請求」斷言失敗；`6919ae2` 同案已重現相同失敗（`log/pr25b-base-pr26.txt`），本次未改該測試或放寬裁判。
- `bmi-suspicious-first` 的 QA 開啟已獲核准：模型請求 49→52、列數 27→30，新增 C28～C30 均 capture-failed／survivor-row-indistinguishable，actual／expected／oracleStatus／testMethod 皆 null。另有第 1／2 項的 17 處 finding 選列及統計差異，共 22 處；原有測資、測試檔、判決值、突變計數／分數不變。逐欄差異寫入獨立 golden commit，另保留第 1／2 項實際提交的重播快照；四路徑整合另驗真正可區分的 mutant-pairwise。
- QA golden 更新後已重跑 1／1 通過，型別／相關 lint 通過（`log/pr25b-golden-qa-{final,types,lint}.txt`）。完整 Node 驗證在此 fixture 核准前開始，須在最終結報區分該次全量與這次針對最終 golden 的重驗。
- 舊 8 golden 要求零差異；實測 `bmi-bug-patterns` 因第 2 項候選增加，只有 `distinguishableCandidates:46→47`、`unjudgedGroups:48→50`，與「不得停用新功能」衝突，已向使用者提出具體裁決，尚未修改此 golden。`bmi-suspicious-first` 只能因第 1／2／4 項改變且獨立提交差異清單。完整驗證以獨立 `6919ae2` checkout 比對，背景日誌 `D:\read\專題\test\b25b-base-1126\log\pr25b-base-full.txt`；此路徑僅供本機紀錄，不是測試依賴。

## 2. PR #25 可疑列優先與請求統計（歷史）

- **基底／分支**：`dab047d`／`pr/25-suspicious-first`；本機提交後等待使用者驗收，不 push。
- **實作**：`oracleRouting.ts` 依 SStuB／guard 差異、單票關係、單票值預測分流；`patternSource.ts` 共用候選快取與來源綁定差異工具；`pairwiseVoting.ts` 共用既有提示與 A/B/A，任何原版票即停。16 組預算、同列同結果去重與關係 12 列上限都跨補測共用；新路由不產生 `prediction-unstable`。`all-rows` 保留 PR23 行為。
- **可追溯性**：`pattern_findings.json` 保存三種來源與各票規格依據、具體未判組數；未詢問的關係／值預測列另列，避免捏造未知替代組數。`modelRequestSteps.ts` 的九類請求計數寫入結果與報告；評估平均值相容舊總數，缺少紀錄標未知。介面雙語、設定保存及執行中拒絕變更已接妥。
- **規則與數據**：見 `docs/可疑列優先流程.md`。固定回覆 BMI 40→17 次請求、玩具模組 37→21 次，結果及實測分數相同。BMI 60% 行、50/96 突變；玩具模組 100% 行、2/3 突變，皆 usable，非 quality-passed。新 golden 啟用 spec／bugPatterns／edge／extended／callChecks，27 列、96 個 builtin 突變實跑、63 個 killed；既有 golden 不改。
- **解讀與範圍**：第三來源依規格原文排除 Analyst 與 docstring 列，變化列只走關係路徑。提示詞與 `mutation_operators_v3.py` 零變更；不修改規劃文件、`.codex/`、`.aoci/` 或正式 AOCI 索引。沒有呼叫真實模型，不能將固定回覆結果當成小模型／DGX／實驗室泛化驗收。
- **正式相關驗證（2026-11-26）**：`npm run test:related` 實跑 6 個 Node 檔、4 個 Python 檔，Node **39/39**、Python **33/33** 通過，沒有跳過。包含三種路由來源、64 種三票組合等價性、16 組共享預算、guard 排序、單票／未知比較、無獨立規格分流、持久化、介面、統計、防洩題與真實 Python／coverage／突變。BMI／玩具對照及無規格函式都實際執行；不是只列出測試計畫。
- **完整驗證**：`npm run test:full` 完成 316 個 Node 檔，**2,032 案：2,012 通過、18 失敗、2 跳過**，入口退出 1。18 個失敗是下表原有的 15 個葉測試及 3 個父案例；與 `dab047d` 獨立基線逐案比對，失敗清單與葉測試的 code／actual／expected／operator 全相同，**新增失敗 0**。入口因既有 Node 失敗停止後續步驟，因此另行實跑全部 73 個 Python 檔：**1,032 案，2 個既有錯誤、6 跳過**；基線 **1,030 案，同樣 2 錯誤、6 跳過**，本次新增的 2 個平均值測試通過。
- **驗證順序與限制**：完整測試啟動後的最小補修（無規格分流、未知比較及持久化／介面回歸）以正式 related 入口重新編譯重驗；上列完整與相關數字分列，不宣稱全量入口全通過。v2 golden **9/9**（舊 8＋新 1）及 v1 golden 的五條公開命令路徑與正規化測試通過；既有 golden 零差異。TypeScript、lint、生產建置、Webview 語法、差異格式、追蹤檔及歷史密鑰掃描通過。未執行另外的 VS Code／Mocha 宿主套件或真實模型驗收。
- **原始證據**：忽略追蹤的本機日誌 `log/pr25-full-verification.txt`、`pr25-python-full.txt`、`pr25-final-related.txt`、`pr25-failure-comparison.json`、`pr25-failure-diagnostics.json` 與 `pr25-routing-{bmi,toy}.json`。基線完整 Python 與指定 Node 日誌在基線 checkout 的 `log/`。工作樹、提示與保護資產零差異檢查另於提交前執行；本次提交可用 `git show --stat HEAD` 檢閱。
- **基線**：獨立 `dab047d` checkout 在 `D:\read\專題\test\b25-base-1125`（僅本機驗證資產，不可作測試依賴）。本輪重跑既有失敗的 10 個 Node 測試檔；前輪 `f5ad845` 的既有失敗證據仍保留，不覆寫。
- **AOCI 待辦**：本次壓縮恢復後已載入 14 塊、373 條完整內容，但交付確認未成立；第二次確認遭自動審核拒絕，理由為先前狀態 deferred／invalid、host delivery incomplete，不能直接重送。已停止該確認操作，依原始碼與測試繼續工作，未宣稱當前系統認知已通過校驗。依 PR 範圍不執行維護寫入；正式索引與目前來源差異仍待獨立授權工作處理。

### PR25 基線失敗清單

`dab047d` 的 Node 指定基線：10 檔、40 案，22 通過、18 失敗；其中 15 個葉測試與 3 個父案例。這些既有失敗不在 PR25 擴充範圍內，未放寬 assertion 或品質政策。

| 測試檔 | 葉測試失敗項目 |
| --- | --- |
| `bmiFocusedExpansionIntegration.test.ts` | 真實 Mutatest 種子＋補測；修改已通過種子時應提早拒絕（2 案） |
| `bmiPreservationIntegration.test.ts` | Reviewer 修復／Tier 回退保留精確斷言 |
| `mutationImprovementIntegration.test.ts` | AI 邊界改善、回退歷程與各輪突變批准 |
| `numericSkillIntegration.test.ts` | AI 種子修訂及審查後真實突變 |
| `parameterFixturePipelineIntegration.test.ts` | 物件缺口觀測、補測、實跑與突變 |
| `reviewerDemoIntegration.test.ts` | 無效審查阻擋及品質 finding 後新批准 |
| `roleOrchestratorIntegration.test.ts` | 量測品質交給 Writer 並以 Python 突變驗改善 |
| `stopPolicy.test.ts` | `HTTP retries and exhausted HTTP transport do not charge the model failure allowance`；既有案例仍預期 3 次，現行暫時性 HTTP 政策執行 4 次 |
| `writerOutputRecoveryIntegration.test.ts` | `repeat-length`、`measured-too-slow`、`qualification-consumed-retry`（3 案） |
| `writerRevisionOutputIntegration.test.ts` | `stop`、`length`、`multi-finding`（3 案） |

Python 原有 Git 整合錯誤：`SecretScanTests.test_scans_the_current_tracked_worktree_without_relaxing_global_git_policy`、`HistoricalBugMiningTests.test_real_git_history_filters_messages_files_format_and_optimization`。完整套件中呼叫 Git 失敗；獨立工作樹／歷史密鑰掃描通過，未改 Git 全域政策。

## 2. PR #23 SStuB 候選與規格二選一（歷史）

- Agent：Codex，Windows 原生。基底／HEAD 起點 `f5ad845`，保留原有六份未追蹤 PR23 草稿後續修，沒有 reset／clean／覆蓋既有修改。原 PR24 內容已合併，只補設定介面。
- 接點：`runRowStage.ts` 新增整批 capture 後的 `decideCapturedRows`；`bugPatterns.ts` 先沿用原值預測，再一次生成前 60 個來源候選、同程序差異執行、以三票規格二選一更新判定。關閉或無規格時走原逐列路徑。coverage／存活突變補列重用同一 session 的 12 組額度，不重置。
- 安全與身分：候選只修改精確函式本體；UTF-8 byte splice 保留 Unicode、CRLF、分號同列與非目標來源，AST 相同候選先排序再去重。差異執行重新核來源 hash、本體外 AST、setup 與 mock，還原模組註冊；雜訊／guard／timeout 不交模型。不採用 provider 完整回應或應用 stdout 作裁判證據。
- 判定與報告：候選 ≥2／觀察 0 才採候選；穩定 matched 衝突改 needs-review，既有 mismatch 不改；觀察 ≥2／候選 0 可確認但不消除獨立疑點。`pattern_findings.json` 記每票 basis、A/B 身分與原／新狀態，建議只存 hash 綁定最小 edit／行 before-after；不修改受測專案。`pattern-fix` 列只進 `test_spec_mismatch.py`，正常列繼續真實 unittest／coverage／突變。
- PR24 補齊：`extendedVariants`、`callChecks`、`staticChecks` 與 PR23 `bugPatterns` 均有中英文 auto/off 選單及執行中防變更。完整驗證另發現 `evaluate_static_detection` 以套件匯入時找不到 `static_bug_checks`，基底 `f5ad845` 同樣失敗；改依套件／獨立腳本模式選相對／絕對匯入，新增兩模式回歸。PR24 的 `guard_candidates.py` 尚未接入，依規格留給 PR25；突變引擎檔案不動。
- 模式明細與部分支援原因：[bug模式資料庫說明.md](bug模式資料庫說明.md)。PR23 提示全文只新增於 [v2_提示詞_待審.md](v2_提示詞_待審.md) 結尾；既有內容經位元組核對不變。
- 驗證入口：新測試追加到既有完整 Python 清單後，盤點為 73 份。`verificationRunner.test.ts` 同步新增三份測試的明確清單與計數，原始 49 份順序雜湊維持原值，仍檢查 fast／integration 無交集且完整聯集；沒有移除或跳過既有回歸。
- 新增回歸：Python 候選 9 案、差異執行 6 案、exact-fix 評估／套件匯入 2 案；Node 二選一規則／工具 DTO 共 5 案、設定開關與玩具錯版／乾淨版真實執行整合共 2 案、防洩題掃描與中英文設定介面各 1 案；另新增 `bmi-bug-patterns.json` 固定回覆 golden。既有 oracle 案例明確維持 bugPatterns=off，以隔離原有測試範圍。模型第二票失敗時保留第一票的已知計數，但不採用不完整組的判定。差異工具的模組名稱／helper 搜尋優先序須與 capture 相同，新增巢狀套件與同名 helper 的真實 capture 對照保護。
- 驗證結果如下；完整原始日誌放 `log/`，不提交。**沒有宣稱 `test:full` 單次全綠，也沒有宣稱實驗室模型已通過。**

| 範圍 | 結果與限制 | 日誌 |
| --- | --- | --- |
| `npm run test:full` | 已啟動 check-types／lint／compile 與全量 Node；程序在 `shortOutputPaths` 段停止，沒有最終摘要／可核對 exit code。保留原始紀錄，再從該完整檔案起補跑；原序列前 228 份＋補跑 86 份＝314 份 Node 來源檔覆蓋，不能把原命令稱為完整通過 | `pr23-full-verification.txt`、`pr23-node-recovery.json`、`pr23-node-remainder.txt` |
| Node 原始失敗與基底比對 | 累積原始 22 個失敗（含父測試）：基底同名失敗 19 個，另有本輪初稿 3 個。後續修好並重驗通過 4 個（PR24 套件匯入、初稿 golden 順序、兩個清單計數案例），剩 **15 個既有案例＋3 個父測試**；新增未解決回歸 **0**。不比較為同一根因，只核對同名案例；基底為獨立 `f5ad845` 副本實跑 | `pr23-failure-comparison.json`；基底 `pr23-base-known-failures.txt`、`pr23-base-analysis-output.txt`、`pr23-base-stop-policy.txt` |
| 完整 Python（73 份；兩輪） | 每輪 1028 案、2 errors、6 skipped；基底 70 份／1013 案同樣 2 errors、6 skipped。兩者都是 Git 測試；單跑 7 案通過，載入完整模組後單跑也通過且環境鍵沒有改變，真正順序根因待查。最後新增／補強的 17 案另已全過，不把全量錯誤抹去 | `pr23-python-full.txt`、`pr23-python-full-recheck.txt`、基底 `pr23-base-python-full.txt`、`pr23-python-git-recheck.txt`、`pr23-python-import-order.txt` |
| 正式 related（本次產品與介面） | Node 22/22、Python 31/31；涵蓋最後的來源身分、setup／mock／async、開關、錯版／乾淨版、部分票數、工具失敗、防洩題及 PR24 評估器 | `pr23-final-related-official.txt` |
| 驗證入口清單補強 | Node 16/16；原 49 份順序雜湊不變，新增 3 份明確列入清單與完整入口。正式編譯入口另驗 | `pr23-verification-runner-fixed.txt`、`pr23-verification-runner-official.txt` |
| Golden | v1 11/11（含五個 public-command 情境與正規化）；既有 v2 七份全過。本輪新增 `bmi-bug-patterns.json` 最後單跑通過。新檔初稿在排序修正前記錄，只有 12 組中四處 rowId 順序變動，票數、判定、測試、突變數／分數皆相同；只修這個新檔的初始快照，HEAD 原有 golden 全數零修改 | `pr23-full-verification.txt`、`pr23-new-golden-order.json`、`pr23-new-golden-final.txt` |
| 靜態與交付 | check-types、lint、Webview syntax、production esbuild、tracked worktree／reachable history 密鑰掃描、`git diff --check` 通過；PR23／24 防洩題測試均 0 命中。`mutation_operators_v3.py`、既有提示位元組及 `.codex/`／正式 `.aoci/` 版本控制檔案無差異 | 命令結果與上述 related 日誌 |

- **BMI 固定回覆示範**：`log/pr23-bmi-demo-aOLhT3/summary.json` 與其 `pattern_findings.json`。候選 **60**、有可區分行為 **46**、判 **12** 組、預算已用完、未判 **48** 組；三票都刻意回 `unspecified`，所以 12 組均 inconclusive，沒有新 mismatch。總共 **43 次假模型請求**（1 情境＋6 值預測＋36 二選一），真實隔離測試保留兩個正常案例；builtin 突變 **57/96＝59.375%**，狀態 `usable`。不是完整品質通過，更不是實際小模型準確率。
- **新列管的既有失敗**：`stopPolicy.test.ts` 的 HTTP 重試案例在基底同樣 `4 !== 3`。測試指定 `maxAttempts:3`，目前 helper 對 429／503 執行四次；本輪不擅改 PR21 政策或放寬測試。其餘 14 個案例／3 個父測試維持第 5 節歷史清單。
- 限制：Python trace 只能搶占 Python 步驟；C 呼叫由 120 秒工具期限／更短原 target 期限終止整個程序，超時不可當完成。固定回覆不是實際小模型準確率；真實 gpt-oss／Codellama／DGX 驗收未跑。
- 下一步：PR23 本機提交後交使用者驗收；獲准合併 `lane_edition` 後才建立 `pr/25-suspicious-first`。不 push。

---

## 2. PR #22 常見遺忘邊界清單、docstring 範例與關係比對（歷史）

- Agent：Antigravity（Windows 原生）；起點 `lane_edition = 1001e7f`，分支 `pr/22-edge-variants`。無 AOCI MCP，待辦見第 4 節。不合併、不 push、不碰 `main`、不改計畫文件／v1／既有 golden／`eval/historical_bugs`／`eval/seeded_bugs`／`eval/eval_screening` 既有內容。
- [x] **階段 1：常見遺忘邊界清單**：
  - 新增 `python_scripts/case_variants.py` 與 `src/pipeline/caseTable/caseVariants.ts`；依 `status === 'proposed'` 且非 `needsSetup` 之既有列參數字面值與 `facts`（參數預設值、型別註記、分支條件常數）產生變化列（`category: 'edge-variant'`、`origin: 'variant'`、記錄 `parentRowId` 與 `operator`）。
  - 涵蓋字串（`\n`、前後空白、`swapcase`、`upper`、`lower`、`ſ`/`K` 同形字元、空字串、混用分隔符）、`bytes→bytearray(...)`、任一位置／關鍵字參數 `None`、數字分支常數 `c-1`/`c`/`c+1`（float 用相對 `±1e-9`）與 `0`/`-1`、有預設值參數明確傳入預設值與布林反向。去重後依算子優先順序輪流涵蓋不同參數，每個目標上限 16 列。
  - `case_row_validator.py` 與 `case_capture_runner.py` 安全支援 `bytearray(...)` 字面值；`caseTable.ts`／`caseTableStore.ts`／`caseTable.test.ts` 同步新增與驗證 `edge-variant`、`variant`、`parentRowId`、`operator`。
  - 新增設定 `llmUnitTest.edgeVariants`（`auto | off`，預設 `auto`）與進階設定側欄中英文選單；於 `docs/v2_邊界變化算子說明.md` 記錄各算子對應的常見錯誤類型與通用測試原則。
  - 階段 1 驗證（Windows 原生）：`check-types`、`lint`、`test:webview`、`compile` 均 exit 0；`test:fast` Node 833/833、Python 54/54；`test:related`（`caseTable`、`caseVariants`、`sidebarSimplification`、`verificationRunner`、`test_case_variants`）Node 76/76、Python 8/8；`test:golden` v1 11/11、v2 5/5 零差異（既有 5 份 v2 golden 明確 `edgeVariants: 'off'`）；`test:python` 992 tests OK（skipped=4）＋歷史秘密掃描通過。

---

## 2. PR #21 供應商暫時性錯誤與選用模型請求失敗（歷史）

- Agent：Claude Code。shell 是使用者筆電上的 Linux VM（Python 3.10），以下驗證為 VM 非正式結果；沒有 AOCI MCP，待辦見第 4 節。分支 `pr/21-transient-model-failures` 從 `lane_edition` 6961ceb 開立；一個 commit，未合併、未 push。未改 v1／v2 提示詞、通過標準、停止條件，golden 未更新。
- 修改檔：`src/llm/connectionTimeout.ts`、`src/orchestrator.ts`（生成請求傳入 signal 與剩餘時間）、`src/ui/SidebarProvider.ts`（模型資格探測傳入 signal）、`src/pipeline/caseTable/{optionalModelFailure(新),oracleDecision,reviewCaseTable,runRowStage,runCaseTablePipeline}.ts`；測試 `src/test/{connectionTimeout,caseSpecOracleIntegration,caseRowStageIntegration,caseTableOptionalFailure(新)}.test.ts`。

### 做法
- 重試：只有 429／503 走長退避。Retry-After（秒數或 HTTP 日期，上限 60 秒）優先；否則 5／10／20 秒乘原抖動（0.5～1 倍），最多 4 次（呼叫端只允許 1 次時維持 1 次）。等待用 AbortSignal 可中斷；退避超過「請求剩餘時間與目標預算剩餘時間的較小值」就不等，直接以最後一次結果結束（不延長預算）。每次重試照舊經 `onRetry` 記錄，`maxAttempts` 報 4。其他狀態碼與網路錯誤維持 750ms 起跳、最多 3 次。
- 共用判斷 `optionalModelRequestFailure`：AnalysisStageError 且類別為 model-api／model-format／timeout、非 `target-budget` 階段、未取消時才算「選用請求失敗」；原因碼取 diagnostic.reasonCode，否則 `http-<狀態碼>`，再否則類別名。PR 617fcfb 的審查失敗判斷改用同一函式（順帶修正：目標期限到期的 timeout 不再被審查步驟吞掉）。
- 規格預測：某列任一次預測請求失敗 → 該列沒有規格判斷、以觀測值寫入（observed-unconfirmed），記錄原因，其他列照常比對。

### 第 3 項檢查結果（其他選用步驟）
| 步驟 | 修改前 | 修改後 |
| --- | --- | --- |
| 前置設定（主列與存活突變列的 writer-row-setup） | 請求失敗沒有 try，整個目標 failed | 該列 `capture-failed`（`setup-request-failed`）；存活突變輪另計一次無改善 |
| 單列修正（bug-fixer-row，主列與存活突變列） | 請求失敗沒有 try，整個目標 failed | 停止該列修正，該列保持原失敗狀態 |
| 存活突變 Quality Analyst | catch 全吞，連取消與預算錯誤也吞掉 | 只有模型類失敗算該輪無改善；取消、預算、非模型錯誤照舊中止 |
| 覆蓋率優先的補充情境請求（analyst-scenario 第二次） | 請求失敗整個目標 failed | 不加補充列，保留既有列繼續 |
| 案例表審查（617fcfb 已處理） | 已只影響審查 | 改用共用判斷，不再吞目標期限 timeout |
- 以上皆記錄於 `v2_result.json` 的 `optionalModelFailures`（count、reasonCodes、rows）與 `final_report.md` 一行；規格預測另記於 `specOracle.requestFailures`（count、reasonCodes、rowIds）。

### 驗證（VM 非正式，2026-11-20）
- check-types、lint 通過；test:fast 769/775，失敗 6 個皆為既有 VM 專屬基準失敗（突變逾時校準、runner/TS wire contract、Python/TS 評估一致、AST float/string、AST container-name、formal roles wire contract）。
- related（connectionTimeout、cloudApi、caseSpecOracle、caseTable*、runnerDiagnostics、reviewFailureAndThinking，加跑 caseRowStageIntegration）：因 VM 單次 180 秒限制分三組直接跑，86＋24＋6＝116/116 通過。
- v2 golden 5/5，`test/fixtures` 無變動。v1 golden 與 compile（win32 esbuild）在 VM 無法驗證，**待使用者在 Windows 執行 `log\pr21-windows-verify.cmd`**。
- **Windows 原生驗證（使用者執行 `log\pr21-windows-verify.cmd`，2026-11-20 23:57～11-21 00:21，HEAD af5601b，程式同本 commit）**：check-types、lint exit 0；test:fast Node 833/833、Python 54 OK；test:related（14 個 Node 檔）121/121；test:golden v1 11/11、v2 5/5；compile（esbuild）完成。全部 exit 0。
- 覆蓋率補充情境請求失敗的處理沒有專屬測試（需覆蓋率實測情境），僅經型別檢查與既有 testFocus／golden 回歸。
## 2. PR #20 結果資料夾流水號（最新）

- Agent：Codex；Windows 原生，非 VM。起點 6961ceb，工作區乾淨；CodeGraph 可用，無 AOCI MCP，未呼叫，待辦見第 4 節。分支 `pr/20-readable-folders`，不合併、不 push、不碰 main。
- 已實作：來源名稱 `<label>`／`<label>_2`，身分相同重用；目標 `<label>`／`<label>_2` 每次保留新結果。source.json／target.json 的身分與 hash 欄位、wx 保護、批次根名稱及路徑上限不變。
- 預檢保留 25／29 字資料夾的保守餘裕（原 `_00000000` 僅為估算佔位），不放寬 240／250 字上限與 60 字暫存餘裕；僅更新註解說明。
- 命名例：`bmi_8a865efd/calculate_bmi_251fb5b9` → `bmi/calculate_bmi`；同目標重跑為 `bmi/calculate_bmi_2`，同名異來源為 `bmi_2/calculate_bmi`；批次根仍保留原本的 `__run2`。
- 讀取端：結果卡片沿用明確 reportPath，eval_aggregate／eval_seeded_bugs 沿用 manifest.reportDirectory，無須改產品程式；新增新／舊雜湊目錄的回歸。既有歷史 fixture 路徑、sourceKeyHash 身分斷言及預檢估算斷言保持原樣，沒有既有資料夾雜湊格式斷言需要放寬或刪除。
- 固定回覆歷史批次：prepare 10 份 bug，實跑 10 個目標並經 BatchJournal 完成 report verification；來源資料夾為 validators_basic（到 _6，共 6 份）、validators_utils（1 份）、bottle_utils（到 _3，共 3 份）；analyze evaluatedBugs=10、missing-target-run=0。此命名測試明確設 specOracle／qualityAnalyst／caseTableReview=off；產品預設與既有功能開啟的 golden 配置未變。這是固定回覆／隔離執行回歸，不是真實模型驗收。

### 驗證（本輪全部 Windows 原生，非 VM）

| 指令 | 結果 | 日誌 |
| --- | --- | --- |
| `npm run check-types` | exit 0 | `log/pr20-types-windows.log` |
| `npm run lint` | exit 0 | `log/pr20-lint-windows.log` |
| `npm run test:related -- --node analysisOutput --node artifactPaths --node batchJournal --node batchPreflightJournal --node failureRecovery --node caseSetupGuardIntegration --node targetList --node shortOutputPaths --node sidebarDashboardReplay --python test_eval_aggregate --python test_eval_seeded_bugs` | Node 62/62；Python 22/22 | `log/pr20-related-final-windows.log` |
| `npm run test:fast`（含 Webview） | Node 826/826；Python 55/55；exit 0 | `log/pr20-fast-windows.log` |
| `npm run test:python` | 984 項，0 failure／error、4 skipped；歷史憑證掃描通過 | `log/pr20-python-windows.log` |
| `npm run test:golden` | v1 11/11、v2 5/5 | `log/pr20-golden-final-windows.log` |
| `npm run compile` | exit 0 | `log/pr20-compile-windows.log` |

- 首輪 related 為 Node 48/50，capture-timeout 的後續目標與 tf.py 碰撞情境回傳 failed／預期 usable；Python 未進入。相同案例單案重驗：新命名 2/2、以主線 6961ceb 原命名載入 2/2；最終完整相關清單通過如上。未修改測試斷言、逾時或產品判定，未確認首輪失敗根因。帶複製功能的早期診斷探針遇到 Node Windows 原生異常（3221226505），不冒充產品測試結果；有效對照改為只保存 JSON。
- Golden：初次 v1 比對 5 份預期名稱差異；先驗證替換已知資料夾名稱後，五份 JSON 與 actual 完全相等，其他差異 0。才在原位元組上作名稱替換，未開啟重錄。full 8 行、execution 4 行、writer-failure 4 行、stub 3 行、batch 15 行，共 34 行；逐行位置、替換及次數見 [PR20_GOLDEN_DIFF.md](PR20_GOLDEN_DIFF.md)。v2 快照零變動；未修改 golden 正規化或功能設定。
- 尚未驗證：真實模型、實驗室批次與完整 `test:integration`（本次未要求）。本輪沒有新增 B 類決策；不需使用者另決定。
- 下一步：使用者在 `pr/20-readable-folders` 驗收。唯一提交以本分支 HEAD 為準（`feat(pr20): use numbered result folders / 結果資料夾改用流水號`）；完成後停止，不合併、不 push。

---

## 2. PR #19 目標清單與開始測試的選取修正（歷史）

- Agent：Claude Code。shell 是使用者筆電上的 Linux VM（Python 3.10），以下驗證為 VM 非正式結果。沒有 AOCI MCP，待辦見第 4 節。分支 `pr/19-target-selection` 從 `lane_edition` a16a925 開立；未合併、未 push；未改 v1／v2 管線、提示詞、golden、orchestrator；未動 `.codex/`、`.aoci/`、計畫文件。中英文提示需求要求新增 3 個 i18n 鍵，所以另改了 `src/i18n/{en,zh-tw}.ts`。
- 修改檔：`src/pipeline/targetList.ts`、`src/ui/SidebarProvider.ts`、`src/ui/webviewContent.ts`、`src/i18n/{en,zh-tw}.ts`；測試 `src/test/{targetList,sidebarDashboardReplay,sidebarPreferences}.test.ts`。

### 做法

1. **匯入路徑**：`importTargetListFromJson` 新增 `{ sourceFile }`。每個項目先照舊以專案根目錄解析，檔案存在就沿用舊結果（舊清單結果完全相同）；不存在且有檔案位置時，改以 JSON 檔所在資料夾解析（允許 `..`），換算成相對專案根目錄的路徑；換算後在根目錄外為 invalid-path。`SidebarProvider` 從檔案匯入時傳入檔案位置，`rawJson` 不傳（維持相對根目錄）。
2. **開始測試**（只改 Webview，orchestrator 不動）：
   - 有清單：照清單跑（不變）。
   - 沒清單、選了單檔：全部勾選維持原單檔流程；部分勾選送 `startBatchAnalysis`（batchPath＝專案根目錄、targets＝勾選的函式）；一個都沒勾只提示。
   - 沒清單、沒選檔：不再送出不帶 targets 的批次請求（原本會觸發 orchestrator 的第二次範圍選擇並跑整個資料夾），改為提示先選檔、用「選擇批次測試來源」選範圍或載入清單。選範圍後清單即為明確目標，所以不需要另外的確認對話框。
   - 匯入結果為 0 個或有找不到的項目：開始按鈕下方新增 `run-block-reason` 顯示原因，按鈕 title 同步；按下只提示、不送出。手動加入、移除、重選範圍、全部清空或換專案時解除。
3. **全部清空**：清單、範圍候選、函式勾選、狀態文字或阻擋原因任一有內容就可按；按下清空清單、候選（離開範圍模式）、勾選、狀態文字、警告與阻擋原因，範圍說明恢復預設，並送出空的 `saveTargetList`。
4. 新增 i18n 鍵 `runBlockedImportIssue`、`runNeedsScope`、`runNoCheckedFunctions`（中英文）。

### 驗收對照（VM）

| 驗收 | 測試 | 結果 |
| --- | --- | --- |
| 子資料夾 targets.json 匯入數量 | targetList「PR19 a target list file in a subfolder resolves its paths from its own folder (hist/clean and hist/bugs)」：以 `eval_seeded_bugs.py prepare` 實際產生 hist；`clean/targets.json` **8 個**、`bugs/targets.json` **10 個**；rawJson 仍相對根目錄（0 個）；舊的根目錄相對清單結果相同；`..` 在根目錄內可用、根目錄外為 invalid-path。另在 SidebarProvider 既有測試加第 6 步（`filePath` 匯入子資料夾清單） | 通過 |
| 清單為 0 按開始不送出 | sidebarDashboardReplay「PR19: an empty or partly missing list, or no scope at all, never starts and the Start button shows why」 | 通過 |
| 單檔勾選 2 個函式 | 「PR19: a single file with two checked functions sends exactly those two targets; none checked does not start」 | 通過 |
| 全部清空 | 「PR19: Clear all is available while anything is shown and clears list, scope, checks, status and warnings」 | 通過 |

- **說明**：監督預期 hist\clean 為 10 個，但實際產生的 `clean/targets.json` 只有 8 個函式（hist_01／02 都是 `mac_address`、hist_04／05 都是 `iban`）；10 個的是 `bugs/targets.json`。兩者都已驗證。
- **既有測試的前提更新**：sidebarDashboardReplay 5 個測試與 sidebarPreferences 1 個測試原本以「只有專案路徑就按開始」觸發整個資料夾批次，這正是本 PR 要移除的隱性行為。改為先送一則明確範圍（`batchScopeSelected`），或在單檔那一輪先按全部清空；原有斷言一行未改。

### 驗證（VM 非正式）

| 項目 | 結果 | log |
| --- | --- | --- |
| check-types／lint／test:webview | exit 0 | `log/pr19-{types,lint,webview}-vm.log` |
| test:related（targetList、batchScope、batchScopeIntegration、sidebar* 9 檔、webviewContent、localization） | 101/102；唯一失敗是 targetList 的「batch execution with explicit target list…」，VM 的 Python 3.10 使同一目標重試 5 次，基底在 VM 也一樣（PR #18 已在 Windows 證實此測試通過） | `log/pr19-related-vm.log` |
| test:fast | Node 762/768，6 個失敗與 PR #18 記錄的 VM 平台項相同 | `log/pr19-fast-vm.log` |
| compile、完整 integration | 未跑（compile 需 Windows 版 esbuild；integration 依指示本次不跑） | — |

- **待使用者在 Windows 執行**：倉庫根目錄 `.\log\pr19-windows-verify.cmd`（check-types、lint、test:fast、上述 test:related、test:webview、compile），狀態在 `log/pr19-windows-status.txt`。

---

## 2. PR #18 主線既有失敗、v2 單列修正與提示詞修訂（歷史）

- Agent：Claude Code。本次 shell 是使用者筆電上的 **Linux VM（Python 3.10），不是 Windows 原生**；以下驗證都是 VM 非正式結果。沒有 AOCI MCP，未呼叫，待辦見第 4 節。分支 `pr/18-v2-prompt-fixes` 從 `lane_edition` 06e3e85 開立；未合併、未 push、未碰 main；未修改 `.codex/`、`.aoci/`、計畫文件、`eval/historical_bugs/`、`eval/seeded_bugs/`、`eval/eval_screening/`；v1 提示詞、預算、重試、停止條件、通過標準、預設值零變更；任何 golden 快照都沒有更新。
- 提交：階段 0 `a0e13a3`、階段 1 `b9e4369`、階段 2 `e1102eb`、階段 3 `daa43ed`、階段 4 `0663cbe`、階段 5 為本筆 docs commit（另含存活突變範例 args 改回原值的補正，見下）。

### 階段 0：主線 7 個未列管整合失敗

二分法：Webview 兩檔在 5fc43b6／89be1ce／b1963eb／1cdae96／9c7184b 逐點重跑（VM，純 Node），3 個失敗都從 **b1963eb（PR #13b）** 開始。其餘 4 個在 Linux 不會失敗（Linux 不做路徑長度阻擋），改用 PR #16 的估算函式以 Windows 規則、使用者 TEMP（`C:\Users\lane9\AppData\Local\Temp`，34 字）代入計算：失敗的正好是估算超過 250 字的批次，通過的都在 250 以下，來源是 **569e4b9（PR #16，合併於 9c7184b）** 新增的批次輸出路徑預檢。

| 失敗 | 來源 | 判斷 | 修法 |
| --- | --- | --- | --- |
| resultPresentation：result-card renderer keeps 100% neutral…（window is not defined） | PR #13b 新增 `window.toggleSpecMismatch = …` | 程式（腳本無 window 環境無法載入） | 改為 `if (typeof window !== 'undefined')` 才掛上；測試未加假 window，`sidebarSectionLayout` 的 `win.toggleSpecMismatch` 斷言照過 |
| webviewContent：dependency checks … beside the project selection | PR #13b 六區重排（11/12 驗收合併）把「檢查此專案相依」放進 ⑤ 進階設定 | 測試過時 | 斷言改為位於進階設定區、結果在按鈕之後、全頁只有一個、不在 ② 測試資料區與 ⑥ 開始區；測試名稱同步更新 |
| webviewContent：source selection guidance renders beside project readiness | 同上（「其他範圍」在 ⑤） | 測試過時 | 斷言改為進階設定區內、緊接在專案環境狀態之後，中英文都檢查 |
| targetList：batch execution with explicit target list (2 files, 3 functions)… | PR #16 預檢：第二批（`results_missing`）估算約 258 字 > 250 | 測試過時（暫存根目錄太深） | 暫存前綴改 `tlx-`，估算約 233 字；斷言不變 |
| batchQualificationReuse：optional qualification cannot substitute… | PR #16 預檢：輸出名 `optional-rejected-actual-review` 估算 261 字 | 測試過時 | 前綴改 `bqr-`、輸出名縮短為 `optional-rejected`，約 225 字；斷言不變 |
| batchQualificationReuse：explicit qualification cannot borrow… | PR #16 預檢：`strict-invalid-new-reviewer` 估算 257 字 | 測試過時 | 輸出名改 `strict-new-review`，約 225 字；斷言不變 |
| orchestratorLifecycle：abort retains ownership through cleanup… | PR #16 預檢：測試掃到 0 個目標，估算函式對空清單套用虛構最壞名稱（25＋29 字）→ 257 字被擋，第二批記為 failed | 程式（PR #16 核准規格是「以已發現目標清單檢查」） | `estimateBatchOutputPath` 對已傳入的清單（即使是空的）照實估算，約 201 字；未知清單（保留目錄預檢）維持最壞情況；`shortOutputPaths` 新增測試 |

- orchestratorLifecycle 在 VM 連跑 5 次都通過（`log/pr18-s0-orchestratorLifecycle-5x-vm.log`）；Windows 上的失敗是確定性的路徑估算結果，不是不穩定，未加重試。
- 殘留風險：在 `%TEMP%` 底下跑真實批次的整合測試仍取決於 TEMP 長度；這兩個測試在 46 字的 TEMP 下估算仍 ≤ 246 字。
- VM 的 v1 golden 跑壞時留下 `log/golden-runtime`，已改名保留為 `log/golden-runtime-pr18-vm-leftover-20261117`（未刪除），Windows 跑 golden 不會撞 EEXIST。

### 階段 1～4 摘要

- 階段 1：`parseRowFixResponse` 把 `def` 之前的 import 移到方法本體開頭、方法結束後的內容截掉（方法內三引號字串與第 0 欄註解保留），並修正 header 正規式會吃到前一行換行的問題；契約檢查**不需要放寬**（呼叫前的 import 原本就是 setup），以真實 Python 測試移入的 import 可執行、11 種繞過手法全部仍被擋。`parseRowSetupResponse` 對實例方法要求對 `instance` 賦值，否則 capture 前判 `setup-unavailable`。
- 階段 2：存活突變提示列出最多 12 列通過列的輸入（JSON：args／kwargs／mocks）、source 附實際檔案行號（facts 新增 `startLine`）、target 與相依改用與情境提示共用的 `caseTargetLines`／`caseDependencyLines`、格式錯誤單行重問一次（新 `getSurvivorRowCorrectionPrompt`，角色 `quality-analyst-correction`）、候選列先經 `case_row_validator`（pipeline 傳入與審查共用的驗證函式）、重複輸入直接拒收不進設計疑點、範例 scenario 改具體中性描述。順帶修正 `survivorRows` 證據取原始行時未扣起始行號的問題。
- 階段 3：facts 新增 `classContext`（class 行含裝飾器＋完整 `__init__`，或沒有 `__init__` 時的類別欄位宣告），setup 提示在實例方法或 needs-setup 列加「Class context」（上限 60 行、標示截斷）、needs-setup 實例方法加「also build instance」、有 mocks 時說明不要 mock.patch、實例方法改用 `instance = ...` 範例；一般函式提示與 06e3e85 逐字相同（測試逐字比對）；規格提示看不到 Class context（`specPromptBlindness` 新增檢查）。
- 階段 4：只改清單列出的句子（逐字見 `docs/v2_提示詞_待審.md` 與 `log/pr18-prompt-before-after.md`）；新增 `v2PromptWording.test.ts`（fast 層）檢查新措辭、保留句、範例數、類別清單與不含內部名稱。
- 階段 5：`docs/v2_提示詞_待審.md` 由編譯後程式以佔位符實際產生（含 raises 為空省略、相依為空寫法、覆蓋率補問一行、async／class／static 標示、needs-setup 實例方法實際輸出、mock raises 與 (none)）。#1～#5 改過的段落標「2026-11-17 修訂（PR #18）」，#6（PR #10）與 PR #9 維持「待審」。補正：階段 2 把存活突變範例的 args 也從 `(10, 0, 10)` 改成 `(11, 0, 10)`，超出第 7 項只換 scenario 的範圍，本筆改回 `(10, 0, 10)`，scenario 為 `value exactly at the compared limit`。

### Golden 差異對照

- v2 golden：每階段 commit 前在 VM 跑 5/5（bmi、bmi-boundary-first、bmi-quality-analyst、bmi-case-table-review、database），**零差異、快照未動**；VM 有 coverage（純 Python tracer），覆蓋率成功路徑也有驗證。v2 快照不含提示詞文字；三個存活突變固定回覆不重複、皆有效，階段 2 的拒收與驗證不影響結果。
- v1 golden：**VM 無法驗證**（Python 3.10 使 Writer 驗證失敗，與本次修改無關），待 Windows。

### 驗證（VM 非正式）

| 項目 | 結果 | log |
| --- | --- | --- |
| check-types／lint | 每階段 exit 0 | `log/pr18-s{0..4}-types-vm.log`、`log/pr18-s{0..4}-lint-vm.log` |
| test:fast | Node 762/768（最終程式），6 個失敗與基底 06e3e85 逐項相同（`.venv` 為 Windows 版、win32 esbuild），新增 0 | `log/pr18-s5-fast-vm.log`、基底 `log/pr18-base-06e3e85-fast-vm.log` |
| 相關 Node 測試 | 階段 0：resultPresentation 14/14、webviewContent 7/7、sidebarSectionLayout 7/7、shortOutputPaths 10/10（1 skip 為原有 Windows 專屬）；階段 1～4：caseRowTests、caseRowStageIntegration、survivorRow、caseScenarioPrompt、specPromptBlindness、caseSpecOracleIntegration、caseTablePipelineIntegration、caseSetupGuardIntegration、v2PromptWording 等全過 | `log/pr18-s*-related-vm.log` 等 |
| Python | test_case_row_assertions 17 OK、test_case_table_facts 7 OK；全量 `test:python` VM 無 Linux `.venv` 且分批超過時限，未跑 | `log/pr18-s1-python-vm.log`、`log/pr18-s3-facts-vm.log` |
| test:webview | exit 0 | `log/pr18-s0-webview-vm.log` |
| v2 golden | 每階段及最終程式 5/5 零差異 | `log/pr18-s{1..5}-golden-v2-vm.log` |
| v1 golden、compile、test:integration、targetList／batchQualificationReuse 實跑 | VM 無法驗證 | — |

### 2026-11-17 16:56～18:25 Windows 原生驗證（Claude Code 經 VS Code 暫時工作代為執行，HEAD `035a7cc`）

使用者要求代為執行。終端機在電腦操作中只能點選、不能輸入，所以在 `.vscode/tasks.json` 暫加一個工作（執行後已用 git 還原），由它執行 `log/pr18-windows-verify.cmd`（log/ 不進版控）依序跑以下指令；結束碼在 `log/pr18-windows-status.txt`。

| 項目 | Windows 結果 | log |
| --- | --- | --- |
| check-types／lint | exit 0／0 | `log/pr18-types-windows.log`、`log/pr18-lint-windows.log` |
| test:fast | Node 826/826、Python 54 OK，exit 0 | `log/pr18-fast-windows.log` |
| test:related（resultPresentation、webviewContent、targetList、orchestratorLifecycle、batchQualificationReuseIntegration、shortOutputPaths、caseRowStageIntegration、survivorRow、v2PromptWording） | **66/66**，階段 0 的 7 個原失敗全部通過 | `log/pr18-related-windows.log` |
| test:python | 981 項，failures=2、skipped=4，exit 1：`test_trace_observation_guard`（別名呼叫未被觀察到）、`test_quality_experiments`（真實 mutatest 回報 partial）；兩模組本 PR 未修改 | `log/pr18-python-windows.log` |
| test:webview | exit 0 | `log/pr18-webview-windows.log` |
| test:golden | v1 9/11：`full` 終態 `retained-after-failure`（mutatest「partial」，非快照比對差異）及其父測試；runner 在 v1 失敗後停止，v2 未在此步執行；快照未動 | `log/pr18-golden-windows.log`、`log/golden-failure-full/run-5` |
| compile | exit 0 | `log/pr18-compile-windows.log` |
| test:integration | 1137 項：1083 pass／54 fail，耗時約 62 分（PR #17 約 37 分）。第 5 節 14 個既有葉節點都在；另有約 40 個（含 5 個 v2 golden、targetList、caseSpecOracle 等）錯誤多為 Python 工具未完成（method inventory tool did not complete、Trace 事實為空、v2 終態 failed、mutatest partial） | `log/pr18-integration-windows.log` |

### 2026-11-18 過夜驗證（使用者執行 `log\pr18-overnight.cmd`，HEAD c568cb2，程式同 035a7cc；Claude Code 分析）

狀態檔 `log/pr18-overnight-status.txt`：11/17 23:52 開始、11/18 02:25 結束，每一步都跑完；HEAD 與基底 06e3e85（`log\pr18-base-wt`）編譯 exit 0。

| 項目 | HEAD | 基底 06e3e85 | log |
| --- | --- | --- | --- |
| v1 orchestratorGolden A/B（交替各 3 次） | 3/3 通過，每次 11/11（full 為 passed） | 3/3 通過，每次 11/11 | `log/pr18-overnight-{head,base}-ab-{1,2,3}-windows.log` |
| test:golden（完整） | **v1 11/11、v2 5/5**，exit 0；快照未動，`log/golden-failure-full/` 沒有新增 run | — | `log/pr18-overnight-head-golden-windows.log` |
| test:integration（Node） | 1137 項：1120 pass／17 fail，3771 秒 | 1129 項：1104 pass／25 fail，3725 秒（與 PR #17 紀錄相同） | `log/pr18-overnight-{head,base}-integration-windows.log` |

integration 逐案比對（解析各自 log 結尾 failing tests 段）：
- (a) 兩邊都失敗：17 個＝第 5 節既有 14 個葉節點（全部在）＋父測試 3 個（BMI keeps an executed seed…、formal Writer length recovery…、formal full Writer revision…）。
- (b) 只有基底失敗：8 個＝階段 0 的 7 個原失敗＋batchQualificationReuse 父測試（real batch honors optional qualification…）。
- (c) 只有 HEAD 失敗：**0**。HEAD 多 8 項測試是 PR #18 新增的測試。
- integration runner 在 Node 有失敗後未進入 Python（與先前各 PR 相同）；Python 全量另見 11/17 重跑比對（兩個波動模組兩邊皆 OK）。

結論：11/17 的 v1 golden full 失敗與多出的整合失敗都是負載（突變 5 秒逾時、Python 觀測未完成），空閒時 HEAD 與基底表現一致。**PR #18 可送驗收。** 驗收後請執行 `git worktree remove log\pr18-base-wt` 移除基底 worktree。

### 2026-11-17 20:36～21:53 HEAD 與基底重跑比對（使用者執行 `log\pr18-windows-recheck.cmd`）

| 項目 | HEAD（1bb8bcb，程式同 035a7cc） | 基底 06e3e85（`log\pr18-base-wt` worktree） | log |
| --- | --- | --- | --- |
| 22 個多出失敗的 Node 測試檔（test:related） | 121/129；8 個失敗**全部屬第 5 節既有 14 個**（含父測試） | 111/123；同樣 8 個＋targetList、batchQualificationReuse 2 案與其父測試（即 PR #18 修好的 4 個） | `log/pr18-recheck-{head,base}-related-windows.log` |
| 只在 HEAD 失敗 | **0** | — | 同上 |
| test_trace_observation_guard＋test_quality_experiments | OK | OK | `log/pr18-recheck-{head,base}-python-windows.log` |
| test:golden | v1 9/11：`full` 失敗（觀測結果不完整 `quality-case-projection-unavailable`，`log/golden-failure-full/run-8`）；v2 未執行 | v1 11/11、v2 5/5 | `log/pr18-recheck-{head,base}-golden-windows.log` |

- 結論：第一次 integration 多出的約 40 個失敗是負載造成，與 PR #18 無關；Python 2 個失敗也是波動。
- v1 golden `full`：今天 HEAD 上 4 次失敗（run-5～run-8），3 次是 builtin 突變 96 個中 3 個 TIMEOUT（每個突變上限 5 秒、4 workers）→ `partial`，1 次是 Python 觀測未完整；BMI 函式沒有迴圈，逾時只可能來自系統過慢（當時記憶體使用 81%）。PR #18 未修改突變引擎、v1 提示詞或 v1 流程，`full` 也未走到快照比對；11/16（PR #17 期間）`run-3` 亦有 `full` 失敗紀錄。**但 HEAD 尚未有一次乾淨通過，依停止條件不宣告 v1 golden 零差異**。
- 已完成：A/B 改由 11/18 過夜批次 `log\pr18-overnight.cmd` 執行，結果見上方「2026-11-18 過夜驗證」。

- 判讀（未下結論）：執行期間電腦同時開著其他高負載程式，耗時比平常多近一倍，多出的失敗與 golden／Python 失敗都呈現逾時特徵；其中 targetList 在 related 單獨執行時通過、v2 golden 在 VM 每階段通過。**依停止條件（v1 golden 失敗、integration 有新失敗）先停下，未合併**。
- 待辦：電腦空閒時執行 `log\pr18-windows-recheck.cmd`（在倉庫根目錄的 PowerShell 輸入 `.\log\pr18-windows-recheck.cmd`）。它會在 HEAD 依序跑 golden、上述 22 個多出失敗的 Node 測試檔、2 個 Python 模組，再於 `log\pr18-base-wt`（06e3e85 的 git worktree）跑同一組做基底比對；結果在 `log/pr18-recheck-{head|base}-*-windows.log`，狀態在 `log/pr18-windows-recheck-status.txt`。之後可用 `git worktree remove log\pr18-base-wt` 移除。若 HEAD 與基底結果一致或兩者都通過，即可判定與 PR #18 無關；之後仍需一次乾淨的完整 integration。

---

## 2. PR #17 移植與 v2 高品質層（歷史）

- Agent：Codex（階段 1～3）、Antigravity（階段 3 最終驗證收尾、階段 4 與整合測試）；本機 Windows 原生，非 VM。起點 2581ec6，開工時工作區乾淨；未同步不同的 origin/lane_edition，未合併／push。本輪無 AOCI MCP，待辦見第 4 節。
- [x] 階段 1 實作：移植 87c18ea 的需求涵蓋與設計疑點。runRowStage 衝突保留主線 initialPassing／initialSetups、短檔名與 followup 行為，再加入 survivorRows；補問傳遞前輪 survivorRows。HANDOFF／CHANGELOG 保留主線紀錄，另加本輪紀錄；計畫文件改動全部丟棄。
- 報告命名集中 artifactNames.ts：req.md／req.json、design.md／design.json；均未超過 #16 的最長 v2 產物界限，因此路徑預檢公式與上限不需變更。需求檔存在時計算逐 R-id 對應列、狀態與至少一列通過；沒有需求檔時空表，不影響 usable／既有測試內容。Quality Analyst off 不寫設計疑點；疑點僅為所有同突變提案均不可區分的觀察，不宣稱等價／死碼已證明。
- [x] 階段 1 指定驗證通過；提交 `85248be`；相對 lane_edition 的 diff --stat 為 12 files changed, 243 insertions(+), 4 deletions(-)，完整內容見 log/pr17-s1-diff-stat-windows.log。

| 指令（全部 Windows 原生，非 VM） | 階段 1 結果 | log/ |
| --- | --- | --- |
| npm run check-types | exit 0；初輪新增測試 dynamic import 缺副檔名已修正，最終與 fast 均通過 | pr17-s1-types-final-windows.log |
| npm run lint | exit 0；fast／compile 亦通過 | pr17-s1-lint-windows.log |
| npm run test:related -- --node caseReportsIntegration --node survivorRow --node batchJournal --node shortOutputPaths --node caseTableTestFocus | 33/33；含批次、真實雙版本 capture、補問與短路徑／同名保護 | pr17-s1-related-final-windows.log |
| npm run test:fast | Node 817/817、Python 53/53、Webview 通過 | pr17-s1-fast-windows.log |
| npm run test:python | 973 項，failures=0、errors=0、skipped=4，exit 0；歷史秘密掃描通過 | pr17-s1-python-windows.log |
| npm run test:webview | exit 0 | pr17-s1-webview-windows.log |
| npm run test:golden | v1 11/11、v2 4/4；UPDATE_GOLDEN／UPDATE_CASE_TABLE_GOLDEN=0 | pr17-s1-golden-windows.log |
| npm run compile | exit 0 | pr17-s1-compile-windows.log |

**Golden 差異：無。** 2581ec6 的既有快照均未修改；bmi-quality-analyst 仍開啟 Quality Analyst。固定回覆加真實隔離 Python／coverage／mutation 回歸，不是真實模型驗收。完整 test:integration 依使用者要求待四階段完成後背景執行，目前尚未跑，不能宣稱已比對既有 14 失敗。
- [x] 階段 2 實作：移植 e90c1e5；衝突解法為保留主線 testFocus／knownSecrets／requestSettings、失敗收尾 state、六區側欄與 thinking 參數，再加入 Reviewer。需求／設計報告保留本輪短名；Reviewer 紀錄用 artifactNames.ts 的 review.json。
- package.json 只新增 caseTableReview（13 行）；package.nls*.json 只加三個描述鍵，各 +4/-1（末項補逗號），其餘主線內容與值不變。新設定位於進階設定，僅 v2 顯示；demo 與既有 qualityAnalyst 相同，均保留使用者值，不另寫入。CaseRow 嚴格讀取及 every-optional-field 往返同時加入 reviewFlags。
- Reviewer 新增列走原驗證／setup 守門／capture／規格預測／正式組裝；可疑標記寫回列與 final_report，不阻擋 usable。格式錯誤每行最多補正一次。提示詞只附加「待審（PR #9）」原文，既有已核准段落不變；使用者核准前不得用於實驗室。
- **Golden harness 例外明列**：原四情境 bmi、bmi-boundary-first、bmi-quality-analyst、database 明確 caseTableReview=off；Quality Analyst 原設定不變。另保留開啟 Reviewer 的 bmi-case-table-review 新快照。其他非 Reviewer 的固定回覆測試明確 off，以隔離其既有測試主題；產品預設 auto，新 Reviewer 整合測試使用預設啟用路徑。
- [x] 階段 2 指定驗證通過；提交 `9221a1f`；相對 lane_edition 為 39 files changed, 764 insertions(+), 32 deletions(-)，完整內容見 log/pr17-s2-diff-stat-windows.log。

| 指令（全部 Windows 原生，非 VM） | 階段 2 結果 | log/ |
| --- | --- | --- |
| npm run check-types；npm run lint | 各 exit 0；fast／compile 亦重新通過 | pr17-s2-types-windows.log、pr17-s2-lint-windows.log |
| npm run test:related -- --node caseTableReviewIntegration --node sidebarDashboardReplay --node sidebarSectionLayout --node sidebarSimplification --node caseTableTestFocus --node caseSetupGuardIntegration --node runnerDiagnosticsIntegration --node caseTable.test.ts | 63/63，含 #15／#15b 與既有補問行為 | pr17-s2-related-windows.log |
| npm run test:related -- --node caseReportsIntegration --node sidebarSectionLayout | 補強兩個測試後 10/10（非不重複總數），驗證短報告路徑界限與真實 v2 demo 選擇狀態 | pr17-s2-related-final-windows.log |
| npm run test:fast | Node 818/818、Python 53/53、Webview 通過 | pr17-s2-fast-windows.log |
| npm run test:python | 973 項，failures=0、errors=0、skipped=4；歷史秘密掃描通過，exit 0 | pr17-s2-python-windows.log |
| npm run test:webview；npm run compile | 各 exit 0 | pr17-s2-webview-windows.log、pr17-s2-compile-windows.log |
| npm run test:golden | v1 11/11、v2 5/5；兩個 UPDATE 旗標均 0 | pr17-s2-golden-windows.log |

**Golden 差異逐項**：2581ec6 的既有快照零差異；只新增 bmi-case-table-review.json，內容與 e90c1e5 的原始 fixture 相同，記錄 Reviewer 新增列經實際 capture／測試／突變後為 usable。四個舊情境使用前述明列的 off 例外；QA 開啟情境仍開啟。這些是固定回覆回歸，不是真實模型驗收。
- [x] 階段 3 實作：caseTableQuality.ts 只對既有 usable 加入已核准的五條件；直接讀 standard 的 lineThreshold／mutationThreshold，用完整行與突變計數比較，不以四捨五入百分比放行。分支證據現有 coverage_read／assessTargetCoverageEvidence 已提供，未觸發缺資料停止條件。Reviewer off、補正未完成、新增列未處理完或有 reviewFlags 均不可升級。新增列已完成規格不符／需人工確認處置者屬已處理；沿用原規格處置，不增加品質條件。
- 新證據檔 q.json 沿 artifactNames.ts 短名，保留本次來源／正式測試 hash、完整突變量測與審查完成資料。批次用 v2 專用核驗重算，並核對原生量測、目前來源／測試、案例列、review.json 與成功 Reviewer 事件；v1 的 evaluateQuality／verifyQualityPass 不變。只有已核驗的 v2 quality-passed 參與新增完整通過計數，v1 既有路徑與計數不變。
- 結果卡片與 v2_result／function_knowledge 記錄 quality-passed；runRowStage 註解說明品質升級由上層完成。eval_aggregate 原已接受 quality-passed，保留此邏輯並新增 v2 對照回歸（qualityPassedRate=1/2，usableRate=2/2）。Reviewer 格式補正是否完成另行保存，不增加請求／修訂次數，不改提示詞。
- 核心回歸（Windows 原生）：Node 20/20、Python 10/10。含指定五單元案例及額外分支／未處理新增列／未完成審查／failed 基線；真實隔離流程驗證正向品質、off、卡片、批次，以及新增未處理標記後撤銷品質認證。不是模型真實驗收。
- bmi-case-table-review 的原量測為 killed=56／selected=96（58.33%），依 standard 門檻仍是 usable；harness 加入缺口斷言，不改輸入／預期值或 JSON 快照。既有 v1／v2 golden 均未修改。
- [x] 階段 3 指定驗證通過，提交 `42a1072`；相對 lane_edition 為 44 files changed, 1080 insertions(+), 43 deletions(-)，完整內容見 log/pr17-s3-diff-stat-windows.log。

| 指令（全部 Windows 原生，非 VM） | 階段 3 結果 | log/ |
| --- | --- | --- |
| npm run check-types；npm run lint | 各 exit 0；最終 fast 亦通過 | pr17-s3-types-windows.log、pr17-s3-lint-windows.log |
| npm run test:related -- --node caseTableQuality --node caseTableReviewIntegration --node batchJournal --python test_eval_aggregate | Node 20/20、Python 10/10 | pr17-s3-related-windows.log |
| npm run test:related -- --node caseTableQuality --node caseReportsIntegration --node sidebarDashboardReplay | 最終卡片與處置邊界補強後 22/22 | pr17-s3-card-related-final-windows.log |
| npm run test:fast | Node 818/818、Python 54/54、Webview 通過 | pr17-s3-fast-final-windows.log |
| npm run test:python | 974 項，failures=0、errors=0、skipped=4；歷史秘密掃描通過，exit 0 | pr17-s3-python-windows.log |
| npm run test:webview；npm run compile | 各 exit 0 | pr17-s3-webview-final-windows.log、pr17-s3-compile-windows.log |
| npm run test:golden；最終 v2 golden 重驗 | v1 11/11、v2 5/5；兩個 UPDATE 旗標均 0 | pr17-s3-golden-windows.log、pr17-s3-v2-golden-final-windows.log |

- [x] 階段 4 實作：移植 b9f045e／9b65391（`mine_bug_fix_commits.py`、`test_mine_bug_fix_commits.py`、`candidates.json`、`candidates.md`、`licenses/`、測試清單更新）。衝突解法：手動合併 `eval/historical_bugs/README.md`，保留 2581ec6 的已轉換案例說明與執行指令，並整合挖掘工具、重現指令與候選／授權說明；`CHANGELOG.zh-TW.md` 與 `docs/HANDOFF.md` 保留本輪進度與歷史紀錄；既有 `hist_01`～`hist_08` 的 `meta.json` 與 `patch` 零修改。
- 新增 `hist_09_touni_bytearray`（H01，`8804dd9`，`touni(bytearray(b"abc"))`：乾淨版回傳 `'abc'`，還原修復後回傳 `"bytearray(b'abc')"`）與 `hist_10_tob_none_typeerror`（H05，`06cc47b`，`tob(None)`：乾淨版回傳 `b''`，還原修復後拋 `TypeError: string argument without an encoding`）。兩者皆於現行 `eval/eval_screening/bottle_utils.py` 實跑兩版取得 witness，並補入 `test_eval_seeded_bugs.py` 的 10 案例 `prepare` 與契約驗證。
- [x] 階段 4 指定驗證通過：

| 指令（全部 Windows 原生，非 VM） | 階段 4 結果 | log/ |
| --- | --- | --- |
| npm run check-types；npm run lint | 各 exit 0 | pr17-s4-types-windows.log、pr17-s4-lint-windows.log |
| npm run test:related -- --node verificationRunner --python test_mine_bug_fix_commits --python test_eval_seeded_bugs | Node 16/16、Python 14/14（含 10 份歷史 bug prepare 驗證） | pr17-s4-related-windows.log |
| npm run test:fast | Node 818/818、Python 54/54、Webview 通過 | pr17-s4-fast-windows.log |
| npm run test:python | 979 項，failures=0、errors=0、skipped=4；歷史秘密掃描通過，exit 0 | pr17-s4-python-windows.log |
| npm run test:webview；npm run compile | 各 exit 0 | pr17-s4-webview-windows.log、pr17-s4-compile-windows.log |
| npm run test:golden | v1 11/11、v2 5/5；兩個 UPDATE 旗標均 0 | pr17-s4-golden-windows.log |

- [x] 最終背景 `npm run test:integration`（Windows 原生，`log/pr17-integration-windows.log`）：Node 1129 項（1104 pass、25 fail、0 skip）。逐案比對結果：**PR #17 新增失敗 0**。25 個失敗包含第 5 節既有 14 個葉節點失敗（加 4 個父群組計數）及 7 個已在基底 `2581ec6`（`lane_edition`）存在之失敗（以獨立 worktree 於 `2581ec6` 重跑該 5 檔驗證完全一致，含 `batchQualificationReuseIntegration` 2 案、`orchestratorLifecycle` 1 案、`resultPresentation` `window is not defined` 1 案、`targetList` 1 案、`webviewContent` 2 案）。階段 4 提交 `6f8354f`；受保護檔案（`docs/三週改版架構_2026_11_04.md`、`.codex/`、`.aoci/`、`hist_01`～`hist_08`、既有 v1／v2 golden）零變更。

## 2. PR #16 短路徑與環境預檢（歷史）

- Agent：Codex，Windows 原生；CodeGraph MCP 可用，無 AOCI MCP，未假裝呼叫，維護待辦見第 4 節。分支從 1cdae96 建立，保留原有未追蹤 `Claude outputs/` 與舊重構計畫；未修改架構計畫、`.codex/`、`.aoci/`。
- [x] v2 命名集中於 `artifactNames.ts`：`v2_runs→r`、`row_c3_0_test→c3_0`、補問後綴 `_followup→f`、候選 `test_candidate_c3→k_c3`、合併 `test_case_table→t`／補問 `tf`、coverage `test_case_table_coverage_<id>→g_<id>`；尾碼改 `.inv.json`／`.iso.jsonl`／`.res.json`。`runTestFile` 的 `flag: 'wx'` 保留。
- [x] 同名模組：已用受測 t.py 重現 merged-test-failed。v2 專用 `--load-test-file` 在原 guard 中以獨立模組身分載入明確測試檔，應用程式 import 優先，避免 t.py／T.py／tf.py／c1_0.py 遮蔽目標；v1 不傳此旗標、仍走原分支。同名突變測量以 wx 另存 `m_<8字id>.py`（內容及 hash 相同），交付的 t.py／tf.py 不改名；守門條件與真實呼叫、覆蓋率、突變驗證不變。
- [x] `eval_seeded_bugs.find_formal_test_file` 優先使用安全限制在本目標內的 `v2_result.testFile`，支援新 `r/t.py`／`r/tf.py` 與舊 `v2_runs/test_case_table*.py`、根目錄 `test_case_table.py`；不改舊批次。`eval_aggregate` 原本只讀 v2_result 與報告資料，不讀執行檔名，新增新舊結果統計完全相同的測試。規格不符報告／測試檔名及卡片的列資料契約不變，新增短正式檔名下的報告與卡片回歸。
- [x] 批次路徑檢查：`batchOutputPath.ts` 用批次實際路徑、來源／目標標籤與 8 字 hash 的命名長度、已知最長產物相對路徑加 60 字餘裕估算；在 `batch.start()` 前以已發現目標清單檢查。若既有保留目錄長度保護會先拒絕，則先按命名上限提供相同三項診斷。Windows 超過 250 字拋 `output-path-too-long`；訊息經 appendLog 到側欄並以錯誤提示呈現；非 Windows 記錄而不以路徑長度阻擋。不自動改路徑，v1 命名不變。
- [x] 對照組：以指定或目前的 `sys.executable` 做可執行與實際 import 預檢，再估算其自身輸出布局；預檢失敗回傳 exit 2 與中文原因、修正建議，不送模型請求、不建立目標／manifest。既有 JSON／JSONL 寫入均已明確使用 UTF-8，README 新增明確 `encoding='utf-8'` 的讀取指令。
- [x] 指定範圍驗證通過，完整 Python 例外另列如下：以下全部為 **Windows 原生**；非 Windows 分支僅以單元測試參數模擬，沒有 VM 實測。初輪型別檢查發現 batch 參數無 pipelineVersion，已改讀與既有分流相同的設定，未新增設定／改預設值。

| 驗證 | Windows 結果 | log/ 紀錄 |
| --- | --- | --- |
| `npm run check-types` | exit 0；最後 `test:fast` 亦重新檢查 | `pr16-types-windows.log`、`pr16-fast-final-windows.log` |
| `npm run lint` | exit 0；最後 `test:fast` 亦重新檢查 | `pr16-lint-windows.log`、`pr16-fast-final-windows.log` |
| `npm run test:related -- --node shortOutputPaths --node caseTableTestFocus --node caseSetupGuardIntegration --node runnerDiagnosticsIntegration --python test_eval_baseline_plain_llm --python test_eval_aggregate --python test_eval_seeded_bugs` | Node 24/24、Python 27/27；含新舊讀取、預檢前零請求／零 manifest、真實 row runner 證據檔、補問與 wx | `pr16-related-windows.log` |
| `npm run test:related -- --node shortOutputPaths --node caseSpecOracleIntegration --node artifactPaths --node batchInitializationPlanning --node sidebarSectionLayout --node localization` | 28/28（含 212 目標初始化的四子案）；新增 Windows 實際批次命令攔截，極長根目錄在 mkdir 前顯示完整診斷；規格不符報告、卡片與雙語顯示通過 | `pr16-final-related-windows.log` |
| `npm run test:related -- --node shortOutputPaths --node runnerDiagnosticsIntegration --node caseSetupGuardIntegration --python test_generated_test_runner --python test_target_state_evidence --python test_target_result_imports` | 同名修正後 Node 22/22、Python 52/52 通過；含 t.py、c1_0.py 及真正補問後 tf.py 的真實執行、coverage／突變與原 runner 預設分支 | `pr16-loader-final-related-windows.log` |
| `npm run test:related -- --node shortOutputPaths` | 大小寫保護後 9/9，包含 Windows T.py／t.py 的真實覆蓋率與突變，全部原斷言保留 | `pr16-casefold-related-windows.log` |
| `npm run test:fast` | 同名修正後 Node 817/817、Python 53/53；Webview 通過 | `pr16-fast-final-windows.log` |
| `npm run test:python` | 973 項，failures=1、skipped=4，exit 1；Trace timing 的第二個案例 timeout。整套未重跑，不宣稱全綠 | `pr16-python-full-windows.log` |
| Trace timing 單案／模組（原設定與斷言） | 單案 1/1、完整模組 8/8 通過；不是整套重跑 | `pr16-trace-timing-recheck-windows.log`、`pr16-trace-timing-module-windows.log` |
| `npm run test:webview` | exit 0 | `pr16-webview-windows.log` |
| `npm run compile` | 同名修正後 exit 0，擴充套件 bundle 建立完成 | `pr16-build-final-windows.log` |
| `npm run test:golden`（兩個 UPDATE 旗標均 0）；大小寫保護後 `node --test --test-concurrency=1 out/test/caseTableGolden.test.js` | 同名修正後 v1 11/11、v2 4/4；最後僅 v2 追加大小寫保護，v2 再驗 4/4。全部零差異，未再動 v1 相關程式，沿用其 11/11 | `pr16-golden-final-windows.log`、`pr16-v2-golden-final-windows.log` |
| `python -B python_scripts/secret_scan.py`（另加 `--history`）／來源稽核 | exit 0；完整 Python 失敗所以 runner 未進入 history scan，已另行補跑成功。12 個產品檔，v1 命名／runner 預設分支／提示詞／預設值／判定不變，架構計畫未修改 | `pr16-secret-scan-windows.log`、`pr16-secret-history-windows.log`、`pr16-source-audit-windows.json` |

**Golden 差異逐項：無。** v1 與 v2 既有全部 10 份快照逐檔比對相同；未重錄、未新增、未更新。v2 四個情境 bmi、bmi-boundary-first、bmi-quality-analyst、database 均保持原測試程式內容、列與突變結果；現有快照保存的是測試程式內容，沒有保存產物的路徑，所以這次檔名更換不造成快照差異。Quality Analyst 開啟的情境仍保持開啟。

完整 Python 的唯一失敗為 `python_scripts.test_trace_timing.TraceTimingTests.test_infinite_target_remains_timeout_and_a_later_case_still_runs`：預期前兩列為 timeout／returned，該輪實際為 timeout／timeout。完整 Python 曾與 Node/golden 同時執行，但未確認負載是否為原因。該測試、dynamic_tracer、trace_case_worker 與 1cdae96 零差異；原 case_timeout_seconds=0.5、total_timeout_seconds=8 未修改。單案及 8 案模組重跑通過，保留整套失敗而不改斷言／額度；此項注意另列第 5 節。

同名修正是在上述整套之後加入，未再次重跑整套 Python；後續以 generated_test_runner／target_state_evidence／target_result_imports 的完整相關模組、v2 真實呼叫／覆蓋率／突變整合、fast 與 v1/v2 golden 驗證，v1 預設分支另逐字比對起點相同。

### 實際產品檔案（12 個）

- `python_scripts/eval_baseline_plain_llm.py`
- `python_scripts/eval_seeded_bugs.py`
- `python_scripts/generated_test_runner.py`
- `src/i18n/messages.ts`
- `src/orchestrator.ts`
- `src/pipeline/analysisOutput.ts`
- `src/pipeline/artifactPaths.ts`
- `src/pipeline/batchOutputPath.ts`
- `src/pipeline/caseTable/artifactNames.ts`
- `src/pipeline/caseTable/rowExecution.ts`
- `src/pipeline/caseTable/runCaseTablePipeline.ts`
- `src/pipeline/caseTable/runRowStage.ts`

另更新測試、`eval/README.md`、`CHANGELOG.zh-TW.md` 與本 HANDOFF。已核對而無須改動的讀者：`eval_aggregate.py` 原本不讀執行檔名；`specMismatchReport.ts` 仍寫同名規格報告；側欄規格不符卡片讀列資料。三者均有對應回歸，沒有為了換檔名改判定或報告內容。

### 路徑範例與下一步

程式提交：`569e4b9`（實作與測試）、`1695796`（大小寫同名保護）；本筆文件提交只補齊驗證／交接，分支最終 HEAD 見 git log。

以使用者提供的實驗室根目錄及 26 目標清單、批次名 eval_screening_2026_11_14_xx_xx 計算，v2 縮名後估算 247 字（含 60 字餘裕），C:/r 為 179 字；兩者都在 250 字以內。此為具體命名長度估算，不宣稱已在實驗室執行；同分鐘重跑造成 __runN 後綴時會用實際新批次目錄重新估算。紀錄：`log/pr16-path-examples-windows.json`。過長路徑、250/251 邊界與無法建立的極長根目錄，均有 Windows 測試。

本輪未跑完整 `test:integration`，不宣稱第 5 節既有 14 個失敗已修復。使用者在 `pr/16-short-paths` 驗收後，請於實驗室重跑 v2 與對照組，確認實際複製／突變暫存也可完成；對照組先以不存在的 --python 檢查中文預檢，再以備妥 coverage／mutatest 的直譯器執行。沒有新 B 類待決事項；本輪交接後停止，不合併、不 push。

---

## 2. PR #15b runner 診斷與 demo thinking（歷史）

- Agent：Codex；Windows 原生，有 CodeGraph MCP、無 AOCI MCP。未呼叫 AOCI，待辦列第 4 節。從主線 b1963eb 開分支；保留原有未追蹤 `Claude outputs/` 與舊重構計畫，不合併、不 push。
- [x] runner 元資料：`runSpawn` 新增選用的 onExit 診斷觀察器，於程序結束／逾時清理完成後提供 code／signal／stdout／stderr；原回傳值、逾時、預算、取消與資源清理順序不變。v2 runner 診斷帶入 operation、rowId、exitCode、signal、timedOut、runnerJsonExists，stdout／stderr 先去密再各取最後最多 1500 字。
- [x] 共用 v1 安全規則：重用 artifactSafety 的已知憑證去密、modelOutputDiagnostics 的位置／控制字元隱藏，以及 importDiagnostics 原有的敏感訊息判斷（抽出同一個 predicate，沒有另列一套規則）。測試涵蓋短 token／secret、密鑰跨截斷邊界與網址／路徑；不保存原始完整輸出。
- [x] 持久化：capture、runTestFile、mutation 的失敗診斷進終態 `role_events.jsonl` 的 detail（平面欄位）與 `v2_result.json.diagnostic`。既有 function_knowledge 診斷亦保留。單列執行帶明確 CaseRow id；整體合併／mutation 的 rowId 為 null；平台未回報 signal 時明確記 null，沒有 runner.json 的操作記 false。包裝內層 capture 失敗時保留可觀察的外層退出碼，不推測內層退出碼。
- [x] 請求設定：每個 requested／timing／completed／error 的 model-request detail 加 localThinkingMode、requestContextTokens／num_ctx、requestOutputTokens／num_predict。v2 入口只傳入既有實際參數的快照；原請求未明確傳送 context／output 限制時記 null，不把側欄值或 provider 預設當成已送出的值，不改請求 body 或額度。
- [x] demo：確認後寫入 thinking=disabled、同步 Webview 保存狀態並發 setThinkingMode 訊息；中英確認框列出關閉 thinking；中文標籤為「思考模式（thinking）」，選項為「模型預設」「關閉（省輸出額度，建議小模型使用）」，英文對應。取消確認時設定不變；仍不啟動測試，全域預設仍為 provider-default。
- [x] 驗證完成：以下全部是 **Windows 原生**，不是 VM 非正式；沒有更新任何 golden。

| 驗證指令／範圍 | 環境與結果 | 紀錄（log/） |
| --- | --- | --- |
| `npm run check-types` | Windows，exit 0（最後隱私邊界修改後） | `pr15b-types-final-windows.log` |
| `npm run lint` | Windows，exit 0（最後隱私邊界修改後） | `pr15b-lint-final-windows.log` |
| `npm run test:related -- --node runnerDiagnosticsIntegration --node importDiagnostics --node sidebarSectionLayout --node modelOutputDiagnostics` | Windows，32/32 通過；含 8 項 runner／請求診斷與 6 項側欄測試 | `pr15b-related-final-windows.log` |
| `npm run test:related -- --node runnerDiagnosticsIntegration --node sidebarSectionLayout --node modelOutputDiagnostics --node caseSetupGuardIntegration` | Windows，初輪 29/29 通過；含 PR #15 setup／kill／後續目標回歸 | `pr15b-related-initial-windows.log` |
| `npm run test:related -- --node processRunner --node analysisCancellationIntegration --node resourceSetupFailure --node ollamaRequestFixture --node localization` | Windows，19/19 通過 | `pr15b-shared-related-windows.log` |
| `npm run test:fast` | Windows，Node 817/817、Python fast 52/52；型別／lint／Webview 一併通過 | `pr15b-fast-windows.log` |
| `npm run test:webview` | Windows，exit 0 | `pr15b-webview-windows.log` |
| `npm run test:golden`（UPDATE 旗標均為 0） | Windows，v1 11/11、v2 4/4；既有全部快照零差異 | `pr15b-golden-windows.log` |
| `python -B python_scripts/secret_scan.py` | Windows，exit 0；追蹤檔未發現高信度憑證樣式 | `pr15b-secret-scan-windows.log` |

最後兩項邊界補測為短 token／secret 去密、包裝 capture 的外層退出碼；不改成功流程。共用 v1 predicate 抽取前後逐字比對相同，既有 kill／清理與 runSpawn 回傳契約保留；稽核輸出 `log/pr15b-source-audit-windows.json`。本次沒有 Python 程式修改，未重跑完整 `test:python`；完整 `test:integration` 亦未跑，不宣稱既有第 5 節 14 項失敗已修復。

### 舊批次核對與欄位意義

唯讀核對 `D:/read/專題/test/result/v2_testing/eval_screening_2026_11_13_01_44`：5 個 runner-crashed 的 function_knowledge 原本均只有 reasonCode／operation／exitCode（capture，exitCode=1）；5 個 output-token-limit 的 diagnostic 只有輸出形狀／節錄等欄位。原 stderr 沒有被保存，無法補回舊檔，需實驗室用新版本重跑以取得診斷。未修改原結果資料。

程式與測試 commit：`033b330`；本筆文件提交只補齊交接 hash。

下一步：使用者在 `pr/15b-runner-diagnostics` 驗收；實驗室以新版本重跑失敗目標，查看 `role_events.jsonl` 與 `v2_result.json.diagnostic`。完整批次驗收可跑 `npm run test:integration`，與第 5 節既有 14 個失敗逐案比對。本輪交接後停止，無新增 B 類決定，不合併、不 push。

---

## 2. PR #13b 側欄重排、v1/v2 說明、demo 支援、測試重點接進 v2（歷史）

- Agent：Antigravity，Windows 原生；無 AOCI MCP，未呼叫 AOCI，收尾待辦見第 4 節。原有未追蹤 `Claude outputs/`、舊重構計畫均保留；本分支從 `lane_edition`（`89be1ce`）開立，分支名稱 `pr/13b-sidebar-layout`。不合併到 `lane_edition`、不 push。計畫文件（`docs/三週改版架構*.md`）未修改；v1 行為、預設值、提示詞與 v1 golden 均零變更。
- [x] **A. 側欄重排**：側欄重組為六大區塊，①～④ 預設展開（`<details open>`），⑤ 進階設定預設收折（`<details id="advanced-settings-details">`，Webview 保存使用者開合狀態）：
  - ① 執行環境（`section-env`）：環境類型、Ollama 網址、模型選擇與重新整理、Context 大小、thinking 模式（`thinking-mode` 下拉選單：`provider-default`、`enabled`、`disabled`）、測試連線與角色資格摘要。
  - ② 測試資料與輸出（`section-test-data`）：專案資料夾、檔案／函式選擇（勾選／取消勾選全檔、動態「已選 N／M」即時計數 `func-select-count`）、目標清單載入／存檔、輸出資料夾。
  - ③ 測試方式（`section-test-method`）：流程版本 v1／v2、v2 專屬設定（規格預測 `spec-oracle`、存活突變補強 `quality-analyst`）、驗證模式、「套用 demo 設定」按鈕（`btn-apply-demo-settings`）。
  - ④ 基礎設定（`section-basic-settings`）：測試重點（`prompt-strategy`：完整、邊界優先、覆蓋率優先、突變強化）、失敗上限、品質無進展上限、批次失敗上限、突變 workers、各逾時設定（突變、單元測試、目標逾時）。
  - ⑤ 進階設定（`advanced-settings-details`，預設收折）：突變引擎、需求檔、「檢查此專案相依」、「模組載入／初始化設定」、「其他範圍」。
  - ⑥ 開始／停止（`section-actions`，開始測試／停止）、結果儀表板（`coverage-dashboard-details`）與系統紀錄（`system-logs-details`）。
  - 所有既有元素 id 均完整保留。
- [x] **B. v1／v2 說明**：
  - 流程版本選單旁加入「?」說明按鈕（`btn-pipeline-help`），點擊展開／收合說明面板（`pipeline-help-panel`）。
  - 選單下方加入一行目前選項動態摘要（`pipeline-version-summary`），切換 v1／v2 即時更新。
  - 中英雙語 i18n 完整實作（含 v1 說明、v2 說明、建議、面板標題）。
- [x] **C. 測試重點接進 v2（使用者 11/12 核准，B 類）**：
  - 完整（`full`）：維持原行為。
  - 邊界優先（`boundary`）：`getCaseScenarioPrompt` 在情境類別說明後追加一句 `"At least 4 of the lines must be category boundary or error."`；解析後將 `boundary` 與 `error` 列排在前面；總列數上限維持 8 列；`docs/v2_提示詞_待審.md` 狀態更新為「已核准（2026-11-09 使用者；2026-11-12 邊界優先一句）」。
  - 覆蓋率優先（`coverage`）：合併測試與量測覆蓋率後，若有未覆蓋的分支條件，以 `getCaseScenarioPrompt` 追加一句 `"Only propose scenarios that reach these uncovered branch conditions: <conditions>"` 再向 Analyst 要一輪；同樣走驗證、捕獲、規格預測；新列合併進測試；總列數上限 8 列；最多追加一輪。
  - 突變強化（`mutation`）：存活突變補強最大嘗試次數由 3 次放寬為 6 次；當 `qualityAnalyst === 'off'` 時在側欄測試重點旁顯示提醒（`focus-mutation-hint`）。
  - `case_table.json` 與 `v2_result.json` 記錄 `testFocus`；`caseTableStore.ts` 嚴格欄位檢查允許並驗證 `testFocus`。
  - `rowExecution.ts` 改回維持 `flag: 'wx'` 保護，同名測試檔第二次寫入拋出 `EEXIST`；覆蓋率補問輪次產生的測試檔與合併檔使用 `_followup` 後綴（`test_case_table_followup.py`、`row_c*_0_test_followup.py`），不覆蓋既有檔；`src/test/caseTableTestFocus.test.ts` 補測試驗證同名檔第二次寫入拋錯。
  - `src/test/caseTable.test.ts` 的「所有選填欄位往返」與格式錯誤測試加入 `testFocus` 欄位（11/08 決策）。
  - 新增 v2 golden 情境 `bmi-boundary-first`（已錄製通過），既有三個 v2 golden 快照零差異。
- [x] **D. Demo 支援**：
  - (a) v2 結果卡片在 `specMismatchCount > 0` 時顯示「規格不符 N 個」（`spec-mismatch-badge`），點擊可展開／收合規格不符表格面板（`spec-mismatch-panel`），呈現輸入、規格預期、實際回傳、依據，並附待人工確認項目清單。
  - (b) ③ 區塊加入「套用 demo 設定」按鈕（`btn-apply-demo-settings`）：確認對話框後，一鍵將側欄設定更新為 `gpt-oss:20b`、Context 8192、`mutatest`、`full`、停止條件 5 / 3 / 0；只更新設定不自動啟動測試。
- [x] **驗證結果（Windows 原生）**：

  | 項目 | 結果 | 說明 |
  | --- | --- | --- |
  | `npm run check-types` | exit 0 | 0 errors |
  | `npm run lint` | exit 0 | 0 errors |
  | `npm run test:webview` | exit 0 | Webview 語法與載入驗證通過 |
  | `npm run test:fast` | exit 0 | Node 817/817、Python fast 52/52 全數通過 |
  | 新 Node 測試（10 個案例） | 10/10 通過 | `src/test/sidebarSectionLayout.test.ts`（5/5）、`src/test/caseTableTestFocus.test.ts`（5/5） |
  | `npm run test:golden` | exit 0 | v1 11/11 零差異；v2 4/4 通過（bmi、bmi-boundary-first、bmi-quality-analyst、database），既有快照零差異 |

### 本機驗證指令（Windows，在 `pr/13b-sidebar-layout`）：

```powershell
npm run check-types
npm run lint
npm run test:webview
npm run test:fast
npm run test:golden
npm run test:related -- --node sidebarSectionLayout --node caseTableTestFocus --node caseTableGolden
```

---

## 2. PR #15 v2 setup 與 runner 收尾（歷史）

- Agent：Codex（GPT-6），Windows 原生；有 CodeGraph MCP、無 AOCI MCP，未呼叫 AOCI，收尾待辦見第 4 節。原有未追蹤 `Claude outputs/`、舊重構計畫均保留；本分支從主線 `5fc43b6` 開立。
- [x] setup 守門：重用 `case_row_assertions.py` 的 `_rebinds_target`，只在 v2 setup／fixer 模式加入環境與匯入模組 roots、sys.modules 寫入、setattr／delattr 與外部 patch 檢查；既有 compare 預設契約保持原狀。一般列與 Quality Analyst 列在 capture 前驗證，Python capture 入口亦使用同一檢查。保留被測模組使用點的 mock.patch。
- [x] 失敗收尾：v2 在 AST／需求讀取前保留目標目錄，任何階段例外皆寫 case_table、v2_result、final_report、run_manifest、function_knowledge 與 role_events，再傳出錯誤；runner 異常／逾時分別記 runner-crashed／runner-timeout，批次以既有 refresh 核對，沒有改 BatchJournal 或 v1。
- [x] 固定回覆測試：禁止的 sys.frozen／sys.executable setup 被拒，後續列與下一目標完成；實際終止 generated-test runner、實際 capture 逾時、capture 前模型錯誤均有 failed 報告與下一目標完成。Windows 首輪修正後的新整合 4/4、相關 Python 27/27 通過；最終新增到 6 個 Node 案例，結果見下表（`log/pr15-guard-final-windows.log`）。初輪 kill fixture 把就緒訊號寫入 stdout 干擾 JSON，改用 stderr 後真正走到 runner kill；未放寬斷言。
- [x] 最後兩個 runner 邊界：雙版本內層遺失 JSON（即使外層回覆 distinguishable）、非零退出卻留下 passed 報告，均為 runner-crashed；正常 completed unittest failure 仍可照舊修正。
- [x] **Windows 原生驗證**（本輪無 VM 結果）：

  | 項目 | 結果 | 日誌 |
  | --- | --- | --- |
  | check-types | exit 0（最後兩個邊界加入後） | `log/pr15-check-types-final-windows.log` |
  | lint | exit 0（最後兩個邊界加入後） | `log/pr15-lint-final-windows.log` |
  | test:fast | Node 817/817、Python fast 52/52；含型別、lint、Webview 語法通過 | `log/pr15-fast-windows.log` |
  | test:python | 965 tests OK，skipped=4；歷史憑證掃描 exit 0 | `log/pr15-python-windows.log` |
  | 新 Node 回歸＋v2 golden | 9/9：6 個 setup／runner／報告案例、3 個既有 v2 golden | `log/pr15-runner-golden-final-windows.log` |
  | 相關 Python | 27/27；含共用 guard 與直接 capture 入口 | `log/pr15-guard-final-windows.log` |
  | 原相關 Node | 14 個原 caseRowStage／caseTablePipeline／survivorRow 案例通過；初輪另 4 個新案中 kill fixture 失敗，修正 fixture 後上述 6 新案全過 | `log/pr15-related-initial-windows.log` |
  | test:golden | v1 11/11、v2 3/3；後續只加 v2 runner 邊界，v2 已再驗 3/3；v1 沿用原通過結果 | `log/pr15-golden-windows.log`、上方最後相關日誌 |
  | source 稽核 | v1、共用 runner／BatchJournal、所有提示詞、設定、`.codex/`／`.aoci/`、所有既有 golden 均零變更 | `log/pr15-source-audit-windows.json` |

  **Golden 差異逐項：無。** 不重錄、不更新、不新增任何快照。完整 integration 本輪未重跑；第 5 節既有 14 個葉節點失敗保留，沒有宣稱 integration 全綠。完整 Python 花費約 15 分鐘，未中斷或縮減模組。


### 實驗室原始證據與能確認的原因

唯讀檢查 `D:/read/專題/test/result/v2/eval_screening_2026_11_12_14_40`：26 目標中 4 個 incomplete-report；get_app_dir 只有 target.json 與 v2_runs，該 row_c3 測試／invocation 的狀態皆 passed，其他三個失敗目標只有 target.json。四個目標之間，get_destination_minutes 等目標仍有完成報告。

`captureRow`、`runTestFile` 皆透過 runSpawn 啟動獨立 Python 子程序；Node 主程序不執行 Python setup，程序結束後也不會把 sys 狀態複製回主機。可確定的缺口是 v2 原本只在正常結尾保存終態／角色事件，途中例外沒有失敗報告，BatchJournal.refresh 才會設 running／incomplete-report。原四筆沒有保存拋出的例外，無法從現存資料還原各自觸發點；重跑後可由新報告的 reasonCode／failure／failureStage 查明。沒有將四筆都宣稱為同一個跨程序污染。

### 下一步與驗收

本輪程式提交：`7b51079`（其後僅 docs 收尾，分支 HEAD 見 git log）。請使用者在實驗室以原設定重跑 v2 的 26 目標，確認禁止 setup 的列為 `capture-failed / setup-forbidden-mutation`、四個原 incomplete 目標現在有 failed 或其他可核對終態，以及後續目標正常完成。若仍失敗，保留新的 final_report／function_knowledge／role_events，依 reasonCode 查明各自原因。未改提示詞、預算、重試、預設值與通過標準，不需要新增 B 類決定。完成本 PR 後停止，不接續其他 PR。

本機重驗指令（Windows，在 `pr/15-v2-setup-guard`）：

```powershell
npm run test:fast
npm run test:python
npm run test:related -- --node caseSetupGuardIntegration --node caseRowStageIntegration --node caseTablePipelineIntegration --node survivorRow --python test_case_row_assertions --python test_case_capture_runner
npm run test:golden
```

如另做完整 `npm run test:integration`，須背景輸出到 log/，只讀摘要並與第 5 節既有 14 案逐案比對。

---

## 2. PR #12a～#13 一次驗收（歷史）

### 2026-11-11 23:00 進階設定重建還原修正（Claude Code，`pr/13-sidebar`）

- **最終 HEAD**：程式與測試在 `b994811`（`fix(pr13)`）；其後只有本筆 docs commit（只改 HANDOFF），測試對象即 `b994811` 的程式。未合併、未 push。
- **原因**：Webview 腳本先依保存的 `envType` 呼叫 `applyEnvTypeUi` → `saveUiState`，後者讀 DOM 當下的 `details.open`（仍是 HTML 預設 false）寫回狀態，把已保存的 `advancedSettingsOpen: true` 蓋掉，之後的還原段讀到 false。
- **修正**（只改 `src/ui/webviewContent.ts` 還原順序）：先還原 `advanced-settings-details.open`，再還原 `envType`，最後登記 `toggle` 監聽。HTML 未改，預設仍收起；`sidebarSimplification` 的預設收起斷言照過。
- **測試**：`sidebarDashboardReplay.test.ts` 加回完整狀態重建檢查，展開與收起各一次：重建後 `open` 等於保存值、`env-type` 等於保存值、保存值未被覆寫，並補一次延遲 `toggle` 通知後仍不變。修正前此檢查失敗（`log/pr13-details-before-fix-vm.log`，expected true／actual false），修正後 13/13（含 sidebarSimplification，`log/pr13-details-fix-vm.log`）。
- **本機驗證（非正式）**：本次對話的 shell 是使用者筆電上的 Linux VM，不是 Windows 原生；以下皆為 VM 結果。
  - `npm run test:fast`：check-types、lint、compile 皆過；Node 753/759，6 個失敗全為 VM 平台問題（測試找 `.venv/bin/python`，但倉庫 `.venv` 是 Windows 版；`@esbuild/win32-x64` 不能在 Linux 執行），與本次修改無關。runner 在 Node 失敗後停止，另以 `python3 -B -m unittest` 跑 fast 的 5 個 Python 模組：52 OK。log：`log/pr13-final-fast-vm.log`、`log/pr13-final-fast-python-vm.log`。
  - `npm run test:golden`（分段執行）：編譯 0；**v2 3/3**（bmi、bmi-quality-analyst、database），快照未變動，VM 無 coverage 故覆蓋率成功路徑未驗證（`log/pr13-final-golden-v2-vm.log`）。**v1 在 VM 無法驗證**：VM 的 Python 沒有 coverage 且無法安裝（網路 403），`full`／`execution`／`batch` 在 coverage-preflight 判為環境受阻（`log/pr13-final-golden-v1-vm.log`），不是快照差異。沒有遇到 `log/golden-runtime` EEXIST。
  - `npm run test:related -- --node caseSpecOracleIntegration --node sidebarDashboardReplay`：10/10（`log/pr13-final-related-vm.log`）。
- **待使用者在 Windows 執行**：`npm run test:fast`、`npm run test:golden`（v1 必須 11/11、v2 必須 3/3；若遇 `log/golden-runtime` EEXIST 先改名保留再重跑）、`npm run test:related -- --node caseSpecOracleIntegration --node sidebarDashboardReplay`。完整 integration 留到 11/15 凍結前。

### 2026-11-11 測試回歸修正（Codex，Windows）

- **僅修改測試與本交接文件**：產品程式、設定、提示詞、所有 golden 快照與 CHANGELOG 均保持 `pr/13-sidebar` 原 `7d27a02` 的內容。未合併主線、未 push。
- **PR #10**：從 `d11ee25` 建立 `9d8c69a`（`test(pr10)`）。`caseSpecOracleIntegration.test.ts` 的共用 pipeline fixture 明確傳入 `qualityAnalyst: 'off'`，涵蓋原有三個規格預測測試；原列內容與所有斷言不變。
- **PR #13**：原有三筆提交已 rebase 到 `9d8c69a`，沒有衝突。`sidebarDashboardReplay.test.ts` 的假 DOM 登記加入 `details` 並讀取 `open` 布林屬性，沿用可延遲派送的 `toggle` 事件。原有六個測試及斷言不變；另加一個中英文 replay 案例，驗證進階設定的開合／toggle 保存、角色資格摘要、存活突變下拉選單的設定訊息。
- 使用者 11/11 完整驗收原有九個新增失敗是本次修正對象；完整 integration 仍需按下方指令重跑並與第 5 節既有 14 案逐案比對，不能以本輪局部通過代替完整驗收。

| 本輪驗證 | 環境 | 結果 | 日誌 |
| --- | --- | --- | --- |
| PR #10 `test:related -- --node caseSpecOracleIntegration` | **Windows 原生** | 3/3 通過，退出碼 0 | `log/pr1111-pr10-spec-windows.log` |
| `npm run check-types` | **Windows 原生** | 通過，退出碼 0 | `log/pr1111-check-types-windows.log` |
| `npm run lint` | **Windows 原生** | 通過，退出碼 0 | `log/pr1111-lint-windows.log` |
| `npm run test:related -- --node caseSpecOracleIntegration --node sidebarDashboardReplay` | **Windows 原生** | 10/10 通過（規格 3、原 sidebar 6、新增 replay 1），退出碼 0 | `log/pr1111-related-windows-final.log` |


### 四個分支最終疊加順序與 HEAD 雜湊
本條線由 4 個 PR 依序疊加（非合併至主線、未 push）：
`lane_edition(8126f94)` → `pr/12a-eval-recording(57acf0d)` → `pr/12b-seeded-bugs(b11cce0)` → `pr/10-survivor-rows(9d8c69a)` → `pr/13-sidebar`

- **`pr/12a-eval-recording`**：HEAD `57acf0d`
- **`pr/12b-seeded-bugs`**：HEAD `b11cce0`
- **`pr/10-survivor-rows`**：HEAD `9d8c69a`
- **`pr/13-sidebar`**：最新 HEAD 見 git log

### 各 PR 實際交付內容摘要（只列程式庫中真實存在者）
1. **PR #12a（評估紀錄與對照組）**：
   - `src/pipeline/caseTable/runCaseTablePipeline.ts`、`runRowStage.ts`：以 v1 `role_events.jsonl` 格式記錄所有 v2 模型呼叫事件（角色名、tokens、耗時、結束原因），產出 `function_knowledge.json` 與 `run_manifest.json` 供批次彙總。
   - `python_scripts/eval_aggregate.py`：支援讀取 `v2_result.json`，新增方法、可用列比例、規格不符數、needs-review 數欄位；占位事件 tokens 標示為「未記錄」。
   - `python_scripts/eval_baseline_plain_llm.py`：一般 LLM 對照組（固定 3 段提示詞：任務說明、`檔案：<檔名>.py`、函式源碼；temperature 0；突變量測失敗標為 `failed`／`mutation-unmeasured`，標準與 v2 統一）。
   - 測試與文件：`python_scripts/test_eval_baseline_plain_llm.py`、`test_eval_aggregate.py`；`eval/README.md` 說明輸出長度無上限差異。

2. **PR #12b（埋 Bug 評估）**：
   - `eval/seeded_bugs/`：建立 16 個語意 bug 目錄（含 `patch.diff`、`mutated.py`、`metadata.json` 與 `witness.py`），涵蓋 6 大類別，均通過語法與行為差異驗證。
   - `python_scripts/eval_seeded_bugs.py`：
     - `prepare` 子命令：將 16 個 bug patch 套用至評估目標副本。
     - `analyze` 子命令：以隔離 runner 在 bug 版環境重跑交付之正式測試檔（支援 `quality_baseline.json` 與 `executable_baseline.json`；無測試檔記為「沒有測試」計入分母）；乾淨版重跑時，僅當 runner 正常、目標被呼叫且來自目標引發之 failure/error 時才算 `failedOnClean=True`（非目標問題記為 `cleanRecheck='unavailable'` 並分開列出）。
   - 測試：`python_scripts/test_eval_seeded_bugs.py`（8/8 全過）。

3. **PR #10（案例表存活突變列）**：
   - `src/roles/qualityAnalyst.ts`：新增 `getSurvivorRowPrompt`（每輪針對單一存活突變提議一組輸入，不寫預期值）與 `parseSurvivorRow`。
   - `python_scripts/basic_mutation_runner.py`：新增 `--capture-mutant` 旗標與 `dual_capture_mutant`（雙版本環境獨立執行比對，相同則判定 `survivor-row-indistinguishable`）。
   - `src/pipeline/caseTable/runRowStage.ts`：整合存活突變補強迴圈（最多 3 次嘗試且依 `qualityNoImprovementLimit=3` 停止；提升分數之案例合併進正式測試）。
   - `src/pipeline/caseTable/rowExecution.ts`：新增 `captureSurvivorRow`；`measureCoverage` 採用動態唯一模組名稱，避免多次量測碰撞。
   - `src/orchestrator.ts`、`package.json`、`package.nls*.json`：新增設定項 `llmUnitTest.qualityAnalyst`（`auto` | `off`，預設 `auto`）。
   - 快照與測試：新增 `test/fixtures/golden/v2/bmi-quality-analyst.json`（已錄製通過），既有 `bmi.json` 與 `database.json` 零變更；`python_scripts/test_mutant_capture.py`（5/5）、`src/test/survivorRow.test.ts`（7/7）、`src/test/caseTableGolden.test.ts`（3/3）。

4. **PR #13（側欄精簡與進階設定收合）**：
   - `src/ui/webviewContent.ts`、`src/ui/SidebarProvider.ts`：
     - 精簡側欄版面配置：主要控制常駐顯示；進階設定（context、thinking、突變設定、需求檔、目標清單匯出入）預設收合且保存使用者狀態。
     - 移除側欄「開始前要求通過角色資格測試」勾選框，「測試連線」直接執行角色資格測試並顯示狀態摘要。
     - 函式選擇改為勾選／取消勾選全檔函式，新增動態「已選 N／M」即時計數。
     - 在「v2 設定」區塊新增「存活突變補強」下拉選單（`auto` 開啟預設 | `off` 關閉），綁定 `llmUnitTest.qualityAnalyst`。
   - 字典與測試：`src/i18n/zh-tw.ts` 與 `src/i18n/en.ts` 中英更新；`src/test/sidebarSimplification.test.ts`（6/6 全過）、`src/test/sidebarPreferences.test.ts`、`src/test/connectionQualification.test.ts`。

### 使用者驗收指令（11/11 測試修正後，在 `pr/13-sidebar` 上原生 Windows 執行）
Python 沿用使用者 11/11 的全過結果；本輪只改 Node 測試。請依序執行以下三個指令：
```powershell
npm run test:fast
npm run test:golden
npm run test:integration
```
> **注意**：`npm run test:integration` 約需 37 分鐘，請在背景執行並只讀取摘要，失敗清單須與第 5 節之 14 個既有失敗逐案比對，不得新增任何失敗。

### 實驗室使用前審閱提醒
> `docs/v2_提示詞_待審.md` 中標示「待審（PR #10）」的 Quality Analyst 存活突變提示詞段落，必須經使用者審閱核准後，方可用於實驗室正式評估。

---

## 2. PR #10 進度（歷史）

### PR #10 案例表存活突變列（2026-11-10 Antigravity）

- 依架構第 5 節、第 1.2 節與使用者 2026-11-09 22:45 決定實作：
  - **Quality Analyst 存活突變提示詞**：`src/roles/qualityAnalyst.ts` 新增 `getSurvivorRowPrompt`（每輪針對單一存活突變，看得到簽名、相依、原始碼與突變點，提議 1 列區分用輸入情境，不允許寫預期值）與 `parseSurvivorRow`（解析為 `CaseRow`，`origin: 'quality-analyst'`）；提示詞全文加進 `docs/v2_提示詞_待審.md` 並標為「待審（PR #10）」。
  - **雙版本捕獲（Dual-version capture）**：`python_scripts/basic_mutation_runner.py` 新增 `get_mutant_source`（AST 替換精確取得突變後原始碼）、`dual_capture_mutant`（在乾淨環境與突變環境分別跑獨立子行程執行並比對結果，相同時回傳 `distinguishable: false`、`reason: 'survivor-row-indistinguishable'`）與 CLI `--capture-mutant` 旗標；`src/pipeline/caseTable/rowExecution.ts` 新增 `captureSurvivorRow`。
  - **案例表存活迴圈整合**：`src/pipeline/caseTable/runRowStage.ts` 於合併測試後，若有存活突變且 `qualityAnalyst !== false`，執行存活突變處理迴圈。每次挑選一個存活突變，請 Quality Analyst 提議一列，雙版本捕獲若無法區分則標為 `survivor-row-indistinguishable`；若能區分則產出單列測試由 runner 執行（可由 Bug Fixer 修正），通過後與既有測試集合併量測突變分數，分數提升則保留合併檔並重設 `noImprovementCount=0`；若未提升則恢復原本基線；受最多 3 次嘗試與 `qualityNoImprovementLimit=3` 門檻控制。
  - **設定開關**：`src/pipeline/caseTable/runCaseTablePipeline.ts` 新增 `qualityAnalyst: 'auto' | 'off'` 設定與型別支援，基線 golden 測試以 `'off'` 執行保持快照零差異。
- 新增單元與整合測試：
  - `python_scripts/test_mutant_capture.py`（5/5 通過，驗證 AST 突變原始碼取得、乾淨/突變環境獨立執行、能區分與不能區分判定、CLI 旗標）。
  - `src/test/survivorRow.test.ts`（7/7 通過，驗證 prompt 格式、解析器、無法區分時標記丢棄、能區分且提升分數時成功合併、最多 3 次嘗試與停止政策）。
- 驗證全數通過：`npm run check-types`（0）、`npm run lint`（0）、`python python_scripts/secret_scan.py`（通過）、`python_scripts/test_mutant_capture.py`（5/5 通過）、Node 整合測試（`survivorRow.test.ts` 7/7、`caseRowStageIntegration.test.ts` 3/3）、`caseTableGolden.test.ts`（2/2 通過，BMI 與 database 快照零差異未重錄）。

---

## 2. PR #12b 進度（歷史）

### PR #12b 埋 bug 評估（2026-11-09 Antigravity，11/10 監督核對後修正）

- 依架構 6.4 節於 `eval/seeded_bugs/` 建立 16 個語意 bug，涵蓋 6 大類型（每類至少 2 個、每個目標最多 2 個，目標選自 `eval_screening/` 有規格來源之函式）：
  - 邊界運算子 (boundary-operator)：3 個（bug_01_bmi_upper_boundary、bug_02_range_non_inclusive、bug_03_char_value_digit_boundary）。
  - 單位或換算 (unit-or-conversion)：2 個（bug_04_bmi_height_unit_scale、bug_05_mod_check_rearrange）。
  - 漏處理的例外 (unhandled-exception)：2 個（bug_06_parse_date_overflow、bug_07_parse_excel_datetime_unhandled_type）。
  - 錯誤的預設值 (wrong-default)：3 個（bug_08_parse_range_default_maxlen、bug_09_html_quote_tab_replacement、bug_10_path_shift_default_shift）。
  - 回傳錯欄位 (wrong-field)：3 個（bug_11_get_remaining_text_return_order、bug_12_parse_auth_reversed_user_pwd、bug_13_format_eta_time_field_order）。
  - 條件反向 (condition-inversion)：3 個（bug_14_html_escape_quote_inversion、bug_15_iban_empty_string_check、bug_16_char_value_digit_condition）。
  - 每個 bug 均驗證：unified diff patch 能乾淨套用、套用後模組仍可 import、witness 呼叫在乾淨版與 bug 版產出不同輸出（記錄於 `meta.json`）。
  - `vehicle_time_utils.py` 原無 docstring，僅在評估副本補上並註明 `docstringAdded: true`。
- `python_scripts/eval_seeded_bugs.py`：
  - `prepare` 子命令：將每個 bug 套用到獨立副本（輸出於指定資料夾，不寫入 repo），產生乾淨版副本與它的 `targets.json`，以及合併所有 bug 的 `targets.json`（路徑為 `bugs/<bug_id>/<sourceFile>`）。
  - `analyze` 子命令（11/10 依監督指示修正）：
    1. 不再以 `terminalStatus` 推斷 bug 版通過，改為只要交付正式測試檔即在 bug 版重跑隔離 runner；未交付測試檔列為「沒有測試」（計入分母、不計分子）。
    2. 乾淨版重跑要求 runner 正常完成、目標確實被呼叫且測試為 failure 或 error（來自目標行為）才算 `failedOnClean=True`；其他非被測行為錯誤列為 `cleanRecheck='unavailable'`（不計分子並另列）。
    3. `find_formal_test_file` 補齊 v1 `quality_baseline.json` 與 `executable_baseline.json` 讀取，支援 `retained-after-failure` 重跑。
- `python_scripts/test_eval_seeded_bugs.py`（8/8 通過）：驗證 patch 套用、`prepare` 結構、三大指標計算、乾淨版 runner 失敗 unavailable 分離、bug 版通過＋乾淨版 assertion 失敗計入、bug 版通過＋乾淨版例外 error 計入、以及 v1 retained-after-failure 測試重跑判定。
- `eval/README.md` 補齊四步驟操作流程說明（第 6 節）。
- 驗證（Windows 原生）：`npm run check-types`（0）、`npm run lint`（0）、`python python_scripts/secret_scan.py`（通過）、`test_eval_seeded_bugs.py`（8/8 通過）。

---

## 2. PR #12a 進度（歷史）

### PR #12a 修正（2026-11-09 Antigravity）

- 依監督 22:50 指示修正：
  1. `eval_baseline_plain_llm.py`：量不到突變分數時 `terminalStatus='failed'`、`reasonCode='mutation-unmeasured'`，保留原因細節；`test_eval_baseline_plain_llm.py` 新增「突變量不到 → failed」測試，3/3 通過。
  2. 對照組提示詞改為三段：第一行「以下是一個 Python 函式，請為它寫 unittest」，第二行「檔案：<檔名>.py」，空一行後接完整函式原始碼；測試斷言完全等於此格式。
  3. `eval/README.md` 寫明輸出長度上限差異（對對照組有利，結果偏保守）。
- Windows 原生驗證：`test_eval_baseline_plain_llm.py` 3/3 通過、`test_eval_aggregate.py` 8/8 通過。

### PR #12a `pr/12a-eval-recording`（2026-11-09 Claude Code）

- `13e3047` docs：記錄 PR #5～#8 驗收合併（`29b4c9d`／`674dab1`／`a52900f`／`8126f94`）、v2 提示詞核准、v1／v2 實驗室比較依序執行。
- `6725a16` feat：v2 每個模型請求以 v1 格式寫 `role_events.jsonl`，角色名 `analyst-scenario`、`analyst-scenario-correction`、`writer-row-setup`、`bug-fixer-row`、`analyst-spec`、`analyst-spec-correction`；timing 事件帶 tokens、`completionReason`、耗時。另寫 `function_knowledge.json`（含 `caseTableResult`）與 `run_manifest.json`，沒有有效列的失敗也寫。orchestrator 只把 `onTiming` 轉傳給既有 `requestLlmApi`，v1 請求不變。
- 本筆 feat／test：
  - `eval_aggregate.py`：讀 `v2_result.json`（終態、突變分數、行覆蓋率、列數、規格不符、needs-review）；新增「方法」與三個 v2 欄；只有占位事件時 tokens／截斷為「未記錄」（JSON 為 `null`），不顯示 0。v1 數字不變（既有 4 個測試照過）。
  - `eval_baseline_plain_llm.py`：提示詞逐字為「以下是一個 Python 函式，請為它寫 unittest」＋完整函式原始碼；temperature 0、`num_ctx`、思考模式可設；同一個隔離 runner、`coverage_read.py`、突變引擎；所有失敗（呼叫失敗、沒有程式碼、語法錯誤、沒有測試方法、逾時、測試失敗、未呼叫目標）都計入分母。`usable` 定義同 v2：測試全過且確實呼叫目標；突變量不到時仍為 usable，原因另記、不算「量到突變分數」。
  - 測試：`test_eval_aggregate.py` 新增三組並列（v1 `eval_screening/gpt_oss20b`、v2 有真實事件、v2 占位事件、對照組；fixture 在 `test/fixtures/eval_three_groups/`）；`test_eval_baseline_plain_llm.py` 以固定回覆假模型驗證可執行／語法錯誤／沒有測試方法／呼叫失敗四種，並確認可被彙總。新模組已登記於 `test/verificationConfig.js`（Python 模組數 62→63）。
  - `eval/README.md` 新增第 4、5 節（對照組用法、三組並列與依序執行）。
- VM 驗證（**非正式**，Linux VM）：check-types 0（`log/pr12a-checktypes-vm.log`）、lint 0（`log/pr12a-lint-vm.log`）、related Node 26/26（caseRowStageIntegration、caseSpecOracleIntegration、verificationRunner、caseTablePipelineIntegration；`log/pr12a-related-node.log`）、Python 10/10（`log/pr12a-python-vm.log`）、v2 整合 10/10（`log/pr12a-v2-integration-vm.log`）、v2 golden 2/2 無差異、快照未動（`log/pr12a-v2-golden-vm.log`）。v1 golden 未動。
- **待使用者在 Windows 執行**：`npm run test:fast`、`npm run test:python`、`npm run test:golden`（v2 有改動）、`npm run test:integration`。

---

## 2-old2. PR #6～#8 進度（疊加分支，見第 0 節 23:50 授權）

### 2026-11-09 13:33 Windows 原生驗證結果（使用者執行，`pr/08-spec-oracle`）

證據：`log/pr6-8-windows-fast-python-golden.log`（使用者貼上的完整輸出）。log 本身沒有印出 commit；執行時分支最新 commit 是 `7fe7530`，盤點數量（Node 101/292、Python 62 個檔）也和該版本一致。

| 指令 | 結果 |
| --- | --- |
| `npm run test:fast` | check-types、lint、compile 通過；Node 811 tests／811 pass／0 fail／0 skip（776＋v2 fast 測試 35：caseTable 20、caseScenarioPrompt 6、caseRowTests 6、specPromptBlindness 3）；Webview 語法通過；Python fast 48/48；結尾印出 `Selected scope passed` |
| `npm run test:python` | 62 個檔、939 tests，OK（4 skips）；history secret scan 通過 |
| `npm run test:golden` | **v1 11/11**（full、execution、writer-failure、stub、batch 五個情境皆 passed，快照零差異）；**v2 2/2**（bmi、database 在 Windows Python 3.13 上與 VM 錄製的快照一致，未重錄） |

仍待執行：完整 `npm run test:integration`，跑完後逐案比對第 5 節既有的 14 個失敗；v2 覆蓋率成功路徑也要在 Windows 確認（`caseRowStageIntegration` 屬於 integration，這次沒有跑）。


### PR #6 `pr/06-v2-scenario`（2026-11-09 Claude Code）

- **修改／新增檔案**：
  - 設定：`package.json`、`package.nls.json`、`package.nls.zh-tw.json` 新增 `llmUnitTest.pipelineVersion`（v1｜v2-case-table，預設 v1）、`llmUnitTest.specOracle`（auto｜off，預設 auto）、`llmUnitTest.requirementsFile`（預設空）。
  - 分流：`src/orchestrator.ts` 只在 `executeSingleFileAnalysis` 加 12 行：讀設定，是 v2 就在原本的 import fixture 與 target budget 範圍內呼叫 `runCaseTablePipeline`；v1 路徑不變。
  - v2 入口：`src/pipeline/caseTable/runCaseTablePipeline.ts`（facts → 需求檔 → 情境請求 → 最多 8 列 → 格式錯誤行重問一次 → Python 驗證 → `case_table.json`＋`case_table_rejections.json`；沒有任何有效列時拋 `model-format`／`no-valid-case-rows`，但表格仍寫入）。
  - 事實擷取：`python_scripts/case_table_facts.py`（新）＋ `src/pipeline/caseTable/caseTableFacts.ts`。相依名稱＝目標模組可解析的點名稱（`_connect`、`sqlite3.connect`、`os.path.exists`），或由這些呼叫綁定的區域變數上的呼叫（`cur.fetchone` → patch `_connect`、chain `()`,`cursor`,`()`,`fetchone`）；`with … as x` 會加上 `__enter__`；builtins 只收 `open`、`input`（`create: true`）。巢狀函式不掃描。
  - 需求檔：`src/pipeline/caseTable/requirements.ts`（每行 `R1: 描述`，接受全形冒號與清單符號，重複 id 拋錯；讀不到或重複時是 `environment` 失敗，在任何模型請求之前）。
  - 提示詞：`src/roles/semanticAnalyzer.ts` 末尾新增 `CASE_SCENARIO_ROW_LIMIT=8`、`getCaseScenarioPrompt`、`getCaseRowCorrectionPrompt`、`parseCaseRows`（包裝 PR #5 的解析器並套用列數上限）。舊函式沒動。全文見 `docs/v2_提示詞_待審.md`（新）。
  - `PYTHON_TOOLS` 新增 `caseTableFacts`、`caseRowValidator`。
  - PR #5 解析器回傳新增 `rowLines`（每列原始行號）。
  - 側欄：`src/ui/webviewContent.ts`、`src/ui/SidebarProvider.ts`、`src/i18n/{en,zh-tw,messages}.ts`：「流程版本」選單、v2 時顯示「預期值來源」選單與需求檔選擇／清除。設定值只接受宣告的列舉，分析進行中不可改。
  - 測試：`src/test/caseScenarioPrompt.test.ts`（fast，6）、`src/test/caseTablePipelineIntegration.test.ts`（integration，4，固定回覆＋真 Python 工具）、`python_scripts/test_case_table_facts.py`（5）；`verificationRunner.test.ts` Python 模組數 58→59。
- **設計判斷（請監督確認）**：
  1. 重問只針對以 `{` 開頭的壞行；純文字說明行（例如「Here are the scenarios:」）直接記錄、不重問，避免浪費請求。
  2. 驗證器判為無效（簽名不符、相依不存在）的列標 `invalid`，**不重問**；重問只限解析層的格式錯誤。
  3. 超過 8 列的處理：先收下前 8 個有效列，其餘記錄 `row-limit`；已滿 8 列時壞行也不再重問。
  4. 批次模式下 v2 目標會 attach 到批次資料夾，但 PR #6 還沒有寫終態，批次彙總會把它算成未完成；終態在 PR #7 補上。
- **驗證（Linux VM，不是正式結果）**：check-types 0（`log/pr6-check-types.log`）、lint 0／0 warning（`log/pr6-lint.log`）、test:webview 通過（`log/pr6-webview.log`）、related 71/71（caseScenarioPrompt、caseTable、caseTablePipelineIntegration、verificationRunner、localization、webviewContent、sidebarPreferences、readabilityImprovements；`log/pr6-related-node.log`）、Python 新模組 24/24（test_case_table_facts＋test_case_row_validator，VM Python 3.10）。
- **待使用者在 Windows 執行**：`npm run test:fast`、`npm run test:python`、`npm run test:golden`（v1 必須零差異：v1 路徑只多一個讀設定的判斷）。

### PR #7 `pr/07-capture-rows`（2026-11-09 Claude Code）

- **新增**：
  - `python_scripts/case_capture_runner.py`：一列一個行程；在 `runtime_policy.guarded_runtime` 內 import 目標模組並呼叫。依 PR #6 facts 的 `patch`／`chain` 在目標模組命名空間 patch（`mock.patch.object`），區域呼叫鏈設定在同一個 MagicMock 上；`raise` 的例外名稱先找 builtins，再從目標模組解析。輸出回傳值（必須能 `repr`→`literal_eval` 還原）或例外（名稱、MRO、測試可用的參照）。行程會設 `sys.dont_write_bytecode`，TS 呼叫時也加 `-B`（寫 `__pycache__` 在 guard 下會被擋）。
  - `python_scripts/case_row_assertions.py`：比對 Bug Fixer 修正前後每個 `self.assert*` 的預期部分。
  - `src/pipeline/caseTable/rowToTest.ts`、`rowExecution.ts`、`runRowStage.ts`；`runCaseTablePipeline.ts` 在案例表之後跑 row stage，寫出 `v2_result.json`、`final_report.md`、`v2_runs/`（每次執行的測試檔與 runner 證據）、`test_case_table.py`。
  - 提示詞：`unittestWriter.ts` 的 `getRowSetupPrompt`／`parseRowSetupResponse`、`bugFixer.ts` 的 `getRowFixPrompt`／`parseRowFixResponse`（全文已列入 `docs/v2_提示詞_待審.md`）。
  - v2 golden：`src/test/caseTableGolden.test.ts`＋`test/fixtures/golden/v2/{bmi,database}.json`；`test/run_golden_tests.js` 在 v1 之後執行它。**`--update` 只影響 v1；v2 只能用 `UPDATE_CASE_TABLE_GOLDEN=1` 錄製。**
  - 測試：`src/test/caseRowTests.test.ts`（fast，6）、`src/test/caseRowStageIntegration.test.ts`（integration，2）、`python_scripts/test_case_capture_runner.py`（6，每案子行程）、`python_scripts/test_case_row_assertions.py`（3）；Python 模組數 59→61。
- **修改**：`src/orchestrator.ts` 分流多傳 1 行 mutation 設定（沿用 v1 的 `mutationEngine`／`mutationWorkers`／`normalizeExecutionSettings(params).mutpyTimeout`）；`pythonTools.ts` 新增 `caseCapture`、`caseRowAssertions`；PR #6 整合測試改傳 `runRows: false`（只測案例表階段）。
- **與指示不同之處（請監督確認）**：
  1. 沒有重用 `tier1TestFileBuilder`：它的輸入是 trace 事實、沒有 mock 支援，而 v2 每列都可能 patch 相依；改由 `rowToTest.ts` 依相同結構產生。
  2. 沒有重用 `mock_scaffold_generator.py` 與 `trace_value_codec.py`：patch 位置改由 PR #6 facts 決定（目標模組命名空間＋呼叫鏈）；值只接受字面值（`repr` 可被 `literal_eval` 還原），回傳物件的列標 `capture-failed`（`return-not-literal`）。
  3. 覆蓋率還沒量：`usable` 不需要覆蓋率，留到 PR #9 的 `quality-passed`。
  4. 執行單一方法時不傳 `--test-progress`：該功能用到 Python 3.11 的 `co_qualname`，VM 的 3.10 會壞；v2 不需要進度串流（v1 不受影響）。
  5. v2 golden 用 builtin 突變引擎（不依賴外部套件，結果可攜）。
- **限制**：模組以檔名 stem import（目標資料夾與專案根加入 import path），套件內相對 import 的模組目前會 capture 失敗；實例方法每列都需要一次 Writer setup。
- **驗證（Linux VM，不是正式結果）**：check-types 0（`log/pr7-check-types.log`）、lint 0／0 warning（`log/pr7-lint.log`）、related 62/62（`log/pr7-related-node.log`）、Python 四個新模組 33/33（`log/pr7-python-vm.log`）。v2 golden：在 VM（Python 3.10）錄製（`log/pr7-v2-golden-record-vm.log`）後再比對 2/2（`log/pr7-v2-golden-compare-vm.log`）：BMI usable，5 列中 4 列通過、1 列 invalid，builtin 突變 63/96＝65.6；資料庫 usable，3 列通過、1 列未 mock 而 `capture-failed`（isolation-blocked），突變 27/34＝79.4。v1 golden 檔案未改動。
- **待使用者在 Windows 執行**：`npm run test:fast`、`npm run test:python`、`npm run test:golden`（v1 必須零差異；v2 在 Windows Python 3.13 上比對。若 v2 有差異，**先回報差異，不要直接重錄**，因為快照是在 VM 的 3.10 上錄的）。

### PR #8 `pr/08-spec-oracle`（2026-11-09 Claude Code）

- **新增**：`src/pipeline/caseTable/specSources.ts`、`src/roles/specOracle.ts`、`src/pipeline/caseTable/oracleDecision.ts`、`src/pipeline/caseTable/specMismatchReport.ts`、`python_scripts/case_oracle_compare.py`；測試 `src/test/specPromptBlindness.test.ts`（fast，2）、`src/test/caseSpecOracleIntegration.test.ts`（integration，3）、`python_scripts/test_case_oracle_compare.py`（4）；Python 模組數 61→62。
- **修改**：`runCaseTablePipeline.ts`：`specOracle=auto` 且有規格來源時，把 `createSpecDecider` 當作 row stage 的 `decideExpected`；寫出 `spec_mismatch.json/md`、`test_spec_mismatch.py`；`v2_result.json`／`final_report.md` 加入規格統計；另外寫 `function_knowledge.json`、`run_manifest.json`、`role_events.jsonl`，讓批次彙總讀得到 v2 目標。`runRowStage.ts` 回傳每列 setup。`batchJournal.ts`：`specMismatchCount` 改為累加各目標 `function_knowledge.json` 的值（v1 目標沒有這個欄位，仍是 0）。`pythonTools.ts` 新增 `caseOracleCompare`。
- **設計判斷（請監督確認）**：
  1. 「有規格」＝有 docstring 或需求檔；只有型別註記不算（型別無法決定值）。README 尚未納入。
  2. basis 驗證只比對 docstring 與需求描述（去掉 `docstring:`、`R2:` 之類的標籤、空白正規化、至少 6 個字元）；型別註記與函式名稱都算弱依據。3 次預測的 basis **全部**驗證通過才算 `spec-mismatch`，否則 `needs-review`。
  3. 任何一次預測（含一次修正）仍無法解析，或 3 次不一致 → `prediction-unstable`；實際結果不是字面值 → 維持 `observed-unconfirmed`，不列規格不符。
  4. 規格不符的列狀態停在 `captured`（不產生正式測試）。`test_spec_mismatch.py` 的例外若不是常見內建例外，會用 `Exception` 加類別名稱檢查。
  5. 「側欄顯示規格不符數」目前透過側欄的執行紀錄（log）顯示一行統計；結果卡片的 UI 整合留到之後。
- **驗證（Linux VM，不是正式結果）**：check-types 0（`log/pr8-check-types.log`）、lint 0／0 warning（`log/pr8-lint.log`）、related 70 個中 69 個通過（`log/pr8-related-node.log`）；唯一失敗是 v1 的 `batchJournalIntegration`「real batch command…」，原因是 VM 的 Python 沒有 `coverage`（`coverage-preflight`／environment），與本 PR 無關，須在 Windows 重跑確認。規格整合測試 3/3（`log/pr8-spec-integration-vm.log`）、Python 五個 v2 模組全過（`log/pr8-python-vm.log`）、v2 golden＋row stage 4/4（`log/pr8-v2-golden-and-rows-vm.log`；v2 golden 用 `specOracle: 'off'`，所以不受影響）。v1 golden 檔案未改。
- **待使用者在 Windows 執行**（PR #6～#8 一起）：`npm run check-types`、`npm run lint`、`npm run test:fast`、`npm run test:python`、`npm run test:golden`（v1 必須零差異，v2 必須通過）；時間足夠時背景跑 `npm run test:integration`，逐案比對第 5 節既有的 14 個失敗。

### 2026-11-09 19:15 Windows 完整 integration 結果（使用者執行，`pr/08-spec-oracle`）

- 證據：`log/pr6-8-windows-integration.log`（使用者貼上的完整輸出）。log 沒有印出 commit；從 log 內的時間戳（07:46 UTC＝15:46 台灣時間）判斷，執行時分支最新 commit 是 `ce9d286`，程式內容等同 `7bbf8a5`，之後沒有程式變動。
- **Node integration**：191 個檔、1065 tests／1048 pass／17 fail（14 個葉節點＋3 個父測試）／0 skip／0 cancelled。
- **與第 5 節既有 14 個失敗逐案比對：檔案、完整案例名稱與第一個錯誤全部相同，新增失敗 0。**
  - bmiFocused preserved-seed：`retained-after-failure` vs `passed`；modified-seed：`4 !== 6`
  - bmiPreservation：`1 !== 2`
  - mutationImprovement：`4 !== 1`
  - numericSkill：`1 !== 2`
  - parameterFixture：`5 !== 3`
  - reviewerDemo：`5 !== 2`
  - roleOrchestrator：`1 !== 3`
  - writerOutputRecovery：repeat-length `5 !== 2`；measured-too-slow 與 qualification-consumed-retry 為同一句計數斷言
  - writerRevision：stop／length `11264 !== 8192`、multi-finding `0 !== 1`
  - 3 個父測試也和以前相同（BMI keeps an executed seed…、formal Writer length recovery…、formal full Writer revision…）。
- 與 PR #3 那次比較：Node tests 1053→1065（PR #5～#8 新增的 integration 測試）。v2 新增的整合測試全部通過，共 10 項：caseTablePipelineIntegration 4、caseRowStageIntegration 3、caseSpecOracleIntegration 3。v1 的 `batchJournalIntegration`「real batch command…」在 Windows 通過（VM 失敗只是因為缺 coverage）。
- **Python integration 這次沒有執行**：verification runner 在 Node 失敗後就停止（`[failed] Node regressions`），和 PR #3 時 Codex 用自訂腳本強制補跑不同。Python 的佐證如下：
  - `npm run test:python`（62 個檔全量，包含 57 個 integration 檔）在 `7fe7530` 已通過 939 tests；
  - 之後 Python 只改了 `case_row_assertions.py`（別名規則）與五個 v2 測試模組（匯入路徑），這五個模組已在 `7bbf8a5` 用 Windows related 通過 50/50；
  - 其餘 Python 檔自 `7fe7530` 起沒有變動。
  - 若要嚴格的同版本證據，可再跑一次 `npm run test:python`（約 13 分鐘）。
- 結論：PR #5～#8 已完成驗證清單上的所有 Windows 項目，可交監督與使用者驗收。

### 2026-11-09 15:00 Windows 結果與 Python 測試單獨執行修正（`pr/08-spec-oracle`，Claude Code，test(pr07)）

- **使用者 Windows `npm run test:golden`（`aa9d619`）**：v1 11/11（五個情境皆 passed），v2 2/2。Windows `.venv` 有 coverage，輸出中沒有「未驗證」提示行，而 v2 golden 仍通過，表示 bmi 與 database 都通過 `coverage.available === true`、`linePercent` 在 0～100、`executableLines > 0` 的斷言：**v2 覆蓋率成功路徑已在 Windows 驗證**。
- **使用者 Windows `npm run test:related -- --python test_case_row_assertions` 失敗**：`ModuleNotFoundError: No module named 'case_row_assertions'`。原因是 v2 新增的五個 Python 測試模組沒有把 `python_scripts` 加入 `sys.path`；既有測試模組都會自己加。在完整 `test:python` 中能通過，只是因為同一行程中較早的模組已經加過路徑。屬於測試檔的 C 類問題，產品程式不受影響。
- **修正**：`test_case_row_validator.py`、`test_case_table_facts.py`、`test_case_capture_runner.py`、`test_case_row_assertions.py`、`test_case_oracle_compare.py` 都在 import 前加入 `sys.path.insert(0, <本檔所在目錄>)`，比照既有模組。
- **驗證（Linux VM，不是正式結果）**：五個模組各自在 repo 根目錄、不設 `PYTHONPATH` 單獨執行全部通過（19、5、9、13、4 項；`log/pr7f-<模組>-alone.log`）；五個一起執行 50 項通過（`log/pr7f-python-together-vm.log`）。
- **使用者 Windows 重跑（`7bbf8a5`，2026-11-09 15:03）**：`npm run test:related -- --python test_case_row_assertions --python test_case_row_validator --python test_case_table_facts --python test_case_capture_runner --python test_case_oracle_compare` → 5 個模組 50 tests OK，結尾印出 `Selected scope passed`。完整 `npm run test:integration` 仍待執行。

### 2026-11-09 14:45 v2 golden 強制驗證覆蓋率成功路徑（`pr/08-spec-oracle`，Claude Code，test(pr07)）

- 監督核對：`caseRowStageIntegration` 對覆蓋率只斷言「available 或有原因碼」，v2 golden 不記錄覆蓋率，VM 也沒有 coverage 套件，所以 v2 覆蓋率的成功路徑從未被驗證過。
- `src/test/caseTableGolden.test.ts`：先用 pipeline 同一個直譯器（`resolvePythonExecutable`）執行 `python -c "import coverage"`。
  - 成功時（例如 Windows `.venv` 的 coverage 7.16.0），bmi 與 database 兩個情境都必須 `coverage.available === true`、`linePercent` 在 0～100、`executableLines > 0`；不符合就失敗，訊息會印出 `reasonCode`。
  - 失敗時（VM），照常比對快照，並以 `console.log` 與 test diagnostic 印出「[v2 golden] coverage 套件不存在，覆蓋率成功路徑未驗證」。
  - 覆蓋率數值不寫入快照，快照未重錄。
- **驗證（Linux VM，不是正式結果）**：check-types 0（`log/pr7e-check-types.log`）、lint 0／0 warning（`log/pr7e-lint.log`）、v2 golden 2/2，有印出提示行（`log/pr7e-v2-golden-vm.log`）。v1 golden 未動。
- **待使用者在 Windows 跑 `npm run test:golden` 與 `npm run test:related -- --python test_case_row_assertions`**。Windows 有 coverage，`test:golden` 這次會真正斷言 v2 覆蓋率成功路徑。如果因為覆蓋率而失敗，表示 v2 的覆蓋率程式本身有問題（請貼出訊息裡的 `reasonCode`），**不要放寬斷言**，改列入第 3 節處理。完整 `npm run test:integration` 也仍待執行。

### 2026-11-09 13:50 別名規則（`pr/08-spec-oracle`，Claude Code，fix(pr07)）

- `case_row_assertions.py` 的 `target-rebound` 新增別名檢查：呼叫前 setup 的綁定來源（`=`、註記指定、`+=`、walrus、`for`／comprehension 的 iter、有 `as` 的 with、函式與 lambda 的預設值）只要**運算結果就是受保護物件本身**就拒絕。受保護物件包括：`target_module`、受測模組別名、從受測模組 import 的名稱、被測函式名稱與類別名稱、`X.<目標名稱|類別名稱|__dict__>`（X 為上述根名稱或 `instance`）、`getattr`／`vars` 套在受保護物件上的結果、以及包含它們的 tuple／list／set／dict／條件運算式。只是「使用」模組的運算式不算別名，例如 `target_module.Helper(scale=2)`、`target_module.LIMIT`。
- 測試（`test_case_row_assertions.py`，13 項）：監督的例子、`t = target_module`、`f = getattr(target_module, 'bmi')`、`(t,) = (target_module,)`、`t, n = target_module, 1`、`f = target_module.bmi`、模組別名轉綁、from-import 名稱轉綁、walrus、for、comprehension、註記指定、預設參數、`vars(target_module)`、`__dict__[...]`、條件運算式都被拒；只改 setup（建構物件、補 import、讀常數、comprehension 建物件）仍被接受。
- **已知殘留（請監督判斷）**：把受保護物件當成**呼叫參數**傳給 setup 裡另外定義的函式（例如 `def f(m): m.bmi = ...` 接著 `f(target_module)`），靜態規則沒有攔，因為 `mock.patch.object(target_module, '其他相依')` 這類合法 setup 也是同一種寫法。真實目標仍須被執行（`targetObserved`），但回傳值可能被包裝。若要禁止，屬於規則變更，需要另外決定。
- **驗證（Linux VM，不是正式結果）**：Python 五個 v2 模組 50 項全過（`log/pr7d-python-vm.log`）；row stage 3/3＋**v2 golden 2/2 無差異**（`log/pr7d-rows-golden-vm.log`）。TS 沒有修改，所以不重跑 check-types／lint。v1 golden 未動。
- **待使用者在 Windows 跑 `npm run test:integration`**（完整背景執行，跑完後逐案比對第 5 節既有的 14 個失敗；同時確認 v2 覆蓋率 `coverage.available`）。`test:python` 有改到 python_scripts，建議一併重跑。

### 2026-11-09 13:00 單列修正契約加嚴（`pr/08-spec-oracle`，Claude Code，fix(pr07)）

- `python_scripts/case_row_assertions.py`：新增 `post-call-changed`（比對方法本體從第一個含被測呼叫的頂層陳述式到結尾的 `ast.dump` 序列；我們產生的方法中，該陳述式通常是包住呼叫的 `with mock.patch...`，所以 mock 設定也一併凍結），以及 `target-rebound`（只檢查呼叫前的 setup）。受保護的根名稱包含 `target_module`、`import <受測模組> [as X]` 的別名、`from <受測模組> import Y` 的名稱；屬性或下標的指定、刪除、augmented assignment 只要寫入的運算式中出現受保護名稱就算違反，例如 `vars(target_module)['f'] = …`。重新指定 `target_module`、被測函式名稱、類別名稱或 `instance.<方法>`，對它們呼叫 `setattr`／`delattr`，或以 `mock.patch('模組.目標')`／`patch.object(受保護物件, '目標')` patch 被測目標，都算違反。請求新增 `module`、`target` 欄位，由 `rowExecution.fixPreservesContract` 帶入。
- 第 4 點核對結果：**已經有**。`rowExecution.runTestFile` 的 `targetObserved` 讀 runner 的 target-invocation 證據（`observed`：只有來源檔中真正的目標 code object 被執行時才為 true，且 `status` 必須是 passed）；`runRowStage` 只有 `passed && targetObserved` 才轉 `test-passed`，否則為 `test-failed`（`target-not-called`），合併測試與覆蓋率也同樣要求。新增整合測試證明：用 lambda 換掉目標的測試，unittest 會通過，但 `targetObserved=false`。
- 測試：`test_case_row_assertions.py` 12 項（原 7 項，加上 A 例重新指定結果→`post-call-changed`、B 例 lambda 換目標→`target-rebound`、呼叫後加 `print` 或 `pass` 被拒、只改註解被接受、`setattr`／`del`／`+=`／`patch.object` setup／`mock.patch('health.bmi')`／別名重綁／`vars()` 寫入／重綁 `target_module`／重綁目標名稱都被拒、用 `with patch.object` 包住呼叫→`post-call-changed`、只改呼叫前 setup 與 docstring 被接受）；`caseRowStageIntegration.test.ts` 新增 targetObserved 測試（3/3）。
- **驗證（Linux VM，不是正式結果）**：check-types 0（`log/pr7c-check-types.log`）、lint 0／0 warning（`log/pr7c-lint.log`）、related 45/45（`log/pr7c-related-node.log`）、row stage 3/3（`log/pr7c-rows-vm.log`）、Python 五個 v2 模組共 49 項全過（`log/pr7c-python-vm.log`）、**v2 golden 2/2 無差異**（`log/pr7c-v2-golden-vm.log`）。v1 golden 未動。
- **待使用者在 Windows 執行**：`npm run test:fast`、`npm run test:python`、`npm run test:golden`。

### 2026-11-09 監督核對後修正（`pr/08-spec-oracle`，Claude Code）

依第 0 節「2026-11-09 監督核對 PR #6～#8 後的決定」逐項處理：
1. **Bug Fixer 契約（C 類）**：`python_scripts/case_row_assertions.py` 重寫，回傳 `accepted` 與 `violations`（`target-call-changed`、`assertion-changed`、`mock-changed`、`control-flow-added`、`method-renamed`、`unparseable`）。每個被測呼叫與每個 assert 呼叫都比對整個 AST，以及外層的 try／if／迴圈／非 patch 的 with 結構；return 數不得增加。`rowExecution.fixPreservesContract` 取代舊函式，被拒原因寫入 log。測試涵蓋改參數、改 kwargs、結果換常數、改或刪斷言、刪或改 mock、加 try/except、加 if、加 return 都被拒，只改 setup 被接受（`test_case_row_assertions.py` 7 項）；PR #7 整合測試第二次修正改成只動 setup（被接受但預期值仍錯，所以 test-failed）。
2. **temperature 0.7**：`AnalysisParams.requestTemperature`（選填）。只在有值時改變請求：本機 `options.temperature`（沒值時仍是原本的 0）；Custom 與 Cloud 只在有值時才加入 temperature 欄位（沒值時請求內容與原本完全相同）。v2 分流的 `requestModel` 第三個參數帶 `{ temperature }`；只有 `oracleDecision` 的規格預測與它的修正請求傳 `SPEC_PREDICTION_TEMPERATURE = 0.7`。整合測試斷言只有規格請求帶 0.7。
3. **拿掉 Scenario**：`specOracle.ts` 的規格提示詞與修正提示詞都不含情境；`specPromptBlindness.test.ts` 加入「不含情境文字」斷言，規格整合測試也逐一檢查實際提示詞。
4. **一般呼叫寫法**：`formatSpecCall`，例如 `bmi(70, 1.75)`、`f(1, key='a')`、kwargs 為空時不顯示；key 不是合法識別字時保留 `**{...}`。
5. **覆蓋率（A 類）**：`rowExecution.measureCoverage`：合併測試通過後，另外以 `--coverage-source` 跑一次，再用 `coverage_read.py`＋`assessTargetCoverageEvidence` 算目標行覆蓋百分比、缺漏行與分支；結果寫進 `v2_result.json`（`coverage`）與 `final_report.md`。失敗時記錄原因碼（`coverage-run-failed`、`coverage-read-failed`、`coverage-failed` 或工具給的原因），不影響 usable。**VM 沒有 coverage 套件，只驗證到失敗路徑；成功路徑待 Windows。**
6. **結果卡片（A 類）**：v2 結束時送出 `updateCoverage`（突變分數、行覆蓋）與 `updateOutcome`（`outcome` 標籤加上 `caseTable: { tier, usableRows, totalRows, specMismatch }`）；`webviewContent.ts` 新增 `getCaseTableBadge`，i18n 新增 `caseTableRows`、`caseTableSpecMismatch`、`caseTableTitle`（中英）。orchestrator 分流只多傳 `postMessage`。
7. **patch 位置測試（A 類）**：`test_case_capture_runner.py` 新增 `PatchLocationTests`：`from pkg import dep` 的 facts 為 patch `dep`（受測模組命名空間），`import pkg` 為 patch `pkg.dep`；真正的 `pkg.dep` 會拋例外，capture 回傳 42 證明 patch 位置正確；另驗證未 mock 時真的呼叫到原相依。
8. `docs/v2_提示詞_待審.md` 已重新產生（規格提示詞與 Bug Fixer 說明更新）。**v2 golden 比對 2/2，沒有差異，未重錄**（golden 用 `specOracle: 'off'`、沒有走 Bug Fixer，覆蓋率不在快照內）。v1 golden 未動。
- **驗證（Linux VM，不是正式結果）**：check-types 0（`log/pr8b-check-types.log`）、lint 0／0 warning（`log/pr8b-lint.log`）、test:webview 通過（`log/pr8b-webview.log`）、related 95/95（含 cloudApi、customApi、webviewContent、localization；`log/pr8b-related-node.log`）、row stage＋規格整合 5/5（`log/pr8b-rows-spec-vm.log`）、Python 五個 v2 模組全過（`log/pr8b-python-vm.log`）、v2 golden 2/2（`log/pr8b-v2-golden-vm.log`）。
- **待使用者在 Windows 執行**：`npm run test:fast`、`npm run test:python`、`npm run test:golden`（v1 必須零差異：v1 請求在沒有 `requestTemperature` 時內容不變；v2 必須通過），以及 v2 覆蓋率成功路徑（跑一次 v2 或 `caseRowStageIntegration`，確認 `coverage.available` 為 true）。

## 2-old. PR #5 進度與下一步

### 2026-11-08 Claude Code 開始 PR #5

- 起點：`lane_edition` 本機 HEAD `474e4e5`（PR #3 合併），開分支 `pr/05-case-table`。
- PR #3 push 待辦：VM 對 `github.com` 的連線被代理擋下（HTTP 403），無法確認遠端 ref，也無法 push。使用者要在 Windows 執行：`git fetch origin`，確認 `git rev-parse origin/lane_edition` 是 `19d7394`，然後 `git push origin lane_edition`。若遠端不是 `19d7394`，不要 rebase 或 force，先回報。
- 範圍（使用者指定）：只建 `src/pipeline/caseTable/` 型別、逐行解析、`python_scripts/case_row_validator.py` 與單元測試；不接 orchestrator、不改 v1、不寫提示詞。
- 環境限制：本 agent 的 shell 是使用者電腦上的 Linux VM。`.venv` 是 Windows 的 Python 3.13，VM 裡不能用，所以 Python 測試先用 VM 的 Python 3.10 驗證；正式 `test:fast`／`test:python` 要在 Windows 原生執行。

#### 下一步

- [x] 1. `caseTable.ts` 型別、`caseRowParser.ts` 逐行解析、`caseRowValidation.ts`（驗證器請求與結果套用）＋ `src/test/caseTable.test.ts`（13 tests）
- [x] 2. `case_row_validator.py` ＋ `test_case_row_validator.py`（13 tests）
- [x] 3. 加進 fast（`caseTable`）與 `test:python` 清單；`verificationRunner.test.ts` 的 Python 模組數 57→58、末尾清單補上新模組（與 PR #2 同樣做法）；CHANGELOG 4 行。commit `c7e17fe`
- [x] 3b. 依第 0 節「PR #5 案例表設計決策」補強（commit `0dcec49`）：args 單元素包裝、`decorated`、`mocks` 安全切段、`case_table.json` 讀寫（`caseTableStore.ts`）、狀態轉移純函式 `transitionCaseRow`。
- [ ] 4. **Windows 原生驗證**：`npm run test:fast` ✅ 2026-11-08 23:37 使用者執行，結束時印出 `Selected scope passed`：check-types、lint、compile、Node 796 tests／796 pass／0 fail／0 skip（比 PR #3 的 776 多出 caseTable 20 個）、Webview 語法、Python fast 48/48 OK（`log/pr5-fast-windows.log`）。`npm run test:python` ❌ 尚未執行（指令誤貼成 `test:pythonnpm`，npm 回報 Missing script），**仍待使用者執行**。原文：`npm run test:fast` 與 `npm run test:python`，貼摘要（通過／失敗數）。預期 Node fast 比 PR #3 的 776 多出本 PR 的 `caseTable.test.ts`（20 tests），`test:python` 多 1 個模組（19 tests）。全過後交監督驗收。PR #5 完成後不自行開始 PR #6

#### 第二版（`0dcec49`）內容

- `case_row_validator.py`：`args` 解析出來不是 tuple 時包成 `(value,)` 再綁定；成功時回傳 `normalizedArgs`（`repr` 產生，例如 `"(70,)"`、`"([1, 2],)"`）與 `normalizations: ["args-wrapped-single"]`；包裝後仍綁不上就照舊拒為 `signature-mismatch`，且不回傳 `normalizedArgs`。報告新增 `decorated`（布林，永遠存在）。**解讀**：`staticmethod`、`classmethod` 不算，因為驗證器已依它們調整 self／cls；其他任何裝飾器都算 `decorated: true`。裝飾器名稱不寫入報告。
- `applyCaseRowValidation` 改為回傳 `{ rows, decorated }`；套用 `normalizedArgs` 到 `call.args` 並把 `normalizations` 存在列上。報告缺 `decorated`、`normalizedArgs` 與 `normalizations` 不成對、或對 needs-setup 列回傳 `normalizedArgs` 時，視為工具錯誤並拋錯。
- `parseCaseMocks`：只在字串字面值（單／雙引號，含 `\` 跳脫）與括號之外的 `;` 切段；引號或括號不成對時拒為 `invalid-mocks`。`->` 本來就只在相依名稱後第一次出現處切開，值裡的 `->` 不受影響。
- `caseTableStore.ts`：`writeCaseTable(directory, table)` 先驗證，再寫 `case_table.pending.json` 並 `renameAtomicSync` 成 `case_table.json`；`readCaseTable(directory)` 驗證 `version`、`target`、每一列的每個欄位（含未知欄位、重複 id、列舉值），錯誤拋 `CaseTableFormatError`（`code: 'case-table-invalid'`，`field` 指出位置，如 `rows[0].status`）。檔案不存在時保留原本的 `ENOENT`。
- `transitionCaseRow(row, next, reason?)`：只允許 `proposed→invalid|captured|capture-failed`、`captured→test-generated`、`test-generated→test-passed|test-failed`；其他拋 `case-row-transition-invalid`。轉到失敗狀態（invalid、capture-failed、test-failed）必須給原因碼，否則拋 `case-row-transition-reason-required`；轉到其他狀態會清掉舊的 `reason`。

#### 第二版驗證（Linux VM，**不是正式結果**）

| 驗證 | 結果 | 證據 |
| --- | --- | --- |
| check-types | 結束碼 0 | `log/pr5-v2-check-types.log` |
| lint | 結束碼 0，0 warning | `log/pr5-v2-lint.log` |
| test:related（Node：caseTable、verificationRunner、atomicRename） | 39/39 通過（caseTable 19） | `log/pr5-v2-related-node.log` |
| Python 新模組（VM Python 3.10，`PYTHONPATH=python_scripts`） | 19/19 通過 | `log/pr5-v2-python-vm.log` |
| secret scan（tracked files） | 通過 | `log/pr5-v2-secret-scan.log` |
| golden／integration | 未跑：本 PR 不碰 v1，`test/fixtures/golden/` 無修改 | – |

**第三版（監督 23:30）**：新增「所有選填欄位＋needsSetup call」往返測試，caseTable 20 tests。VM：check-types 0（`log/pr5-v3-check-types.log`）、lint 0／0 warning（`log/pr5-v3-lint.log`）、related 40/40（`log/pr5-v3-related-node.log`）。Python 未改，維持 19/19。**仍不是正式結果。**

**待使用者在 Windows 執行**：`npm run test:fast`、`npm run test:python`（見第 4 步；Node fast 預期多 20 個 caseTable tests）。VM 的 Python 是 3.10、Windows `.venv` 是 3.13，新驗證器已避開版本差異（stub 用 `ast.unparse` 產生原始碼），但仍需 Windows 實跑確認。

#### 實作內容

- `parseCaseRows(text, {origin, requirementIds, firstIndex})`：逐行解析；空行與 ``` 圍欄行略過；其他無法成列的行記入 `rejected`（行號＋原因碼＋欄位，不保存原文），不影響其他行。原因碼：`invalid-json`、`not-an-object`、`missing-field`、`field-type`、`scenario-empty`、`scenario-too-long`、`unknown-category`、`invalid-needs-setup`、`invalid-mocks`、`unknown-requirement`。只有成功的列才分配 id（C1、C2…），`nextCaseRowIndex` 讓後續角色接續編號。
- `case_row_validator.py`：stdin 一份 JSON 請求、stdout 一份報告。受測模組只解析不 import；簽名由 AST 重建成只有參數、預設值全換成 None 的 stub 再 `inspect.signature().bind`；方法會去掉 self／cls（staticmethod 不去）；同名定義取最後一個。列層級原因碼：`args-not-literal`、`args-not-tuple`、`args-too-long`、`kwargs-not-literal`、`kwargs-not-dict`、`signature-mismatch`、`unknown-dependency`、`mock-value-not-literal`、`mock-exception-invalid`、`invalid-row`；請求層級錯誤（`target-not-found`、`source-syntax-error`、`invalid-target`、`invalid-request`、`invalid-json`）回傳 `error`、結束碼 1。
- `applyCaseRowValidation`：報告格式錯誤、缺少某列結果或重複結果時直接拋錯（工具問題），不會把列默默判成有效或無效。
- 沒有接入 orchestrator、沒有改 v1、沒有寫提示詞、沒有在 `PYTHON_TOOLS` 註冊（PR #6／#7 接線時再加）。

#### 本輪驗證（Linux VM，非正式；正式數字以第 4 步 Windows 為準）

| 驗證 | 結果 | 證據 |
| --- | --- | --- |
| check-types | 結束碼 0 | `log/pr5-check-types.log` |
| lint | 結束碼 0，0 warning | `log/pr5-lint.log` |
| test:related（Node：caseTable、verificationRunner） | 29/29 通過 | `log/pr5-related-node.log` |
| Python 新模組（VM Python 3.10，`PYTHONPATH=python_scripts`） | 13/13 通過 | `log/pr5-python-vm.log` |
| Node fast 98 檔分四批直接 `node --test` | 731 tests：725 pass／6 fail。6 個全是 VM 環境：5 個 `.venv/bin/python` ENOENT（mutationResult×2、qualityPolicy、reviewerCommunicationContract×2）、1 個 `node_modules` 裡是 Windows 版 esbuild（roleTransportMatrix）。都不在本 PR 修改的檔案。總數比 Windows 少，是因為這些檔案提早失敗、巢狀子測試沒有註冊 | `log/pr5-fast-vm-part{0..3}.log` |
| secret scan（tracked files） | 通過 | `log/pr5-secret-scan.log` |
| golden | 未跑：本 PR 不碰 v1，`test/fixtures/golden/` 無修改 | – |

#### 第一版設計選擇（已由監督決定，見第 0 節；以下保留歷史）

1. `kwargs`、`mocks`、`requirement` 缺少或為 null 時視為空（kwargs 補 `{}`）；`scenario`、`category`、`args` 必填。
2. `args` 必須是 tuple 字面值：`"(70)"` 會被拒為 `args-not-tuple`，不會自動補成 `(70,)`。
3. `mocks` 以 `;` 切段，值裡含 `;` 的字串字面值會被切壞（多半變成 `invalid-mocks`）。
4. 沒有實作「最多 N 列」上限；N=8 屬於 PR #6 的提示與 host 政策。
5. `case_table.json` 讀寫沒有放進本 PR（使用者指定範圍不含），留給 PR #6。
6. 有其他裝飾器的函式，以 `def` 本身的參數判斷，不追蹤裝飾器包裝後的簽名。

## 2. PR #3 完成紀錄（歷史）

詳細說明：`eval/README.md`、`docs/模型篩選結果_2026_11_08.md`。本節為最新續接狀態；第 6 節保留歷史。

### 2026-11-08 22:50 Claude Code 續接 PR #3（最新狀態）

- 開始狀態：分支 `pr/03-tiered-success-failure-summary`，HEAD `1db24e2`；沒有未提交的程式修改，只有使用者原本未追蹤的 `Claude outputs/` 與舊重構計畫（不納入提交）。與本檔描述一致。
- 本 agent 經由使用者電腦的 Linux VM shell 操作；沒有 AOCI MCP，也沒有 CodeGraph，未呼叫任何 AOCI 工具。本輪**沒有修改任何程式或測試**，也沒有重跑任何測試，只判讀 Codex 已在 Windows 原生完成的背景 integration。
- **第 4 項完成**：`log/pr3-codex-integration.status.json` 為 `complete`，耗時 3372 秒，`changedSources` 為空。
  - Node：1053 tests／1036 pass／17 fail（14 leaf＋3 父測試）／0 skip／0 cancelled。
  - Python：842 tests，OK（4 skips）。
  - 14 個 leaf 失敗依「檔案＋完整案例名稱」逐一對照第 5 節既有清單：**完全相同，新增失敗 0**。每案的首個斷言與數值也與 PR #1 欄一致（例如 bmiFocused `retained-after-failure` vs `passed`、`4 !== 6`；bmiPreservation `1 !== 2`；mutationImprovement `4 !== 1`；numericSkill `1 !== 2`；parameterFixture `5 !== 3`；reviewerDemo `5 !== 2`；roleOrchestrator `1 !== 3`；writerOutputRecovery repeat-length `5 !== 2`；writerRevision stop／length `11264 !== 8192`、multi-finding `0 !== 1`）。
  - 與 PR #1 比較：Node tests 1038→1053（PR #2a／#2／#3 新增測試）、Node skip 2→0、Python skip 6→4；跳過數減少，沒有新增跳過或取消。跳過減少的原因未追查。
  - 來源一致性：`log/pr3-codex-integration.source-after.json` 列出的 629 個原始檔，與目前工作區逐檔 SHA-256 零差異；`8f3d487..HEAD` 只差 `docs/HANDOFF.md`。所以這份結果代表目前 HEAD 的程式。
- **第 5 項完成**：golden 11/11、五組快照零差異（Codex 19:07 紀錄，`log/pr3-codex-golden.log`），之後沒有程式變動，不重跑。沒有更新任何快照。
- 監督已在 repo 獨立核對同一批證據並與上述一致：`log/pr3-codex-integration.log`、`log/pr3-codex-integration.status.json`（npmExitCode=1、pythonExitCode=0、changedSources=[]）、`log/pr3-codex-integration-python.log`；golden `log/pr3-codex-golden.log`（11/11，`test/fixtures/golden/` 無修改）；fast `log/pr3-codex-fast.log`（結束碼 0）。
- **使用者已於 2026-11-08 驗收 PR #3。**

### 2026-11-08 Codex（GPT-6）續接 PR #3

- 開始狀態：分支 `pr/03-tiered-success-failure-summary`，HEAD `8a57e31`；保留 Antigravity 的七個已修改檔與新檔 `src/test/tieredSuccessIntegration.test.ts`。原本未追蹤的 `Claude outputs/` 與舊重構計畫不納入提交。
- 本次有 CodeGraph MCP，已先查詢候選流程；沒有 AOCI MCP，未呼叫任何 AOCI 工具，收尾待辦見第 4 節。`.codex/`、`.aoci/` 不修改，不 push。
- 已核對 diff：量測失敗事件、恢復原迴圈停止條件及整合測試已存在；補齊「Writer 一次修訂後，第二次審查仍有正常品質意見也立即保留為未核准」分支，不增加預算或修訂次數。
- 下方 Antigravity 完成紀錄為 `8a57e31` 歷史；不作為未提交修改的驗證證據。

- 本輪確認並修復產品漏扣／誤扣邊界：格式建議原本仍呼叫 `rejectedCandidate`，其 orchestrator hook 會扣失敗額度；改記錄 `reviewer/suggestion-handed-off`，正式整合測得 `failureCount=0`。普通品質意見仍走既有扣額規則。
- 新 fixture 的錯誤已修正：`seedTestCode` 改用既有 `seedCode`、修訂後審查綁定新候選雜湊、保留理由碼用 `removed-passing-method`、故障注入使用 `pythonToolPath('mutation')`。量測錯誤核對既有安全診斷碼 `adapter-execution-failed`，不要求洩漏 stderr。
- 初輪 related 132 tests：127 pass／5 fail（4 leaf＋1 parent）；v2、v3 保留診斷。最終重驗 5 檔 45/45 全過（`log/pr3-codex-fixtures-v4.log`），含三項真整合與拒絕 tracing。其他原已通過且未受本輪格式 hook 修正影響的測試不重跑。

#### 下一步（本輪依序）

- [x] 1. 驗證保留基線量測失敗會寫入 `mutation/retained-measurement-failed`，沒有空 catch。
- [x] 2. 驗證原迴圈上限與一次格式建議修訂；未核准只可為 `usable`，不得升為 `quality-passed`。
- [x] 3. 驗證真實保留基線突變分數與 `html_escape` 建議進 Writer 提示兩項整合測試（另含量測失敗測試）。
- [x] 4. lint、test:related、test:fast、test:golden 已通過；完整 integration 已結束並逐案比對第 5 節既有 14 個失敗：新增 0（Claude Code 22:50 判讀，見上節）。
- [x] 5. golden 11/11 零差異，未更新快照；完成交接，待使用者驗收。

| 本輪驗證 | 結果 | 證據 |
| --- | --- | --- |
| check-types / lint | 最終 fast 再驗通過 | `log/pr3-codex-fast.log` |
| related | 最終 45/45 全過；初輪其他相關案例通過紀錄保留 | `log/pr3-codex-fixtures-v4.log`、`log/pr3-codex-related.log` |
| fast | Node 776/776、Python 48/48，含型別、lint、Webview；退出碼 0 | `log/pr3-codex-fast.log`、`log/pr3-codex-fast.status.json` |
| golden | 11/11 通過；五組快照零差異，來源雜湊無變更 | `log/pr3-codex-golden.log`、`log/pr3-codex-golden.status.json` |
| 完整 integration | 已結束（3372 秒）：Node 1053 tests／1036 pass／17 fail（14 leaf＋3 父）／0 skip；Python 842 tests OK（4 skips）。14 個 leaf 失敗與第 5 節完全相同，新增 0 | `log/pr3-codex-integration.log`、`log/pr3-codex-integration.status.json`；來源版本證據 `log/pr3-codex-integration.source-before.json` |

### 2026-11-08 PR #3 歷史完成紀錄（後續五項續接以上節為準）

- **已實作**：
  1. **終態分層（Tiered Terminal Status）**：於 `src/pipeline/resultPresentation.ts` 新增 `OutcomeTier`、`isUsableOutcomeEvidence` 與 `classifyOutcomeTier`，將目標結果明確分為 `quality-passed`、`usable`（隔離環境通過、確實呼叫真實目標 `targetExecuted === true`、且完成突變量測取得數值突變分數）、`failed`、`environment-blocked`、`tool-blocked`，並擴充 `presentOutcome` 呈現文字。
  2. **保留的可執行基線一律跑突變測試**：於 `src/orchestrator.ts` 記錄已量測突變的候選雜湊（`mutationAttemptedHashes`）；當目標因審查阻擋、失敗上限等原因進入收尾 `catch` 分支時，若 `checkpoints.executable` 存在且尚未完成突變量測，立即對該保留基線執行隔離突變測試、寫入 `quality_baseline.json`（`checkpoints.saveQuality`）並更新 `function_knowledge.json` 與 `final_report.md` 的突變分數與保留基線欄位；Reviewer 僅決定能否升為 `quality-passed`。
  3. **Reviewer `basis` 引用格式不合轉為建議且不扣失敗額度**：於 `src/roles/reviewEvidenceBasis.ts`、`src/roles/testReviewer.ts`、`src/roles/reviewContractRepair.ts`、`src/pipeline/testCandidatePipeline.ts` 實作：當 Reviewer 回覆僅有 `basis` 引用格式問題（`missing-evidence-basis`、`invalid-evidence-basis`、`evidence-reference-missing`、`evidence-reference-unrelated`）且無任何事實／執行結果矛盾時，不再於 `reviewWithContractRepair` 反覆退回重試，亦不呼叫 `policy.reject(...)` 扣除目標失敗額度，改轉為 `quality` 建議傳遞給 Writer 修訂；與實際執行結果或來源事實矛盾的主張（`evidence-fact-contradiction`、`observed-outcome-contradiction`、`target-self-mock` 等）照舊攔截。
  4. **修正工具受阻（`Review revision requires the current method inventory.`）**：於 `src/orchestrator.ts` 的 `review(code)` 建立審查修訂範圍前，若 `methodInventories` 尚未記錄目前候選的 AST 方法清冊（例如由 Bug Fixer 或算術修復產生的候選），自動呼叫 `await inventoryExecutedBaseline?.(code)` 補齊方法清冊。
  5. **批次輸出 `batch_failure_summary.json`／`batch_failure_summary.md`**：於 `src/pipeline/batchJournal.ts` 新增 `BatchFailureSummary`，統計五類終態分層（`quality-passed`、`usable`、`failed`、`environment-blocked`、`tool-blocked`，合計必等於 `expectedTargets`）、`byStageAndReason`（依 `stage × reasonCode` 計數並附目標清單）、`roleUsability`（各角色回覆可用率）與 `specMismatchCount`（預設 `0`，供後續 PR #8 接續）。
- **回歸與驗收測試**：
  - 由 `gpt_oss20b/bottle_utils_9e53c6fc/html_escape_6d4c4a8f/` 的真實 Reviewer 回覆建立去本機路徑的倉庫內 fixture `test/fixtures/eval_screening/gpt_oss20b/bottle_utils_9e53c6fc/html_escape_6d4c4a8f/reviewer_response_fixture.json`，於 `src/test/reviewContractRepair.test.ts` 驗證「補上特殊字元情境」（`Test only covers empty string; missing scenario for non-empty string with special characters.`）的建議直接傳給 Writer 且 `policy.failureCount === 0`。
  - `npm run check-types` 與 `npm run lint`：0 錯誤。
  - `npm run test:fast`：退出碼 0，Node 776/776、Webview 語法、Python 48/48 全數通過。
  - `npm run test:golden`：退出碼 0，11/11 全數通過（五組 golden 快照零差異，無須重錄）。
  - `python python_scripts/secret_scan.py`：通過。

**歷史接續入口已由上方 Codex 五項清單取代；PR #3 本輪驗證完成後才供使用者驗收，目前禁止 push。PR #4 選配延後建議見第 3 節。**

### 2026-11-08 PR #2 完成（模型篩選工具與評估集）

- **已實作**：
  - `eval/eval-set-v1.json`：由倉庫內 `eval/eval_screening/`（7 個檔案、26 個函式）建立固定版本與固定內容雜湊（`contentHash: 0afe8e4d1147920571949cca7faf67d241e4778faa9ef62b1efb7874c6feec14`）的評估集清單，包含各檔案 SHA-256、26 個目標的 `hasSpec`／`specSources` 分類（有規格來源 18 個、無規格來源 8 個），並將架構文件 6.1 節其餘專案（`markupsafe`、`learn-python`、`bottle` 其餘函式等）列於 `plannedExtensions` 供後續擴充；同時維持 `version: "eval-screening-v1"` 與 `targets` 結構，可直接匯入側欄目標清單。
  - `eval/eval_screening/LICENSES.md`、`eval/README.md`、`eval/eval_screening/README.md`：補齊複製自 Bottle（Marcel Hellkamp）與 validators（Konsta Vesterinen）的 MIT 授權全文與原作者版權聲明，並撰寫評估集與 `eval_aggregate.py` 的操作說明。
  - `python_scripts/eval_aggregate.py`：讀取包含多個模型結果子資料夾的根目錄或多個 `batch_manifest.json`，結合各目標 `function_knowledge.json`（與備援 `quality_baseline.json`／`executable_baseline.json`）及 `role_events.jsonl`，輸出每個模型的完整通過、保留可用、審查阻擋、失敗、其他終態、產生可執行測試數、平均覆蓋率、量到突變分數的數量、平均突變分數、耗時、請求數、輸出 tokens 與輸出截斷次數（`role_events.jsonl` 中 `completionReason == "length"` 的次數），並提供有／無規格來源分開統計；被取消或未完成的批次（如 `mistralnemo12b_2`）自動標示於「被取消或未完成的批次（不列入比較）」，不混入模型比較總表。
  - `test/fixtures/eval_screening/`、`python_scripts/test_eval_aggregate.py`、`test/verificationConfig.js`、`src/test/verificationRunner.test.ts`、`src/test/targetList.test.ts`：新增去本機路徑的精簡批次 fixture（`gpt_oss20b`、`ministral3_14b` 與已取消的 `mistralnemo12b_2`）及單元測試，完全使用倉庫內 fixture 而不依賴 `D:/read` 等本機路徑。
- **回歸通過**（日誌保存於 `log/pr2-*.log`）：
  - 實際實驗室資料驗證：`python python_scripts/eval_aggregate.py D:/read/專題/test/result/model_test --output log/pr2-eval-aggregate-model-test.md`，5 個完成模型（`gpt-oss:20b`、`ministral-3:14b`、`phi4:14b`、`mistral-nemo:12b`、`codellama:13b`）的所有指標與 `docs/模型篩選結果_2026_11_08.md` 完全一致，`mistralnemo12b_2` 正確標示為 `cancelled`（`3／26`、`pending=23`）並排除於比較表外。
  - `npm run test:related -- --node verificationRunner --node targetList --python test_eval_aggregate --python test_skill_ab_summary --python test_fixture_scorecard --python test_lab_batch_plan --python test_secret_scan`：Node 25/25、Python 29/29 通過（`log/pr2-related-full.log`）。
  - `npm run test:fast`：退出碼 0，含 `check-types`、`lint`、Node 774/774、Webview 語法、Python 48/48（`log/pr2-fast.log`）。
  - `python python_scripts/secret_scan.py`：通過。
- **尚需實驗室實測**：`gpt-oss:20b` 的 `localThinkingMode`（`provider-default` vs `disabled`）A/B 實驗室批次實測。

**接續入口：PR #2 已獲使用者驗收通過，並已合併至 `lane_edition` 及 push 至 `origin/lane_edition`；下一個 PR 為 PR #3「成功分層與批次失敗彙總」（見架構文件第 4 節第 15 列與第 9 節 PR #3，包含 2026-11-08 追加的三項需求：①保留的可執行基線一律跑突變測試、②Reviewer `basis` 引用格式不合改當建議傳給 Writer 且不扣失敗額度、③修復 `Review revision requires the current method inventory.` 工具受阻）。**

### 2026-11-08 PR #2a 完成（側欄目標選擇改善）

- **已實作**：
  - `src/pipeline/targetList.ts`：實作 R1 不分大小寫字母排序（`Class.method` 以完整名稱排序，同名函式以檔案相對路徑決勝）、R2 目標清單累加／去重／單項移除／清空、R4 `eval-screening-v1` JSON 匯出入與檔案／函式存在性檢查（明確列出並略過缺漏項目，不靜默忽略）、R5 依正規化專案根保存與還原目標清單狀態（`targetListStateKey`），以及 `createExplicitTargetBatchScope` 與 `resolveExplicitBatchTargets`（逐檔案與逐目標皆執行 `throwIfExecutionCancelled()`）。
  - `src/pipeline/batchScope.ts`：新增 `buildBatchScopeTargetCandidates` 與 `resolveBatchScopeTargets`，支援 R3 批次範圍預覽已選檔案的函式彙整與排序。
  - `src/pipeline/batchJournal.ts`、`src/orchestrator.ts`：`runBatchAnalysis` 支援明確 `targets` 清單並依目標清單順序逐一探索與執行，沿用既有 `BatchJournal`、`batch_manifest.json`、報告、隔離與停止政策；若明確目標清單含有不存在的檔案或函式，不靜默跳過，改以 `batch.discoveryFailed(file, 'target-missing', target)` 記錄，並於 `batch_manifest.json`、`batch_summary.md`、`batch_workflow.md` 與 `failure_report.md` 顯示缺少的目標。
  - `src/ui/SidebarProvider.ts`、`src/ui/webviewContent.ts`、`src/i18n/en.ts`、`src/i18n/zh-tw.ts`：實作側欄檔案／函式排序（R1）、函式勾選清單與全選／全不選／加入目標清單、目標清單區塊（總數、單項移除、清空、匯出／匯入 JSON）（R2／R4）、批次範圍預覽連動測試目標區並隱藏單檔選擇控制項（R3），以及專案根目標清單狀態保存（R5）。
  - `eval/eval_screening/`、`src/test/targetList.test.ts`：將篩選評估集（7 個 `.py`、`targets.json`、`README.md`，不含 `__pycache__`）納入倉庫 `eval/eval_screening/`，移除本機絕對路徑依賴；測試涵蓋 R1～R5、Webview 互動、2 檔 3 函式明確目標清單順序批次整合測試、含 1 個不存在函式的批次整合測試（驗證其餘目標照常執行且 `batch_manifest.json` 與 `batch_summary.md` 列出 `target-missing`），以及匯入 `eval/eval_screening/targets.json`（驗證得到 26 個目標、0 個不存在項目）。
- **回歸通過**（日誌保存於 `log/pr2a-*.log`）：
  - `npm run test:webview`：通過（Webview script 語法與結構驗證）。
  - `npm run test:related -- --node targetList --node batchScope --node batchJournal --node webviewContent --node sidebarPreferences --node sidebarDashboardReplay`：38/38 通過（`log/pr2a-related.log`）。
  - `npm run test:fast`：退出碼 0，含 `check-types`、`lint`、Node 774/774、Webview 語法、Python 44/44（`log/pr2a-fast.log`）。
  - `npm run test:golden`：退出碼 0，11/11 通過，5 個 golden 快照零修改（`log/pr2a-golden.log`）。
- **尚需實驗室實測**：VS Code 實機擴充套件視窗操作與實驗室模型批次驗收。

**接續入口（2026-11-08 更新）：PR #2a 已獲使用者驗收通過，並已合併至 `lane_edition` 及 push 至 `origin/lane_edition`；下一個步驟為 PR #2「模型篩選工具與評估集」（見架構文件第 6 節與第 9 節 PR #2）。** 篩選用評估資料夾已納入倉庫 `eval/eval_screening/`（26 個函式，清單在 `eval/eval_screening/targets.json`），PR #2 建立 `eval/eval-set-v1.json` 時以它為準。

### 2026-11-07 PR #1 使用者驗收通過與主線合併

- 使用者已明確驗收PR #1，並授權將 `codex/pr1-regression-baseline` 合併至 `lane_edition` 與正常push。合併前本機與origin/lane_edition均為050f969，沒有分歧；使用no-ff合併保留PR邊界，原始兩筆內容提交e1bae98／c845d44不改寫。
- PR #1標記完成；第7步驗收／合併流程完成。本次merge commit同時保存此完成紀錄，推送目標僅為origin/lane_edition，遠端同步以本機HEAD與遠端ref一致核對。程式及測試保持已驗收的c845d44內容，本次只補HANDOFF。
- **第6步AOCI仍未完成，保留第4節待辦**，依使用者決定不阻擋PR #2；沒有自行acknowledge人工審查項目。下一個PR對話從PR #2開始。

### 2026-11-07 最新續接：第 4 步已依新標準完成

- Windows 原子改名已改用共用 renameAtomicSync，涵蓋 function_knowledge、batch_manifest、兩個候選 checkpoint 與 target.json 原子移動；僅 win32 + EPERM／EACCES／EBUSY。最多五次總嘗試，退避 20／40／80／160ms 合計300ms；monotonic重試窗口499ms，亦受原 TargetBudget 剩餘時間限制，不重設 deadline。非 Windows／非允許錯誤不重試，無法記錄重試時也保留原 rename 錯誤。
- 每次重試寫入同一產物資料夾的 **journal_io_retries.jsonl**（atomic-rename-retry-v1）；只含目的 basename、錯誤碼、嘗試次數、等待與耗時，不寫絕對路徑／任意錯誤原文。採獨立 append-only I/O journal，避免 record→knowledge→rename 的遞迴，也不把非語義的 OS 波動混進角色決策 golden。
- 新單元測試涵蓋前 N=1..4 次 EPERM 後成功且原 bytes 原子替換、全部五次失敗拋同一原錯誤、EACCES／EBUSY、其他平台／錯誤不重試、原 deadline、monotonic 窗口與 journal 失敗。原生 atomicRename／batchJournal／artifactSafety **14/14** 通過；最終版的日誌 `log/pr1-atomic-rename-final-related-native.log`。
- 最終版在主倉庫以 CodeGraph daemon 持續開啟（每次前後核對 PID37292 與專案命令）連跑 writer-failure **10/10**，每輪 writers=5，原斷言／快照未放寬。腳本 `log/pr1-run-writer-retry-validation.ps1`；逐輪 `log/pr1-rename-final-daemon-active-{1..10}.log`；完整時間與程序證據 `log/pr1-rename-final-daemon-active-results.json`。原先另一組 10/10 也保留，最終驗收以 final 組為準。沒有宣稱十輪一定實際命中 EPERM；重試路徑由故障注入單元測試證明。
- 050f969 副本 772 個 tracked blob 已再度逐檔等於主倉庫的原始 050f969 Git tree，零差異；`log/pr1-comparison-baseline-source-proof.json`。該副本原先是無 .git 的原始碼匯出，已只補上本機 Git 身分／索引（完整 commit 050f9698bab7ccfe143246688808c83fa0c39013），工作檔不改；native git diff為空。第一次用短 ref fetch 失敗，改完整 SHA 後成功，日誌 `log/pr1-baseline-git-setup.log`。
- baseline（session 63623）與 current（22376）完整原生 integration 均已結束。兩版依序使用相同 `log/pr1-run-integration-comparison.ps1 -Version baseline|current`；先完整 inventory、compile，再 Node 與 Python，即使 Node 失敗仍完整執行 Python。TEMP 為等長獨立 compare-base／compare-head，沒有共用殘留目錄。
- 完整結果與逐案比較如下；判定依第 0 節第 11 項，沒有新增失敗或跳過案例。14 個既有 Node 失敗的完整名稱、兩版狀態及診斷行號列第 5 節。相同案例的首個錯誤可能不同，不宣稱兩版根因完全相同。

| 完整驗證 | 050f969 副本 | PR #1 目前版 |
| --- | --- | --- |
| Node integration | 1023 tests；895 pass／126 fail（含 17 父測試）／2 skip | 1038 tests；1019 pass／17 fail（含 3 父測試）／2 skip |
| 實際失敗案例（不重複計父測試） | 109 | 14；全部都在基準失敗清單中，新增 0 |
| Python integration | 841 tests；3 failures／6 skips | 842 tests；0 failures／6 skips |
| 新增跳過／取消 | 比較基準 | Node／Python 新增 skip 均 0；Node cancelled=0 |

- 兩版完整原日誌／獨立階段退出碼及耗時：`D:/read/golden-{baseline-050f969|current-pr1}/log/pr1-comparison-{baseline|current}-{plan|compile|node|python}.log` 與 `...-status.json`。按檔案＋完整巢狀案例名稱比對，行號變動不改身分；比較腳本驗證完整 footer、所有 leaf 失敗及父測試計數，不接受中斷／不完整輸出。結果 `log/pr1-integration-comparison.json`：新增 Node／Python 失敗 0／0；95 個基準 Node 失敗及 3 個 Python 失敗本輪不再失敗；不是宣稱修了 98 個獨立產品 bug。
- current 執行前後 **787 檔零差異**，含所有 tracked 檔與新增 guard／fixture test；`log/pr1-comparison-current-{final-source|start|post-run}-proof.json`。baseline 執行後再核對原始 **772 個 Git blob 零差異**，`log/pr1-comparison-baseline-post-run-proof.json`。本節後續只有文件更新，不改已驗證程式；不得將不同程式版本的測試結果混用。
- 收尾檢查 BMI repair fixture 原填 16384，依已批准 A 類規則改為架構評估的 **8192**；四種情境與原斷言全保留。先原生 related **1/1**（22.79 秒），再納入上述完整 integration 通過；沒有改產品容量設定。`D:/read/golden-current-pr1/log/pr1-comparison-current-fixture-{compile|related}.log`。新 proof 相對前版唯一程式／測試差異就是這一個 fixture。
- 最終 fast 原生退出碼 0，**Node774／774、Python44／44**，含 check-types／lint／Webview；85.87 秒，`log/pr1-final-fast-native.log`／`...-status.json`。Python fast 4 模組加 integration 52 模組覆蓋全部 56 模組、886 tests（6 skips）。166 個 Python 檔案與先前完整 886 tests＋history secret scan 成功版本逐檔相同，`log/pr1-python-unchanged-since-full-v4.json`。
- 最新完整 integration 中 **golden11／11** 再次只比對通過，五個情境全過，writer-failure writers=5／2746.397ms；原日誌行469～485。快照相對 e1bae98 未變，沒有重錄目前版本來遮蔽差異。Tier1 corpus 也完整通過（228.33秒）。
- 本輪 AOCI 已完整交付14塊並確認，嚴格驗證為 partial（8/10），正式索引仍 dirty/stale，不宣稱目前完整系統認知可靠。維護依使用者 11/7 決定延後，不阻擋 PR #2；未自行 acknowledge 人工審查項目。
- 第4.5步已完成：PROJECT_RULES頂端依最新架構0.1／1.3改為單一spec oracle、auto／off、規格分級及獨立k次盲測；CHANGELOG本筆5行，明列品質Reviewer與Analyst-規格的區別。架構文件納入版本控制，未實作後續PR的產品分流／提示，也不改v1預設。
- 第5步完成：七筆本任務WIP／中間提交已整併；PR #1內容維持兩筆提交，安全網 **e1bae98** 與回歸修復 **c845d44**。本次驗收合併另以merge commit納入主線與HANDOFF完成紀錄，不重寫這兩筆已驗收提交。提交前 `git diff --cached --check` 與完整歷史憑證掃描皆退出碼0，後者日誌 `log/pr1-final-secret-scan.log`。未加入使用者的Claude outputs／交接提示詞／舊重構計畫。
- 驗證後只更新上述四份規則／交接文件並新增架構文件，其他783個既有物件仍完全等於完整驗證版本，`log/pr1-final-program-freeze-proof.json`。最終文件同步後主倉庫與目前副本 **788個tracked檔零差異**，`log/pr1-final-current-copy-source-proof.json`；Git HEAD可因本次WIP整併而不同，程式／測試位元組相同，不能用舊HEAD名稱誤判程式漂移。

### 2026-11-06 驗證過程（歷史；已由上節完整比較取代）

以下保留當時局部驗證與判斷依據；最新完成狀態及剩餘案例以 11/7 完整比較與第 5 節為準。

| 進度 | 已完成與證據 |
| --- | --- |
| dependencyMockRepair 2300 | 使用者附條件批准已完成。長／短 cwd 的完整提示 hash 與估算相同、均無路徑；8fb075f=2025／050f969=2229。保留 79 行來源與其餘斷言，旁註新增 mapping-key type／source-awaited async 指引約 204 tokens。v5 相關 57/57 通過；`log/pr1-execution-prompt-path-audit.json`。第 3 節已移除。 |
| BMI fixture 8192 | 使用者 11/06 附條件批准已完成並通過 v11。固定短路徑與長路徑、兩版最低總 context／輸入完全相同。6982 是最低總 context，最大完整輸入 5446；8192 基礎預算 5734，而既有 seed 輸出 cap=1536，實際 paired inputBudget=6656。測試分別核對兩種預算、wire num_ctx、AST 完整函式逐字出現、caller 提示、四函式實跑、來源及舊初始化設定不變，且沒有 context-grown。沒有截斷或增容；另以不改測試／產品的 fetch audit 記錄四個實際請求估算，仍為 4809／5446／3484／4299，Context=8192、output=1536，native 再過 1/1；`D:/read/golden-current-pr1/log/pr1-bmi-8192-wire-audit.log`，audit hook 在主倉庫 `log/pr1-bmi-wire-budget-audit.cjs`。產品設定與提示不變。第 5 節已加實驗室提醒，第 0 節第 9 項已記錄今後對齊 8192 視為 A；第 3 節已移除。 |
| provider envelope C 類 | 已套用 isModelContentFormatError：保留 model-format 診斷，stage=model-response 不做模型內容補問、不扣 failureLimit。涵蓋 Analyst／Reviewer／Quality Analyst／Writer execution／candidate revision／orchestrator catch；原 malformed HTTP 200 單次請求、HTTP 重試計時與真正模型格式補正斷言保留，v5 57/57、v8 原生 Analyst timing 全部通過。 |
| A 類診斷／metadata | v6 修正版 94/106：probe options 補原有 num_predict=1024、Sidebar thinkingMode、safe handoff 去除 resource／fixtureExample、precheck／Reviewer 固定原因碼、non-class import、seed literal 顯示與 Writer structure fixture 等已通過。captureFetchFixture 顯示被產品去密遮蔽的原測試 assertion，先用於 generatedTransport／BMI preservation／Writer revision；不改產品去密。 |
| A 類固定回覆契約 | 8fb075f 已要求單方法／單呼叫 seed。contextGrowth／batchQualificationReuse／Analyst timing／stream 的舊多呼叫回覆改成單呼叫；有選定 observed case 時使用原封包，沒有時保留原 fixture 既有固定控制案例，不偽造觀測。metadata 獨立於生成。generatedTransport 保留 literal marker、加來源 caller 並只呼叫一次，三情境均通過。執行、同候選審查、完整突變分數與來源保留斷言不動。 |
| A 類停止政策／診斷 | batchReadyMutation 的注入 static tool fault、writerAdditionNaming 的注入 inventory 破壞分類改 tool，仍禁止模型修工具與額外量測，v7 通過。batchQualificationReuse 明確選 batchFailureLimit=1 的情境仍只實跑第一目標；另一目標是 policy-not-run 且 0 requests／無成果目錄，不再把它當實跑或 pending，v10 全部通過。runtimeContext 的 whole-file 情境依已批准預設 0 繼續兩目標，仍要求同一凍結容量；嚴格資格負例明確指定 requireRoleQualification=true。 |
| A 類取消所有權 | orchestratorLifecycle 原測試期待 abort 立即 analysisFinished／同時開新 scan，與 8fb075f 既有「取消後清理前仍持有所有權」契約相反。現在核對 analysisStopping、清理前拒絕新 scan、清理後才完成／重啟，以及兩次獨立快照／manifest。v8 原生通過；產品未改。 |

驗證狀態：
- v4 全量：fast Node 774／Python 44 通過；related Node 83／Python 86（1 skip）通過；完整 Python **886 tests／6 skips**，含 history secret scan，退出碼 0。**integration 退出碼 1：Node 1033 tests／956 pass／75 fail／2 skip（含父測試）**；後續 52 個 Python integration 檔沒有執行。完整原失敗為 62 leaf／34 檔，`log/pr1-integration-v4-failure-details.json`。
- v5：政策與 fixture 57/57；malformed provider JSON 原生單次請求另通過。
- v6：13 檔 **94/106**，詳 `log/pr1-v6-failure-details.json`。剩餘失敗已用診斷判讀，沒有只抹掉斷言。
- v7：13 檔 **32/51**；這是較舊固定版本，單一 seed 缺 observed case 的 fixture 問題於 v8 修正；`log/pr1-v7-failure-details.json`。tool fault、Writer addition inventory／naming 全四情境、focused workflow 全部正負案例、generated transport 三情境已通過。
- v8 主倉庫：6 檔 **21/23**；只剩 batch policy-not-run 的 helper TypeError（含父計數），已於 v10 修正；Analyst timing／context growth／stream transport／取消所有權／共用角色 fixture 全部通過。
- v10：3 檔 **5/7**；batch qualification 全部通過，BMI 的 paired budget 斷言與 runtimeContext 舊預設假設未過，已續修。
- v11：4 檔 **6/7**；**BMI、execution、captured-capacity 三情境均通過**。只剩 runtimeContext 的舊容量診斷／第二個 whole-file 舊計數，後續 v12 已排除診斷問題，最新計數依批准預設修正，v13 runtime 相關已通過。`log/pr1-v11-failure-details.json`。
- v13 逐檔 proof：**784 檔零差異**，`log/pr1-current-copy-source-proof-20261106-v13.json`。此後只有文件更新，不改已凍結的程式。副本依序完成 runtime 相關 **1/1**（49.58 秒）、fast **Node 774／Python 44**（74.52 秒；含 types／lint／Webview）、golden **11/11**（239.97 秒），三階段退出碼皆 0，session 15939 已結束。獨立退出碼／耗時在 `D:/read/golden-current-pr1/log/pr1-v13-native-status.json`，日誌 `log/pr1-v13-{runtime|fast|golden}-native.log`。golden 只比對，沒有 update；五份 fixtures 相對 e1bae98 無修改。這仍不是完整 integration 通過。交接文件納入 WIP commit 後再核對 **785 檔零差異**，包含所有 tracked 檔與兩個新增程式／測試；最終證據為 `log/pr1-current-copy-source-proof-20261106-handoff.json`。main／copy HEAD 不同只因文件 WIP 歷史，這裡以實際位元組而非相同 HEAD 證明程式同步。

以下為 v13 當時待驗清單（歷史；現在的剩餘案例只看第 5 節，不據此重跑已通過的測試）：
1. `bmiFocusedExpansionIntegration`：mutatest 保留後失敗、fallback 次數；原完整錯誤在 v4 details，未放寬 preserved seed。
2. `bmiPreservationIntegration`：v7 已正確走 addition，第一個故意修改 passing test 的回覆被 existing-test-method-changed 擋住；原測試卻期望再補問一次，需比對既有 scope／停止政策，不可接受弱化。
3. `mutationImprovementIntegration`、`numericSkillIntegration`、`parameterFixturePipelineIntegration`、`roleOrchestratorIntegration`：仍需逐項追角色／method-edit／addition 契約；必要時沿 captureFetchFixture 顯示測試 callback assertion，不改產品去密。
4. `reviewerDemoIntegration`：仍以舊 Writer system prose 辨識修訂，且 invalid Reviewer 期望兩次，與已批准 failureLimit=5 不一致；先辨識版本化 scope、核對保留原門檻，不盲目改通過條件。
5. `writerOutputRecoveryIntegration`：remaining repeat-length／measured-too-slow／qualification-consumed-retry；先查 callback assertion，部分計數可能是被包成 transport error 的測試例外，不先改預算。
6. `writerRevisionOutputIntegration`：captureFetchFixture 已確認原固定8192斷言遇到實際11264，以及 manyCandidate 全文次數為0；synthetic source padding 450、Reviewer growth、host 選定 addition 方法名稱／方法 scope 尚待核對，勿直接放寬完整證據／paired budget 斷言。
7. `tier1CorpusIntegration`：只有已批准 probe args／kwargs 的固定資料讀法修正，尚未重跑該長測試；完成以上修復後跑一次完整 integration（含後續 Python integration）才可勾第 4 步。

PROJECT_RULES／CHANGELOG 頂端仍是舊兩模式文字，第 4.5 步尚未執行。AOCI 已完整交付 14 塊並確認，但嚴格 attestation 格式未完成，索引 dirty/stale；本輪未 maintain，依既定步驟待管理物件最終穩定後執行一次，不自行 acknowledge 人工項目。

### 2026-11-05 第 4 步前：未提交修改與失敗分類

下列修改尚未 commit；沒有改變斷言的接受條件、產品提示、預算或重試政策。

| 修改 | 原失敗與根本原因 | 分類與回歸證據 |
| --- | --- | --- |
| Reviewer 固定回覆工具：27 個檔案的角色分支、2 個整合測試的排除斷言，另有 shared helper／格式斷言 | 050f969 已批准的正式提示為 `You are the Python unittest Reviewer`，舊 fixture 仍比對 `You are the test Reviewer`，使 Reviewer 請求落到 Writer 回覆分支；首輪 integration 因此出現多個 Analyst recovery／BMI／mutation 等失敗。改以既有解析器辨識的第一個正式 `REVIEW_REQUEST_V7/V8` envelope 決定 `isReviewer`，不搜尋證據內引用、不改傳輸內容。 | **A 類：只修測試角色辨識**。`ollamaRequestFixture.test.ts` 新增正式提示／改寫提示／CRLF／其他角色引用 Reviewer 名稱及 envelope 的正負案例，並核對 transmittedPrompt 不變；兩個排除斷言仍明確禁止 Reviewer。27 檔清單：`log/pr1-reviewer-fixture-updates.txt`。 |
| `python_scripts/target_bindings.py` | 完整 Python 的 `StructureEvidenceTests.test_result_shape_transforms_subtests_and_module_alias` 失敗；050f969 的新 binding 掃描把 `For` 整塊視為未知，連穩定 canonical target 在 for／subTest 中的直接呼叫也漏掉。原測試在 050f969 同樣失敗，8fb075f 通過。 | **C 類：恢復既有正向契約**。迴圈僅沿穩定的迴圈前綁定辨識呼叫，撤銷迴圈中所有寫入／刪除的綁定，不從迴圈內建立或恢復 alias 證據。新增 `TargetAliasBindingsTests.test_loops_keep_stable_target_calls_but_never_create_or_restore_alias_proof`，涵蓋 canonical 正例及新 alias、迴圈變數、迴圈內／之後重綁的反例；保留原正向測試。 |
| `python_scripts/plan_import_initialization.py` | `StaticInitializationPlanTests.test_arbitrary_mkdir_receivers_and_non_idempotent_calls_are_not_proposed` 的 `result = Path(...).mkdir(...)`，以及 `test_nested_dynamic_helpers_constructors_and_result_used_calls_are_not_proposed` 的 `result = backend.launch(callback)` 失敗。掃描 Assign／AnnAssign 時丟失「回傳值被使用」狀態，誤把不應提案的初始化當作 discarded call；050f969、8fb075f 均可重現。 | **C 類：修正既有 return-discarded 契約違反**。明確傳遞 return_used，拒絕被使用回傳值的 mkdir／entry-point，保留原本允許使用回傳值的 read-file。對應兩個原有負向測試與既有 read-file／entry-point 正向測試，未改期望值。 |

- 首輪原生 fast 通過 Node 774／Python 44；related 通過 Node 70／Python 37（1 skip）。完整 Python 為 885 tests、3 failures、6 skips，正是上表三個 subcase；未完成 secret history scan。舊版 integration 已因上述 fixture 問題中斷，**不能算完整驗證通過**。保留副本 `log/pr1-final-*-native.log`。
- C 類修復後，三個 Python 模組原生相關回歸 **49/49 通過**（1.616 秒），日誌 `log/pr1-python-c-fixes-related-native.log`。新的完整驗證尚待本節同步檢查與 EPERM 對照完成。
- 隔離副本於 2026-11-05 14:09:27 UTC 逐檔核對 **784 個檔案、零差異**，兩邊 HEAD 都是 `0e6584c9f8cdf1eaeec68708c3fa23f8a3af9f7e`；包含所有 tracked 檔案與兩個新增程式／測試。完整逐檔 SHA-256 證據：`log/pr1-current-copy-source-proof-20261105.json`。其後本檔的文件更新不改變已驗證程式；任何程式再改，先同步並重建證據，舊版本結果不算新版本結果。
- 修復後 focused related 為 **28/32 通過、4 failures**（含父測試計數），日誌在副本 `log/pr1-c-fixture-focused-native.log`。Reviewer helper 正負測試通過；剩餘為 Analyst repeat-length／missing-counts-repeat（觀察到 5 次請求，原斷言期望 2）及 BMI repair（4096 測試容量不足，未送出 Writer）。尚未修改這些斷言；先查明已批准 failureLimit 與 fixture 容量設定的影響。新一輪完整 Python／integration 尚未啟動，第 4 步未勾選。
- 後續判斷（A 類，測試設定修正）：Analyst 測的是「同一 semantic stage 最多一次輸出恢復」，但已批准的預設 failureLimit=5 會允許後續 target attempt；maxLoops=1 不等同 failureLimit。先前嘗試指定 failureLimit=1 的 focused v2 失敗，因第一次 length 本身即扣額度，只送 1 次而非原期望 2；保留失敗日誌，不當作通過。依 requestBudgeted 的 outputAttempt>0／beginAttempt 與 reject 計數，fixture 改為 failureLimit=2，足以容納首次 length 和一次恢復，仍保留原有總請求數=2、相同提示與原期限等全部斷言，產品預設／重試完全不動。
- BMI repair 明確供給 runtimeContextTokens=16384；focused v2 已讓 corrected 情境通過，接著 dropped-case 因預設 failureLimit=5 多送請求而 7≠4 失敗。fixture 明確指定 failureLimit=4，對應初次結構拒絕、native 失敗、無效方法修復與最後 Writer 接手的原四回覆測試；保留四次請求、成功／失敗、原始碼與原案例保留等全部斷言。這兩項待重新同步與 focused v3 驗證後才能算通過；不改產品停止政策。
- focused v3：Analyst 與共用 fixture 全過；BMI 的 dropped-case 已符合原四次請求與 failed 終態，但原人類文字斷言被批准的 failure-limit 終態摘要取代。只把該診斷斷言改為 failureCategory=validation 且 diagnostic.reasonCode=candidate-regression，仍要求丟失已通過案例被拒，沒有接受丟失案例；待 focused v4 驗證。v2／v3 原失敗日誌保留。
- focused v4 的 BMI repair 四情境全部通過（24.215 秒；Node 父測試 1/1），`log/pr1-c-fixture-focused-native-v4.log`。Analyst／shared helper 的正負案例已在 v3 通過；三個 Python C 類相關模組 49/49 另已原生通過。上述未提交程式達本輪穩定點，接著重新同步與逐檔 proof v4，執行 fast → related → 完整 Python → integration；完整結束前不勾選第 4 步。
- 第 ① 項已用真 Python 分清：單純 stdout 與合法 scoped serializer mock 仍 exit 0／passed，沒有污染獨立的 runner result／invocation 檔；候選直接改寫 result.json、持續 json.dump／JSONEncoder／cached encoder monkeypatch 與背景 serializer 干擾則 exit 86／isolation-blocked，分類 validation，未落入 tool 診斷無法驗證路徑。7 個正負案例在 `generatedRunnerDiagnostics.test.ts`；新版 related 已含這些案例並 Node **83/83** 通過。相關 Python **86 項 OK（1 skip）**，fast Node **774/774**／Python **44/44**。完整 Python／integration 仍待完成。
- 新版完整 Python 已於 **2026-11-05 14:53:15 UTC 通過**：886 tests、6 skips、無 failures，unittest 1041.996 秒；含歷史憑證掃描的整個命令退出碼 0，1091.38 秒。原先三個失敗已消除；日誌 `D:/read/golden-current-pr1/log/pr1-final-v4-python-native.log`。同一凍結版本接著啟動 integration，**尚未完成**。相關 Node 的五條 golden 也再次全過，writer-failure writers=5／3522.121ms，未重錄快照。
- **已完成（詳本節 2026-11-06；下列保留原 v4 決策證據）**：dependencyMockRepair 的單一測試上限 2000→2300，保留原 79 行完整中性來源及其餘斷言，產品提示／實際設定不動。使用者要求的路徑查核已通過：evidence、user prompt、兩版 system prompt 均無 Windows／UNC／POSIX 絕對路徑、倉庫路徑或名稱；在主倉庫長路徑與 D:/read 下，各提示 SHA-256 與最低估算都相同。8fb075f=2025、050f969=2229，差 204；新增內容是 SOURCE_INPUT_SHAPE_GUIDANCE 接入 MAPPING_KEY_TYPE_GUIDANCE 與 SOURCE_ASYNC_CONTROL_GUIDANCE。測試旁需加一行原因註解。`log/pr1-execution-prompt-path-audit.json` 保存完整對照；初次受限 chdir 未完成，已原生重跑成功，未據該權限錯誤修改產品。此項不再等待使用者決定，已從第 3 節移除；當前 v4 程式／測試仍凍結以收集完整失敗，新版本同步後才重驗。
- v4 integration 的兩個毫秒級失敗已另外在獨立 TEMP 重現（未改凍結程式）：`batchPreflightJournal` 的 fixture 主動建立 failed/validation 目標＋environment-blocked 目標，卻期望 batch.partial；8fb075f／050f969 的 finish 原碼都以非環境失敗優先，實際 failed 正確，complete 仍 false。`batchRepairRegression` 的重複 Writer 案例未建立 TargetStopPolicy，卻期望 revise 2 次；兩版原碼都在第一次重複 Writer 後 break，實際 1 次，execute／review 各 1 次才符合該測試「不重跑」意圖。屬測試假設修正，不改產品失敗定義或重試；待 v4 結束後同步更新。詳細診斷在副本 `log/pr1-integration-v4-unit-diagnostics.log`。其他 integration 失敗仍待完整摘要，不能籠統標為 A 類。
- **已修復 C 類（詳本節 2026-11-06；下列保留原發現）**：`analystTransportTimingIntegration` 的 malformed HTTP 200 provider JSON 原本必須只發 1 次；單獨保留原斷言重現為 **5≠1**（`log/pr1-provider-envelope-diagnostic.log`）。`semanticWithContractRepair` 050f969 新 catch 將所有 model-format 例外都消耗 failureLimit 後重問，包含 stage=model-response 的 provider envelope 語法錯誤，違反原本「只補正已返回的模型內容、transport error 直接傳遞」契約。不能把測試改成接受 5。應區分 provider response envelope 與真實模型輸出格式失敗，前者不消耗模型額度／不做角色格式補問；真實模型輸出仍沿已批准 failureLimit。已查到 Reviewer／Quality Analyst／execution Writer／candidate revision 與 orchestrator 生成路徑的同類 catch，需一併處理並補跨角色回歸，保留原 model-format 診斷分類與原生 timing／單次請求斷言。五條既有 golden 沒有 malformed provider envelope；修後仍須只比對，不重錄。

### 2026-11-05 最新結論：步驟 2 完成

- 新版 harness 在乾淨 050f969 副本錄製 **11/11**，目前版本隔離副本完整比對 **11/11**。成功後才由獨立基準更新主倉庫的五份 fixtures，沒有用目前版本重錄來掩蓋差異。
- 原 050f969 的 772 個 tracked blob 全部核對相同；目前隔離副本的 775 個檔案與工作區逐檔相同。兩邊只共用 node_modules／.venv 工具，未把 PR #1 產品修復帶入基準。證據：`log/pr1-writer-final-source-proof.json`。
- 最新 orchestratorGolden.test.ts SHA-256：`e4c22e3e014f1076936754714096e576066ceb3260f8c49124e80d98989ab202`；run_golden_tests.js：`2dbab35f73d9b92007f735c3fb97d9954296f21fc49686840a496cde23d3d0c2`。原始基準產品 commit 為 `050f9698bab7ccfe143246688808c83fa0c39013`。
- 上述 golden 比對時的產品修改限先前 runner evidence guard 等 PR #1 修復；其後完整驗證另發現並修復的兩項 C 類問題列於本節最上方，仍須重新完成驗證。`writers >= 2`、停止政策、預算與產品重試都未放寬。

### writer-failure 不穩定來源與證據

1. 原工作區 isolated 1：writers=0、requests=[]，2290.229ms，lastFailure 與 rename 錯誤記錄均為 `function_knowledge.pending.json -> function_knowledge.json` 的 **EPERM**，發生於模型傳輸前。接著兩次同指令通過（writers=5，3540.605ms、3673.088ms）。完整檔案在 `log/golden-failure-writer-failure/run-1/`，日誌 `log/pr1-writer-isolated-current-{1..3}.log`。沒有 timeout／預算耗盡證據，不能歸因模型生成或改變重試標準。
2. 保存流程原先的 fs.cpSync 對這批中文路徑可獨立重現 Node v24.14.1 退出碼 `-1073740791`；逐檔排他 copyFileSync 成功。harness 改為先寫 diagnostic.json，再逐檔複製；新增中文巢狀檔案位元組保真、不覆蓋驗證。每次失敗保存於 `log/golden-failure-<scenario>/run-N/`，包含 writers、角色／順序、terminalStatus／lastFailure、最後 10 筆事件、最後 30 筆 log、rename 錯誤；診斷不改變原錯誤與斷言。
3. 原工作區完整三輪：第 1 輪 writer-failure 通過（5 次，3528.304ms）；第 2 輪在 full 因額外 recovery-stage-planned 事件導致快照不同，保存時被 fs.cpSync 終止；第 3 輪因遺留 runtime 而 EEXIST。後兩輪未測到 writer-failure，不能算它的失敗。遺留目錄完整移至 `log/pr1-interrupted-current-2/`；沒有刪除或忽略失敗。
4. 工作區 log 與 D:/read 各 1000 次簡單 rename 對照都無錯誤（`log/pr1-rename-location-probe.json`）；目前只證明實際 journal 曾有間歇 EPERM，**造成鎖定的外部程序尚未識別**。journal 寫入程式與 050f969 相同，此失敗在 Writer／生成 runner 前，沒有證據由 PR #1 的 Python evidence guard 造成。
5. 改以來源完全相同、倉庫外的 `D:/read/golden-current-pr1/` 作原生驗證（保留同 Git 歷史），避免工作區輸出干擾。三輪完整順序 full 均 terminalStatus=passed、renameFailures=[]，正規化快照 hash 同為 `83cdbd07b84343f72044adba5b97ca3fef54849e11983e21d56a6a0e5cf3312a`，只與舊基準差五處 coverage 欄寬。這是有界驗證與執行隔離，不代表已識別外部鎖定程序，也沒有加入 rename 重試或改寫產品原子發布。

### 相同指令的 3＋2 次完整順序結果

五輪皆執行 `node test/run_golden_tests.js`，設定 PYTHONUTF8=1、PYTHONIOENCODING=utf-8、ORCHESTRATOR_GOLDEN_FIXTURES 指向基準快照，省略 ORCHESTRATOR_GOLDEN_SCENARIO，順序皆為 full → execution → writer-failure → stub → batch。

| 版本／輪次 | writer-failure | writers | 耗時 ms | 整輪狀態 |
| --- | --- | --- | --- | --- |
| 目前版本副本 1 | passed | 5 | 2306.234 | 8/10，僅 full coverage 欄寬與父測試失敗 |
| 目前版本副本 2 | passed | 5 | 2322.334 | 同上 |
| 目前版本副本 3 | passed | 5 | 2261.750 | 同上，三輪 full hash 一致 |
| 050f969 副本 1 | passed | 5 | 2235.731 | 10/10 |
| 050f969 副本 2 | passed | 5 | 2616.637 | 10/10 |

逐輪日誌在各副本 `log/pr1-writer-stable-full-{current|baseline}-{N}.log`；摘要 `log/pr1-writer-stability-results.json`。原副本較早兩輪完整順序也通過，writer-failure 為 2317.984ms、2347.068ms。

### 最終錄製／比對與快照發布

- 新增 coverage 排版正規化後同步相同 harness；五個單元測試通過。於 `D:/read/golden-baseline-050f969` 執行 `node test/run_golden_tests.js --update` 得 11/11，再於來源逐檔相同的 `D:/read/golden-current-pr1` 執行 `node test/run_golden_tests.js` 得 11/11。ORCHESTRATOR_GOLDEN_FIXTURES 均指向基準快照；前者明確 update、後者只比對。
- 最終日誌：基準 `log/pr1-writer-final-record.log`、目前副本 `log/pr1-writer-final-compare.log`。full 覆蓋率、突變、計數、角色順序與提示 hash 等全部一致；writer-failure 最終比對 writers=5、2294.695ms。
- 比對成功後才更新主倉庫 fixtures；新 full SHA-256：`3e34dae92aad04f85d28b2a1cf433422fab3fe67b87004493aab2ab9767272e3`，batch：`7db9f1c4ff8efa44744e3a3b624ab690808f76c428a4ff5a6436f3a880601593`。execution／writer-failure／stub 位元組未變。完整新舊 hash 在 source proof JSON。
- `ORCHESTRATOR_GOLDEN_SCENARIO` 可單獨診斷指定情境，省略仍執行全部；失敗保存目錄逐次增加，不覆蓋舊證據。未執行真實模型或跨平台驗收。

### 路徑衍生 hash／識別碼查核清單

已搜尋 src／python_scripts 的 hash 建立與包裝函式，並盤點五份快照的 hash／identity 欄位；完整說明與來源見詳細紀錄。

| 欄位／來源 | 結論 |
| --- | --- |
| coverage 純文字表格 | 僅正規化由路徑長度衍生的欄位空白與分隔線長度；完整保留檔名、所有數字、百分比與缺漏行號，其他文字空白不動 |
| batchScope.scopeId | 本輪新增「原 body 驗證後，只正規化 root 重算」；跨副本 batch 已完全相同 |
| Trace case_id | 既有 harness 去除 path/input digest，保留 run＋index 與完整 typed input／觀測；本輪未再刪欄位 |
| requestBodyHash／promptHash | 既有 wire hash 對應與正規化完整提示重新 hash，保留角色、順序、內容 |
| analysisOutput sourceKeyHash／目錄 ID | 五情境提供 projectRoot，使用相對 source key；絕對路徑 fallback 未觸發，保留原值 |
| batchScopeStateKey | 本機選取儲存鍵，不在五份快照 |
| modulePreflight preflightKey／sourceSetHash | 路徑與來源集／環境身分，不在五份快照 |
| BatchRuntimeQualification scopeIdentity／pythonIdentity／preferenceKey | 執行內快取，不在五份快照 |
| importFixtures plan.id／quality experiment importFixturePlanHash | 本次 fixtureId 為 null，未出現計畫 hash |
| pythonInstallationPlan.id／resourceSetupController 草稿 ID | 本次未觸發安裝／資源設定 |
| isolated_resources namespace／cache key、runtime_policy resource diagnostic ID | 本次未觸發相關資源，快照未含該 ID |
| target_invocation marshal code hash | 含 filename，但本次快照 codeHash 是候選文字 hash，非該 code object hash |
| source／test／variant／candidateSet／policy 等內容 hash | 非絕對路徑衍生，完整保留 |

沒有其他已出現在五份快照中的同類路徑 hash 需要新增處理。未出現的快取／資源 hash 沒有盲目替換；日後若納入情境，須取得原始 preimage 驗證後重算。

### 下一步（依序）

- [x] 1. 只改測試：固定 TEMP／TMP／TMPDIR 與 mutant output 穩定摘要，補診斷與可靠保存；斷言不放寬。
- [x] 2. 完成 050f969 獨立錄製與目前版本跨副本完整比對（11/11）後，才更新 fixtures；scopeId、coverage 排版皆先保留證據並驗證量測／內容不變。
- [x] 3. 舊基準已移至 `D:/read/golden-baseline-8fb075f/`，一般暫存已移至 `D:/read/pr1-temp/`；原位置已不存在。完整驗證暫存使用 `D:/read/pr1-temp/verification/`。
- [x] 4. 完成兩版完整原生 Node＋Python integration，逐案比對新增失敗 0、增加 skip 0；最新 fast774／44、golden11／11 皆通過。14 個既有 leaf 失敗列第 5 節，依 11/7 標準不阻擋 PR #1，沒有宣稱 integration 全綠。
- [x] 4.5. PROJECT_RULES 頂端已改為最新單一 spec oracle 流程、不做錯誤定位；CHANGELOG同步更新並保持本筆最多5行，架構文件納入版本控制。只改文件，產品分流依後續PR。
- [x] 5. 最終兩筆提交：`e1bae98` golden安全網＋唯一的 `fix: restore PR1 regression contracts / 修復 PR1 回歸契約`；其餘本任務WIP已整併。提交前檢查與歷史憑證掃描通過，使用者未追蹤文件保留原狀。
- [ ] 6. AOCI 維護依 11/7 使用者決定可延後，不阻擋 PR #2；日後只在最終穩定狀態維護一次，受阻列人工項目，不自行 acknowledge。
- [x] 7. 使用者已驗收PR #1；本次合併至lane_edition並依授權正常push至origin/lane_edition，以本機HEAD與遠端ref一致核對。

**歷史接續說明（PR #1 完成時）：** 先完整讀本檔與架構0.1／1.3，再依第9節PR #2範圍及6.1／6.2評估設定執行；依架構的一PR一對話規則，本對話只完成PR #1。第6步AOCI與第5節既有失敗保留追蹤，不阻擋PR #2。PR #1已經使用者驗收並合併主線，第7步門檻已通過。真實模型／GPU及跨平台驗收仍需實驗室執行。

---

## 3. 需要使用者決定

目前沒有待決項目。

- 已決定（使用者 2026-11-17 16:21「照你決定的修改」）：PR #18 階段 4「行數那句」只指情境提示的 `Write at most 8 lines, …` 一句（改為 one single-line JSON object per line (do not wrap in a JSON array)）；情境修正與存活突變提示沒有這種行數句，維持不改，三支共用的 `Each line is one JSON object with exactly these keys:` 也不改。
- 已決定（同上）：PR #18 階段 0 的 orchestratorLifecycle 屬程式問題，維持 `estimateBatchOutputPath` 對已發現（含空）目標清單照實估算、未知清單維持最壞情況的修法。
- 已決定：**PR #4 延後（使用者 11/08 決定）**，下一步直接做 PR #5。
- Windows 原子改名有限重試已依 11/7 批准條件完成。

---

## 4. AOCI 待辦（由具工具能力的 agent 處理）

- 2026-11-30（Codex／PR33 收尾）：caseRowFormat／parser、條件提示句、pipeline 拒絕紀錄與新 ConDef 已穩定，Windows 完整驗證完成；依明確禁寫未維護認知資產，待監督解除限制後對齊。範圍／來源雜湊見 PR33 Windows proof。

- 2026-11-30（Codex／PR33）：依明確禁寫未呼叫可能寫入資產的認知工具。caseRowFormat.ts 新增格式修復；caseRowParser.ts、semanticAnalyzer.ts、runCaseTablePipeline.ts 及回歸／fixture／新 golden 待穩定後由監督解除禁寫再對齊。CodeGraph 回報此新 worktree 未索引，未 init。

- 2026-11-30（Codex／PR31 Windows）：明確禁寫 `.aoci/`、`.codex/` 持續有效，未執行會更新資產的 overview／maintain。除原報告重寫外，穩定差異包含 artifactSafety.ts、readableReport.ts、readableBatchReport.ts、batchJournal.ts、orchestrator.ts、runCaseTablePipeline.ts 的報告遮蔽／備援及相應回歸；待監督解除禁寫後一併對齊。未索引的 CodeGraph worktree 沒有 init 或刪除動作。

- 2026-11-30（Codex／PR30 Windows）：使用者明確禁止修改 `.aoci/`、`.codex/`，因此未呼叫可能寫入認知資產的 overview／maintain，未建立或宣稱正式 AOCI 全索引認知。Windows 補修只更動品質判定測試、核准快照及交接證據；連同原 mutation-score-v2／64 檔分組變更待監督解除禁寫後統一對齊。CodeGraph 工作樹未索引，未 init、未刪索引。

- 2026-11-30（Claude Code／PR #31）：無 AOCI MCP；穩定後依 `git diff 0eeb7b4..pr/31-readable-reports --name-only` 維護（新增 readableReport.ts、readableBatchReport.ts）。未修改 `.codex/`／`.aoci/`。

- 2026-11-30（Claude Code／PR #30）：本輪無 AOCI MCP，未呼叫；請具工具能力的 agent 在穩定後依 `git diff 92ea9cf..pr/30-mutation-scoring --name-only` 維護一次（新增 mutationScore.ts、mutation_score.py、recompute_mutation_scores.py、quality-policy-v2.json）。未修改 `.codex/`／`.aoci/`。
- 2026-11-30（Antigravity／PR #29b）：於獨立 worktree `../vscode_llm_unit_test_pr29b`（分支 `pr/29b-spec-first-fixes`，基底 `92ea9cf`）完成，無 AOCI MCP 未呼叫；請具工具能力的 agent 在合併後依 `git diff 92ea9cf..pr/29b-spec-first-fixes --name-only` 維護一次。未修改 `.codex/`／`.aoci/`。

- 2026-11-25（Antigravity／PR #26）：於獨立 worktree `../vscode_llm_unit_test_pr26`（分支 `pr/26-confirmation-loop`，基底 `dab047d`）完成，無 AOCI MCP 未呼叫；請具工具能力的 agent 在合併後依 `git diff dab047d..pr/26-confirmation-loop --name-only` 維護一次。未修改 `.codex/`／`.aoci/`。

- 2026-11-25（Codex／PR23）：已載入 AOCI 正式索引並確認交付；治理仍 dirty/stale，業務變更均以當前來源核對。PR23／24／25 新規格明確禁止動 `.aoci/`、`.codex/`，因此本輪未啟動會更新治理資產的 Maintain／Apply。待使用者解除此限制後，對本輪變更與先前 PR24 一併維護；不以舊索引宣稱目前完整系統認知可靠。

- 2026-11-24（Antigravity／PR #24）：本輪無 AOCI MCP，未呼叫；請具工具能力的 agent 在穩定後依 `git diff 28224f9..pr/24-bug-checklist --name-only` 維護一次。未修改 `.codex/`／`.aoci/`。
- 2026-11-24（Antigravity／PR #22）：本輪無 AOCI MCP，未呼叫；請具工具能力的 agent 在穩定後依 `git diff 1001e7f..pr/22-edge-variants --name-only` 維護一次。未修改 `.codex/`／`.aoci/`。

- 2026-11-20（Claude Code／PR #21）：本輪無 AOCI MCP，未呼叫；請具工具能力的 agent 在穩定後依 `git diff 6961ceb..pr/21-transient-model-failures --name-only` 維護一次（新增 `src/pipeline/caseTable/optionalModelFailure.ts`）。未修改 `.codex/`／`.aoci/`。
- 2026-11-19（Codex／PR #20）：無 AOCI MCP，未呼叫；請具工具能力的 agent 在最終穩定後依 `git diff 6961ceb..pr/20-readable-folders --name-only` 維護一次。未修改 `.codex/`、`.aoci/`。

- 2026-11-18（Claude Code／PR #19）：本輪無 AOCI MCP，未呼叫；請具工具能力的 agent 在穩定後依 `git diff a16a925..pr/19-target-selection --name-only` 維護一次。未修改 `.codex/`／`.aoci/`。

- 2026-11-17（Claude Code／PR #18）：本輪無 AOCI MCP，未呼叫 rules／overview／maintain；請具工具能力的 agent 在最終穩定後依 `git diff 06e3e85..pr/18-v2-prompt-fixes --name-only` 維護一次。未修改 `.codex/`／`.aoci/`。

- 2026-11-16（Codex／Antigravity／PR #17）：本輪無 AOCI MCP，未呼叫 rules／overview／maintain；請具工具能力的 agent 在最終穩定後，依 `git diff 2581ec6..pr/17-port-11-9-14 --name-only` 維護一次。未修改 `.codex/`／`.aoci/`。

- 2026-11-15（Codex／PR #16）：本輪無 AOCI MCP，請具工具能力的 agent 在穩定後維護 `git diff 1cdae96..pr/16-short-paths --name-only` 所列受管理檔；未改 `.aoci/`、`.codex/`。

- 2026-11-14（Codex／PR #15b）：無 AOCI MCP，請具工具能力的 agent 維護 `git diff b1963eb..pr/15b-runner-diagnostics --name-only` 所列受管理檔。本輪不改 `.codex/`、`.aoci/`。

- 2026-11-12（Antigravity／PR #13b 側欄重排與測試重點接進 v2）：無 AOCI 工具，請具工具能力的 agent 處理。新增／修改的受管理檔案：`src/ui/webviewContent.ts`、`src/ui/SidebarProvider.ts`、`src/i18n/en.ts`、`src/i18n/zh-tw.ts`、`src/orchestrator.ts`、`src/pipeline/caseTable/caseTable.ts`、`src/pipeline/caseTable/caseTableStore.ts`、`src/pipeline/caseTable/rowExecution.ts`、`src/pipeline/caseTable/runCaseTablePipeline.ts`、`src/pipeline/caseTable/runRowStage.ts`、`src/roles/semanticAnalyzer.ts`、`src/test/caseTableGolden.test.ts`、`src/test/sidebarSectionLayout.test.ts`、`src/test/caseTableTestFocus.test.ts`、`test/fixtures/golden/v2/bmi-boundary-first.json`、`docs/v2_提示詞_待審.md`、`CHANGELOG.zh-TW.md`、`docs/HANDOFF.md`。

- 2026-11-12（Codex／PR #15）：本次無 AOCI MCP。請具能力的 agent 維護 `git diff 5fc43b6..pr/15-v2-setup-guard --name-only` 所列受管理檔；未改 `.aoci/`、`.codex/`。

- 2026-11-11（Claude Code／PR #13 重建還原修正）：沒有 AOCI MCP。修改 `src/ui/webviewContent.ts`、`src/test/sidebarDashboardReplay.test.ts`、`CHANGELOG.zh-TW.md`、本交接文件。
- 2026-11-11（Codex／測試修正）：本次沒有 AOCI MCP，未呼叫工具；受管理修改僅 `src/test/caseSpecOracleIntegration.test.ts`、`src/test/sidebarDashboardReplay.test.ts` 與本交接文件，留待具工具能力的 agent 維護。

- 2026-11-10（Antigravity／PR #13 側欄精簡）：無 AOCI 工具，請具工具能力的 agent 處理。新增／修改的受管理檔案：`src/ui/webviewContent.ts`、`src/ui/SidebarProvider.ts`、`src/i18n/en.ts`、`src/i18n/zh-tw.ts`、`src/test/sidebarSimplification.test.ts`、`src/test/sidebarPreferences.test.ts`、`src/test/connectionQualification.test.ts`、`test/verificationConfig.js`。
- 2026-11-10（Antigravity／PR #10 存活突變轉案例列）：沒有 AOCI MCP。新增 `python_scripts/test_mutant_capture.py`、`src/test/survivorRow.test.ts`、`test/fixtures/golden/v2/bmi-quality-analyst.json`；修改 `package.json`、`package.nls*.json`、`src/orchestrator.ts`、`python_scripts/basic_mutation_runner.py`、`src/pipeline/caseTable/rowExecution.ts`、`src/pipeline/caseTable/runCaseTablePipeline.ts`、`src/pipeline/caseTable/runRowStage.ts`、`src/roles/qualityAnalyst.ts`、`src/test/caseScenarioPrompt.test.ts`、`src/test/caseRowStageIntegration.test.ts`、`src/test/caseTableGolden.test.ts`、`test/verificationConfig.js`、`docs/v2_提示詞_待審.md`、`CHANGELOG.zh-TW.md`、`docs/HANDOFF.md`。
- 2026-11-09（Antigravity／PR #12b 埋 bug 評估）：沒有 AOCI MCP。新增 `eval/seeded_bugs/**`、`python_scripts/{eval_seeded_bugs,test_eval_seeded_bugs,setup_seeded_bugs}.py`；修改 `test/verificationConfig.js`、`src/test/verificationRunner.test.ts`、`eval/README.md`、`CHANGELOG.zh-TW.md`、`docs/HANDOFF.md`。
- 2026-11-09（Antigravity／PR #12a 修正）：沒有 AOCI MCP。修改 `python_scripts/{eval_baseline_plain_llm,test_eval_baseline_plain_llm}.py`、`eval/README.md`、`docs/HANDOFF.md`。
- 2026-11-09（Claude Code／PR #12a）：沒有 AOCI MCP。新增 `python_scripts/{eval_baseline_plain_llm,test_eval_baseline_plain_llm}.py`、`test/fixtures/eval_three_groups/**`；修改 `python_scripts/{eval_aggregate,test_eval_aggregate}.py`、`src/pipeline/caseTable/{runCaseTablePipeline,runRowStage,oracleDecision}.ts`、`src/orchestrator.ts`、`src/test/{caseRowStageIntegration,caseSpecOracleIntegration,verificationRunner}.test.ts`、`test/verificationConfig.js`、`eval/README.md`。
- 2026-11-09（Claude Code／PR #7 契約加嚴）：修改 `python_scripts/{case_row_assertions,test_case_row_assertions}.py`、`src/pipeline/caseTable/rowExecution.ts`、`src/test/caseRowStageIntegration.test.ts`。
- 2026-11-09（Claude Code／PR #7、#8 監督核對後修正）：修改 `python_scripts/{case_row_assertions,test_case_row_assertions,test_case_capture_runner}.py`、`src/pipeline/caseTable/{rowExecution,runRowStage,runCaseTablePipeline,oracleDecision}.ts`、`src/roles/specOracle.ts`、`src/orchestrator.ts`、`src/ui/webviewContent.ts`、`src/i18n/{en,zh-tw}.ts`、`src/test/{specPromptBlindness,caseSpecOracleIntegration,caseRowStageIntegration}.test.ts`、`docs/v2_提示詞_待審.md`。
- 2026-11-09（Claude Code／PR #8）：新增 `src/pipeline/caseTable/{specSources,oracleDecision,specMismatchReport}.ts`、`src/roles/specOracle.ts`、`python_scripts/{case_oracle_compare,test_case_oracle_compare}.py`、`src/test/{specPromptBlindness,caseSpecOracleIntegration}.test.ts`；修改 `runCaseTablePipeline.ts`、`runRowStage.ts`、`batchJournal.ts`、`pythonTools.ts`、`test/verificationConfig.js`、`verificationRunner.test.ts`、`docs/v2_提示詞_待審.md`。
- 2026-11-09（Claude Code／PR #7）：新增 `python_scripts/{case_capture_runner,case_row_assertions,test_case_capture_runner,test_case_row_assertions}.py`、`src/pipeline/caseTable/{rowToTest,rowExecution,runRowStage}.ts`、`src/test/{caseRowTests,caseRowStageIntegration,caseTableGolden}.test.ts`、`test/fixtures/golden/v2/*.json`；修改 `runCaseTablePipeline.ts`、`unittestWriter.ts`、`bugFixer.ts`、`pythonTools.ts`、`orchestrator.ts`、`test/run_golden_tests.js`、`test/verificationConfig.js`、`verificationRunner.test.ts`。
- 2026-11-09（Claude Code／PR #6）：沒有 AOCI MCP。新增：`python_scripts/case_table_facts.py`、`python_scripts/test_case_table_facts.py`、`src/pipeline/caseTable/{runCaseTablePipeline,caseTableFacts,requirements}.ts`、`src/test/caseScenarioPrompt.test.ts`、`src/test/caseTablePipelineIntegration.test.ts`、`docs/v2_提示詞_待審.md`。修改：`src/orchestrator.ts`、`src/roles/semanticAnalyzer.ts`、`src/pipeline/pythonTools.ts`、`src/pipeline/caseTable/caseRowParser.ts`、`src/ui/webviewContent.ts`、`src/ui/SidebarProvider.ts`、`src/i18n/{en,zh-tw,messages}.ts`、`package.json`、`package.nls*.json`、`test/verificationConfig.js`、`src/test/verificationRunner.test.ts`。
- 2026-11-08（Claude Code／PR #5 第二版）：再加上新檔 `src/pipeline/caseTable/caseTableStore.ts`；第一版清單中的檔案本輪也有修改。
- 2026-11-08（Claude Code／PR #5）：沒有 AOCI MCP，未呼叫。新增／修改的受管理檔：`src/pipeline/caseTable/caseTable.ts`、`caseRowParser.ts`、`caseRowValidation.ts`、`src/test/caseTable.test.ts`、`python_scripts/case_row_validator.py`、`python_scripts/test_case_row_validator.py`、`test/verificationConfig.js`、`src/test/verificationRunner.test.ts`。
- 2026-11-08（Claude Code／PR #3 收尾）：沒有 AOCI MCP，未呼叫。本輪只改 `docs/HANDOFF.md`，受管理檔清單同下方 Codex 那一筆，不需新增。
- 2026-11-08（Codex／PR #3 續接）：本次工具清單沒有 AOCI MCP，依使用者指示跳過；請具 AOCI 能力的後續 agent 在穩定狀態維護一次。除原 PR #3 清單外，納入 `src/pipeline/targetReport.ts`、`src/test/tieredSuccessIntegration.test.ts` 與本輪三個既有整合測試更新。未修改 `.aoci/` 或 `.codex/`，未假稱已完成維護。

- 2026-11-08（PR #3）：Antigravity 無 AOCI MCP 工具，請 Codex 對 PR #3 新增與修改的受管理檔案執行 `aoci_maintain`：`src/roles/reviewEvidenceBasis.ts`、`src/roles/testReviewer.ts`、`src/roles/reviewContractRepair.ts`、`src/pipeline/testCandidatePipeline.ts`、`src/orchestrator.ts`、`src/pipeline/resultPresentation.ts`、`src/pipeline/batchJournal.ts`、`src/test/reviewContractRepair.test.ts`、`src/test/resultPresentation.test.ts`、`src/test/batchJournal.test.ts`、`test/fixtures/eval_screening/gpt_oss20b/bottle_utils_9e53c6fc/html_escape_6d4c4a8f/reviewer_response_fixture.json`。
- 2026-11-08（PR #2）：Antigravity 無 AOCI MCP 工具，請 Codex 對 PR #2 新增與修改的受管理檔案執行 `aoci_maintain`：`eval/eval-set-v1.json`、`eval/README.md`、`eval/eval_screening/LICENSES.md`、`eval/eval_screening/README.md`、`python_scripts/eval_aggregate.py`、`python_scripts/test_eval_aggregate.py`、`test/verificationConfig.js`、`src/test/verificationRunner.test.ts`、`src/test/targetList.test.ts`。
- 2026-11-08（PR #2a）：Antigravity 無 AOCI MCP 工具，請 Codex 對 PR #2a 新增與修改的受管理檔案執行 `aoci_maintain`：`src/pipeline/targetList.ts`、`src/pipeline/batchScope.ts`、`src/pipeline/batchJournal.ts`、`src/orchestrator.ts`、`src/ui/SidebarProvider.ts`、`src/ui/webviewContent.ts`、`src/i18n/en.ts`、`src/i18n/zh-tw.ts`、`src/test/targetList.test.ts`、`eval/eval_screening/*`。
- 2026-11-04：PR #1 收尾時 `aoci_maintain` 受阻，原因是 1,210 筆 observe 變化待覆核，以及 8 個人工審查項目。完成第 2 節步驟 3 後再試一次。

---

## 5. 已知問題與注意事項

### 2026-11-15 PR #16：完整 Python 的 Trace timing 波動

Windows `npm run test:python`：973 項、1 failure、4 skipped，exit 1。唯一失敗是 `test_trace_timing.TraceTimingTests.test_infinite_target_remains_timeout_and_a_later_case_still_runs`，第二列預期 returned、實際 timeout。單案重跑 1/1、整個 test_trace_timing 模組重跑 8/8 皆過；未重跑整套。Trace 實作／測試與起點 1cdae96 相同，未更改 0.5 秒／8 秒配置或斷言。原因未確定，不能宣稱整套全綠；不把這筆加入或改寫下方既有 14 個 Node integration 失敗基準。詳細 log 見第 2 節 PR #16。

### 2026-11-07 Windows 原子 rename 最終驗證

已依使用者 B 類批准完成五次總嘗試／四段退避，原錯誤與原期限保留；atomicRename／batchJournal／artifactSafety 原生相關測試14/14。主倉庫 CodeGraph daemon 始終開啟（各輪前後 PID37292 與命令核對），writer-failure 連續10/10、每輪writers=5，原 writers>=2 與快照未放寬。十次命令牆鐘時間3.80～4.43秒，合計40.43秒；逐輪程序／時間／退出碼見 log/pr1-rename-final-daemon-active-results.json。真實十輪不代表每輪命中EPERM；故障注入單元測試證明前N次失敗後成功與全部失敗原樣拋錯。鎖定肇因仍只有先前監看相關性證據，沒有宣稱唯一原因。第3節已無此待決項目。

### 2026-11-07 既有失敗清單（050f969／PR #1 完整原生比對）

以下每個案例在原始 050f969 的本輪完整執行都已失敗；PR #1 沒有新增失敗。依 11/7 完成標準，這些未修完的既有案例不阻擋 PR #1。

同一案例在兩版的第一個錯誤可能不同；表格只證明失敗案例身分相同，不宣稱根本原因完全相同。完整錯誤與原日誌行號保存在比較 JSON。

| 檔案／完整案例名稱 | 050f969 實際狀態／首個診斷 | PR #1 實際狀態／首個診斷 |
| --- | --- | --- |
| `src/test/bmiFocusedExpansionIntegration.test.ts`<br>BMI keeps an executed seed, rejects wrong quality/review advice and verifies real addition coverage and mutation > the real mutatest engine measures a preserved seed plus independently reviewed additions | failed（log:1382） AssertionError（完整事件／狀態見比較 JSON）；0 !== 1 | failed（log:1092） AssertionError（完整事件／狀態見比較 JSON）；+ 'retained-after-failure' / - 'passed' |
| `src/test/bmiFocusedExpansionIntegration.test.ts`<br>BMI keeps an executed seed, rejects wrong quality/review advice and verifies real addition coverage and mutation > a modified passing seed is rejected before a second execution, review or mutation | failed（log:1425） AssertionError [ERR_ASSERTION]: three bounded primary case attempts in each of Tier 2 and the existing Tier 1 fallback；0 !== 6 | failed（log:1114） AssertionError [ERR_ASSERTION]: three bounded primary case attempts in each of Tier 2 and the existing Tier 1 fallback；4 !== 6 |
| `src/test/bmiPreservationIntegration.test.ts`<br>real BMI workflow preserves exact passed assertions during review repair and across Tier fallback | failed（log:1482） AssertionError（完整事件／狀態見比較 JSON）；0 !== 2 | failed（log:1134） AssertionError（完整事件／狀態見比較 JSON）；1 !== 2 |
| `src/test/mutationImprovementIntegration.test.ts`<br>AI-authored boundary improvements preserve fallback history and require approval before each mutation round | failed（log:1976） AssertionError（完整事件／狀態見比較 JSON）；4 !== 1 | failed（log:1152） AssertionError（完整事件／狀態見比較 JSON）；4 !== 1 |
| `src/test/numericSkillIntegration.test.ts`<br>numeric observations guide a single-input AI seed revision which is reviewed before real mutation | failed（log:2088） AssertionError（完整事件／狀態見比較 JSON）；1 !== 2 | failed（log:1170） AssertionError（完整事件／狀態見比較 JSON）；1 !== 2 |
| `src/test/parameterFixturePipelineIntegration.test.ts`<br>a measured object gap reaches fixture observation, AI addition, real re-execution, review and mutation | failed（log:2220） AssertionError（完整事件／狀態見比較 JSON）；4 !== 3 | failed（log:1188） AssertionError（完整事件／狀態見比較 JSON）；5 !== 3 |
| `src/test/reviewerDemoIntegration.test.ts`<br>full workflow blocks mutation on invalid review and requires AI revision plus fresh approval for quality findings | failed（log:2298） AssertionError [ERR_ASSERTION]: Expected values to be strictly equal:；4 !== 1 | failed（log:1205） AssertionError [ERR_ASSERTION]: contract correction or review of a revised candidate consumes the second request；5 !== 2 |
| `src/test/roleOrchestratorIntegration.test.ts`<br>orchestrator carries measured quality into Writer and verifies improvement with real Python mutation | failed（log:2346） AssertionError [ERR_ASSERTION]: Expected values to be strictly equal:；false !== true | failed（log:1223） AssertionError（完整事件／狀態見比較 JSON）；1 !== 3 |
| `src/test/writerOutputRecoveryIntegration.test.ts`<br>formal Writer length recovery resends complete evidence once with paired context and unchanged budget ownership > repeat-length | failed（log:3111） AssertionError（完整事件／狀態見比較 JSON）；5 !== 2 | failed（log:2250） AssertionError（完整事件／狀態見比較 JSON）；5 !== 2 |
| `src/test/writerOutputRecoveryIntegration.test.ts`<br>formal Writer length recovery resends complete evidence once with paired context and unchanged budget ownership > measured-too-slow | failed（log:3131） AssertionError [ERR_ASSERTION]: every public probe and recovered Writer request consumes the existing logical request counter | failed（log:2270） AssertionError [ERR_ASSERTION]: every public probe and recovered Writer request consumes the existing logical request counter |
| `src/test/writerOutputRecoveryIntegration.test.ts`<br>formal Writer length recovery resends complete evidence once with paired context and unchanged budget ownership > qualification-consumed-retry | failed（log:3147） AssertionError [ERR_ASSERTION]: every public probe and recovered Writer request consumes the existing logical request counter | failed（log:2286） AssertionError [ERR_ASSERTION]: every public probe and recovered Writer request consumes the existing logical request counter |
| `src/test/writerRevisionOutputIntegration.test.ts`<br>formal full Writer revision preserves an oversized prior-policy envelope and enforces its paired wire cap > stop | failed（log:3163） AssertionError [ERR_ASSERTION]: one review-driven expansion creates the real failed candidate without weakening the initial seed scope；0 !== 1 | failed（log:2302） AssertionError [ERR_ASSERTION]: Expected values to be strictly equal:；11264 !== 8192 |
| `src/test/writerRevisionOutputIntegration.test.ts`<br>formal full Writer revision preserves an oversized prior-policy envelope and enforces its paired wire cap > length | failed（log:3182） AssertionError [ERR_ASSERTION]: one review-driven expansion creates the real failed candidate without weakening the initial seed scope；0 !== 1 | failed（log:2326） AssertionError [ERR_ASSERTION]: Expected values to be strictly equal:；11264 !== 8192 |
| `src/test/writerRevisionOutputIntegration.test.ts`<br>formal full Writer revision preserves an oversized prior-policy envelope and enforces its paired wire cap > multi-finding | failed（log:3201） AssertionError [ERR_ASSERTION]: one review-driven expansion creates the real failed candidate without weakening the initial seed scope；0 !== 1 | failed（log:2350） AssertionError [ERR_ASSERTION]: Expected values to be strictly equal:；0 !== 1 |

- 未新增失敗：Node 0；Python 0。新增跳過項目：Node 0；Python 0。
- 基準失敗而本輪不再失敗的案例：Node 95，Python 3；父測試另依完整摘要計數，不重複列為獨立根因。
- 兩版原始日誌：`D:/read/golden-{baseline-050f969|current-pr1}/log/pr1-comparison-{baseline|current}-{node|python}.log`；逐案比較：`log/pr1-integration-comparison.json`。

後續調查重點：BMI保留案例目前實際拒絕existing-test-method-changed，原fixture期望再補問；Reviewer／Writer recovery有既有2次預期對已批准failureLimit=5的差異；Writer revision的stop／length目前遇到既有增容11264對固定8192斷言，而基準先在候選數0對1失敗。其餘品質補測需依完整事件與固定回覆契約繼續定位。這些列為待修的既有案例，沒有據此改產品預算、停止條件或通過標準。


### 2026-11-06 實驗室模型容量

4096 context 放不下真實 BMI 函式的完整證據；實驗室 num_ctx 至少設為 8192，與架構文件 6.2 的評估設定一致。固定短路徑與原路徑、050f969 與目前版均量得完整輸入 3484／4299／4809／5446，報告中的最低總 context 為 4978／5835／6345／6982；**6982 不是輸入 token 數**。8192 對應基礎 inputBudget=5734；既有 seed cap=1536 另配成實際 inputBudget=6656，最大完整輸入 5446 兩者皆可容納。v11 原生測試已通過：四函式真實執行、AST 完整函式逐字出現、caller 提示保留、wire=8192／實際 paired budget、且沒有 context-grown；沒有截斷或增容。產品預設與提示均未改。


### 2026-11-05 EPERM：CodeGraph／AOCI 監看對照

- CodeGraph 1.6.2 原 daemon PID 35464；`codegraph daemon` 正式停止後，MCP bridge 立即重啟為 2180。因此第一組 `node test/run_golden_tests.js` 的五次雖全過，**不是停用組**（每次都有 PID 檔）；完整原始紀錄保留 `log/pr1-writer-codegraph-stopped-{1..5}.log` 與 `...-results.json`，不因檔名稱 stopped 就誤判。
- 真正停用組：短暫暫停已核對命令的兩個 CodeGraph MCP bridge（32772／44896），使用 CLI 相同的 stopDaemonAt 停止本專案 daemon；五次執行前後都用程序清單確認 daemon_count=0。採已編譯、未改變的 `node --test out/test/orchestratorGolden.test.js`，ORCHESTRATOR_GOLDEN_SCENARIO=writer-failure，PYTHONUTF8=1／PYTHONIOENCODING=utf-8。五次全部退出碼 0、writers=5、斷言與快照一致；finally 已恢復兩個 bridge（status=0）。腳本與原始證據：`log/pr1-codegraph-paused-probe.ps1`、`log/pr1-writer-codegraph-really-stopped-{1..5}.log`、`...-results.json`。
- 開啟對照組：恢復 daemon PID 37292 後，以**相同已編譯指令及環境**連跑五次，每次確認同一 daemon 存在。第 3 次 EPERM、writers=0、requests=[]，其餘四次 writers=5 通過。完整失敗保存 `log/golden-failure-writer-failure/run-2/`；renameFailures 精確記錄 `function_knowledge.pending.json -> function_knowledge.json`，發生於 Writer／生成 runner 之前。日誌 `log/pr1-writer-codegraph-active-compiled-{1..5}.log` 與 `...-results.json`。

| 輪次 | daemon 停止：結果／writers／情境 ms | daemon 開啟：結果／writers／情境 ms |
| --- | --- | --- |
| 1 | passed／5／3368.136 | passed／5／3955.685 |
| 2 | passed／5／3124.081 | passed／5／3499.742 |
| 3 | passed／5／3190.326 | **EPERM failed／0／2148.853** |
| 4 | passed／5／2951.842 | passed／5／3276.516 |
| 5 | passed／5／2926.983 | passed／5／3717.346 |

- 本機 CodeGraph watcher 原始碼顯示 Windows 對根使用 recursive fs.watch；ignored 子樹仍有底層事件，但依 `.gitignore` 的 matcher 在排程 sync 前濾除。根 `.gitignore` 已有 `log/*`（只保留 README）；handleDirEvent 也在逐事件 stat 前檢查父目錄忽略規則。因此「收到 log 的底層事件」不等於「索引／讀取 log 內容」。未改 CodeGraph 安裝或專案設定。
- AOCI 有兩個 `aoci.exe --repo ... mcp` 程序（33248／28940），未見獨立 watch 命令。開啟組的五次實驗期間沒有呼叫任何 AOCI 工具／CLI，兩程序的 ReadOperationCount、ReadTransferCount、WriteOperationCount、WriteTransferCount **前後全部不變**，包括 EPERM 的第 3 次。`log/pr1-aoci-idle-io-probe.json` 保存計數；既有 scope 證據中 ignored log 項目 reads_content=false。這次沒有 AOCI 同時掃描內容的證據；I/O 計數不能列出檔案持有者，亦不能永久排除其他時間的掃描。
- **判斷**：停止組 5/5、開啟組 4/5 且重現相同 EPERM，支持優先懷疑 CodeGraph 監看／其時間效應；樣本有限，尚未取得衝突 handle 的直接證據，不能宣稱已證明唯一肇因。未放寬 `writers >= 2`、未改產品。CodeGraph 已恢復、AOCI 未停用；完整第 4 步仍採逐檔同步的倉庫外隔離副本，並在回報註明此主倉庫環境限制。2026-11-07 已批准並完成有界重試與 daemon 開啟的十連跑，見本節新紀錄；原始監看肇因仍只具相關性證據。

- **CaseRow 欄位與 `case_table.json`（2026-11-08 起）**：之後任何 PR 新增或改名 `CaseRow` 欄位時，必須同時更新 `src/pipeline/caseTable/caseTableStore.ts` 的讀取驗證（嚴格模式會拒絕未知欄位），以及 `src/test/caseTable.test.ts` 中「a row with every optional field … round-trips」的往返測試列。
- 沙箱執行會出現 EPERM 或 WinError 5，請改用原生權限重跑，不要為此放寬產品的隔離規則。
- 路徑含中文字，Python 子程序需要 `PYTHONIOENCODING=utf-8`。
- `test/fixtures/golden/full.json` 有 2.6MB，不要整份開啟，用腳本比對差異。
- 不要整份讀 `src/orchestrator.ts`、`PROJECT_RULES.md`、`ARCHITECTURE.md`、`CHANGELOG.zh-TW.md`。
- 不要為了讓測試通過而更新 golden 快照。

---

## 6. 工作階段紀錄（最新的放最上面）

- 2026-11-30（Codex／PR33 Windows 收尾）：2177 Node 與 1083 Python 逐案對 PR31 新增失敗均 0；原 38 Node fail／2 Git error 保留，Git 兩案另補測 2/2。首輪 2 個舊測試預期補入新欄位後整套重新跑；17 golden 全過／既有 16 零差異，來源 1109 檔執行前後一致。完整 evidence／結報已補；本機提交，不合併主線、不 push。

- 2026-11-30（Codex／PR33）：PR30／31 Windows 驗證完成後，從 PR31 `57f4107` 建獨立分支；相關 31/31、摘錄整合 1/1、新 ConDef golden 1/1，後者實際交付 6 測試、100% 行覆蓋與 28/32 突變擊殺。僅新增核准 golden，既有快照未更新；完整回歸接續。主線 PR29b 的外部進度保留，不合併、不 push，PR32 尚未做。

- 2026-11-30（Codex／PR31 Windows）：原生完整 Node 2170／38 fail／2 skip、Python 1083／2 Git error／6 skip，相對本次已完成的 PR30 原生基底逐案新增失敗 0；16 份 golden 零差異，快檢與正式建置通過。PR30 基底重用有 1105 檔相同來源及原始 log 雜湊證明；路徑引號錯誤造成的不完整重跑另存，不計入驗證。新增報告補修與完整證據見 PR31 結報第 6～7 節。主線保持 92ea9cf，不合併、不 push；接續 PR33，再視時間做 PR32。

- 2026-11-30（Codex／PR30，Windows 原生）：執行指定驗證腳本及主線新基底。v1 full 8／stub 6 處恰為核准政策欄位，保存 bc0014e；首輪 Node 2157／48 fail，其中 10 案因 fixture 缺完整計數，保留原斷言補修 ad35599，相關 15/15。再跑完整 2161／38 fail／2 skip，與主線 2142／同 38 fail／2 skip 逐案相同；Python 1083 對 1070 同 2 Git error／6 skip，新增失敗 0，Git 兩案各補跑 2/2。v2 11/11 零差異；型別、lint、Webview、建置、歷史密鑰掃描通過。受測 1105 檔前後雜湊一致，首輪及所有失敗日誌保留；詳細清單與日誌摘要在 PR30 Windows validation JSON。不合併主線、不 push、不改提示詞／突變算子／計畫文件／.aoci／.codex。

- 2026-11-30（Claude Code／PR #31，VM 非正式）：報告重寫（只改 Markdown）。新增測試通過；斷言 final_report 的 10 個 v2 整合檔新增失敗 0。PR32／33 與 Windows 驗證交給 Codex。

- 2026-11-30（Claude Code／PR #30，VM 非正式）：mutation-score-v2 統一四處計分；v1 經監督核准改用 quality-policy-v2（golden 只差政策欄位）；離線重算 x28（例：hefix ours 舊 54.42%→保守 64.44%／上限 80.05%）；64 檔分組。VM：v2 golden 11/11、v1 stub 6 欄位、Python 完整 1021 案新增失敗 0、Node fast 新增失敗 0。Windows 驗證待執行。
- 2026-11-30（Antigravity／PR #29b，Windows 原生，worktree `../vscode_llm_unit_test_pr29b`）：從 `lane_edition` (`92ea9cf`) 開立 `pr/29b-spec-first-fixes`。完成兩項規格先行修正：(1) `parseSpecReference` 缺 `quote` 時以 `basisSource(text, spec, true)` 逐字核對 `text`（通過設 `quoteFromText: true`，失敗仍 `invalid-rule`）；(2) `specFirstSettings.ts` 與 `specFirst.ts` 放行白名單標準庫 stdio 依賴（`io.StringIO`、`sys.stdin/stdout`、`contextlib.redirect_stdout/stderr`、`input`、`print`）且跳過含 mock 的列。離線重算 `sf15` 有效樣本 `24/54 -> 49/54`、`validSamples >= 2` `8/18 -> 18/18`、ConDefects 4/4 可套用。Windows 驗證：`check-types`、`lint`、`test:webview`、`compile`、`test:related`（17/17）、`test:fast`（104/5）、`test:golden`（11/9 零差異）、`test:python`（1070 OK/4 skipped + 歷史掃描）全過。結報見 `docs/PR29b_結報_2026_11_30.md`。

- 2026-11-25（Antigravity／PR #26，Windows 原生，worktree `../vscode_llm_unit_test_pr26`）：從 `lane_edition` (`dab047d`，含 PR #22/#23/#24) 開立 `pr/26-confirmation-loop`，全程未碰原 repo 目錄。完成多份需求文件合併與跨檔重複檢查（`requirementsFiles`、`sourceFile`）、無規格函式 `spec-drafter`（`spec_draft.md` 盲測隔離）、批次 `confirmation_queue.json`、側邊欄「待確認」區塊與重跑按鈕、確認寫回需求檔（無檔時自動建 `requirements.md`）及 `.llm-unit-test/decisions.json` 判決沿用（`oracleSource: "user"`，評估工具不讀取）。Windows 驗證全過：`check-types`、`lint`、`test:webview`、`test:related`（Node 13/13）、`test:fast`（Node 842/842、Python 55/55）、`compile`、`test:golden`（v1 11/11、v2 8/8 零差異）。

- 2026-11-24（Antigravity／PR #24，Windows 原生）：從 `lane_edition` (`28224f9`，尚未合併 PR #23) 開立 `pr/24-bug-checklist`。完成清單資料檔 `data/bug_patterns/extended_catalog.json` 與 `docs/bug清單擴充說明.md`、四處字面值白名單（`iter`、`float('nan'|'inf'|'-inf')`）、16 個擴充邊界算子（上限 24）、呼叫行為檢查（`repeatCall`/`argumentMutation`/`mockCalls`＋`call_checks.json`）、純 AST 7 條靜態檢查（`static_bug_checks.py`＋`static_findings.json`）、`eval_seeded_bugs.py` 新增重驗與 `staticDetected`、`guard_candidates.py`（O01，待 PR #23 合併後接入）、防洩題掃描 0 命中與 `bmi-extended-checks.json` 新 golden。Windows 驗證全過：`check-types`、`lint`、`test:fast`（103/5）、`test:related`（Node 19/19、Python 37/37）、`test:python`（1013 OK/4 skipped + 歷史掃描）、`test:webview`、`test:golden`（11/7 零差異）、`compile`。

- 2026-11-24（Antigravity／PR #22 階段 3，Windows 原生）：階段 2 提交 `ba19881`；完成 `eval_seeded_bugs.py` 列層級偵測（`rowLevelDetection`）與 `html_quote` 無關 mismatch 單元測試、`historicalEdgeVariantsIntegration.test.ts`（`hist_01`、`hist_04`、`hist_10` 真實 Python 區分 bug 與乾淨版），以及 `bmi-edge-variants` 新 v2 golden 快照（既有 11/5 零差異）。Windows 驗證全過：`check-types`、`lint`、`test:fast`、`test:related`（`historicalEdgeVariantsIntegration` 1/1、`test_eval_seeded_bugs` 12/12）、`test:python`（996 OK/4 skipped + 歷史掃描）、`test:webview`、`test:golden`（11/6 零差異）、`compile`。

- 2026-11-24（Antigravity／PR #22 階段 2，Windows 原生）：階段 1 提交 `0eab4d1`；完成 docstring 範例抽取與 `ValidationError` 比對（`case_docstring_examples.py`、`docstringExamples.ts`）、`edge-variant` 變化列盲測關係比對（`getRelationPrompt`、`k=3, temp=0.7`、`specPromptBlindness.test.ts` 與 `docs/v2_提示詞_待審.md`）、非預期內建例外規則（`unexpected-exception`）及 `spec_mismatch.md` Source 欄。Windows 驗證全過：`check-types`、`lint`、`test:fast`、`test:related`（Node 25/25、Python 17/17）、`test:python`（995 OK/4 skipped + 歷史掃描）、`test:webview`、`test:golden`（11/5 零差異）、`compile`。

- 2026-11-24（Antigravity／PR #22 階段 1，Windows 原生）：從 `lane_edition` (`1001e7f`) 開立 `pr/22-edge-variants`，新增程式化常見遺忘邊界變化產生器（`python_scripts/case_variants.py`、17 種算子、`src/pipeline/caseTable/caseVariants.ts`、`llmUnitTest.edgeVariants` 設定與側欄進階下拉、`docs/v2_邊界變化算子說明.md`）；現有非變化列整合測試與 5 份 v2 golden 情境明確設定 `edgeVariants: 'off'` 維持零差異。Windows 8 項驗證全數通過（`check-types`、`lint`、`test:fast` 833/54、`test:related` 76/8、`test:python` 992 OK/4 skipped + 歷史掃描、`test:webview`、`test:golden` 11/5 零差異、`compile`）。

- 2026-11-21 01:05（Claude Code／PR #21 Windows 驗證分析）：使用者執行 pr21-windows-verify.cmd，六步全 exit 0：fast 833/833＋Python 54、related 121/121、golden v1 11/11、v2 5/5、compile 完成。判定 PR #21 可送驗收。

- 2026-11-20（Claude Code／PR #21，VM 非正式）：429／503 長退避（Retry-After 上限 60 秒、5／10／20 秒、最多 4 次、可取消、受目標預算限制）；規格預測、前置設定、單列修正、Quality Analyst、覆蓋率補充情境的模型類請求失敗只影響該列或該輪並寫入 v2_result／final_report。types／lint 過、fast 769/775（6 既有 VM 失敗）、related 116/116、v2 golden 5/5；v1 golden 與 compile 待 Windows。
- 2026-11-19（Codex／PR #20，Windows）：從乾淨主線 6961ceb 開分支，完成流水號命名、來源身分重用、碰撞與 10 目標固定回覆歷史批次；analyze 定位 10/10。型別／lint／compile 通過，related Node 62、Python 22，fast Node 826／Python 55，完整 Python 984（skip 4），golden 11/5 通過；只替換 v1 快照 34 行目錄名稱，逐行證明另存。唯一 commit 為本分支 HEAD（feat(pr20): use numbered result folders / 結果資料夾改用流水號）；首輪測試波動與未驗證範圍見第 2 節。AOCI 無工具留第 4 節；不合併、不 push。

- 2026-11-18（Claude Code／PR #19，VM 非正式）：匯入路徑改以 JSON 檔所在資料夾為基準（舊清單結果不變）；開始測試不再隱性跑整個資料夾、單檔部分勾選送 targets、0 個／missing 時阻擋並顯示原因；全部清空範圍擴大。新增 4 組驗收測試全過；related 101/102（1 個 VM 環境項）；fast 同 VM 基準。待 Windows 執行 `log\pr19-windows-verify.cmd`。

- 2026-11-18 03:25（Claude Code／PR #18 過夜驗證分析）：A/B v1 golden HEAD 3/3、基底 3/3；完整 golden v1 11/11、v2 5/5；integration HEAD 1120/1137（14 既有＋3 父）、基底 1104/1129，HEAD 專屬失敗 0、階段 0 的 7 個全過。判定 PR #18 可送驗收。

- 2026-11-17 22:45（Claude Code／PR #18 重跑比對）：使用者執行 recheck。22 個檔 HEAD 121/129、基底 111/123，HEAD 新增失敗 0；Python 兩邊 OK；v1 golden full HEAD 失敗（觀測不完整）、基底通過。full 失敗原因為突變逾時／觀測不完整（負載），未到快照比對；已留 `log/pr18-golden-ab.cmd` 待空閒時 A/B 各 3 次。

- 2026-11-17 18:30（Claude Code／PR #18 Windows 驗證）：經 VS Code 暫時工作代跑。types／lint／fast 826＋54／related 66（7 個原失敗全過）／webview／compile 通過；python 981 中 2F（未改模組）、v1 golden full 因 mutatest partial 失敗、integration 1083/1137（14 既有＋約 40 個逾時特徵失敗）。疑似高負載，待重跑比對（`log/pr18-windows-recheck.cmd`）。第 3 節兩項依使用者 16:21 指示改為已決定。

- 2026-11-17（Claude Code／PR #18，Linux VM 非正式）：階段 0～5 提交 a0e13a3／b9e4369／e1102eb／daa43ed／0663cbe／本筆。7 個未列管失敗：3 個源自 PR #13b（1 程式、2 測試過時）、4 個源自 PR #16 路徑預檢（1 程式、3 測試過時）。v2 golden 每階段 5/5 零差異；fast 失敗與基底相同 6 個 VM 平台項。v1 golden、test:python 全量、compile、integration 待 Windows。

- 2026-11-16（Antigravity／PR #17 階段 4 與最終整合比對，Windows 原生）：階段 3 提交 `42a1072`；移植 #14（b9f045e／9b65391）、合併 `eval/historical_bugs/README.md`、新增 `hist_09_touni_bytearray` 與 `hist_10_tob_none_typeerror`（實跑兩版 witness 與 10 案例 `prepare` 驗證），階段 4 指定檢查全過（fast 818/54、Python 979 OK／4 skipped、golden 11/5 零差異）並提交 `6f8354f`。背景 `test:integration`（1129 項：1104 pass／25 fail，含既有 14 葉節點＋4 父群組＋7 個已於基底 `2581ec6` 重現的失敗）新增失敗 0。本筆僅更新交接文件。

- 2026-11-16（Codex／Antigravity／PR #17 階段 3，Windows 原生）：階段 2 提交 9221a1f；新增 v2 品質 gate 與獨立批次證據核驗，核心 Node 20／Python 10、最終卡片與邊界 22/22、fast 818/54、Python 974（略過 4）、golden 11/5 全過；提交 `42a1072`。未修改 v1 政策、預算、提示詞、預設值或快照。

- 2026-11-16（Codex／PR #17 階段 2，Windows 原生）：階段 1 85248be 已通過全部指定驗證；移植 Reviewer，保留六區側欄／thinking／短報告與失敗狀態，套件設定取消來源 commit 的重新排版。階段 2 相關 63/63、補強回歸 10/10、fast 818/53、完整 Python 973（略過 4）、golden 11/5 與其餘指定檢查通過；未開始高品質層或歷史案例移植。

- 2026-11-16（Codex／PR #17 階段 1，Windows 原生）：核對乾淨基底 2581ec6，無 AOCI、使用 CodeGraph；移植 #11 並解決補問狀態衝突，新增短報告名稱與路徑界限回歸。驗證與 commit 狀態以第 2 節最新紀錄及本分支 git log 為準。

| 時間 | Agent | PR / 步驟 | 結果 | Commit |
| --- | --- | --- | --- | --- |
| 2026-11-15 | Codex | PR #16 | v2 短名／舊結果相容、批次路徑與對照組預檢；Windows 型別／lint／fast 817+53／相關 Node／Python 通過（同名 9/9、runner 52/52）／golden 11+4 零差異；完整 Python 973（1 fail、4 skip），Trace 單案 1/1／模組 8/8 重跑通過 | `569e4b9`、`1695796`（程式）；本筆文件收尾 |
| 2026-11-14 | Codex | PR #15b | runner 元資料與安全尾段、每次 v2 請求參數、demo disabled 與中英文字；Windows 型別／lint／fast 817＋52／相關 32＋19／webview 通過，golden v1 11＋v2 4 零差異 | `033b330`（程式與測試）；本筆 docs 收尾 |
| 2026-11-12 23:20 | Antigravity | fix(pr13b) | rowExecution 改回 flag: 'wx' 保護、覆蓋率補問輪次產生的測試檔與合併檔使用 _followup 後綴避免覆蓋既有檔、補 runTestFile 重複寫入拋 EEXIST 測試；caseTable.test.ts 補 testFocus 往返與格式驗證；check-types 0、lint 0、related 34/34 全過 | 最新 commit |
| 2026-11-12 19:25 | Antigravity | PR #13b | 側欄六區重排、v1/v2 說明、套用 demo 設定、規格不符卡片面板、測試重點接進 v2（4 種策略＋prompt 一句＋未覆蓋分支補問＋突變 6 次嘗試）；check-types 0、lint 0、test:webview 通過、新測試 10/10、fast 817/52、v1 golden 11/11 零差異、v2 golden 4/4（含新 bmi-boundary-first） | 5ae34ac |
| 2026-11-12 17:37 | Codex（GPT-6） | PR #15 | 從 5fc43b6 建分支；唯讀調查實驗室結果；setup 共用 AST 守門、v2 runner 例外報告與四項整合／兩項邊界回歸；Windows fast 817/52、Python 965 OK（4 skips）與歷史掃描、Node 新案 6/6、v1/v2 golden 11/3 全過且零差異 | `7b51079`（程式）；本筆 docs 收尾 |
| 2026-11-12 11:26 | Codex（GPT-6） | PR #14／三 PR 收尾 | 唯讀歷史挖掘、實際 clone 兩個上游、15 項候選與未執行 witness 建議；Windows 型別／lint、Node 16/16、Python 4/4 通過；三分支依序疊加，無 merge／push；驗收四指令見最新第 2 節 | `b9f045e`（程式）；本筆 docs(pr14) 收尾，HEAD 見 git log |
| 2026-11-12 11:11 | Codex（GPT-6） | PR #9 | 案例表 Reviewer、新增列實跑與規格預測、可疑標記、設定與側欄；Windows 型別／lint／Webview、相關 12/12、新 v2 golden 1/1 錄製與四情境比對通過；舊快照／提示詞不變 | `e90c1e5` |
| 2026-11-12 00:24 | Codex（GPT-6） | PR #11 | 需求涵蓋／設計疑點 JSON 與 Markdown、final_report 摘要、v2 批次需求涵蓋欄位；Windows check-types／lint／相關與 v2 golden 20/20 通過。未改終態、既有快照與提示詞 | `87c18ea` |
| 2026-11-11 23:00 | Claude Code | PR #13 進階設定重建還原修正；清理第 3 節 | 先還原 details 再還原 envType；replay 加回完整狀態重建（展開／收起）。VM 非正式：fast Node 753/759（6 個 VM 平台失敗）＋Python 52 OK、v2 golden 3/3、v1 golden VM 無 coverage 無法驗證、related 10/10；待使用者 Windows fast／golden／related | `b994811`＋本筆 |
| 2026-11-11 22:19 | Codex（GPT-6） | PR #10／#13 測試修正 | 原規格 3 案隔離 Quality Analyst；假 DOM 加入 details 與 PR13 控制項 replay；原斷言保留。Windows check-types、lint、指定 related 10/10 通過；PR13 已疊到修後 PR10，未合併、未 push | PR10 `9d8c69a`；本筆 `test(pr13)`（HEAD 見 git log） |
| 2026-11-10 16:45 | Antigravity | PR #12a～#13 疊加與一次驗收收尾 | 完成 4 個 PR 線性疊加（#12a 57acf0d → #12b b11cce0 → #10 d11ee25 → #13）；v2 側欄新增存活突變補強選單（auto/off，綁定 qualityAnalyst）；Windows 原生 fast、webview、related、v2 golden 全過 | 本筆 |
| 2026-11-10 09:40 | Antigravity | PR #13 側欄精簡 | 模型選擇常駐並顯式連線與角色資格摘要、進階設定預設收合、移除事先資格勾選框、函式勾選與「已選 N／M」即時計數、目標清單按鈕改名；check-types／lint 0、test:webview 通過、related 16/16 全過、secret scan 通過 | `ef4e723` |
| 2026-11-10 10:25 | Antigravity | PR #10 存活突變轉案例列 | 實作 Quality Analyst 提示詞、雙版本捕獲與存活突變迴圈；check-types/lint 0、secret scan 通過、Node 10/10、Python 5/5、v2 golden 3/3 無差異；提示詞納入待審檔 | `f19e7d1` |
| 2026-11-10 00:15 | Antigravity | PR #12b 埋 bug 評估 | 建立 16 個語意 bug 與 witness；實作 eval_seeded_bugs.py（prepare/analyze）；新增 test_eval_seeded_bugs.py（8/8 通過）；更新 README 與註冊測試；check-types/lint 0、secret scan 通過 | `b11cce0` |
| 2026-11-09 23:55 | Antigravity | PR #12a 修正 | 恢復對照組 usable 與 v2 一致（突變量不到為 failed）、提示詞加檔名、README 註明輸出上限差異；Windows原生 test_eval_baseline_plain_llm 3/3、test_eval_aggregate 8/8 通過 | `57acf0d` |
| 2026-11-09 15:05 | Claude Code | PR #7 記錄 Windows related | 使用者 Windows：5 個 v2 Python 模組單獨 related 50/50 OK。待 integration | 本筆 |
| 2026-11-09 15:05 | Claude Code | PR #7 Windows 結果與 Python 測試路徑 | Windows golden v1 11/11、v2 2/2（覆蓋率成功路徑通過）；related 單獨跑失敗→五個 v2 Python 測試補 sys.path，VM 單獨與合併執行皆通過。待使用者重跑 related 與 integration | 本筆 |
| 2026-11-09 14:50 | Claude Code | PR #7 v2 golden 覆蓋率斷言 | 有 coverage 時強制斷言成功路徑，沒有時印出未驗證提示；VM：check-types／lint 0、v2 golden 2/2 並印出提示。待使用者在 Windows 跑 test:golden 與 test:related -- --python test_case_row_assertions | 本筆 |
| 2026-11-09 13:55 | Claude Code | PR #7 別名規則 | target-rebound 加別名檢查；VM：Python 50 項、row stage＋v2 golden 5/5 無差異。待使用者在 Windows 跑 test:integration | 本筆 |
| 2026-11-09 13:40 | Claude Code | PR #6～#8 記錄 Windows 結果 | 使用者 Windows：fast Node 811/811、Python fast 48/48；test:python 939 OK（4 skips）＋secret scan；golden v1 11/11、v2 2/2。integration 尚未執行 | 本筆 |
| 2026-11-09 14:00 | Claude Code | PR #7 單列修正契約加嚴 | post-call-changed、target-rebound；確認 targetObserved 已強制並補測試；VM：check-types／lint 0、related 45/45、Python 49 項、row stage 3/3、v2 golden 2/2 無差異。Windows 待執行 | 本筆 |
| 2026-11-09 13:30 | Claude Code | PR #7／#8 監督核對後修正 | Bug Fixer AST 契約、規格 temperature 0.7、拿掉情境、一般呼叫寫法、v2 覆蓋率、結果卡片、patch 位置測試；VM：check-types／lint 0、related 95/95、整合 5/5、Python 全過、v2 golden 2/2 未變。Windows 待執行；不開始 PR #9 | 本筆（pr07＋pr08 兩筆） |
| 2026-11-09 04:30 | Claude Code | PR #8 完成 | 規格來源、Analyst-規格（k=3）、分級、規格不符報告與測試檔、批次累加；VM：check-types／lint 0、related 69/70（唯一失敗是 VM 缺 coverage）、規格整合 3/3、Python 全過、v2 golden 2/2。Windows 待執行；不開始 PR #9 | 本筆 |
| 2026-11-09 03:00 | Claude Code | PR #7 完成 | capture、程式產生測試、逐方法執行、單列修正、突變、v2 golden（VM 錄製）；VM：check-types／lint 0、related 62/62、Python 33/33、v2 golden 2/2。Windows 待執行 | 本筆 |
| 2026-11-09 01:30 | Claude Code | PR #6 完成 | 設定分流、Analyst-情境、facts、需求檔、側欄；VM：check-types／lint 0、webview 通過、related 71/71、Python 24/24。Windows fast／python／golden 待執行 | 本筆 |
| 2026-11-08 23:40 | Claude Code | PR #5 第 4 步（記錄 Windows 結果） | 使用者 Windows `test:fast` 通過：Node 796/796、Python fast 48/48；`test:python` 指令誤貼未執行，仍待使用者 | 本筆 |
| 2026-11-09 00:45 | Claude Code | PR #5 第三版（監督確認三項解讀） | 第 0 節補第 7～9 項；新增全選填欄位往返測試；第 5 節加 CaseRow 欄位維護註記。VM：check-types／lint 0、related 40/40；Windows fast／python 待使用者執行 | 本筆 |
| 2026-11-09 00:30 | Claude Code | PR #5 第二版（審查決定） | 第 0 節寫入六項決策；args 單元素包裝、decorated、mocks 安全切段、case_table.json 讀寫、狀態轉移。VM：check-types／lint 0、related 39/39、Python 19/19；Windows fast／python 待使用者執行 | `0dcec49`＋本筆 docs |
| 2026-11-08 23:55 | Claude Code | PR #5 步驟 1～3 | 案例表型別、逐行解析、驗證器與單元測試（Node 13、Python 13）；check-types／lint 0、related 29/29；VM 版 fast 只有 6 個環境失敗。待使用者在 Windows 跑 fast／python | `c7e17fe`＋本筆 docs |
| 2026-11-08 23:10 | Claude Code | PR #3 合併／PR #5 開始 | 本機 `--no-ff` 合併 PR #3 到 `lane_edition`（`474e4e5`）；VM 連不到 GitHub，push 待使用者在 Windows 執行；開 `pr/05-case-table` | 本筆 docs commit |
| 2026-11-08 23:00 | Claude Code | PR #3 驗收紀錄 | 監督核對結果一致；使用者驗收 PR #3；PR #4 延後（使用者決定） | 本筆 `docs(pr03): record full integration comparison` |
| 2026-11-08 22:50 | Claude Code | PR #3 步驟 4、5／收尾 | 判讀背景 integration：Node 1053／1036 pass／17 fail（14 leaf，與既有清單完全相同，新增 0）、Python 842 OK；629 檔來源與 HEAD 零差異；golden 11/11 不重跑。未改程式，PR #3 待驗收 | 本筆 docs commit |
| 2026-11-08 19:07 | Codex（GPT-6） | PR #3 步驟 4／背景驗證 | golden 11/11 零差異；完整 integration 已背景啟動（PID 14768），輸出寫 log；後續只看摘要與失敗名稱並逐案比對，不改已凍結程式 | `728a674`、`8f3d487`；本筆文件 checkpoint |
| 2026-11-08 19:03 | Codex（GPT-6） | PR #3 步驟 3 | 正式命令驗證保留基線真突變／usable、html_escape 建議進 Writer 且失敗額度 0、量測失敗事件與報告；相關 45/45，fast 776/48 全過 | `8f3d487` |
| 2026-11-08 19:02 | Codex（GPT-6） | PR #3 步驟 1、2 | 保留量測失敗 journal／安全診斷；恢復原迴圈條件、Writer 一次建議修訂；修復 artifact hook 誤扣。相關 45/45、fast 通過 | `728a674` |
| 2026-11-08 18:47 | Codex（GPT-6） | PR #3 續接／開始 | 確認分支與 8a57e31、保留 Antigravity 修改；有 CodeGraph、無 AOCI；核對五項並補一次修訂終止分支，驗證待執行 | 起始 HEAD `8a57e31`；本筆產品修正 commit 見 git log |
| 2026-11-08 17:58 | Antigravity | PR #3 成功分層與批次失敗彙總 | 完成終態分層（`quality-passed`／`usable`／`failed`）、保留基線一律跑突變測試、Reviewer `basis` 格式問題轉 Writer 建議且不扣額度（含 `html_escape` 回歸 fixture）、修復 `candidate-inventory-tool` 缺方法清冊與輸出 `batch_failure_summary.json`／`.md`；`test:fast`（776/776、48/48）與 `test:golden`（11/11 零差異）全過 | 見 PR 分支 `pr/03-tiered-success-failure-summary` 最新 commit |
| 2026-11-08 16:34 | Antigravity | PR #2 模型篩選工具與評估集 | 建立 `eval/eval-set-v1.json`、`eval/eval_screening/LICENSES.md`、`eval/README.md`、`python_scripts/eval_aggregate.py` 與倉庫內精簡 fixture 測試；實際 `model_test` 驗證一致，`test:related`（25/25、29/29）與 `test:fast`（774/774、48/48）全過 | 見 PR 分支 `pr/02-model-screening` 最新 commit |
| 2026-11-08 16:05 | Antigravity | PR #2a 驗收／合併主線 | 使用者驗收通過；`--no-ff` 合併 `pr/02a-target-selection` 至 `lane_edition` 並 push 至 `origin/lane_edition`，HANDOFF 標記完成 | 本次 merge commit（保留 `6b280ce`／`749973e`／`aa0143f`） |
| 2026-11-08 16:00 | Antigravity | PR #2a 驗收前四項修正與重驗 | `eval/eval_screening` 納入倉庫並移除絕對路徑；明確目標缺漏記錄 `target-missing` 並顯示於 `batch_summary`／`batch_manifest`；補齊 `throwIfExecutionCancelled()` 與抽離 `resolveExplicitBatchTargets`；`test:webview`、`test:related`（38/38）、`test:fast`（774/774、44/44）、`test:golden`（11/11）全過 | `aa0143f` |
| 2026-11-08 15:45 | Antigravity | PR #2a 實作與驗證 | 完成 R1～R5 側欄目標選擇改善；匯入 `eval_screening/targets.json` 得 26 目標、0 缺漏；`test:webview`、`test:related`（38/38）、`test:fast`（774/774、44/44）、`test:golden`（11/11）全過；下一步指向 PR #2 | `749973e` |
| 2026-11-08 15:15 | Claude（規劃） | PR #3 追加 Reviewer 格式退回改為建議 | 使用者核准；架構文件第 9 節同步 | `6b280ce` |
| 2026-11-08 15:05 | Claude（規劃） | 分析實驗室模型篩選結果 | 主力 gpt-oss:20b、備援 ministral-3:14b；PR #3 追加兩項 | `6b280ce` |
| 2026-11-07 14:30 | Claude（規劃） | 新增 PR #2a 規格；建立 eval_screening（26 函式） | 使用者回報側欄排序、多選、批次連動問題 | `6b280ce` |
| 2026-11-07 | Codex | PR #1 驗收／合併主線 | 使用者驗收通過；no-ff合併codex/pr1-regression-baseline至lane_edition並正常push，HANDOFF標記完成；第6步AOCI仍為待辦 | 本次merge commit（保留e1bae98／c845d44） |
| 2026-11-07 | Codex | PR #1 步驟5／完成交接 | 全量逐案比較無新增失敗；4／4.5／5已勾選，既有14案留第5節；歷史憑證掃描及diff檢查通過。AOCI可後補，下一PR對話從#2開始 | e1bae98＋本筆fix: restore PR1 regression contracts（僅兩筆） |
| 2026-11-07 | Codex | PR #1 步驟4.5 | 單一spec oracle決策、品質Reviewer／規格盲測界線及五行CHANGELOG完成 | 本步docs WIP（最終第5步整併） |
| 2026-11-07 | Codex | PR #1 步驟4 | Windows重試14/14、daemon開啟十連跑10/10；兩版完整integration逐案新增失敗0、skip0；14個既有leaf失敗列第5節。fast774／44、golden11／11通過 | 本步docs WIP（最終第5步整併） |
| 2026-11-06 | Codex | PR #1 步驟 4／交接 | 條件批准的 2300 與 BMI 8192 已完成；BMI 完整證據、實跑及無增容驗證通過。最新 fast 774／44、golden11/11；完整 integration 仍未全綠，第 4／4.5／5 步未勾選，剩餘清單見第 2 節 | 本輪 docs WIP（git log 可查；產品修改仍未提交） |
| 2026-11-05 | Codex | PR #1 步驟 2 | 3＋2 次完整順序 writer-failure 全過；定位 EPERM／修復保存；最終跨副本 11/11 後更新 fixtures | e1bae98 |
| 2026-11-04 | Codex | PR #1 步驟 2 路徑查核 | scopeId 先驗證再重算；副本錄製 9/9，比對 7/9，路徑差異消除；writer-failure 次數斷言失敗，依指示停下 | 未 commit |
| 2026-11-04 | Codex | PR #1 步驟 2 | 乾淨 050f969 錄製 8/8；目前版本比對 6/8，僅 batch scopeId 差異，依指示停下；未更新 fixtures | 未 commit |
| 2026-11-04 | Codex | PR #1 步驟 1、交接 | 固定 TEMP/TMP/TMPDIR；mutant 診斷摘要；型別與局部正規化 2/2；審批額度阻擋後由使用者指定交接 | 未 commit，待下一 agent 提交 |
| 2026-11-04 15:35 | Claude（規劃） | 依教授意見調整方向：合併兩種模式為「預期值以規格為準」；更新架構文件與本檔 | – | 未 commit |
| 2026-11-04 13:05 | Claude（規劃） | 建立本交接檔 | – | 未 commit |
| 2026-11-04 12:44 | Codex | PR #1 回歸修復 | fast 與 related 全綠；golden 5/7 停點 | 未 commit |
