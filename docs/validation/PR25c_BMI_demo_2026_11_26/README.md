# PR25c BMI 固定回覆示範輸出

由 `src/test/bmiCandidateBudgetIntegration.test.ts` 實際執行 Python、coverage 與 builtin 突變產生；只把執行目錄換成 `<demo>/bmi/calculate_bmi`，沒有修改判決或碼差。

- 原始來源：`test/test_mut/bmi.py` 的副本，只把 `elif 18.5 <= bmi < 24:` 改成 `elif 18.5 <= bmi <= 24:`。
- R1：BMI 18.5 以上、未滿 24 為健康體位；24 以上、未滿 27 為體重過重。
- Analyst 固定四列：(65,170)、(53.465,170)、(69.36,170)、(60,0)。假裁判依 R1 選類別，不讀候選程式、ID 或 rank。
- suspicious-first，bugPatterns auto；不改排序與 16 組預算。此示範只展示錯誤發現與人工確認，不宣稱真實模型或全部 BMI 品質驗收通過。

`summary.json` 是摘要；`pattern_findings.json` 保留完整投票與等效候選；`spec_mismatch.md` 列代表修正及其他等效修正；`confirmation_queue.json` 保留 C3 mismatch 與供使用者選擇的候選；`case_table.json`、`final_report.md` 是列狀態與真實量測輸出。這裡是稽核輸出節錄，未收錄報告所連結的每一個測試與需求覆蓋產物。

重跑（PowerShell）：

```powershell
$env:PR25C_BMI_DEMO_OUTPUT = 'log/pr25c-bmi-demo'
npx tsc -p . --outDir out
node --test out/test/bmiCandidateBudgetIntegration.test.js
```

已測列結果相同不代表所有輸入皆等價。代表 P124 將上界改為 23，其他候選包含 P82 的正確 `< 24` 修正；系統沒有自動修改來源或把全部等效候選宣告為正確答案。
