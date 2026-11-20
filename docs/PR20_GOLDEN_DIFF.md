# PR #20 golden 路徑差異逐行核對

Windows 原生比對；五份快照只將已知來源／目標資料夾名稱去掉 8 碼雜湊。先驗證替換後的 JSON 與本輪實際快照逐欄相等（非名稱差異 0），再對原始位元組作字串替換；未開啟重錄。

共 34 個實體行。下表行號為原始與修改後快照的一基行號（未新增或刪除行）；每列列出該行所有名稱替換及次數。角色請求、提示詞 hash、判定、計數、覆蓋率、突變證據與身分 hash 保持不變。

v2 五份快照未修改。測試正規化與功能設定也未修改。

## full.json

| 原／新行號 | 該行名稱替換（次數） |
| --- | --- |
| 3 | `bmi_8a865efd` → `bmi`（1）；`calculate_bmi_251fb5b9` → `calculate_bmi`（1） |
| 4 | `bmi_8a865efd` → `bmi`（1）；`calculate_bmi_251fb5b9` → `calculate_bmi`（1） |
| 52723 | `bmi_8a865efd` → `bmi`（1）；`calculate_bmi_251fb5b9` → `calculate_bmi`（1） |
| 65358 | `bmi_8a865efd` → `bmi`（1）；`calculate_bmi_251fb5b9` → `calculate_bmi`（1） |
| 68157 | `bmi_8a865efd` → `bmi`（1）；`calculate_bmi_251fb5b9` → `calculate_bmi`（1） |
| 71143 | `bmi_8a865efd` → `bmi`（1）；`calculate_bmi_251fb5b9` → `calculate_bmi`（1） |
| 74326 | `bmi_8a865efd` → `bmi`（1）；`calculate_bmi_251fb5b9` → `calculate_bmi`（1） |
| 74339 | `bmi_8a865efd` → `bmi`（1）；`calculate_bmi_251fb5b9` → `calculate_bmi`（1） |

## execution.json

| 原／新行號 | 該行名稱替換（次數） |
| --- | --- |
| 3 | `sample_af2bdbe1` → `sample`（1）；`target_e103b927` → `target`（1） |
| 4 | `sample_af2bdbe1` → `sample`（1）；`target_e103b927` → `target`（1） |
| 209 | `sample_af2bdbe1` → `sample`（1）；`target_e103b927` → `target`（1） |
| 709 | `sample_af2bdbe1` → `sample`（1）；`target_e103b927` → `target`（1） |

## writer-failure.json

| 原／新行號 | 該行名稱替換（次數） |
| --- | --- |
| 3 | `sample_af2bdbe1` → `sample`（1）；`target_e103b927` → `target`（1） |
| 4 | `sample_af2bdbe1` → `sample`（1）；`target_e103b927` → `target`（1） |
| 275 | `sample_af2bdbe1` → `sample`（1）；`target_e103b927` → `target`（1） |
| 2103 | `sample_af2bdbe1` → `sample`（1）；`target_e103b927` → `target`（1） |

## stub.json

| 原／新行號 | 該行名稱替換（次數） |
| --- | --- |
| 3 | `sample_af2bdbe1` → `sample`（1）；`target_e103b927` → `target`（1） |
| 1114 | `sample_af2bdbe1` → `sample`（1）；`target_e103b927` → `target`（1） |
| 1200 | `sample_af2bdbe1` → `sample`（1）；`target_e103b927` → `target`（1） |

## batch.json

| 原／新行號 | 該行名稱替換（次數） |
| --- | --- |
| 122 | `sample_af2bdbe1` → `sample`（1）；`first_6fad662b` → `first`（1） |
| 151 | `sample_af2bdbe1` → `sample`（1）；`second_572aac51` → `second`（1） |
| 179 | `sample_af2bdbe1` → `sample`（1）；`third_61f86f66` → `third`（1） |
| 189 | `sample_af2bdbe1` → `sample`（1）；`first_6fad662b` → `first`（1） |
| 190 | `sample_af2bdbe1` → `sample`（1）；`first_6fad662b` → `first`（1） |
| 461 | `sample_af2bdbe1` → `sample`（1）；`first_6fad662b` → `first`（1） |
| 2289 | `sample_af2bdbe1` → `sample`（1）；`first_6fad662b` → `first`（1） |
| 2350 | `sample_af2bdbe1` → `sample`（1）；`second_572aac51` → `second`（1） |
| 2351 | `sample_af2bdbe1` → `sample`（1）；`second_572aac51` → `second`（1） |
| 2570 | `sample_af2bdbe1` → `sample`（1）；`second_572aac51` → `second`（1） |
| 3411 | `sample_af2bdbe1` → `sample`（1）；`second_572aac51` → `second`（1） |
| 3472 | `sample_af2bdbe1` → `sample`（1）；`third_61f86f66` → `third`（1） |
| 3473 | `sample_af2bdbe1` → `sample`（1）；`third_61f86f66` → `third`（1） |
| 3692 | `sample_af2bdbe1` → `sample`（1）；`third_61f86f66` → `third`（1） |
| 4533 | `sample_af2bdbe1` → `sample`（1）；`third_61f86f66` → `third`（1） |
